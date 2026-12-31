import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { AddressInfo } from 'node:net';
import { io as createClient, type Socket } from 'socket.io-client';
import { createRabiscariaServer } from '../server/index.js';
import {
  chainForPlayer,
  commitTelephoneStep,
  createTelephoneGame,
  latestText,
} from '../server/services/telephoneGame.js';
import type {
  RoomConfig,
  RoomStateDTO,
  StrokeEvent,
  TelephoneTaskDTO,
  WordEntry,
} from '../shared/types.js';

const RUN = Math.random().toString(36).replace(/[^a-z]/g, '').slice(0, 4);
const word = (term: string) => ({ term, category: 'Teste', difficulty: 'easy' }) as WordEntry;
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function until(check: () => boolean, label: string, ms = 5000): Promise<void> {
  const limit = Date.now() + ms;
  while (!check()) {
    if (Date.now() > limit) throw new Error(`Tempo esgotado esperando: ${label}`);
    await wait(20);
  }
}

function stroke(id: string): StrokeEvent {
  return {
    id,
    authorHandle: 'me',
    tool: 'pencil',
    color: '#18181B',
    size: 6,
    opacity: 1,
    points: [
      { x: 100, y: 100 },
      { x: 300, y: 320 },
    ],
    timestampOffsetMs: 0,
  };
}

describe('corrente do Telefone sem Fio (regras puras)', () => {
  it.each([2, 3, 4, 7, 12])('com %i jogadores ninguém repete corrente', (n) => {
    const handles = Array.from({ length: n }, (_, i) => `J${i}`);
    const game = createTelephoneGame(handles, handles.map((h) => word(`palavra ${h}`)));
    expect(game.totalSteps).toBe(Math.min(n, 8));
    while (game.stepIndex < game.totalSteps) {
      const seen = handles.map((h) => chainForPlayer(game, h)!.id);
      expect(new Set(seen).size).toBe(n);
      commitTelephoneStep(game, new Map());
    }
    for (const chain of game.chains) {
      expect(chain.steps[0].authorHandle).toBe(chain.ownerHandle);
      expect(new Set(chain.steps.map((s) => s.authorHandle)).size).toBe(game.totalSteps);
    }
  });

  it('etapa não entregue mantém o último texto válido', () => {
    const game = createTelephoneGame(['A', 'B', 'C'], [word('gato'), word('casa'), word('sol')]);
    commitTelephoneStep(game, new Map([['A', [stroke('1')]]]));
    commitTelephoneStep(game, new Map());
    expect(game.chains[0].steps[1].skipped).toBe(true);
    expect(latestText(game.chains[0])).toBe('gato');
  });
});

describe('modos pelo servidor real', () => {
  let baseUrl = '';
  let close: () => Promise<void>;
  const sockets: Socket[] = [];

  beforeAll(async () => {
    const { httpServer, io } = createRabiscariaServer({ serveStaticDist: false });
    await new Promise<void>((r) => httpServer.listen(0, '127.0.0.1', () => r()));
    baseUrl = `http://127.0.0.1:${(httpServer.address() as AddressInfo).port}`;
    close = () =>
      new Promise<void>((r) => {
        sockets.forEach((s) => s.disconnect());
        io.close(() => r());
      });
  });
  afterAll(() => close());

  interface Player {
    handle: string;
    token: string;
    socket: Socket;
    state: RoomStateDTO;
    task: TelephoneTaskDTO | null;
    choices: Array<{ term: string }>;
    secret: string;
    ownStrokes: StrokeEvent[];
    received: string[];
  }

  async function connect(token: string): Promise<Socket> {
    const socket = createClient(baseUrl, {
      path: '/api/server/socket.io',
      transports: ['websocket'],
      forceNew: true,
    });
    sockets.push(socket);
    await new Promise<void>((r) => socket.once('connect', () => r()));
    void token;
    return socket;
  }

  function ask<T = { ok: boolean; error?: string; room?: RoomStateDTO }>(
    socket: Socket,
    event: string,
    payload: unknown
  ): Promise<T> {
    return new Promise((r) => socket.emit(event, payload, (res: T) => r(res)));
  }

  function listen(p: Player): void {
    p.socket.on('room:state', (s) => (p.state = s));
    p.socket.on('telephone:task', (t) => (p.task = t));
    p.socket.on('round:word_choices', (d) => (p.choices = d.choices));
    p.socket.on('round:secret_word', (d) => (p.secret = d.word));
    p.socket.on('canvas:stroke_committed', (d) => p.ownStrokes.push(d.stroke));
    p.socket.onAny((event, data) => p.received.push(`${event} ${JSON.stringify(data)}`));
  }

  async function player(name: string, tag: string): Promise<Player> {
    const res = await fetch(`${baseUrl}/api/auth/guest`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ displayName: `${name}${RUN}`, tag }),
    }).then((r) => r.json());
    expect(res.ok).toBe(true);
    const p = {
      handle: res.profile.fullHandle,
      token: res.token,
      socket: await connect(res.token),
      task: null,
      choices: [],
      secret: '',
      ownStrokes: [],
      received: [],
    } as unknown as Player;
    listen(p);
    await ask(p.socket, 'auth:identify', { token: p.token });
    return p;
  }

  async function openRoom(players: Player[], config: Partial<RoomConfig>): Promise<void> {
    const created = await ask(players[0].socket, 'room:create', {
      token: players[0].token,
      config: { isPublic: false, intermissionSec: 3, requireReadyToStart: false, ...config },
    });
    for (const p of players.slice(1)) {
      const joined = await ask(p.socket, 'room:join', { token: p.token, code: created.room!.code });
      expect(joined.ok).toBe(true);
    }
    const started = await ask(players[0].socket, 'room:admin_action', { action: 'start_match' });
    expect(started).toEqual({ ok: true });
  }

  it('Telefone sem Fio: alterna, mantém segredo, reconecta, revela e pontua', async () => {
    const ps = [await player('Ta', '001'), await player('Tb', '002'), await player('Tc', '003')];
    await openRoom(ps, { mode: 'telephone', totalRounds: 1 });

    // Etapa 1: cada um recebe uma palavra diferente e desenha
    await until(() => ps.every((p) => p.task?.stepIndex === 0), 'tarefas da etapa 1');
    const words = ps.map((p) => p.task!.promptText!);
    expect(new Set(words).size).toBe(3);
    expect(ps[0].state.round!.drawerHandle).toBeNull();

    expect((await ask(ps[0].socket, 'telephone:submit', {})).ok).toBe(false); // sem desenho
    expect((await ask(ps[0].socket, 'chat:send', { text: `é ${words[0]}` })).ok).toBe(false);
    expect((await ask(ps[0].socket, 'chat:send', { text: 'boa sorte!' })).ok).toBe(true);

    for (const [i, p] of ps.entries()) {
      p.socket.emit('canvas:stroke_commit', { stroke: stroke(`s${i}`) });
      await until(() => p.ownStrokes.length === 1, 'eco do próprio traço');
    }
    expect(ps[1].ownStrokes[0].authorHandle).toBe(ps[1].handle); // ninguém vê o traço alheio

    // Tb cai e volta: recupera a tarefa e o desenho
    ps[1].socket.disconnect();
    await until(() => !ps[0].state.participants.find((x) => x.handle === ps[1].handle)!.isConnected, 'queda');
    ps[1].socket = await connect(ps[1].token);
    ps[1].task = null;
    listen(ps[1]);
    const back = await ask<{ resumedRoom: RoomStateDTO }>(ps[1].socket, 'auth:identify', {
      token: ps[1].token,
    });
    expect(back.resumedRoom.strokes).toHaveLength(1);
    await until(() => ps[1].task?.promptText === words[1], 'tarefa recuperada');

    for (const p of ps) expect((await ask(p.socket, 'telephone:submit', {})).ok).toBe(true);

    // Etapa 2: descreve o desenho do anterior, sem receber a palavra
    await until(() => ps.every((p) => p.task?.stepIndex === 1), 'tarefas da etapa 2');
    for (const [i, p] of ps.entries()) {
      expect(p.task!.kind).toBe('guess');
      expect(p.task!.promptText).toBeUndefined();
      expect(p.task!.strokes![0].id).toBe(`s${(i + 2) % 3}`);
      const others = words.filter((_, w) => w !== i);
      for (const w of others) {
        expect(p.received.some((m) => m.includes(JSON.stringify(w)))).toBe(false);
      }
    }
    await ask(ps[1].socket, 'telephone:submit', { text: words[0] }); // acerta
    await ask(ps[2].socket, 'telephone:submit', { text: 'um foguete roxo' });
    await until(() => ps[0].state.participants.filter((x) => x.hasGuessedCurrentRound).length === 2, 'entregas');
    expect(ps[0].state.participants.every((x) => x.score === 0)).toBe(true); // placar não entrega
    await ask(ps[0].socket, 'telephone:submit', { text: 'uma pizza triste' });

    // Etapa 3: desenha o que o anterior escreveu
    await until(() => ps.every((p) => p.task?.stepIndex === 2), 'tarefas da etapa 3');
    expect(ps[0].task!.promptText).toBe('um foguete roxo');
    for (const [i, p] of ps.entries()) {
      p.socket.emit('canvas:stroke_commit', { stroke: stroke(`t${i}`) });
      await ask(p.socket, 'telephone:submit', {});
    }

    // Revelação
    await until(() => ps[0].state.status === 'voting', 'revelação');
    const round = ps[0].state.round!;
    expect(round.telephoneChains).toHaveLength(3);
    const first = round.telephoneChains!.find((c) => c.originalWord === words[0])!;
    expect(first.steps.map((s) => s.kind)).toEqual(['drawing', 'guess', 'drawing']);
    expect(first.steps.map((s) => s.authorHandle)).toEqual(ps.map((p) => p.handle));

    const score = (h: string) => ps[0].state.participants.find((x) => x.handle === h)!.score;
    expect(score(ps[1].handle)).toBe(ps[0].state.config.baseGuessPoints);
    expect(score(ps[0].handle)).toBe(ps[0].state.config.drawerPointsPerHit);

    let vote: { votes: Record<string, number> } | null = null;
    ps[2].socket.on('round:vote_update', (v) => (vote = v));
    ps[2].socket.emit('round:vote_submission', {
      submissionId: first.steps[0].submissionId,
      category: 'funny',
    });
    await until(() => vote?.votes.funny === 1, 'voto');
  }, 20000);

  it('Todos Desenham: o autor recebe de volta cada traço, e só ele', async () => {
    const ps = [await player('Da', '001'), await player('Db', '002')];
    await openRoom(ps, { mode: 'all_draw', totalRounds: 1 });
    await until(() => ps[0].state?.status === 'drawing', 'desenho');
    ps[0].socket.emit('canvas:stroke_commit', { stroke: stroke('x1') });
    ps[0].socket.emit('canvas:stroke_commit', { stroke: stroke('x2') });
    await until(() => ps[0].ownStrokes.length === 2, 'dois traços');
    expect(ps[1].ownStrokes).toHaveLength(0);
  });

  it('Sobrevivência: elimina quem erra, bloqueia palpites e termina no duelo', async () => {
    const ps = [await player('Sa', '001'), await player('Sb', '002'), await player('Sc', '003')];
    await openRoom(ps, { mode: 'survival', totalRounds: 10, roundDurationSec: 15 });

    const playRound = async (n: number, silent?: Player) => {
      await until(
        () => ps[0].state.round?.roundNumber === n && ps[0].state.status === 'choosing_word',
        `rodada ${n}`,
        25000
      );
      const drawer = ps.find((p) => p.handle === ps[0].state.round!.drawerHandle)!;
      drawer.secret = '';
      drawer.socket.emit('round:choose_word', { index: 0 });
      await until(() => drawer.secret !== '', 'palavra');
      await until(() => ps[0].state.status === 'drawing', 'início');
      const alive = ps.filter((p) => {
        const part = ps[0].state.participants.find((x) => x.handle === p.handle)!;
        return p !== drawer && p !== silent && !part.eliminatedInSurvival;
      });
      for (const p of alive) {
        expect((await ask(p.socket, 'chat:send', { text: drawer.secret })).ok).toBe(true);
      }
      return drawer;
    };

    const d1 = await playRound(1);
    const d2Handle = () => ps[0].state.round!.drawerHandle;
    await until(() => ps[0].state.round?.roundNumber === 2, 'rodada 2', 10000);
    const quiet = ps.find((p) => p.handle !== d2Handle() && p !== d1) ?? d1;
    const d2 = await playRound(2, quiet);
    expect(d2).not.toBe(d1);

    await until(
      () => ps[0].state.participants.some((p) => p.eliminatedInSurvival),
      'eliminação',
      20000
    );
    const out = ps[0].state.participants.filter((p) => p.eliminatedInSurvival);
    expect(out.map((p) => p.handle)).toEqual([quiet.handle]);

    // Duelo: o eliminado não desenha, não palpita e não segura a rodada
    const drawers = new Set<string>();
    for (const n of [3, 4]) {
      await until(() => ps[0].state.round?.roundNumber === n, `rodada ${n}`, 10000);
      const drawer = await (async () => {
        const d = await playRound(n);
        return d;
      })();
      drawers.add(drawer.handle);
      expect(drawer).not.toBe(quiet);
    }
    expect(drawers.size).toBe(2);

    await until(() => ps[0].state.status === 'match_end', 'fim após o duelo', 10000);
    const quietScore = ps[0].state.participants.find((p) => p.handle === quiet.handle)!;
    expect(quietScore.eliminatedAtRound).toBe(2);
  }, 90000);
});
