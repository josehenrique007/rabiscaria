import { io, type Socket } from 'socket.io-client';

let socketInstance: Socket | null = null;

export function getSocket(): Socket {
  if (!socketInstance) {
    const customUrl = import.meta.env.VITE_SERVER_URL as string | undefined;
    const baseUrl = customUrl && customUrl.trim().length > 0 ? customUrl.trim() : undefined;

    socketInstance = io(baseUrl, {
      path: '/api/server/socket.io',
      // Per Vercel WebSockets guidance: use WebSocket transport directly
      transports: ['websocket'],
      reconnection: true,
      reconnectionAttempts: Infinity,
      reconnectionDelay: 900,
      reconnectionDelayMax: 8000,
    });
  }
  return socketInstance;
}
