/** NFKC folds full-width digits, half-width katakana, and compatibility spaces. */
export function normalizeReceiptName(raw: string): string {
  return raw
    .normalize('NFKC')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

export function foldForMatch(raw: string): string {
  return normalizeReceiptName(raw).replace(/[・･.\-_/]/g, '');
}
