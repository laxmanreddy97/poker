import type { Server, Socket } from 'socket.io';
import { RoomManager } from '../rooms/roomManager';
import type { RoomActionAck } from '../types/poker';
import {
  addBotSchema,
  chatMessageSchema,
  createRoomSchema,
  joinRoomSchema,
  playerActionSchema,
  removeBotSchema,
  roomCodeOnlySchema,
  sanitizePlainText,
  updateConfigSchema,
} from './validation';

const RATE_WINDOW_MS = 10_000;
const MAX_EVENTS_PER_WINDOW = 60;
const MAX_CHAT_PER_WINDOW = 12;

interface RateBucket {
  timestamps: number[];
}

function checkRateLimit(bucket: RateBucket, limit: number): boolean {
  const now = Date.now();
  bucket.timestamps = bucket.timestamps.filter((t) => now - t < RATE_WINDOW_MS);
  if (bucket.timestamps.length >= limit) {
    return false;
  }
  bucket.timestamps.push(now);
  return true;
}

function safeAck(ack: unknown, payload: RoomActionAck): void {
  if (typeof ack === 'function') {
    ack(payload);
  }
}

export function registerSocketHandlers(io: Server, roomManager: RoomManager): void {
  roomManager.attachIO(io);

  io.on('connection', (socket: Socket) => {
    const generalBucket: RateBucket = { timestamps: [] };
    const chatBucket: RateBucket = { timestamps: [] };

    const emitError = (message: string, ack?: unknown) => {
      socket.emit('error', { message });
      safeAck(ack, { ok: false, error: message });
    };

    const allow = (ack?: unknown): boolean => {
      if (!checkRateLimit(generalBucket, MAX_EVENTS_PER_WINDOW)) {
        emitError('Too many requests. Please slow down.', ack);
        return false;
      }
      return true;
    };

    socket.on('create_room', (rawPayload: unknown, ack?: unknown) => {
      if (!allow(ack)) return;
      const parsed = createRoomSchema.safeParse(rawPayload);
      if (!parsed.success) {
        emitError(parsed.error.issues[0]?.message ?? 'Invalid room data.', ack);
        return;
      }

      try {
        const nickname = sanitizePlainText(parsed.data.nickname);
        const { room, playerId, sessionToken } = roomManager.createRoom({
          socketId: socket.id,
          nickname,
          config: parsed.data.config,
          practiceMode: parsed.data.practiceMode,
          botProfiles: parsed.data.botProfiles,
        });

        socket.join(room.code);
        safeAck(ack, {
          ok: true,
          roomCode: room.code,
          playerId,
          sessionToken,
        });
      } catch (err) {
        emitError(err instanceof Error ? err.message : 'Failed to create room.', ack);
      }
    });

    socket.on('join_room', (rawPayload: unknown, ack?: unknown) => {
      if (!allow(ack)) return;
      const parsed = joinRoomSchema.safeParse(rawPayload);
      if (!parsed.success) {
        emitError(parsed.error.issues[0]?.message ?? 'Invalid join request.', ack);
        return;
      }

      const nickname = sanitizePlainText(parsed.data.nickname);
      const res = roomManager.joinRoom({
        socketId: socket.id,
        roomCode: parsed.data.roomCode,
        nickname,
        sessionToken: parsed.data.sessionToken,
      });

      if (!res.ok || !res.room) {
        emitError(res.error ?? 'Failed to join room.', ack);
        return;
      }

      socket.join(res.room.code);
      safeAck(ack, {
        ok: true,
        roomCode: res.room.code,
        playerId: res.playerId,
        sessionToken: res.sessionToken,
      });
    });

    socket.on('leave_room', (_rawPayload: unknown, ack?: unknown) => {
      if (!allow(ack)) return;
      const left = roomManager.leaveCurrentRoom(socket.id, true);
      if (left.roomCode) {
        socket.leave(left.roomCode);
      }
      safeAck(ack, { ok: true, roomCode: left.roomCode });
    });

    socket.on('add_bot', (rawPayload: unknown, ack?: unknown) => {
      if (!allow(ack)) return;
      const parsed = addBotSchema.safeParse(rawPayload);
      if (!parsed.success) {
        emitError(parsed.error.issues[0]?.message ?? 'Invalid bot request.', ack);
        return;
      }
      const res = roomManager.addBot({
        socketId: socket.id,
        roomCode: parsed.data.roomCode,
        profile: parsed.data.profile,
        nickname: parsed.data.nickname ? sanitizePlainText(parsed.data.nickname) : undefined,
      });
      if (!res.ok) {
        emitError(res.error ?? 'Could not add AI bot.', ack);
        return;
      }
      safeAck(ack, { ok: true, roomCode: parsed.data.roomCode, playerId: res.botId });
    });

    socket.on('remove_bot', (rawPayload: unknown, ack?: unknown) => {
      if (!allow(ack)) return;
      const parsed = removeBotSchema.safeParse(rawPayload);
      if (!parsed.success) {
        emitError(parsed.error.issues[0]?.message ?? 'Invalid bot removal.', ack);
        return;
      }
      const res = roomManager.removeBot({
        socketId: socket.id,
        roomCode: parsed.data.roomCode,
        botId: parsed.data.botId,
      });
      if (!res.ok) {
        emitError(res.error ?? 'Could not remove AI bot.', ack);
        return;
      }
      safeAck(ack, { ok: true, roomCode: parsed.data.roomCode });
    });

    socket.on('update_config', (rawPayload: unknown, ack?: unknown) => {
      if (!allow(ack)) return;
      const parsed = updateConfigSchema.safeParse(rawPayload);
      if (!parsed.success) {
        emitError(parsed.error.issues[0]?.message ?? 'Invalid config update.', ack);
        return;
      }
      const res = roomManager.updateConfig({
        socketId: socket.id,
        roomCode: parsed.data.roomCode,
        config: parsed.data.config,
      });
      if (!res.ok) {
        emitError(res.error ?? 'Could not update room configuration.', ack);
        return;
      }
      safeAck(ack, { ok: true, roomCode: parsed.data.roomCode });
    });

    socket.on('start_game', (rawPayload: unknown, ack?: unknown) => {
      if (!allow(ack)) return;
      const parsed = roomCodeOnlySchema.safeParse(rawPayload);
      if (!parsed.success) {
        emitError(parsed.error.issues[0]?.message ?? 'Invalid room code.', ack);
        return;
      }
      const res = roomManager.startGame({
        socketId: socket.id,
        roomCode: parsed.data.roomCode,
      });
      if (!res.ok) {
        emitError(res.error ?? 'Could not start game.', ack);
        return;
      }
      safeAck(ack, { ok: true, roomCode: parsed.data.roomCode });
    });

    socket.on('next_hand', (rawPayload: unknown, ack?: unknown) => {
      if (!allow(ack)) return;
      const parsed = roomCodeOnlySchema.safeParse(rawPayload);
      if (!parsed.success) {
        emitError(parsed.error.issues[0]?.message ?? 'Invalid room code.', ack);
        return;
      }
      const res = roomManager.startNextHand({
        socketId: socket.id,
        roomCode: parsed.data.roomCode,
      });
      if (!res.ok) {
        emitError(res.error ?? 'Could not start next hand.', ack);
        return;
      }
      safeAck(ack, { ok: true, roomCode: parsed.data.roomCode });
    });

    socket.on('player_action', (rawPayload: unknown, ack?: unknown) => {
      if (!allow(ack)) return;
      const parsed = playerActionSchema.safeParse(rawPayload);
      if (!parsed.success) {
        emitError(parsed.error.issues[0]?.message ?? 'Invalid action payload.', ack);
        return;
      }
      const res = roomManager.handlePlayerAction({
        socketId: socket.id,
        roomCode: parsed.data.roomCode,
        action: parsed.data.action,
      });
      if (!res.ok) {
        emitError(res.error ?? 'Illegal action.', ack);
        return;
      }
      safeAck(ack, { ok: true, roomCode: parsed.data.roomCode });
    });

    socket.on('chat_message', (rawPayload: unknown, ack?: unknown) => {
      if (!checkRateLimit(chatBucket, MAX_CHAT_PER_WINDOW)) {
        emitError('Chat rate limit reached. Please wait a moment.', ack);
        return;
      }
      const parsed = chatMessageSchema.safeParse(rawPayload);
      if (!parsed.success) {
        emitError(parsed.error.issues[0]?.message ?? 'Invalid message.', ack);
        return;
      }
      const clean = sanitizePlainText(parsed.data.text);
      if (!clean) {
        emitError('Message cannot be empty.', ack);
        return;
      }
      const res = roomManager.addChatMessage({
        socketId: socket.id,
        roomCode: parsed.data.roomCode,
        text: clean,
      });
      if (!res.ok) {
        emitError(res.error ?? 'Could not send message.', ack);
        return;
      }
      safeAck(ack, { ok: true, roomCode: parsed.data.roomCode });
    });

    socket.on('disconnect', () => {
      roomManager.handleDisconnect(socket.id);
    });
  });
}
