import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { AddressInfo } from 'node:net';
import { io as createClient, type Socket as ClientSocket } from 'socket.io-client';
import { createRabiscariaServer } from '../server/index.js';
import { normalizeAnswer, validateGuess } from '../server/services/wordValidator.js';
import { BUILTIN_WORDS, OFFICIAL_CATEGORIES } from '../shared/wordBank.js';
import {
  SEEDED_BRASILIDADES_WORDS,
  SEEDED_FANTASIA_WORDS,
} from '../shared/words/seededPacks.js';
import type { ChatMessage, RoomStateDTO, WordEntry } from '../shared/types.js';

// Nomes únicos por execução: os perfis ficam gravados no banco
const RUN = Math.random().toString(36).replace(/[^a-z]/g, '').slice(0, 4);

describe('Rabiscaria — Multiplayer, PostgreSQL & Game Mechanics Integration', () => {
  let baseUrl = '';
  let closeServer: () => Promise<void>;
  const clients: ClientSocket[] = [];

  beforeAll(async () => {
    const { httpServer } = createRabiscariaServer({ serveStaticDist: false });
    await new Promise<void>((resolve) => {
      httpServer.listen(0, '127.0.0.1', () => resolve());
    });
    const addr = httpServer.address() as AddressInfo;
    baseUrl = `http://127.0.0.1:${addr.port}`;
    closeServer = () =>
      new Promise<void>((resolve) => {
        for (const c of clients) c.disconnect();
        httpServer.close(() => resolve());
      });
  });

  afterAll(async () => {
    await closeServer();
  });

  function connectSocket(): Promise<ClientSocket> {
    return new Promise((resolve, reject) => {
      const sock = createClient(baseUrl, {
        path: '/api/server/socket.io',
        transports: ['websocket'],
        forceNew: true,
      });
      clients.push(sock);
      sock.once('connect', () => resolve(sock));
      sock.once('connect_error', (err) => reject(err));
    });
  }

  function emitWithAck<T>(socket: ClientSocket, event: string, payload: unknown): Promise<T> {
    return new Promise((resolve) => {
      socket.emit(event, payload, (res: T) => resolve(res));
    });
  }

  it('guarantees at least 75 unique words in every single word group and seeded pack', () => {
    const thematicCategories = OFFICIAL_CATEGORIES.filter((c) => c !== 'Misturado');
    expect(thematicCategories.length).toBe(24);

    for (const cat of thematicCategories) {
      const wordsInCat = BUILTIN_WORDS.filter((w) => w.category === cat);
      const uniqueNormalized = new Set(wordsInCat.map((w) => normalizeAnswer(w.term)));
      expect(wordsInCat.length, `Categoria "${cat}" deve ter >= 75 palavras`).toBeGreaterThanOrEqual(75);
      expect(uniqueNormalized.size, `Categoria "${cat}" não deve ter duplicatas`).toBeGreaterThanOrEqual(75);
    }

    expect(SEEDED_BRASILIDADES_WORDS.length).toBeGreaterThanOrEqual(75);
    expect(SEEDED_FANTASIA_WORDS.length).toBeGreaterThanOrEqual(75);

    // Ensure phrase hints are completely removed across all built-in and seeded words
    expect(BUILTIN_WORDS.every((w) => (w.hints ?? []).length === 0)).toBe(true);
    expect(SEEDED_BRASILIDADES_WORDS.every((w) => (w.hints ?? []).length === 0)).toBe(true);
    expect(SEEDED_FANTASIA_WORDS.every((w) => (w.hints ?? []).length === 0)).toBe(true);
  });

  it('enforces strict exact-word scoring while classifying near-misses as private close (QUASE) and unrelated words as wrong', () => {
    const pokemonWord: WordEntry = {
      term: 'Pokémon',
      category: 'Jogos',
      difficulty: 'medium',
      synonyms: ['pikachu'], // Even if present, must NOT be accepted
    };
    expect(validateGuess('pokemon', pokemonWord)).toBe('exact');
    expect(validateGuess('Pokémon', pokemonWord)).toBe('exact');
    expect(validateGuess('POKEMON', pokemonWord)).toBe('exact');
    expect(validateGuess('pukemon', pokemonWord)).toBe('close');
    expect(validateGuess('pokemons', pokemonWord)).toBe('close');
    expect(validateGuess('pokémons', pokemonWord)).toBe('close');
    expect(validateGuess('pukemons', pokemonWord)).toBe('close');
    expect(validateGuess('pikachu', pokemonWord)).toBe('wrong');
    expect(validateGuess('charizard', pokemonWord)).toBe('wrong');

    const umbrella: WordEntry = {
      term: 'Guarda-chuva',
      category: 'Objetos',
      difficulty: 'easy',
      synonyms: ['sombrinha'],
    };
    expect(validateGuess('GUARDA-CHUVA', umbrella)).toBe('exact');
    expect(validateGuess('guarda chuva', umbrella)).toBe('exact');
    expect(validateGuess('guardachuva', umbrella)).toBe('close');
    expect(validateGuess('guarda-chuvas', umbrella)).toBe('close');
    expect(validateGuess('sombrinha', umbrella)).toBe('wrong');

    const shortWord: WordEntry = {
      term: 'Boi',
      category: 'Animais',
      difficulty: 'easy',
    };
    expect(validateGuess('oi', shortWord)).toBe('wrong');
  });

  it('registers unique Nome#001 identities, prevents hijacking, and persists to database', async () => {
    const r1 = await fetch(`${baseUrl}/api/auth/guest`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ displayName: `José${RUN}`, tag: '001', avatarId: 'pen-nib' }),
    });
    const d1 = await r1.json();
    expect(r1.status).toBe(200);
    expect(d1.ok).toBe(true);
    expect(d1.profile.fullHandle).toBe(`José${RUN}#001`);
    expect(d1.token).toMatch(/^rbs_/);

    // Duplicate handle without token must be rejected with 409 and suggested tag
    const rDup = await fetch(`${baseUrl}/api/auth/guest`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ displayName: `jose${RUN}`, tag: '001' }),
    });
    const dDup = await rDup.json();
    expect(rDup.status).toBe(409);
    expect(dDup.ok).toBe(false);
    expect(dDup.suggestedTag).toBe('#002');
  });

  it('lists public rooms, hides private rooms, isolates secret words, syncs strokes, scores guesses, and saves match results', async () => {
    // Register two real players
    const p1Res = await fetch(`${baseUrl}/api/auth/guest`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ displayName: `Ana${RUN}`, tag: '101', avatarId: 'brush-fox' }),
    }).then((r) => r.json());

    const p2Res = await fetch(`${baseUrl}/api/auth/guest`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ displayName: `Bruno${RUN}`, tag: '202', avatarId: 'ink-cat' }),
    }).then((r) => r.json());

    const s1 = await connectSocket();
    const s2 = await connectSocket();

    await emitWithAck(s1, 'auth:identify', { token: p1Res.token });
    await emitWithAck(s2, 'auth:identify', { token: p2Res.token });

    // 1. Verify private room does NOT appear in public list
    const privCreated = await emitWithAck<{ ok: boolean; room: RoomStateDTO }>(s1, 'room:create', {
      token: p1Res.token,
      config: { roomName: 'Sala Secreta', isPublic: false },
    });
    expect(privCreated.ok).toBe(true);
    const publicList1 = await fetch(`${baseUrl}/api/rooms`).then((r) => r.json());
    expect(publicList1.rooms.some((r: { code: string }) => r.code === privCreated.room.code)).toBe(
      false
    );
    await emitWithAck(s1, 'room:leave', {});

    // 2. Create a public 1-round room and have Player 2 join
    const pubCreated = await emitWithAck<{ ok: boolean; room: RoomStateDTO }>(s1, 'room:create', {
      token: p1Res.token,
      config: {
        roomName: 'Arena Oficial de Teste',
        isPublic: true,
        totalRounds: 1,
        roundDurationSec: 45,
        intermissionSec: 3,
        categories: ['Animais'],
      },
    });
    expect(pubCreated.ok).toBe(true);
    const roomCode = pubCreated.room.code;

    const publicList2 = await fetch(`${baseUrl}/api/rooms`).then((r) => r.json());
    expect(publicList2.rooms.some((r: { code: string }) => r.code === roomCode)).toBe(true);

    const joinRes = await emitWithAck<{ ok: boolean; room: RoomStateDTO }>(s2, 'room:join', {
      token: p2Res.token,
      code: roomCode,
    });
    expect(joinRes.ok).toBe(true);
    expect(joinRes.room.participants.length).toBe(2);

    // Prepare listeners for private word choices on drawer (Ana#101) and make sure Bruno#202 NEVER receives it
    let anaChoices: Array<{ term: string }> = [];
    let brunoLeakedChoices = false;
    s1.on('round:word_choices', (d: { choices: Array<{ term: string }> }) => {
      anaChoices = d.choices;
    });
    s2.on('round:word_choices', () => {
      brunoLeakedChoices = true;
    });

    let latestBrunoState: RoomStateDTO | null = null;
    s2.on('room:state', (st: RoomStateDTO) => {
      latestBrunoState = st;
    });

    // 3. Admin starts match
    const startRes = await emitWithAck<{ ok: boolean }>(s1, 'room:admin_action', {
      action: 'start_match',
    });
    expect(startRes.ok).toBe(true);

    await new Promise((r) => setTimeout(r, 120));
    expect(anaChoices.length).toBeGreaterThanOrEqual(2);
    expect(brunoLeakedChoices).toBe(false);

    const secretTerm = anaChoices[0].term;
    let anaReceivedSecret = '';
    let brunoLeakedSecret = false;
    s1.on('round:secret_word', (d: { word: string }) => {
      anaReceivedSecret = d.word;
    });
    s2.on('round:secret_word', () => {
      brunoLeakedSecret = true;
    });

    // Drawer chooses word #0
    s1.emit('round:choose_word', { index: 0 });
    await new Promise((r) => setTimeout(r, 120));

    expect(anaReceivedSecret).toBe(secretTerm);
    expect(brunoLeakedSecret).toBe(false);
    expect(latestBrunoState).not.toBeNull();
    // Ensure public room state sent to guesser does NOT expose the secret word!
    expect(JSON.stringify(latestBrunoState)).not.toContain(`"${secretTerm}"`);
    expect(latestBrunoState!.round?.maskedWord).toContain('_');
    expect(latestBrunoState!.round?.hints).toEqual([]);
    expect(latestBrunoState!.round?.endsAt).toBeGreaterThan(latestBrunoState!.round!.startedAt);

    // Triggering a hint must only reveal a letter in maskedWord and NEVER add a phrase hint
    const maskBeforeHint = latestBrunoState!.round!.maskedWord;
    s1.emit('round:request_drawer_hint');
    await new Promise((r) => setTimeout(r, 120));
    expect(latestBrunoState!.round?.hints).toEqual([]);
    expect(latestBrunoState!.round?.maskedWord).not.toBe(maskBeforeHint);

    // 4. Real-time stroke synchronization from drawer to guesser
    const receivedStrokesOnBruno: unknown[] = [];
    s2.on('canvas:stroke_committed', (payload: { stroke: unknown }) => {
      receivedStrokesOnBruno.push(payload.stroke);
    });

    s1.emit('canvas:stroke_commit', {
      stroke: {
        id: 'stroke-test-1',
        authorHandle: `Ana${RUN}#101`,
        tool: 'pencil',
        color: '#E04F33',
        size: 8,
        opacity: 1,
        points: [
          { x: 120, y: 150 },
          { x: 320, y: 360 },
        ],
        timestampOffsetMs: 90,
      },
    });
    await new Promise((r) => setTimeout(r, 120));
    expect(receivedStrokesOnBruno.length).toBe(1);

    // 5. Drawer attempting to send the secret word in chat must be blocked
    const leakAttempt = await emitWithAck<{ ok: boolean }>(s1, 'chat:send', {
      text: secretTerm,
    });
    expect(leakAttempt.ok).toBe(false);

    // 6. Near-miss ("QUASE") must be hidden from other players, shown privately to guesser, and award 0 points
    const normalizedGuess = secretTerm
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase();
    const nearMissText = `${normalizedGuess}x`;

    const anaChatMessages: ChatMessage[] = [];
    let anaReceivedPrivateClose = false;
    let brunoPrivateClosePayload: { guess?: string; label?: string; text: string } | null = null;

    s1.on('chat:message', (m: ChatMessage) => {
      anaChatMessages.push(m);
    });
    s1.on('chat:private_close_guess', () => {
      anaReceivedPrivateClose = true;
    });
    s2.on('chat:private_close_guess', (d: { guess?: string; label?: string; text: string }) => {
      brunoPrivateClosePayload = d;
    });

    const closeRes = await emitWithAck<{ ok: boolean; close?: boolean; correct?: boolean }>(
      s2,
      'chat:send',
      { text: nearMissText }
    );
    await new Promise((r) => setTimeout(r, 120));

    expect(closeRes.ok).toBe(true);
    expect(closeRes.close).toBe(true);
    expect(closeRes.correct).toBeUndefined();
    expect(brunoPrivateClosePayload).not.toBeNull();
    expect(brunoPrivateClosePayload!.label).toBe('QUASE');
    expect(brunoPrivateClosePayload!.guess).toBe(nearMissText);
    expect(anaReceivedPrivateClose).toBe(false);
    expect(anaChatMessages.some((m) => m.text.includes(nearMissText))).toBe(false);
    expect(latestBrunoState!.messages.some((m) => m.text.includes(nearMissText))).toBe(false);
    expect(
      latestBrunoState!.participants.find((p) => p.handle === `Bruno${RUN}#202`)?.score
    ).toBe(0);

    // 7. Guesser submits the exact word (case-insensitive & accent-insensitive)
    const guessRes = await emitWithAck<{ ok: boolean; correct?: boolean }>(s2, 'chat:send', {
      text: normalizedGuess,
    });
    expect(guessRes.ok).toBe(true);
    expect(guessRes.correct).toBe(true);

    await new Promise((r) => setTimeout(r, 150));
    const brunoPart = latestBrunoState!.participants.find((p) => p.handle === `Bruno${RUN}#202`);
    const anaPart = latestBrunoState!.participants.find((p) => p.handle === `Ana${RUN}#101`);
    expect(brunoPart!.score).toBeGreaterThan(100);
    expect(anaPart!.score).toBeGreaterThan(0);

    // Since all guessers guessed in a 1-round match, wait for intermission (3-4s) so match completes & persists!
    await new Promise((r) => setTimeout(r, 4300));
    expect(latestBrunoState!.status).toBe('match_end');

    // Verify persistent profile XP, stats, achievements, AND verify drawings are NOT saved (no gallery, strokes wiped)!
    const brunoProfile = await fetch(`${baseUrl}/api/profile/${encodeURIComponent(`Bruno${RUN}#202`)}`).then(
      (r) => r.json()
    );
    expect(brunoProfile.ok).toBe(true);
    expect(brunoProfile.profile.wordsGuessed).toBeGreaterThanOrEqual(1);
    expect(brunoProfile.profile.xp).toBeGreaterThan(0);
    expect(brunoProfile.profile.achievements).toContain('first_guess');

    expect(latestBrunoState!.strokes).toEqual([]);
    expect((latestBrunoState as unknown as Record<string, unknown>).roundHistory).toBeUndefined();
    const galleryRes = await fetch(`${baseUrl}/api/gallery`);
    expect(galleryRes.status).toBe(404);
  }, 15000);

  it('transfers room administration automatically when the host leaves and supports reconnection', async () => {
    const h1 = await fetch(`${baseUrl}/api/auth/guest`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ displayName: `Host${RUN}`, tag: '301' }),
    }).then((r) => r.json());

    const h2 = await fetch(`${baseUrl}/api/auth/guest`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ displayName: `Vice${RUN}`, tag: '302' }),
    }).then((r) => r.json());

    const c1 = await connectSocket();
    const c2 = await connectSocket();
    await emitWithAck(c1, 'auth:identify', { token: h1.token });
    await emitWithAck(c2, 'auth:identify', { token: h2.token });

    const created = await emitWithAck<{ ok: boolean; room: RoomStateDTO }>(c1, 'room:create', {
      token: h1.token,
      config: { roomName: 'Teste Admin', isPublic: true },
    });
    const code = created.room.code;

    await emitWithAck(c2, 'room:join', { token: h2.token, code });

    let latestState: RoomStateDTO | null = null;
    c2.on('room:state', (st: RoomStateDTO) => {
      latestState = st;
    });

    // Host leaves -> Vice#302 becomes admin automatically
    await emitWithAck(c1, 'room:leave', {});
    await new Promise((r) => setTimeout(r, 100));
    expect(latestState!.hostHandle).toBe(`Vice${RUN}#302`);
    expect(latestState!.participants.find((p) => p.handle === `Vice${RUN}#302`)?.role).toBe('admin');

    // Simulate temporary disconnect & reconnect of Vice#302
    c2.disconnect();
    await new Promise((r) => setTimeout(r, 100));
    const c2Reconnected = await connectSocket();
    const resumed = await emitWithAck<{ ok: boolean; resumedRoom: RoomStateDTO | null }>(
      c2Reconnected,
      'auth:identify',
      { token: h2.token }
    );
    expect(resumed.ok).toBe(true);
    expect(resumed.resumedRoom?.code).toBe(code);
  });
});
