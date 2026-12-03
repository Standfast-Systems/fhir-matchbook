/** Split copy on `backticks` into plain and code pieces, so short asides can name keywords. */
export function codeSplit(s: string): { text: string; code: boolean }[] {
  return s.split('`').map((text, n) => ({ text, code: n % 2 === 1 }));
}
