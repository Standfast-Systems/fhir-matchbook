// The official SQL on FHIR reference runner and its shared test suite, at a pinned commit.
//
// The SQL on FHIR guide's view rows must equal what the reference runner produces, and
// test/sof.test.ts checks that. The runner isn't published as a usable npm package, so this fetches
// the repository at one commit into .cache/ (nothing third-party is committed here). Its
// dependencies, fhirpath and ajv, are devDependencies at the versions the runner pins.
//
//   node scripts/sof-reference.ts      # fetch into .cache (tests also do this on first run)
//
// To move to a newer runner: change COMMIT, run the tests, and read any difference before
// accepting it.

import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { readTgz } from './lib/tar.ts';

export const REPO = 'FHIR/sql-on-fhir.js';
export const COMMIT = '7fba7909f34b090059e2e715ee7e30df30fa7f9c'; // main, 2026-11-10

const DIR = join(import.meta.dirname, '..', '.cache', 'sof-reference', COMMIT);
const WANT = /^(sof-js\/src\/(index|path|validate)\.js|tests\/[^/]+\.json|LICENSE\.md)$/;

/** Fetch (once) and return the folder holding `sof-js/src/*.js` and `tests/*.json`. */
export async function referenceDir(): Promise<string> {
  const marker = join(DIR, '.complete');
  if (existsSync(marker)) return DIR;
  const url = `https://codeload.github.com/${REPO}/tar.gz/${COMMIT}`;
  const res = await fetch(url, { signal: AbortSignal.timeout(120_000) });
  if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`);
  const tgz = Buffer.from(await res.arrayBuffer());
  // GitHub's archive puts everything under "<repo>-<commit>/".
  const strip = (p: string) => p.replace(/^[^/]+\//, '');
  const files = readTgz(tgz, (p) => WANT.test(strip(p)));
  if (!files.some((f) => strip(f.path) === 'sof-js/src/index.js')) throw new Error(`${url}: no sof-js/src/index.js`);
  for (const f of files) {
    const out = join(DIR, strip(f.path));
    mkdirSync(dirname(out), { recursive: true });
    writeFileSync(out, f.data);
  }
  // A package.json so Node reads the runner's files as ES modules.
  writeFileSync(join(DIR, 'sof-js', 'package.json'), '{ "type": "module" }\n');
  writeFileSync(marker, new Date().toISOString() + '\n');
  return DIR;
}

export type Evaluate = (def: unknown, resources: unknown, forTest?: boolean) => Record<string, unknown>[];

/** The reference runner's `evaluate(viewDefinition, resources)`. */
export async function referenceEvaluate(): Promise<Evaluate> {
  const dir = await referenceDir();
  const mod = (await import(pathToFileURL(join(dir, 'sof-js', 'src', 'index.js')).href)) as { evaluate: Evaluate };
  return mod.evaluate;
}

if (import.meta.main) console.log(await referenceDir());
