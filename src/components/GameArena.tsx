import React, { useEffect, useMemo, useRef, useState } from 'react';
import type { Socket } from 'socket.io-client';
import type {
  GameMode,
  PlayerPreferences,
  PlayerProfileDTO,
  RoomConfig,
  RoomStateDTO,
  TelephoneTaskDTO,
  VoteCategory,
} from '../../shared/types.js';
import { GAME_MODES_INFO } from '../../shared/constants.js';
import { apiClient } from '../services/api.js';
import { soundEngine } from '../services/sound.js';
import { DrawingCanvas } from './DrawingCanvas.js';
import { ReplayPlayer } from './ReplayPlayer.js';
import { CreateRoomModal } from './CreateRoomModal.js';
import { PlayerAvatar } from './Icons.js';
import { TelephoneChains, TelephoneStage } from './TelephoneStage.js';
import styles from './GameArena.module.css';

interface Props {
  socket: Socket;
  room: RoomStateDTO;
  me: PlayerProfileDTO;
  prefs: PlayerPreferences;
  onUpdatePrefs: (patch: Partial<PlayerPreferences>) => void;
  onLeaveRoom: () => void;
  onOpenGlobalSettings: () => void;
  onViewProfile: (handle: string) => void;
  onToast: (text: string, kind?: 'info' | 'success' | 'warning' | 'error') => void;
}

const VOTE_LABELS: Array<[VoteCategory, string]> = [
  ['funny', 'Mais Engraçado'],
  ['pretty', 'Mais Bonito'],
  ['creative', 'Mais Criativo'],
  ['hard', 'Mais Difícil'],
  ['best', 'Melhor Leitura'],
];

export function GameArena({
  socket,
  room,
  me,
  prefs,
  onUpdatePrefs,
  onLeaveRoom,
  onOpenGlobalSettings,
  onViewProfile,
  onToast,
}: Props) {
  const [wordChoices, setWordChoices] = useState<
    Array<{ term: string; category: string; difficulty: string }>
  >([]);
  const [mySecretWord, setMySecretWord] = useState<string | null>(null);
  const [guessedBanner, setGuessedBanner] = useState<{ word: string; points: number } | null>(null);
  const [closeBanner, setCloseBanner] = useState<{ id: string; guess: string } | null>(null);
  const [privateCloseMessages, setPrivateCloseMessages] = useState<
    Array<{ id: string; guess: string; senderHandle: string; timestamp: number }>
  >([]);
  const [telephoneTask, setTelephoneTask] = useState<TelephoneTaskDTO | null>(null);
  const [chatInput, setChatInput] = useState<string>('');
  const [secondsLeft, setSecondsLeft] = useState<number>(0);
  const [showEditRoomModal, setShowEditRoomModal] = useState<boolean>(false);
  const [showAdminDrawer, setShowAdminDrawer] = useState<boolean>(false);

  const chatEndRef = useRef<HTMLDivElement | null>(null);
  const closeTimerRef = useRef<number | null>(null);

  const myParticipant = useMemo(
    () => room.participants.find((p) => p.handle === me.fullHandle) ?? null,
    [room.participants, me.fullHandle]
  );

  const isAdmin = myParticipant?.role === 'admin';
  const isMod = isAdmin || myParticipant?.role === 'moderator';
  const isSpectator = myParticipant?.role === 'spectator';

  const isTelephone = room.round?.mode === 'telephone';
  const isEliminated =
    room.round?.mode === 'survival' && Boolean(myParticipant?.eliminatedInSurvival);

  const isCurrentDrawer =
    room.status === 'drawing' &&
    !isSpectator &&
    !isTelephone &&
    (room.round?.mode === 'all_draw' || room.round?.drawerHandle === me.fullHandle);

  // Sync private word choices, secret word, hit confirmation, close guess
  useEffect(() => {
    const onChoices = (data: {
      choices: Array<{ term: string; category: string; difficulty: string }>;
    }) => {
      setWordChoices(data.choices || []);
      setMySecretWord(null);
      setGuessedBanner(null);
      setCloseBanner(null);
    };

    const onSecret = (data: { word: string }) => {
      setMySecretWord(data.word);
      setWordChoices([]);
      soundEngine.playRoundTransition(prefs);
    };

    const onGuessed = (data: { word: string; points: number }) => {
      setGuessedBanner(data);
      setCloseBanner(null);
      soundEngine.playHit(prefs);
    };

    const onClose = (data: {
      id?: string;
      guess?: string;
      senderHandle?: string;
      text: string;
      timestamp?: number;
    }) => {
      const id = data.id || `close_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
      const guess = data.guess || data.text;
      const timestamp = data.timestamp || Date.now();
      const senderHandle = data.senderHandle || me.fullHandle;

      setPrivateCloseMessages((prev) => [...prev.slice(-40), { id, guess, senderHandle, timestamp }]);
      setCloseBanner({ id, guess });
      soundEngine.playClose(prefs);

      if (closeTimerRef.current !== null) {
        window.clearTimeout(closeTimerRef.current);
      }
      closeTimerRef.current = window.setTimeout(() => {
        setCloseBanner((curr) => (curr?.id === id ? null : curr));
      }, 4500);
    };

    socket.on('round:word_choices', onChoices);
    socket.on('round:secret_word', onSecret);
    socket.on('round:guessed_confirmation', onGuessed);
    socket.on('chat:private_close_guess', onClose);

    const onTelephoneTask = (data: TelephoneTaskDTO) => {
      setTelephoneTask((prev) => {
        if (prev?.stepIndex !== data.stepIndex) soundEngine.playRoundTransition(prefs);
        return data;
      });
    };
    socket.on('telephone:task', onTelephoneTask);

    return () => {
      socket.off('telephone:task', onTelephoneTask);
      socket.off('round:word_choices', onChoices);
      socket.off('round:secret_word', onSecret);
      socket.off('round:guessed_confirmation', onGuessed);
      socket.off('chat:private_close_guess', onClose);
    };
  }, [socket, prefs, me.fullHandle]);

  // Ao abrir a tela (ou voltar depois de recarregar), recupera palavra, opções ou tarefa
  useEffect(() => {
    socket.emit('round:request_private');
  }, [socket, room.code]);

  useEffect(() => {
    if (room.status !== 'drawing') setTelephoneTask(null);
  }, [room.status, room.round?.roundNumber]);

  useEffect(() => {
    return () => {
      if (closeTimerRef.current !== null) {
        window.clearTimeout(closeTimerRef.current);
      }
    };
  }, []);

  // Clear round-local banners on round/status transition
  useEffect(() => {
    if (room.status === 'choosing_word') {
      setMySecretWord(null);
      setGuessedBanner(null);
      setCloseBanner(null);
      setPrivateCloseMessages([]);
    } else if (room.status === 'lobby' || room.status === 'match_end') {
      setWordChoices([]);
      setMySecretWord(null);
      setGuessedBanner(null);
      setCloseBanner(null);
      setPrivateCloseMessages([]);
    }
  }, [room.status, room.round?.roundNumber]);

  // Synchronized countdown timer using server clock offset
  useEffect(() => {
    if (!room.round) {
      setSecondsLeft(0);
      return;
    }
    const clockSkew = room.round.serverNow - Date.now();
    const update = () => {
      if (!room.round) return;
      const nowAdjusted = Date.now() + clockSkew;
      const rem = Math.max(0, Math.ceil((room.round.endsAt - nowAdjusted) / 1000));
      setSecondsLeft((prev) => {
        if (rem <= 8 && rem > 0 && rem !== prev && room.status === 'drawing') {
          soundEngine.playTimerTick(prefs);
        }
        return rem;
      });
    };
    update();
    const id = window.setInterval(update, 350);
    return () => window.clearInterval(id);
  }, [room.round?.endsAt, room.round?.serverNow, room.status, prefs]);

  const mergedMessages = useMemo(() => {
    const pub = room.messages
      .filter((m) => (m.type === 'system' ? prefs.showSystemMessages : true))
      .filter((m) =>
        m.senderHandle
          ? !me.mutedHandles.includes(m.senderHandle) && !me.blockedHandles.includes(m.senderHandle)
          : true
      );
    const priv = privateCloseMessages.map((pm) => ({
      id: pm.id,
      type: 'close_guess' as const,
      senderHandle: pm.senderHandle,
      text: pm.guess,
      timestamp: pm.timestamp,
    }));
    return [...pub, ...priv].sort((a, b) => a.timestamp - b.timestamp);
  }, [room.messages, privateCloseMessages, prefs.showSystemMessages, me.mutedHandles, me.blockedHandles]);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [mergedMessages.length]);

  const sortedPlayers = useMemo(() => {
    return [...room.participants].sort((a, b) => {
      if (a.role === 'spectator' && b.role !== 'spectator') return 1;
      if (b.role === 'spectator' && a.role !== 'spectator') return -1;
      if (room.config.mode === 'survival' && !room.config.enableModeRotation) {
        const rank = (p: typeof a) =>
          p.eliminatedInSurvival ? p.eliminatedAtRound ?? 0 : Number.MAX_SAFE_INTEGER;
        if (rank(a) !== rank(b)) return rank(b) - rank(a);
      }
      return b.score - a.score;
    });
  }, [room.participants, room.config.mode, room.config.enableModeRotation]);

  const copyInviteLink = () => {
    const url = `${window.location.origin}?room=${room.code}`;
    navigator.clipboard
      .writeText(url)
      .then(() => onToast(`Link de convite copiado (${room.code})!`, 'success'))
      .catch(() => onToast(`Código da sala: ${room.code}`, 'info'));
  };

  const runAdminCommand = (
    action:
      | 'start_match'
      | 'end_match'
      | 'restart_round'
      | 'skip_word'
      | 'change_drawer'
      | 'kick_player'
      | 'ban_player'
      | 'mute_player'
      | 'warn_player'
      | 'promote_mod'
      | 'rematch'
      | 'close_room',
    targetHandle?: string
  ) => {
    socket.emit('room:admin_action', { action, targetHandle }, (res: { ok: boolean; error?: string }) => {
      if (!res?.ok && res?.error) {
        onToast(res.error, 'error');
      }
    });
  };

  const handleSendChat = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = chatInput.trim();
    if (!trimmed) return;
    setChatInput('');
    socket.emit('chat:send', { text: trimmed }, (res: { ok: boolean; error?: string }) => {
      if (!res?.ok && res?.error) {
        onToast(res.error, 'warning');
      }
    });
  };

  const toggleFavoriteRoom = () => {
    const has = prefs.favoriteRoomCodes.includes(room.code);
    onUpdatePrefs({
      favoriteRoomCodes: has
        ? prefs.favoriteRoomCodes.filter((c) => c !== room.code)
        : [...prefs.favoriteRoomCodes, room.code],
    });
    onToast(has ? 'Removida das salas favoritas.' : 'Sala salva nos favoritos!', 'info');
  };

  const activeModeMeta =
    GAME_MODES_INFO[room.round?.mode ?? room.config.mode] ?? GAME_MODES_INFO.classic;

  return (
    <section className={styles.arenaWrap}>
      {/* Top Room Header */}
      <header className={`rbs-card ${styles.topBar}`}>
        <div className={styles.roomMeta}>
          <h2 style={{ fontSize: '1.15rem' }}>{room.config.roomName}</h2>
          <span className="rbs-badge rbs-mono">#{room.code}</span>
          <span className="rbs-badge">{activeModeMeta.name}</span>
          {room.round && (
            <span className="rbs-badge rbs-mono">
              Rodada {room.round.roundNumber}/{room.round.totalRounds}
            </span>
          )}
          {isSpectator && <span className="rbs-badge">Modo Espectador</span>}
        </div>

        <div className={styles.roomMeta}>
          <button type="button" className="rbs-btn rbs-btn-sm" onClick={copyInviteLink}>
            Copiar Convite
          </button>
          <button type="button" className="rbs-btn rbs-btn-sm" onClick={toggleFavoriteRoom}>
            {prefs.favoriteRoomCodes.includes(room.code) ? '★ Favorita' : '☆ Favoritar'}
          </button>
          {isMod && (
            <button
              type="button"
              className="rbs-btn rbs-btn-sm"
              onClick={() => setShowAdminDrawer((s) => !s)}
            >
              Painel Moderação
            </button>
          )}
          {isAdmin && (
            <button
              type="button"
              className="rbs-btn rbs-btn-sm"
              onClick={() => setShowEditRoomModal(true)}
            >
              Regras da Sala
            </button>
          )}
          <button type="button" className="rbs-btn rbs-btn-sm" onClick={onOpenGlobalSettings}>
            Aparência & Som
          </button>
          <button type="button" className="rbs-btn rbs-btn-sm rbs-btn-danger" onClick={onLeaveRoom}>
            Sair
          </button>
        </div>
      </header>

      {/* Admin / Moderator Action Bar */}
      {isMod && showAdminDrawer && (
        <div
          className="rbs-card"
          style={{
            padding: '0.75rem 1rem',
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '0.6rem',
          }}
        >
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.45rem' }}>
            <button
              type="button"
              className="rbs-btn rbs-btn-sm"
              onClick={() => runAdminCommand('skip_word')}
            >
              Pular Palavra
            </button>
            <button
              type="button"
              className="rbs-btn rbs-btn-sm"
              onClick={() => runAdminCommand('restart_round')}
            >
              Reiniciar Rodada
            </button>
            <button
              type="button"
              className="rbs-btn rbs-btn-sm"
              onClick={() => runAdminCommand('change_drawer')}
            >
              Trocar Desenhista
            </button>
            {isAdmin && room.status !== 'lobby' && (
              <button
                type="button"
                className="rbs-btn rbs-btn-sm rbs-btn-danger"
                onClick={() => runAdminCommand('end_match')}
              >
                Encerrar Partida
              </button>
            )}
            {isAdmin && (
              <button
                type="button"
                className="rbs-btn rbs-btn-sm rbs-btn-danger"
                onClick={() => runAdminCommand('close_room')}
              >
                Fechar Sala
              </button>
            )}
          </div>
          {room.adminLogs[0] && (
            <span style={{ fontSize: '0.78rem', color: 'var(--text-secondary)' }}>
              Último registro: {room.adminLogs[0]}
            </span>
          )}
        </div>
      )}

      {/* Teams Scoreboard Banner */}
      {(room.config.mode === 'teams' || room.round?.mode === 'teams') && (
        <div className={styles.teamsBar}>
          <div className={styles.teamBoxCoral}>
            <span>Equipe Coral</span>
            <span className="rbs-mono">{room.teamScores.coral} pts</span>
          </div>
          <div className={styles.teamBoxTurquesa}>
            <span>Equipe Turquesa</span>
            <span className="rbs-mono">{room.teamScores.turquesa} pts</span>
          </div>
        </div>
      )}

      {/* Active Round Status Bar (Timer, Masked Word, Hints) */}
      {room.round && room.status !== 'lobby' && room.status !== 'match_end' && (
        <div className={`rbs-card ${styles.wordHeader}`}>
          <div>
            <div style={{ fontSize: '0.78rem', fontWeight: 700, color: 'var(--text-secondary)' }}>
              {isTelephone
                ? 'Todos jogam ao mesmo tempo, cada um em uma corrente'
                : `Categoria: ${room.round.category} • ${
                    room.round.drawerHandle
                      ? `Desenhista: ${room.round.drawerHandle}`
                      : 'Todos Desenham Simultaneamente'
                  }`}
            </div>

            {isTelephone ? (
              <div className={styles.maskedWord} style={{ letterSpacing: 'normal' }}>
                {room.status === 'drawing'
                  ? `Etapa ${(room.round.telephoneStepIndex ?? 0) + 1} de ${
                      room.round.telephoneTotalSteps ?? 1
                    }: ${room.round.telephoneStepKind === 'guess' ? 'descrever' : 'desenhar'}`
                  : 'Correntes reveladas'}
              </div>
            ) : room.round.revealedWordAtEnd ? (
              <div className={styles.maskedWord}>
                Palavra: {room.round.revealedWordAtEnd.toUpperCase()}
              </div>
            ) : mySecretWord ? (
              <div className={styles.maskedWord} style={{ color: 'var(--accent)' }}>
                Desenhe: {mySecretWord.toUpperCase()}
              </div>
            ) : guessedBanner ? (
              <div className={styles.maskedWord} style={{ color: 'var(--success)' }}>
                ✓ Você acertou: {guessedBanner.word.toUpperCase()} (+{guessedBanner.points} pts)
              </div>
            ) : (
              <div className={styles.maskedWord}>
                {room.round.maskedWord}{' '}
                {room.round.wordLengths.length > 0 && (
                  <span style={{ fontSize: '0.82rem', letterSpacing: 'normal' }}>
                    ({room.round.wordLengths.join('-')})
                  </span>
                )}
              </div>
            )}

          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', flexWrap: 'wrap' }}>
            {closeBanner && (
              <div className={styles.closeAlertBanner} role="status" aria-live="assertive">
                <span className={styles.closeBadge}>QUASE</span>
                <span>“{closeBanner.guess}” está quase lá!</span>
              </div>
            )}
            {isCurrentDrawer &&
              room.config.allowDrawerHints &&
              room.config.allowHints &&
              room.round.mode !== 'all_draw' && (
                <button
                  type="button"
                  className="rbs-btn rbs-btn-sm"
                  onClick={() => socket.emit('round:request_drawer_hint')}
                >
                  Revelar Letra
                </button>
              )}
            <div
              className={`${styles.timerPill} ${
                secondsLeft <= 10 && room.status === 'drawing' ? styles.timerUrgent : ''
              }`}
              aria-live="polite"
            >
              ⏱ {secondsLeft}s
            </div>
          </div>
        </div>
      )}

      {isEliminated && room.status !== 'match_end' && (
        <div className="rbs-card" role="status" style={{ padding: '0.7rem 1rem', fontWeight: 700 }}>
          Você foi eliminado. Continue assistindo e conversando até o fim da partida.
        </div>
      )}

      {/* Main Layout Grid: Center Stage + Right Sidebar */}
      <div
        className={`${styles.mainGrid} ${
          prefs.canvasSizePreset === 'wide' ? styles.mainGridWide : ''
        }`}
      >
        {/* LEFT / CENTER STAGE */}
        <div>
          {/* 1. LOBBY VIEW */}
          {room.status === 'lobby' && (
            <div className={`rbs-card ${styles.lobbyCard}`}>
              <div
                style={{
                  display: 'flex',
                  flexWrap: 'wrap',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: '0.75rem',
                }}
              >
                <div>
                  <h3>Sala de Espera ({room.participants.length}/{room.config.maxPlayers})</h3>
                  <p style={{ margin: '0.2rem 0 0', fontSize: '0.86rem', color: 'var(--text-secondary)' }}>
                    {room.config.isPublic ? 'Sala Pública' : `Sala Privada • Código ${room.code}`} •{' '}
                    {room.config.totalRounds} rodadas • {room.config.roundDurationSec}s por turno •
                    Temas: {room.config.categories.join(', ')}
                  </p>
                </div>

                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem' }}>
                  {room.config.allowSpectators && !isAdmin && (
                    <button
                      type="button"
                      className="rbs-btn rbs-btn-sm"
                      onClick={() =>
                        socket.emit('room:toggle_spectator', { spectator: !isSpectator })
                      }
                    >
                      {isSpectator ? 'Entrar como Jogador' : 'Virar Espectador'}
                    </button>
                  )}

                  {!isSpectator && !isAdmin && (
                    <button
                      id="lobby-ready-btn"
                      type="button"
                      className={`rbs-btn ${myParticipant?.isReady ? 'rbs-btn-secondary' : ''}`}
                      onClick={() =>
                        socket.emit('room:ready', { ready: !myParticipant?.isReady })
                      }
                    >
                      {myParticipant?.isReady ? '✓ Estou Pronto!' : 'Confirmar Pronto'}
                    </button>
                  )}

                  {isAdmin && (
                    <button
                      id="lobby-start-match-btn"
                      type="button"
                      className="rbs-btn rbs-btn-primary"
                      onClick={() => runAdminCommand('start_match')}
                    >
                      Iniciar Partida Agora
                    </button>
                  )}
                </div>
              </div>

              <div className={styles.lobbyGrid}>
                {room.participants.map((p) => (
                  <div
                    key={p.handle}
                    className="rbs-card"
                    style={{
                      padding: '0.7rem 0.85rem',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '0.45rem',
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
                      <PlayerAvatar avatarId={p.avatarId} frameId={p.frameId} size={42} />
                      <div style={{ minWidth: 0, flex: 1 }}>
                        <div
                          style={{
                            fontWeight: 800,
                            fontSize: '0.92rem',
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                            cursor: 'pointer',
                          }}
                          onClick={() => onViewProfile(p.handle)}
                        >
                          {p.handle}
                        </div>
                        <div style={{ fontSize: '0.76rem', color: 'var(--text-secondary)' }}>
                          Nv.{p.level} •{' '}
                          {p.role === 'admin'
                            ? '★ Admin'
                            : p.role === 'moderator'
                            ? 'Moderador'
                            : p.role === 'spectator'
                            ? 'Espectador'
                            : p.isReady
                            ? '✓ Pronto'
                            : 'Aguardando'}
                        </div>
                      </div>
                    </div>

                    {room.config.mode === 'teams' && p.role !== 'spectator' && (
                      <div style={{ display: 'flex', gap: '0.35rem' }}>
                        {(['coral', 'turquesa'] as const).map((tm) => (
                          <button
                            key={tm}
                            type="button"
                            className={`rbs-btn rbs-btn-sm ${
                              p.team === tm ? 'rbs-btn-primary' : ''
                            }`}
                            disabled={p.handle !== me.fullHandle && !isMod}
                            onClick={() =>
                              socket.emit('room:switch_team', {
                                team: tm,
                                targetHandle: p.handle,
                              })
                            }
                          >
                            {tm === 'coral' ? 'Coral' : 'Turquesa'}
                          </button>
                        ))}
                      </div>
                    )}

                    {isAdmin && p.handle !== me.fullHandle && (
                      <div style={{ display: 'flex', gap: '0.35rem', flexWrap: 'wrap' }}>
                        <button
                          type="button"
                          className="rbs-btn rbs-btn-sm"
                          onClick={() => runAdminCommand('promote_mod', p.handle)}
                        >
                          {p.role === 'moderator' ? 'Remover Mod' : '+ Mod'}
                        </button>
                        <button
                          type="button"
                          className="rbs-btn rbs-btn-sm rbs-btn-danger"
                          onClick={() => runAdminCommand('kick_player', p.handle)}
                        >
                          Remover
                        </button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* 2. CHOOSING WORD PHASE */}
          {room.status === 'choosing_word' && room.round && (
            <div className={`rbs-card ${styles.choiceOverlay}`}>
              {room.round.drawerHandle === me.fullHandle && wordChoices.length > 0 ? (
                <>
                  <h3>Escolha em segredo a palavra que você vai desenhar ({secondsLeft}s)</h3>
                  <div className={styles.choicesRow}>
                    {wordChoices.map((w, idx) => (
                      <button
                        key={w.term}
                        type="button"
                        className="rbs-btn rbs-btn-primary"
                        onClick={() => socket.emit('round:choose_word', { index: idx })}
                      >
                        <span>{w.term}</span>
                        <span className="rbs-badge" style={{ color: 'var(--text-primary)' }}>
                          {w.category} • {w.difficulty}
                        </span>
                      </button>
                    ))}
                  </div>
                </>
              ) : (
                <>
                  <h3>{room.round.drawerHandle} está escolhendo uma palavra secreta...</h3>
                  <p style={{ color: 'var(--text-secondary)', margin: 0 }}>
                    Prepare seus dedos no teclado! O cronômetro começa em instantes.
                  </p>
                </>
              )}
            </div>
          )}

          {/* 3. ACTIVE DRAWING CANVAS */}
          {room.status === 'drawing' && room.round && isTelephone && (
            <TelephoneStage
              socket={socket}
              room={room}
              task={isSpectator ? null : telephoneTask}
              secondsLeft={secondsLeft}
              prefs={prefs}
              onToast={onToast}
              onUpdatePrefs={onUpdatePrefs}
            />
          )}

          {room.status === 'drawing' && room.round && !isTelephone && (
            <DrawingCanvas
              socket={socket}
              canDraw={isCurrentDrawer}
              isBlindDrawer={room.round.mode === 'blind' && isCurrentDrawer}
              strokes={room.strokes}
              roomConfig={room.config}
              activeRestrictions={room.round.activeRestrictions}
              allowedThreeColors={room.round.allowedThreeColors}
              prefs={prefs}
              onSaveCustomPalette={(name, colors) => {
                onUpdatePrefs({
                  customPalettes: [
                    ...prefs.customPalettes,
                    { id: `pal_${Date.now()}`, name, colors },
                  ],
                });
                onToast(`Paleta "${name}" salva nas suas preferências!`, 'success');
              }}
            />
          )}

          {/* 4. VOTING & POST-ROUND FAST REPLAY */}
          {(room.status === 'voting' || room.status === 'round_end') && room.round && (
            <div className="rbs-card" style={{ padding: '1.1rem', display: 'flex', flexDirection: 'column', gap: '1rem' }}>
              <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: '0.5rem' }}>
                <h3>
                  {room.status === 'voting'
                    ? 'Vote nas Melhores Obras & Interpretações!'
                    : isTelephone
                    ? 'Fim da rodada de Telefone sem Fio'
                    : `Replay Rápido da Rodada • Palavra: "${room.round.revealedWordAtEnd}"`}
                </h3>
                <span className="rbs-badge rbs-mono">Próxima etapa em {secondsLeft}s</span>
              </div>

              {isTelephone ? (
                <TelephoneChains
                  round={room.round}
                  myHandle={me.fullHandle}
                  voteLabels={VOTE_LABELS}
                  onVote={(submissionId, category) =>
                    socket.emit('round:vote_submission', { submissionId, category })
                  }
                />
              ) : room.round.submissionsForVoting.length > 0 ? (
                <div className={styles.votingGrid}>
                  {room.round.submissionsForVoting.map((sub) => (
                    <div
                      key={sub.id}
                      className="rbs-card"
                      style={{ padding: '0.8rem', display: 'flex', flexDirection: 'column', gap: '0.55rem' }}
                    >
                      <div style={{ fontWeight: 800, display: 'flex', justifyContent: 'space-between' }}>
                        <span>Autor: {sub.authorHandle}</span>
                        <span className="rbs-badge">{sub.category}</span>
                      </div>

                      {sub.interpretationText ? (
                        <div
                          style={{
                            padding: '1rem',
                            borderRadius: 'var(--radius-sm)',
                            background: 'var(--bg-elevated)',
                            fontSize: '1.05rem',
                            fontWeight: 700,
                          }}
                        >
                          “{sub.interpretationText}”
                        </div>
                      ) : (
                        <ReplayPlayer strokes={sub.strokes} autoPlayFast />
                      )}

                      {sub.authorHandle !== me.fullHandle && (
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.35rem' }}>
                          {VOTE_LABELS.map(([cat, label]) => (
                            <button
                              key={cat}
                              type="button"
                              className="rbs-btn rbs-btn-sm"
                              onClick={() =>
                                socket.emit('round:vote_submission', {
                                  submissionId: sub.id,
                                  category: cat,
                                })
                              }
                            >
                              {label} ({sub.votes[cat] ?? 0})
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              ) : (
                <p style={{ margin: 0, color: 'var(--text-secondary)' }}>
                  Nenhum traço registrado nesta rodada. Preparando próximo turno...
                </p>
              )}

              {/* Vote for Next Theme / Mode */}
              {room.config.allowThemeVoting &&
                room.round.nextThemeOptions &&
                room.round.nextThemeOptions.length > 0 && (
                  <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '0.45rem' }}>
                    <strong style={{ fontSize: '0.84rem' }}>Votar no próximo tema:</strong>
                    {room.round.nextThemeOptions.map((cat) => (
                      <button
                        key={cat}
                        type="button"
                        className="rbs-btn rbs-btn-sm"
                        onClick={() => socket.emit('round:vote_next', { theme: cat })}
                      >
                        {cat} ({room.round?.themeVotes?.[cat] ?? 0})
                      </button>
                    ))}
                  </div>
                )}

              {room.config.allowModeVoting &&
                room.round.nextModeOptions &&
                room.round.nextModeOptions.length > 0 && (
                  <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '0.45rem' }}>
                    <strong style={{ fontSize: '0.84rem' }}>Votar no próximo modo:</strong>
                    {room.round.nextModeOptions.map((m: GameMode) => (
                      <button
                        key={m}
                        type="button"
                        className="rbs-btn rbs-btn-sm"
                        onClick={() => socket.emit('round:vote_next', { mode: m })}
                      >
                        {GAME_MODES_INFO[m].name} ({room.round?.modeVotes?.[m] ?? 0})
                      </button>
                    ))}
                  </div>
                )}
            </div>
          )}

          {/* 5. MATCH END PODIUM */}
          {room.status === 'match_end' && (
            <div className="rbs-card" style={{ padding: '1.3rem', display: 'flex', flexDirection: 'column', gap: '1.1rem' }}>
              <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: '0.75rem' }}>
                <div>
                  <h2>Resultado Final da Partida</h2>
                  <p style={{ margin: '0.2rem 0 0', color: 'var(--text-secondary)', fontSize: '0.88rem' }}>
                    Estatísticas validadas e XP creditado nos perfis dos jogadores!
                  </p>
                </div>
                {isAdmin && (
                  <button
                    type="button"
                    className="rbs-btn rbs-btn-primary"
                    onClick={() => runAdminCommand('rematch')}
                  >
                    Jogar Novamente com a Mesma Sala
                  </button>
                )}
              </div>

              <div className={styles.podiumGrid}>
                {sortedPlayers
                  .filter((p) => p.role !== 'spectator')
                  .slice(0, 3)
                  .map((p, idx) => (
                    <div key={p.handle} className={`rbs-card ${styles.podiumCard}`}>
                      <span className="rbs-badge">
                        {idx === 0 ? '1º Lugar • Ouro' : idx === 1 ? '2º Lugar • Prata' : '3º Lugar • Bronze'}
                      </span>
                      <PlayerAvatar avatarId={p.avatarId} frameId={p.frameId} size={58} />
                      <strong>{p.handle}</strong>
                      <div className="rbs-mono" style={{ fontSize: '1.25rem', fontWeight: 800, color: 'var(--accent)' }}>
                        {p.score} pts
                      </div>
                      <div style={{ fontSize: '0.78rem', color: 'var(--text-secondary)' }}>
                        {p.wordsGuessedInMatch} acertos • {p.drawingsMadeInMatch} desenhos • Streak máx: {p.bestMatchStreak}
                      </div>
                    </div>
                  ))}
              </div>
            </div>
          )}
        </div>

        {/* RIGHT SIDEBAR: LIVE PLAYERS SCOREBOARD + CHAT */}
        <aside className={styles.sideColumn}>
          <div className={`rbs-card ${styles.playersPanel}`}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <strong style={{ fontSize: '0.9rem' }}>
                Classificação ({room.participants.filter((p) => p.role !== 'spectator').length})
              </strong>
              {room.voteKick && (
                <span className="rbs-badge">
                  Expulsar {room.voteKick.targetHandle}: {room.voteKick.votesYes.length}/{room.voteKick.needed}
                </span>
              )}
            </div>

            {sortedPlayers.map((p, idx) => {
              const isDrawer = room.round?.drawerHandle === p.handle;
              return (
                <div
                  key={p.handle}
                  className={`${styles.playerRow} ${
                    p.hasGuessedCurrentRound ? styles.playerRowGuessed : ''
                  } ${isDrawer ? styles.playerRowDrawer : ''}`}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.48rem', minWidth: 0 }}>
                    <span className="rbs-mono" style={{ fontSize: '0.75rem', fontWeight: 800 }}>
                      {p.role === 'spectator' ? '👁' : `${idx + 1}.`}
                    </span>
                    <PlayerAvatar avatarId={p.avatarId} frameId={p.frameId} size={32} />
                    <div style={{ minWidth: 0 }}>
                      <div
                        style={{
                          fontWeight: 700,
                          fontSize: '0.83rem',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                          whiteSpace: 'nowrap',
                          cursor: 'pointer',
                        }}
                        onClick={() => onViewProfile(p.handle)}
                      >
                        {isDrawer ? '✎ ' : ''}
                        {room.config.mode === 'survival' && p.eliminatedInSurvival ? '✕ ' : ''}
                        {p.handle}
                        {!p.isConnected ? ' (reconectando...)' : ''}
                      </div>
                      <div style={{ fontSize: '0.72rem', opacity: 0.85 }}>
                        {p.role === 'spectator'
                          ? 'Espectador'
                          : room.config.mode === 'survival' && p.eliminatedInSurvival
                          ? `${p.score} pts • Eliminado`
                          : `${p.score} pts ${p.currentStreak >= 2 ? `• 🔥x${p.currentStreak}` : ''}`}
                      </div>
                    </div>
                  </div>

                  {p.handle !== me.fullHandle && (
                    <div style={{ display: 'flex', gap: '0.25rem' }}>
                      {isMod && (
                        <button
                          type="button"
                          className="rbs-btn rbs-btn-sm"
                          title={p.isMutedInRoom ? 'Reativar chat' : 'Silenciar na sala'}
                          onClick={() => runAdminCommand('mute_player', p.handle)}
                        >
                          {p.isMutedInRoom ? '🔊' : '🔇'}
                        </button>
                      )}
                      {p.role !== 'admin' && !isSpectator && (
                        <button
                          type="button"
                          className="rbs-btn rbs-btn-sm"
                          title="Votar para expulsar ou denunciar"
                          onClick={() => socket.emit('room:vote_kick', { targetHandle: p.handle })}
                        >
                          ⚑
                        </button>
                      )}
                      <button
                        type="button"
                        className="rbs-btn rbs-btn-sm"
                        title="Denunciar jogador à moderação"
                        onClick={() => {
                          apiClient
                            .reportModeration({
                              targetType: 'player',
                              targetId: p.handle,
                              reason: 'Comportamento inadequado na partida',
                              roomCode: room.code,
                            })
                            .then(() => onToast(`Denúncia contra ${p.handle} registrada.`, 'info'));
                        }}
                      >
                        !
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {/* REAL-TIME GUESS & CHAT PANEL */}
          <div className={`rbs-card ${styles.chatPanel}`}>
            <strong style={{ fontSize: '0.9rem' }}>
              {room.status === 'drawing' &&
              !isCurrentDrawer &&
              !isSpectator &&
              !isTelephone &&
              !isEliminated
                ? room.round?.mode === 'interpretation'
                  ? 'Envie sua Interpretação'
                  : 'Chat & Palpites em Tempo Real'
                : 'Chat da Sala'}
            </strong>

            <div className={styles.chatList} role="log" aria-live="polite">
              {mergedMessages.map((m) => (
                <div
                  key={m.id}
                  className={`${styles.msgItem} ${
                    m.type === 'guess_correct'
                      ? styles.msgCorrect
                      : m.type === 'close_guess'
                      ? styles.msgClose
                      : m.type === 'system'
                      ? styles.msgSystem
                      : styles.msgChat
                  }`}
                  style={{
                    padding: prefs.chatDensity === 'compact' ? '0.2rem 0.45rem' : undefined,
                  }}
                >
                  {m.type === 'close_guess' ? (
                    <>
                      <span className={styles.closeBadge}>QUASE</span>
                      <strong>{m.senderHandle}:</strong>
                      <span>{m.text}</span>
                      <span style={{ fontSize: '0.72rem', opacity: 0.85 }}>
                        (oculto • só você vê)
                      </span>
                    </>
                  ) : (
                    <>
                      {m.senderHandle && m.type !== 'guess_correct' && (
                        <strong>{m.senderHandle}: </strong>
                      )}
                      <span>{m.text}</span>
                    </>
                  )}
                </div>
              ))}
              <div ref={chatEndRef} />
            </div>

            {closeBanner && (
              <div className={styles.closeAlertBanner} role="alert">
                <div>
                  <span className={styles.closeBadge}>QUASE</span>{' '}
                  <span>“{closeBanner.guess}” — oculto para os outros jogadores!</span>
                </div>
              </div>
            )}

            <form className={styles.chatForm} onSubmit={handleSendChat}>
              <input
                id="arena-chat-input"
                type="text"
                className="rbs-input"
                maxLength={140}
                placeholder={
                  isSpectator
                    ? 'Mensagem de espectador...'
                    : isEliminated
                    ? 'Converse sem entregar a palavra...'
                    : isTelephone
                    ? room.status === 'drawing'
                      ? 'Converse sem entregar sua corrente...'
                      : 'Mensagem no chat...'
                    : isCurrentDrawer
                    ? 'Mensagem no chat (sem revelar a palavra)...'
                    : myParticipant?.hasGuessedCurrentRound
                    ? 'Você já acertou! Converse com a sala...'
                    : 'Digite seu palpite aqui...'
                }
                value={chatInput}
                onChange={(e) => setChatInput(e.target.value)}
              />
              <button id="arena-chat-submit" type="submit" className="rbs-btn rbs-btn-primary">
                Enviar
              </button>
            </form>
          </div>
        </aside>
      </div>

      {showEditRoomModal && (
        <CreateRoomModal
          initialConfig={room.config}
          isEditingExisting
          onClose={() => setShowEditRoomModal(false)}
          onSubmit={(updatedConfig: RoomConfig) => {
            socket.emit('room:update_config', { config: updatedConfig }, (res: { ok: boolean }) => {
              if (res?.ok) {
                onToast('Configurações da sala atualizadas!', 'success');
                setShowEditRoomModal(false);
              }
            });
          }}
        />
      )}
    </section>
  );
}
