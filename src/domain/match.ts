import { foldForMatch } from './normalize';
import type { Alias, MatchQuality, ProductLine, ReceiptLine } from './types';
import { isAutoComparable } from './review';

export function fuzzyScore(left: string, right: string): number {
  const a = foldForMatch(left);
  const b = foldForMatch(right);
  if (!a || !b) return 0;
  if (a === b) return 1;
  if (a.includes(b) || b.includes(a)) return 0.85;
  const grams = (value: string) => {
    const set = new Map<string, number>();
    for (let i = 0; i < value.length - 1; i += 1) {
      const gram = value.slice(i, i + 2);
      set.set(gram, (set.get(gram) ?? 0) + 1);
    }
    return set;
  };
  const ag = grams(a);
  const bg = grams(b);
  if (ag.size === 0 || bg.size === 0) return 0;
  let overlap = 0;
  for (const [gram, count] of ag) overlap += Math.min(count, bg.get(gram) ?? 0);
  return (2 * overlap) / ([...ag.values()].reduce((s, n) => s + n, 0) + [...bg.values()].reduce((s, n) => s + n, 0));
}

export interface MatchContext {
  chainId: string | null;
  aliases: Alias[];
  productLines: ProductLine[];
}

/**
 * JAN wins, then a confirmed alias for this chain.
 * A fuzzy hit is only a suggestion: it does not attach the product line.
 */
export function applyMatches(lines: ReceiptLine[], ctx: MatchContext): ReceiptLine[] {
  return lines.map((line) => {
    const byJan = line.jan
      ? ctx.productLines.find((product) => product.deletedAt == null && product.jan === line.jan)
      : undefined;
    if (byJan) return finish(line, 'jan', byJan.id, null, false, true);

    const alias =
      ctx.chainId == null
        ? undefined
        : ctx.aliases.find(
            (item) =>
              item.deletedAt == null &&
              item.confirmed &&
              item.chainId === ctx.chainId &&
              item.normalizedName === line.normalizedName,
          );
    if (alias) return finish(line, 'alias', alias.productLineId, null, false, true);

    let best: { id: string; score: number } | null = null;
    for (const product of ctx.productLines) {
      if (product.deletedAt) continue;
      const score = fuzzyScore(line.normalizedName, product.name);
      if (score >= 0.55 && (best == null || score > best.score)) best = { id: product.id, score };
    }
    if (best) return finish(line, 'fuzzy', null, best.id, true, false);
    return finish(line, 'none', null, null, true, false);
  });
}

function finish(
  line: ReceiptLine,
  quality: MatchQuality,
  productLineId: string | null,
  suggestionProductLineId: string | null,
  uncertain: boolean,
  include: boolean,
): ReceiptLine {
  const next: ReceiptLine = {
    ...line,
    matchQuality: quality,
    productLineId,
    suggestionProductLineId,
    uncertain,
    include,
    confirmation: 'unreviewed',
  };
  return { ...next, comparable: isAutoComparable(next) };
}
