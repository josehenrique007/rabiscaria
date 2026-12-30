import type { WordEntry } from '../../shared/types.js';

const BLOCKED_TERMS = [
  'idiota',
  'imbecil',
  'otario',
  'babaca',
  'lixo humano',
  'racista',
  'nazista',
  'fdp',
  'arrombado',
  'puta',
  'caralho',
  'merda',
];

export function stripAccents(value: string): string {
  return value.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
}

export function normalizeAnswer(raw: string): string {
  return stripAccents(raw)
    .toLowerCase()
    .replace(/[-_]+/g, ' ')
    .replace(/[^\p{L}\p{N}\s]/gu, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Validação estrita da palavra secreta:
 * - Aceita apenas a grafia exata da palavra (ignorando somente maiúsculas/minúsculas,
 *   acentuação e espaços extras — ex.: "Pokémon" aceita "pokemon" ou "POKÉMON").
 * - Rejeita erros de digitação ("pukemon"), plural/singular diferente ("pokemons")
 *   e sinônimos, exemplos ou nomes relacionados ("pikachu").
 */
export function validateGuess(
  rawGuess: string,
  word: WordEntry
): 'exact' | 'close' | 'wrong' {
  const guessNorm = normalizeAnswer(rawGuess);
  if (!guessNorm) return 'wrong';

  const targetNorm = normalizeAnswer(word.term);
  if (!targetNorm) return 'wrong';

  return guessNorm === targetNorm ? 'exact' : 'wrong';
}

export function containsInappropriateContent(raw: string): boolean {
  const norm = normalizeAnswer(raw);
  if (!norm) return false;
  const padded = ` ${norm} `;
  return BLOCKED_TERMS.some((term) => padded.includes(` ${term} `));
}

export function sanitizeDisplayName(name: string): { ok: boolean; cleaned: string; error?: string } {
  const cleaned = name.replace(/\s+/g, ' ').trim();
  if (cleaned.length < 2 || cleaned.length > 18) {
    return { ok: false, cleaned, error: 'O nome deve ter entre 2 e 18 caracteres.' };
  }
  if (!/^[\p{L}\p{N} _.-]+$/u.test(cleaned)) {
    return { ok: false, cleaned, error: 'Use apenas letras, números, espaços, ponto ou hífen.' };
  }
  if (containsInappropriateContent(cleaned)) {
    return { ok: false, cleaned, error: 'Escolha um nome adequado para a comunidade.' };
  }
  return { ok: true, cleaned };
}

export function sanitizeTag(rawTag: string): { ok: boolean; formatted: string; error?: string } {
  const digits = rawTag.replace(/^#/, '').trim();
  if (!/^\d{3,4}$/.test(digits)) {
    return {
      ok: false,
      formatted: '',
      error: 'A identificação deve conter 3 ou 4 dígitos numéricos (ex.: #001 ou #1042).',
    };
  }
  return { ok: true, formatted: `#${digits}` };
}

export function buildMaskedWord(term: string, revealedIndices: Set<number>, showWordLength: boolean): {
  masked: string;
  lengths: number[];
} {
  const words = term.trim().split(/\s+/);
  const lengths = words.map((w) => w.replace(/[-']/g, '').length);
  if (!showWordLength) {
    return { masked: '• • •', lengths: [] };
  }
  const chars = [...term];
  const out = chars.map((ch, idx) => {
    if (ch === ' ') return '   ';
    if (ch === '-') return '-';
    if (revealedIndices.has(idx)) return ch.toUpperCase();
    return '_';
  });
  return { masked: out.join(' '), lengths };
}
