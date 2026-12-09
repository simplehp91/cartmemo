import { normalizeReceiptName } from './normalize';
import { taxInclusivePrice } from './tax';
import type { TaxBasis, TaxGroup, UnitCode } from './types';

export interface ParsedLine {
  rawName: string;
  normalizedName: string;
  jan: string | null;
  packCount: number;
  sizeAmount: number | null;
  sizeUnit: UnitCode | null;
  sizeVerified: boolean;
  pricePreDiscountMinor: number | null;
  discountMinor: number | null;
  pricePostDiscountMinor: number | null;
  taxBasis: TaxBasis;
  taxRate: number | null;
  taxInclusiveMinor: number | null;
  taxEstimated: boolean;
  isPromo: boolean;
}

export interface ParsedReceipt {
  purchaseDate: string | null;
  storeHint: string | null;
  totalMinor: number | null;
  cartDiscountMinor: number;
  taxGroups: TaxGroup[];
  lines: ParsedLine[];
  warnings: string[];
}

interface SizePull {
  sizeAmount: number | null;
  sizeUnit: UnitCode | null;
  packCount: number;
  verified: boolean;
  rest: string;
}

const DATE_REIWA = /令和\s*(\d+)\s*年\s*(\d+)\s*月\s*(\d+)\s*日/;
const DATE_YMD = /(?<!\d)(\d{4})\s*[/.年-]\s*(\d{1,2})\s*[/.月-]\s*(\d{1,2})\s*日?/;
const DATE_YY = /(?:^|\s)(\d{2})\s*[/.]\s*(\d{1,2})\s*[/.]\s*(\d{1,2})(?:\s|$)/;

function pad(value: number): string {
  return String(value).padStart(2, '0');
}

/** Calendar-valid dates only, years 2000-2100. */
export function validIsoDate(year: number, month: number, day: number): string | null {
  if (!(year >= 2000 && year <= 2100) || !(month >= 1 && month <= 12) || !(day >= 1 && day <= 31)) return null;
  const probe = new Date(Date.UTC(year, month - 1, day));
  if (probe.getUTCFullYear() !== year || probe.getUTCMonth() !== month - 1 || probe.getUTCDate() !== day) return null;
  return `${year}-${pad(month)}-${pad(day)}`;
}

export function isIsoDate(text: string): boolean {
  const m = text.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  return !!m && validIsoDate(Number(m[1]), Number(m[2]), Number(m[3])) === text;
}

const PHONE = /(?:^|\D)0\d{1,4}-\d{1,4}-\d{3,4}(?!\d)/;

/** True for any line that looks like a date, valid or not, so it is never read as an item. */
function looksLikeDate(line: string): boolean {
  return DATE_REIWA.test(line) || DATE_YMD.test(line) || DATE_YY.test(line);
}

function parseDate(line: string): string | null {
  if (PHONE.test(line) || /^(TEL|電話|Tel|FAX)/i.test(line)) return null;
  const reiwa = line.match(DATE_REIWA);
  if (reiwa) return validIsoDate(2018 + Number(reiwa[1]), Number(reiwa[2]), Number(reiwa[3]));
  const ymd = line.match(DATE_YMD);
  if (ymd) return validIsoDate(Number(ymd[1]), Number(ymd[2]), Number(ymd[3]));
  const shortYear = line.match(DATE_YY);
  if (shortYear) return validIsoDate(2000 + Number(shortYear[1]), Number(shortYear[2]), Number(shortYear[3]));
  return null;
}

function convertAmount(value: number, unitToken: string): { amount: number; unit: UnitCode } {
  const token = unitToken.toLowerCase();
  if (token === 'kg') return { amount: Math.round(value * 1000), unit: 'g' };
  if (token === 'g') return { amount: Math.round(value), unit: 'g' };
  if (token === 'l') return { amount: Math.round(value * 1000), unit: 'ml' };
  if (token === 'ml') return { amount: Math.round(value), unit: 'ml' };
  return { amount: Math.round(value), unit: 'pc' };
}

function pullSize(line: string): SizePull {
  const pack = line.match(/(\d+(?:\.\d+)?)\s*(kg|g|ml|l|個|本|枚)\s*[x×*]\s*(\d+)/i);
  if (pack) {
    const converted = convertAmount(Number(pack[1]), pack[2]);
    return {
      sizeAmount: converted.amount,
      sizeUnit: converted.unit,
      packCount: Number(pack[3]),
      verified: true,
      rest: line.replace(pack[0], ' '),
    };
  }
  const single = line.match(/(\d+(?:\.\d+)?)\s*(kg|g|ml|l|個|本|枚)/i);
  if (single) {
    const converted = convertAmount(Number(single[1]), single[2]);
    return {
      sizeAmount: converted.amount,
      sizeUnit: converted.unit,
      packCount: 1,
      verified: true,
      rest: line.replace(single[0], ' '),
    };
  }
  return { sizeAmount: null, sizeUnit: null, packCount: 1, verified: false, rest: line };
}

/** GS1 mod-10 check for JAN-13 and JAN-8. */
export function validJan(code: string): boolean {
  if (!/^(\d{8}|\d{13})$/.test(code)) return false;
  const digits = code.split('').map(Number);
  const check = digits.pop() as number;
  let sum = 0;
  for (let i = digits.length - 1, w = 3; i >= 0; i -= 1, w = w === 3 ? 1 : 3) sum += digits[i] * w;
  return (10 - (sum % 10)) % 10 === check;
}

/** A 13-digit code, or an 8-digit code only when labelled JAN. The code is removed from the line either way; it is kept only when its check digit is valid. */
function pullJan(line: string): { jan: string | null; rest: string } {
  const match = line.match(/(?:JAN\s*[:：]?\s*)?(?<!\d)(\d{13})(?!\d)/i) ?? line.match(/JAN\s*[:：]?\s*(\d{8})(?!\d)/i);
  if (!match) return { jan: null, rest: line };
  return { jan: validJan(match[1]) ? match[1] : null, rest: line.replace(match[0], ' ') };
}

function pullPrice(line: string): { price: number | null; rest: string } {
  const match = line.match(/(?:¥|￥)?\s*(\d{1,7})\s*円?\s*$/);
  if (!match) return { price: null, rest: line };
  return { price: Number(match[1]), rest: line.slice(0, match.index).trim() };
}

function lineBasis(line: string, inherited: TaxBasis | null): TaxBasis {
  if (/税込|内税/.test(line)) return 'included';
  if (/税抜|外税/.test(line)) return 'excluded';
  return inherited ?? 'unknown';
}

function lineRate(line: string, starRate: number | null): number | null {
  if (/(?<!\d)8\s*%/.test(line)) return 0.08;
  if (/(?<!\d)10\s*%/.test(line)) return 0.1;
  if (/[※*＊]/.test(line) && starRate != null) return starRate;
  return null;
}

function isNoise(line: string): boolean {
  return /^(TEL|電話|レジ|担当|領収|お預|釣|ポイント|会員|クレジット|現金)/.test(line) || /内消費税|消費税/.test(line);
}

function isTotal(line: string): boolean {
  return /^(合\s*計|ご請求|お買上\s*計|お会計|総\s*合\s*計)/.test(line);
}

function isSubtotal(line: string): boolean {
  return /^小\s*計/.test(line);
}

const DISCOUNT_WORDS = /値引き|値引|割引き|割引|ネビキ|ワリビキ|クーポン|ディスカウント/;

function isPureDiscount(line: string): boolean {
  if (!DISCOUNT_WORDS.test(line)) return false;
  const stripped = line.replace(/値引き|値引|割引き|割引|ネビキ|ワリビキ|クーポン|ディスカウント|円|¥|￥|\d|%|OFF|off|[▲△▼▽▲△▼▽−－\s.,-]/g, '');
  return stripped.length === 0;
}

function discountPercent(line: string): number | null {
  const match = line.match(/(\d{1,3})\s*%/);
  if (!match) return null;
  const pct = Number(match[1]);
  return pct > 0 && pct <= 100 ? pct : null;
}

/** "2個 x 単248", "2コX単98": quantity detail of the previous item, not an item. */
const QUANTITY_LINE = /^(\d{1,3})\s*(?:個|コ|点|ヶ|ケ|本|枚)?\s*[x×*]\s*単?\s*(\d{1,7})\s*円?$/i;

function discountAmount(line: string): number | null {
  // "-50", "▲50", and the register style "50-" (trailing minus) all mean a 50-yen discount.
  const match = line.match(/[-−－▲△▼▽]\s*(\d{1,7})/) ?? line.match(/(\d{1,7})\s*[-−－]\s*$/);
  if (!match) return null;
  return Number(match[1]);
}

function stripTaxMarks(line: string): { basis: TaxBasis | null; rate: number | null; rest: string } {
  let basis: TaxBasis | null = null;
  if (/税込|内税/.test(line)) basis = 'included';
  else if (/税抜|外税|(?<=\d)\s*外(?![ぁ-んァ-ヶ一-龠])/.test(line)) basis = 'excluded';
  else if (/(?<=\d)\s*内(?![ぁ-んァ-ヶ一-龠])/.test(line)) basis = 'included';
  let rate: number | null = null;
  if (/(?<!\d)8\s*%/.test(line)) rate = 0.08;
  else if (/(?<!\d)10\s*%/.test(line)) rate = 0.1;
  const rest = line
    .replace(/(?<=\d)\s*[軽外内](?![ぁ-んァ-ヶ一-龠])/g, ' ')
    .replace(/税込|内税|税抜|外税|(?<!\d)8\s*%|(?<!\d)10\s*%|[※*＊]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return { basis, rate, rest };
}

function cleanName(rest: string): string {
  return rest
    .replace(/税込|内税|税抜|外税|(?<!\d)8\s*%|(?<!\d)10\s*%|[※*＊]/g, ' ')
    .replace(/[¥￥]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function applyTax(line: ParsedLine): ParsedLine {
  const paid = line.pricePostDiscountMinor;
  const tax = taxInclusivePrice({ priceMinor: paid, basis: line.taxBasis, rate: line.taxRate });
  return {
    ...line,
    taxInclusiveMinor: tax.taxInclusiveMinor,
    taxEstimated: tax.taxEstimated,
  };
}

function parseTaxGroup(line: string, inherited: TaxBasis | null): TaxGroup | null {
  const match = line.match(/(?<!\d)(8|10)\s*%\s*対象\D*(\d{1,7})/);
  if (!match) return null;
  const basis: TaxBasis = /外税|税抜/.test(line) ? 'excluded' : /内税|税込/.test(line) ? 'included' : (inherited ?? 'unknown');
  return {
    rate: match[1] === '8' ? 0.08 : 0.1,
    basis,
    taxableMinor: Number(match[2]),
    taxMinor: null,
  };
}

/**
 * Parse Japanese receipt text. Sizes are taken only from an explicit unit token.
 * Tax basis is taken only from 税込/内税/税抜/外税 or a receipt-level note.
 * Item names are never used to guess grams, millilitres, or a tax rate.
 */
export function parseJapaneseReceipt(raw: string): ParsedReceipt {
  const text = raw.normalize('NFKC').replace(/\r/g, '').replace(/(\d)[,，](?=\d{3}(?!\d))/g, '$1');
  const sourceLines = text
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line.length > 0);

  let inherited: TaxBasis | null = null;
  let starRate: number | null = null;
  for (const line of sourceLines) {
    if (/価格は税込|全て税込|全品税込|税込価格/.test(line)) inherited = 'included';
    else if (/価格は税抜|全て税抜|外税表示/.test(line)) inherited = 'excluded';
    if (/[※*＊].{0,16}8\s*%/.test(line)) starRate = 0.08;
    if (/[※*＊].{0,16}10\s*%/.test(line) && starRate == null) starRate = 0.1;
  }

  const lines: ParsedLine[] = [];
  const taxGroups: TaxGroup[] = [];
  let purchaseDate: string | null = null;
  let storeHint: string | null = null;
  let totalMinor: number | null = null;
  let cartDiscountMinor = 0;
  let seenSubtotal = false;

  let pendingJan: string | null = null;
  const warnings: string[] = [];

  for (const line of sourceLines) {
    if (PHONE.test(line) || /^(TEL|電話|FAX)/i.test(line)) continue;
    if (looksLikeDate(line)) {
      if (!purchaseDate) purchaseDate = parseDate(line);
      continue;
    }
    const group = parseTaxGroup(line, inherited);
    if (group) {
      taxGroups.push(group);
      continue;
    }
    if (isTotal(line)) {
      totalMinor = pullPrice(line).price;
      seenSubtotal = true;
      continue;
    }
    if (isSubtotal(line)) {
      seenSubtotal = true;
      continue;
    }
    if (isNoise(line) || /価格は税込|価格は税抜|全て税込|軽減税率/.test(line)) continue;

    const quantity = line.match(QUANTITY_LINE);
    if (quantity && lines.length > 0) {
      const item = lines[lines.length - 1];
      const unit = Number(quantity[2]);
      const count = Number(quantity[1]);
      // The receipt printed the multiplied price on the item line; store the single-pack price.
      if (item.pricePreDiscountMinor === unit * count) {
        item.pricePreDiscountMinor = unit;
        item.pricePostDiscountMinor = unit;
        Object.assign(item, applyTax(item));
      }
      continue;
    }

    if (isPureDiscount(line)) {
      const item = lines[lines.length - 1];
      const percent = discountPercent(line);
      const amount =
        percent != null && item?.pricePreDiscountMinor != null
          ? Math.round((item.pricePreDiscountMinor * percent) / 100)
          : percent != null
            ? null
            : (discountAmount(line) ?? pullPrice(line).price);
      const cartLevel = seenSubtotal || /クーポン/.test(line) || lines.length === 0;
      if (amount != null && !cartLevel && item?.pricePreDiscountMinor != null) {
        const already = item.discountMinor ?? 0;
        const total = Math.min(item.pricePreDiscountMinor, already + amount);
        if (already + amount > item.pricePreDiscountMinor && !warnings.includes('discount_exceeds_price')) {
          warnings.push('discount_exceeds_price');
        }
        item.discountMinor = total;
        item.pricePostDiscountMinor = item.pricePreDiscountMinor - total;
        item.isPromo = true;
        Object.assign(item, applyTax(item));
        continue;
      }
      if (amount != null) cartDiscountMinor += amount;
      continue;
    }

    const janPull = pullJan(line);
    if (janPull.rest !== line && /^\s*$/.test(janPull.rest)) {
      // A JAN printed alone belongs to the next item.
      pendingJan = janPull.jan;
      continue;
    }
    const sizePull = pullSize(janPull.rest);
    const marked = stripTaxMarks(sizePull.rest);
    const pricePull = pullPrice(marked.rest);
    const name = cleanName(pricePull.rest);
    if (!name || pricePull.price == null) {
      if (!storeHint && name && pricePull.price == null && !parseDate(line) && line.length <= 40 && !/税込|税抜|対象/.test(line)) {
        storeHint = name;
      } else if (!storeHint && !parseDate(line) && line.length <= 40 && !/\d/.test(line)) {
        storeHint = line;
      }
      continue;
    }

    const basis = marked.basis ?? lineBasis(line, inherited);
    const promo = /特価|見切|タイムセール|半額|値引|割引|ネビキ|ワリビキ/.test(line);
    const parsed = applyTax({
      rawName: line,
      normalizedName: normalizeReceiptName(name),
      jan: janPull.jan ?? pendingJan,
      packCount: sizePull.packCount,
      sizeAmount: sizePull.sizeAmount,
      sizeUnit: sizePull.sizeUnit,
      sizeVerified: sizePull.verified,
      pricePreDiscountMinor: pricePull.price,
      discountMinor: promo ? null : null,
      pricePostDiscountMinor: pricePull.price,
      taxBasis: basis,
      taxRate: marked.rate ?? lineRate(line, starRate),
      taxInclusiveMinor: null,
      taxEstimated: false,
      isPromo: promo,
    });
    pendingJan = null;
    lines.push(parsed);
  }

  if (!storeHint) warnings.push('missing_store');
  if (!purchaseDate) warnings.push('missing_date');
  if (totalMinor == null) warnings.push('missing_total');

  return {
    purchaseDate,
    storeHint,
    totalMinor,
    cartDiscountMinor,
    taxGroups,
    lines,
    warnings,
  };
}
