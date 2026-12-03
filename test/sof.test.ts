// The SQL on FHIR guide shows only true things. These tests pin that:
//  - the view rows equal what the official reference runner (FHIR/sql-on-fhir.js) produces;
//  - our runner passes the shared test suite cases it can express;
//  - the legacy rows are exactly what the SQL on screen returns, run in SQLite;
//  - the moments the guide teaches are still there.
// The reference runner is fetched once into .cache/ (see scripts/sof-reference.ts).

import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { before, test } from 'node:test';
import assert from 'node:assert/strict';
import { referenceDir, referenceEvaluate, type Evaluate } from '../scripts/sof-reference.ts';
import { FUNCTIONS, parse, type Ast } from '../src/core/sof/fhirpath.ts';
import {
  DATA,
  PICTURE_RECORD,
  PICTURE_VIEWS,
  VIEWS,
  XWALK,
  defFor,
  type AddrKeyword,
  type ResourceType,
} from '../src/core/sof/examples.ts';
import { LEGACY, PICTURE_QUERY, buildLegacy, pictureResult, sqlFor, type Row } from '../src/core/sof/legacy.ts';
import {
  columnDefs,
  plainRows,
  runView,
  type Resource,
  type Select,
  type ViewDefinition,
} from '../src/core/sof/runner.ts';

const ADDR: readonly AddrKeyword[] = ['forEach', 'forEachOrNull'];

/** Every view the page shows, under both settings of the forEach switch, plus the picture's three. */
const ALL_DEFS: ViewDefinition[] = [
  ...VIEWS.flatMap((v) => (v.key === 'patient_addresses' ? ADDR.map((a) => defFor(v, a)) : [v.def])),
  ...PICTURE_VIEWS,
];

const resourcesFor = (def: ViewDefinition) => DATA[def.resource as ResourceType];

/** Rows as comparable strings: every column present (missing = null), in column order, sorted. */
function canon(rows: Record<string, unknown>[], cols: string[]): string[] {
  return rows.map((r) => JSON.stringify(cols.map((c) => r[c] ?? null))).sort();
}

let evaluate: Evaluate;
before(async () => {
  evaluate = await referenceEvaluate();
});

// ---------- view rows = the reference runner ----------

for (const def of ALL_DEFS) {
  const label = def.name + (JSON.stringify(def).includes('forEachOrNull') ? ' (forEachOrNull)' : '');
  test(`view rows match the reference runner: ${label}`, () => {
    const ours = runView(def, resourcesFor(def));
    // for_test = false: the shared suite's schema also demands column types; a ViewDefinition doesn't.
    const ref = evaluate(def, resourcesFor(def), false);
    assert.deepEqual(canon(plainRows(ours), ours.cols), canon(ref, ours.cols));
  });
}

// ---------- valid against the published spec (v2.0.0) ----------

const V2_VIEW_KEYS = new Set(['resourceType', 'name', 'status', 'resource', 'where', 'select']);
const V2_SELECT_KEYS = new Set(['column', 'select', 'forEach', 'forEachOrNull', 'unionAll']);
const V2_COLUMN_KEYS = new Set(['name', 'path']);

function functionsIn(ast: Ast, out = new Set<string>()): Set<string> {
  if (ast.k === 'bin') {
    functionsIn(ast.l, out);
    functionsIn(ast.r, out);
  } else if (ast.k === 'path') {
    for (const s of ast.steps) {
      if (s.args) {
        out.add(s.name);
        for (const a of s.args) functionsIn(a, out);
      }
    }
  }
  return out;
}

function pathsIn(def: ViewDefinition): string[] {
  const walk = (ss: Select[]): string[] =>
    ss.flatMap((s) => [
      ...(s.forEach ? [s.forEach] : []),
      ...(s.forEachOrNull ? [s.forEachOrNull] : []),
      ...(s.column ?? []).map((c) => c.path),
      ...walk(s.select ?? []),
      ...walk(s.unionAll ?? []),
    ]);
  return [...(def.where ?? []).map((w) => w.path), ...walk(def.select)];
}

for (const def of ALL_DEFS) {
  test(`${def.name} uses only SQL on FHIR v2.0.0 elements and functions`, () => {
    for (const k of Object.keys(def)) assert.ok(V2_VIEW_KEYS.has(k), `view element ${k}`);
    assert.equal(def.resourceType, 'ViewDefinition');
    assert.ok(def.status && def.resource && def.select.length, 'status, resource and select are required');
    const selects = (ss: Select[]): Select[] => ss.flatMap((s) => [s, ...selects(s.select ?? []), ...selects(s.unionAll ?? [])]);
    for (const s of selects(def.select)) for (const k of Object.keys(s)) assert.ok(V2_SELECT_KEYS.has(k), `select element ${k}`);
    for (const c of columnDefs(def.select)) {
      for (const k of Object.keys(c)) assert.ok(V2_COLUMN_KEYS.has(k), `column element ${k}`);
      assert.match(c.name, /^[A-Za-z][A-Za-z0-9_]*$/, 'column names must be usable in SQL');
    }
    // getResourceKey and getReferenceKey are the spec's required additional functions; the rest are core FHIRPath.
    for (const p of pathsIn(def))
      for (const f of functionsIn(parse(p))) assert.ok((FUNCTIONS as readonly string[]).includes(f), `${f}() in ${p}`);
    // The reference runner's own validation accepts it (it throws "Incorrect view definition").
    assert.doesNotThrow(() => evaluate(def, [], false));
  });
}

// ---------- our runner on the shared test suite ----------

interface SuiteCase {
  title: string;
  view: ViewDefinition & Record<string, unknown>;
  expect?: Record<string, unknown>[];
}

/** Can our small runner express this case? Anything outside its subset is skipped, not guessed. */
function supported(view: Record<string, unknown>): boolean {
  const viewOk = Object.keys(view).every((k) => V2_VIEW_KEYS.has(k) || k === 'description');
  const sels = (ss: Select[]): Select[] => ss.flatMap((s) => [s, ...sels(s.select ?? []), ...sels(s.unionAll ?? [])]);
  const all = sels((view['select'] as Select[]) ?? []);
  const selOk = all.every((s) => Object.keys(s).every((k) => V2_SELECT_KEYS.has(k)));
  const colOk = all.every((s) =>
    (s.column ?? []).every((c) => Object.keys(c).every((k) => ['name', 'path', 'type', 'description'].includes(k))),
  );
  if (!viewOk || !selOk || !colOk) return false;
  try {
    for (const p of pathsIn(view as unknown as ViewDefinition)) {
      if (p.includes('%')) return false;
      for (const f of functionsIn(parse(p))) if (!(FUNCTIONS as readonly string[]).includes(f)) return false;
    }
  } catch {
    return false; // syntax the subset doesn't read
  }
  return true;
}

test('our runner passes the shared suite cases it can express', async (t) => {
  const dir = join(await referenceDir(), 'tests');
  let ran = 0;
  let skipped = 0;
  const threw: string[] = [];
  for (const file of readdirSync(dir).filter((f) => f.endsWith('.json')).sort()) {
    const suite = JSON.parse(readFileSync(join(dir, file), 'utf8')) as { resources: Resource[]; tests: SuiteCase[] };
    for (const c of suite.tests) {
      if (!c.expect || !supported(c.view)) {
        skipped++;
        continue;
      }
      let ours: ReturnType<typeof runView>;
      try {
        ours = runView(c.view, suite.resources);
      } catch (e) {
        threw.push(`${file}: ${c.title}: ${String(e)}`);
        continue;
      }
      ran++;
      const cols = ours.cols;
      assert.deepEqual(canon(plainRows(ours), cols), canon(c.expect, cols), `${file}: ${c.title}`);
    }
  }
  t.diagnostic(`${ran} suite cases ran, ${skipped} outside the subset were skipped`);
  assert.deepEqual(threw, [], 'cases the subset should read but failed on');
  assert.ok(ran >= 30, `only ${ran} suite cases ran`);
});

// ---------- legacy rows = the SQL on screen ----------

/** An in-memory database holding one view's rows and the crosswalk. */
function dbWith(views: { name: string; cols: string[]; rows: Record<string, unknown>[] }[]): DatabaseSync {
  const db = new DatabaseSync(':memory:');
  db.exec('CREATE TABLE XWALK_PT (fhir_id TEXT, pt_no INTEGER)');
  const xw = db.prepare('INSERT INTO XWALK_PT VALUES (?, ?)');
  for (const x of XWALK) xw.run(x.fhir_id, x.pt_no);
  for (const v of views) {
    // No declared types, so SQLite keeps each value exactly as the runner handed it over.
    db.exec(`CREATE TABLE ${v.name} (${v.cols.join(', ')})`);
    const ins = db.prepare(`INSERT INTO ${v.name} VALUES (${v.cols.map(() => '?').join(', ')})`);
    for (const r of v.rows) ins.run(...v.cols.map((c) => (r[c] ?? null) as string | number | null));
  }
  return db;
}

for (const addr of ADDR) {
  for (const t of LEGACY) {
    test(`${t.name} holds what its SQL returns in SQLite (${addr})`, () => {
      const view = VIEWS.find((v) => v.key === t.view)!;
      const def = defFor(view, addr);
      const result = runView(def, resourcesFor(def));
      const db = dbWith([{ name: t.view, cols: result.cols, rows: plainRows(result) }]);
      db.exec(`CREATE TABLE ${t.name} (${t.cols.map((c) => `${c.n} ${c.t}`).join(', ')})`);
      db.exec(sqlFor(t));
      const fromSql = db.prepare(`SELECT * FROM ${t.name}`).all() as Row[];
      const shown = buildLegacy(t, result).map((r) => r.vals);
      const cols = t.cols.map((c) => c.n);
      assert.deepEqual(canon(shown, cols), canon(fromSql, cols));
      db.close();
    });
  }
}

test('the big picture query returns what the picture shows', () => {
  const pat = [PICTURE_RECORD];
  const [patients, addresses] = PICTURE_VIEWS.slice(0, 2).map((d) => runView(d, pat));
  const db = dbWith([
    { name: 'patients', cols: patients.cols, rows: plainRows(patients) },
    { name: 'patient_addresses', cols: addresses.cols, rows: plainRows(addresses) },
  ]);
  const fromSql = db.prepare(PICTURE_QUERY).all();
  assert.deepEqual(
    fromSql.map((r) => ({ ...r })),
    pictureResult(plainRows(patients) as Row[], plainRows(addresses) as Row[]),
  );
  db.close();
});

// ---------- the moments that must survive ----------

const run = (key: string, addr: AddrKeyword = 'forEach') => {
  const v = VIEWS.find((x) => x.key === key)!;
  const def = defFor(v, addr);
  return runView(def, resourcesFor(def));
};
const legacy = (name: string, addr: AddrKeyword = 'forEach') => {
  const t = LEGACY.find((x) => x.name === name)!;
  return buildLegacy(t, run(t.view, addr));
};

test('a list becomes rows: two addresses, two rows, the patient id repeats', () => {
  const rows = run('patient_addresses').rows.filter((r) => r.res === 'pat-1');
  assert.equal(rows.length, 2);
  assert.deepEqual(rows.map((r) => r.cells['patient_id'].v), ['pat-1', 'pat-1']);
});

test('forEach vs forEachOrNull: a row of NULLs and a junk row in PT_ADDR', () => {
  assert.equal(run('patient_addresses').rows.filter((r) => r.res === 'pat-2').length, 0);
  const nulls = run('patient_addresses', 'forEachOrNull').rows.filter((r) => r.res === 'pat-2');
  assert.equal(nulls.length, 1);
  assert.ok(['addr_use', 'line1', 'city', 'postal_code'].every((c) => nulls[0].cells[c].v === null));
  assert.equal(legacy('PT_ADDR').some((r) => r.res === 'pat-2'), false);
  const junk = legacy('PT_ADDR', 'forEachOrNull').filter((r) => r.res === 'pat-2');
  assert.deepEqual(junk.map((r) => r.vals['ADDR_TYPE']), ['O']);
  assert.equal(junk[0].vals['LINE1'], null);
});

test('where drops a resource: the body weight produces no rows', () => {
  const bp = run('blood_pressures');
  assert.ok('obs-3' in bp.skipped);
  assert.equal(bp.rows.some((r) => r.res === 'obs-3'), false);
});

test('two nested values become two columns of one row', () => {
  const rows = run('blood_pressures').rows.filter((r) => r.res === 'obs-1');
  assert.equal(rows.length, 1);
  assert.equal(rows[0].cells['systolic'].v, 148);
  assert.equal(rows[0].cells['diastolic'].v, 92);
});

test('a code system that does not fit: the SNOMED-only diagnosis never reaches DX_LIST', () => {
  assert.ok(run('diagnoses').rows.some((r) => r.res === 'cond-2'));
  assert.equal(legacy('DX_LIST').some((r) => r.res === 'cond-2'), false);
});

test('missing data: no gender becomes U, a missing phone stays NULL', () => {
  const pat2 = legacy('PT_MASTER').find((r) => r.res === 'pat-2')!;
  assert.equal(pat2.vals['SEX_CD'], 'U');
  assert.equal(pat2.vals['HOME_PHONE'], null);
});

test('things with nowhere to go: ZIP+4, the time zone offset, a 40-character cut', () => {
  const home = legacy('PT_ADDR').find((r) => r.res === 'pat-1')!;
  assert.equal(home.vals['ZIP5'], '45402');
  const bp = legacy('VITALS').find((r) => r.res === 'obs-1')!;
  assert.equal(bp.vals['TAKEN_TM'], '09:40');
  const dx = legacy('DX_LIST').find((r) => r.res === 'cond-1')!;
  assert.equal(String(dx.vals['DX_DESC']).length, 40);
  const full = run('diagnoses').rows.find((r) => r.res === 'cond-1' && r.cells['code'].v === 'E11.65')!;
  assert.ok(String(full.cells['display'].v).length > 40, 'the view keeps the whole description');
});

test('your keys are not FHIR’s: PT_NO comes only from the crosswalk', () => {
  for (const r of legacy('PT_MASTER')) {
    assert.equal(typeof r.vals['PT_NO'], 'number');
    assert.ok(XWALK.some((x) => x.pt_no === r.vals['PT_NO']));
  }
  const viewValues = new Set(run('patients').rows.flatMap((r) => Object.values(r.cells).map((c) => c.v)));
  assert.equal(viewValues.has(100417), false, 'no view produces the old key');
});

// ---------- tracing ----------

test('tracing gender says the whole chain in words', async () => {
  const { compute, highlight, START } = await import('../src/core/sof/walk.ts');
  const m = compute(START);
  const h = highlight(m, { kind: 'json', key: 'gender' });
  const text = h.lines.map((l) => l.map((s) => s.text).join('')).join('\n');
  assert.match(text, /^Patient\.gender = "female"→patients\.gender gender→PT_MASTER\.SEX_CD = 'F' female to F/);
  assert.ok(h.hot.has('vc:patients.gender') && h.hot.has('lc:PT_MASTER.SEX_CD'));
});

test('the record count says how many values land in a column', async () => {
  const { compute, coverage, usage, START } = await import('../src/core/sof/walk.ts');
  const m = compute(START);
  const c = coverage(m, usage(m));
  assert.ok(c.landed > 0 && c.landed < c.total, `${c.landed} of ${c.total}`);
});

test('the v3 tag stays while v3 is only a ballot', async () => {
  const { v3InBallot } = await import('../src/core/sof/v3.ts');
  const rel = (version: string, status: string) => ({ version, status, fhir: [], url: '', label: '' });
  const g = (releases: ReturnType<typeof rel>[]) => ({ releases }) as unknown as Parameters<typeof v3InBallot>[0];
  assert.equal(v3InBallot(g([rel('3.0.0-ballot', 'ballot'), rel('2.0.0', 'release')])), true);
  assert.equal(v3InBallot(g([rel('3.0.0', 'trial-use'), rel('2.0.0', 'release')])), false);
});
