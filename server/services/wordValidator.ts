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

export function singularizeTokenPtBr(token: string): string {
  if (token.length <= 3) return token;
  if (token.endsWith('oes') || token.endsWith('aes') || token.endsWith('aos')) {
    return token.slice(0, -3) + 'ao';
  }
  if (token.endsWith('ns') && token.length > 4) {
    return token.slice(0, -2) + 'm';
  }
  if (token.endsWith('eis') && token.length > 4) {
    return token.slice(0, -3) + 'el';
  }
  if (token.endsWith('ois') && token.length > 4) {
    return token.slice(0, -3) + 'ol';
  }
  if (token.endsWith('uis') && token.length > 4) {
    return token.slice(0, -3) + 'ul';
  }
  if ((token.endsWith('res') || token.endsWith('zes') || token.endsWith('ses')) && token.length > 4) {
    // Keep common words ending in 's' singularized reliably
    return token.slice(0, -2);
  }
  if (token.endsWith('s') && !token.endsWith('ss') && !token.endsWith('us') && !token.endsWith('is')) {
    return token.slice(0, -1);
  }
  return token;
}

export function canonicalizePhrasePtBr(raw: string): string {
  const norm = normalizeAnswer(raw);
  if (!norm) return '';
  return norm
    .split(' ')
    .map((tok) => singularizeTokenPtBr(tok))
    .join(' ');
}

function levenshteinDistance(a: string, b: string): number {
  if (a === b) return 0;
  if (Math.abs(a.length - b.length) > 2) return 99;
  const dp: number[][] = Array.from({ length: a.length + 1 }, () =>
    new Array<number>(b.length + 1).fill(0)
  );
  for (let i = 0; i <= a.length; i++) dp[i][0] = i;
  for (let j = 0; j <= b.length; j++) dp[0][j] = j;
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      dp[i][j] = Math.min(
        dp[i - 1][j] + 1,
        dp[i][j - 1] + 1,
        dp[i - 1][j - 1] + cost
      );
    }
  }
  return dp[a.length][b.length];
}

export function validateGuess(
  rawGuess: string,
  word: WordEntry
): 'exact' | 'close' | 'wrong' {
  const guessNorm = normalizeAnswer(rawGuess);
  if (!guessNorm) return 'wrong';

  const guessCanon = canonicalizePhrasePtBr(rawGuess);
  const candidates = [word.term, ...(word.synonyms ?? [])];

  for (const candidate of candidates) {
    const candNorm = normalizeAnswer(candidate);
    const candCanon = canonicalizePhrasePtBr(candidate);
    if (guessNorm === candNorm || (guessCanon && guessCanon === candCanon)) {
      return 'exact';
    }
  }

  // Only signal 'close' privately (never awards points!) when 1 typo away on >= 5-char target
  const mainNorm = normalizeAnswer(word.term);
  if (mainNorm.length >= 5 && levenshteinDistance(guessNorm, mainNorm) === 1) {
    return 'close';
  }

  return 'wrong';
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
