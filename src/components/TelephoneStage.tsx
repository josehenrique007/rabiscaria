import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Socket } from 'socket.io-client';
import type {
  ActiveRoundPublicState,
  PlayerPreferences,
  RoomStateDTO,
  TelephoneTaskDTO,
  VoteCategory,
} from '../../shared/types.js';
import { DrawingCanvas } from './DrawingCanvas.js';
import { ReplayPlayer } from './ReplayPlayer.js';
import styles from './TelephoneStage.module.css';

interface StageProps {
  socket: Socket;
  room: RoomStateDTO;
  task: TelephoneTaskDTO | null;
  secondsLeft: number;
  prefs: PlayerPreferences;
  onUpdatePrefs: (patch: Partial<PlayerPreferences>) => void;
  onToast: (text: string, kind?: 'info' | 'success' | 'warning' | 'error') => void;
}

/** Etapa em andamento do Telefone sem Fio: desenhar o texto recebido ou descrever o desenho. */
export function TelephoneStage({
  socket,
  room,
  task,
  secondsLeft,
  prefs,
  onUpdatePrefs,
  onToast,
}: StageProps) {
  const [answer, setAnswer] = useState('');
  const autoSentRef = useRef<number | null>(null);
  const round = room.round!;
  const stepIndex = round.telephoneStepIndex ?? 0;
  const current = task && task.stepIndex === stepIndex ? task : null;

  useEffect(() => {
    setAnswer('');
  }, [stepIndex, round.roundNumber]);

  const submit = useCallback(
    (text?: string) => {
      socket.emit('telephone:submit', { text }, (res: { ok: boolean; error?: string }) => {
        if (!res?.ok && res?.error) onToast(res.error, 'warning');
      });
    },
    [socket, onToast]
  );

  // Envia o que já foi escrito se o tempo estiver acabando
  useEffect(() => {
    if (!current || current.kind !== 'guess' || current.submitted) return;
    if (secondsLeft !== 1 || !answer.trim() || autoSentRef.current === round.startedAt) return;
    autoSentRef.current = round.startedAt;
    submit(answer.trim());
  }, [secondsLeft, current, answer, round.startedAt, submit]);

  if (!current) {
    return (
      <div className={`rbs-card ${styles.waiting}`}>
        <h3>As correntes estão passando de mão em mão</h3>
        <p>Você verá todos os desenhos e descrições na revelação e joga a partir da próxima rodada.</p>
      </div>
    );
  }

  if (current.submitted) {
    const waiting = room.participants.filter(
      (p) => p.role !== 'spectator' && p.isConnected && !p.hasGuessedCurrentRound
    ).length;
    return (
      <div className={`rbs-card ${styles.waiting}`} role="status">
        <h3>Entregue!</h3>
        <p>
          {waiting > 0
            ? `Esperando mais ${waiting} ${waiting === 1 ? 'jogador' : 'jogadores'}.`
            : 'Passando as correntes adiante.'}
        </p>
      </div>
    );
  }

  if (current.kind === 'guess') {
    const hasDrawing = (current.strokes?.length ?? 0) > 0;
    return (
      <div>
        <div className={`rbs-card ${styles.brief}`}>
          <div>
            <div className={styles.label}>Sua vez de descrever</div>
            <div>
              {hasDrawing
                ? 'O que este desenho mostra? O próximo jogador vai desenhar o que você escrever.'
                : 'O desenho não chegou. Invente uma frase para o próximo jogador desenhar.'}
            </div>
          </div>
        </div>
        {hasDrawing && (
          <DrawingCanvas
            socket={socket}
            canDraw={false}
            isBlindDrawer={false}
            strokes={current.strokes!}
            roomConfig={room.config}
            activeRestrictions={[]}
            prefs={prefs}
          />
        )}
        <form
          className={styles.answerForm}
          onSubmit={(e) => {
            e.preventDefault();
            submit(answer.trim());
          }}
        >
          <input
            id="telephone-answer"
            className="rbs-input"
            type="text"
            maxLength={80}
            autoFocus
            autoComplete="off"
            aria-label="Descrição do desenho"
            placeholder="Escreva o que você vê..."
            value={answer}
            onChange={(e) => setAnswer(e.target.value)}
          />
          <button
            id="telephone-submit"
            type="submit"
            className="rbs-btn rbs-btn-primary"
            disabled={!answer.trim()}
          >
            Passar adiante
          </button>
        </form>
      </div>
    );
  }

  return (
    <div>
      <div className={`rbs-card ${styles.brief}`}>
        <div>
          <div className={styles.label}>Desenhe em segredo</div>
          <div className={styles.prompt}>{current.promptText}</div>
        </div>
        <button
          id="telephone-submit"
          type="button"
          className="rbs-btn rbs-btn-primary"
          disabled={room.strokes.length === 0}
          onClick={() => submit()}
        >
          Passar adiante
        </button>
      </div>
      <DrawingCanvas
        socket={socket}
        canDraw
        isBlindDrawer={false}
        strokes={room.strokes}
        roomConfig={room.config}
        activeRestrictions={round.activeRestrictions}
        allowedThreeColors={round.allowedThreeColors}
        prefs={prefs}
        onSaveCustomPalette={(name, colors) => {
          onUpdatePrefs({
            customPalettes: [...prefs.customPalettes, { id: `pal_${Date.now()}`, name, colors }],
          });
          onToast(`Paleta "${name}" salva nas suas preferências!`, 'success');
        }}
      />
    </div>
  );
}

interface ChainsProps {
  round: ActiveRoundPublicState;
  myHandle: string;
  voteLabels: Array<[VoteCategory, string]>;
  onVote: (submissionId: string, category: VoteCategory) => void;
}

/** Revelação: cada corrente do começo ao fim, com replay e votos por etapa. */
export function TelephoneChains({ round, myHandle, voteLabels, onVote }: ChainsProps) {
  const chains = round.telephoneChains ?? [];
  const [activeId, setActiveId] = useState<string | null>(null);
  const active =
    chains.find((c) => c.id === activeId) ??
    chains.find((c) => c.ownerHandle === myHandle) ??
    chains[0];
  const submissions = useMemo(
    () => new Map(round.submissionsForVoting.map((s) => [s.id, s])),
    [round.submissionsForVoting]
  );

  if (!active) return <p>Nenhuma corrente foi formada nesta rodada.</p>;

  return (
    <>
      <div className={styles.tabs} role="group" aria-label="Escolher corrente">
        {chains.map((c) => (
          <button
            key={c.id}
            type="button"
            aria-pressed={c.id === active.id}
            className={`rbs-btn rbs-btn-sm ${c.id === active.id ? 'rbs-btn-primary' : ''}`}
            onClick={() => setActiveId(c.id)}
          >
            {c.ownerHandle}
          </button>
        ))}
      </div>

      <ol className={styles.chain} key={active.id}>
        <li className={styles.step}>
          <span className={styles.label}>Palavra original</span>
          <span className={styles.quote}>{active.originalWord}</span>
        </li>
        {active.steps.map((step, idx) => {
          const sub = step.submissionId ? submissions.get(step.submissionId) : undefined;
          return (
            <li key={step.submissionId ?? idx} className={styles.step}>
              <span className={styles.label}>
                {step.authorHandle} {step.kind === 'drawing' ? 'desenhou' : 'descreveu'}
              </span>
              {!sub ? (
                <span>Não entregou a tempo.</span>
              ) : step.kind === 'guess' ? (
                <span className={styles.quote}>“{sub.interpretationText}”</span>
              ) : (
                <div className={styles.replay}>
                  <ReplayPlayer strokes={sub.strokes} autoPlayFast />
                </div>
              )}
              {sub && step.authorHandle !== myHandle && (
                <div className={styles.votes}>
                  {voteLabels.map(([cat, label]) => (
                    <button
                      key={cat}
                      type="button"
                      className="rbs-btn rbs-btn-sm"
                      onClick={() => onVote(sub.id, cat)}
                    >
                      {label} ({sub.votes[cat] ?? 0})
                    </button>
                  ))}
                </div>
              )}
            </li>
          );
        })}
      </ol>
    </>
  );
}
