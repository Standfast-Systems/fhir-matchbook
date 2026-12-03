// The old database the walkthrough loads into, invented for the guide. One definition per table
// drives both the SQL shown on screen (sqlSegments) and the rows shown (buildLegacy).
// test/sof.test.ts runs that exact SQL in SQLite and checks it returns the same rows.

import { XWALK, type ViewKey } from './examples.ts';
import type { ViewResult } from './runner.ts';

export type Value = string | number | null;
export type Row = Record<string, Value>;

export interface LegacyColumn {
  /** Column name in the old table. */
  n: string;
  /** Its SQL type. */
  t: string;
  /** The view column it comes from. */
  src: string;
  /** The SQL expression that fills it. May span lines. */
  x: string;
  /** What the expression does, in words. */
  how: string;
  /** The same expression in JavaScript: what the SQL computes, for the rows on screen. */
  f: (r: Row, ptNo: number) => Value;
}

export interface LegacyTable {
  name: string;
  view: ViewKey;
  alias: string;
  about: string;
  where?: { x: string; f: (r: Row) => boolean };
  cols: LegacyColumn[];
}

const str = (v: Value): string | null => (v == null ? null : String(v));
const up = (s: Value) => str(s)?.toUpperCase() ?? null;
const rep = (s: Value, a: string, b: string) => str(s)?.split(a).join(b) ?? null;
/** SQL's SUBSTR(s, start, len), 1-based. */
const sub = (s: Value, start: number, len: number) => str(s)?.slice(start - 1, start - 1 + len) ?? null;

const ICD10 = 'http://hl7.org/fhir/sid/icd-10-cm';

export const LEGACY: readonly LegacyTable[] = [
  {
    name: 'PT_MASTER',
    view: 'patients',
    alias: 'p',
    about: 'One row per patient, keyed by the old system’s own integer.',
    cols: [
      { n: 'PT_NO', t: 'INTEGER', src: 'patient_id', x: 'x.pt_no', how: 'looked up in XWALK_PT', f: (_r, pt) => pt },
      { n: 'MRN', t: 'VARCHAR(12)', src: 'mrn', x: 'p.mrn', how: 'copied', f: (r) => r['mrn'] },
      { n: 'LAST_NM', t: 'VARCHAR(30)', src: 'family_name', x: 'UPPER(p.family_name)', how: 'upper-cased', f: (r) => up(r['family_name']) },
      { n: 'FIRST_NM', t: 'VARCHAR(30)', src: 'given_name', x: 'UPPER(p.given_name)', how: 'upper-cased', f: (r) => up(r['given_name']) },
      {
        n: 'SEX_CD',
        t: 'CHAR(1)',
        src: 'gender',
        x: "CASE p.gender WHEN 'female' THEN 'F'\n     WHEN 'male' THEN 'M' ELSE 'U' END",
        how: 'female to F, male to M, anything else to U',
        f: (r) => (r['gender'] === 'female' ? 'F' : r['gender'] === 'male' ? 'M' : 'U'),
      },
      { n: 'DOB_DT', t: 'CHAR(8)', src: 'birth_date', x: "REPLACE(p.birth_date, '-', '')", how: 'dashes stripped to YYYYMMDD', f: (r) => rep(r['birth_date'], '-', '') },
      { n: 'HOME_PHONE', t: 'CHAR(10)', src: 'home_phone', x: "REPLACE(p.home_phone, '-', '')", how: 'dashes stripped', f: (r) => rep(r['home_phone'], '-', '') },
      { n: 'EMAIL_ADDR', t: 'VARCHAR(60)', src: 'email', x: 'p.email', how: 'copied', f: (r) => r['email'] },
    ],
  },
  {
    name: 'PT_ADDR',
    view: 'patient_addresses',
    alias: 'a',
    about: 'One row per address. A one-letter type code where FHIR has a word.',
    cols: [
      { n: 'PT_NO', t: 'INTEGER', src: 'patient_id', x: 'x.pt_no', how: 'looked up in XWALK_PT', f: (_r, pt) => pt },
      {
        n: 'ADDR_TYPE',
        t: 'CHAR(1)',
        src: 'addr_use',
        x: "CASE a.addr_use WHEN 'home' THEN 'H'\n     WHEN 'work' THEN 'W' ELSE 'O' END",
        how: 'home to H, work to W, anything else to O',
        f: (r) => (r['addr_use'] === 'home' ? 'H' : r['addr_use'] === 'work' ? 'W' : 'O'),
      },
      { n: 'LINE1', t: 'VARCHAR(40)', src: 'line1', x: 'a.line1', how: 'copied', f: (r) => r['line1'] },
      { n: 'LINE2', t: 'VARCHAR(40)', src: 'line2', x: 'a.line2', how: 'copied', f: (r) => r['line2'] },
      { n: 'CITY', t: 'VARCHAR(30)', src: 'city', x: 'UPPER(a.city)', how: 'upper-cased', f: (r) => up(r['city']) },
      { n: 'ST', t: 'CHAR(2)', src: 'state', x: 'a.state', how: 'copied', f: (r) => r['state'] },
      {
        n: 'ZIP5',
        t: 'CHAR(5)',
        src: 'postal_code',
        x: 'SUBSTR(a.postal_code, 1, 5)',
        how: 'first five characters; the +4 is dropped',
        f: (r) => sub(r['postal_code'], 1, 5),
      },
    ],
  },
  {
    name: 'VITALS',
    view: 'blood_pressures',
    alias: 'b',
    about: 'Date and time in separate text columns, pressures as integers.',
    cols: [
      { n: 'PT_NO', t: 'INTEGER', src: 'patient_id', x: 'x.pt_no', how: 'looked up in XWALK_PT', f: (_r, pt) => pt },
      {
        n: 'TAKEN_DT',
        t: 'CHAR(8)',
        src: 'effective',
        x: "REPLACE(SUBSTR(b.effective, 1, 10), '-', '')",
        how: 'date part, dashes stripped',
        f: (r) => rep(sub(r['effective'], 1, 10), '-', ''),
      },
      {
        n: 'TAKEN_TM',
        t: 'CHAR(5)',
        src: 'effective',
        x: 'SUBSTR(b.effective, 12, 5)',
        how: 'HH:MM; the -05:00 offset has no column to land in',
        f: (r) => sub(r['effective'], 12, 5),
      },
      {
        n: 'BP_SYS',
        t: 'INTEGER',
        src: 'systolic',
        x: 'CAST(b.systolic AS INTEGER)',
        how: 'cast to integer',
        f: (r) => (r['systolic'] == null ? null : Math.trunc(Number(r['systolic']))),
      },
      {
        n: 'BP_DIA',
        t: 'INTEGER',
        src: 'diastolic',
        x: 'CAST(b.diastolic AS INTEGER)',
        how: 'cast to integer',
        f: (r) => (r['diastolic'] == null ? null : Math.trunc(Number(r['diastolic']))),
      },
    ],
  },
  {
    name: 'DX_LIST',
    view: 'diagnoses',
    alias: 'd',
    about: 'ICD-10 only, no dots, descriptions cut at 40 characters.',
    where: { x: `d.code_system = '${ICD10}'`, f: (r) => r['code_system'] === ICD10 },
    cols: [
      { n: 'PT_NO', t: 'INTEGER', src: 'patient_id', x: 'x.pt_no', how: 'looked up in XWALK_PT', f: (_r, pt) => pt },
      {
        n: 'ICD10_CD',
        t: 'VARCHAR(7)',
        src: 'code',
        x: "REPLACE(d.code, '.', '')",
        how: 'dot stripped; only rows whose code_system is ICD-10-CM get this far',
        f: (r) => rep(r['code'], '.', ''),
      },
      { n: 'DX_DESC', t: 'VARCHAR(40)', src: 'display', x: 'SUBSTR(d.display, 1, 40)', how: 'cut at 40 characters', f: (r) => sub(r['display'], 1, 40) },
      { n: 'ONSET_DT', t: 'CHAR(8)', src: 'onset_date', x: "REPLACE(d.onset_date, '-', '')", how: 'dashes stripped to YYYYMMDD', f: (r) => rep(r['onset_date'], '-', '') },
      {
        n: 'ACTIVE_FLG',
        t: 'CHAR(1)',
        src: 'clinical_status',
        x: "CASE d.clinical_status WHEN 'active' THEN 'Y' ELSE 'N' END",
        how: 'active to Y, anything else to N',
        f: (r) => (r['clinical_status'] === 'active' ? 'Y' : 'N'),
      },
    ],
  },
];

/** A piece of SQL text: a keyword, a traceable expression (`lc` = "TABLE.COLUMN"), or plain text. */
export interface SqlSegment {
  text: string;
  kw?: boolean;
  lc?: string;
}

/** The mapping SQL, in pieces the page can light up. Joined, it is exactly what the tests run. */
export function sqlSegments(t: LegacyTable): SqlSegment[] {
  const s: SqlSegment[] = [];
  const kw = (text: string) => s.push({ text, kw: true });
  const tx = (text: string) => s.push({ text });
  kw('INSERT INTO ');
  tx(t.name + '\n  (');
  t.cols.forEach((c, n) => {
    if (n) tx(', ');
    s.push({ text: c.n, lc: t.name + '.' + c.n });
  });
  tx(')\n');
  t.cols.forEach((c, n) => {
    if (n) tx(',\n');
    kw(n ? '       ' : 'SELECT ');
    s.push({ text: c.x.split('\n').join('\n       '), lc: t.name + '.' + c.n });
    kw(' AS ');
    tx(c.n);
  });
  tx('\n');
  kw('FROM   ');
  tx(t.view + ' ' + t.alias + '\n');
  kw('JOIN   ');
  tx('XWALK_PT x ');
  kw('ON');
  tx(' x.fhir_id = ' + t.alias + '.patient_id');
  if (t.where) {
    tx('\n');
    kw('WHERE  ');
    tx(t.where.x);
  }
  tx(';');
  return s;
}

export const sqlFor = (t: LegacyTable) =>
  sqlSegments(t)
    .map((x) => x.text)
    .join('');

export interface LegacyRow {
  vals: Row;
  /** Index of the view row it came from. */
  from: number;
  /** Id of the FHIR resource behind it. */
  res: string;
}

/** The rows the SQL produces from these view rows, in view-row order. */
export function buildLegacy(t: LegacyTable, result: ViewResult): LegacyRow[] {
  const out: LegacyRow[] = [];
  result.rows.forEach((row, from) => {
    const r: Row = {};
    for (const c of result.cols) r[c] = (row.cells[c].v ?? null) as Value;
    const x = XWALK.find((w) => w.fhir_id === r['patient_id']);
    if (!x || (t.where && !t.where.f(r))) return;
    const vals: Row = {};
    for (const c of t.cols) vals[c.n] = c.f(r, x.pt_no);
    out.push({ vals, from, res: row.res });
  });
  return out;
}

// The big picture's last step: the tables meet again in SQL.
export const PICTURE_QUERY = `SELECT a.city,
  COUNT(*) AS patients
FROM patients p
JOIN patient_addresses a
  USING (patient_id)
WHERE p.gender = 'female'
GROUP BY a.city
ORDER BY a.city;`;

/** What PICTURE_QUERY returns, given the picture's patients and patient_addresses rows. */
export function pictureResult(patients: Row[], addresses: Row[]): { city: Value; patients: number }[] {
  const women = new Set(patients.filter((p) => p['gender'] === 'female').map((p) => p['patient_id']));
  const counts = new Map<Value, number>();
  for (const a of addresses) {
    if (!women.has(a['patient_id'])) continue;
    counts.set(a['city'], (counts.get(a['city']) ?? 0) + 1);
  }
  // SQLite sorts NULL first, then text.
  const order = (a: Value, b: Value) => (a === b ? 0 : a === null ? -1 : b === null ? 1 : String(a) < String(b) ? -1 : 1);
  return [...counts.keys()].sort(order).map((city) => ({ city, patients: counts.get(city) ?? 0 }));
}
