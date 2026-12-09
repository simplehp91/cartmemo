import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * Guard: user-facing text must come from i18n (t('key')), not from string literals in UI files.
 * Scans src/app and src/ui for JSX text, text-bearing props with literal strings, and any Japanese characters.
 */
const ROOTS = ['src/app', 'src/ui'];
const ALLOWED = new Set(['GiỏNhớ', '×', '✓', '✎', '←', '★']);
const LETTER = /[A-Za-z\u00c0-\u1ef9\u3040-\u30ff\u4e00-\u9fff]/;
const CJK = /[\u3040-\u30ff\u4e00-\u9fff]/;

function walk(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) walk(path, out);
    else if (/\.tsx?$/.test(name) && !/\.test\./.test(name)) out.push(path);
  }
  return out;
}

describe('no hardcoded user-facing strings in UI files', () => {
  const problems: string[] = [];
  for (const root of ROOTS) {
    for (const file of walk(root)) {
      readFileSync(file, 'utf8')
        .split('\n')
        .forEach((raw, index) => {
          const line = raw.trim();
          if (line.startsWith('//') || line.startsWith('*') || line.startsWith('/*')) return;
          const where = `${file}:${index + 1}`;
          // Language names are shown in their own language on purpose.
          if (/id: '(ja|vi|en)'/.test(line)) return;
          if (CJK.test(line)) problems.push(`${where} Japanese text in UI code: ${line.slice(0, 80)}`);
          for (const m of line.matchAll(/>([^<>{}=]+)</g)) {
            const text = m[1].trim();
            if (text && LETTER.test(text) && !ALLOWED.has(text) && /\s|[^\x00-\x7f]/.test(text)) problems.push(`${where} JSX text ${JSON.stringify(text)}`);
          }
          for (const m of line.matchAll(/\b(placeholder|label|title|alt|action|accessibilityHint|headerTitle)="([^"]*)"/g)) {
            if (LETTER.test(m[2]) && !ALLOWED.has(m[2])) problems.push(`${where} ${m[1]}="${m[2]}"`);
          }
          for (const m of line.matchAll(/\b(placeholder|label|title|alt|action|accessibilityHint)=\{'([^']*)'\}/g)) {
            if (LETTER.test(m[2]) && !ALLOWED.has(m[2])) problems.push(`${where} ${m[1]}={'${m[2]}'}`);
          }
        });
    }
  }
  it('finds none', () => {
    expect(problems).toEqual([]);
  });
});
