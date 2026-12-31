import crypto from 'node:crypto';
import type { Server, Socket } from 'socket.io';
import { metric } from '@vercel/functions';
import type {
  ActiveRoundPublicState,
  ChatMessage,
  Difficulty,
  ForbiddenRestriction,
  GameMode,
  PlayerProfileDTO,
  PublicRoomSummary,
  RoomConfig,
  RoomParticipant,
  RoomRole,
  RoomStateDTO,
  RoomStatus,
  RoundDrawingSubmission,
  StrokeEvent,
  TeamId,
  TelephoneTaskDTO,
  VoteCategory,
  WordEntry,
} from '../../shared/types.js';
import {
  DEFAULT_PALETTE,
  DEFAULT_ROOM_CONFIG,
  GAME_MODES_INFO,
} from '../../shared/constants.js';
import {
  OFFICIAL_CATEGORIES,
  selectRandomWords,
} from '../../shared/wordBank.js';
import {
  buildMaskedWord,
  containsInappropriateContent,
  normalizeAnswer,
  validateGuess,
} from './wordValidator.js';
import { repository } from '../storage/repository.js';
import {
  chainForPlayer,
  commitTelephoneStep,
  createTelephoneGame,
  latestDrawing,
  latestText,
  telephoneStepKind,
  textsKnownByPlayer,
  type TelephoneGame,
  type TelephoneStep,
} from './telephoneGame.js';

interface InternalRound {
  roundNumber: number;
  totalRounds: number;
  mode: GameMode;
  drawerHandle: string | null;
  activeTeam?: TeamId;
  secretWord: WordEntry | null;
  wordChoices: WordEntry[];
  revealedIndices: Set<number>;
  hints: string[];
  activeRestrictions: ForbiddenRestriction[];
  allowedThreeColors?: string[];
  startedAt: number;
  endsAt: number;
  hadPerfectDrawing: boolean;
  redoStack: StrokeEvent[];
  perPlayerStrokes: Map<string, StrokeEvent[]>; // Used in all_draw / telephone
  perPlayerRedo: Map<string, StrokeEvent[]>;
  telephone: TelephoneGame | null;
  interpretations: Map<string, string>; // Used in interpretation
  submissions: RoundDrawingSubmission[];
  submissionVoters: Map<string, Set<string>>; // submissionId -> set of voter handles
  nextThemeOptions: string[];
  nextModeOptions: GameMode[];
  themeVotes: Map<string, string>; // voterHandle -> category
  modeVotes: Map<string, GameMode>; // voterHandle -> mode
}

interface InternalRoom {
  code: string;
  config: RoomConfig;
  status: RoomStatus;
  hostHandle: string;
  participants: Map<string, RoomParticipant>;
  bannedHandles: Set<string>;
  teamScores: Record<TeamId, number>;
  messages: ChatMessage[];
  strokes: StrokeEvent[];
  round: InternalRound | null;
  usedTerms: Set<string>;
  extraPackWords: WordEntry[];
  drawerQueueIndex: number;
  currentRoundNumber: number;
  survivalDuelRounds: number;
  voteKick: {
    targetHandle: string;
    votesYes: Set<string>;
  } | null;
  adminLogs: string[];
  lastActivityByHandle: Map<string, number>;
  guessTimeSumByHandle: Map<string, number>;
  perfectDrawingHandles: Set<string>;
  phaseTimer: NodeJS.Timeout | null;
  tickTimer: NodeJS.Timeout | null;
  disconnectTimers: Map<string, NodeJS.Timeout>;
  isSpecialEvent?: boolean;
  eventTitle?: string;
}

const ALL_RESTRICTIONS: ForbiddenRestriction[] = [
  'no_black',
  'no_fill',
  'no_shapes',
  'three_colors',
  'no_lines',
  'no_eraser',
  'warm_only',
];

const WARM_COLORS = new Set([
  '#e11d48',
  '#e04f33',
  '#f97316',
  '#f59e0b',
  '#eab308',
  '#db2777',
  '#78350f',
  '#b45309',
  '#fde68a',
  '#ffffff',
]);

function sanitizeRoomConfig(partial?: Partial<RoomConfig>): RoomConfig {
  const merged: RoomConfig = {
    ...DEFAULT_ROOM_CONFIG,
    ...(partial ?? {}),
    lab: {
      ...DEFAULT_ROOM_CONFIG.lab,
      ...(partial?.lab ?? {}),
    },
  };
  merged.roomName = (merged.roomName || 'Mesa de Rabiscos').trim().slice(0, 42) || 'Mesa de Rabiscos';
  merged.minPlayers = Math.max(2, Math.min(12, Math.floor(merged.minPlayers || 2)));
  merged.maxPlayers = Math.max(merged.minPlayers, Math.min(16, Math.floor(merged.maxPlayers || 10)));
  merged.totalRounds = Math.max(1, Math.min(20, Math.floor(merged.totalRounds || 4)));
  merged.wordChoicesCount = Math.max(2, Math.min(5, Math.floor(merged.wordChoicesCount || 3)));
  merged.roundDurationSec = Math.max(15, Math.min(180, Math.floor(merged.roundDurationSec || 75)));
  merged.intermissionSec = Math.max(3, Math.min(25, Math.floor(merged.intermissionSec || 6)));
  merged.maxHintsPerWord = Math.max(0, Math.min(5, Math.floor(merged.maxHintsPerWord ?? 2)));
  merged.hintIntervalSec = Math.max(8, Math.min(60, Math.floor(merged.hintIntervalSec || 20)));
  merged.baseGuessPoints = Math.max(20, Math.min(500, Math.floor(merged.baseGuessPoints || 100)));
  merged.speedBonusMax = Math.max(0, Math.min(300, Math.floor(merged.speedBonusMax ?? 60)));
  merged.drawerPointsPerHit = Math.max(5, Math.min(200, Math.floor(merged.drawerPointsPerHit ?? 35)));
  merged.streakBonusPoints = Math.max(0, Math.min(100, Math.floor(merged.streakBonusPoints ?? 15)));
  merged.wrongGuessPenalty = Math.max(0, Math.min(100, Math.floor(merged.wrongGuessPenalty ?? 0)));
  if (!merged.categories || merged.categories.length === 0) {
    merged.categories = ['Misturado'];
  }
  return merged;
}

function generateRoomCode(existing: Set<string>): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  for (let attempt = 0; attempt < 100; attempt++) {
    let code = '';
    for (let i = 0; i < 6; i++) {
      code += alphabet[Math.floor(Math.random() * alphabet.length)];
    }
    if (!existing.has(code)) return code;
  }
  return crypto.randomBytes(3).toString('hex').toUpperCase();
}

function isDarkBlackish(hex: string): boolean {
  const clean = hex.replace('#', '').trim();
  if (clean.length !== 6) return false;
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  return r < 48 && g < 48 && b < 48;
}

/** Modos em que cada jogador tem seu próprio quadro, invisível para os outros até o fim. */
function hasPrivateCanvases(mode: GameMode): boolean {
  return mode === 'all_draw' || mode === 'telephone';
}

/** Eliminado só fica de fora das rodadas de Sobrevivência (importa quando há rotação de modos). */
function isOutOfRound(room: InternalRoom, p: RoomParticipant): boolean {
  return room.round?.mode === 'survival' && Boolean(p.eliminatedInSurvival);
}

/** Sobreviventes primeiro; depois, quem caiu mais tarde. */
function survivalRank(p: RoomParticipant): number {
  return p.eliminatedInSurvival ? p.eliminatedAtRound ?? 0 : Number.MAX_SAFE_INTEGER;
}

export class RoomManager {
  private io: Server | null = null;
  private rooms = new Map<string, InternalRoom>();
  private socketToPlayer = new Map<string, { handle: string; roomCode: string | null }>();
  private playerSockets = new Map<string, Set<string>>();
  private chatRateWindow = new Map<string, { timestamps: number[]; lastText: string; streakSame: number }>();

  attachServer(io: Server): void {
    this.io = io;
    io.on('connection', (socket) => this.handleConnection(socket));
  }

  getOnlineStatus(handle: string): { isOnline: boolean; currentRoomCode: string | null } {
    const sockets = this.playerSockets.get(handle);
    if (!sockets || sockets.size === 0) return { isOnline: false, currentRoomCode: null };
    for (const sid of sockets) {
      const info = this.socketToPlayer.get(sid);
      if (info?.roomCode) return { isOnline: true, currentRoomCode: info.roomCode };
    }
    return { isOnline: true, currentRoomCode: null };
  }

  listPublicRooms(): PublicRoomSummary[] {
    const summaries: PublicRoomSummary[] = [];
    for (const room of this.rooms.values()) {
      if (!room.config.isPublic) continue;
      const all = [...room.participants.values()].filter((p) => p.isConnected);
      const players = all.filter((p) => p.role !== 'spectator');
      const spectators = all.filter((p) => p.role === 'spectator');
      summaries.push({
        code: room.code,
        name: room.config.roomName,
        hostHandle: room.hostHandle,
        mode: room.round?.mode ?? room.config.mode,
        status: room.status,
        playerCount: players.length,
        spectatorCount: spectators.length,
        maxPlayers: room.config.maxPlayers,
        currentRound: room.currentRoundNumber,
        totalRounds: room.config.totalRounds,
        categories: room.config.categories,
        difficulty: room.config.difficulty,
        isPublic: room.config.isPublic,
        allowJoinInProgress: room.config.allowJoinInProgress,
        allowSpectators: room.config.allowSpectators,
        isEventRoom: room.isSpecialEvent,
        eventTitle: room.eventTitle,
      });
    }
    return summaries;
  }

  findQuickPublicRoomCode(): string | null {
    for (const room of this.rooms.values()) {
      if (!room.config.isPublic) continue;
      const activePlayers = [...room.participants.values()].filter(
        (p) => p.role !== 'spectator' && p.isConnected
      );
      const hasSpace = activePlayers.length < room.config.maxPlayers;
      const joinableStatus =
        room.status === 'lobby' ||
        room.status === 'match_end' ||
        room.config.allowJoinInProgress;
      if (hasSpace && joinableStatus) {
        return room.code;
      }
    }
    return null;
  }

  private handleConnection(socket: Socket): void {
    socket.on('auth:identify', async (payload: { token?: string }, ack?: (res: unknown) => void) => {
      const profile = await repository.authenticateToken(payload?.token);
      if (!profile) {
        ack?.({ ok: false, error: 'Sessão inválida ou expirada.' });
        return;
      }
      this.bindSocketToHandle(socket, profile.fullHandle);

      // Check if player was already inside a room (seamless reconnect!)
      let resumedRoom: RoomStateDTO | null = null;
      for (const room of this.rooms.values()) {
        const part = room.participants.get(profile.fullHandle);
        if (part) {
          part.isConnected = true;
          const pendingTimer = room.disconnectTimers.get(profile.fullHandle);
          if (pendingTimer) {
            clearTimeout(pendingTimer);
            room.disconnectTimers.delete(profile.fullHandle);
          }
          this.setSocketRoom(socket, profile.fullHandle, room.code);
          room.lastActivityByHandle.set(profile.fullHandle, Date.now());
          resumedRoom = this.toPublicRoomState(room, profile.fullHandle);
          this.broadcastRoomState(room);
          this.resendPrivateRoundSecretsIfNeeded(socket, room, profile.fullHandle);
          break;
        }
      }

      ack?.({ ok: true, profile, resumedRoom });
    });

    socket.on(
      'room:create',
      async (
        payload: { token: string; config?: Partial<RoomConfig>; isEventRoom?: boolean; eventTitle?: string },
        ack?: (res: unknown) => void
      ) => {
        const profile = await repository.authenticateToken(payload?.token);
        if (!profile) {
          ack?.({ ok: false, error: 'Identifique-se antes de criar uma sala.' });
          return;
        }
        this.leaveCurrentRoomIfAny(socket, profile.fullHandle);

        const config = sanitizeRoomConfig(payload.config);
        const code = generateRoomCode(new Set(this.rooms.keys()));
        const packs = await repository.getWordPacksByCodes(config.customPackCodes);
        const extraPackWords = [
          ...config.inlineCustomWords,
          ...packs.flatMap((pk) => pk.words),
        ];

        const hostParticipant = this.createParticipantFromProfile(profile, 'admin', 'coral');
        const room: InternalRoom = {
          code,
          config,
          status: 'lobby',
          hostHandle: profile.fullHandle,
          participants: new Map([[profile.fullHandle, hostParticipant]]),
          bannedHandles: new Set(),
          teamScores: { coral: 0, turquesa: 0 },
          messages: [],
          strokes: [],
          round: null,
          usedTerms: new Set(),
          extraPackWords,
          drawerQueueIndex: 0,
          currentRoundNumber: 0,
          survivalDuelRounds: 0,
          voteKick: null,
          adminLogs: [`Sala ${code} criada por ${profile.fullHandle}.`],
          lastActivityByHandle: new Map([[profile.fullHandle, Date.now()]]),
          guessTimeSumByHandle: new Map(),
          perfectDrawingHandles: new Set(),
          phaseTimer: null,
          tickTimer: null,
          disconnectTimers: new Map(),
          isSpecialEvent: Boolean(payload.isEventRoom || config.lab.enabled),
          eventTitle: payload.eventTitle,
        };

        this.rooms.set(code, room);
        this.bindSocketToHandle(socket, profile.fullHandle);
        this.setSocketRoom(socket, profile.fullHandle, code);
        this.pushSystemMessage(room, `${profile.fullHandle} abriu a sala "${config.roomName}".`);
        metric('rooms.created', 1, {
          visibility: config.isPublic ? 'public' : 'private',
          mode: config.mode,
        });

        this.emitLobbyDirectoryUpdate();
        ack?.({ ok: true, room: this.toPublicRoomState(room, profile.fullHandle) });
      }
    );

    socket.on(
      'room:join',
      async (
        payload: { token: string; code?: string; quick?: boolean; asSpectator?: boolean },
        ack?: (res: unknown) => void
      ) => {
        const profile = await repository.authenticateToken(payload?.token);
        if (!profile) {
          ack?.({ ok: false, error: 'Identifique-se antes de entrar em uma sala.' });
          return;
        }

        let targetCode = payload.code?.trim().toUpperCase() || null;
        if (payload.quick) {
          targetCode = this.findQuickPublicRoomCode();
          if (!targetCode) {
            // Auto-create a public room so Quick Play always succeeds immediately
            const config = sanitizeRoomConfig({
              roomName: `Mesa Aberta de ${profile.displayName}`,
              isPublic: true,
            });
            const newCode = generateRoomCode(new Set(this.rooms.keys()));
            const hostPart = this.createParticipantFromProfile(profile, 'admin', 'coral');
            const newRoom: InternalRoom = {
              code: newCode,
              config,
              status: 'lobby',
              hostHandle: profile.fullHandle,
              participants: new Map([[profile.fullHandle, hostPart]]),
              bannedHandles: new Set(),
              teamScores: { coral: 0, turquesa: 0 },
              messages: [],
              strokes: [],
              round: null,
              usedTerms: new Set(),
              extraPackWords: [],
              drawerQueueIndex: 0,
              currentRoundNumber: 0,
              survivalDuelRounds: 0,
              voteKick: null,
              adminLogs: [`Sala rápida ${newCode} aberta por ${profile.fullHandle}.`],
              lastActivityByHandle: new Map([[profile.fullHandle, Date.now()]]),
              guessTimeSumByHandle: new Map(),
              perfectDrawingHandles: new Set(),
              phaseTimer: null,
              tickTimer: null,
              disconnectTimers: new Map(),
            };
            this.leaveCurrentRoomIfAny(socket, profile.fullHandle);
            this.rooms.set(newCode, newRoom);
            this.bindSocketToHandle(socket, profile.fullHandle);
            this.setSocketRoom(socket, profile.fullHandle, newCode);
            this.pushSystemMessage(newRoom, `${profile.fullHandle} iniciou uma mesa pública.`);
            this.emitLobbyDirectoryUpdate();
            ack?.({ ok: true, room: this.toPublicRoomState(newRoom, profile.fullHandle) });
            return;
          }
        }

        if (!targetCode) {
          ack?.({ ok: false, error: 'Informe o código da sala.' });
          return;
        }

        const room = this.rooms.get(targetCode);
        if (!room) {
          ack?.({ ok: false, error: 'Sala não encontrada ou já encerrada.' });
          return;
        }

        if (room.bannedHandles.has(profile.fullHandle)) {
          ack?.({ ok: false, error: 'Você foi banido desta sala pelo administrador.' });
          return;
        }

        const existingPart = room.participants.get(profile.fullHandle);
        if (existingPart) {
          existingPart.isConnected = true;
          const dt = room.disconnectTimers.get(profile.fullHandle);
          if (dt) {
            clearTimeout(dt);
            room.disconnectTimers.delete(profile.fullHandle);
          }
          this.bindSocketToHandle(socket, profile.fullHandle);
          this.setSocketRoom(socket, profile.fullHandle, room.code);
          this.broadcastRoomState(room);
          this.resendPrivateRoundSecretsIfNeeded(socket, room, profile.fullHandle);
          ack?.({ ok: true, room: this.toPublicRoomState(room, profile.fullHandle) });
          return;
        }

        const activePlayers = [...room.participants.values()].filter((p) => p.role !== 'spectator');
        let joinRole: RoomRole = payload.asSpectator ? 'spectator' : 'player';

        if (joinRole === 'spectator' && !room.config.allowSpectators) {
          ack?.({ ok: false, error: 'Esta sala não permite espectadores.' });
          return;
        }

        if (joinRole === 'player') {
          const inMatch = room.status !== 'lobby' && room.status !== 'match_end';
          if (inMatch && !room.config.allowJoinInProgress) {
            if (room.config.allowSpectators) {
              joinRole = 'spectator';
            } else {
              ack?.({ ok: false, error: 'A partida já começou e não aceita entradas em andamento.' });
              return;
            }
          } else if (activePlayers.length >= room.config.maxPlayers) {
            if (room.config.allowSpectators) {
              joinRole = 'spectator';
            } else {
              ack?.({ ok: false, error: 'A sala atingiu o limite máximo de jogadores.' });
              return;
            }
          }
        }

        this.leaveCurrentRoomIfAny(socket, profile.fullHandle);

        const nextTeam = this.pickBalancedTeam(room);
        const participant = this.createParticipantFromProfile(profile, joinRole, nextTeam);
        // Quem chega (ou sai e volta) com a eliminação valendo só assiste até a próxima partida
        if (
          room.round?.mode === 'survival' &&
          room.currentRoundNumber >= 2 &&
          room.status !== 'match_end'
        ) {
          participant.eliminatedInSurvival = true;
          participant.eliminatedAtRound = 0;
        }
        room.participants.set(profile.fullHandle, participant);
        room.lastActivityByHandle.set(profile.fullHandle, Date.now());

        this.bindSocketToHandle(socket, profile.fullHandle);
        this.setSocketRoom(socket, profile.fullHandle, room.code);

        this.pushSystemMessage(
          room,
          joinRole === 'spectator'
            ? `${profile.fullHandle} entrou como espectador.`
            : `${profile.fullHandle} entrou na sala.`
        );

        this.broadcastRoomState(room);
        this.emitLobbyDirectoryUpdate();
        this.checkAutoStartCondition(room);
        ack?.({ ok: true, room: this.toPublicRoomState(room, profile.fullHandle) });
      }
    );

    socket.on('room:leave', (_payload, ack?: (res: unknown) => void) => {
      const ctx = this.socketToPlayer.get(socket.id);
      if (ctx?.roomCode) {
        this.removePlayerFromRoom(ctx.roomCode, ctx.handle, 'left');
        socket.leave(ctx.roomCode);
        ctx.roomCode = null;
      }
      ack?.({ ok: true });
    });

    socket.on('room:ready', (payload: { ready: boolean }) => {
      const { room, participant } = this.getSocketContext(socket);
      if (!room || !participant) return;
      participant.isReady = Boolean(payload?.ready);
      room.lastActivityByHandle.set(participant.handle, Date.now());
      this.broadcastRoomState(room);
      this.checkAutoStartCondition(room);
    });

    socket.on('room:toggle_spectator', (payload: { spectator: boolean }, ack?: (res: unknown) => void) => {
      const { room, participant } = this.getSocketContext(socket);
      if (!room || !participant) return;
      if (room.status !== 'lobby' && room.status !== 'match_end') {
        ack?.({ ok: false, error: 'Troque entre jogador e espectador no lobby.' });
        return;
      }
      if (payload.spectator) {
        if (!room.config.allowSpectators) {
          ack?.({ ok: false, error: 'Espectadores estão desativados nesta sala.' });
          return;
        }
        participant.role = participant.handle === room.hostHandle ? 'admin' : 'spectator';
      } else {
        participant.role = participant.handle === room.hostHandle ? 'admin' : 'player';
        participant.team = participant.team || this.pickBalancedTeam(room);
      }
      this.broadcastRoomState(room);
      this.emitLobbyDirectoryUpdate();
      ack?.({ ok: true });
    });

    socket.on('room:switch_team', (payload: { team: TeamId; targetHandle?: string }) => {
      const { room, participant } = this.getSocketContext(socket);
      if (!room || !participant) return;
      const targetHandle = payload.targetHandle || participant.handle;
      const canAssignOthers = participant.role === 'admin' || participant.role === 'moderator';
      if (targetHandle !== participant.handle && !canAssignOthers) return;
      const target = room.participants.get(targetHandle);
      if (!target) return;
      if (payload.team === 'coral' || payload.team === 'turquesa') {
        target.team = payload.team;
        this.broadcastRoomState(room);
      }
    });

    socket.on(
      'room:update_config',
      async (payload: { config: Partial<RoomConfig> }, ack?: (res: unknown) => void) => {
        const { room, participant } = this.getSocketContext(socket);
        if (!room || !participant || participant.role !== 'admin') {
          ack?.({ ok: false, error: 'Apenas o administrador pode alterar as configurações.' });
          return;
        }
        room.config = sanitizeRoomConfig({
          ...room.config,
          ...payload.config,
          lab: {
            ...room.config.lab,
            ...(payload.config?.lab ?? {}),
          },
        });
        const packs = await repository.getWordPacksByCodes(room.config.customPackCodes);
        room.extraPackWords = [
          ...room.config.inlineCustomWords,
          ...packs.flatMap((pk) => pk.words),
        ];
        room.adminLogs.unshift(`${participant.handle} atualizou as configurações da sala.`);
        this.broadcastRoomState(room);
        this.emitLobbyDirectoryUpdate();
        ack?.({ ok: true });
      }
    );

    socket.on(
      'room:admin_action',
      (
        payload: {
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
            | 'close_room';
          targetHandle?: string;
        },
        ack?: (res: unknown) => void
      ) => {
        const { room, participant } = this.getSocketContext(socket);
        if (!room || !participant) {
          ack?.({ ok: false, error: 'Sala não encontrada.' });
          return;
        }
        const res = this.executeAdminAction(room, participant, payload.action, payload.targetHandle);
        ack?.(res);
      }
    );

    socket.on('room:vote_kick', (payload: { targetHandle: string }) => {
      const { room, participant } = this.getSocketContext(socket);
      if (!room || !participant || participant.role === 'spectator') return;
      const target = room.participants.get(payload.targetHandle);
      if (!target || target.role === 'admin' || target.handle === participant.handle) return;

      if (!room.voteKick || room.voteKick.targetHandle !== target.handle) {
        room.voteKick = {
          targetHandle: target.handle,
          votesYes: new Set([participant.handle]),
        };
        this.pushSystemMessage(
          room,
          `Votação iniciada para remover ${target.handle} da sala.`
        );
      } else {
        room.voteKick.votesYes.add(participant.handle);
      }

      const eligibleVoters = [...room.participants.values()].filter(
        (p) => p.isConnected && p.role !== 'spectator' && p.handle !== target.handle
      );
      const needed = Math.max(2, Math.ceil(eligibleVoters.length / 2) + (eligibleVoters.length === 2 ? 0 : 0));

      if (room.voteKick.votesYes.size >= needed) {
        const kickedHandle = target.handle;
        room.voteKick = null;
        this.pushSystemMessage(room, `${kickedHandle} foi removido por votação da sala.`);
        this.notifySocketsOfHandle(kickedHandle, 'room:kicked', {
          code: room.code,
          reason: 'Removido por votação dos jogadores.',
        });
        this.removePlayerFromRoom(room.code, kickedHandle, 'kicked');
      } else {
        this.broadcastRoomState(room);
      }
    });

    socket.on('round:choose_word', (payload: { index: number }) => {
      const { room, participant } = this.getSocketContext(socket);
      if (!room || !participant || room.status !== 'choosing_word' || !room.round) return;
      if (room.round.drawerHandle !== participant.handle) return;
      const choice = room.round.wordChoices[payload?.index ?? 0] ?? room.round.wordChoices[0];
      if (!choice) return;
      this.beginDrawingPhaseWithWord(room, choice);
    });

    // A tela da partida pede de novo o que é só dela (palavra, opções, tarefa) ao ser aberta
    socket.on('round:request_private', () => {
      const { room, participant } = this.getSocketContext(socket);
      if (!room || !participant) return;
      this.resendPrivateRoundSecretsIfNeeded(socket, room, participant.handle);
    });

    socket.on('round:request_drawer_hint', () => {
      const { room, participant } = this.getSocketContext(socket);
      if (!room || !participant || room.status !== 'drawing' || !room.round) return;
      if (room.round.drawerHandle !== participant.handle) return;
      if (!room.config.allowDrawerHints || !room.config.allowHints) return;
      this.revealNextHintOrLetter(room, true);
    });

    // Real-time optimized drawing events
    socket.on('canvas:stroke_chunk', (payload: { strokeId: string; point: { x: number; y: number }; tool: string; color: string; size: number; opacity: number }) => {
      const { room, participant } = this.getSocketContext(socket);
      if (!room || !participant || room.status !== 'drawing' || !room.round) return;
      if (hasPrivateCanvases(room.round.mode)) return; // Private until the reveal
      if (room.round.drawerHandle !== participant.handle) return;

      if (!this.isStrokeAllowedByRules(room, payload.tool, payload.color)) return;
      let pt = this.clampPoint(payload.point);
      if (room.config.lab.enabled && room.config.lab.mirrorHorizontal) {
        pt = { x: 1000 - pt.x, y: pt.y };
      }

      socket.to(room.code).emit('canvas:stroke_chunk', {
        strokeId: payload.strokeId,
        authorHandle: participant.handle,
        point: pt,
        tool: payload.tool,
        color: payload.color,
        size: payload.size,
        opacity: payload.opacity,
      });
    });

    socket.on('canvas:stroke_commit', (payload: { stroke: StrokeEvent }) => {
      const { room, participant } = this.getSocketContext(socket);
      if (!room || !participant || room.status !== 'drawing' || !room.round) return;
      const privateCanvas = hasPrivateCanvases(room.round.mode);
      if (!privateCanvas && room.round.drawerHandle !== participant.handle) return;
      if (participant.role === 'spectator') return;
      if (privateCanvas && !this.canEditPrivateCanvas(room, participant.handle)) return;

      const raw = payload?.stroke;
      if (!raw || !Array.isArray(raw.points) || raw.points.length === 0) return;
      if (!this.isStrokeAllowedByRules(room, raw.tool, raw.color)) return;

      const mirror = room.config.lab.enabled && room.config.lab.mirrorHorizontal;
      const effectiveSize =
        room.config.lab.enabled && room.config.lab.randomBrushSize
          ? Math.max(3, Math.min(36, Math.round(4 + Math.random() * 28)))
          : Math.max(1, Math.min(60, raw.size || 6));

      const cleanStroke: StrokeEvent = {
        id: raw.id || crypto.randomUUID(),
        authorHandle: participant.handle,
        tool: raw.tool,
        color: raw.color,
        size: effectiveSize,
        opacity: Math.max(0.1, Math.min(1, raw.opacity ?? 1)),
        points: raw.points.slice(0, 1200).map((p) => {
          const c = this.clampPoint(p);
          return mirror ? { x: 1000 - c.x, y: c.y } : c;
        }),
        endPoint: raw.endPoint
          ? (() => {
              const c = this.clampPoint(raw.endPoint!);
              return mirror ? { x: 1000 - c.x, y: c.y } : c;
            })()
          : undefined,
        timestampOffsetMs: Math.max(0, Date.now() - room.round.startedAt),
      };

      room.lastActivityByHandle.set(participant.handle, Date.now());

      if (privateCanvas) {
        const list = room.round.perPlayerStrokes.get(participant.handle) ?? [];
        list.push(cleanStroke);
        room.round.perPlayerStrokes.set(participant.handle, list);
        room.round.perPlayerRedo.delete(participant.handle);
        // Echo to the author only, so earlier strokes stay on their canvas
        this.notifySocketsOfHandle(participant.handle, 'canvas:stroke_committed', {
          stroke: cleanStroke,
        });
        return;
      }

      room.strokes.push(cleanStroke);
      room.round.redoStack = [];
      this.io?.to(room.code).emit('canvas:stroke_committed', { stroke: cleanStroke });
    });

    socket.on('canvas:undo', () => {
      const { room, participant } = this.getSocketContext(socket);
      if (!room || !participant || room.status !== 'drawing' || !room.round) return;
      if (!room.config.allowUndoRedo) return;

      if (hasPrivateCanvases(room.round.mode)) {
        if (!this.canEditPrivateCanvas(room, participant.handle)) return;
        const list = room.round.perPlayerStrokes.get(participant.handle) ?? [];
        const undone = list.pop();
        if (undone) {
          const redo = room.round.perPlayerRedo.get(participant.handle) ?? [];
          redo.push(undone);
          room.round.perPlayerRedo.set(participant.handle, redo);
        }
        this.notifySocketsOfHandle(participant.handle, 'canvas:sync_all', { strokes: list });
        return;
      }

      if (room.round.drawerHandle !== participant.handle) return;
      const popped = room.strokes.pop();
      if (popped) {
        room.round.redoStack.push(popped);
        this.io?.to(room.code).emit('canvas:sync_all', { strokes: room.strokes });
      }
    });

    socket.on('canvas:redo', () => {
      const { room, participant } = this.getSocketContext(socket);
      if (!room || !participant || room.status !== 'drawing' || !room.round) return;
      if (!room.config.allowUndoRedo) return;
      if (hasPrivateCanvases(room.round.mode)) {
        if (!this.canEditPrivateCanvas(room, participant.handle)) return;
        const back = room.round.perPlayerRedo.get(participant.handle)?.pop();
        if (!back) return;
        const list = room.round.perPlayerStrokes.get(participant.handle) ?? [];
        list.push(back);
        room.round.perPlayerStrokes.set(participant.handle, list);
        this.notifySocketsOfHandle(participant.handle, 'canvas:sync_all', { strokes: list });
        return;
      }
      if (room.round.drawerHandle !== participant.handle) return;
      const restored = room.round.redoStack.pop();
      if (restored) {
        room.strokes.push(restored);
        this.io?.to(room.code).emit('canvas:sync_all', { strokes: room.strokes });
      }
    });

    socket.on('canvas:clear', () => {
      const { room, participant } = this.getSocketContext(socket);
      if (!room || !participant || room.status !== 'drawing' || !room.round) return;
      if (!room.config.allowClearCanvas) return;
      if (room.round.activeRestrictions.includes('no_eraser') || (room.config.lab.enabled && room.config.lab.noEraser)) {
        return;
      }

      if (hasPrivateCanvases(room.round.mode)) {
        if (!this.canEditPrivateCanvas(room, participant.handle)) return;
        room.round.perPlayerStrokes.set(participant.handle, []);
        room.round.perPlayerRedo.delete(participant.handle);
        this.notifySocketsOfHandle(participant.handle, 'canvas:sync_all', { strokes: [] });
        return;
      }

      if (room.round.drawerHandle !== participant.handle) return;
      room.strokes = [];
      room.round.redoStack = [];
      this.io?.to(room.code).emit('canvas:sync_all', { strokes: [] });
    });

    socket.on('canvas:cursor', (payload: { x: number; y: number; color: string; size: number }) => {
      const { room, participant } = this.getSocketContext(socket);
      if (!room || !participant || room.status !== 'drawing' || !room.round) return;
      if (room.round.drawerHandle !== participant.handle) return;
      const pt = this.clampPoint(payload);
      socket.to(room.code).emit('canvas:cursor', {
        handle: participant.handle,
        x: pt.x,
        y: pt.y,
        color: payload.color,
        size: payload.size,
      });
    });

    // Telefone sem Fio: entrega da etapa (desenho pronto ou descrição escrita)
    socket.on('telephone:submit', (payload: { text?: string }, ack?: (res: unknown) => void) => {
      const { room, participant } = this.getSocketContext(socket);
      const game = room?.round?.telephone;
      if (!room || !participant || !room.round || !game || room.status !== 'drawing') {
        ack?.({ ok: false, error: 'Esta etapa já terminou.' });
        return;
      }
      if (!game.order.includes(participant.handle) || game.submitted.has(participant.handle)) {
        ack?.({ ok: false, error: 'Você não tem tarefa pendente nesta etapa.' });
        return;
      }

      if (telephoneStepKind(game) === 'guess') {
        const text = String(payload?.text ?? '').replace(/\s+/g, ' ').trim().slice(0, 80);
        if (!text) {
          ack?.({ ok: false, error: 'Escreva o que você acha que o desenho mostra.' });
          return;
        }
        if (containsInappropriateContent(text)) {
          ack?.({ ok: false, error: 'Texto bloqueado pelo filtro de conduta da comunidade.' });
          return;
        }
        game.texts.set(participant.handle, text);
        game.textElapsedMs.set(participant.handle, Date.now() - room.round.startedAt);
      } else if ((room.round.perPlayerStrokes.get(participant.handle) ?? []).length === 0) {
        ack?.({ ok: false, error: 'Desenhe alguma coisa antes de passar adiante.' });
        return;
      }

      game.submitted.add(participant.handle);
      participant.hasGuessedCurrentRound = true;
      room.lastActivityByHandle.set(participant.handle, Date.now());
      ack?.({ ok: true });
      this.sendTelephoneTask(room, participant.handle);
      if (!this.advanceTelephoneIfReady(room)) this.broadcastRoomState(room);
    });

    // Chat & Guessing & Interpretation
    socket.on('chat:send', (payload: { text: string }, ack?: (res: unknown) => void) => {
      const { room, participant } = this.getSocketContext(socket);
      if (!room || !participant) return;

      if (participant.isMutedInRoom) {
        ack?.({ ok: false, error: 'Você está silenciado nesta sala.' });
        return;
      }

      const text = (payload?.text || '').replace(/\s+/g, ' ').trim().slice(0, 140);
      if (!text) return;

      // Anti-spam check
      const spamErr = this.checkChatRateLimit(participant.handle, text);
      if (spamErr) {
        socket.emit('room:toast', { kind: 'warning', text: spamErr });
        ack?.({ ok: false, error: spamErr });
        return;
      }

      room.lastActivityByHandle.set(participant.handle, Date.now());

      if (containsInappropriateContent(text)) {
        if (room.config.inappropriatePenalty > 0 && participant.role !== 'spectator') {
          participant.score = Math.max(0, participant.score - room.config.inappropriatePenalty);
        }
        socket.emit('room:toast', {
          kind: 'error',
          text: 'Mensagem bloqueada pelo filtro de conduta da comunidade.',
        });
        this.broadcastRoomState(room);
        ack?.({ ok: false, error: 'Mensagem inadequada bloqueada.' });
        return;
      }

      // Check active round guessing rules
      if (room.status === 'drawing' && room.round) {
        const round = room.round;

        // Telefone sem Fio: o chat é só conversa; as respostas vão por telephone:submit
        if (round.telephone) {
          const spoken = normalizeAnswer(text);
          const leaks = textsKnownByPlayer(round.telephone, participant.handle).some((known) => {
            const k = normalizeAnswer(known);
            return k.length > 0 && ` ${spoken} `.includes(` ${k} `);
          });
          if (leaks) {
            const error = 'Não entregue o que está na sua corrente antes da revelação!';
            socket.emit('room:toast', { kind: 'warning', text: error });
            ack?.({ ok: false, error });
            return;
          }
          this.pushChatMessage(room, {
            id: crypto.randomUUID(),
            type: 'chat',
            senderHandle:
              participant.role === 'spectator'
                ? `${participant.handle} (Espectador)`
                : participant.handle,
            senderAvatar: participant.avatarId,
            text,
            timestamp: Date.now(),
          });
          ack?.({ ok: true });
          return;
        }

        const secretWord = round.secretWord;
        if (!secretWord) return;

        // Eliminados na Sobrevivência conversam, mas não palpitam nem entregam a palavra
        if (isOutOfRound(room, participant)) {
          if (
            validateGuess(text, secretWord) !== 'wrong' ||
            normalizeAnswer(text).includes(normalizeAnswer(secretWord.term))
          ) {
            const error = 'Você foi eliminado e não pode mais enviar palpites.';
            socket.emit('room:toast', { kind: 'warning', text: error });
            ack?.({ ok: false, error });
            return;
          }
          this.pushChatMessage(room, {
            id: crypto.randomUUID(),
            type: 'chat',
            senderHandle: participant.handle,
            senderAvatar: participant.avatarId,
            text,
            timestamp: Date.now(),
          });
          ack?.({ ok: true });
          return;
        }

        const isDrawer =
          round.drawerHandle === participant.handle || round.mode === 'all_draw';

        // Spectators cannot guess or leak the answer
        if (participant.role === 'spectator') {
          if (validateGuess(text, secretWord) !== 'wrong') {
            socket.emit('room:toast', {
              kind: 'warning',
              text: 'Espectadores não podem enviar palpites no chat.',
            });
            ack?.({ ok: false, error: 'Espectadores não podem enviar palpites.' });
            return;
          }
          this.pushChatMessage(room, {
            id: crypto.randomUUID(),
            type: 'chat',
            senderHandle: `${participant.handle} (Espectador)`,
            senderAvatar: participant.avatarId,
            text,
            timestamp: Date.now(),
          });
          ack?.({ ok: true });
          return;
        }

        // Drawer cannot send guesses or leak secret word
        if (isDrawer) {
          if (
            validateGuess(text, secretWord) !== 'wrong' ||
            normalizeAnswer(text).includes(normalizeAnswer(secretWord.term))
          ) {
            socket.emit('room:toast', {
              kind: 'warning',
              text: 'O desenhista não pode enviar respostas ou pistas diretas no chat!',
            });
            ack?.({ ok: false, error: 'Desenhista não pode enviar palpites.' });
            return;
          }
          this.pushChatMessage(room, {
            id: crypto.randomUUID(),
            type: 'chat',
            senderHandle: participant.handle,
            senderAvatar: participant.avatarId,
            text,
            timestamp: Date.now(),
          });
          ack?.({ ok: true });
          return;
        }

        // Interpretation mode: capture written interpretation instead of standard race
        if (round.mode === 'interpretation') {
          round.interpretations.set(participant.handle, text);
          participant.hasGuessedCurrentRound = true;
          socket.emit('room:toast', {
            kind: 'success',
            text: 'Sua interpretação foi registrada para a votação!',
          });
          this.pushSystemMessage(room, `${participant.handle} enviou uma interpretação.`);
          this.broadcastRoomState(room);
          this.checkIfAllGuessersFinished(room);
          ack?.({ ok: true, interpretationSaved: true });
          return;
        }

        // Already guessed player cannot spoil the secret word
        if (participant.hasGuessedCurrentRound) {
          if (
            validateGuess(text, secretWord) !== 'wrong' ||
            normalizeAnswer(text).includes(normalizeAnswer(secretWord.term))
          ) {
            socket.emit('room:toast', {
              kind: 'info',
              text: 'Você já acertou! Não revele a palavra para quem ainda está tentando.',
            });
            ack?.({ ok: false, error: 'Não revele a palavra secreta no chat.' });
            return;
          }
          this.pushChatMessage(room, {
            id: crypto.randomUUID(),
            type: 'chat',
            senderHandle: participant.handle,
            senderAvatar: participant.avatarId,
            text,
            timestamp: Date.now(),
          });
          ack?.({ ok: true });
          return;
        }

        // Attempt limit enforcement
        if (
          !room.config.unlimitedAttempts &&
          participant.attemptsThisRound >= room.config.maxAttemptsPerRound
        ) {
          socket.emit('room:toast', {
            kind: 'warning',
            text: 'Você atingiu o limite de tentativas desta rodada.',
          });
          ack?.({ ok: false, error: 'Limite de tentativas atingido.' });
          return;
        }

        participant.attemptsThisRound += 1;
        const result = validateGuess(text, secretWord);

        if (result === 'exact') {
          this.handleCorrectGuess(room, participant, socket);
          ack?.({ ok: true, correct: true });
          return;
        }

        if (result === 'close') {
          socket.emit('chat:private_close_guess', {
            id: crypto.randomUUID(),
            guess: text,
            label: 'QUASE',
            senderHandle: participant.handle,
            senderAvatar: participant.avatarId,
            text: `QUASE! "${text}" está muito perto.`,
            timestamp: Date.now(),
          });
          // Do NOT broadcast close guess text publicly so we don't leak the word to other players!
          ack?.({ ok: true, close: true });
          return;
        }

        if (room.config.wrongGuessPenalty > 0) {
          participant.score = Math.max(0, participant.score - room.config.wrongGuessPenalty);
        }
      }

      this.pushChatMessage(room, {
        id: crypto.randomUUID(),
        type: 'chat',
        senderHandle: participant.handle,
        senderAvatar: participant.avatarId,
        text,
        timestamp: Date.now(),
      });
      ack?.({ ok: true });
    });

    // Post-round / Voting phase votes
    socket.on(
      'round:vote_submission',
      (payload: { submissionId: string; category: VoteCategory }) => {
        const { room, participant } = this.getSocketContext(socket);
        if (!room || !participant || !room.round) return;
        const sub = room.round.submissions.find((s) => s.id === payload.submissionId);
        if (!sub || sub.authorHandle === participant.handle) return;

        const key = `${sub.id}:${payload.category}`;
        const voters = room.round.submissionVoters.get(key) ?? new Set<string>();
        if (voters.has(participant.handle)) return;
        voters.add(participant.handle);
        room.round.submissionVoters.set(key, voters);

        sub.votes[payload.category] = (sub.votes[payload.category] ?? 0) + 1;

        // Award small bonus points in all_draw / interpretation voting
        if (
          room.status === 'voting' &&
          (room.round.mode === 'all_draw' ||
            room.round.mode === 'interpretation' ||
            room.round.mode === 'telephone')
        ) {
          const authorPart = room.participants.get(sub.authorHandle);
          if (authorPart) {
            authorPart.score += 35;
            authorPart.roundScore += 35;
            if (room.config.mode === 'teams' && authorPart.team) {
              room.teamScores[authorPart.team] += 35;
            }
          }
        }
        // Só os números mudaram: não retransmite todos os desenhos a cada voto
        const author = room.participants.get(sub.authorHandle);
        this.io?.to(room.code).emit('round:vote_update', {
          submissionId: sub.id,
          votes: sub.votes,
          authorHandle: sub.authorHandle,
          score: author?.score,
          roundScore: author?.roundScore,
          teamScores: room.teamScores,
        });
      }
    );

    socket.on('round:vote_next', (payload: { theme?: string; mode?: GameMode }) => {
      const { room, participant } = this.getSocketContext(socket);
      if (!room || !participant || !room.round || participant.role === 'spectator') return;
      if (payload.theme && room.config.allowThemeVoting) {
        room.round.themeVotes.set(participant.handle, payload.theme);
      }
      if (payload.mode && room.config.allowModeVoting) {
        room.round.modeVotes.set(participant.handle, payload.mode);
      }
      this.broadcastRoomState(room);
    });

    socket.on(
      'social:invite_to_room',
      (payload: { targetHandle: string }, ack?: (res: unknown) => void) => {
        const { room, participant } = this.getSocketContext(socket);
        if (!room || !participant) {
          ack?.({ ok: false, error: 'Entre em uma sala para enviar convites.' });
          return;
        }
        this.notifySocketsOfHandle(payload.targetHandle, 'social:room_invite', {
          fromHandle: participant.handle,
          roomCode: room.code,
          roomName: room.config.roomName,
          mode: room.config.mode,
        });
        ack?.({ ok: true });
      }
    );

    socket.on('disconnect', () => {
      const info = this.socketToPlayer.get(socket.id);
      this.socketToPlayer.delete(socket.id);
      if (!info) return;

      const set = this.playerSockets.get(info.handle);
      if (set) {
        set.delete(socket.id);
        if (set.size === 0) this.playerSockets.delete(info.handle);
      }

      if (info.roomCode && (!set || set.size === 0)) {
        const room = this.rooms.get(info.roomCode);
        if (!room) return;
        const part = room.participants.get(info.handle);
        if (!part) return;
        part.isConnected = false;
        this.broadcastRoomState(room);

        // 25s grace period for temporary disconnects / mobile refresh
        const graceMs = 25000;
        const timer = setTimeout(() => {
          room.disconnectTimers.delete(info.handle);
          const stillThere = room.participants.get(info.handle);
          if (stillThere && !stillThere.isConnected) {
            this.removePlayerFromRoom(room.code, info.handle, 'disconnected');
          }
        }, graceMs);
        room.disconnectTimers.set(info.handle, timer);

        // If active drawer disconnected, allow 12s to reconnect before advancing turn cleanly
        if (
          room.status === 'drawing' &&
          room.round &&
          room.round.drawerHandle === info.handle
        ) {
          setTimeout(() => {
            const currentRoom = this.rooms.get(info.roomCode!);
            const p = currentRoom?.participants.get(info.handle);
            if (
              currentRoom &&
              currentRoom.status === 'drawing' &&
              currentRoom.round?.drawerHandle === info.handle &&
              p &&
              !p.isConnected
            ) {
              this.pushSystemMessage(
                currentRoom,
                `O desenhista ${info.handle} perdeu a conexão. Encerrando turno de forma controlada.`
              );
              this.finishDrawingRound(currentRoom, 'drawer_disconnected');
            }
          }, 12000);
        }
      }
    });
  }

  private createParticipantFromProfile(
    profile: PlayerProfileDTO,
    role: RoomRole,
    team: TeamId
  ): RoomParticipant {
    return {
      handle: profile.fullHandle,
      displayName: profile.displayName,
      tag: profile.tag,
      avatarId: profile.avatarId,
      frameId: profile.frameId,
      titleId: profile.titleId,
      level: profile.level,
      role,
      team,
      isReady: role === 'admin',
      isConnected: true,
      score: 0,
      roundScore: 0,
      wordsGuessedInMatch: 0,
      drawingsMadeInMatch: 0,
      currentStreak: 0,
      bestMatchStreak: 0,
      hasGuessedCurrentRound: false,
      attemptsThisRound: 0,
      isMutedInRoom: false,
    };
  }

  private pickBalancedTeam(room: InternalRoom): TeamId {
    let coral = 0;
    let turquesa = 0;
    for (const p of room.participants.values()) {
      if (p.role === 'spectator') continue;
      if (p.team === 'turquesa') turquesa++;
      else coral++;
    }
    return coral <= turquesa ? 'coral' : 'turquesa';
  }

  private bindSocketToHandle(socket: Socket, handle: string): void {
    const existing = this.socketToPlayer.get(socket.id);
    this.socketToPlayer.set(socket.id, { handle, roomCode: existing?.roomCode ?? null });
    const set = this.playerSockets.get(handle) ?? new Set<string>();
    set.add(socket.id);
    this.playerSockets.set(handle, set);
  }

  private setSocketRoom(socket: Socket, handle: string, roomCode: string): void {
    this.socketToPlayer.set(socket.id, { handle, roomCode });
    socket.join(roomCode);
  }

  private leaveCurrentRoomIfAny(socket: Socket, handle: string): void {
    const existing = this.socketToPlayer.get(socket.id);
    if (existing?.roomCode) {
      this.removePlayerFromRoom(existing.roomCode, handle, 'left');
      socket.leave(existing.roomCode);
      existing.roomCode = null;
    }
  }

  private getSocketContext(socket: Socket): {
    room: InternalRoom | null;
    participant: RoomParticipant | null;
  } {
    const info = this.socketToPlayer.get(socket.id);
    if (!info || !info.roomCode) return { room: null, participant: null };
    const room = this.rooms.get(info.roomCode) ?? null;
    const participant = room?.participants.get(info.handle) ?? null;
    return { room, participant };
  }

  private checkAutoStartCondition(room: InternalRoom): void {
    if (room.status !== 'lobby' || !room.config.autoStartWhenReady) return;
    const players = [...room.participants.values()].filter(
      (p) => p.role !== 'spectator' && p.isConnected
    );
    if (players.length >= room.config.minPlayers && players.every((p) => p.isReady)) {
      this.startMatch(room);
    }
  }

  private executeAdminAction(
    room: InternalRoom,
    actor: RoomParticipant,
    action: string,
    targetHandle?: string
  ): { ok: boolean; error?: string } {
    const isAdmin = actor.role === 'admin';
    const isMod = isAdmin || actor.role === 'moderator';

    if (!isMod) {
      return { ok: false, error: 'Permissão insuficiente para executar este comando.' };
    }

    switch (action) {
      case 'start_match': {
        if (!isAdmin) return { ok: false, error: 'Somente o administrador pode iniciar a partida.' };
        const activePlayers = [...room.participants.values()].filter(
          (p) => p.role !== 'spectator' && p.isConnected
        );
        if (activePlayers.length < room.config.minPlayers) {
          return {
            ok: false,
            error: `São necessários pelo menos ${room.config.minPlayers} jogadores ativos para iniciar.`,
          };
        }
        if (
          room.config.requireReadyToStart &&
          activePlayers.some((p) => p.handle !== room.hostHandle && !p.isReady)
        ) {
          return {
            ok: false,
            error: 'Todos os jogadores precisam confirmar que estão prontos.',
          };
        }
        this.startMatch(room);
        return { ok: true };
      }
      case 'rematch': {
        if (!isAdmin) return { ok: false, error: 'Somente o administrador pode reiniciar a partida.' };
        this.startMatch(room);
        return { ok: true };
      }
      case 'end_match': {
        if (!isAdmin) return { ok: false, error: 'Somente o administrador pode encerrar a partida.' };
        room.adminLogs.unshift(`${actor.handle} encerrou a partida manualmente.`);
        this.completeMatch(room);
        return { ok: true };
      }
      case 'restart_round': {
        if (room.status === 'lobby' || room.status === 'match_end') {
          return { ok: false, error: 'Nenhuma rodada ativa para reiniciar.' };
        }
        room.adminLogs.unshift(`${actor.handle} reiniciou a rodada.`);
        this.pushSystemMessage(room, `${actor.handle} reiniciou a rodada atual.`);
        room.currentRoundNumber = Math.max(0, room.currentRoundNumber - 1);
        room.drawerQueueIndex = Math.max(0, room.drawerQueueIndex - 1);
        this.advanceToNextRound(room);
        return { ok: true };
      }
      case 'skip_word': {
        if (!room.round || (room.status !== 'drawing' && room.status !== 'choosing_word')) {
          return { ok: false, error: 'Não há palavra ativa para pular.' };
        }
        if (room.round.telephone) {
          return {
            ok: false,
            error: 'No Telefone sem Fio cada jogador tem sua palavra. Use "Reiniciar Rodada".',
          };
        }
        room.adminLogs.unshift(`${actor.handle} pulou a palavra da rodada.`);
        this.pushSystemMessage(room, `${actor.handle} pulou a palavra e sorteou uma nova.`);
        const nextWord = selectRandomWords({
          categories: room.config.categories,
          difficulty:
            room.config.lab.enabled && room.config.lab.extremeWordsOnly
              ? 'extreme'
              : room.round.mode === 'survival'
              ? room.round.wordChoices[0]?.difficulty ?? room.config.difficulty
              : room.config.difficulty,
          count: 1,
          usedTerms: room.usedTerms,
          extraWords: room.extraPackWords,
        })[0];
        if (nextWord) this.beginDrawingPhaseWithWord(room, nextWord);
        return { ok: true };
      }
      case 'change_drawer': {
        if (room.status === 'lobby' || room.status === 'match_end') {
          return { ok: false, error: 'Inicie a partida antes de trocar o desenhista.' };
        }
        if (room.round && hasPrivateCanvases(room.round.mode)) {
          return { ok: false, error: 'Neste modo todos desenham ao mesmo tempo.' };
        }
        room.adminLogs.unshift(`${actor.handle} avançou para o próximo desenhista.`);
        this.pushSystemMessage(room, `${actor.handle} transferiu o pincel para o próximo desenhista.`);
        room.currentRoundNumber = Math.max(0, room.currentRoundNumber - 1);
        this.advanceToNextRound(room);
        return { ok: true };
      }
      case 'kick_player':
      case 'ban_player': {
        if (!targetHandle || targetHandle === room.hostHandle) {
          return { ok: false, error: 'Não é possível remover o administrador.' };
        }
        if (action === 'ban_player') {
          if (!isAdmin) return { ok: false, error: 'Apenas o administrador pode banir jogadores da sala.' };
          room.bannedHandles.add(targetHandle);
        }
        room.adminLogs.unshift(
          `${actor.handle} ${action === 'ban_player' ? 'baniu' : 'removeu'} ${targetHandle}.`
        );
        this.notifySocketsOfHandle(targetHandle, 'room:kicked', {
          code: room.code,
          reason:
            action === 'ban_player'
              ? 'Você foi banido desta sala pelo administrador.'
              : 'Você foi removido da sala.',
        });
        this.removePlayerFromRoom(room.code, targetHandle, 'kicked');
        return { ok: true };
      }
      case 'mute_player': {
        if (!targetHandle) return { ok: false, error: 'Informe o jogador.' };
        const target = room.participants.get(targetHandle);
        if (!target || target.role === 'admin') return { ok: false, error: 'Ação inválida.' };
        target.isMutedInRoom = !target.isMutedInRoom;
        room.adminLogs.unshift(
          `${actor.handle} ${target.isMutedInRoom ? 'silenciou' : 'reativou o chat de'} ${targetHandle}.`
        );
        this.pushSystemMessage(
          room,
          `${targetHandle} foi ${target.isMutedInRoom ? 'silenciado' : 'liberado no chat'} por ${actor.handle}.`
        );
        this.broadcastRoomState(room);
        return { ok: true };
      }
      case 'warn_player': {
        if (!targetHandle) return { ok: false, error: 'Informe o jogador.' };
        room.adminLogs.unshift(`${actor.handle} enviou advertência para ${targetHandle}.`);
        this.notifySocketsOfHandle(targetHandle, 'room:toast', {
          kind: 'warning',
          text: `Advertência da moderação (${actor.handle}): mantenha o respeito e as regras da sala.`,
        });
        this.broadcastRoomState(room);
        return { ok: true };
      }
      case 'promote_mod': {
        if (!isAdmin || !targetHandle) return { ok: false, error: 'Apenas o administrador promove moderadores.' };
        const target = room.participants.get(targetHandle);
        if (!target || target.role === 'spectator' || target.role === 'admin') {
          return { ok: false, error: 'Selecione um jogador ativo.' };
        }
        target.role = target.role === 'moderator' ? 'player' : 'moderator';
        room.adminLogs.unshift(
          `${actor.handle} definiu ${targetHandle} como ${target.role === 'moderator' ? 'moderador' : 'jogador'}.`
        );
        this.broadcastRoomState(room);
        return { ok: true };
      }
      case 'close_room': {
        if (!isAdmin) return { ok: false, error: 'Apenas o administrador encerra a sala.' };
        this.io?.to(room.code).emit('room:kicked', {
          code: room.code,
          reason: 'A sala foi encerrada pelo administrador.',
        });
        this.clearRoomTimers(room);
        this.rooms.delete(room.code);
        this.emitLobbyDirectoryUpdate();
        return { ok: true };
      }
      default:
        return { ok: false, error: 'Comando desconhecido.' };
    }
  }

  private startMatch(room: InternalRoom): void {
    this.clearRoomTimers(room);
    room.currentRoundNumber = 0;
    room.survivalDuelRounds = 0;
    room.drawerQueueIndex = 0;
    room.strokes = [];
    room.usedTerms.clear();
    room.teamScores = { coral: 0, turquesa: 0 };
    room.guessTimeSumByHandle.clear();
    room.perfectDrawingHandles.clear();

    const activePlayers = [...room.participants.values()].filter((p) => p.role !== 'spectator');
    activePlayers.forEach((p, idx) => {
      p.score = 0;
      p.roundScore = 0;
      p.wordsGuessedInMatch = 0;
      p.drawingsMadeInMatch = 0;
      p.currentStreak = 0;
      p.bestMatchStreak = 0;
      p.hasGuessedCurrentRound = false;
      p.attemptsThisRound = 0;
      p.eliminatedInSurvival = false;
      p.eliminatedAtRound = undefined;
      if (room.config.teamAssignment === 'auto' || !p.team) {
        p.team = idx % 2 === 0 ? 'coral' : 'turquesa';
      }
    });

    const totalRounds =
      room.config.mode === 'teams'
        ? Math.max(room.config.totalRounds, room.config.roundsPerTeam * 2)
        : room.config.totalRounds;
    room.config.totalRounds = totalRounds;

    metric('matches.started', 1, { mode: room.config.mode });
    this.pushSystemMessage(room, `A partida começou! Modo inicial: ${GAME_MODES_INFO[room.config.mode].name}.`);
    this.advanceToNextRound(room);
    this.emitLobbyDirectoryUpdate();
  }

  private advanceToNextRound(room: InternalRoom): void {
    this.clearRoomTimers(room);

    // Apply voted theme or mode from previous round if any
    if (room.round) {
      if (room.config.allowThemeVoting && room.round.themeVotes.size > 0) {
        const tally = new Map<string, number>();
        for (const cat of room.round.themeVotes.values()) {
          tally.set(cat, (tally.get(cat) ?? 0) + 1);
        }
        const winnerCat = [...tally.entries()].sort((a, b) => b[1] - a[1])[0]?.[0];
        if (winnerCat) {
          room.config.categories = [winnerCat];
          this.pushSystemMessage(room, `Tema votado pela sala: ${winnerCat}!`);
        }
      }
      if (room.config.allowModeVoting && room.round.modeVotes.size > 0) {
        const tally = new Map<GameMode, number>();
        for (const m of room.round.modeVotes.values()) {
          tally.set(m, (tally.get(m) ?? 0) + 1);
        }
        const winnerMode = [...tally.entries()].sort((a, b) => b[1] - a[1])[0]?.[0];
        if (winnerMode) {
          room.config.mode = winnerMode;
        }
      }
    }

    const activePlayers = [...room.participants.values()].filter(
      (p) => p.role !== 'spectator' && p.isConnected
    );
    if (activePlayers.length < 2) {
      this.pushSystemMessage(
        room,
        'Jogadores insuficientes conectados para prosseguir. Encerrando a partida.'
      );
      this.completeMatch(room);
      return;
    }

    room.currentRoundNumber += 1;
    if (room.currentRoundNumber > room.config.totalRounds) {
      room.currentRoundNumber = room.config.totalRounds; // o histórico registra rodadas jogadas
      this.completeMatch(room);
      return;
    }

    // Expel inactive players if configured
    const now = Date.now();
    if (room.config.inactivityLimitSec >= 60) {
      for (const p of activePlayers) {
        if (p.handle === room.hostHandle) continue;
        const lastAct = room.lastActivityByHandle.get(p.handle) ?? now;
        if (now - lastAct > room.config.inactivityLimitSec * 1000) {
          this.pushSystemMessage(room, `${p.handle} foi removido por inatividade.`);
          this.removePlayerFromRoom(room.code, p.handle, 'inactive');
        }
      }
    }

    // Determine effective mode for this round
    let roundMode: GameMode = room.config.mode;
    if (room.config.enableModeRotation && room.config.rotationModes.length > 0) {
      roundMode =
        room.config.rotationModes[
          (room.currentRoundNumber - 1) % room.config.rotationModes.length
        ];
    }

    // Sobrevivência: com dois vivos, cada um desenha uma vez no duelo final e os pontos decidem
    if (roundMode === 'survival') {
      const connected = [...room.participants.values()].filter(
        (p) => p.role !== 'spectator' && p.isConnected
      );
      const survivors = connected.filter((p) => !p.eliminatedInSurvival);
      const someoneFell = connected.some((p) => p.eliminatedInSurvival);
      const duelOver = survivors.length === 2 && room.survivalDuelRounds >= 2;
      if (someoneFell && (survivors.length < 2 || duelOver)) {
        if (!room.config.enableModeRotation) {
          room.currentRoundNumber -= 1;
          if (survivors.length === 1) {
            this.pushSystemMessage(room, `${survivors[0].handle} é o último sobrevivente!`);
          }
          this.completeMatch(room);
          return;
        }
        for (const p of room.participants.values()) p.eliminatedInSurvival = false;
        room.survivalDuelRounds = 0;
        this.pushSystemMessage(room, 'Nova chave de Sobrevivência: todos de volta à disputa!');
      } else if (someoneFell && survivors.length === 2) {
        room.survivalDuelRounds += 1;
        if (room.survivalDuelRounds === 1) {
          this.pushSystemMessage(
            room,
            `Duelo final: ${survivors[0].handle} contra ${survivors[1].handle}!`
          );
        }
      }
    }

    // Determine effective difficulty
    let roundDiff: Difficulty = room.config.difficulty;
    if (roundMode === 'survival') {
      const stages: Array<Exclude<Difficulty, 'random'>> = ['easy', 'medium', 'hard', 'extreme'];
      roundDiff = stages[Math.min(stages.length - 1, room.currentRoundNumber - 1)];
    }
    if (room.config.lab.enabled && room.config.lab.extremeWordsOnly) {
      roundDiff = 'extreme';
    }

    // Reset per-round participant flags
    for (const p of room.participants.values()) {
      p.roundScore = 0;
      p.hasGuessedCurrentRound = false;
      p.attemptsThisRound = 0;
    }
    room.strokes = [];

    // Pick drawer (or null in all_draw)
    let drawerHandle: string | null = null;
    let activeTeam: TeamId | undefined;
    const eligibleDrawers = [...room.participants.values()].filter(
      (p) =>
        p.role !== 'spectator' &&
        p.isConnected &&
        !(roundMode === 'survival' && p.eliminatedInSurvival)
    );

    if (!hasPrivateCanvases(roundMode)) {
      if (roundMode === 'teams') {
        activeTeam = room.currentRoundNumber % 2 === 1 ? 'coral' : 'turquesa';
        const teamMembers = eligibleDrawers.filter((p) => p.team === activeTeam);
        const pool = teamMembers.length > 0 ? teamMembers : eligibleDrawers;
        const chosen = pool[room.drawerQueueIndex % pool.length];
        drawerHandle = chosen.handle;
      } else if (roundMode === 'survival') {
        // O grupo encolhe a cada rodada: passa o pincel para quem desenhou menos
        const previous = room.round?.drawerHandle;
        const chosen = [...eligibleDrawers].sort(
          (a, b) =>
            a.drawingsMadeInMatch - b.drawingsMadeInMatch ||
            Number(a.handle === previous) - Number(b.handle === previous)
        )[0];
        drawerHandle = chosen.handle;
      } else {
        const chosen = eligibleDrawers[room.drawerQueueIndex % eligibleDrawers.length];
        drawerHandle = chosen.handle;
      }
      room.drawerQueueIndex += 1;
    }

    // Compute restrictions for forbidden_word or Rules Lab
    const activeRestrictions = this.computeRoundRestrictions(room, roundMode);
    let allowedThreeColors: string[] | undefined;
    if (activeRestrictions.includes('three_colors')) {
      const vibrant = DEFAULT_PALETTE.filter((c) => c !== '#FFFFFF');
      const shuffled = [...vibrant].sort(() => Math.random() - 0.5);
      allowedThreeColors = [shuffled[0], shuffled[1], shuffled[2]];
    }

    const wordChoices = selectRandomWords({
      categories: room.config.categories,
      difficulty: roundDiff,
      count: roundMode === 'telephone' ? eligibleDrawers.length : room.config.wordChoicesCount,
      usedTerms: room.usedTerms,
      extraWords: room.extraPackWords,
      dualCategoryMix: room.config.lab.enabled && room.config.lab.dualCategoryMix,
    });

    const choiceDeadline = Date.now() + 12000;
    room.round = {
      roundNumber: room.currentRoundNumber,
      totalRounds: room.config.totalRounds,
      mode: roundMode,
      drawerHandle,
      activeTeam,
      secretWord: null,
      wordChoices,
      revealedIndices: new Set(),
      hints: [],
      activeRestrictions,
      allowedThreeColors,
      startedAt: Date.now(),
      endsAt: choiceDeadline,
      hadPerfectDrawing: false,
      redoStack: [],
      perPlayerStrokes: new Map(),
      perPlayerRedo: new Map(),
      telephone: null,
      interpretations: new Map(),
      submissions: [],
      submissionVoters: new Map(),
      nextThemeOptions: this.pickRandomCategories(3),
      nextModeOptions: ['classic', 'forbidden_word', 'lightning', 'all_draw'],
      themeVotes: new Map(),
      modeVotes: new Map(),
    };

    this.io?.to(room.code).emit('canvas:sync_all', { strokes: [] });

    // In all_draw, immediately start with choice #0 so everyone draws right away!
    if (roundMode === 'all_draw') {
      this.beginDrawingPhaseWithWord(room, wordChoices[0]);
      return;
    }

    if (roundMode === 'telephone') {
      for (const w of wordChoices) room.usedTerms.add(w.term.toLowerCase());
      room.round.telephone = createTelephoneGame(
        eligibleDrawers.map((p) => p.handle),
        wordChoices
      );
      this.pushSystemMessage(
        room,
        `Rodada ${room.round.roundNumber}/${room.round.totalRounds}: Telefone sem Fio com ${room.round.telephone.totalSteps} etapas!`
      );
      this.beginTelephoneStep(room);
      return;
    }

    room.status = 'choosing_word';
    this.broadcastRoomState(room);

    // Send private word options ONLY to the drawer's socket(s)
    if (drawerHandle) {
      this.notifySocketsOfHandle(drawerHandle, 'round:word_choices', {
        choices: wordChoices.map((w) => ({
          term: w.term,
          category: w.category,
          difficulty: w.difficulty,
        })),
        endsAt: choiceDeadline,
      });
    }

    room.phaseTimer = setTimeout(() => {
      if (room.status === 'choosing_word' && room.round) {
        this.beginDrawingPhaseWithWord(room, room.round.wordChoices[0]);
      }
    }, 12000);
  }

  private computeRoundRestrictions(
    room: InternalRoom,
    mode: GameMode
  ): ForbiddenRestriction[] {
    const set = new Set<ForbiddenRestriction>();
    if (mode === 'forbidden_word') {
      if (room.config.forbiddenMode === 'custom' && room.config.forbiddenRestrictions.length > 0) {
        room.config.forbiddenRestrictions.forEach((r) => set.add(r));
      } else {
        const shuffled = [...ALL_RESTRICTIONS].sort(() => Math.random() - 0.5);
        set.add(shuffled[0]);
        set.add(shuffled[1]);
      }
    }
    if (room.config.lab.enabled) {
      if (room.config.lab.threeColorsOnly) set.add('three_colors');
      if (room.config.lab.noEraser) set.add('no_eraser');
      if (room.config.lab.randomRestrictionsEachRound) {
        const r = ALL_RESTRICTIONS[Math.floor(Math.random() * ALL_RESTRICTIONS.length)];
        set.add(r);
      }
    }
    return [...set];
  }

  private beginDrawingPhaseWithWord(room: InternalRoom, word: WordEntry): void {
    if (!room.round) return;
    this.clearRoomTimers(room);

    room.usedTerms.add(word.term.toLowerCase());
    room.round.secretWord = word;
    room.round.revealedIndices.clear();
    room.round.hints = [];
    room.strokes = [];

    let durationSec = room.config.drawTimeOverrideSec || room.config.roundDurationSec;
    if (room.round.mode === 'lightning') durationSec = Math.min(durationSec, 35);
    if (room.config.lab.enabled && room.config.lab.tinyTimer) durationSec = Math.min(durationSec, 25);

    const now = Date.now();
    room.round.startedAt = now;
    room.round.endsAt = now + durationSec * 1000;
    room.status = 'drawing';

    if (room.round.mode === 'all_draw') {
      for (const p of room.participants.values()) {
        if (p.role !== 'spectator' && p.isConnected) {
          p.drawingsMadeInMatch += 1;
          this.notifySocketsOfHandle(p.handle, 'round:secret_word', {
            word: word.term,
            category: word.category,
            difficulty: word.difficulty,
          });
        }
      }
      this.pushSystemMessage(
        room,
        `Rodada ${room.round.roundNumber}: Todos Desenham ao mesmo tempo! (${durationSec}s)`
      );
    } else if (room.round.drawerHandle) {
      const drawer = room.participants.get(room.round.drawerHandle);
      if (drawer) drawer.drawingsMadeInMatch += 1;
      this.notifySocketsOfHandle(room.round.drawerHandle, 'round:secret_word', {
        word: word.term,
        category: word.category,
        difficulty: word.difficulty,
      });
      this.pushSystemMessage(
        room,
        `Rodada ${room.round.roundNumber}/${room.round.totalRounds}: ${room.round.drawerHandle} está desenhando!`
      );
    }

    this.broadcastRoomState(room);

    // Periodic server tick for gradual hints / letter reveals
    let elapsedSec = 0;
    room.tickTimer = setInterval(() => {
      if (room.status !== 'drawing' || !room.round) return;
      elapsedSec += 1;
      if (
        room.config.allowHints &&
        room.round.mode !== 'interpretation' &&
        room.round.mode !== 'all_draw' &&
        elapsedSec > 0 &&
        elapsedSec % room.config.hintIntervalSec === 0
      ) {
        this.revealNextHintOrLetter(room, false);
      }
    }, 1000);

    room.phaseTimer = setTimeout(() => {
      this.finishDrawingRound(room, 'timeout');
    }, durationSec * 1000);
  }

  private canEditPrivateCanvas(room: InternalRoom, handle: string): boolean {
    const game = room.round?.telephone;
    if (!game) return true;
    return (
      telephoneStepKind(game) === 'drawing' &&
      game.order.includes(handle) &&
      !game.submitted.has(handle)
    );
  }

  private beginTelephoneStep(room: InternalRoom): void {
    const round = room.round;
    const game = round?.telephone;
    if (!round || !game) return;
    this.clearRoomTimers(room);

    const kind = telephoneStepKind(game);
    let durationSec = room.config.drawTimeOverrideSec || room.config.roundDurationSec;
    if (room.config.lab.enabled && room.config.lab.tinyTimer) durationSec = Math.min(durationSec, 25);
    if (kind === 'guess') durationSec = Math.max(15, Math.round(durationSec * 0.5));

    round.perPlayerStrokes.clear();
    round.perPlayerRedo.clear();
    round.startedAt = Date.now();
    round.endsAt = round.startedAt + durationSec * 1000;
    room.status = 'drawing';

    for (const handle of game.order) {
      const p = room.participants.get(handle);
      if (!p) continue;
      p.hasGuessedCurrentRound = false;
      if (kind === 'drawing') p.drawingsMadeInMatch += 1;
    }

    this.broadcastRoomState(room);
    for (const handle of game.order) this.sendTelephoneTask(room, handle);

    room.phaseTimer = setTimeout(() => this.closeTelephoneStep(room), durationSec * 1000);
  }

  private sendTelephoneTask(room: InternalRoom, handle: string): void {
    const task = this.buildTelephoneTask(room, handle);
    if (task) this.notifySocketsOfHandle(handle, 'telephone:task', task);
  }

  private buildTelephoneTask(room: InternalRoom, handle: string): TelephoneTaskDTO | null {
    const game = room.round?.telephone;
    if (!game || room.status !== 'drawing') return null;
    const chain = chainForPlayer(game, handle);
    if (!chain) return null;
    const kind = telephoneStepKind(game);
    return {
      stepIndex: game.stepIndex,
      totalSteps: game.totalSteps,
      kind,
      promptText: kind === 'drawing' ? latestText(chain) : undefined,
      strokes: kind === 'guess' ? latestDrawing(chain)?.strokes ?? [] : undefined,
      submitted: game.submitted.has(handle),
    };
  }

  /** Avança se todos os jogadores conectados da etapa já entregaram. */
  private advanceTelephoneIfReady(room: InternalRoom): boolean {
    const game = room.round?.telephone;
    if (!game || room.status !== 'drawing') return false;
    const waiting = game.order.filter(
      (h) => room.participants.get(h)?.isConnected && !game.submitted.has(h)
    );
    if (waiting.length > 0) return false;
    this.closeTelephoneStep(room);
    return true;
  }

  private closeTelephoneStep(room: InternalRoom): void {
    const round = room.round;
    const game = round?.telephone;
    if (!round || !game || room.status !== 'drawing') return;
    commitTelephoneStep(game, round.perPlayerStrokes);
    const connected = game.order.filter((h) => room.participants.get(h)?.isConnected).length;
    if (game.stepIndex >= game.totalSteps || connected < 2) {
      this.finishTelephoneRound(room);
      return;
    }
    this.beginTelephoneStep(room);
  }

  /**
   * Pontua só na revelação, para o placar não entregar quem acertou no meio da corrente.
   * Quem descreveu o que foi pedido pontua, e o autor do desenho também.
   */
  private scoreTelephoneChains(room: InternalRoom, game: TelephoneGame): void {
    for (const chain of game.chains) {
      let drawing: TelephoneStep | null = null;
      for (const step of chain.steps) {
        if (step.kind === 'drawing') {
          if (!step.skipped) drawing = step;
          continue;
        }
        const guesser = room.participants.get(step.authorHandle);
        if (!drawing || step.skipped || !step.text || !guesser) continue;

        const result = validateGuess(step.text, { ...chain.word, term: drawing.sourceText });
        if (result === 'wrong') {
          guesser.currentStreak = 0;
          continue;
        }
        const points = Math.round(room.config.baseGuessPoints * (result === 'exact' ? 1 : 0.5));
        guesser.score += points;
        guesser.roundScore += points;
        if (result === 'exact') {
          guesser.wordsGuessedInMatch += 1;
          guesser.currentStreak += 1;
          guesser.bestMatchStreak = Math.max(guesser.bestMatchStreak, guesser.currentStreak);
          const spent = room.guessTimeSumByHandle.get(guesser.handle) ?? 0;
          room.guessTimeSumByHandle.set(guesser.handle, spent + (step.elapsedMs ?? 0));
        }
        const artist = room.participants.get(drawing.authorHandle);
        if (artist) {
          artist.score += room.config.drawerPointsPerHit;
          artist.roundScore += room.config.drawerPointsPerHit;
        }
      }
    }
  }

  private finishTelephoneRound(room: InternalRoom): void {
    const round = room.round;
    const game = round?.telephone;
    if (!round || !game) return;
    this.clearRoomTimers(room);
    this.scoreTelephoneChains(room, game);

    round.submissions = game.chains.flatMap((chain) =>
      chain.steps
        .filter((step) => !step.skipped)
        .map((step) => ({
          id: step.id,
          authorHandle: step.authorHandle,
          authorAvatar: room.participants.get(step.authorHandle)?.avatarId ?? 'pen-nib',
          word: step.sourceText,
          category: chain.word.category,
          strokes: step.strokes,
          interpretationText: step.text,
          votes: { funny: 0, pretty: 0, creative: 0, hard: 0, best: 0 },
        }))
    );

    if (round.submissions.length === 0) {
      this.enterRoundEndIntermission(room, '', 'telephone');
      return;
    }

    room.status = 'voting';
    const revealMs = Math.min(75, 12 + game.chains.length * 8) * 1000;
    round.endsAt = Date.now() + revealMs;
    this.pushSystemMessage(room, 'Correntes reveladas! Vejam no que deu e votem nos destaques.');
    this.broadcastRoomState(room);
    room.phaseTimer = setTimeout(
      () => this.enterRoundEndIntermission(room, '', 'telephone'),
      revealMs
    );
  }

  private revealNextHintOrLetter(room: InternalRoom, requestedByDrawer: boolean): void {
    const round = room.round;
    if (!round || !round.secretWord) return;

    // Phrase hints are disabled across the entire game — hints only reveal masked letters!
    if (!room.config.revealLettersGradually && !requestedByDrawer) {
      return;
    }

    const maxHints = room.config.maxHintsPerWord;
    if (!requestedByDrawer && maxHints <= 0) {
      return;
    }

    const chars = [...round.secretWord.term];
    const letterIndices = chars
      .map((c, idx) => (c !== ' ' && c !== '-' ? idx : -1))
      .filter((idx) => idx >= 0);
    const maxByWordLen = Math.max(1, Math.floor(letterIndices.length * 0.45));
    const effectiveCap = requestedByDrawer
      ? maxByWordLen
      : Math.min(maxHints, maxByWordLen);

    if (round.revealedIndices.size < effectiveCap) {
      const unrevealed = letterIndices.filter((idx) => !round.revealedIndices.has(idx));
      if (unrevealed.length > 0) {
        const pick = unrevealed[Math.floor(Math.random() * unrevealed.length)];
        round.revealedIndices.add(pick);
        this.broadcastRoomState(room);
      }
    }
  }

  private handleCorrectGuess(
    room: InternalRoom,
    guesser: RoomParticipant,
    socket: Socket
  ): void {
    const round = room.round;
    if (!round || !round.secretWord) return;

    const alreadySolvedCount = [...room.participants.values()].filter(
      (p) => p.hasGuessedCurrentRound
    ).length;

    guesser.hasGuessedCurrentRound = true;
    guesser.wordsGuessedInMatch += 1;
    guesser.currentStreak += 1;
    guesser.bestMatchStreak = Math.max(guesser.bestMatchStreak, guesser.currentStreak);

    const totalMs = Math.max(1000, round.endsAt - round.startedAt);
    const elapsedMs = Math.max(0, Date.now() - round.startedAt);
    const remainingRatio = Math.max(0, Math.min(1, 1 - elapsedMs / totalMs));

    const prevTimeSum = room.guessTimeSumByHandle.get(guesser.handle) ?? 0;
    room.guessTimeSumByHandle.set(guesser.handle, prevTimeSum + elapsedMs);

    const diffMultiplier =
      round.secretWord.difficulty === 'extreme'
        ? 1.45
        : round.secretWord.difficulty === 'hard'
        ? 1.25
        : round.secretWord.difficulty === 'medium'
        ? 1.1
        : 1.0;

    const modeSpeedMult = round.mode === 'lightning' ? 1.5 : 1.0;
    const survivalMult =
      round.mode === 'survival' ? 1 + (round.roundNumber - 1) * 0.2 : 1.0;

    let awarded = 0;
    if (room.config.scoringRule === 'all_guessers' || alreadySolvedCount === 0) {
      const base = room.config.baseGuessPoints;
      const speedBonus = Math.round(
        room.config.speedBonusMax * remainingRatio * modeSpeedMult
      );
      const streakBonus =
        guesser.currentStreak > 1
          ? Math.min(5, guesser.currentStreak - 1) * room.config.streakBonusPoints
          : 0;
      awarded = Math.round((base + speedBonus + streakBonus) * diffMultiplier * survivalMult);
    }

    guesser.score += awarded;
    guesser.roundScore += awarded;

    if (round.mode === 'teams' && guesser.team) {
      room.teamScores[guesser.team] += awarded;
    }

    // Drawer reward
    if (round.drawerHandle) {
      const drawer = room.participants.get(round.drawerHandle);
      if (drawer) {
        const drawerPts = room.config.drawerPointsPerHit;
        drawer.score += drawerPts;
        drawer.roundScore += drawerPts;
        if (round.mode === 'teams' && drawer.team) {
          room.teamScores[drawer.team] += drawerPts;
        }
      }
    }

    // Private confirmation to the guesser (shows exact word & points)
    socket.emit('round:guessed_confirmation', {
      word: round.secretWord.term,
      points: awarded,
      streak: guesser.currentStreak,
    });

    // Public distinct hit message WITHOUT revealing the secret word!
    this.pushChatMessage(room, {
      id: crypto.randomUUID(),
      type: 'guess_correct',
      senderHandle: guesser.handle,
      senderAvatar: guesser.avatarId,
      text: `${guesser.handle} descobriu a palavra! (+${awarded} pts)`,
      pointsAwarded: awarded,
      timestamp: Date.now(),
    });

    // Na Sobrevivência todos precisam da chance de acertar para continuar vivos
    if (room.config.scoringRule === 'first_only' && round.mode !== 'survival') {
      this.finishDrawingRound(room, 'first_guessed');
      return;
    }

    this.broadcastRoomState(room);
    this.checkIfAllGuessersFinished(room);
  }

  private checkIfAllGuessersFinished(room: InternalRoom): void {
    const round = room.round;
    if (!round || room.status !== 'drawing') return;
    const eligibleGuessers = [...room.participants.values()].filter(
      (p) =>
        p.isConnected &&
        p.role !== 'spectator' &&
        !isOutOfRound(room, p) &&
        p.handle !== round.drawerHandle
    );
    if (eligibleGuessers.length > 0 && eligibleGuessers.every((p) => p.hasGuessedCurrentRound)) {
      round.hadPerfectDrawing = true;
      if (round.drawerHandle) {
        room.perfectDrawingHandles.add(round.drawerHandle);
      }
      this.finishDrawingRound(room, 'all_guessed');
    }
  }

  private finishDrawingRound(
    room: InternalRoom,
    reason: 'timeout' | 'all_guessed' | 'first_guessed' | 'drawer_disconnected'
  ): void {
    const round = room.round;
    if (!round) return;
    this.clearRoomTimers(room);

    if (round.telephone) {
      this.finishTelephoneRound(room);
      return;
    }

    // Reset streak for guessers who failed to guess this round
    if (round.mode !== 'all_draw' && round.mode !== 'interpretation') {
      const guessers = [...room.participants.values()].filter(
        (p) =>
          p.role !== 'spectator' && p.handle !== round.drawerHandle && !isOutOfRound(room, p)
      );
      const eliminates =
        round.mode === 'survival' &&
        round.roundNumber >= 2 &&
        reason !== 'drawer_disconnected' &&
        guessers.some((p) => p.hasGuessedCurrentRound);
      const fallen: string[] = [];
      for (const p of guessers) {
        if (p.hasGuessedCurrentRound) continue;
        p.currentStreak = 0;
        if (eliminates) {
          p.eliminatedInSurvival = true;
          p.eliminatedAtRound = round.roundNumber;
          fallen.push(p.handle);
        }
      }
      if (fallen.length > 0) {
        this.pushSystemMessage(room, `Eliminado(s) nesta rodada: ${fallen.join(', ')}.`);
      } else if (
        round.mode === 'survival' &&
        round.roundNumber >= 2 &&
        !guessers.some((p) => p.hasGuessedCurrentRound)
      ) {
        this.pushSystemMessage(room, 'Ninguém acertou, então ninguém foi eliminado.');
      }
    }

    const wordTerm = round.secretWord?.term ?? 'Palavra';
    const wordCat = round.secretWord?.category ?? 'Geral';

    // Assemble ephemeral submissions for round voting (never persisted)
    const submissions: RoundDrawingSubmission[] = [];
    if (round.mode === 'all_draw') {
      for (const [authorHandle, strokes] of round.perPlayerStrokes.entries()) {
        if (strokes.length === 0) continue;
        const part = room.participants.get(authorHandle);
        submissions.push({
          id: crypto.randomUUID(),
          authorHandle,
          authorAvatar: part?.avatarId ?? 'pen-nib',
          word: wordTerm,
          category: wordCat,
          strokes,
          votes: { funny: 0, pretty: 0, creative: 0, hard: 0, best: 0 },
        });
      }
    } else if (round.mode === 'interpretation') {
      if (round.drawerHandle && room.strokes.length > 0) {
        const drawerPart = room.participants.get(round.drawerHandle);
        submissions.push({
          id: crypto.randomUUID(),
          authorHandle: round.drawerHandle,
          authorAvatar: drawerPart?.avatarId ?? 'pen-nib',
          word: wordTerm,
          category: wordCat,
          strokes: [...room.strokes],
          votes: { funny: 0, pretty: 0, creative: 0, hard: 0, best: 0 },
        });
      }
      for (const [interpAuthor, text] of round.interpretations.entries()) {
        const part = room.participants.get(interpAuthor);
        submissions.push({
          id: crypto.randomUUID(),
          authorHandle: interpAuthor,
          authorAvatar: part?.avatarId ?? 'pen-nib',
          word: wordTerm,
          category: wordCat,
          strokes: [...room.strokes],
          interpretationText: text,
          votes: { funny: 0, pretty: 0, creative: 0, hard: 0, best: 0 },
        });
      }
    } else if (round.drawerHandle && room.strokes.length > 0) {
      const drawerPart = room.participants.get(round.drawerHandle);
      submissions.push({
        id: crypto.randomUUID(),
        authorHandle: round.drawerHandle,
        authorAvatar: drawerPart?.avatarId ?? 'pen-nib',
        word: wordTerm,
        category: wordCat,
        strokes: [...room.strokes],
        votes: { funny: 0, pretty: 0, creative: 0, hard: 0, best: 0 },
      });
    }

    round.submissions = submissions;

    // If all_draw / interpretation and we have submissions, run a 14s voting phase first
    if (
      (round.mode === 'all_draw' || round.mode === 'interpretation') &&
      submissions.length > 0
    ) {
      room.status = 'voting';
      const voteEnd = Date.now() + 14000;
      round.endsAt = voteEnd;
      this.pushSystemMessage(
        room,
        `Hora da votação! Escolha os destaques da rodada (palavra: "${wordTerm}").`
      );
      this.broadcastRoomState(room);
      room.phaseTimer = setTimeout(() => {
        this.enterRoundEndIntermission(room, wordTerm, reason);
      }, 14000);
      return;
    }

    this.enterRoundEndIntermission(room, wordTerm, reason);
  }

  private enterRoundEndIntermission(
    room: InternalRoom,
    wordTerm: string,
    reason: string
  ): void {
    if (!room.round) return;
    this.clearRoomTimers(room);
    room.status = 'round_end';
    const waitSec = Math.max(4, room.config.intermissionSec);
    room.round.endsAt = Date.now() + waitSec * 1000;

    const reasonText =
      reason === 'telephone'
        ? 'Fim da rodada de Telefone sem Fio!'
        : reason === 'all_guessed'
        ? `Todos acertaram! A palavra era "${wordTerm}".`
        : `Fim da rodada! A palavra secreta era "${wordTerm}".`;
    this.pushSystemMessage(room, reasonText);
    this.broadcastRoomState(room);

    room.phaseTimer = setTimeout(() => {
      // Clear ephemeral round drawings immediately — drawings are never saved
      room.strokes = [];
      if (room.round) {
        room.round.submissions = [];
        room.round.perPlayerStrokes.clear();
      }
      this.advanceToNextRound(room);
    }, waitSec * 1000);
  }

  private async completeMatch(room: InternalRoom): Promise<void> {
    this.clearRoomTimers(room);
    room.status = 'match_end';
    // Wipe all ephemeral strokes/drawings — drawings are never saved
    room.strokes = [];
    room.round = null;

    const players = [...room.participants.values()]
      .filter((p) => p.role !== 'spectator')
      .sort(
        (a, b) =>
          (room.config.mode === 'survival' && !room.config.enableModeRotation
            ? survivalRank(b) - survivalRank(a)
            : 0) ||
          b.score - a.score ||
          b.wordsGuessedInMatch - a.wordsGuessedInMatch
      );

    const winnerHandle = players[0]?.handle ?? null;
    let teamWinner: TeamId | null = null;
    if (room.config.mode === 'teams') {
      if (room.teamScores.coral > room.teamScores.turquesa) teamWinner = 'coral';
      else if (room.teamScores.turquesa > room.teamScores.coral) teamWinner = 'turquesa';
    }

    const coPlayers = players.map((p) => p.handle);
    await repository
      .recordMatchOutcome({
        roomCode: room.code,
        roomName: room.config.roomName,
        mode: room.config.mode,
        roundsPlayed: room.currentRoundNumber,
        winnerHandle,
        teamWinner,
        isSpecialEvent: Boolean(room.isSpecialEvent || room.config.lab.enabled),
        participants: players.map((p, idx) => ({
          handle: p.handle,
          placement: idx + 1,
          score: p.score,
          wordsGuessed: p.wordsGuessedInMatch,
          drawingsMade: p.drawingsMadeInMatch,
          bestStreak: p.bestMatchStreak,
          guessTimeSumMs: room.guessTimeSumByHandle.get(p.handle) ?? 0,
          hadPerfectDrawing: room.perfectDrawingHandles.has(p.handle),
          won:
            room.config.mode === 'teams' && teamWinner
              ? p.team === teamWinner
              : idx === 0 && players.length > 1,
          team: p.team,
          coPlayers,
        })),
      })
      .catch((err) => console.error('[Rabiscaria Match Save]', err));

    metric('matches.completed', 1, { mode: room.config.mode });
    this.pushSystemMessage(
      room,
      winnerHandle
        ? `Partida encerrada! Campeão: ${winnerHandle} (${players[0].score} pts).`
        : 'Partida encerrada!'
    );

    this.broadcastRoomState(room);
    this.emitLobbyDirectoryUpdate();
  }

  private removePlayerFromRoom(
    roomCode: string,
    handle: string,
    reason: 'left' | 'disconnected' | 'kicked' | 'inactive'
  ): void {
    const room = this.rooms.get(roomCode);
    if (!room) return;
    const existed = room.participants.delete(handle);
    if (!existed) return;

    const dt = room.disconnectTimers.get(handle);
    if (dt) {
      clearTimeout(dt);
      room.disconnectTimers.delete(handle);
    }

    if (room.participants.size === 0) {
      this.clearRoomTimers(room);
      this.rooms.delete(roomCode);
      this.emitLobbyDirectoryUpdate();
      return;
    }

    // Automatic host transfer if admin left
    if (room.hostHandle === handle) {
      const nextHost =
        [...room.participants.values()].find((p) => p.isConnected && p.role !== 'spectator') ||
        [...room.participants.values()][0];
      if (nextHost) {
        room.hostHandle = nextHost.handle;
        nextHost.role = 'admin';
        nextHost.isReady = true;
        room.adminLogs.unshift(`Administração transferida automaticamente para ${nextHost.handle}.`);
        this.pushSystemMessage(
          room,
          `${nextHost.handle} assumiu automaticamente a administração da sala.`
        );
      }
    }

    if (reason === 'left' || reason === 'disconnected') {
      this.pushSystemMessage(room, `${handle} saiu da sala.`);
    }

    // If active drawer left mid-round, end turn cleanly
    if (
      (room.status === 'drawing' || room.status === 'choosing_word') &&
      room.round?.drawerHandle === handle
    ) {
      this.finishDrawingRound(room, 'drawer_disconnected');
    } else if (!this.advanceTelephoneIfReady(room)) {
      this.broadcastRoomState(room);
    }
    this.emitLobbyDirectoryUpdate();
  }

  private isStrokeAllowedByRules(
    room: InternalRoom,
    tool: string,
    color: string
  ): boolean {
    const restrictions = room.round?.activeRestrictions ?? [];
    if (tool === 'eraser' || tool === 'area_eraser') {
      if (!room.config.allowEraser || restrictions.includes('no_eraser')) return false;
    }
    if (tool === 'fill') {
      if (!room.config.allowFill || restrictions.includes('no_fill')) return false;
    }
    if (tool === 'rect' || tool === 'circle') {
      if (!room.config.allowShapesAndLines || restrictions.includes('no_shapes')) return false;
    }
    if (tool === 'line') {
      if (!room.config.allowShapesAndLines || restrictions.includes('no_lines')) return false;
    }
    if (tool !== 'eraser' && tool !== 'area_eraser') {
      if (restrictions.includes('no_black') && isDarkBlackish(color)) return false;
      if (
        restrictions.includes('three_colors') &&
        room.round?.allowedThreeColors &&
        !room.round.allowedThreeColors.some((c) => c.toLowerCase() === color.toLowerCase())
      ) {
        return false;
      }
      if (restrictions.includes('warm_only') && !WARM_COLORS.has(color.toLowerCase())) {
        return false;
      }
    }
    return true;
  }

  private clampPoint(p: { x: number; y: number }): { x: number; y: number } {
    return {
      x: Math.max(0, Math.min(1000, Math.round((Number(p.x) || 0) * 10) / 10)),
      y: Math.max(0, Math.min(1000, Math.round((Number(p.y) || 0) * 10) / 10)),
    };
  }

  private checkChatRateLimit(handle: string, text: string): string | null {
    const now = Date.now();
    const entry = this.chatRateWindow.get(handle) ?? {
      timestamps: [],
      lastText: '',
      streakSame: 0,
    };
    entry.timestamps = entry.timestamps.filter((t) => now - t < 4000);
    if (entry.timestamps.length >= 6) {
      return 'Muitas mensagens seguidas! Aguarde um instante.';
    }
    if (entry.lastText.toLowerCase() === text.toLowerCase()) {
      entry.streakSame += 1;
      if (entry.streakSame >= 2) {
        return 'Evite repetir a mesma mensagem consecutivamente.';
      }
    } else {
      entry.lastText = text;
      entry.streakSame = 0;
    }
    entry.timestamps.push(now);
    this.chatRateWindow.set(handle, entry);
    return null;
  }

  private pickRandomCategories(count: number): string[] {
    const pool = OFFICIAL_CATEGORIES.filter((c) => c !== 'Misturado');
    return [...pool].sort(() => Math.random() - 0.5).slice(0, count);
  }

  private pushSystemMessage(room: InternalRoom, text: string): void {
    this.pushChatMessage(room, {
      id: crypto.randomUUID(),
      type: 'system',
      text,
      timestamp: Date.now(),
    });
  }

  private pushChatMessage(room: InternalRoom, msg: ChatMessage): void {
    room.messages.push(msg);
    if (room.messages.length > 100) {
      room.messages = room.messages.slice(-100);
    }
    this.io?.to(room.code).emit('chat:message', msg);
  }

  private toPublicRoomState(room: InternalRoom, viewerHandle?: string): RoomStateDTO {
    let publicRound: ActiveRoundPublicState | null = null;
    if (room.round) {
      const r = room.round;
      const showMask =
        r.secretWord &&
        r.mode !== 'interpretation' &&
        r.mode !== 'telephone';
      const maskInfo =
        showMask && r.secretWord
          ? buildMaskedWord(r.secretWord.term, r.revealedIndices, room.config.showWordLength)
          : { masked: '• • •', lengths: [] };

      const themeVoteCounts: Record<string, number> = {};
      for (const c of r.themeVotes.values()) {
        themeVoteCounts[c] = (themeVoteCounts[c] ?? 0) + 1;
      }
      const modeVoteCounts: Record<string, number> = {};
      for (const m of r.modeVotes.values()) {
        modeVoteCounts[m] = (modeVoteCounts[m] ?? 0) + 1;
      }

      publicRound = {
        roundNumber: r.roundNumber,
        totalRounds: r.totalRounds,
        mode: r.mode,
        drawerHandle: r.drawerHandle,
        activeTeam: r.activeTeam,
        category: r.secretWord?.category ?? room.config.categories[0] ?? 'Misturado',
        difficulty: r.secretWord?.difficulty ?? 'medium',
        maskedWord: maskInfo.masked,
        wordLengths: maskInfo.lengths,
        hints: r.hints,
        activeRestrictions: r.activeRestrictions,
        allowedThreeColors: r.allowedThreeColors,
        startedAt: r.startedAt,
        endsAt: r.endsAt,
        serverNow: Date.now(),
        ...(r.telephone
          ? {
              telephoneStepIndex: Math.min(r.telephone.stepIndex, r.telephone.totalSteps - 1),
              telephoneTotalSteps: r.telephone.totalSteps,
              telephoneStepKind: telephoneStepKind(r.telephone),
              // As correntes só saem do servidor depois da última etapa
              telephoneChains:
                room.status === 'voting' || room.status === 'round_end'
                  ? r.telephone.chains.map((c) => ({
                      id: c.id,
                      ownerHandle: c.ownerHandle,
                      originalWord: c.word.term,
                      steps: c.steps.map((st) => ({
                        submissionId: st.skipped ? null : st.id,
                        authorHandle: st.authorHandle,
                        kind: st.kind,
                        skipped: st.skipped,
                      })),
                    }))
                  : undefined,
            }
          : {}),
        submissionsForVoting:
          room.status === 'voting' || room.status === 'round_end' ? r.submissions : [],
        nextThemeOptions: r.nextThemeOptions,
        nextModeOptions: r.nextModeOptions,
        themeVotes: themeVoteCounts,
        modeVotes: modeVoteCounts,
        // Reveal word ONLY after round has ended (round_end or voting or match_end) — NEVER during drawing!
        revealedWordAtEnd:
          room.status === 'round_end' ||
          room.status === 'voting' ||
          room.status === 'match_end'
            ? r.secretWord?.term
            : undefined,
      };
    }

    const eligibleVoters = [...room.participants.values()].filter(
      (p) => p.isConnected && p.role !== 'spectator'
    ).length;

    return {
      code: room.code,
      config: room.config,
      status: room.status,
      hostHandle: room.hostHandle,
      participants: [...room.participants.values()],
      teamScores: room.teamScores,
      messages: room.messages.slice(-60),
      round: publicRound,
      strokes:
        viewerHandle && room.round && hasPrivateCanvases(room.round.mode)
          ? room.round.perPlayerStrokes.get(viewerHandle) ?? []
          : room.strokes,
      voteKick: room.voteKick
        ? {
            targetHandle: room.voteKick.targetHandle,
            votesYes: [...room.voteKick.votesYes],
            needed: Math.max(2, Math.ceil((eligibleVoters - 1) / 2)),
          }
        : null,
      adminLogs: room.adminLogs.slice(0, 25),
    };
  }

  private resendPrivateRoundSecretsIfNeeded(
    socket: Socket,
    room: InternalRoom,
    handle: string
  ): void {
    if (!room.round) return;
    const task = this.buildTelephoneTask(room, handle);
    if (task) {
      socket.emit('telephone:task', task);
      return;
    }
    if (room.status === 'choosing_word' && room.round.drawerHandle === handle) {
      socket.emit('round:word_choices', {
        choices: room.round.wordChoices.map((w) => ({
          term: w.term,
          category: w.category,
          difficulty: w.difficulty,
        })),
        endsAt: room.round.endsAt,
      });
    } else if (
      room.status === 'drawing' &&
      room.round.secretWord &&
      (room.round.drawerHandle === handle || room.round.mode === 'all_draw')
    ) {
      socket.emit('round:secret_word', {
        word: room.round.secretWord.term,
        category: room.round.secretWord.category,
        difficulty: room.round.secretWord.difficulty,
      });
    }
  }

  private broadcastRoomState(room: InternalRoom): void {
    if (!this.io) return;
    const state = this.toPublicRoomState(room);
    this.io.to(room.code).emit('room:state', state);
  }

  private emitLobbyDirectoryUpdate(): void {
    if (!this.io) return;
    this.io.emit('rooms:public_list', this.listPublicRooms());
  }

  private notifySocketsOfHandle(handle: string, event: string, data: unknown): void {
    if (!this.io) return;
    const set = this.playerSockets.get(handle);
    if (!set) return;
    for (const sid of set) {
      this.io.to(sid).emit(event, data);
    }
  }

  private clearRoomTimers(room: InternalRoom): void {
    if (room.phaseTimer) {
      clearTimeout(room.phaseTimer);
      room.phaseTimer = null;
    }
    if (room.tickTimer) {
      clearInterval(room.tickTimer);
      room.tickTimer = null;
    }
  }
}

export const roomManager = new RoomManager();
