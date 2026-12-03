// A small FHIRPath subset that remembers where each value came from.
//
// It covers only what the SQL on FHIR walkthrough's views use: paths, indexers, `=`, `!=`, `and`,
// `or`, literals, and the functions first, where, exists, empty, not, ofType, getResourceKey and
// getReferenceKey. Every value it returns carries the JSON path it was read from, so the page can
// light up the source of a cell. test/sof.test.ts checks its rows against the official reference
// runner and the shared test suite.

/** A step into a JSON document: an object key or an array index. */
export type Seg = string | number;
export type JsonPath = Seg[];

/** One value in a FHIRPath collection, with the path it came from (null for computed values). */
export interface Item {
  v: unknown;
  p: JsonPath | null;
  /** The choice type a polymorphic element was read as (effectiveDateTime → "DateTime"). */
  t?: string;
}

/** Evaluation context: `read` collects paths of primitives the expression looked at. */
export interface Env {
  read: JsonPath[];
  reading?: boolean;
}

type Token =
  | { t: 'str'; v: string }
  | { t: 'num'; v: number }
  | { t: 'op'; v: string }
  | { t: 'id'; v: string };

interface Step {
  name: string;
  args: Ast[] | null;
  idx: number[];
}

export type Ast =
  | { k: 'lit'; v: string | number | boolean }
  | { k: 'bin'; op: string; l: Ast; r: Ast }
  | { k: 'path'; steps: Step[] };

function tokenize(src: string): Token[] {
  const re = /\s*(?:('(?:[^'\\]|\\.)*')|(\d+(?:\.\d+)?)|(!=|[=.()\[\],])|([$%]?[A-Za-z_][A-Za-z0-9_]*))/y;
  const out: Token[] = [];
  re.lastIndex = 0;
  while (re.lastIndex < src.length) {
    const at = re.lastIndex;
    const m = re.exec(src);
    if (!m) {
      if (/^\s*$/.test(src.slice(at))) break;
      throw new Error('Cannot read FHIRPath at: ' + src.slice(at));
    }
    if (m[1] !== undefined) out.push({ t: 'str', v: m[1].slice(1, -1) });
    else if (m[2] !== undefined) out.push({ t: 'num', v: Number(m[2]) });
    else if (m[3] !== undefined) out.push({ t: 'op', v: m[3] });
    else out.push({ t: 'id', v: m[4] });
  }
  return out;
}

const AST = new Map<string, Ast>();

export function parse(src: string): Ast {
  const hit = AST.get(src);
  if (hit) return hit;
  const tk = tokenize(src);
  let i = 0;
  const peek = (v: string) => {
    const t = tk[i];
    return !!t && t.v === v && (t.t === 'op' || t.t === 'id');
  };
  const eat = (v: string) => {
    if (!peek(v)) throw new Error('Expected ' + v + ' in ' + src);
    i++;
  };
  const or = (): Ast => {
    let l = and();
    while (peek('or')) {
      i++;
      l = { k: 'bin', op: 'or', l, r: and() };
    }
    return l;
  };
  const and = (): Ast => {
    let l = eq();
    while (peek('and')) {
      i++;
      l = { k: 'bin', op: 'and', l, r: eq() };
    }
    return l;
  };
  const eq = (): Ast => {
    const l = term();
    if (peek('=') || peek('!=')) {
      const op = String(tk[i++].v);
      return { k: 'bin', op, l, r: term() };
    }
    return l;
  };
  const term = (): Ast => {
    const t = tk[i];
    if (!t) throw new Error('Unexpected end of ' + src);
    if (t.t === 'str' || t.t === 'num') {
      i++;
      return { k: 'lit', v: t.v };
    }
    if (t.t === 'id' && (t.v === 'true' || t.v === 'false')) {
      i++;
      return { k: 'lit', v: t.v === 'true' };
    }
    const steps = [step()];
    while (peek('.')) {
      i++;
      steps.push(step());
    }
    return { k: 'path', steps };
  };
  const step = (): Step => {
    const t = tk[i++];
    if (!t || t.t !== 'id') throw new Error('Expected a name in ' + src);
    const s: Step = { name: t.v, args: null, idx: [] };
    if (peek('(')) {
      i++;
      s.args = [];
      while (!peek(')')) {
        s.args.push(or());
        if (peek(',')) i++;
      }
      eat(')');
    }
    while (peek('[')) {
      i++;
      const n = tk[i++];
      if (!n || n.t !== 'num') throw new Error('Expected an index in ' + src);
      s.idx.push(n.v);
      eat(']');
    }
    return s;
  };
  const ast = or();
  if (i < tk.length) throw new Error('Unexpected ' + tk[i].v + ' in ' + src);
  AST.set(src, ast);
  return ast;
}

const isObj = (v: unknown): v is Record<string, unknown> =>
  v !== null && typeof v === 'object' && !Array.isArray(v);

export const truthy = (c: Item[]) => c.length > 0 && c.every((x) => x.v === true);

/** Child `name` of each item, unwrapping arrays and FHIR choice types (value → valueQuantity). */
function nav(it: Item, name: string, env: Env): Item[] {
  const v = it.v;
  if (!isObj(v)) return [];
  let key = name;
  let type: string | undefined;
  if (!(name in v)) {
    const found = Object.keys(v).find(
      (k) => k.startsWith(name) && k.length > name.length && /[A-Z]/.test(k[name.length]),
    );
    if (!found) return [];
    key = found;
    type = key.slice(name.length);
  }
  const base = it.p ? [...it.p, key] : null;
  const val = v[key];
  const res: Item[] = Array.isArray(val)
    ? val.map((x, n) => ({ v: x, p: base && [...base, n], t: type }))
    : [{ v: val, p: base, t: type }];
  if (env.reading) for (const x of res) if (x.v === null || typeof x.v !== 'object') if (x.p) env.read.push(x.p);
  return res;
}

export function evaluate(ast: Ast, focus: Item[], env: Env): Item[] {
  if (ast.k === 'lit') return [{ v: ast.v, p: null }];
  if (ast.k === 'bin') {
    const l = evaluate(ast.l, focus, env);
    const r = evaluate(ast.r, focus, env);
    if (ast.op === 'and') return [{ v: truthy(l) && truthy(r), p: null }];
    if (ast.op === 'or') return [{ v: truthy(l) || truthy(r), p: null }];
    if (!l.length || !r.length) return [];
    const same = l.length === r.length && l.every((x, n) => x.v === r[n].v);
    return [{ v: ast.op === '=' ? same : !same, p: null }];
  }
  let cur = focus;
  for (const s of ast.steps) {
    if (s.name === '$this') {
      /* the focus stays */
    } else if (s.args === null) cur = cur.flatMap((it) => nav(it, s.name, env));
    else cur = call(s, cur, env);
    for (const n of s.idx) cur = cur[n] === undefined ? [] : [cur[n]];
  }
  return cur;
}

function call(s: Step, cur: Item[], env: Env): Item[] {
  const a = s.args ?? [];
  const first = a[0];
  const name1 = first && first.k === 'path' ? first.steps[0].name : undefined;
  const inner: Env = { ...env, reading: true };
  switch (s.name) {
    case 'first':
      return cur.slice(0, 1);
    case 'where':
      return cur.filter((it) => truthy(evaluate(a[0], [it], inner)));
    case 'exists':
      return [{ v: a.length ? cur.some((it) => truthy(evaluate(a[0], [it], inner))) : cur.length > 0, p: null }];
    case 'empty':
      return [{ v: cur.length === 0, p: null }];
    case 'not':
      return cur.length ? [{ v: !truthy(cur), p: null }] : [];
    case 'ofType':
      return cur.filter((it) => !!it.t && !!name1 && it.t.toLowerCase() === name1.toLowerCase());
    case 'getResourceKey':
      return cur.map((it) => ({ v: isObj(it.v) ? it.v['id'] : undefined, p: it.p && [...it.p, 'id'] }));
    case 'getReferenceKey':
      return cur.flatMap((it) => {
        const ref = isObj(it.v) ? it.v['reference'] : undefined;
        if (typeof ref !== 'string') return [];
        const parts = ref.split('/_history')[0].split('/');
        if (name1 && parts[parts.length - 2] !== name1) return [];
        return [{ v: parts[parts.length - 1], p: it.p && [...it.p, 'reference'] }];
      });
    default:
      throw new Error('This guide does not implement ' + s.name + '()');
  }
}

/** The FHIRPath functions this subset implements, for checking views and picking suite tests. */
export const FUNCTIONS = [
  'first',
  'where',
  'exists',
  'empty',
  'not',
  'ofType',
  'getResourceKey',
  'getReferenceKey',
] as const;
