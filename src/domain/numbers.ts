/**
 * Parse a number typed by a person: full-width digits (１００), a decimal comma (1,5), thousands separators
 * (1,234.5 / 1.234,5) and stray spaces. Returns null when the text is not a plain non-negative number.
 */
export function parseDecimal(input: string): number | null {
  const text = input.normalize('NFKC').replace(/[\s\u00a0']/g, '');
  if (!text || !/^\d[\d.,]*$|^[.,]\d+$/.test(text)) return null;
  const lastComma = text.lastIndexOf(',');
  const lastDot = text.lastIndexOf('.');
  const lastSep = Math.max(lastComma, lastDot);
  let normalized: string;
  if (lastSep < 0) {
    normalized = text;
  } else {
    const sep = text[lastSep];
    const other = sep === ',' ? '.' : ',';
    const count = text.split(sep as string).length - 1;
    const digitsAfter = text.length - lastSep - 1;
    const hasOther = text.includes(other);
    // "1,234" with no other separator and exactly three digits after is a thousands group; "1,5" / "0.25" is a decimal.
    const thousands = !hasOther && count === 1 && digitsAfter === 3 && lastSep > 0 && sep === ',';
    if (count > 1 && !hasOther) normalized = text.split(sep as string).join('');
    else if (thousands) normalized = text.replace(',', '');
    else normalized = text.split(other).join('').replace(sep as string, '.');
  }
  const value = Number(normalized);
  return Number.isFinite(value) && value >= 0 ? value : null;
}

/** True when the field has text that is not a number (so the UI can say "invalid", not "missing"). */
export function isInvalidNumberText(input: string): boolean {
  return input.trim().length > 0 && parseDecimal(input) == null;
}
