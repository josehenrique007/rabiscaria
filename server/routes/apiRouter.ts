import { Router, type Request, type Response } from 'express';
import { metric } from '@vercel/functions';
import { repository } from '../storage/repository.js';
import { roomManager } from '../services/roomManager.js';
import { getWordOfTheDay } from '../../shared/wordBank.js';
import { buildMaskedWord, validateGuess } from '../services/wordValidator.js';
import type { LiveEventDTO, VoteCategory } from '../../shared/types.js';
import { DEFAULT_ROOM_CONFIG } from '../../shared/constants.js';

function extractToken(req: Request): string | null {
  const auth = req.headers.authorization;
  if (auth && auth.startsWith('Bearer ')) {
    return auth.slice(7).trim();
  }
  const headerToken = req.headers['x-guest-token'];
  if (typeof headerToken === 'string') return headerToken.trim();
  return null;
}

export const apiRouter = Router();

apiRouter.get('/health', async (_req: Request, res: Response) => {
  await repository.init();
  res.json({
    ok: true,
    service: 'rabiscaria-multiplayer',
    storage: repository.getStorageBackendName(),
    publicRoomsCount: roomManager.listPublicRooms().length,
    serverNow: Date.now(),
  });
});

apiRouter.get('/auth/check', async (req: Request, res: Response) => {
  const name = String(req.query.name || '');
  const tag = String(req.query.tag || '');
  const token = extractToken(req) ?? undefined;
  const result = await repository.checkHandleAvailability(name, tag, token);
  res.json(result);
});

apiRouter.post('/auth/guest', async (req: Request, res: Response) => {
  const startedAt = performance.now();
  try {
    const existingToken = extractToken(req) ?? req.body?.token;
    if (existingToken) {
      const current = await repository.authenticateToken(existingToken);
      if (current) {
        const st = roomManager.getOnlineStatus(current.fullHandle);
        const changingIdentity =
          req.body?.displayName &&
          req.body?.tag &&
          `${req.body.displayName}#${String(req.body.tag).replace(/^#/, '')}`.toLowerCase() !==
            current.fullHandle.toLowerCase();
        if (st.currentRoomCode && changingIdentity) {
          res.status(400).json({
            ok: false,
            error: 'Saia da sala atual antes de alterar seu nome ou número de identificação.',
          });
          return;
        }
      }
    }

    const result = await repository.registerOrUpdateGuest({
      displayName: String(req.body?.displayName || ''),
      tag: String(req.body?.tag || ''),
      avatarId: req.body?.avatarId,
      frameId: req.body?.frameId,
      titleId: req.body?.titleId,
      existingToken,
    });

    if (!result.ok) {
      metric('auth.guest_registered', 1, { outcome: 'conflict' });
      res.status(409).json(result);
      return;
    }

    metric('auth.guest_registered', 1, { outcome: 'success' });
    res.json(result);
  } finally {
    metric('auth.duration_ms', Math.round(performance.now() - startedAt));
  }
});

apiRouter.get('/auth/me', async (req: Request, res: Response) => {
  const token = extractToken(req);
  const profile = await repository.authenticateToken(token);
  if (!profile) {
    res.status(401).json({ ok: false, error: 'Sessão não encontrada.' });
    return;
  }
  res.json({ ok: true, profile });
});

apiRouter.get('/profile/:handle', async (req: Request, res: Response) => {
  const handle = decodeURIComponent(String(req.params.handle || ''));
  const profile = await repository.getPublicProfileByHandle(handle);
  if (!profile) {
    res.status(404).json({ ok: false, error: 'Perfil não encontrado.' });
    return;
  }
  const status = roomManager.getOnlineStatus(profile.fullHandle);
  res.json({ ok: true, profile, ...status });
});

apiRouter.get('/rooms', (_req: Request, res: Response) => {
  res.json({ ok: true, rooms: roomManager.listPublicRooms() });
});

apiRouter.get('/rankings', async (req: Request, res: Response) => {
  const rawPeriod = String(req.query.period || 'alltime');
  const period =
    rawPeriod === 'weekly' || rawPeriod === 'monthly' ? rawPeriod : 'alltime';
  const rankings = await repository.getRankings(period);
  res.json({ ok: true, period, rankings });
});

apiRouter.get('/events', (_req: Request, res: Response) => {
  const now = new Date();
  const wordOfDay = getWordOfTheDay(now);
  const endOfDay = new Date(now);
  endOfDay.setUTCHours(23, 59, 59, 999);

  const endOfWeek = new Date(now.getTime() + 5 * 24 * 3600 * 1000);
  const endOfSeason = new Date(now.getTime() + 21 * 24 * 3600 * 1000);

  const wotdChars = [...wordOfDay.term];
  const wotdLetterIndices = wotdChars
    .map((c, idx) => (c !== ' ' && c !== '-' ? idx : -1))
    .filter((idx) => idx >= 0);
  const wotdRevealed = new Set<number>();
  if (wotdLetterIndices.length >= 2) {
    wotdRevealed.add(wotdLetterIndices[0]);
  }
  if (wotdLetterIndices.length >= 6) {
    wotdRevealed.add(wotdLetterIndices[wotdLetterIndices.length - 1]);
  }
  const wotdMasked = buildMaskedWord(wordOfDay.term, wotdRevealed, true).masked;

  const events: LiveEventDTO[] = [
    {
      id: 'evt-word-of-the-day',
      kind: 'word_of_the_day',
      title: 'Palavra Secreta do Dia',
      subtitle: `Categoria: ${wordOfDay.category}`,
      description:
        'Descubra a palavra diária do ateliê a partir das letras reveladas e receba +120 XP e +150 pts no ranking!',
      rewardXp: 120,
      rewardCosmetic: 'Selo de Evento',
      startsAt: now.toISOString(),
      endsAt: endOfDay.toISOString(),
      wordOfTheDayHint: wotdMasked,
      wordOfTheDayLength: wordOfDay.term.replace(/\s+/g, '').length,
    },
    {
      id: 'evt-daily-blitz',
      kind: 'daily_challenge',
      title: 'Desafio Diário: Nanquim Relâmpago',
      subtitle: 'Rodadas de 30s • Brasil & Comidas',
      description:
        'Crie uma sala oficial do Desafio Diário com tempo curto e conquiste XP extra ao completar a partida.',
      rewardXp: 140,
      startsAt: now.toISOString(),
      endsAt: endOfDay.toISOString(),
      presetConfig: {
        ...DEFAULT_ROOM_CONFIG,
        roomName: 'Desafio Diário • Relâmpago',
        mode: 'lightning',
        roundDurationSec: 30,
        categories: ['Brasil', 'Comidas'],
      },
    },
    {
      id: 'evt-weekly-cup',
      kind: 'weekly_tournament',
      title: 'Torneio Semanal: Palavra Proibida',
      subtitle: 'Restrições sorteadas • Pontuação 1.25x',
      description:
        'Partidas com ferramentas restritas que valem destaque na tabela semanal do Rabiscaria.',
      rewardXp: 220,
      rewardCosmetic: 'Moldura Folha de Ouro (Nível 6)',
      startsAt: now.toISOString(),
      endsAt: endOfWeek.toISOString(),
      presetConfig: {
        ...DEFAULT_ROOM_CONFIG,
        roomName: 'Torneio Palavra Proibida',
        mode: 'forbidden_word',
        totalRounds: 5,
        baseGuessPoints: 130,
      },
    },
    {
      id: 'evt-team-clash',
      kind: 'team_clash',
      title: 'Duelo de Equipes: Coral vs Turquesa',
      subtitle: 'Competição coletiva • 6 rodadas',
      description:
        'Reúna seu grupo permanente de amigos e dispute a hegemonia das equipes.',
      rewardXp: 180,
      startsAt: now.toISOString(),
      endsAt: endOfSeason.toISOString(),
      presetConfig: {
        ...DEFAULT_ROOM_CONFIG,
        roomName: 'Arena Coral vs Turquesa',
        mode: 'teams',
        roundsPerTeam: 3,
        totalRounds: 6,
      },
    },
  ];

  res.json({ ok: true, events });
});

apiRouter.post('/events/word-of-the-day', async (req: Request, res: Response) => {
  const token = extractToken(req);
  const profile = await repository.authenticateToken(token);
  if (!profile) {
    res.status(401).json({ ok: false, error: 'Identifique-se para participar do desafio.' });
    return;
  }

  const guess = String(req.body?.guess || '');
  const now = new Date();
  const dayKey = `${now.getUTCFullYear()}-${now.getUTCMonth() + 1}-${now.getUTCDate()}`;
  const word = getWordOfTheDay(now);
  const outcome = validateGuess(guess, word);

  if (outcome === 'exact') {
    const claim = await repository.claimWordOfTheDay(profile.fullHandle, dayKey);
    const updatedProfile = await repository.authenticateToken(token);
    metric('events.word_of_day_attempt', 1, { outcome: 'correct' });
    res.json({
      ok: true,
      correct: true,
      word: word.term,
      alreadyClaimed: claim.alreadyClaimed,
      xpAwarded: claim.xpAwarded,
      profile: updatedProfile,
    });
    return;
  }

  metric('events.word_of_day_attempt', 1, { outcome: 'wrong' });
  res.json({
    ok: true,
    correct: false,
    close: outcome === 'close',
    message:
      outcome === 'close'
        ? 'Quase lá! Você está a uma letra da resposta.'
        : 'Ainda não é essa palavra. Tente novamente!',
  });
});

// Word Packs
apiRouter.get('/word-packs', async (req: Request, res: Response) => {
  const profile = await repository.authenticateToken(extractToken(req));
  const packs = await repository.listWordPacks(profile?.fullHandle);
  res.json({ ok: true, packs });
});

apiRouter.post('/word-packs', async (req: Request, res: Response) => {
  const profile = await repository.authenticateToken(extractToken(req));
  if (!profile) {
    res.status(401).json({ ok: false, error: 'Sessão obrigatória.' });
    return;
  }
  const title = String(req.body?.title || '').trim();
  const words = Array.isArray(req.body?.words) ? req.body.words : [];
  if (title.length < 2 || words.length === 0) {
    res.status(400).json({ ok: false, error: 'Informe um título e ao menos 1 palavra válida.' });
    return;
  }
  const pack = await repository.saveWordPack({
    authorId: profile.id,
    authorHandle: profile.fullHandle,
    id: req.body?.id,
    title,
    description: String(req.body?.description || ''),
    categoryName: String(req.body?.categoryName || title),
    difficulty: String(req.body?.difficulty || 'mixed'),
    isPublic: Boolean(req.body?.isPublic ?? true),
    words,
  });
  metric('word_packs.saved', 1, { visibility: pack.isPublic ? 'public' : 'private' });
  res.json({ ok: true, pack });
});

apiRouter.post('/word-packs/:id/upvote', async (req: Request, res: Response) => {
  await repository.upvoteWordPack(String(req.params.id));
  res.json({ ok: true });
});

apiRouter.delete('/word-packs/:id', async (req: Request, res: Response) => {
  const profile = await repository.authenticateToken(extractToken(req));
  if (!profile) {
    res.status(401).json({ ok: false, error: 'Não autorizado.' });
    return;
  }
  const deleted = await repository.deleteWordPack(String(req.params.id), profile.fullHandle);
  res.json({ ok: deleted });
});

// Room Templates & Lab Presets
apiRouter.get('/templates', async (req: Request, res: Response) => {
  const profile = await repository.authenticateToken(extractToken(req));
  const templates = await repository.listTemplates(profile?.fullHandle);
  res.json({ ok: true, templates });
});

apiRouter.post('/templates', async (req: Request, res: Response) => {
  const profile = await repository.authenticateToken(extractToken(req));
  if (!profile) {
    res.status(401).json({ ok: false, error: 'Sessão obrigatória.' });
    return;
  }
  const name = String(req.body?.name || '').trim();
  if (!name || !req.body?.config) {
    res.status(400).json({ ok: false, error: 'Informe nome e configuração do modelo.' });
    return;
  }
  const template = await repository.saveTemplate({
    authorId: profile.id,
    authorHandle: profile.fullHandle,
    name,
    description: String(req.body?.description || ''),
    isPublic: Boolean(req.body?.isPublic),
    isLabPreset: Boolean(req.body?.isLabPreset),
    config: req.body.config,
  });
  res.json({ ok: true, template });
});

// Gallery
apiRouter.get('/gallery', async (_req: Request, res: Response) => {
  const drawings = await repository.listGallery();
  res.json({ ok: true, drawings });
});

apiRouter.post('/gallery/:id/vote', async (req: Request, res: Response) => {
  const profile = await repository.authenticateToken(extractToken(req));
  if (!profile) {
    res.status(401).json({ ok: false, error: 'Identifique-se para votar.' });
    return;
  }
  const cat = String(req.body?.category || 'creative') as VoteCategory;
  const allowed: VoteCategory[] = ['funny', 'pretty', 'creative', 'hard', 'best'];
  if (!allowed.includes(cat)) {
    res.status(400).json({ ok: false, error: 'Categoria de voto inválida.' });
    return;
  }
  const updated = await repository.voteGalleryDrawing(
    String(req.params.id),
    profile.fullHandle,
    cat
  );
  res.json({ ok: Boolean(updated), drawing: updated });
});

// Social
apiRouter.get('/social', async (req: Request, res: Response) => {
  const profile = await repository.authenticateToken(extractToken(req));
  if (!profile) {
    res.status(401).json({ ok: false, error: 'Sessão obrigatória.' });
    return;
  }
  const overview = await repository.getSocialOverview(profile.fullHandle, (h) =>
    roomManager.getOnlineStatus(h)
  );
  res.json({ ok: true, social: overview });
});

apiRouter.post('/social/friends/request', async (req: Request, res: Response) => {
  const profile = await repository.authenticateToken(extractToken(req));
  if (!profile) {
    res.status(401).json({ ok: false, error: 'Sessão obrigatória.' });
    return;
  }
  const out = await repository.sendFriendRequest(
    profile.fullHandle,
    String(req.body?.targetHandle || '')
  );
  res.status(out.ok ? 200 : 400).json(out);
});

apiRouter.post('/social/friends/respond', async (req: Request, res: Response) => {
  const profile = await repository.authenticateToken(extractToken(req));
  if (!profile) {
    res.status(401).json({ ok: false, error: 'Sessão obrigatória.' });
    return;
  }
  const ok = await repository.respondFriendRequest(
    String(req.body?.requestId || ''),
    profile.fullHandle,
    Boolean(req.body?.accept)
  );
  res.json({ ok });
});

apiRouter.post('/social/groups', async (req: Request, res: Response) => {
  const profile = await repository.authenticateToken(extractToken(req));
  if (!profile) {
    res.status(401).json({ ok: false, error: 'Sessão obrigatória.' });
    return;
  }
  const out = await repository.createOrJoinFriendGroup({
    playerHandle: profile.fullHandle,
    name: req.body?.name,
    inviteCode: req.body?.inviteCode,
  });
  res.status(out.ok ? 200 : 400).json(out);
});

apiRouter.post('/social/privacy', async (req: Request, res: Response) => {
  const profile = await repository.authenticateToken(extractToken(req));
  if (!profile) {
    res.status(401).json({ ok: false, error: 'Sessão obrigatória.' });
    return;
  }
  const kind = req.body?.kind === 'block' ? 'block' : 'mute';
  const result = await repository.togglePrivacyRelation(
    profile.fullHandle,
    String(req.body?.targetHandle || ''),
    kind
  );
  res.json({ ok: true, ...result });
});

apiRouter.post('/moderation/report', async (req: Request, res: Response) => {
  const profile = await repository.authenticateToken(extractToken(req));
  if (!profile) {
    res.status(401).json({ ok: false, error: 'Sessão obrigatória.' });
    return;
  }
  await repository.createModerationReport({
    reporterHandle: profile.fullHandle,
    targetType: req.body?.targetType || 'player',
    targetId: String(req.body?.targetId || ''),
    reason: String(req.body?.reason || 'Conduta inadequada'),
    roomCode: req.body?.roomCode,
    details: String(req.body?.details || ''),
  });
  res.json({ ok: true });
});
