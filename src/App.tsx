import React, { useCallback, useEffect, useState } from 'react';
import type {
  PlayerProfileDTO,
  PublicRoomSummary,
  RoomConfig,
  RoomStateDTO,
  VoteCategory,
} from '../shared/types.js';
import {
  apiClient,
  getStoredGuestToken,
} from './services/api.js';
import { getSocket } from './services/socket.js';
import { usePreferences } from './services/preferences.js';
import { soundEngine } from './services/sound.js';
import {
  ColorblindFiltersSVG,
  PlayerAvatar,
  RabiscariaLogo,
} from './components/Icons.js';
import { AuthModal } from './components/AuthModal.js';
import { CreateRoomModal } from './components/CreateRoomModal.js';
import { HomeHub } from './components/HomeHub.js';
import { GameArena } from './components/GameArena.js';
import { SettingsTab } from './components/SettingsTab.js';
import { ProfileAndSocial } from './components/ProfileAndSocial.js';
import {
  EventsAndRankingsView,
  RulesLabView,
  TutorialModal,
  WordPacksStudio,
} from './components/CommunityHubs.js';
import styles from './App.module.css';

type NavTab =
  | 'inicio'
  | 'partida'
  | 'pacotes'
  | 'eventos'
  | 'laboratorio'
  | 'perfil'
  | 'configuracoes';

interface ToastItem {
  id: string;
  text: string;
  kind: 'info' | 'success' | 'warning' | 'error';
}

export function App() {
  const { prefs, updatePrefs, resetPrefs } = usePreferences();
  const socket = getSocket();

  const [booting, setBooting] = useState(true);
  const [connected, setConnected] = useState(socket.connected);
  const [me, setMe] = useState<PlayerProfileDTO | null>(null);
  const [activeTab, setActiveTab] = useState<NavTab>('inicio');
  const [room, setRoom] = useState<RoomStateDTO | null>(null);
  const [publicRooms, setPublicRooms] = useState<PublicRoomSummary[]>([]);

  const [showAuthModal, setShowAuthModal] = useState(false);
  const [showCreateRoomModal, setShowCreateRoomModal] = useState(false);
  const [prefilledRoomConfig, setPrefilledRoomConfig] = useState<RoomConfig | undefined>(undefined);
  const [showTutorial, setShowTutorial] = useState(false);
  const [inspectedHandle, setInspectedHandle] = useState<string | null>(null);

  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [incomingInvite, setIncomingInvite] = useState<{
    fromHandle: string;
    roomCode: string;
    roomName: string;
  } | null>(null);
  const [pendingUrlRoomCode, setPendingUrlRoomCode] = useState<string | null>(() => {
    const params = new URLSearchParams(window.location.search);
    return params.get('room')?.trim().toUpperCase() || null;
  });

  const pushToast = useCallback(
    (text: string, kind: 'info' | 'success' | 'warning' | 'error' = 'info') => {
      const id = `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      setToasts((prev) => [...prev.slice(-3), { id, text, kind }]);
      window.setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, 4200);
    },
    []
  );

  useEffect(() => {
    soundEngine.syncBackgroundMusic(prefs);
  }, [prefs]);

  const refreshMe = useCallback(async () => {
    const token = getStoredGuestToken();
    if (!token) return null;
    try {
      const res = await apiClient.getMe();
      if (res.ok && res.profile) {
        setMe(res.profile);
        return res.profile;
      }
    } catch {
      // ignore transient offline
    }
    return null;
  }, []);

  // Initial boot: restore saved guest session & load public rooms
  useEffect(() => {
    let mounted = true;
    (async () => {
      const restored = await refreshMe();
      try {
        const rm = await apiClient.listPublicRooms();
        if (mounted && rm.ok) setPublicRooms(rm.rooms);
      } catch {
        // ignore
      }
      if (!mounted) return;
      setBooting(false);
      if (!restored) {
        setShowAuthModal(true);
      } else if (!prefs.tutorialCompleted) {
        setShowTutorial(true);
      }
    })();
    return () => {
      mounted = false;
    };
  }, [refreshMe]);

  // Socket lifecycle & global multiplayer events
  useEffect(() => {
    const identifySocket = () => {
      const token = getStoredGuestToken();
      if (!token) return;
      socket.emit(
        'auth:identify',
        { token },
        (res: { ok: boolean; profile?: PlayerProfileDTO; resumedRoom?: RoomStateDTO | null }) => {
          if (res?.ok && res.profile) {
            setMe(res.profile);
            if (res.resumedRoom) {
              setRoom(res.resumedRoom);
              setActiveTab('partida');
              pushToast('Reconectado à partida em andamento!', 'success');
            }
          }
        }
      );
    };

    const onConnect = () => {
      setConnected(true);
      identifySocket();
    };

    const onDisconnect = () => {
      setConnected(false);
    };

    const onPublicList = (list: PublicRoomSummary[]) => {
      setPublicRooms(list);
    };

    const onRoomState = (nextState: RoomStateDTO) => {
      setRoom((prev) => {
        if (prev && nextState.participants.length !== prev.participants.length) {
          soundEngine.playJoinLeave(
            prefs,
            nextState.participants.length > prev.participants.length
          );
        }
        // Quadros individuais não viajam no estado público: mantém os traços locais da mesma etapa
        const mode = nextState.round?.mode;
        if (
          prev &&
          (mode === 'all_draw' || mode === 'telephone') &&
          prev.code === nextState.code &&
          prev.status === 'drawing' &&
          nextState.status === 'drawing' &&
          prev.round?.startedAt === nextState.round?.startedAt
        ) {
          return { ...nextState, strokes: prev.strokes };
        }
        return nextState;
      });
      if (nextState.status === 'match_end') {
        refreshMe();
      }
    };

    const onStrokeCommitted = (data: { stroke: RoomStateDTO['strokes'][number] }) => {
      setRoom((prev) =>
        prev ? { ...prev, strokes: [...prev.strokes, data.stroke] } : prev
      );
    };

    const onCanvasSyncAll = (data: { strokes: RoomStateDTO['strokes'] }) => {
      setRoom((prev) => (prev ? { ...prev, strokes: data.strokes } : prev));
    };

    const onVoteUpdate = (data: {
      submissionId: string;
      votes: Record<VoteCategory, number>;
      authorHandle: string;
      score?: number;
      roundScore?: number;
      teamScores: RoomStateDTO['teamScores'];
    }) => {
      setRoom((prev) =>
        prev?.round
          ? {
              ...prev,
              teamScores: data.teamScores,
              participants: prev.participants.map((p) =>
                p.handle === data.authorHandle
                  ? {
                      ...p,
                      score: data.score ?? p.score,
                      roundScore: data.roundScore ?? p.roundScore,
                    }
                  : p
              ),
              round: {
                ...prev.round,
                submissionsForVoting: prev.round.submissionsForVoting.map((sub) =>
                  sub.id === data.submissionId ? { ...sub, votes: data.votes } : sub
                ),
              },
            }
          : prev
      );
    };

    const onChatMessage = (msg: RoomStateDTO['messages'][number]) => {
      if (msg.type === 'guess_correct') {
        soundEngine.playHit(prefs);
      }
      setRoom((prev) =>
        prev ? { ...prev, messages: [...prev.messages.slice(-79), msg] } : prev
      );
    };

    const onKicked = (data: { reason?: string }) => {
      setRoom(null);
      setActiveTab('inicio');
      pushToast(data?.reason || 'Você saiu da sala.', 'warning');
    };

    const onServerToast = (data: { text: string; kind?: ToastItem['kind'] }) => {
      if (data?.text) pushToast(data.text, data.kind || 'info');
    };

    const onRoomInvite = (data: {
      fromHandle: string;
      roomCode: string;
      roomName: string;
    }) => {
      setIncomingInvite(data);
      pushToast(`Convite de ${data.fromHandle} para a sala "${data.roomName}"!`, 'info');
    };

    socket.on('connect', onConnect);
    socket.on('disconnect', onDisconnect);
    socket.on('rooms:public_list', onPublicList);
    socket.on('room:state', onRoomState);
    socket.on('canvas:stroke_committed', onStrokeCommitted);
    socket.on('canvas:sync_all', onCanvasSyncAll);
    socket.on('round:vote_update', onVoteUpdate);
    socket.on('chat:message', onChatMessage);
    socket.on('room:kicked', onKicked);
    socket.on('room:toast', onServerToast);
    socket.on('social:room_invite', onRoomInvite);

    if (socket.connected) {
      identifySocket();
    }

    return () => {
      socket.off('connect', onConnect);
      socket.off('disconnect', onDisconnect);
      socket.off('rooms:public_list', onPublicList);
      socket.off('room:state', onRoomState);
      socket.off('canvas:stroke_committed', onStrokeCommitted);
      socket.off('canvas:sync_all', onCanvasSyncAll);
      socket.off('round:vote_update', onVoteUpdate);
      socket.off('chat:message', onChatMessage);
      socket.off('room:kicked', onKicked);
      socket.off('room:toast', onServerToast);
      socket.off('social:room_invite', onRoomInvite);
    };
  }, [socket, prefs, pushToast, refreshMe]);

  const joinRoom = useCallback(
    (opts: { code?: string; quick?: boolean; asSpectator?: boolean }) => {
      const token = getStoredGuestToken();
      if (!token || !me) {
        setShowAuthModal(true);
        return;
      }
      socket.emit(
        'room:join',
        { token, ...opts },
        (res: { ok: boolean; room?: RoomStateDTO; error?: string }) => {
          if (res?.ok && res.room) {
            setRoom(res.room);
            setActiveTab('partida');
            pushToast(`Conectado à sala #${res.room.code}!`, 'success');
          } else {
            pushToast(res?.error || 'Não foi possível entrar na sala.', 'error');
          }
        }
      );
    },
    [me, socket, pushToast]
  );

  // Auto-join deep link (?room=ABC123) as soon as player identity is ready
  useEffect(() => {
    if (me && pendingUrlRoomCode && !room) {
      const codeToJoin = pendingUrlRoomCode;
      setPendingUrlRoomCode(null);
      window.history.replaceState({}, '', window.location.pathname);
      joinRoom({ code: codeToJoin });
    }
  }, [me, pendingUrlRoomCode, room, joinRoom]);

  const createNewRoom = (
    config: RoomConfig,
    extra?: { isEventRoom?: boolean; eventTitle?: string }
  ) => {
    const token = getStoredGuestToken();
    if (!token || !me) {
      setShowAuthModal(true);
      return;
    }
    socket.emit(
      'room:create',
      { token, config, ...extra },
      (res: { ok: boolean; room?: RoomStateDTO; error?: string }) => {
        if (res?.ok && res.room) {
          setRoom(res.room);
          setShowCreateRoomModal(false);
          setPrefilledRoomConfig(undefined);
          setActiveTab('partida');
          pushToast(`Sala "${res.room.config.roomName}" criada (#${res.room.code})!`, 'success');
        } else {
          pushToast(res?.error || 'Falha ao criar a sala.', 'error');
        }
      }
    );
  };

  const leaveActiveRoom = () => {
    socket.emit('room:leave', {}, () => {
      setRoom(null);
      setActiveTab('inicio');
      apiClient.listPublicRooms().then((r) => r.ok && setPublicRooms(r.rooms)).catch(() => {});
    });
  };

  if (booting) {
    return (
      <div
        style={{
          minHeight: '100vh',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          gap: '0.9rem',
        }}
      >
        <RabiscariaLogo size={58} />
        <h2>Preparando o Ateliê Rabiscaria...</h2>
        <p style={{ margin: 0, color: 'var(--text-secondary)', fontSize: '0.9rem' }}>
          Sincronizando mesa de desenho e salas multiplayer em tempo real
        </p>
      </div>
    );
  }

  return (
    <div className={styles.shell}>
      <ColorblindFiltersSVG />

      {!connected && (
        <div className={styles.connBanner} role="alert">
          Reconectando ao servidor em tempo real... Suas configurações e sessão estão preservadas.
        </div>
      )}

      {/* Top Navigation Bar */}
      <nav className={styles.navbar} aria-label="Navegação principal">
        <div className={styles.navInner}>
          <button
            type="button"
            className={styles.brandBtn}
            onClick={() => setActiveTab(room ? 'partida' : 'inicio')}
          >
            <RabiscariaLogo size={38} />
            <div>
              <div className={styles.brandName}>Rabiscaria</div>
            </div>
          </button>

          <div className={styles.navLinks}>
            <button
              type="button"
              className={`rbs-btn rbs-btn-sm ${activeTab === 'inicio' ? 'rbs-btn-primary' : ''}`}
              onClick={() => setActiveTab('inicio')}
            >
              Início & Salas
            </button>

            {room && (
              <button
                type="button"
                className={`rbs-btn rbs-btn-sm ${activeTab === 'partida' ? 'rbs-btn-primary' : ''}`}
                onClick={() => setActiveTab('partida')}
              >
                ● Sala #{room.code}
              </button>
            )}

            <button
              type="button"
              className={`rbs-btn rbs-btn-sm ${activeTab === 'pacotes' ? 'rbs-btn-primary' : ''}`}
              onClick={() => setActiveTab('pacotes')}
            >
              Pacotes
            </button>

            <button
              type="button"
              className={`rbs-btn rbs-btn-sm ${activeTab === 'eventos' ? 'rbs-btn-primary' : ''}`}
              onClick={() => setActiveTab('eventos')}
            >
              Eventos & Ranking
            </button>

            <button
              type="button"
              className={`rbs-btn rbs-btn-sm ${
                activeTab === 'laboratorio' ? 'rbs-btn-primary' : ''
              }`}
              onClick={() => setActiveTab('laboratorio')}
            >
              Laboratório
            </button>

            <button
              type="button"
              className={`rbs-btn rbs-btn-sm ${activeTab === 'perfil' ? 'rbs-btn-primary' : ''}`}
              onClick={() => {
                if (!me) setShowAuthModal(true);
                else {
                  setInspectedHandle(null);
                  setActiveTab('perfil');
                }
              }}
            >
              Perfil & Amigos
            </button>

            <button
              id="nav-settings-btn"
              type="button"
              className={`rbs-btn rbs-btn-sm ${
                activeTab === 'configuracoes' ? 'rbs-btn-primary' : ''
              }`}
              onClick={() => setActiveTab('configuracoes')}
            >
              Configurações
            </button>
          </div>

          {me ? (
            <button
              type="button"
              className={styles.userChip}
              onClick={() => {
                if (room) {
                  setInspectedHandle(null);
                  setActiveTab('perfil');
                } else {
                  setShowAuthModal(true);
                }
              }}
            >
              <PlayerAvatar avatarId={me.avatarId} frameId={me.frameId} size={30} />
              <span className="rbs-mono">{me.fullHandle}</span>
              <span className="rbs-badge">Nv.{me.level}</span>
            </button>
          ) : (
            <button
              type="button"
              className="rbs-btn rbs-btn-sm rbs-btn-primary"
              onClick={() => setShowAuthModal(true)}
            >
              Entrar (Nome#001)
            </button>
          )}
        </div>
      </nav>

      {/* Main Active View */}
      <main className={styles.mainContent}>
        {activeTab === 'inicio' && (
          <HomeHub
            me={me}
            publicRooms={publicRooms}
            prefs={prefs}
            onQuickPlay={() => joinRoom({ quick: true })}
            onOpenCreateRoom={() => {
              if (!me) setShowAuthModal(true);
              else {
                setPrefilledRoomConfig(undefined);
                setShowCreateRoomModal(true);
              }
            }}
            onJoinByCode={(code, asSpectator) => joinRoom({ code, asSpectator })}
            onOpenSettings={() => setActiveTab('configuracoes')}
            onOpenEvents={() => setActiveTab('eventos')}
            onOpenLab={() => setActiveTab('laboratorio')}
            onOpenTutorial={() => setShowTutorial(true)}
            onRequireAuth={() => setShowAuthModal(true)}
          />
        )}

        {activeTab === 'partida' && room && me && (
          <GameArena
            socket={socket}
            room={room}
            me={me}
            prefs={prefs}
            onUpdatePrefs={updatePrefs}
            onLeaveRoom={leaveActiveRoom}
            onOpenGlobalSettings={() => setActiveTab('configuracoes')}
            onViewProfile={(handle) => {
              setInspectedHandle(handle);
              setActiveTab('perfil');
            }}
            onToast={pushToast}
          />
        )}

        {activeTab === 'pacotes' && (
          <WordPacksStudio
            me={me}
            onLaunchRoomWithPack={(packCode, packTitle) => {
              if (!me) {
                setShowAuthModal(true);
                return;
              }
              setPrefilledRoomConfig({
                ...(prefilledRoomConfig ?? {
                  roomName: `Mesa • ${packTitle}`,
                  isPublic: true,
                  minPlayers: 2,
                  maxPlayers: 10,
                  totalRounds: 4,
                  wordChoicesCount: 3,
                  roundDurationSec: 75,
                  intermissionSec: 6,
                  allowJoinInProgress: true,
                  allowSpectators: true,
                  requireReadyToStart: false,
                  autoStartWhenReady: false,
                  inactivityLimitSec: 240,
                  mode: 'classic',
                  enableModeRotation: false,
                  rotationModes: ['classic'],
                  allowThemeVoting: true,
                  allowModeVoting: false,
                  teamAssignment: 'auto',
                  roundsPerTeam: 2,
                  forbiddenMode: 'random',
                  forbiddenRestrictions: [],
                  drawTimeOverrideSec: null,
                  allowEraser: true,
                  allowFill: true,
                  allowBrushSizes: true,
                  allowCustomColors: true,
                  allowUndoRedo: true,
                  allowClearCanvas: true,
                  allowShapesAndLines: true,
                  allowDrawerHints: true,
                  allowHints: true,
                  maxHintsPerWord: 2,
                  hintIntervalSec: 20,
                  showWordLength: true,
                  revealLettersGradually: true,
                  unlimitedAttempts: true,
                  maxAttemptsPerRound: 8,
                  wrongGuessPenalty: 0,
                  baseGuessPoints: 100,
                  speedBonusMax: 60,
                  drawerPointsPerHit: 35,
                  streakBonusPoints: 15,
                  inappropriatePenalty: 20,
                  scoringRule: 'all_guessers',
                  categories: [packTitle],
                  difficulty: 'random',
                  customPackCodes: [packCode],
                  inlineCustomWords: [],
                  lab: {
                    enabled: false,
                    threeColorsOnly: false,
                    randomBrushSize: false,
                    tinyTimer: false,
                    noEraser: false,
                    randomRestrictionsEachRound: false,
                    extremeWordsOnly: false,
                    dualCategoryMix: false,
                    mirrorHorizontal: false,
                  },
                }),
                roomName: `Mesa • ${packTitle}`,
                customPackCodes: [packCode],
              });
              setShowCreateRoomModal(true);
            }}
            onToast={pushToast}
          />
        )}

        {activeTab === 'eventos' && (
          <EventsAndRankingsView
            onLaunchEventRoom={(cfg, eventTitle) =>
              createNewRoom(cfg, { isEventRoom: true, eventTitle })
            }
            onProfileUpdated={(p) => setMe(p)}
            onViewProfile={(handle) => {
              setInspectedHandle(handle);
              setActiveTab('perfil');
            }}
            onToast={pushToast}
          />
        )}

        {activeTab === 'laboratorio' && (
          <RulesLabView
            onLaunchLabRoom={(cfg) => createNewRoom(cfg, { isEventRoom: true })}
            onToast={pushToast}
          />
        )}

        {activeTab === 'perfil' && me && (
          <ProfileAndSocial
            me={me}
            inspectedHandle={inspectedHandle}
            activeRoomCode={room?.code ?? null}
            socket={socket}
            onEditIdentity={() => setShowAuthModal(true)}
            onJoinRoomCode={(code) => joinRoom({ code })}
            onClearInspected={() => setInspectedHandle(null)}
            onRefreshMe={refreshMe}
            onToast={pushToast}
          />
        )}

        {activeTab === 'configuracoes' && (
          <SettingsTab
            prefs={prefs}
            me={me}
            onUpdatePrefs={updatePrefs}
            onResetPrefs={resetPrefs}
            onRefreshMe={refreshMe}
          />
        )}
      </main>

      {/* Incoming Friend Room Invite Banner */}
      {incomingInvite && (
        <div className={`rbs-card ${styles.inviteBanner}`} role="alert">
          <strong>Convite de Partida!</strong>
          <span style={{ fontSize: '0.84rem' }}>
            <strong>{incomingInvite.fromHandle}</strong> chamou você para{' '}
            <em>{incomingInvite.roomName}</em> (#{incomingInvite.roomCode}).
          </span>
          <div style={{ display: 'flex', gap: '0.45rem' }}>
            <button
              type="button"
              className="rbs-btn rbs-btn-sm rbs-btn-primary"
              onClick={() => {
                const code = incomingInvite.roomCode;
                setIncomingInvite(null);
                joinRoom({ code });
              }}
            >
              Entrar Agora
            </button>
            <button
              type="button"
              className="rbs-btn rbs-btn-sm"
              onClick={() => setIncomingInvite(null)}
            >
              Ignorar
            </button>
          </div>
        </div>
      )}

      {/* Toast Notifications */}
      <div className={styles.toastStack} aria-live="polite">
        {toasts.map((t) => (
          <div key={t.id} className={styles.toast}>
            {t.text}
          </div>
        ))}
      </div>

      {/* Modals */}
      {showAuthModal && (
        <AuthModal
          existingProfile={me}
          canClose={Boolean(me)}
          onClose={() => setShowAuthModal(false)}
          onAuthenticated={(profile, newToken) => {
            setMe(profile);
            const activeToken = newToken || getStoredGuestToken();
            if (activeToken) {
              socket.emit('auth:identify', { token: activeToken });
            }
            if (!prefs.tutorialCompleted && !me) {
              setShowTutorial(true);
            }
            pushToast(`Bem-vindo ao ateliê, ${profile.fullHandle}!`, 'success');
          }}
        />
      )}

      {showCreateRoomModal && (
        <CreateRoomModal
          initialConfig={prefilledRoomConfig}
          onClose={() => {
            setShowCreateRoomModal(false);
            setPrefilledRoomConfig(undefined);
          }}
          onSubmit={(cfg) => createNewRoom(cfg)}
        />
      )}

      {showTutorial && (
        <TutorialModal
          onClose={() => {
            setShowTutorial(false);
            updatePrefs({ tutorialCompleted: true });
          }}
        />
      )}
    </div>
  );
}
