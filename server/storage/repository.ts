import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import Redis from 'ioredis';
import { put, list } from '@vercel/blob';
import { waitUntil } from '@vercel/functions';
import {
  checkDatabaseConnection,
  getPrismaClient,
  isDatabaseHealthy,
} from './prismaClient.js';
import {
  calculateLevelFromXp,
  evaluateProgression,
} from '../services/progressionService.js';
import {
  normalizeAnswer,
  sanitizeDisplayName,
  sanitizeTag,
} from '../services/wordValidator.js';
import type {
  GalleryDrawingDTO,
  GameMode,
  MatchSummaryDTO,
  PlayerProfileDTO,
  RoomConfig,
  RoomTemplateDTO,
  SocialOverviewDTO,
  StrokeEvent,
  TeamId,
  VoteCategory,
  WordEntry,
  WordPackDTO,
} from '../../shared/types.js';
import {
  DEFAULT_ROOM_CONFIG,
  LAB_COMMUNITY_PRESETS,
} from '../../shared/constants.js';

const SESSION_SECRET =
  process.env.SESSION_SECRET || 'rabiscaria-atelier-hmac-default-secret-2026';

const FALLBACK_FILE = process.env.VERCEL
  ? '/tmp/rabiscaria-store.json'
  : path.resolve(process.cwd(), '.rabiscaria-data.json');

const BLOB_SNAPSHOT_KEY = 'snapshots/rabiscaria-state-v1.json';

interface StoredPlayer {
  id: string;
  displayName: string;
  tag: string;
  fullHandle: string;
  normalizedHandle: string;
  sessionTokenHash: string;
  avatarId: string;
  frameId: string;
  titleId: string;
  xp: number;
  level: number;
  totalScore: number;
  weeklyScore: number;
  monthlyScore: number;
  matchesPlayed: number;
  wins: number;
  losses: number;
  wordsGuessed: number;
  drawingsMade: number;
  bestStreak: number;
  totalGuessTimeMs: number;
  unlockedFrames: string[];
  unlockedTitles: string[];
  achievements: string[];
  medals: string[];
  recentPlayers: string[];
  blockedHandles: string[];
  mutedHandles: string[];
  dailyCompletions: string[];
  warningsCount: number;
  matchHistory: MatchSummaryDTO[];
  createdAt: string;
  lastSeenAt: string;
}

interface StoredFriendship {
  id: string;
  senderHandle: string;
  receiverHandle: string;
  status: 'pending' | 'accepted';
  createdAt: string;
}

interface StoredFriendGroup {
  id: string;
  name: string;
  ownerHandle: string;
  memberHandles: string[];
  inviteCode: string;
  createdAt: string;
}

interface StoredGalleryItem extends GalleryDrawingDTO {
  voters: Record<string, VoteCategory[]>;
}

interface FallbackState {
  players: Record<string, StoredPlayer>; // keyed by normalizedHandle
  friendships: StoredFriendship[];
  groups: StoredFriendGroup[];
  wordPacks: WordPackDTO[];
  templates: RoomTemplateDTO[];
  gallery: StoredGalleryItem[];
  reports: Array<{
    id: string;
    reporterHandle: string;
    targetType: string;
    targetId: string;
    reason: string;
    roomCode?: string;
    details: string;
    createdAt: string;
  }>;
}

function hashToken(rawToken: string): string {
  return crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(rawToken)
    .digest('hex');
}

interface SignedGuestClaims {
  id: string;
  displayName: string;
  tag: string;
  fullHandle: string;
  avatarId: string;
  frameId: string;
  titleId: string;
}

export function createSignedGuestToken(claims: SignedGuestClaims): string {
  const b64 = Buffer.from(JSON.stringify(claims), 'utf8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(b64)
    .digest('hex')
    .slice(0, 32);
  return `rbs_${b64}.${sig}`;
}

export function verifySignedGuestToken(rawToken: string): SignedGuestClaims | null {
  if (!rawToken.startsWith('rbs_')) return null;
  const body = rawToken.slice(4);
  const dotIdx = body.lastIndexOf('.');
  if (dotIdx <= 0) return null;
  const b64 = body.slice(0, dotIdx);
  const sig = body.slice(dotIdx + 1);
  const expected = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(b64)
    .digest('hex')
    .slice(0, 32);
  if (sig.length !== expected.length) return null;
  if (!crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected))) return null;
  try {
    const parsed = JSON.parse(Buffer.from(b64, 'base64url').toString('utf8')) as SignedGuestClaims;
    if (parsed && parsed.id && parsed.fullHandle) return parsed;
  } catch {
    // legacy token format
  }
  return null;
}

export function canonicalHandleKey(displayName: string, tag: string): string {
  return `${normalizeAnswer(displayName)}${tag.trim()}`;
}

function createInitialSeedState(): FallbackState {
  const now = new Date().toISOString();
  return {
    players: {},
    friendships: [],
    groups: [],
    wordPacks: [
      {
        id: 'pack-brasilidades',
        code: 'BRASIL26',
        title: 'Brasilidades & Cotidiano',
        description: 'Expressões, objetos clássicos e cenas típicas das ruas brasileiras.',
        categoryName: 'Brasilidades',
        difficulty: 'mixed',
        isPublic: true,
        status: 'approved',
        reportsCount: 0,
        upvotes: 18,
        authorHandle: 'Curadoria#001',
        createdAt: now,
        words: [
          {
            term: 'Vira-lata caramelo',
            category: 'Brasilidades',
            difficulty: 'easy',
            synonyms: ['cachorro caramelo', 'caramelo'],
            hints: ['Patrimônio afetivo das calçadas brasileiras'],
          },
          {
            term: 'Combi da feira',
            category: 'Brasilidades',
            difficulty: 'medium',
            synonyms: ['kombi', 'feira livre'],
            hints: ['Perua clássica vendendo frutas ou pastel'],
          },
          {
            term: 'Chuveiro elétrico',
            category: 'Brasilidades',
            difficulty: 'medium',
            synonyms: ['chuveiro lorenzetti'],
            hints: ['Modo verão e modo inverno no banheiro'],
          },
          {
            term: 'Gambiarra',
            category: 'Brasilidades',
            difficulty: 'hard',
            synonyms: ['improviso'],
            hints: ['Conserto criativo feito com arame ou fita'],
          },
        ],
      },
      {
        id: 'pack-fantasia',
        code: 'EPICO77',
        title: 'Fantasia & Mitologia',
        description: 'Criaturas mágicas, relíquias encantadas e lendas épicas.',
        categoryName: 'Fantasia',
        difficulty: 'hard',
        isPublic: true,
        status: 'approved',
        reportsCount: 0,
        upvotes: 14,
        authorHandle: 'Alquimista#042',
        createdAt: now,
        words: [
          {
            term: 'Fênix',
            category: 'Fantasia',
            difficulty: 'medium',
            synonyms: ['ave fenix'],
            hints: ['Pássaro de fogo que renasce das cinzas'],
          },
          {
            term: 'Caldeirão de poção',
            category: 'Fantasia',
            difficulty: 'easy',
            synonyms: ['caldeirao'],
            hints: ['Panela borbulhante de bruxa'],
          },
          {
            term: 'Excalibur',
            category: 'Fantasia',
            difficulty: 'hard',
            synonyms: ['espada na pedra'],
            hints: ['Espada lendária cravada na rocha'],
          },
          {
            term: 'Kraken',
            category: 'Fantasia',
            difficulty: 'extreme',
            synonyms: ['monstro marinho'],
            hints: ['Lula colossal puxando um navio antigo'],
            rare: true,
          },
        ],
      },
    ],
    templates: LAB_COMMUNITY_PRESETS.map((p, idx) => ({
      id: `tpl-${p.id}`,
      code: `LAB0${idx + 1}`,
      name: p.name,
      description: p.tagline,
      isPublic: true,
      isLabPreset: true,
      upvotes: 12 - idx * 2,
      authorHandle: p.authorHandle,
      createdAt: now,
      config: {
        ...DEFAULT_ROOM_CONFIG,
        ...p.configPatch,
        lab: {
          ...DEFAULT_ROOM_CONFIG.lab,
          ...(p.configPatch.lab ?? {}),
        },
      },
    })),
    gallery: [],
    reports: [],
  };
}

export class GameRepository {
  private state: FallbackState = createInitialSeedState();
  private initPromise: Promise<void> | null = null;
  private redis: Redis | null = null;
  private saveTimer: NodeJS.Timeout | null = null;

  async init(): Promise<void> {
    if (!this.initPromise) {
      this.initPromise = this.performInit();
    }
    return this.initPromise;
  }

  private async performInit(): Promise<void> {
    if (process.env.REDIS_URL) {
      try {
        this.redis = new Redis(process.env.REDIS_URL, {
          lazyConnect: true,
          maxRetriesPerRequest: 1,
        });
        await this.redis.connect();
      } catch (err) {
        console.warn('[Rabiscaria Redis] Optional Redis not reachable:', (err as Error).message);
        this.redis = null;
      }
    }

    const pgOk = await checkDatabaseConnection();
    if (!pgOk) {
      await this.loadFallbackSnapshot();
    }
  }

  getStorageBackendName(): 'postgresql' | 'vercel-blob' | 'local-json' {
    if (isDatabaseHealthy()) return 'postgresql';
    if (process.env.BLOB_READ_WRITE_TOKEN) return 'vercel-blob';
    return 'local-json';
  }

  private async loadFallbackSnapshot(): Promise<void> {
    try {
      if (fs.existsSync(FALLBACK_FILE)) {
        const raw = fs.readFileSync(FALLBACK_FILE, 'utf8');
        const parsed = JSON.parse(raw) as Partial<FallbackState>;
        this.state = {
          ...createInitialSeedState(),
          ...parsed,
          players: parsed.players ?? {},
        };
        return;
      }
      if (process.env.BLOB_READ_WRITE_TOKEN) {
        const { blobs } = await list({ prefix: BLOB_SNAPSHOT_KEY, limit: 1 });
        if (blobs.length > 0) {
          const res = await fetch(blobs[0].url);
          if (res.ok) {
            const parsed = (await res.json()) as Partial<FallbackState>;
            this.state = {
              ...createInitialSeedState(),
              ...parsed,
              players: parsed.players ?? {},
            };
          }
        }
      }
    } catch (err) {
      console.warn('[Rabiscaria Store] Snapshot load skipped:', (err as Error).message);
    }
  }

  private schedulePersist(): void {
    if (isDatabaseHealthy()) return;
    const serialized = JSON.stringify(this.state);
    try {
      fs.writeFileSync(FALLBACK_FILE, serialized, 'utf8');
    } catch {
      // non-fatal on read-only FS
    }
    if (process.env.BLOB_READ_WRITE_TOKEN) {
      if (this.saveTimer) clearTimeout(this.saveTimer);
      const uploadPromise = put(BLOB_SNAPSHOT_KEY, serialized, {
        access: 'public',
        addRandomSuffix: false,
        allowOverwrite: true,
      })
        .then(() => undefined)
        .catch(() => undefined);
      waitUntil(uploadPromise);
    }
  }

  private toProfileDTO(p: {
    id: string;
    displayName: string;
    tag: string;
    fullHandle: string;
    avatarId: string;
    frameId: string;
    titleId: string;
    xp: number;
    level: number;
    totalScore: number;
    weeklyScore: number;
    monthlyScore: number;
    matchesPlayed: number;
    wins: number;
    losses: number;
    wordsGuessed: number;
    drawingsMade: number;
    bestStreak: number;
    totalGuessTimeMs: number | bigint;
    unlockedFrames: unknown;
    unlockedTitles: unknown;
    achievements: unknown;
    medals: unknown;
    recentPlayers: unknown;
    blockedHandles: unknown;
    mutedHandles: unknown;
    dailyCompletions: unknown;
    warningsCount: number;
    matchHistory?: MatchSummaryDTO[];
  }): PlayerProfileDTO {
    const lvl = calculateLevelFromXp(p.xp);
    const totalMs = Number(p.totalGuessTimeMs || 0);
    return {
      id: p.id,
      displayName: p.displayName,
      tag: p.tag,
      fullHandle: p.fullHandle,
      avatarId: p.avatarId,
      frameId: p.frameId,
      titleId: p.titleId,
      xp: p.xp,
      level: lvl.level,
      xpForCurrentLevel: lvl.xpForCurrentLevel,
      xpForNextLevel: lvl.xpForNextLevel,
      totalScore: p.totalScore,
      weeklyScore: p.weeklyScore,
      monthlyScore: p.monthlyScore,
      matchesPlayed: p.matchesPlayed,
      wins: p.wins,
      losses: p.losses,
      wordsGuessed: p.wordsGuessed,
      drawingsMade: p.drawingsMade,
      bestStreak: p.bestStreak,
      avgGuessTimeMs: p.wordsGuessed > 0 ? Math.round(totalMs / p.wordsGuessed) : 0,
      unlockedFrames: Array.isArray(p.unlockedFrames) ? (p.unlockedFrames as string[]) : ['ink-classic'],
      unlockedTitles: Array.isArray(p.unlockedTitles)
        ? (p.unlockedTitles as string[])
        : ['novato-do-traco'],
      achievements: Array.isArray(p.achievements) ? (p.achievements as string[]) : [],
      medals: Array.isArray(p.medals) ? (p.medals as string[]) : [],
      recentPlayers: Array.isArray(p.recentPlayers) ? (p.recentPlayers as string[]) : [],
      blockedHandles: Array.isArray(p.blockedHandles) ? (p.blockedHandles as string[]) : [],
      mutedHandles: Array.isArray(p.mutedHandles) ? (p.mutedHandles as string[]) : [],
      dailyCompletions: Array.isArray(p.dailyCompletions) ? (p.dailyCompletions as string[]) : [],
      warningsCount: p.warningsCount,
      matchHistory: p.matchHistory ?? [],
    };
  }

  async checkHandleAvailability(displayName: string, rawTag: string, currentToken?: string): Promise<{
    available: boolean;
    formattedHandle?: string;
    suggestedTag?: string;
    error?: string;
  }> {
    await this.init();
    const nameCheck = sanitizeDisplayName(displayName);
    if (!nameCheck.ok) return { available: false, error: nameCheck.error };
    const tagCheck = sanitizeTag(rawTag);
    if (!tagCheck.ok) return { available: false, error: tagCheck.error };

    const normKey = canonicalHandleKey(nameCheck.cleaned, tagCheck.formatted);
    const tokenHash = currentToken ? hashToken(currentToken) : null;

    const prisma = isDatabaseHealthy() ? getPrismaClient() : null;
    if (prisma) {
      const existing = await prisma.player.findUnique({ where: { normalizedHandle: normKey } });
      if (!existing || (tokenHash && existing.sessionTokenHash === tokenHash)) {
        return {
          available: true,
          formattedHandle: `${nameCheck.cleaned}${tagCheck.formatted}`,
        };
      }
    } else {
      const existing = this.state.players[normKey];
      if (!existing || (tokenHash && existing.sessionTokenHash === tokenHash)) {
        return {
          available: true,
          formattedHandle: `${nameCheck.cleaned}${tagCheck.formatted}`,
        };
      }
    }

    // Suggest an unused 3-digit tag
    for (let n = 1; n <= 999; n++) {
      const candidateTag = `#${String(n).padStart(3, '0')}`;
      const candKey = canonicalHandleKey(nameCheck.cleaned, candidateTag);
      const taken = prisma
        ? Boolean(await prisma.player.findUnique({ where: { normalizedHandle: candKey } }))
        : Boolean(this.state.players[candKey]);
      if (!taken) {
        return {
          available: false,
          suggestedTag: candidateTag,
          error: `O identificador ${nameCheck.cleaned}${tagCheck.formatted} já está em uso. Sugestão disponível: ${candidateTag}`,
        };
      }
    }
    return { available: false, error: 'Este identificador já está reservado por outro jogador.' };
  }

  async registerOrUpdateGuest(params: {
    displayName: string;
    tag: string;
    avatarId?: string;
    frameId?: string;
    titleId?: string;
    existingToken?: string;
  }): Promise<
    | { ok: true; token: string; profile: PlayerProfileDTO }
    | { ok: false; error: string; suggestedTag?: string }
  > {
    await this.init();
    const nameCheck = sanitizeDisplayName(params.displayName);
    if (!nameCheck.ok) return { ok: false, error: nameCheck.error! };
    const tagCheck = sanitizeTag(params.tag);
    if (!tagCheck.ok) return { ok: false, error: tagCheck.error! };

    const fullHandle = `${nameCheck.cleaned}${tagCheck.formatted}`;
    const normalizedHandle = canonicalHandleKey(nameCheck.cleaned, tagCheck.formatted);
    const prisma = isDatabaseHealthy() ? getPrismaClient() : null;

    // Check if caller already owns an account via existingToken
    const existingOwner = params.existingToken
      ? await this.authenticateToken(params.existingToken)
      : null;

    const availability = await this.checkHandleAvailability(
      nameCheck.cleaned,
      tagCheck.formatted,
      params.existingToken
    );
    if (!availability.available) {
      return {
        ok: false,
        error: availability.error || 'Identificador indisponível.',
        suggestedTag: availability.suggestedTag,
      };
    }

    if (prisma) {
      if (existingOwner) {
        const updated = await prisma.player.update({
          where: { id: existingOwner.id },
          data: {
            displayName: nameCheck.cleaned,
            tag: tagCheck.formatted,
            fullHandle,
            normalizedHandle,
            avatarId: params.avatarId ?? existingOwner.avatarId,
            frameId:
              params.frameId && existingOwner.unlockedFrames.includes(params.frameId)
                ? params.frameId
                : existingOwner.frameId,
            titleId:
              params.titleId && existingOwner.unlockedTitles.includes(params.titleId)
                ? params.titleId
                : existingOwner.titleId,
            lastSeenAt: new Date(),
          },
        });
        return {
          ok: true,
          token: params.existingToken!,
          profile: this.toProfileDTO(updated),
        };
      }

      const newId = crypto.randomUUID();
      const rawToken = createSignedGuestToken({
        id: newId,
        displayName: nameCheck.cleaned,
        tag: tagCheck.formatted,
        fullHandle,
        avatarId: params.avatarId || 'pen-nib',
        frameId: 'ink-classic',
        titleId: 'novato-do-traco',
      });
      const tokenHash = hashToken(rawToken);
      const created = await prisma.player.create({
        data: {
          id: newId,
          displayName: nameCheck.cleaned,
          tag: tagCheck.formatted,
          fullHandle,
          normalizedHandle,
          sessionTokenHash: tokenHash,
          avatarId: params.avatarId || 'pen-nib',
          frameId: 'ink-classic',
          titleId: 'novato-do-traco',
        },
      });
      if (this.redis) {
        await this.redis.set(`session:${tokenHash}`, created.id, 'EX', 60 * 60 * 24 * 30).catch(() => {});
      }
      return { ok: true, token: rawToken, profile: this.toProfileDTO(created) };
    }

    // Fallback durable store
    if (existingOwner) {
      const oldEntry = Object.values(this.state.players).find((p) => p.id === existingOwner.id);
      if (oldEntry) {
        delete this.state.players[oldEntry.normalizedHandle];
        oldEntry.displayName = nameCheck.cleaned;
        oldEntry.tag = tagCheck.formatted;
        oldEntry.fullHandle = fullHandle;
        oldEntry.normalizedHandle = normalizedHandle;
        if (params.avatarId) oldEntry.avatarId = params.avatarId;
        if (params.frameId && oldEntry.unlockedFrames.includes(params.frameId)) {
          oldEntry.frameId = params.frameId;
        }
        if (params.titleId && oldEntry.unlockedTitles.includes(params.titleId)) {
          oldEntry.titleId = params.titleId;
        }
        const refreshedToken = createSignedGuestToken({
          id: oldEntry.id,
          displayName: oldEntry.displayName,
          tag: oldEntry.tag,
          fullHandle: oldEntry.fullHandle,
          avatarId: oldEntry.avatarId,
          frameId: oldEntry.frameId,
          titleId: oldEntry.titleId,
        });
        oldEntry.sessionTokenHash = hashToken(refreshedToken);
        oldEntry.lastSeenAt = new Date().toISOString();
        this.state.players[normalizedHandle] = oldEntry;
        this.schedulePersist();
        return {
          ok: true,
          token: refreshedToken,
          profile: this.toProfileDTO(oldEntry),
        };
      }
    }

    const newId = crypto.randomUUID();
    const rawToken = createSignedGuestToken({
      id: newId,
      displayName: nameCheck.cleaned,
      tag: tagCheck.formatted,
      fullHandle,
      avatarId: params.avatarId || 'pen-nib',
      frameId: 'ink-classic',
      titleId: 'novato-do-traco',
    });
    const tokenHash = hashToken(rawToken);
    const now = new Date().toISOString();
    const record: StoredPlayer = {
      id: newId,
      displayName: nameCheck.cleaned,
      tag: tagCheck.formatted,
      fullHandle,
      normalizedHandle,
      sessionTokenHash: tokenHash,
      avatarId: params.avatarId || 'pen-nib',
      frameId: 'ink-classic',
      titleId: 'novato-do-traco',
      xp: 0,
      level: 1,
      totalScore: 0,
      weeklyScore: 0,
      monthlyScore: 0,
      matchesPlayed: 0,
      wins: 0,
      losses: 0,
      wordsGuessed: 0,
      drawingsMade: 0,
      bestStreak: 0,
      totalGuessTimeMs: 0,
      unlockedFrames: ['ink-classic'],
      unlockedTitles: ['novato-do-traco'],
      achievements: [],
      medals: [],
      recentPlayers: [],
      blockedHandles: [],
      mutedHandles: [],
      dailyCompletions: [],
      warningsCount: 0,
      matchHistory: [],
      createdAt: now,
      lastSeenAt: now,
    };
    this.state.players[normalizedHandle] = record;
    this.schedulePersist();
    return { ok: true, token: rawToken, profile: this.toProfileDTO(record) };
  }

  async authenticateToken(rawToken?: string | null): Promise<PlayerProfileDTO | null> {
    if (!rawToken) return null;
    await this.init();
    const tokenHash = hashToken(rawToken);
    const prisma = isDatabaseHealthy() ? getPrismaClient() : null;

    if (prisma) {
      const found = await prisma.player.findFirst({
        where: { sessionTokenHash: tokenHash },
        include: {
          matchParticipations: {
            take: 15,
            orderBy: { match: { createdAt: 'desc' } },
            include: { match: true },
          },
        },
      });
      if (!found) return null;
      const history: MatchSummaryDTO[] = found.matchParticipations.map((mp) => ({
        id: mp.match.id,
        roomCode: mp.match.roomCode,
        roomName: mp.match.roomName,
        mode: mp.match.mode as GameMode,
        roundsPlayed: mp.match.roundsPlayed,
        winnerHandle: mp.match.winnerHandle,
        teamWinner: (mp.match.teamWinner as TeamId) ?? null,
        createdAt: mp.match.createdAt.toISOString(),
        myScore: mp.score,
        myPlacement: mp.placement,
      }));
      return this.toProfileDTO({ ...found, matchHistory: history });
    }

    const found = Object.values(this.state.players).find((p) => p.sessionTokenHash === tokenHash);
    if (found) return this.toProfileDTO(found);

    // Self-hydrate verified HMAC guest claims across cold serverless workers
    const claims = verifySignedGuestToken(rawToken);
    if (claims) {
      const normKey = canonicalHandleKey(claims.displayName, claims.tag);
      const now = new Date().toISOString();
      const hydrated: StoredPlayer = this.state.players[normKey] ?? {
        id: claims.id,
        displayName: claims.displayName,
        tag: claims.tag,
        fullHandle: claims.fullHandle,
        normalizedHandle: normKey,
        sessionTokenHash: tokenHash,
        avatarId: claims.avatarId || 'pen-nib',
        frameId: claims.frameId || 'ink-classic',
        titleId: claims.titleId || 'novato-do-traco',
        xp: 0,
        level: 1,
        totalScore: 0,
        weeklyScore: 0,
        monthlyScore: 0,
        matchesPlayed: 0,
        wins: 0,
        losses: 0,
        wordsGuessed: 0,
        drawingsMade: 0,
        bestStreak: 0,
        totalGuessTimeMs: 0,
        unlockedFrames: ['ink-classic'],
        unlockedTitles: ['novato-do-traco'],
        achievements: [],
        medals: [],
        recentPlayers: [],
        blockedHandles: [],
        mutedHandles: [],
        dailyCompletions: [],
        warningsCount: 0,
        matchHistory: [],
        createdAt: now,
        lastSeenAt: now,
      };
      this.state.players[normKey] = hydrated;
      return this.toProfileDTO(hydrated);
    }

    return null;
  }

  async getPublicProfileByHandle(handle: string): Promise<PlayerProfileDTO | null> {
    await this.init();
    const prisma = isDatabaseHealthy() ? getPrismaClient() : null;
    if (prisma) {
      const found = await prisma.player.findFirst({
        where: {
          OR: [{ fullHandle: handle }, { normalizedHandle: normalizeAnswer(handle) }],
        },
        include: {
          matchParticipations: {
            take: 10,
            orderBy: { match: { createdAt: 'desc' } },
            include: { match: true },
          },
        },
      });
      if (!found) return null;
      return this.toProfileDTO({
        ...found,
        matchHistory: found.matchParticipations.map((mp) => ({
          id: mp.match.id,
          roomCode: mp.match.roomCode,
          roomName: mp.match.roomName,
          mode: mp.match.mode as GameMode,
          roundsPlayed: mp.match.roundsPlayed,
          winnerHandle: mp.match.winnerHandle,
          createdAt: mp.match.createdAt.toISOString(),
          myScore: mp.score,
          myPlacement: mp.placement,
        })),
      });
    }
    const found = Object.values(this.state.players).find(
      (p) => p.fullHandle.toLowerCase() === handle.toLowerCase()
    );
    return found ? this.toProfileDTO(found) : null;
  }

  async recordMatchOutcome(params: {
    roomCode: string;
    roomName: string;
    mode: GameMode;
    roundsPlayed: number;
    winnerHandle: string | null;
    teamWinner: TeamId | null;
    isSpecialEvent: boolean;
    participants: Array<{
      handle: string;
      placement: number;
      score: number;
      wordsGuessed: number;
      drawingsMade: number;
      bestStreak: number;
      guessTimeSumMs: number;
      hadPerfectDrawing: boolean;
      won: boolean;
      team?: TeamId;
      coPlayers: string[];
    }>;
  }): Promise<void> {
    await this.init();
    const prisma = isDatabaseHealthy() ? getPrismaClient() : null;
    const matchId = crypto.randomUUID();
    const nowIso = new Date().toISOString();

    if (prisma) {
      await prisma.matchRecord.create({
        data: {
          id: matchId,
          roomCode: params.roomCode,
          roomName: params.roomName,
          mode: params.mode,
          roundsPlayed: params.roundsPlayed,
          winnerHandle: params.winnerHandle,
          teamWinner: params.teamWinner,
          summary: params.participants as unknown as object,
        },
      });
    }

    for (const part of params.participants) {
      const gainedXp =
        45 +
        part.wordsGuessed * 22 +
        part.drawingsMade * 25 +
        (part.won ? 90 : 0) +
        (params.isSpecialEvent ? 65 : 0);

      if (prisma) {
        const dbPlayer = await prisma.player.findUnique({ where: { fullHandle: part.handle } });
        if (!dbPlayer) continue;

        const nextMatches = dbPlayer.matchesPlayed + 1;
        const nextWins = dbPlayer.wins + (part.won ? 1 : 0);
        const nextLosses = dbPlayer.losses + (part.won ? 0 : 1);
        const nextWords = dbPlayer.wordsGuessed + part.wordsGuessed;
        const nextDrawings = dbPlayer.drawingsMade + part.drawingsMade;
        const nextBestStreak = Math.max(dbPlayer.bestStreak, part.bestStreak);

        const prog = evaluateProgression({
          xp: dbPlayer.xp + gainedXp,
          matchesPlayed: nextMatches,
          wins: nextWins,
          wordsGuessed: nextWords,
          drawingsMade: nextDrawings,
          bestStreak: nextBestStreak,
          hadPerfectDrawing: part.hadPerfectDrawing,
          isSpecialEvent: params.isSpecialEvent,
          unlockedFrames: Array.isArray(dbPlayer.unlockedFrames)
            ? (dbPlayer.unlockedFrames as string[])
            : ['ink-classic'],
          unlockedTitles: Array.isArray(dbPlayer.unlockedTitles)
            ? (dbPlayer.unlockedTitles as string[])
            : ['novato-do-traco'],
          achievements: Array.isArray(dbPlayer.achievements) ? (dbPlayer.achievements as string[]) : [],
          medals: Array.isArray(dbPlayer.medals) ? (dbPlayer.medals as string[]) : [],
        });

        const prevRecent = Array.isArray(dbPlayer.recentPlayers)
          ? (dbPlayer.recentPlayers as string[])
          : [];
        const mergedRecent = [
          ...new Set([...part.coPlayers.filter((h) => h !== part.handle), ...prevRecent]),
        ].slice(0, 20);

        await prisma.player.update({
          where: { id: dbPlayer.id },
          data: {
            xp: prog.xp,
            level: prog.level,
            totalScore: dbPlayer.totalScore + part.score,
            weeklyScore: dbPlayer.weeklyScore + part.score,
            monthlyScore: dbPlayer.monthlyScore + part.score,
            matchesPlayed: nextMatches,
            wins: nextWins,
            losses: nextLosses,
            wordsGuessed: nextWords,
            drawingsMade: nextDrawings,
            bestStreak: nextBestStreak,
            totalGuessTimeMs: dbPlayer.totalGuessTimeMs + BigInt(part.guessTimeSumMs),
            unlockedFrames: prog.unlockedFrames,
            unlockedTitles: prog.unlockedTitles,
            achievements: prog.achievements,
            medals: prog.medals,
            recentPlayers: mergedRecent,
          },
        });

        await prisma.matchParticipant.create({
          data: {
            matchId,
            playerId: dbPlayer.id,
            playerHandle: part.handle,
            placement: part.placement,
            score: part.score,
            wordsGuessed: part.wordsGuessed,
            drawingsMade: part.drawingsMade,
            team: part.team ?? null,
          },
        });
      } else {
        const memPlayer = Object.values(this.state.players).find(
          (p) => p.fullHandle === part.handle
        );
        if (!memPlayer) continue;
        memPlayer.matchesPlayed += 1;
        if (part.won) memPlayer.wins += 1;
        else memPlayer.losses += 1;
        memPlayer.wordsGuessed += part.wordsGuessed;
        memPlayer.drawingsMade += part.drawingsMade;
        memPlayer.bestStreak = Math.max(memPlayer.bestStreak, part.bestStreak);
        memPlayer.totalGuessTimeMs += part.guessTimeSumMs;
        memPlayer.totalScore += part.score;
        memPlayer.weeklyScore += part.score;
        memPlayer.monthlyScore += part.score;

        const prog = evaluateProgression({
          xp: memPlayer.xp + gainedXp,
          matchesPlayed: memPlayer.matchesPlayed,
          wins: memPlayer.wins,
          wordsGuessed: memPlayer.wordsGuessed,
          drawingsMade: memPlayer.drawingsMade,
          bestStreak: memPlayer.bestStreak,
          hadPerfectDrawing: part.hadPerfectDrawing,
          isSpecialEvent: params.isSpecialEvent,
          unlockedFrames: memPlayer.unlockedFrames,
          unlockedTitles: memPlayer.unlockedTitles,
          achievements: memPlayer.achievements,
          medals: memPlayer.medals,
        });
        memPlayer.xp = prog.xp;
        memPlayer.level = prog.level;
        memPlayer.unlockedFrames = prog.unlockedFrames;
        memPlayer.unlockedTitles = prog.unlockedTitles;
        memPlayer.achievements = prog.achievements;
        memPlayer.medals = prog.medals;
        memPlayer.recentPlayers = [
          ...new Set([
            ...part.coPlayers.filter((h) => h !== part.handle),
            ...memPlayer.recentPlayers,
          ]),
        ].slice(0, 20);
        memPlayer.matchHistory.unshift({
          id: matchId,
          roomCode: params.roomCode,
          roomName: params.roomName,
          mode: params.mode,
          roundsPlayed: params.roundsPlayed,
          winnerHandle: params.winnerHandle,
          teamWinner: params.teamWinner,
          createdAt: nowIso,
          myScore: part.score,
          myPlacement: part.placement,
        });
        memPlayer.matchHistory = memPlayer.matchHistory.slice(0, 20);
      }
    }

    this.schedulePersist();
  }

  async claimWordOfTheDay(playerHandle: string, dayKey: string): Promise<{
    alreadyClaimed: boolean;
    xpAwarded: number;
  }> {
    await this.init();
    const prisma = isDatabaseHealthy() ? getPrismaClient() : null;
    if (prisma) {
      const p = await prisma.player.findUnique({ where: { fullHandle: playerHandle } });
      if (!p) return { alreadyClaimed: false, xpAwarded: 0 };
      const completions = Array.isArray(p.dailyCompletions) ? (p.dailyCompletions as string[]) : [];
      if (completions.includes(dayKey)) return { alreadyClaimed: true, xpAwarded: 0 };
      const nextXp = p.xp + 120;
      const prog = evaluateProgression({
        xp: nextXp,
        matchesPlayed: p.matchesPlayed,
        wins: p.wins,
        wordsGuessed: p.wordsGuessed + 1,
        drawingsMade: p.drawingsMade,
        bestStreak: p.bestStreak,
        isSpecialEvent: true,
        unlockedFrames: Array.isArray(p.unlockedFrames) ? (p.unlockedFrames as string[]) : [],
        unlockedTitles: Array.isArray(p.unlockedTitles) ? (p.unlockedTitles as string[]) : [],
        achievements: Array.isArray(p.achievements) ? (p.achievements as string[]) : [],
        medals: Array.isArray(p.medals) ? (p.medals as string[]) : [],
      });
      await prisma.player.update({
        where: { id: p.id },
        data: {
          xp: prog.xp,
          level: prog.level,
          wordsGuessed: p.wordsGuessed + 1,
          weeklyScore: p.weeklyScore + 150,
          monthlyScore: p.monthlyScore + 150,
          totalScore: p.totalScore + 150,
          dailyCompletions: [...completions, dayKey],
          unlockedFrames: prog.unlockedFrames,
          unlockedTitles: prog.unlockedTitles,
          achievements: prog.achievements,
          medals: prog.medals,
        },
      });
      return { alreadyClaimed: false, xpAwarded: 120 };
    }

    const mem = Object.values(this.state.players).find((x) => x.fullHandle === playerHandle);
    if (!mem) return { alreadyClaimed: false, xpAwarded: 0 };
    if (mem.dailyCompletions.includes(dayKey)) return { alreadyClaimed: true, xpAwarded: 0 };
    mem.dailyCompletions.push(dayKey);
    mem.wordsGuessed += 1;
    mem.totalScore += 150;
    mem.weeklyScore += 150;
    mem.monthlyScore += 150;
    const prog = evaluateProgression({
      xp: mem.xp + 120,
      matchesPlayed: mem.matchesPlayed,
      wins: mem.wins,
      wordsGuessed: mem.wordsGuessed,
      drawingsMade: mem.drawingsMade,
      bestStreak: mem.bestStreak,
      isSpecialEvent: true,
      unlockedFrames: mem.unlockedFrames,
      unlockedTitles: mem.unlockedTitles,
      achievements: mem.achievements,
      medals: mem.medals,
    });
    mem.xp = prog.xp;
    mem.level = prog.level;
    mem.unlockedFrames = prog.unlockedFrames;
    mem.unlockedTitles = prog.unlockedTitles;
    mem.achievements = prog.achievements;
    mem.medals = prog.medals;
    this.schedulePersist();
    return { alreadyClaimed: false, xpAwarded: 120 };
  }

  async getRankings(period: 'weekly' | 'monthly' | 'alltime'): Promise<
    Array<{
      handle: string;
      avatarId: string;
      frameId: string;
      titleId: string;
      level: number;
      score: number;
      wins: number;
      wordsGuessed: number;
    }>
  > {
    await this.init();
    const prisma = isDatabaseHealthy() ? getPrismaClient() : null;
    if (prisma) {
      const orderBy =
        period === 'weekly'
          ? { weeklyScore: 'desc' as const }
          : period === 'monthly'
          ? { monthlyScore: 'desc' as const }
          : { totalScore: 'desc' as const };
      const rows = await prisma.player.findMany({
        take: 30,
        orderBy,
      });
      return rows.map((r) => ({
        handle: r.fullHandle,
        avatarId: r.avatarId,
        frameId: r.frameId,
        titleId: r.titleId,
        level: r.level,
        score:
          period === 'weekly'
            ? r.weeklyScore
            : period === 'monthly'
            ? r.monthlyScore
            : r.totalScore,
        wins: r.wins,
        wordsGuessed: r.wordsGuessed,
      }));
    }

    const list = Object.values(this.state.players).map((r) => ({
      handle: r.fullHandle,
      avatarId: r.avatarId,
      frameId: r.frameId,
      titleId: r.titleId,
      level: r.level,
      score:
        period === 'weekly'
          ? r.weeklyScore
          : period === 'monthly'
          ? r.monthlyScore
          : r.totalScore,
      wins: r.wins,
      wordsGuessed: r.wordsGuessed,
    }));
    list.sort((a, b) => b.score - a.score || b.wins - a.wins);
    return list.slice(0, 30);
  }

  // Word Packs
  async listWordPacks(requesterHandle?: string): Promise<WordPackDTO[]> {
    await this.init();
    const prisma = isDatabaseHealthy() ? getPrismaClient() : null;
    if (prisma) {
      const dbPacks = await prisma.wordPack.findMany({
        where: {
          status: { not: 'hidden' },
          OR: [{ isPublic: true }, ...(requesterHandle ? [{ authorHandle: requesterHandle }] : [])],
        },
        orderBy: [{ upvotes: 'desc' }, { createdAt: 'desc' }],
        take: 60,
      });
      const mapped: WordPackDTO[] = dbPacks.map((p) => ({
        id: p.id,
        code: p.code,
        title: p.title,
        description: p.description,
        categoryName: p.categoryName,
        difficulty: p.difficulty,
        isPublic: p.isPublic,
        status: p.status as 'approved' | 'flagged' | 'hidden',
        reportsCount: p.reportsCount,
        upvotes: p.upvotes,
        words: Array.isArray(p.words) ? (p.words as unknown as WordEntry[]) : [],
        authorHandle: p.authorHandle,
        createdAt: p.createdAt.toISOString(),
      }));
      return [...createInitialSeedState().wordPacks, ...mapped];
    }

    return this.state.wordPacks.filter(
      (p) => p.status !== 'hidden' && (p.isPublic || p.authorHandle === requesterHandle)
    );
  }

  async getWordPacksByCodes(codes: string[]): Promise<WordPackDTO[]> {
    if (!codes.length) return [];
    const all = await this.listWordPacks();
    const upper = new Set(codes.map((c) => c.toUpperCase()));
    return all.filter((p) => upper.has(p.code.toUpperCase()));
  }

  async saveWordPack(params: {
    authorId: string;
    authorHandle: string;
    id?: string;
    title: string;
    description: string;
    categoryName: string;
    difficulty: string;
    isPublic: boolean;
    words: WordEntry[];
  }): Promise<WordPackDTO> {
    await this.init();
    const cleanWords = params.words
      .filter((w) => w.term && w.term.trim().length >= 2)
      .map((w) => ({
        term: w.term.trim(),
        category: (w.category || params.categoryName || 'Personalizado').trim(),
        difficulty: w.difficulty || 'medium',
        synonyms: (w.synonyms ?? []).map((s) => s.trim()).filter(Boolean),
        hints: (w.hints ?? []).map((h) => h.trim()).filter(Boolean),
        rare: Boolean(w.rare),
      }));

    const code = `PK${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
    const prisma = isDatabaseHealthy() ? getPrismaClient() : null;

    if (prisma) {
      if (params.id) {
        const existing = await prisma.wordPack.findUnique({ where: { id: params.id } });
        if (existing && existing.authorHandle === params.authorHandle) {
          const updated = await prisma.wordPack.update({
            where: { id: params.id },
            data: {
              title: params.title.trim(),
              description: params.description.trim(),
              categoryName: params.categoryName.trim() || 'Personalizado',
              difficulty: params.difficulty,
              isPublic: params.isPublic,
              words: cleanWords as unknown as object,
            },
          });
          return {
            id: updated.id,
            code: updated.code,
            title: updated.title,
            description: updated.description,
            categoryName: updated.categoryName,
            difficulty: updated.difficulty,
            isPublic: updated.isPublic,
            status: updated.status as 'approved' | 'flagged' | 'hidden',
            reportsCount: updated.reportsCount,
            upvotes: updated.upvotes,
            words: cleanWords,
            authorHandle: updated.authorHandle,
            createdAt: updated.createdAt.toISOString(),
          };
        }
      }
      const created = await prisma.wordPack.create({
        data: {
          code,
          title: params.title.trim(),
          description: params.description.trim(),
          categoryName: params.categoryName.trim() || 'Personalizado',
          difficulty: params.difficulty,
          isPublic: params.isPublic,
          words: cleanWords as unknown as object,
          authorId: params.authorId,
          authorHandle: params.authorHandle,
        },
      });
      return {
        id: created.id,
        code: created.code,
        title: created.title,
        description: created.description,
        categoryName: created.categoryName,
        difficulty: created.difficulty,
        isPublic: created.isPublic,
        status: 'approved',
        reportsCount: 0,
        upvotes: 0,
        words: cleanWords,
        authorHandle: created.authorHandle,
        createdAt: created.createdAt.toISOString(),
      };
    }

    if (params.id) {
      const idx = this.state.wordPacks.findIndex(
        (p) => p.id === params.id && p.authorHandle === params.authorHandle
      );
      if (idx >= 0) {
        this.state.wordPacks[idx] = {
          ...this.state.wordPacks[idx],
          title: params.title.trim(),
          description: params.description.trim(),
          categoryName: params.categoryName.trim() || 'Personalizado',
          difficulty: params.difficulty,
          isPublic: params.isPublic,
          words: cleanWords,
        };
        this.schedulePersist();
        return this.state.wordPacks[idx];
      }
    }

    const dto: WordPackDTO = {
      id: crypto.randomUUID(),
      code,
      title: params.title.trim(),
      description: params.description.trim(),
      categoryName: params.categoryName.trim() || 'Personalizado',
      difficulty: params.difficulty,
      isPublic: params.isPublic,
      status: 'approved',
      reportsCount: 0,
      upvotes: 0,
      words: cleanWords,
      authorHandle: params.authorHandle,
      createdAt: new Date().toISOString(),
    };
    this.state.wordPacks.unshift(dto);
    this.schedulePersist();
    return dto;
  }

  async upvoteWordPack(packId: string): Promise<void> {
    await this.init();
    const prisma = isDatabaseHealthy() ? getPrismaClient() : null;
    if (prisma && !packId.startsWith('pack-')) {
      await prisma.wordPack
        .update({ where: { id: packId }, data: { upvotes: { increment: 1 } } })
        .catch(() => {});
      return;
    }
    const found = this.state.wordPacks.find((p) => p.id === packId);
    if (found) {
      found.upvotes += 1;
      this.schedulePersist();
    }
  }

  async deleteWordPack(packId: string, requesterHandle: string): Promise<boolean> {
    await this.init();
    const prisma = isDatabaseHealthy() ? getPrismaClient() : null;
    if (prisma && !packId.startsWith('pack-')) {
      const found = await prisma.wordPack.findUnique({ where: { id: packId } });
      if (!found || found.authorHandle !== requesterHandle) return false;
      await prisma.wordPack.delete({ where: { id: packId } });
      return true;
    }
    const idx = this.state.wordPacks.findIndex(
      (p) => p.id === packId && p.authorHandle === requesterHandle
    );
    if (idx < 0) return false;
    this.state.wordPacks.splice(idx, 1);
    this.schedulePersist();
    return true;
  }

  // Room Templates & Lab Presets
  async listTemplates(requesterHandle?: string): Promise<RoomTemplateDTO[]> {
    await this.init();
    const prisma = isDatabaseHealthy() ? getPrismaClient() : null;
    if (prisma) {
      const rows = await prisma.roomTemplate.findMany({
        where: {
          OR: [{ isPublic: true }, ...(requesterHandle ? [{ authorHandle: requesterHandle }] : [])],
        },
        orderBy: [{ upvotes: 'desc' }, { createdAt: 'desc' }],
        take: 40,
      });
      const dbDtos: RoomTemplateDTO[] = rows.map((r) => ({
        id: r.id,
        code: r.code,
        name: r.name,
        description: r.description,
        isPublic: r.isPublic,
        isLabPreset: r.isLabPreset,
        upvotes: r.upvotes,
        config: r.config as unknown as RoomConfig,
        authorHandle: r.authorHandle,
        createdAt: r.createdAt.toISOString(),
      }));
      return [...createInitialSeedState().templates, ...dbDtos];
    }
    return this.state.templates.filter(
      (t) => t.isPublic || t.authorHandle === requesterHandle
    );
  }

  async saveTemplate(params: {
    authorId: string;
    authorHandle: string;
    name: string;
    description: string;
    isPublic: boolean;
    isLabPreset: boolean;
    config: RoomConfig;
  }): Promise<RoomTemplateDTO> {
    await this.init();
    const code = `MD${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
    const prisma = isDatabaseHealthy() ? getPrismaClient() : null;
    if (prisma) {
      const created = await prisma.roomTemplate.create({
        data: {
          code,
          name: params.name.trim(),
          description: params.description.trim(),
          isPublic: params.isPublic,
          isLabPreset: params.isLabPreset,
          config: params.config as unknown as object,
          authorId: params.authorId,
          authorHandle: params.authorHandle,
        },
      });
      return {
        id: created.id,
        code: created.code,
        name: created.name,
        description: created.description,
        isPublic: created.isPublic,
        isLabPreset: created.isLabPreset,
        upvotes: 0,
        config: params.config,
        authorHandle: created.authorHandle,
        createdAt: created.createdAt.toISOString(),
      };
    }

    const dto: RoomTemplateDTO = {
      id: crypto.randomUUID(),
      code,
      name: params.name.trim(),
      description: params.description.trim(),
      isPublic: params.isPublic,
      isLabPreset: params.isLabPreset,
      upvotes: 0,
      config: params.config,
      authorHandle: params.authorHandle,
      createdAt: new Date().toISOString(),
    };
    this.state.templates.unshift(dto);
    this.schedulePersist();
    return dto;
  }

  // Gallery & Replays
  async saveGalleryDrawing(params: {
    authorHandle: string;
    word: string;
    category: string;
    mode: GameMode;
    strokes: StrokeEvent[];
    isPublic: boolean;
    votes?: Partial<Record<VoteCategory, number>>;
  }): Promise<GalleryDrawingDTO | null> {
    if (!params.strokes.length) return null;
    await this.init();
    const prisma = isDatabaseHealthy() ? getPrismaClient() : null;

    if (prisma) {
      const author = await prisma.player.findUnique({ where: { fullHandle: params.authorHandle } });
      if (author) {
        const created = await prisma.galleryDrawing.create({
          data: {
            authorId: author.id,
            authorHandle: params.authorHandle,
            word: params.word,
            category: params.category,
            mode: params.mode,
            strokes: params.strokes.slice(0, 800) as unknown as object,
            isPublic: params.isPublic,
            votesFunny: params.votes?.funny ?? 0,
            votesPretty: params.votes?.pretty ?? 0,
            votesCreative: params.votes?.creative ?? 0,
            votesHard: params.votes?.hard ?? 0,
            votesBest: params.votes?.best ?? 0,
          },
        });
        return {
          id: created.id,
          authorHandle: created.authorHandle,
          word: created.word,
          category: created.category,
          mode: created.mode as GameMode,
          strokes: params.strokes.slice(0, 800),
          isPublic: created.isPublic,
          votesFunny: created.votesFunny,
          votesPretty: created.votesPretty,
          votesCreative: created.votesCreative,
          votesHard: created.votesHard,
          votesBest: created.votesBest,
          createdAt: created.createdAt.toISOString(),
        };
      }
    }

    const item: StoredGalleryItem = {
      id: crypto.randomUUID(),
      authorHandle: params.authorHandle,
      word: params.word,
      category: params.category,
      mode: params.mode,
      strokes: params.strokes.slice(0, 800),
      isPublic: params.isPublic,
      votesFunny: params.votes?.funny ?? 0,
      votesPretty: params.votes?.pretty ?? 0,
      votesCreative: params.votes?.creative ?? 0,
      votesHard: params.votes?.hard ?? 0,
      votesBest: params.votes?.best ?? 0,
      voters: {},
      createdAt: new Date().toISOString(),
    };
    this.state.gallery.unshift(item);
    this.state.gallery = this.state.gallery.slice(0, 80);
    this.schedulePersist();
    return item;
  }

  async listGallery(): Promise<GalleryDrawingDTO[]> {
    await this.init();
    const prisma = isDatabaseHealthy() ? getPrismaClient() : null;
    if (prisma) {
      const rows = await prisma.galleryDrawing.findMany({
        where: { isPublic: true },
        orderBy: { createdAt: 'desc' },
        take: 36,
      });
      return rows.map((r) => ({
        id: r.id,
        authorHandle: r.authorHandle,
        word: r.word,
        category: r.category,
        mode: r.mode as GameMode,
        strokes: Array.isArray(r.strokes) ? (r.strokes as unknown as StrokeEvent[]) : [],
        previewDataUrl: r.previewDataUrl,
        isPublic: r.isPublic,
        votesFunny: r.votesFunny,
        votesPretty: r.votesPretty,
        votesCreative: r.votesCreative,
        votesHard: r.votesHard,
        votesBest: r.votesBest,
        createdAt: r.createdAt.toISOString(),
      }));
    }
    return this.state.gallery.filter((g) => g.isPublic);
  }

  async voteGalleryDrawing(
    drawingId: string,
    voterHandle: string,
    category: VoteCategory
  ): Promise<GalleryDrawingDTO | null> {
    await this.init();
    const prisma = isDatabaseHealthy() ? getPrismaClient() : null;
    if (prisma) {
      const item = await prisma.galleryDrawing.findUnique({ where: { id: drawingId } });
      if (!item) return null;
      const voters =
        item.voters && typeof item.voters === 'object'
          ? (item.voters as Record<string, VoteCategory[]>)
          : {};
      const existing = voters[voterHandle] ?? [];
      if (existing.includes(category)) {
        return {
          id: item.id,
          authorHandle: item.authorHandle,
          word: item.word,
          category: item.category,
          mode: item.mode as GameMode,
          strokes: Array.isArray(item.strokes) ? (item.strokes as unknown as StrokeEvent[]) : [],
          isPublic: item.isPublic,
          votesFunny: item.votesFunny,
          votesPretty: item.votesPretty,
          votesCreative: item.votesCreative,
          votesHard: item.votesHard,
          votesBest: item.votesBest,
          createdAt: item.createdAt.toISOString(),
        };
      }
      voters[voterHandle] = [...existing, category];
      const updated = await prisma.galleryDrawing.update({
        where: { id: drawingId },
        data: {
          voters: voters as unknown as object,
          ...(category === 'funny' ? { votesFunny: { increment: 1 } } : {}),
          ...(category === 'pretty' ? { votesPretty: { increment: 1 } } : {}),
          ...(category === 'creative' ? { votesCreative: { increment: 1 } } : {}),
          ...(category === 'hard' ? { votesHard: { increment: 1 } } : {}),
          ...(category === 'best' ? { votesBest: { increment: 1 } } : {}),
        },
      });
      return {
        id: updated.id,
        authorHandle: updated.authorHandle,
        word: updated.word,
        category: updated.category,
        mode: updated.mode as GameMode,
        strokes: Array.isArray(updated.strokes) ? (updated.strokes as unknown as StrokeEvent[]) : [],
        isPublic: updated.isPublic,
        votesFunny: updated.votesFunny,
        votesPretty: updated.votesPretty,
        votesCreative: updated.votesCreative,
        votesHard: updated.votesHard,
        votesBest: updated.votesBest,
        createdAt: updated.createdAt.toISOString(),
      };
    }

    const mem = this.state.gallery.find((g) => g.id === drawingId);
    if (!mem) return null;
    const prev = mem.voters[voterHandle] ?? [];
    if (!prev.includes(category)) {
      mem.voters[voterHandle] = [...prev, category];
      if (category === 'funny') mem.votesFunny += 1;
      if (category === 'pretty') mem.votesPretty += 1;
      if (category === 'creative') mem.votesCreative += 1;
      if (category === 'hard') mem.votesHard += 1;
      if (category === 'best') mem.votesBest += 1;
      this.schedulePersist();
    }
    return mem;
  }

  // Social: Friends, Groups, Block/Mute
  async getSocialOverview(
    playerHandle: string,
    onlineLookup: (handle: string) => { isOnline: boolean; currentRoomCode: string | null }
  ): Promise<SocialOverviewDTO> {
    await this.init();
    const prisma = isDatabaseHealthy() ? getPrismaClient() : null;

    if (prisma) {
      const me = await prisma.player.findUnique({
        where: { fullHandle: playerHandle },
        include: {
          sentFriendships: { include: { receiver: true } },
          receivedFriendships: { include: { sender: true } },
        },
      });
      if (!me) {
        return {
          friends: [],
          incomingRequests: [],
          outgoingRequests: [],
          groups: [],
          recentPlayers: [],
          blockedHandles: [],
          mutedHandles: [],
        };
      }
      const friends: SocialOverviewDTO['friends'] = [];
      const incomingRequests: SocialOverviewDTO['incomingRequests'] = [];
      const outgoingRequests: SocialOverviewDTO['outgoingRequests'] = [];

      for (const f of me.sentFriendships) {
        if (f.status === 'accepted') {
          const st = onlineLookup(f.receiver.fullHandle);
          friends.push({
            handle: f.receiver.fullHandle,
            avatarId: f.receiver.avatarId,
            frameId: f.receiver.frameId,
            level: f.receiver.level,
            ...st,
          });
        } else {
          outgoingRequests.push({
            id: f.id,
            handle: f.receiver.fullHandle,
            createdAt: f.createdAt.toISOString(),
          });
        }
      }
      for (const f of me.receivedFriendships) {
        if (f.status === 'accepted') {
          const st = onlineLookup(f.sender.fullHandle);
          friends.push({
            handle: f.sender.fullHandle,
            avatarId: f.sender.avatarId,
            frameId: f.sender.frameId,
            level: f.sender.level,
            ...st,
          });
        } else {
          incomingRequests.push({
            id: f.id,
            handle: f.sender.fullHandle,
            avatarId: f.sender.avatarId,
            createdAt: f.createdAt.toISOString(),
          });
        }
      }

      const allGroups = await prisma.friendGroup.findMany({ take: 50 });
      const myGroups = allGroups
        .map((g) => ({
          id: g.id,
          name: g.name,
          ownerHandle: g.ownerHandle,
          memberHandles: Array.isArray(g.memberHandles) ? (g.memberHandles as string[]) : [],
          inviteCode: g.inviteCode,
        }))
        .filter((g) => g.memberHandles.includes(playerHandle));

      return {
        friends,
        incomingRequests,
        outgoingRequests,
        groups: myGroups,
        recentPlayers: Array.isArray(me.recentPlayers) ? (me.recentPlayers as string[]) : [],
        blockedHandles: Array.isArray(me.blockedHandles) ? (me.blockedHandles as string[]) : [],
        mutedHandles: Array.isArray(me.mutedHandles) ? (me.mutedHandles as string[]) : [],
      };
    }

    const me = Object.values(this.state.players).find((p) => p.fullHandle === playerHandle);
    const friends: SocialOverviewDTO['friends'] = [];
    const incomingRequests: SocialOverviewDTO['incomingRequests'] = [];
    const outgoingRequests: SocialOverviewDTO['outgoingRequests'] = [];

    for (const f of this.state.friendships) {
      if (f.senderHandle === playerHandle) {
        const target = Object.values(this.state.players).find(
          (p) => p.fullHandle === f.receiverHandle
        );
        if (f.status === 'accepted' && target) {
          friends.push({
            handle: target.fullHandle,
            avatarId: target.avatarId,
            frameId: target.frameId,
            level: target.level,
            ...onlineLookup(target.fullHandle),
          });
        } else if (f.status === 'pending') {
          outgoingRequests.push({ id: f.id, handle: f.receiverHandle, createdAt: f.createdAt });
        }
      } else if (f.receiverHandle === playerHandle) {
        const sender = Object.values(this.state.players).find(
          (p) => p.fullHandle === f.senderHandle
        );
        if (f.status === 'accepted' && sender) {
          friends.push({
            handle: sender.fullHandle,
            avatarId: sender.avatarId,
            frameId: sender.frameId,
            level: sender.level,
            ...onlineLookup(sender.fullHandle),
          });
        } else if (f.status === 'pending') {
          incomingRequests.push({
            id: f.id,
            handle: f.senderHandle,
            avatarId: sender?.avatarId || 'pen-nib',
            createdAt: f.createdAt,
          });
        }
      }
    }

    return {
      friends,
      incomingRequests,
      outgoingRequests,
      groups: this.state.groups.filter((g) => g.memberHandles.includes(playerHandle)),
      recentPlayers: me?.recentPlayers ?? [],
      blockedHandles: me?.blockedHandles ?? [],
      mutedHandles: me?.mutedHandles ?? [],
    };
  }

  async sendFriendRequest(senderHandle: string, targetHandle: string): Promise<{ ok: boolean; error?: string }> {
    await this.init();
    if (senderHandle.toLowerCase() === targetHandle.toLowerCase()) {
      return { ok: false, error: 'Você não pode adicionar a si mesmo.' };
    }
    const prisma = isDatabaseHealthy() ? getPrismaClient() : null;
    if (prisma) {
      const sender = await prisma.player.findUnique({ where: { fullHandle: senderHandle } });
      const receiver = await prisma.player.findFirst({
        where: { fullHandle: { equals: targetHandle.trim(), mode: 'insensitive' } },
      });
      if (!sender || !receiver) return { ok: false, error: 'Jogador não encontrado.' };
      const existing = await prisma.friendship.findFirst({
        where: {
          OR: [
            { senderId: sender.id, receiverId: receiver.id },
            { senderId: receiver.id, receiverId: sender.id },
          ],
        },
      });
      if (existing) return { ok: false, error: 'Solicitação ou amizade já existente.' };
      await prisma.friendship.create({
        data: { senderId: sender.id, receiverId: receiver.id, status: 'pending' },
      });
      return { ok: true };
    }

    const receiver = Object.values(this.state.players).find(
      (p) => p.fullHandle.toLowerCase() === targetHandle.trim().toLowerCase()
    );
    if (!receiver) return { ok: false, error: 'Jogador não encontrado.' };
    const exists = this.state.friendships.some(
      (f) =>
        (f.senderHandle === senderHandle && f.receiverHandle === receiver.fullHandle) ||
        (f.senderHandle === receiver.fullHandle && f.receiverHandle === senderHandle)
    );
    if (exists) return { ok: false, error: 'Solicitação ou amizade já existente.' };
    this.state.friendships.push({
      id: crypto.randomUUID(),
      senderHandle,
      receiverHandle: receiver.fullHandle,
      status: 'pending',
      createdAt: new Date().toISOString(),
    });
    this.schedulePersist();
    return { ok: true };
  }

  async respondFriendRequest(requestId: string, receiverHandle: string, accept: boolean): Promise<boolean> {
    await this.init();
    const prisma = isDatabaseHealthy() ? getPrismaClient() : null;
    if (prisma) {
      const req = await prisma.friendship.findUnique({
        where: { id: requestId },
        include: { receiver: true },
      });
      if (!req || req.receiver.fullHandle !== receiverHandle) return false;
      if (accept) {
        await prisma.friendship.update({ where: { id: requestId }, data: { status: 'accepted' } });
      } else {
        await prisma.friendship.delete({ where: { id: requestId } });
      }
      return true;
    }

    const idx = this.state.friendships.findIndex(
      (f) => f.id === requestId && f.receiverHandle === receiverHandle
    );
    if (idx < 0) return false;
    if (accept) this.state.friendships[idx].status = 'accepted';
    else this.state.friendships.splice(idx, 1);
    this.schedulePersist();
    return true;
  }

  async createOrJoinFriendGroup(params: {
    playerHandle: string;
    name?: string;
    inviteCode?: string;
  }): Promise<{ ok: boolean; error?: string }> {
    await this.init();
    const prisma = isDatabaseHealthy() ? getPrismaClient() : null;

    if (params.inviteCode) {
      const code = params.inviteCode.trim().toUpperCase();
      if (prisma) {
        const g = await prisma.friendGroup.findUnique({ where: { inviteCode: code } });
        if (!g) return { ok: false, error: 'Código de grupo não encontrado.' };
        const members = Array.isArray(g.memberHandles) ? (g.memberHandles as string[]) : [];
        if (!members.includes(params.playerHandle)) {
          await prisma.friendGroup.update({
            where: { id: g.id },
            data: { memberHandles: [...members, params.playerHandle] },
          });
        }
        return { ok: true };
      }
      const g = this.state.groups.find((x) => x.inviteCode === code);
      if (!g) return { ok: false, error: 'Código de grupo não encontrado.' };
      if (!g.memberHandles.includes(params.playerHandle)) {
        g.memberHandles.push(params.playerHandle);
        this.schedulePersist();
      }
      return { ok: true };
    }

    const groupName = (params.name || '').trim();
    if (groupName.length < 2) return { ok: false, error: 'Informe um nome para o grupo.' };
    const inviteCode = `GP${crypto.randomBytes(2).toString('hex').toUpperCase()}`;

    if (prisma) {
      await prisma.friendGroup.create({
        data: {
          name: groupName,
          ownerHandle: params.playerHandle,
          memberHandles: [params.playerHandle],
          inviteCode,
        },
      });
      return { ok: true };
    }
    this.state.groups.push({
      id: crypto.randomUUID(),
      name: groupName,
      ownerHandle: params.playerHandle,
      memberHandles: [params.playerHandle],
      inviteCode,
      createdAt: new Date().toISOString(),
    });
    this.schedulePersist();
    return { ok: true };
  }

  async togglePrivacyRelation(
    playerHandle: string,
    targetHandle: string,
    kind: 'block' | 'mute'
  ): Promise<{ blockedHandles: string[]; mutedHandles: string[] }> {
    await this.init();
    const prisma = isDatabaseHealthy() ? getPrismaClient() : null;
    if (prisma) {
      const me = await prisma.player.findUnique({ where: { fullHandle: playerHandle } });
      if (!me) return { blockedHandles: [], mutedHandles: [] };
      const list = new Set(
        Array.isArray(kind === 'block' ? me.blockedHandles : me.mutedHandles)
          ? ((kind === 'block' ? me.blockedHandles : me.mutedHandles) as string[])
          : []
      );
      if (list.has(targetHandle)) list.delete(targetHandle);
      else list.add(targetHandle);
      const updated = await prisma.player.update({
        where: { id: me.id },
        data:
          kind === 'block'
            ? { blockedHandles: [...list] }
            : { mutedHandles: [...list] },
      });
      return {
        blockedHandles: updated.blockedHandles as string[],
        mutedHandles: updated.mutedHandles as string[],
      };
    }

    const me = Object.values(this.state.players).find((p) => p.fullHandle === playerHandle);
    if (!me) return { blockedHandles: [], mutedHandles: [] };
    const arr = kind === 'block' ? me.blockedHandles : me.mutedHandles;
    const idx = arr.indexOf(targetHandle);
    if (idx >= 0) arr.splice(idx, 1);
    else arr.push(targetHandle);
    this.schedulePersist();
    return { blockedHandles: me.blockedHandles, mutedHandles: me.mutedHandles };
  }

  async createModerationReport(params: {
    reporterHandle: string;
    targetType: 'player' | 'message' | 'word_pack' | 'word';
    targetId: string;
    reason: string;
    roomCode?: string;
    details?: string;
  }): Promise<void> {
    await this.init();
    const prisma = isDatabaseHealthy() ? getPrismaClient() : null;
    if (prisma) {
      await prisma.moderationReport.create({
        data: {
          reporterHandle: params.reporterHandle,
          targetType: params.targetType,
          targetId: params.targetId,
          reason: params.reason,
          roomCode: params.roomCode,
          details: params.details ?? '',
        },
      });
      if (params.targetType === 'word_pack' && !params.targetId.startsWith('pack-')) {
        const pack = await prisma.wordPack.findUnique({ where: { id: params.targetId } });
        if (pack) {
          const nextCount = pack.reportsCount + 1;
          await prisma.wordPack.update({
            where: { id: pack.id },
            data: {
              reportsCount: nextCount,
              status: nextCount >= 3 ? 'hidden' : 'flagged',
            },
          });
        }
      }
      return;
    }

    this.state.reports.unshift({
      id: crypto.randomUUID(),
      reporterHandle: params.reporterHandle,
      targetType: params.targetType,
      targetId: params.targetId,
      reason: params.reason,
      roomCode: params.roomCode,
      details: params.details ?? '',
      createdAt: new Date().toISOString(),
    });
    if (params.targetType === 'word_pack') {
      const pack = this.state.wordPacks.find((p) => p.id === params.targetId);
      if (pack) {
        pack.reportsCount += 1;
        pack.status = pack.reportsCount >= 3 ? 'hidden' : 'flagged';
      }
    }
    this.schedulePersist();
  }
}

export const repository = new GameRepository();
