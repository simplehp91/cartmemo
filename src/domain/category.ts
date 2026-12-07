import type { CategoryId } from './types';
import { foldForMatch } from './normalize';

const KEYWORDS: { id: CategoryId; words: string[] }[] = [
  { id: 'dairy', words: ['牛乳', '卵', 'チーズ', 'ヨーグルト', 'バター', 'sữa', 'trứng', 'milk', 'egg', 'cheese', 'yogurt'] },
  { id: 'produce', words: ['野菜', '果物', 'りんご', 'バナナ', 'rau', 'củ', 'apple', 'banana', 'lettuce'] },
  { id: 'protein', words: ['肉', '魚', '鶏', '豚', '牛肉', 'thịt', 'cá', 'chicken', 'pork', 'beef', 'fish'] },
  { id: 'bakery', words: ['パン', '食パン', 'bánh mì', 'bread'] },
  { id: 'drinks', words: ['茶', 'ジュース', '水', 'コーヒー', 'nước', 'cà phê', 'coffee', 'tea', 'juice'] },
  { id: 'frozen', words: ['冷凍', 'アイス', 'đông lạnh', 'frozen', 'ice cream'] },
  { id: 'household', words: ['洗剤', 'ティッシュ', 'nước rửa', 'detergent', 'tissue'] },
  { id: 'pantry', words: ['米', '醤油', 'チップ', '麺', 'gạo', 'mì', 'rice', 'sauce', 'chip'] },
];

export function guessCategory(name: string): CategoryId {
  const folded = foldForMatch(name);
  for (const group of KEYWORDS) {
    if (group.words.some((word) => folded.includes(foldForMatch(word)))) return group.id;
  }
  return 'other';
}
