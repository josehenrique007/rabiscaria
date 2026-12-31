import http from 'node:http';
import path from 'node:path';
import fs from 'node:fs';
import express from 'express';
import cors from 'cors';
import { Server as SocketIOServer } from 'socket.io';
import { apiRouter } from './routes/apiRouter.js';
import { roomManager } from './services/roomManager.js';
import { repository } from './storage/repository.js';

function normalizeIncomingUrl(url?: string): string {
  if (!url) return '/';
  if (url.startsWith('/api/server/socket.io')) {
    return url.replace('/api/server/socket.io', '/socket.io');
  }
  if (url.startsWith('/api/socket.io')) {
    return url.replace('/api/socket.io', '/socket.io');
  }
  if (url.startsWith('/api/server/')) {
    return '/api/' + url.slice('/api/server/'.length);
  }
  if (url === '/api/server') {
    return '/api/health';
  }
  return url;
}

/** CORS_ORIGIN aceita uma lista separada por vírgulas; vazio libera qualquer origem (desenvolvimento). */
function allowedOrigins(): true | string[] {
  const list = (process.env.CORS_ORIGIN || '')
    .split(',')
    .map((o) => o.trim().replace(/\/$/, ''))
    .filter(Boolean);
  return list.length > 0 ? list : true;
}

export function createRabiscariaServer(options?: { serveStaticDist?: boolean }): {
  app: express.Express;
  httpServer: http.Server;
  io: SocketIOServer;
} {
  const app = express();
  const origin = allowedOrigins();
  app.use(
    cors({
      origin,
      credentials: true,
    })
  );
  app.use(express.json({ limit: '2mb' }));

  app.use('/api', apiRouter);
  // Fallback if Vercel strips /api/server prefix on direct invocation
  app.use('/', (req, res, next) => {
    if (
      req.path.startsWith('/health') ||
      req.path.startsWith('/auth') ||
      req.path.startsWith('/profile') ||
      req.path.startsWith('/rooms') ||
      req.path.startsWith('/rankings') ||
      req.path.startsWith('/events') ||
      req.path.startsWith('/word-packs') ||
      req.path.startsWith('/templates') ||
      req.path.startsWith('/social') ||
      req.path.startsWith('/moderation')
    ) {
      apiRouter(req, res, next);
      return;
    }
    next();
  });

  if (options?.serveStaticDist) {
    const distPath = path.resolve(process.cwd(), 'dist');
    if (fs.existsSync(distPath)) {
      app.use(express.static(distPath));
      app.get('*', (req, res, next) => {
        if (req.path.startsWith('/api') || req.path.startsWith('/socket.io')) {
          next();
          return;
        }
        res.sendFile(path.join(distPath, 'index.html'));
      });
    }
  }

  const httpServer = http.createServer(app);

  // Intercept request & upgrade URLs before Express or Socket.IO see them so
  // /api/server/socket.io, /api/socket.io, and /socket.io all work seamlessly.
  const origEmit = httpServer.emit.bind(httpServer);
  httpServer.emit = ((event: string, ...args: unknown[]) => {
    if ((event === 'request' || event === 'upgrade') && args[0] && typeof args[0] === 'object') {
      const req = args[0] as http.IncomingMessage;
      req.url = normalizeIncomingUrl(req.url);
    }
    return (origEmit as (...a: unknown[]) => boolean)(event, ...args);
  }) as typeof httpServer.emit;

  const io = new SocketIOServer(httpServer, {
    path: '/socket.io',
    cors: {
      origin,
      credentials: true,
    },
    transports: ['websocket', 'polling'],
    pingInterval: 15000,
    pingTimeout: 20000,
  });

  roomManager.attachServer(io);
  repository.init().catch((err) => {
    console.warn('[Rabiscaria Init]', err);
  });

  return { app, httpServer, io };
}

let singleton: ReturnType<typeof createRabiscariaServer> | null = null;

export function getSingletonServer(): ReturnType<typeof createRabiscariaServer> {
  if (!singleton) {
    singleton = createRabiscariaServer({ serveStaticDist: false });
  }
  return singleton;
}
