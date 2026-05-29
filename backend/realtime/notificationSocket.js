/**
 * Socket.IO for notification "wake-up" events.
 *
 * Horizontal scaling: set REDIS_URL or SOCKET_IO_REDIS_URL so all Node replicas share
 * emits via @socket.io/redis-adapter. Without Redis, only clients on the same process
 * receive real-time events.
 */
import { Server } from 'socket.io';
import { createAdapter } from '@socket.io/redis-adapter';
import { createClient } from 'redis';
import jwt from 'jsonwebtoken';
import jwtConfig from '../modules/user-management/config/jwt.js';
import User from '../modules/user-management/models/User.js';

/** @type {import('socket.io').Server | null} */
let io = null;

const EMIT_CHUNK_SIZE = 500;

/**
 * @param {import('http').Server} httpServer
 * @returns {Promise<import('socket.io').Server>}
 */
export async function attachNotificationSocket(httpServer) {
  io = new Server(httpServer, {
    path: '/socket.io',
    cors: { origin: true, credentials: true },
  });

  const redisUrl = process.env.SOCKET_IO_REDIS_URL || process.env.REDIS_URL;
  if (redisUrl) {
    try {
      const pubClient = createClient({ url: redisUrl });
      const subClient = pubClient.duplicate();
      await Promise.all([pubClient.connect(), subClient.connect()]);
      io.adapter(createAdapter(pubClient, subClient));
      console.log('✓ Socket.IO: Redis adapter enabled (multi-instance emits)');
    } catch (err) {
      console.error(
        'Socket.IO: Redis adapter failed; continuing with in-memory adapter only:',
        err?.message || err
      );
    }
  }

  io.use(async (socket, next) => {
    const authToken = socket.handshake.auth?.token;
    const header = socket.handshake.headers?.authorization;
    const bearer =
      typeof header === 'string' && header.startsWith('Bearer ')
        ? header.slice(7)
        : null;
    const token = authToken || bearer;
    if (!token) {
      return next(new Error('Unauthorized'));
    }
    try {
      const decoded = jwt.verify(token, jwtConfig.secret);
      const userId = decoded.userId;
      if (userId == null) {
        return next(new Error('Unauthorized'));
      }
      const user = await User.findById(userId);
      if (!user || !user.is_active) {
        return next(new Error('Unauthorized'));
      }
      socket.userId = user.id;
      return next();
    } catch {
      return next(new Error('Unauthorized'));
    }
  });

  io.on('connection', (socket) => {
    socket.join(`user:${socket.userId}`);
  });

  return io;
}

/**
 * @param {number[]} userIds
 * @param {string} eventName
 * @param {object} payload
 */
export function emitToUsers(userIds, eventName, payload) {
  if (!io || !userIds?.length) return;

  let offset = 0;
  const processChunk = () => {
    const end = Math.min(offset + EMIT_CHUNK_SIZE, userIds.length);
    for (let i = offset; i < end; i++) {
      const id = userIds[i];
      if (id != null) {
        io.to(`user:${id}`).emit(eventName, payload);
      }
    }
    offset = end;
    if (offset < userIds.length) {
      setImmediate(processChunk);
    }
  };
  processChunk();
}
