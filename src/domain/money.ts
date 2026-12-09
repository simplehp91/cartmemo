import type { CurrencyCode } from './types';

/** The pilot prices everything in yen; other currencies are not mixed into the price book. */
export const PILOT_CURRENCY: CurrencyCode = 'JPY';

export function minorScale(currency: CurrencyCode): number {
  return currency === 'USD' ? 100 : 1;
}

function groupDigits(value: number, separator: string): string {
  return value.toString().replace(/\B(?=(\d{3})+(?!\d))/g, separator);
}

/** Parse a user-entered price into minor units. Returns null when the text is empty or not a number. */
export function parseMoney(input: string, currency: CurrencyCode): number | null {
  const cleaned = input.normalize('NFKC').trim();
  if (!cleaned) return null;
  if (/[-−]/.test(cleaned)) return null; // prices are never negative
  const numeric = cleaned.replace(/[^\d.,]/g, '');
  if (!numeric) return null;
  if (currency === 'JPY' && /\.\d/.test(numeric)) return null; // yen has no decimals
  const minor = currency === 'USD' ? parseUsd(numeric) : parseZeroDecimal(numeric);
  return minor;
}

function parseZeroDecimal(numeric: string): number | null {
  const digits = numeric.replace(/[.,]/g, '');
  if (!/^\d+$/.test(digits)) return null;
  return Number(digits);
}

function parseUsd(numeric: string): number | null {
  const lastComma = numeric.lastIndexOf(',');
  const lastDot = numeric.lastIndexOf('.');
  let whole = numeric;
  let fraction = '';
  if (lastComma > lastDot && numeric.length - lastComma - 1 > 0 && numeric.length - lastComma - 1 <= 2) {
    whole = numeric.slice(0, lastComma).replace(/[.,]/g, '');
    fraction = numeric.slice(lastComma + 1);
  } else if (lastDot > lastComma && numeric.length - lastDot - 1 > 0 && numeric.length - lastDot - 1 <= 2) {
    whole = numeric.slice(0, lastDot).replace(/[.,]/g, '');
    fraction = numeric.slice(lastDot + 1);
  } else {
    whole = numeric.replace(/[.,]/g, '');
  }
  if (!/^\d+$/.test(whole) || (fraction !== '' && !/^\d+$/.test(fraction))) return null;
  const cents = Number(whole) * 100 + Number((fraction + '00').slice(0, 2));
  return cents;
}

export function formatMoney(minor: number, currency: CurrencyCode): string {
  const sign = minor < 0 ? '-' : '';
  const abs = Math.abs(Math.round(minor));
  if (currency === 'JPY') return `${sign}¥${groupDigits(abs, ',')}`;
  if (currency === 'VND') return `${sign}${groupDigits(abs, '.')}₫`;
  const dollars = Math.floor(abs / 100);
  const cents = String(abs % 100).padStart(2, '0');
  return `${sign}$${groupDigits(dollars, ',')}.${cents}`;
}

/** Unit prices may be fractional yen. `amount` is in major units for USD and minor units for JPY/VND. */
export function formatUnitAmount(amount: number, currency: CurrencyCode): string {
  if (currency === 'USD') {
    const fixed = (Math.round(amount * 100) / 100).toFixed(2);
    const [dollars, cents] = fixed.split('.');
    return `$${groupDigits(Number(dollars), ',')}.${cents}`;
  }
  if (currency === 'VND') return `${groupDigits(Math.round(amount), '.')}₫`;
  const rounded = Math.round(amount * 100) / 100;
  if (Number.isInteger(rounded)) return `¥${groupDigits(rounded, ',')}`;
  const [whole, fraction] = rounded.toFixed(2).replace(/0+$/, '').split('.');
  return `¥${groupDigits(Number(whole), ',')}.${fraction}`;
}
