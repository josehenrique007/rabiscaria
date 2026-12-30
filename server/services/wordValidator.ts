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

function singularizePtBrForCloseCheck(token: string): string {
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
  if ((token.endsWith('res') || token.endsWith('zes') || token.endsWith('ses')) && token.length > 4) {
    return token.slice(0, -2);
  }
  if (token.endsWith('s') && !token.endsWith('ss') && !token.endsWith('us') && !token.endsWith('is')) {
    return token.slice(0, -1);
  }
  return token;
}

function damerauLevenshtein(a: string, b: string): number {
  if (a === b) return 0;
  if (Math.abs(a.length - b.length) > 3) return 99;
  const lenA = a.length;
  const lenB = b.length;
  const dp: number[][] = Array.from({ length: lenA + 1 }, () =>
    new Array<number>(lenB + 1).fill(0)
  );
  for (let i = 0; i <= lenA; i++) dp[i][0] = i;
  for (let j = 0; j <= lenB; j++) dp[0][j] = j;

  for (let i = 1; i <= lenA; i++) {
    for (let j = 1; j <= lenB; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      dp[i][j] = Math.min(
        dp[i - 1][j] + 1,
        dp[i][j - 1] + 1,
        dp[i - 1][j - 1] + cost
      );
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        dp[i][j] = Math.min(dp[i][j], dp[i - 2][j - 2] + 1);
      }
    }
  }
  return dp[lenA][lenB];
}

/**
 * Validação estrita + detecção privada de "QUASE":
 * - 'exact': Somente a palavra exata (ignorando apenas acentos e maiúsculas/minúsculas). Pontua.
 * - 'close': Quando quase acertou (ex.: erro de 1-2 letras como "pukemon" ou plural/singular como "pokemons").
 *            NÃO pontua, OCULTA a mensagem para os outros jogadores e exibe apenas para quem enviou com aviso "QUASE".
 * - 'wrong': Palpite incorreto comum (ex.: "pikachu").
 */
export function validateGuess(
  rawGuess: string,
  word: WordEntry
): 'exact' | 'close' | 'wrong' {
  const guessNorm = normalizeAnswer(rawGuess);
  if (!guessNorm) return 'wrong';

  const targetNorm = normalizeAnswer(word.term);
  if (!targetNorm) return 'wrong';

  if (guessNorm === targetNorm) {
    return 'exact';
  }

  // Compare without spaces as well (e.g. "guardachuva" vs "guarda chuva")
  const guessCompact = guessNorm.replace(/\s+/g, '');
  const targetCompact = targetNorm.replace(/\s+/g, '');
  if (guessCompact === targetCompact) {
    return 'close';
  }

  // Plural / singular variation of the exact word (e.g. "pokemons" / "vulcoes" / "guarda chuvas")
  const guessSing = guessNorm.split(' ').map(singularizePtBrForCloseCheck).join(' ');
  const targetSing = targetNorm.split(' ').map(singularizePtBrForCloseCheck).join(' ');
  const stripS = (w: string) => (w.length > 3 && w.endsWith('s') && !w.endsWith('ss') ? w.slice(0, -1) : w);
  const guessNoS = guessNorm.split(' ').map(stripS).join(' ');
  const targetNoS = targetNorm.split(' ').map(stripS).join(' ');
  if (guessSing === targetSing || guessNoS === targetNoS) {
    return 'close';
  }

  // Avoid flagging 1-2 character chat messages ("oi", "ok") as near-misses
  if (guessCompact.length < 3 || targetCompact.length < 3) {
    return 'wrong';
  }

  const guessSingCompact = guessSing.replace(/\s+/g, '');
  const targetSingCompact = targetSing.replace(/\s+/g, '');
  const guessNoSCompact = guessNoS.replace(/\s+/g, '');
  const targetNoSCompact = targetNoS.replace(/\s+/g, '');
  const isMultiWord = targetNorm.includes(' ');
  const maxCloseDist = !isMultiWord && targetCompact.length >= 9 ? 2 : 1;

  const distRaw = damerauLevenshtein(guessCompact, targetCompact);
  const distSing = damerauLevenshtein(guessSingCompact, targetSingCompact);
  const distNoS = damerauLevenshtein(guessNoSCompact, targetNoSCompact);
  if (Math.min(distRaw, distSing, distNoS) <= maxCloseDist) {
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
