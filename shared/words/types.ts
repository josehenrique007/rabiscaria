import type { Difficulty } from '../types.js';

export type RawWordTuple = [term: string, hint: string, rare?: boolean];

export type CategoryWordMap = Record<Exclude<Difficulty, 'random'>, RawWordTuple[]>;
