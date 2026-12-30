import type { Difficulty, WordEntry } from './types.js';
import type { CategoryWordMap } from './words/types.js';
import { WORDS_PART_1 } from './words/part1.js';
import { WORDS_PART_2 } from './words/part2.js';
import { WORDS_PART_3 } from './words/part3.js';
import { WORDS_PART_4 } from './words/part4.js';

export const OFFICIAL_CATEGORIES = [
  'Objetos',
  'Verbos',
  'Animais',
  'Brasil',
  'Países',
  'Comidas',
  'Bebidas',
  'Profissões',
  'Esportes',
  'Filmes e séries',
  'Jogos',
  'Personagens',
  'Lugares',
  'Natureza',
  'Corpo humano',
  'Tecnologia',
  'Transportes',
  'Música',
  'Internet e memes',
  'Cultura geral',
  'Marcas',
  'Instrumentos musicais',
  'Roupas e acessórios',
  'Celebridades',
  'Misturado',
] as const;

const RAW_BANK: Record<Exclude<(typeof OFFICIAL_CATEGORIES)[number], 'Misturado'>, CategoryWordMap> = {
  ...WORDS_PART_1,
  ...WORDS_PART_2,
  ...WORDS_PART_3,
  ...WORDS_PART_4,
};

function formatDisplayTerm(raw: string): string {
  const trimmed = raw.replace(/\s+/g, ' ').trim();
  if (!trimmed) return trimmed;
  return trimmed.charAt(0).toUpperCase() + trimmed.slice(1);
}

export const BUILTIN_WORDS: WordEntry[] = (() => {
  const entries: WordEntry[] = [];
  for (const category of OFFICIAL_CATEGORIES) {
    if (category === 'Misturado') continue;
    const byDiff = RAW_BANK[category];
    const seenInCategory = new Set<string>();
    for (const diff of ['easy', 'medium', 'hard', 'extreme'] as const) {
      for (const [rawTerm, hint, rare] of byDiff[diff]) {
        const term = formatDisplayTerm(rawTerm);
        const normKey = term
          .normalize('NFD')
          .replace(/[\u0300-\u036f]/g, '')
          .toLowerCase();
        if (!term || seenInCategory.has(normKey)) continue;
        seenInCategory.add(normKey);
        entries.push({
          term,
          category,
          difficulty: diff,
          synonyms: [],
          hints: hint ? [hint.trim()] : [],
          rare: Boolean(rare),
        });
      }
    }
  }
  return entries;
})();

export function selectRandomWords(options: {
  categories: string[];
  difficulty: Difficulty;
  count: number;
  usedTerms: Set<string>;
  extraWords?: WordEntry[];
  dualCategoryMix?: boolean;
}): WordEntry[] {
  const { categories, difficulty, count, usedTerms, extraWords = [], dualCategoryMix } = options;

  let effectiveCategories = categories.filter((c) => c !== 'Misturado');
  if (dualCategoryMix && effectiveCategories.length < 2) {
    const pool = OFFICIAL_CATEGORIES.filter((c) => c !== 'Misturado');
    const first = pool[Math.floor(Math.random() * pool.length)];
    const second = pool[(pool.indexOf(first) + 7) % pool.length];
    effectiveCategories = [first, second];
  }

  const allPool = [...BUILTIN_WORDS, ...extraWords];
  let filtered = allPool.filter((w) => {
    const catOk =
      categories.includes('Misturado') ||
      effectiveCategories.length === 0 ||
      effectiveCategories.includes(w.category) ||
      extraWords.includes(w);
    const diffOk = difficulty === 'random' || w.difficulty === difficulty;
    return catOk && diffOk;
  });

  if (filtered.length < count) {
    filtered = allPool.filter((w) => difficulty === 'random' || w.difficulty === difficulty);
  }
  if (filtered.length < count) {
    filtered = allPool;
  }

  let unused = filtered.filter((w) => !usedTerms.has(w.term.toLowerCase()));
  if (unused.length < count) {
    unused = filtered;
  }

  const shuffled = [...unused];
  for (let i = shuffled.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
  }
  return shuffled.slice(0, count);
}

export function getWordOfTheDay(date = new Date()): WordEntry {
  const dayKey = `${date.getUTCFullYear()}-${date.getUTCMonth() + 1}-${date.getUTCDate()}`;
  let hash = 2166136261;
  for (let i = 0; i < dayKey.length; i++) {
    hash ^= dayKey.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const idx = Math.abs(hash) % BUILTIN_WORDS.length;
  return BUILTIN_WORDS[idx];
}
