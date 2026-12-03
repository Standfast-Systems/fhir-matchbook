// SQL on FHIR v3 is in ballot. The guide may name v3's additions, each tagged "v3, in ballot", but
// teaches the published v2.0.0. The tag reads the same guide data as the table's row, so it drops
// off by itself once a refreshed snapshot carries a published v3.

import { isPublished } from '../browsr/scope.ts';
import type { Guide } from '../browsr/types.ts';

/** True while the guide has no published 3.x release (or the guide list hasn't loaded). */
export function v3InBallot(g: Guide | null | undefined): boolean {
  if (!g) return true;
  return !g.releases.some((r) => r.version.startsWith('3.') && isPublished(r));
}
