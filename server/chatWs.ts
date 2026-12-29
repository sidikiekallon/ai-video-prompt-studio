import type http from 'node:http';
import { WebSocket, WebSocketServer } from 'ws';
import { adminAuth } from '../src/lib/firebase-admin.ts';
import { getOrCreateUser } from '../src/db/users.ts';

export interface SerializedChatMessage {
  id: number;
  clientUserId: number;
  senderUserId: number | null;
  senderRole: 'user' | 'admin';
  body: string;
  isReadByAdmin: boolean;
  isReadByUser: boolean;
  createdAt: string;
}

interface AuthenticatedSocket extends WebSocket {
  userId?: number;
  role?: 'user' | 'admin';
  isAlive?: boolean;
}

const clientsByUserId = new Map<number, Set<AuthenticatedSocket>>();
const adminSockets = new Set<AuthenticatedSocket>();

function safeSend(ws: WebSocket, payload: Record<string, unknown>) {
  if (ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(payload));
  }
}

export function getPresenceSnapshot(): { onlineClientIds: number[]; adminOnline: boolean } {
  const onlineClientIds: number[] = [];
  for (const [uid, sockets] of clientsByUserId.entries()) {
    if (sockets.size > 0) onlineClientIds.push(uid);
  }
  return {
    onlineClientIds,
    adminOnline: adminSockets.size > 0,
  };
}

function broadcastPresence() {
  const snapshot = getPresenceSnapshot();
  for (const ws of adminSockets) {
    safeSend(ws, { type: 'chat:presence', ...snapshot });
  }
  for (const sockets of clientsByUserId.values()) {
    for (const ws of sockets) {
      safeSend(ws, { type: 'chat:presence', adminOnline: snapshot.adminOnline });
    }
  }
}

export function broadcastChatMessage(message: SerializedChatMessage) {
  const payload = { type: 'chat:message', message };
  for (const ws of adminSockets) {
    safeSend(ws, payload);
  }
  const clientSet = clientsByUserId.get(message.clientUserId);
  if (clientSet) {
    for (const ws of clientSet) {
      safeSend(ws, payload);
    }
  }
}

export function broadcastChatRead(data: {
  clientUserId: number;
  readerRole: 'user' | 'admin';
}) {
  const payload = { type: 'chat:read', ...data };
  for (const ws of adminSockets) {
    safeSend(ws, payload);
  }
  const clientSet = clientsByUserId.get(data.clientUserId);
  if (clientSet) {
    for (const ws of clientSet) {
      safeSend(ws, payload);
    }
  }
}

export function attachChatWebSocket(server: http.Server) {
  const wss = new WebSocketServer({ noServer: true });

  server.on('upgrade', (request, socket, head) => {
    try {
      const host = request.headers.host || 'localhost';
      const parsed = new URL(request.url || '/', `http://${host}`);
      if (parsed.pathname !== '/ws/chat') {
        socket.destroy();
        return;
      }
      wss.handleUpgrade(request, socket, head, (ws) => {
        wss.emit('connection', ws, request);
      });
    } catch {
      socket.destroy();
    }
  });

  wss.on('connection', (rawSocket: WebSocket) => {
    const ws = rawSocket as AuthenticatedSocket;
    ws.isAlive = true;

    const authTimeout = setTimeout(() => {
      if (!ws.userId) {
        safeSend(ws, { type: 'chat:error', error: 'Authentication timeout.' });
        ws.close(4001, 'Auth timeout');
      }
    }, 10_000);

    ws.on('pong', () => {
      ws.isAlive = true;
    });

    ws.on('message', async (rawData) => {
      let msg: Record<string, unknown>;
      try {
        msg = JSON.parse(String(rawData)) as Record<string, unknown>;
      } catch {
        return;
      }

      if (msg['type'] === 'ping') {
        ws.isAlive = true;
        safeSend(ws, { type: 'pong' });
        return;
      }

      if (msg['type'] === 'auth' && !ws.userId) {
        const token = typeof msg['token'] === 'string' ? msg['token'].trim() : '';
        if (!token) {
          safeSend(ws, { type: 'chat:error', error: 'Missing token.' });
          ws.close(4002, 'Missing token');
          return;
        }
        try {
          const decoded = await adminAuth.verifyIdToken(token);
          const appUser = await getOrCreateUser({
            uid: decoded.uid,
            email: decoded.email ?? '',
            displayName: typeof decoded.name === 'string' ? decoded.name : '',
            avatarUrl: typeof decoded.picture === 'string' ? decoded.picture : '',
          });
          if (appUser.isSuspended) {
            safeSend(ws, { type: 'chat:error', error: 'Account suspended.' });
            ws.close(4003, 'Suspended');
            return;
          }

          clearTimeout(authTimeout);
          ws.userId = appUser.id;
          ws.role = appUser.role === 'admin' ? 'admin' : 'user';

          if (ws.role === 'admin') {
            adminSockets.add(ws);
          } else {
            let set = clientsByUserId.get(appUser.id);
            if (!set) {
              set = new Set();
              clientsByUserId.set(appUser.id, set);
            }
            set.add(ws);
          }

          const snapshot = getPresenceSnapshot();
          safeSend(ws, {
            type: 'chat:ready',
            userId: appUser.id,
            role: ws.role,
            ...(ws.role === 'admin'
              ? snapshot
              : { adminOnline: snapshot.adminOnline }),
          });
          broadcastPresence();
        } catch {
          clearTimeout(authTimeout);
          safeSend(ws, { type: 'chat:error', error: 'Invalid session token.' });
          ws.close(4004, 'Invalid token');
        }
      }
    });

    ws.on('close', () => {
      clearTimeout(authTimeout);
      if (ws.role === 'admin') {
        adminSockets.delete(ws);
        broadcastPresence();
      } else if (ws.userId) {
        const set = clientsByUserId.get(ws.userId);
        if (set) {
          set.delete(ws);
          if (set.size === 0) {
            clientsByUserId.delete(ws.userId);
          }
        }
        broadcastPresence();
      }
    });
  });

  const heartbeat = setInterval(() => {
    for (const raw of wss.clients) {
      const ws = raw as AuthenticatedSocket;
      if (ws.isAlive === false) {
        ws.terminate();
        continue;
      }
      ws.isAlive = false;
      ws.ping();
    }
  }, 30_000);

  wss.on('close', () => clearInterval(heartbeat));
}
