// Checks the built Browsr data (public/data/guides.json, from `npm run data`), not hand-made guides.
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pickRelease } from '../src/core/browsr/scope.ts';
import type { Dataset } from '../src/core/browsr/types.ts';

const data = JSON.parse(readFileSync('public/data/guides.json', 'utf8')) as Dataset;

test('SQL on FHIR is one guide: its former package org.sql-on-fhir.ig folds into hl7.fhir.uv.sql-on-fhir', () => {
  const rows = data.guides.filter((g) => /sql-on-fhir/.test(g.id));
  assert.deepEqual(
    rows.map((g) => g.id),
    ['hl7.fhir.uv.sql-on-fhir'],
  );
  const [sof] = rows;
  assert.ok(sof.knownPublisher);
  const versions = sof.releases.map((r) => r.version);
  assert.ok(versions.includes('3.0.0-ballot'), 'keeps the v3 ballot');
  assert.ok(versions.includes('2.0.0'), 'takes in the v2 release published as org.sql-on-fhir.ig');
  assert.equal(new Set(versions).size, versions.length, 'one entry per version');

  // R5 and later only, so hidden by default; the R5 toggle brings in the published 2.0.0, which
  // stays the link with drafts on too, since a published release beats a ballot.
  assert.equal(pickRelease(sof, { drafts: false, r5: false }), null);
  for (const o of [
    { drafts: false, r5: true },
    { drafts: true, r5: true },
  ]) {
    const r = pickRelease(sof, o);
    assert.equal(r?.version, '2.0.0', JSON.stringify(o));
    assert.equal(r?.url, 'https://sql-on-fhir.org/ig/2.0.0');
  }
});
