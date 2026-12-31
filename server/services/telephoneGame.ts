import crypto from 'node:crypto';
import type { StrokeEvent, TelephoneStepKind, WordEntry } from '../../shared/types.js';

/**
 * Telefone sem Fio: cada jogador abre uma corrente. A cada etapa todas as correntes
 * passam para o próximo jogador, alternando desenho -> texto -> desenho -> ...
 * Ninguém recebe a mesma corrente duas vezes.
 */
export const MAX_TELEPHONE_STEPS = 8;

export interface TelephoneStep {
  id: string;
  authorHandle: string;
  kind: TelephoneStepKind;
  /** Texto que originou o desenho, ou o texto que o jogador anterior havia recebido. */
  sourceText: string;
  text?: string;
  strokes: StrokeEvent[];
  skipped: boolean;
  /** Tempo até a entrega do texto, para a estatística de velocidade. */
  elapsedMs?: number;
}

export interface TelephoneChain {
  id: string;
  ownerHandle: string;
  word: WordEntry;
  steps: TelephoneStep[];
}

export interface TelephoneGame {
  order: string[];
  totalSteps: number;
  stepIndex: number;
  chains: TelephoneChain[];
  submitted: Set<string>;
  texts: Map<string, string>;
  textElapsedMs: Map<string, number>;
}

export function createTelephoneGame(handles: string[], words: WordEntry[]): TelephoneGame {
  return {
    order: [...handles],
    totalSteps: Math.min(handles.length, MAX_TELEPHONE_STEPS),
    stepIndex: 0,
    chains: handles.map((ownerHandle, i) => ({
      id: crypto.randomUUID(),
      ownerHandle,
      word: words[i % words.length],
      steps: [],
    })),
    submitted: new Set(),
    texts: new Map(),
    textElapsedMs: new Map(),
  };
}

export function telephoneStepKind(game: TelephoneGame): TelephoneStepKind {
  return game.stepIndex % 2 === 0 ? 'drawing' : 'guess';
}

export function chainForPlayer(game: TelephoneGame, handle: string): TelephoneChain | null {
  const pos = game.order.indexOf(handle);
  if (pos < 0) return null;
  const n = game.order.length;
  return game.chains[(((pos - game.stepIndex) % n) + n) % n];
}

/** Último texto válido da corrente (ou a palavra original). */
export function latestText(chain: TelephoneChain): string {
  for (let i = chain.steps.length - 1; i >= 0; i--) {
    const step = chain.steps[i];
    if (step.kind === 'guess' && !step.skipped && step.text) return step.text;
  }
  return chain.word.term;
}

/** Último desenho com traços da corrente. */
export function latestDrawing(chain: TelephoneChain): TelephoneStep | null {
  for (let i = chain.steps.length - 1; i >= 0; i--) {
    const step = chain.steps[i];
    if (step.kind === 'drawing' && !step.skipped) return step;
  }
  return null;
}

/** Textos que este jogador conhece e que não pode entregar no chat. */
export function textsKnownByPlayer(game: TelephoneGame, handle: string): string[] {
  const known: string[] = [];
  for (const chain of game.chains) {
    for (const step of chain.steps) {
      if (step.authorHandle !== handle) continue;
      if (step.kind === 'drawing') known.push(step.sourceText);
      else if (step.text) known.push(step.text);
    }
  }
  const current = chainForPlayer(game, handle);
  if (current && telephoneStepKind(game) === 'drawing') known.push(latestText(current));
  const pending = game.texts.get(handle);
  if (pending) known.push(pending);
  return known;
}

/** Fecha a etapa atual, gravando desenho ou texto de cada jogador na sua corrente. */
export function commitTelephoneStep(
  game: TelephoneGame,
  strokesByPlayer: Map<string, StrokeEvent[]>
): TelephoneStep[] {
  const kind = telephoneStepKind(game);
  const committed: TelephoneStep[] = [];
  for (const handle of game.order) {
    const chain = chainForPlayer(game, handle)!;
    const strokes = kind === 'drawing' ? [...(strokesByPlayer.get(handle) ?? [])] : [];
    const text = kind === 'guess' ? game.texts.get(handle) : undefined;
    const step: TelephoneStep = {
      id: crypto.randomUUID(),
      authorHandle: handle,
      kind,
      sourceText: latestText(chain),
      text,
      strokes,
      skipped: kind === 'drawing' ? strokes.length === 0 : !text,
      elapsedMs: game.textElapsedMs.get(handle),
    };
    chain.steps.push(step);
    committed.push(step);
  }
  game.submitted.clear();
  game.texts.clear();
  game.textElapsedMs.clear();
  game.stepIndex += 1;
  return committed;
}
