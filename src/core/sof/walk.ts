// The walkthrough's state and its tracing, framework-free: which views and old tables a resource
// type feeds, how each JSON value is used, and what lights up when the visitor points at
// something. The page only renders what this computes.

import { DATA, LABELS, VIEWS, defFor, type AddrKeyword, type ExampleView, type ResourceType } from './examples.ts';
import type { JsonPath } from './fhirpath.ts';
import { pathKey } from './json-lines.ts';
import { LEGACY, buildLegacy, type LegacyColumn, type LegacyRow, type LegacyTable } from './legacy.ts';
import { columnDefs, runView, type Resource, type ViewDefinition, type ViewResult } from './runner.ts';

export interface WalkState {
  tab: ResourceType;
  /** The record shown, per resource type. */
  sel: Record<ResourceType, string>;
  addr: AddrKeyword;
}

export const START: WalkState = {
  tab: 'Patient',
  sel: { Patient: 'pat-1', Observation: 'obs-1', Condition: 'cond-1' },
  addr: 'forEach',
};

export interface ComputedView extends ExampleView {
  def: ViewDefinition;
  result: ViewResult;
}

export interface ComputedTable extends LegacyTable {
  v: ComputedView;
  rows: LegacyRow[];
}

export interface Model {
  tab: ResourceType;
  addr: AddrKeyword;
  resources: Resource[];
  res: Resource;
  views: ComputedView[];
  legacy: ComputedTable[];
}

export function compute(s: WalkState): Model {
  const resources = DATA[s.tab];
  const views = VIEWS.filter((v) => v.def.resource === s.tab).map((v) => {
    const def = defFor(v, s.addr);
    return { ...v, def, result: runView(def, resources) };
  });
  const legacy = LEGACY.filter((t) => views.some((v) => v.key === t.view)).map((t) => {
    const v = views.find((x) => x.key === t.view)!;
    return { ...t, v, rows: buildLegacy(t, v.result) };
  });
  const res = resources.find((r) => r.id === s.sel[s.tab]) ?? resources[0];
  return { tab: s.tab, addr: s.addr, resources, res, views, legacy };
}

/** How the shown record's values are used: by path key, the colors of the views using it. */
export interface Use {
  out: number[];
  read: number[];
}

export function usage(m: Model): Map<string, Use> {
  const u = new Map<string, Use>();
  const mark = (p: JsonPath, kind: keyof Use, color: number) => {
    const k = pathKey(p);
    const e = u.get(k) ?? { out: [], read: [] };
    if (!e[kind].includes(color)) e[kind].push(color);
    u.set(k, e);
  };
  for (const v of m.views) {
    for (const row of v.result.rows.filter((r) => r.res === m.res.id)) {
      for (const c of v.result.cols) {
        row.cells[c].out.forEach((p) => mark(p, 'out', v.color));
        row.cells[c].read.forEach((p) => mark(p, 'read', v.color));
      }
      row.wread.forEach((p) => mark(p, 'read', v.color));
    }
    (v.result.skipped[m.res.id] ?? []).forEach((p) => mark(p, 'read', v.color));
  }
  return u;
}

/** "19 of 34 values land in a column": counts over every primitive in the record. */
export function coverage(m: Model, u: Map<string, Use>): { landed: number; total: number } {
  let total = 0;
  let landed = 0;
  const walk = (v: unknown, p: JsonPath) => {
    if (v === null || typeof v !== 'object') {
      total++;
      if (u.get(pathKey(p))?.out.length) landed++;
    } else if (Array.isArray(v)) v.forEach((x, n) => walk(x, [...p, n]));
    else for (const [k, x] of Object.entries(v)) walk(x, [...p, k]);
  };
  walk(m.res, []);
  return { landed, total };
}

export const label = (id: string) => LABELS[id] ?? '';

// ---------- focus: one thing pointed at or pinned ----------

/** What the visitor pointed at. Encoded in the page as a data attribute. */
export type Focus =
  | { kind: 'json'; key: string }
  | { kind: 'where'; view: string }
  | { kind: 'vc'; view: string; col: string; row: number | null }
  | { kind: 'lc'; table: string; col: string; from: number | null };

export function encodeFocus(f: Focus): string {
  switch (f.kind) {
    case 'json':
      return 'json|' + f.key;
    case 'where':
      return 'where|' + f.view;
    case 'vc':
      return ['vc', f.view, f.col, f.row ?? ''].join('|');
    case 'lc':
      return ['lc', f.table, f.col, f.from ?? ''].join('|');
  }
}

export function decodeFocus(s: string): Focus | null {
  const [kind, a = '', b = '', c = ''] = s.split('|');
  const num = (x: string) => (x === '' ? null : Number(x));
  if (kind === 'json') return { kind, key: s.slice(5) };
  if (kind === 'where') return { kind, view: a };
  if (kind === 'vc') return { kind, view: a, col: b, row: num(c) };
  if (kind === 'lc') return { kind, table: a, col: b, from: num(c) };
  return null;
}

/** One piece of the trace line. */
export interface TraceSeg {
  text: string;
  strong?: boolean;
  dim?: boolean;
  arrow?: boolean;
}

export interface Highlight {
  /** Keys of elements lit up: "vc:view.col", "vc:view.col#row", "lc:T.C", "lc:T.C#from", "w:view". */
  hot: Set<string>;
  /** JSON values lit up as the traced value. */
  jsonHot: Set<string>;
  /** JSON values that were only read (filters). */
  jsonRead: Set<string>;
  /** Array items a forEach row stands on. */
  ctx: Set<string>;
  /** The trace line, one entry per chain. Empty: nothing picked. */
  lines: TraceSeg[][];
}

export const EMPTY: Highlight = { hot: new Set(), jsonHot: new Set(), jsonRead: new Set(), ctx: new Set(), lines: [] };

const showPath = (p: (string | number)[]) =>
  p.map((s, n) => (typeof s === 'number' ? '[' + s + ']' : (n ? '.' : '') + s)).join('');
const lit = (v: unknown) =>
  v === null || v === undefined ? 'NULL' : typeof v === 'string' ? '"' + v + '"' : String(v);
const sqlLit = (v: unknown) => lit(v).replace(/"/g, "'");
const keyToPath = (k: string) => k.split('/').map((s) => (/^\d+$/.test(s) ? Number(s) : s));

interface Item {
  view: string;
  col: string;
  row: number | null;
  node?: string;
}

export function highlight(m: Model, f: Focus | null): Highlight {
  if (!f) return EMPTY;
  const h: Highlight = { hot: new Set(), jsonHot: new Set(), jsonRead: new Set(), ctx: new Set(), lines: [] };

  if (f.kind === 'where') {
    h.hot.add('w:' + f.view);
    const v = m.views.find((x) => x.key === f.view);
    if (!v) return h;
    const row = v.result.rows.find((r) => r.res === m.res.id);
    for (const p of row ? row.wread : (v.result.skipped[m.res.id] ?? [])) h.jsonRead.add(pathKey(p));
    h.lines.push([
      { text: 'where', strong: true },
      { text: ' on ' + v.key },
      { text: '→', arrow: true },
      { text: row ? `${m.res.id} passes, so its rows are kept` : `${m.res.id} fails, so it produces no rows` },
    ]);
    return h;
  }

  // Which view columns the focus stands for.
  let items: Item[] = [];
  let lc: string | undefined;
  let ptr: string | undefined;
  if (f.kind === 'vc') items = [{ view: f.view, col: f.col, row: f.row }];
  else if (f.kind === 'lc') {
    const t = m.legacy.find((x) => x.name === f.table);
    const c = t?.cols.find((x) => x.n === f.col);
    if (!t || !c) return h;
    lc = t.name + '.' + c.n;
    items = [{ view: t.view, col: c.src, row: f.from }];
  } else {
    ptr = f.key;
    for (const kind of ['out', 'read'] as const) {
      if (items.length) break;
      for (const v of m.views)
        v.result.rows.forEach((row) => {
          if (row.res !== m.res.id) return;
          for (const c of v.result.cols)
            if (row.cells[c][kind].some((p) => pathKey(p) === ptr) && !items.some((i) => i.view === v.key && i.col === c))
              items.push({ view: v.key, col: c, row: null, node: ptr });
        });
    }
    h.jsonHot.add(ptr);
  }

  for (const it of items) {
    const v = m.views.find((x) => x.key === it.view);
    if (!v) continue;
    // The view column: its header, and its cells (all of them, or the one row).
    h.hot.add('vc:' + it.view + '.' + it.col);
    v.result.rows.forEach((_r, n) => {
      if (it.row === null || it.row === n) h.hot.add('vc:' + it.view + '.' + it.col + '#' + n);
    });
    const rows = v.result.rows
      .map((r, n) => [r, n] as const)
      .filter(([r, n]) => r.res === m.res.id && (it.row === null || n === it.row));
    for (const [r] of rows) {
      for (const p of r.cells[it.col].out) if (!ptr || pathKey(p) === ptr || !it.node) h.jsonHot.add(pathKey(p));
      for (const p of r.cells[it.col].read) h.jsonRead.add(pathKey(p));
      if (it.row !== null) for (const p of r.ctx) h.ctx.add(pathKey(p));
    }
    // The old tables' columns fed by it.
    const targets: [ComputedTable, LegacyColumn][] = m.legacy
      .filter((t) => t.view === it.view)
      .flatMap((t) =>
        t.cols.filter((c) => c.src === it.col && (!lc || lc === t.name + '.' + c.n)).map((c) => [t, c] as [ComputedTable, LegacyColumn]),
      );
    for (const [t, c] of targets) {
      h.hot.add('lc:' + t.name + '.' + c.n);
      for (const lr of t.rows) if (it.row === null || lr.from === it.row) h.hot.add('lc:' + t.name + '.' + c.n + '#' + lr.from);
    }

    // The readout.
    const theRow = it.row !== null ? v.result.rows[it.row] : rows.length ? rows[0][0] : null;
    const col = columnDefs(v.def.select).find((c) => c.name === it.col);
    const line: TraceSeg[] = [];
    if (!theRow) line.push({ text: `${m.res.id} has no row in this view`, dim: true });
    else if (theRow.res !== m.res.id) line.push({ text: `row from ${theRow.res} (click it to load that record)`, dim: true });
    else if (!theRow.cells[it.col].out.length) line.push({ text: `nothing in ${m.res.id} matches`, dim: true });
    else {
      theRow.cells[it.col].out.forEach((p, n) => {
        if (n) line.push({ text: ', ' });
        line.push({ text: m.tab + '.' + showPath(p), strong: true });
      });
      line.push({ text: ' = ' + lit(theRow.cells[it.col].v) });
    }
    line.push({ text: '→', arrow: true }, { text: it.view + '.' + it.col, strong: true });
    if (col) line.push({ text: ' ' + col.path, dim: true });
    for (const [t, c] of targets) {
      const lr = it.row !== null ? t.rows.find((r) => r.from === it.row) : t.rows.find((r) => r.res === m.res.id);
      line.push({ text: '→', arrow: true }, { text: t.name + '.' + c.n, strong: true });
      if (lr) line.push({ text: ' = ' + sqlLit(lr.vals[c.n]) });
      else if (it.row !== null || theRow) line.push({ text: ' (row not loaded)', dim: true });
      line.push({ text: ' ' + c.how, dim: true });
    }
    h.lines.push(line);
  }

  if (!items.length && ptr) {
    h.lines.push([
      { text: m.tab + '.' + showPath(keyToPath(ptr)), strong: true },
      { text: ' is not used by any view here. It stays in the FHIR store and never reaches SQL.', dim: true },
    ]);
  }
  return h;
}

/** Notes under an old table, computed from what the SQL did. */
export interface Note {
  warn: boolean;
  text: string;
  /** The note leans on something new in v3: the page tags it while v3 is in ballot. */
  v3?: boolean;
}

export function notesFor(t: ComputedTable, addr: AddrKeyword): Note[] {
  const out: Note[] = [];
  if (t.name === 'PT_MASTER')
    out.push({
      warn: false,
      text: 'pat-2 has no gender and no home phone. The CASE turns the missing gender into U. The missing phone stays NULL.',
    });
  if (t.name === 'PT_ADDR' && addr === 'forEachOrNull')
    out.push({
      warn: true,
      text: 'PT_ADDR just gained a junk row for pat-2: all NULLs with type O. forEachOrNull suits a report that must list every patient. For loading an address table, forEach is the right keyword.',
    });
  if (t.name === 'PT_ADDR' && addr === 'forEach')
    out.push({ warn: false, text: 'pat-2 has no address, so forEach gives it no row and nothing reaches PT_ADDR.' });
  if (t.name === 'VITALS')
    out.push({ warn: false, text: 'obs-3 is a body weight. The view’s where clause dropped it before SQL ever saw it.' });
  if (t.name === 'DX_LIST') {
    const all = new Set(t.v.result.rows.map((r) => r.res));
    const got = new Set(t.rows.map((r) => r.res));
    const lost = [...all].filter((id) => !got.has(id));
    if (lost.length)
      out.push({
        warn: true,
        text:
          lost.join(', ') +
          ' never reaches DX_LIST. It carries only a SNOMED code and the table only takes ICD-10. Closing that gap is a ConceptMap join, which is what the v3 terminology work is for.',
        v3: true,
      });
  }
  return out;
}
