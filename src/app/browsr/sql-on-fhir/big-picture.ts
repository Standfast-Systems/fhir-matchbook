import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { PICTURE_RECORD, PICTURE_VIEWS } from '../../../core/sof/examples';
import { jsonLines, pathKey } from '../../../core/sof/json-lines';
import { PICTURE_QUERY, pictureResult, type Row } from '../../../core/sof/legacy';
import { plainRows, runView, type Select } from '../../../core/sof/runner';

// The recipes run on the picture's record, so every value and row below is computed, not drawn.
const EXCERPT = PICTURE_RECORD;

const TABLES = PICTURE_VIEWS.map((def, color) => {
  const result = runView(def, [EXCERPT]);
  return { name: def.name, color, def, result, rows: plainRows(result) };
});

/** Which table each JSON value lands in, by path: its colour index. */
const LANDS = new Map<string, number>();
for (const t of TABLES)
  for (const row of t.result.rows)
    for (const c of t.result.cols) for (const p of row.cells[c].out) if (!LANDS.has(pathKey(p))) LANDS.set(pathKey(p), t.color);

/** A recipe in two or three short lines: its forEach, if any, and its column names. */
function recipe(selects: Select[]) {
  const each = selects.map((s) => s.forEach).find(Boolean);
  const cols = selects.flatMap((s) => (s.column ?? []).map((c) => c.name));
  return { each, cols: cols.join(', ') };
}

@Component({
  selector: 'app-sof-big-picture',
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './big-picture.html',
  styleUrl: './big-picture.scss',
})
export class SofBigPicture {
  /** Tag v3 additions while v3 is in ballot. */
  readonly v3Tag = input(true);

  protected readonly lines = jsonLines(EXCERPT);
  protected readonly lands = LANDS;
  protected readonly tables = TABLES;
  protected readonly recipes = TABLES.map((t) => ({ name: t.name, color: t.color, ...recipe(t.def.select) }));
  protected readonly query = PICTURE_QUERY;
  protected readonly result = pictureResult(TABLES[0].rows as Row[], TABLES[1].rows as Row[]);

  protected landsIn(key: string): string | null {
    const c = this.lands.get(key);
    return c === undefined ? null : 'v-' + c;
  }

  /** A table cell's colour: the table its JSON value lands in first (patient_id is the patients' id). */
  protected cellLands(t: (typeof TABLES)[number], row: number, col: string): string | null {
    const p = t.result.rows[row]?.cells[col]?.out[0];
    return p ? this.landsIn(pathKey(p)) : null;
  }

  protected rowsLabel(n: number): string {
    return n === 1 ? '1 row' : `${n} rows`;
  }

  protected cell(v: unknown): string {
    return v === null || v === undefined ? 'NULL' : String(v);
  }
}
