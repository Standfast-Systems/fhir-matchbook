// Lays a FHIR resource out as indented JSON lines, keeping the path of every primitive value so
// the walkthrough can mark and trace it. Any short value, however it nests, stays on one line, so
// a record fits in a narrow column.

import type { JsonPath } from './fhirpath.ts';

export const pathKey = (p: JsonPath) => p.join('/');

export type JsonPart =
  | { kind: 'key'; text: string }
  | { kind: 'punct'; text: string }
  | { kind: 'val'; text: string; key: string };

export interface JsonLine {
  depth: number;
  parts: JsonPart[];
  /** Keys of the array items this line sits inside (a forEach row's context lights these). */
  blocks: string[];
}

const isPrim = (v: unknown) => v === null || typeof v !== 'object';

/**
 * `nested`: a short value sits on one line however it nests (the walkthrough's narrow column).
 * Without it, only lists of primitives and short flat objects do (the big picture).
 */
export function jsonLines(resource: unknown, opts: { nested?: boolean } = {}): JsonLine[] {
  const out: JsonLine[] = [];
  const val = (v: unknown, p: JsonPath): JsonPart => ({ kind: 'val', text: JSON.stringify(v), key: pathKey(p) });
  const primList = (v: unknown) => Array.isArray(v) && v.every(isPrim);
  const flat = (v: unknown) => !Array.isArray(v) && Object.values(v as object).every(isPrim);
  /** Fits on one line. */
  const short = (v: unknown) =>
    primList(v) || (JSON.stringify(v).length <= 58 && (opts.nested || flat(v)));

  /** A value on one line, every primitive still marked with its own path. */
  const inline = (v: unknown, p: JsonPath): JsonPart[] => {
    if (isPrim(v)) return [val(v, p)];
    if (Array.isArray(v))
      return [
        { kind: 'punct', text: '[' },
        ...v.flatMap((x, n): JsonPart[] => [...(n ? [{ kind: 'punct' as const, text: ', ' }] : []), ...inline(x, [...p, n])]),
        { kind: 'punct', text: ']' },
      ];
    const ks = Object.keys(v as Record<string, unknown>);
    return [
      ...ks.flatMap((k, n): JsonPart[] => [
        { kind: 'punct', text: n ? ', ' : '{ ' },
        { kind: 'key', text: JSON.stringify(k) },
        { kind: 'punct', text: ': ' },
        ...inline((v as Record<string, unknown>)[k], [...p, k]),
      ]),
      { kind: 'punct', text: ' }' },
    ];
  };

  const block = (v: unknown, p: JsonPath, depth: number, key: JsonPart[], comma: string, blocks: string[]) => {
    const line = (parts: JsonPart[]) => out.push({ depth, parts, blocks });
    const c: JsonPart[] = comma ? [{ kind: 'punct', text: comma }] : [];
    if (p.length && short(v)) return line([...key, ...inline(v, p), ...c]);
    if (Array.isArray(v)) {
      line([...key, { kind: 'punct', text: '[' }]);
      v.forEach((x, n) =>
        block(x, [...p, n], depth + 1, [], n < v.length - 1 ? ',' : '', [...blocks, pathKey([...p, n])]),
      );
      return line([{ kind: 'punct', text: ']' }, ...c]);
    }
    const o = v as Record<string, unknown>;
    const ks = Object.keys(o);
    line([...key, { kind: 'punct', text: '{' }]);
    ks.forEach((k, n) =>
      block(
        o[k],
        [...p, k],
        depth + 1,
        [
          { kind: 'key', text: JSON.stringify(k) },
          { kind: 'punct', text: ': ' },
        ],
        n < ks.length - 1 ? ',' : '',
        blocks,
      ),
    );
    return line([{ kind: 'punct', text: '}' }, ...c]);
  };

  block(resource, [], 0, [], '', []);
  return out;
}
