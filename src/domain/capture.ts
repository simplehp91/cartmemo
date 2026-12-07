export type CaptureWarning = 'blurry' | 'missing_store' | 'missing_date' | 'missing_total';

/** Heuristic only. A short edge or a tiny file is a warning, not a rejection. */
export function captureWarnings(
  asset: { width?: number | null; fileSize?: number | null },
  fields: { hasBranch: boolean; hasDate: boolean; hasTotal: boolean },
): CaptureWarning[] {
  const warnings: CaptureWarning[] = [];
  const narrow = asset.width != null && asset.width > 0 && asset.width < 900;
  const tiny = asset.fileSize != null && asset.fileSize > 0 && asset.fileSize < 60_000;
  if (narrow || tiny) warnings.push('blurry');
  if (!fields.hasBranch) warnings.push('missing_store');
  if (!fields.hasDate) warnings.push('missing_date');
  if (!fields.hasTotal) warnings.push('missing_total');
  return warnings;
}

export function findActiveReceiptByHash<T extends { id: string; imageHash: string; deletedAt: string | null }>(
  receipts: T[],
  imageHash: string,
): T | null {
  if (!imageHash) return null;
  return receipts.find((receipt) => receipt.deletedAt == null && receipt.imageHash === imageHash) ?? null;
}
