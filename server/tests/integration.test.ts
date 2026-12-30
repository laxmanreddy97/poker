import http from 'http';
import { Server } from 'socket.io';
import { io as createClient, type Socket } from 'socket.io-client';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { RoomManager } from '../src/rooms/roomManager';
import { registerSocketHandlers } from '../src/sockets/handlers';
import type { GameStateView, HandCompletePayload, RoomActionAck } from '../src/types/poker';

function waitForEvent<T>(
  socket: Socket,
  event: string,
  predicate?: (data: T) => boolean,
  timeoutMs = 8000
): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      socket.off(event, handler);
      reject(new Error(`Timed out waiting for event "${event}"`));
    }, timeoutMs);
    const handler = (data: T) => {
      if (!predicate || predicate(data)) {
        clearTimeout(timer);
        socket.off(event, handler);
        resolve(data);
      }
    };
    socket.on(event, handler);
  });
}

function emitAck<T = RoomActionAck>(socket: Socket, event: string, payload?: unknown): Promise<T> {
  return new Promise((resolve) => {
    socket.emit(event, payload, (ack: T) => resolve(ack));
  });
}

describe('Socket.IO End-to-End Integration', () => {
  let httpServer: http.Server;
  let io: Server;
  let roomManager: RoomManager;
  let port: number;

  beforeAll(async () => {
    httpServer = http.createServer();
    io = new Server(httpServer, { cors: { origin: '*' } });
    roomManager = new RoomManager();
    registerSocketHandlers(io, roomManager);

    await new Promise<void>((resolve) => {
      httpServer.listen(0, '127.0.0.1', () => {
        const addr = httpServer.address();
        port = typeof addr === 'object' && addr ? addr.port : 0;
        resolve();
      });
    });
  });

  afterAll(async () => {
    roomManager.dispose();
    await new Promise<void>((resolve) => io.close(() => httpServer.close(() => resolve())));
  });

  it('runs a multi-player hand to showdown with strict private card isolation, reconnect, and chat', async () => {
    const url = `http://127.0.0.1:${port}`;
    const c1 = createClient(url, { transports: ['websocket'] });
    const c2 = createClient(url, { transports: ['websocket'] });

    await Promise.all([waitForEvent(c1, 'connect'), waitForEvent(c2, 'connect')]);

    try {
      let aliceState: GameStateView | null = null;
      let bobState: GameStateView | null = null;
      c1.on('game_state', (s: GameStateView) => {
        aliceState = s;
      });
      c2.on('game_state', (s: GameStateView) => {
        bobState = s;
      });

      const createAck = await emitAck(c1, 'create_room', { nickname: 'Alice' });
      expect(createAck.ok).toBe(true);
      const roomCode = createAck.roomCode!;

      const joinAck = await emitAck(c2, 'join_room', { roomCode, nickname: 'Bob' });
      expect(joinAck.ok).toBe(true);

      // Register listeners BEFORE emitting start_game
      const alicePreflopP = waitForEvent<GameStateView>(c1, 'game_state', (s) => s.stage === 'preflop');
      const bobPreflopP = waitForEvent<GameStateView>(c2, 'game_state', (s) => s.stage === 'preflop');

      const startAck = await emitAck(c1, 'start_game', { roomCode });
      expect(startAck.ok).toBe(true);

      const [alicePreflop, bobPreflop] = await Promise.all([alicePreflopP, bobPreflopP]);

      // Verify strict card privacy over Socket.IO wire
      expect(alicePreflop.players.find((p) => p.id === createAck.playerId)?.holeCards).toHaveLength(2);
      expect(alicePreflop.players.find((p) => p.id === joinAck.playerId)?.holeCards).toBeUndefined();
      expect(bobPreflop.players.find((p) => p.id === joinAck.playerId)?.holeCards).toHaveLength(2);
      expect(bobPreflop.players.find((p) => p.id === createAck.playerId)?.holeCards).toBeUndefined();

      // Simulate Bob disconnecting and reconnecting with session token
      const disconnectedP = waitForEvent(c1, 'player_disconnected');
      c2.disconnect();
      await disconnectedP;

      const c2Re = createClient(url, { transports: ['websocket'] });
      await waitForEvent(c2Re, 'connect');
      c2Re.on('game_state', (s: GameStateView) => {
        bobState = s;
      });

      const reconnectedStateP = waitForEvent<GameStateView>(
        c2Re,
        'game_state',
        (s) => s.stage === 'preflop'
      );
      const reAck = await emitAck(c2Re, 'join_room', {
        roomCode,
        nickname: 'Bob',
        sessionToken: joinAck.sessionToken,
      });
      expect(reAck.ok).toBe(true);
      expect(reAck.playerId).toBe(joinAck.playerId);
      const bobRestored = await reconnectedStateP;
      expect(bobRestored.players.find((p) => p.id === joinAck.playerId)?.holeCards).toEqual(
        bobPreflop.players.find((p) => p.id === joinAck.playerId)?.holeCards
      );

      // Play out hand by checking/calling to showdown
      const completeP = waitForEvent<HandCompletePayload>(c1, 'hand_complete');
      for (let step = 0; step < 30; step++) {
        const curState = aliceState!;
        if (curState.stage === 'hand_complete') break;
        const turnId = curState.currentTurnPlayerId;
        const actorSocket = turnId === createAck.playerId ? c1 : c2Re;
        const actorState = turnId === createAck.playerId ? aliceState! : bobState!;
        const legal = actorState.legalActions;
        if (!legal) {
          await new Promise((r) => setTimeout(r, 25));
          continue;
        }
        const action = legal.canCheck ? { type: 'check' } : { type: 'call' };
        const stateUpdateP = waitForEvent<GameStateView>(c1, 'game_state');
        const actAck = await emitAck(actorSocket, 'player_action', { roomCode, action });
        expect(actAck.ok).toBe(true);
        await stateUpdateP;
      }

      const complete = await completeP;
      expect(complete.reason).toBe('showdown');
      expect(complete.communityCards).toHaveLength(5);
      expect(aliceState!.players.reduce((sum, p) => sum + p.stack, 0)).toBe(2000);

      // Chat message delivery
      const chatP = waitForEvent<{ text: string; senderName: string }>(
        c2Re,
        'chat_message',
        (m) => m.text === 'Good hand!'
      );
      const chatAck = await emitAck(c1, 'chat_message', { roomCode, text: 'Good hand!' });
      expect(chatAck.ok).toBe(true);
      const chatMsg = await chatP;
      expect(chatMsg.senderName).toBe('Alice');

      c2Re.disconnect();
    } finally {
      c1.disconnect();
      c2.disconnect();
    }
  }, 15000);

  it('plays a complete mixed table hand with 2 humans and 2 heuristic AI opponents', async () => {
    const url = `http://127.0.0.1:${port}`;
    const h1 = createClient(url, { transports: ['websocket'] });
    const h2 = createClient(url, { transports: ['websocket'] });

    await Promise.all([waitForEvent(h1, 'connect'), waitForEvent(h2, 'connect')]);

    try {
      let s1: GameStateView | null = null;
      let s2: GameStateView | null = null;
      h1.on('game_state', (s: GameStateView) => { s1 = s; });
      h2.on('game_state', (s: GameStateView) => { s2 = s; });

      const cAck = await emitAck(h1, 'create_room', { nickname: 'Human1' });
      const roomCode = cAck.roomCode!;
      const jAck = await emitAck(h2, 'join_room', { roomCode, nickname: 'Human2' });
      expect(jAck.ok).toBe(true);

      expect((await emitAck(h1, 'add_bot', { roomCode, profile: 'balanced' })).ok).toBe(true);
      expect((await emitAck(h1, 'add_bot', { roomCode, profile: 'aggressive' })).ok).toBe(true);

      const completeP = waitForEvent<HandCompletePayload>(h1, 'hand_complete', undefined, 14000);
      expect((await emitAck(h1, 'start_game', { roomCode })).ok).toBe(true);

      // Respond whenever it is either human's turn until hand completes
      const responder = setInterval(() => {
        if (!s1 || s1.stage === 'hand_complete') return;
        const turnId = s1.currentTurnPlayerId;
        if (turnId === cAck.playerId && s1.legalActions) {
          const act = s1.legalActions.canCheck ? { type: 'check' } : { type: 'call' };
          h1.emit('player_action', { roomCode, action: act });
        } else if (turnId === jAck.playerId && s2?.legalActions) {
          const act = s2.legalActions.canCheck ? { type: 'check' } : { type: 'call' };
          h2.emit('player_action', { roomCode, action: act });
        }
      }, 80);

      try {
        const result = await completeP;
        expect(result.handNumber).toBe(1);
        expect(s1!.players).toHaveLength(4);
        expect(s1!.players.reduce((sum, p) => sum + p.stack, 0)).toBe(4000);
      } finally {
        clearInterval(responder);
      }
    } finally {
      h1.disconnect();
      h2.disconnect();
    }
  }, 18000);
});
