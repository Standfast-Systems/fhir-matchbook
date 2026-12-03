// Lays a FHIR resource out as indented JSON lines, keeping the path of every primitive value so
// the walkthrough can mark and trace it. Short flat objects and lists of primitives stay on one
// line, as in the prototype, so a record fits on screen.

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

export function jsonLines(resource: unknown): JsonLine[] {
  const out: JsonLine[] = [];
  const val = (v: unknown, p: JsonPath): JsonPart => ({ kind: 'val', text: JSON.stringify(v), key: pathKey(p) });
  const flat = (v: Record<string, unknown>) =>
    Object.values(v).every(isPrim) && JSON.stringify(v).length <= 58;

  const block = (v: unknown, p: JsonPath, depth: number, key: JsonPart[], comma: string, blocks: string[]) => {
    const line = (parts: JsonPart[]) => out.push({ depth, parts, blocks });
    const c: JsonPart[] = comma ? [{ kind: 'punct', text: comma }] : [];
    if (isPrim(v)) return line([...key, val(v, p), ...c]);
    if (Array.isArray(v)) {
      if (v.every(isPrim)) {
        const items = v.flatMap((x, n): JsonPart[] => [
          ...(n ? [{ kind: 'punct' as const, text: ', ' }] : []),
          val(x, [...p, n]),
        ]);
        return line([...key, { kind: 'punct', text: '[' }, ...items, { kind: 'punct', text: ']' }, ...c]);
      }
      line([...key, { kind: 'punct', text: '[' }]);
      v.forEach((x, n) =>
        block(x, [...p, n], depth + 1, [], n < v.length - 1 ? ',' : '', [...blocks, pathKey([...p, n])]),
      );
      return line([{ kind: 'punct', text: ']' }, ...c]);
    }
    const o = v as Record<string, unknown>;
    const ks = Object.keys(o);
    if (flat(o)) {
      const inner = ks.flatMap((k, n): JsonPart[] => [
        { kind: 'punct', text: n ? ', ' : '{ ' },
        { kind: 'key', text: JSON.stringify(k) },
        { kind: 'punct', text: ': ' },
        val(o[k], [...p, k]),
      ]);
      return line([...key, ...inner, { kind: 'punct', text: ' }' }, ...c]);
    }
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
