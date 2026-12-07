import { describe, expect, it } from 'vitest';
import { applyMatches } from './match';
import { parseJapaneseReceipt } from './receiptParse';
import { blankReceiptLine } from './review';
import { reconcileTaxGroups, taxInclusivePrice } from './tax';
import type { Alias, ProductLine } from './types';

const included = `
イオン渋谷店
2026年12月6日
価格は税込
※印は軽減税率8%
牛乳 1000ml ¥248 ※
卵 10個 ¥298
ポテトチップス 85g ¥158
値引 -20
クーポン値引 -50
合計 ¥684
(8%対象 ¥426 内消費税 ¥31)
(10%対象 ¥258 内消費税 ¥23)
`;

describe('Japanese receipt parser', () => {
  it('keeps tax-included prices, attaches an item discount, and does not split a coupon', () => {
    const parsed = parseJapaneseReceipt(included);
    expect(parsed.storeHint).toBe('イオン渋谷店');
    expect(parsed.purchaseDate).toBe('2026-12-06');
    expect(parsed.totalMinor).toBe(684);
    expect(parsed.cartDiscountMinor).toBe(50);
    expect(parsed.taxGroups.map((group) => group.rate)).toEqual([0.08, 0.1]);

    const milk = parsed.lines.find((line) => line.normalizedName === '牛乳');
    expect(milk).toMatchObject({
      sizeAmount: 1000,
      sizeUnit: 'ml',
      sizeVerified: true,
      taxBasis: 'included',
      taxRate: 0.08,
      taxInclusiveMinor: 248,
      taxEstimated: false,
      isPromo: false,
      pricePostDiscountMinor: 248,
    });

    const chips = parsed.lines.find((line) => line.normalizedName === 'ポテトチップス');
    expect(chips).toMatchObject({
      sizeAmount: 85,
      sizeVerified: true,
      pricePreDiscountMinor: 158,
      discountMinor: 20,
      pricePostDiscountMinor: 138,
      isPromo: true,
    });
    expect(parsed.lines.reduce((sum, line) => sum + (line.discountMinor ?? 0), 0)).toBe(20);

    const recon = reconcileTaxGroups(parsed.lines, parsed.taxGroups);
    expect(recon.every((row) => row.deltaMinor !== 0 || row.groupTaxableMinor != null)).toBe(true);
    expect(parsed.lines.some((line) => line.taxInclusiveMinor === 31)).toBe(false);
  });

  it('converts a printed pre-tax price with its printed rate and labels the result an estimate', () => {
    const parsed = parseJapaneseReceipt('価格は税込\n食パン 500g×2 ¥398 税抜 8%');
    const bread = parsed.lines[0];
    expect(bread.packCount).toBe(2);
    expect(bread.sizeAmount).toBe(500);
    expect(bread.sizeUnit).toBe('g');
    expect(bread.taxBasis).toBe('excluded');
    expect(bread.taxRate).toBe(0.08);
    expect(bread.taxEstimated).toBe(true);
    expect(bread.taxInclusiveMinor).toBe(430);
  });

  it('does not guess a tax basis or a size from the item name', () => {
    const parsed = parseJapaneseReceipt('西友三軒茶屋店\n令和8年12月7日\n弁当 580\n牛乳');
    const bento = parsed.lines[0];
    expect(bento.taxBasis).toBe('unknown');
    expect(bento.taxInclusiveMinor).toBeNull();
    expect(bento.sizeVerified).toBe(false);
    expect(bento.sizeUnit).toBeNull();
    expect(parsed.purchaseDate).toBe('2026-12-07');
    expect(taxInclusivePrice({ priceMinor: 580, basis: 'excluded', rate: null }).basisResolved).toBe(false);
  });

  it('normalizes half-width katakana and reads a JAN', () => {
    const parsed = parseJapaneseReceipt('価格は税込\n4901234567894 ｷﾞｭｳﾆｭｳ 1000ml ¥218');
    expect(parsed.lines[0].jan).toBe('4901234567894');
    expect(parsed.lines[0].normalizedName).toContain('ギュウニュウ');
    expect(parsed.lines[0].sizeAmount).toBe(1000);
  });

  it('treats a discount after the subtotal as a cart discount', () => {
    const parsed = parseJapaneseReceipt('価格は税込\n卵 10個 ¥298\n小計 ¥298\n値引 -30\n合計 ¥268');
    expect(parsed.lines[0].discountMinor).toBeNull();
    expect(parsed.lines[0].isPromo).toBe(false);
    expect(parsed.cartDiscountMinor).toBe(30);
  });
});

describe('JAN and alias matching', () => {
  const products: ProductLine[] = [
    {
      id: 'milk',
      name: '牛乳',
      jan: '4901234567894',
      categoryId: 'dairy',
      updatedAt: '2026-12-01T00:00:00.000Z',
      deletedAt: null,
    },
    {
      id: 'chips',
      name: 'ポテトチップス',
      jan: null,
      categoryId: 'pantry',
      updatedAt: '2026-12-01T00:00:00.000Z',
      deletedAt: null,
    },
  ];
  const aliases: Alias[] = [
    {
      id: 'a1',
      chainId: 'aeon',
      normalizedName: 'イオン牛乳',
      productLineId: 'milk',
      confirmed: true,
      updatedAt: '2026-12-01T00:00:00.000Z',
      deletedAt: null,
    },
  ];

  it('confirms JAN, then a chain alias, and only suggests a fuzzy name', () => {
    const parsed = parseJapaneseReceipt('価格は税込\n4901234567894 牛乳 1000ml ¥248\nイオン牛乳 1000ml ¥250\nポテトチップ 85g ¥150\n未知商品 ¥100');
    const lines = parsed.lines.map((line, index) =>
      blankReceiptLine(`l${index}`, {
        ...line,
        rawName: line.rawName,
      }),
    );
    const matched = applyMatches(lines, { chainId: 'aeon', aliases, productLines: products });
    expect(matched[0]).toMatchObject({ matchQuality: 'jan', productLineId: 'milk', uncertain: false, include: true });
    expect(matched[1]).toMatchObject({ matchQuality: 'alias', productLineId: 'milk', uncertain: false });
    expect(matched[2]).toMatchObject({ matchQuality: 'fuzzy', productLineId: null, suggestionProductLineId: 'chips', uncertain: true, include: false });
    expect(matched[2].comparable).toBe(false);
    expect(matched[3].matchQuality).toBe('none');
    expect(matched[3].productLineId).toBeNull();
  });

  it('does not use an alias from another chain', () => {
    const line = blankReceiptLine('l', {
      rawName: 'イオン牛乳',
      normalizedName: 'イオン牛乳',
      pricePreDiscountMinor: 250,
      pricePostDiscountMinor: 250,
      taxBasis: 'included',
      sizeAmount: 1000,
      sizeUnit: 'ml',
      sizeVerified: true,
    });
    const matched = applyMatches([line], { chainId: 'seiyu', aliases, productLines: products });
    expect(matched[0].matchQuality).not.toBe('alias');
    expect(matched[0].productLineId).toBeNull();
  });
});
