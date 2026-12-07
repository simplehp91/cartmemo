/**
 * Pilot OCR is a human correction step in front of the receipt parser.
 * Image recognition is pluggable. Do not import expo-text-extractor here:
 * it is not part of Expo Go, and a static import would break the bundle.
 *
 * Dev-client adapter, after `npx expo install expo-text-extractor`:
 *
 *   import { extractTextFromImage, isSupported } from 'expo-text-extractor';
 *   export const mlkitOcr: OcrEngine = {
 *     id: 'mlkit',
 *     async available() { return isSupported; },
 *     async recognize(uri) {
 *       const lines = await extractTextFromImage(uri);
 *       return { text: lines.join('\n') };
 *     },
 *   };
 */
export interface OcrEngine {
  readonly id: 'manual' | 'mlkit';
  available(): Promise<boolean>;
  recognize(imageUri: string): Promise<{ text: string }>;
}

export const manualOcr: OcrEngine = {
  id: 'manual',
  async available() {
    return false;
  },
  async recognize() {
    throw new Error('Paste receipt text in the pilot queue. This build has no on-device recognizer.');
  },
};

export const activeOcrEngine: OcrEngine = manualOcr;

export const SAMPLE_RECEIPT_TEXT = `イオン渋谷店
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
(10%対象 ¥258 内消費税 ¥23)`;
