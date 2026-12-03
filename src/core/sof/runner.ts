// The view runner: select, column, forEach, forEachOrNull, unionAll and where, as SQL on FHIR
// v2.0.0 defines them. Each cell keeps the JSON paths it was taken from (`out`) and the paths that
// were only read to pick or filter (`read`), so the walkthrough can trace a value end to end.

import { evaluate, parse, truthy, type Item, type JsonPath } from './fhirpath.ts';

export interface Column {
  name: string;
  path: string;
  collection?: boolean;
}

export interface Select {
  column?: Column[];
  select?: Select[];
  forEach?: string;
  forEachOrNull?: string;
  unionAll?: Select[];
}

export interface ViewDefinition {
  resourceType: 'ViewDefinition';
  name: string;
  status: string;
  resource: string;
  where?: { path: string }[];
  select: Select[];
}

/** Any FHIR resource; the examples are plain JSON. */
export type Resource = { resourceType: string; id: string } & Record<string, unknown>;

export interface Cell {
  v: unknown;
  /** Paths of the values that landed in this cell. */
  out: JsonPath[];
  /** Paths only read while computing it (filters inside the expression). */
  read: JsonPath[];
}

export interface ViewRow {
  /** Id of the resource this row came from. */
  res: string;
  cells: Record<string, Cell>;
  /** The forEach items this row stands on. */
  ctx: JsonPath[];
  /** Paths the view's `where` read for this resource. */
  wread: JsonPath[];
}

export interface ViewResult {
  cols: string[];
  rows: ViewRow[];
  /** Resources a `where` dropped, with the paths it read to decide. */
  skipped: Record<string, JsonPath[]>;
}

interface Part {
  cells: Record<string, Cell>;
  ctx: JsonPath[];
}

const cross = (a: Part[], b: Part[]): Part[] =>
  a.flatMap((x) => b.map((y) => ({ cells: { ...x.cells, ...y.cells }, ctx: [...x.ctx, ...y.ctx] })));

function selectAll(selects: Select[], focus: Item): Part[] {
  let acc: Part[] = [{ cells: {}, ctx: [] }];
  for (const s of selects) acc = cross(acc, selectOne(s, focus));
  return acc;
}

function selectOne(s: Select, focus: Item): Part[] {
  let foci: Item[] = [focus];
  const each = s.forEach ?? s.forEachOrNull;
  if (each) {
    foci = evaluate(parse(each), [focus], { read: [] });
    if (!foci.length && s.forEachOrNull) foci = [{ v: {}, p: null }];
  }
  return foci.flatMap((f) => {
    let acc: Part[] = [{ cells: {}, ctx: each && f.p ? [f.p] : [] }];
    if (s.column) {
      const cells: Record<string, Cell> = {};
      for (const c of s.column) {
        const read: JsonPath[] = [];
        const res = evaluate(parse(c.path), [f], { read });
        if (res.length > 1 && !c.collection) throw new Error(c.name + ' returned more than one value');
        cells[c.name] = {
          v: res.length ? res[0].v : null,
          out: res.filter((x) => x.p).map((x) => x.p as JsonPath),
          read,
        };
      }
      acc = cross(acc, [{ cells, ctx: [] }]);
    }
    if (s.select) acc = cross(acc, selectAll(s.select, f));
    if (s.unionAll) acc = cross(acc, s.unionAll.flatMap((u) => selectOne(u, f)));
    return acc;
  });
}

/** Column names in output order. */
export function columnsOf(selects: Select[]): string[] {
  return selects.flatMap((s) => [
    ...(s.column ?? []).map((c) => c.name),
    ...columnsOf(s.select ?? []),
    ...(s.unionAll ? columnsOf([s.unionAll[0]]) : []),
  ]);
}

export function runView(def: ViewDefinition, resources: readonly Resource[]): ViewResult {
  const rows: ViewRow[] = [];
  const skipped: Record<string, JsonPath[]> = {};
  for (const r of resources.filter((x) => x.resourceType === def.resource)) {
    const root: Item = { v: r, p: [] };
    const wread: JsonPath[] = [];
    const keep = (def.where ?? []).every((w) =>
      truthy(evaluate(parse(w.path), [root], { read: wread, reading: true })),
    );
    if (!keep) {
      skipped[r.id] = wread;
      continue;
    }
    for (const row of selectAll(def.select, root)) rows.push({ res: r.id, cells: row.cells, ctx: row.ctx, wread });
  }
  return { cols: columnsOf(def.select), rows, skipped };
}

/** Plain row objects, the shape a runner hands to SQL (and the reference runner returns). */
export function plainRows(result: ViewResult): Record<string, unknown>[] {
  return result.rows.map((row) => Object.fromEntries(result.cols.map((c) => [c, row.cells[c].v])));
}

/** Every column, with the select it sits in, depth first. */
export function columnDefs(selects: Select[]): Column[] {
  return selects.flatMap((s) => [
    ...(s.column ?? []),
    ...columnDefs(s.select ?? []),
    ...(s.unionAll ? columnDefs([s.unionAll[0]]) : []),
  ]);
}
