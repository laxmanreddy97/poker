import { readdirSync, readFileSync } from 'fs';
import { join } from 'path';
import { describe, expect, it, vi } from 'vitest';
import { createAIStrategy, HeuristicPokerBot, listRegisteredAIStrategies, type PokerAIStrategy } from '../src/ai';
import { estimateEquity, preflopHandStrength } from '../src/ai/handStrength';
import { PokerEngine } from '../src/poker/engine';
import { RoomManager } from '../src/rooms/roomManager';
import type { BotObservation, BotProfile, Card } from '../src/types/poker';

describe('Heuristic AI Opponent', () => {
  it('ranks premium preflop hands higher than weak hands', () => {
    const aces: Card[] = [
      { rank: 14, suit: 's' },
      { rank: 14, suit: 'h' },
    ];
    const trash: Card[] = [
      { rank: 7, suit: 'c' },
      { rank: 2, suit: 'd' },
    ];
    expect(preflopHandStrength(aces)).toBeGreaterThan(preflopHandStrength(trash) + 0.5);
  });

  it('estimates higher postflop equity for a made flush than air', () => {
    const board: Card[] = [
      { rank: 10, suit: 'h' },
      { rank: 7, suit: 'h' },
      { rank: 2, suit: 'h' },
    ];
    const flush: Card[] = [
      { rank: 14, suit: 'h' },
      { rank: 9, suit: 'h' },
    ];
    const air: Card[] = [
      { rank: 4, suit: 'c' },
      { rank: 3, suit: 'd' },
    ];
    expect(estimateEquity(flush, board, 1, 120)).toBeGreaterThan(
      estimateEquity(air, board, 1, 120) + 0.45
    );
  });

  it('always produces legal, validated actions across all 3 profiles', () => {
    const bot = new HeuristicPokerBot();
    expect(bot.isGtoCertified).toBe(false);

    const profiles: BotProfile[] = ['conservative', 'balanced', 'aggressive'];
    const engine = new PokerEngine('BOTTEST', { smallBlind: 5, bigBlind: 10, startingStack: 1000 });
    engine.addPlayer({ id: 'b1', nickname: 'Stone', isBot: true, botProfile: 'conservative' });
    engine.addPlayer({ id: 'b2', nickname: 'Vega', isBot: true, botProfile: 'balanced' });
    engine.addPlayer({ id: 'b3', nickname: 'Blaze', isBot: true, botProfile: 'aggressive' });

    for (let hand = 0; hand < 15; hand++) {
      if (!engine.canStartGame()) engine.resetStacksForNewGame();
      engine.startNewHand();
      let safety = 0;
      while (engine.stage !== 'hand_complete' && safety < 80) {
        safety += 1;
        const actor = engine.getCurrentTurnPlayer()!;
        const legal = engine.getLegalActions(actor.id)!;
        const action = bot.decide(
          {
            selfId: actor.id,
            seatIndex: actor.seatIndex,
            holeCards: actor.holeCards,
            communityCards: engine.communityCards,
            stage: engine.stage,
            potSize: engine.getTotalPot(),
            currentBet: engine.currentBet,
            myCurrentBet: actor.currentBet,
            amountToCall: Math.max(0, engine.currentBet - actor.currentBet),
            stack: actor.stack,
            bigBlind: engine.config.bigBlind,
            activeOpponents: engine.players.filter((p) => p.id !== actor.id && !p.hasFolded).length,
            positionRatio: engine.getPositionRatio(actor.id),
            isAggressor: engine.lastAggressorId === actor.id,
            legalActions: legal,
            recentActions: engine.gameLog.slice(-10),
          },
          profiles[hand % 3]
        );
        const res = engine.applyAction(actor.id, action);
        expect(res.ok).toBe(true);
      }
      expect(engine.stage).toBe('hand_complete');
      expect(engine.players.reduce((s, p) => s + p.stack, 0)).toBe(3000);
    }
  });

  it('resolves the default heuristic strategy via factory and rejects unknown strategy IDs', () => {
    expect(listRegisteredAIStrategies()).toContain('heuristic-v1');
    const strategy = createAIStrategy();
    expect(strategy.id).toBe('heuristic-v1');
    expect(strategy.isGtoCertified).toBe(false);
    expect(() => createAIStrategy('nonexistent-cfr')).toThrow(/Unknown AI strategy/);
  });

  it('keeps the poker game engine strictly independent of the AI module', () => {
    const pokerDir = join(__dirname, '..', 'src', 'poker');
    const files = readdirSync(pokerDir).filter((f) => f.endsWith('.ts'));
    expect(files.length).toBeGreaterThan(0);
    for (const file of files) {
      const source = readFileSync(join(pokerDir, file), 'utf8');
      expect(source).not.toMatch(/from\s+['"]\.\.\/ai/);
      expect(source).not.toMatch(/HeuristicPokerBot/);
    }
  });

  it('supports injecting a custom PokerAIStrategy into RoomManager and enforces server-side validation', async () => {
    const decideCalls: BotObservation[] = [];
    const customStrategy: PokerAIStrategy = {
      id: 'mock-cfr-test',
      name: 'Mock CFR Strategy',
      isGtoCertified: false,
      decide(obs) {
        decideCalls.push(obs);
        // Deliberately return an ILLEGAL action (check when facing a bet, or raise beyond stack)
        return obs.legalActions.canCheck
          ? { type: 'bet', amount: obs.legalActions.maxBetOrRaise + 9999 }
          : { type: 'check' };
      },
    };

    const manager = new RoomManager(customStrategy);
    try {
      const { room } = manager.createRoom({
        socketId: 'host-sock',
        nickname: 'Alice',
        botProfiles: ['balanced'],
      });
      const roomCode = room.code;

      // Start hand (Alice is Dealer/SB in heads-up, acts first)
      expect(manager.startGame({ socketId: 'host-sock', roomCode }).ok).toBe(true);
      const alice = room.engine.players.find((p) => !p.isBot)!;
      const bot = room.engine.players.find((p) => p.isBot)!;

      // Alice calls SB -> bot acts next
      expect(
        manager.handlePlayerAction({
          socketId: 'host-sock',
          roomCode,
          action: { type: 'call' },
        }).ok
      ).toBe(true);

      // Force Alice to wait while bot timer fires; wait up to 2s for custom strategy call
      await new Promise<void>((resolve, reject) => {
        const deadline = Date.now() + 2500;
        const poll = () => {
          if (decideCalls.length > 0) return resolve();
          if (Date.now() > deadline) return reject(new Error('Bot turn did not execute'));
          setTimeout(poll, 40);
        };
        poll();
      });

      // Verify bot observation never exposes opponent hole cards
      const obs = decideCalls[0];
      expect(obs.selfId).toBe(bot.id);
      expect(obs.holeCards).toHaveLength(2);
      expect(obs.holeCards).not.toEqual(alice.holeCards);
      // Because bot returned an illegal over-stack bet, server validated & fell back safely to check!
      expect(room.engine.stage).toBe('flop');
      expect(room.engine.getTotalPot()).toBe(20);
      expect(
        room.engine.players.reduce((s, p) => s + p.stack, 0) + room.engine.getTotalPot()
      ).toBe(2000);
    } finally {
      manager.dispose();
    }
  });

  it('catches exceptions from a faulty custom strategy and falls back safely to a legal action', async () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const faultyStrategy: PokerAIStrategy = {
      id: 'faulty-test',
      name: 'Faulty Strategy',
      isGtoCertified: false,
      decide() {
        throw new Error('Simulated CFR lookup failure');
      },
    };

    const manager = new RoomManager(faultyStrategy);
    try {
      const { room } = manager.createRoom({
        socketId: 'host-sock',
        nickname: 'Alice',
        botProfiles: ['aggressive'],
      });
      const roomCode = room.code;
      expect(manager.startGame({ socketId: 'host-sock', roomCode }).ok).toBe(true);
      // Alice raises so the bot faces a bet and fallback must cleanly fold
      expect(
        manager.handlePlayerAction({
          socketId: 'host-sock',
          roomCode,
          action: { type: 'raise', amount: 30 },
        }).ok
      ).toBe(true);

      await new Promise<void>((resolve, reject) => {
        const deadline = Date.now() + 2500;
        const poll = () => {
          if (room.engine.stage === 'hand_complete') return resolve();
          if (Date.now() > deadline) return reject(new Error('Fallback fold did not complete hand'));
          setTimeout(poll, 40);
        };
        poll();
      });

      expect(errorSpy).toHaveBeenCalled();
      expect(room.engine.players.reduce((s, p) => s + p.stack, 0)).toBe(2000);
    } finally {
      errorSpy.mockRestore();
      manager.dispose();
    }
  });
});
