import { afterEach, describe, expect, it } from 'vitest';
import { RoomManager } from '../src/rooms/roomManager';

describe('RoomManager', () => {
  const manager = new RoomManager();

  afterEach(() => {
    manager.dispose();
  });

  it('creates rooms, enforces 6-seat cap, manages bots, and promotes host on leave', () => {
    const host = manager.createRoom({ socketId: 's1', nickname: 'Alice' });
    const code = host.room.code;
    expect(code).toHaveLength(6);

    // Non-host cannot add bot
    const guest = manager.joinRoom({ socketId: 's2', roomCode: code, nickname: 'Bob' });
    expect(guest.ok).toBe(true);
    expect(
      manager.addBot({ socketId: 's2', roomCode: code, profile: 'balanced' }).ok
    ).toBe(false);

    // Host fills remaining 4 seats with bots
    for (let i = 0; i < 4; i++) {
      expect(
        manager.addBot({ socketId: 's1', roomCode: code, profile: 'aggressive' }).ok
      ).toBe(true);
    }
    expect(host.room.engine.players).toHaveLength(6);

    // 7th player rejected
    const extra = manager.joinRoom({ socketId: 's3', roomCode: code, nickname: 'Charlie' });
    expect(extra.ok).toBe(false);

    // Host leaves -> Bob promoted to host
    manager.leaveCurrentRoom('s1');
    expect(host.room.hostId).toBe(guest.playerId);
  });

  it('preserves seat on disconnect and restores session via token', () => {
    const host = manager.createRoom({ socketId: 's1', nickname: 'Alice' });
    const code = host.room.code;
    const guest = manager.joinRoom({ socketId: 's2', roomCode: code, nickname: 'Bob' });
    expect(manager.startGame({ socketId: 's1', roomCode: code }).ok).toBe(true);

    const originalCards = [...host.room.engine.getPlayer(guest.playerId!)!.holeCards];
    manager.handleDisconnect('s2');
    expect(host.room.engine.getPlayer(guest.playerId!)!.isConnected).toBe(false);

    // Reconnect with wrong token creates a new player seat instead of hijacking
    const hijacker = manager.joinRoom({
      socketId: 's99',
      roomCode: code,
      nickname: 'Eve',
      sessionToken: 'wrong-token',
    });
    expect(hijacker.ok).toBe(true);
    expect(hijacker.playerId).not.toBe(guest.playerId);

    // Reconnect with real token restores Bob's exact seat & hole cards
    const restored = manager.joinRoom({
      socketId: 's2-new',
      roomCode: code,
      nickname: 'Bob',
      sessionToken: guest.sessionToken,
    });
    expect(restored.ok).toBe(true);
    expect(restored.reconnected).toBe(true);
    expect(restored.playerId).toBe(guest.playerId);
    expect(host.room.engine.getPlayer(guest.playerId!)!.isConnected).toBe(true);
    expect(host.room.engine.getPlayer(guest.playerId!)!.holeCards).toEqual(originalCards);
  });
});
