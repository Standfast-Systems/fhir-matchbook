import type { Party, Release } from '../../core/browsr/types';

// How a guide's facts read, shared by the table's rows and an interactive guide's header, so the
// two always say the same thing.

export type Tone = 'good' | 'ok' | 'warn' | 'plain';

const STATUS: Record<string, { text: string; tone: Tone }> = {
  normative: { text: 'Normative', tone: 'good' },
  'normative+trial-use': { text: 'Normative + trial use', tone: 'good' },
  'trial-use': { text: 'Trial use', tone: 'ok' },
  informative: { text: 'Informative', tone: 'plain' },
  release: { text: 'Release', tone: 'ok' },
  update: { text: 'Update', tone: 'ok' },
  corrected: { text: 'Corrected', tone: 'ok' },
  ballot: { text: 'Ballot', tone: 'warn' },
  draft: { text: 'Draft', tone: 'warn' },
  preview: { text: 'Preview', tone: 'warn' },
  'qa-preview': { text: 'Preview', tone: 'warn' },
  unlisted: { text: 'Unlisted', tone: 'warn' },
};

export const PARTY_NAME: Record<Party, string> = {
  patient: 'Patient',
  provider: 'Provider',
  payer: 'Payer',
};

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export function releaseStatus(r: Release): { text: string; tone: Tone } {
  const s = r.status;
  return s === null ? { text: 'Published', tone: 'ok' } : (STATUS[s] ?? { text: s, tone: 'plain' });
}

export function isR4Release(r: Release): boolean {
  return r.fhir.some((f) => f === 'R4' || f === 'R4B');
}

export function partyText(parties: readonly Party[]): string {
  if (!parties.length) return 'Other';
  if (parties.length === 3) return 'Everyone';
  return parties.map((p) => PARTY_NAME[p]).join(' + ');
}

export function monthYear(date?: string): string {
  const m = /^(\d{4})-(\d{2})/.exec(date ?? '');
  // Publishers without a version list publish no date; say so rather than leave a dash.
  return m ? `${MONTHS[Number(m[2]) - 1]} ${m[1]}` : 'date not published';
}
