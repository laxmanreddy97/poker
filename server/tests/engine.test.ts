import { describe, expect, it } from 'vitest';
import { hasDuplicateCards } from '../src/poker/deck';
import { PokerEngine } from '../src/poker/engine';

describe('PokerEngine', () => {
  it('enforces heads-up blind positions and acting order (Dealer/SB acts first preflop, BB postflop)', () => {
    const engine = new PokerEngine('TEST01', { smallBlind: 5, bigBlind: 10, startingStack: 500 });
    const a = engine.addPlayer({ id: 'a', nickname: 'Alice' });
    const b = engine.addPlayer({ id: 'b', nickname: 'Bob' });

    const res = engine.startNewHand();
    expect(res.ok).toBe(true);
    expect(engine.stage).toBe('preflop');
    expect(engine.dealerSeatIndex).toBe(a.seatIndex);
    expect(engine.smallBlindSeatIndex).toBe(a.seatIndex);
    expect(engine.bigBlindSeatIndex).toBe(b.seatIndex);
    expect(engine.currentTurnSeatIndex).toBe(a.seatIndex);

    // Call from SB, then BB checks -> moves to flop where BB acts first
    expect(engine.applyAction('a', { type: 'call' }).ok).toBe(true);
    expect(engine.currentTurnSeatIndex).toBe(b.seatIndex);
    expect(engine.applyAction('b', { type: 'check' }).ok).toBe(true);

    expect(engine.stage).toBe('flop');
    expect(engine.communityCards).toHaveLength(3);
    expect(engine.currentTurnSeatIndex).toBe(b.seatIndex);

    // Ensure zero duplicate cards across players and community
    const dealt = [...a.holeCards, ...b.holeCards, ...engine.communityCards];
    expect(hasDuplicateCards(dealt)).toBe(false);
  });

  it('blocks illegal actions: out of turn, check facing bet, over-betting stack, under-raise', () => {
    const engine = new PokerEngine('TEST02', { smallBlind: 5, bigBlind: 10, startingStack: 100 });
    engine.addPlayer({ id: 'a', nickname: 'Alice' });
    engine.addPlayer({ id: 'b', nickname: 'Bob' });
    engine.startNewHand();

    // Out of turn
    expect(engine.applyAction('b', { type: 'check' }).ok).toBe(false);
    // Check while facing BB
    expect(engine.applyAction('a', { type: 'check' }).ok).toBe(false);
    // Raise below min-raise (BB is 10, min raise total is 20)
    expect(engine.applyAction('a', { type: 'raise', amount: 15 }).ok).toBe(false);
    // Raise above stack (stack 95 + 5 posted = 100)
    expect(engine.applyAction('a', { type: 'raise', amount: 150 }).ok).toBe(false);

    // Legal raise to 30
    expect(engine.applyAction('a', { type: 'raise', amount: 30 }).ok).toBe(true);
    // Next min-raise must be at least 30 + (30 - 10) = 50
    const bLegal = engine.getLegalActions('b')!;
    expect(bLegal.minBetOrRaise).toBe(50);
    expect(engine.applyAction('b', { type: 'raise', amount: 40 }).ok).toBe(false);
    expect(engine.applyAction('b', { type: 'call' }).ok).toBe(true);
  });

  it('preserves total chips across complete hands to showdown', () => {
    const engine = new PokerEngine('TEST03', { smallBlind: 5, bigBlind: 10, startingStack: 1000 });
    engine.addPlayer({ id: 'a', nickname: 'Alice' });
    engine.addPlayer({ id: 'b', nickname: 'Bob' });
    engine.addPlayer({ id: 'c', nickname: 'Cara' });
    const initialTotal = 3000;

    for (let h = 0; h < 5; h++) {
      expect(engine.startNewHand().ok).toBe(true);
      let guard = 0;
      while (engine.stage !== 'hand_complete' && guard < 100) {
        guard += 1;
        const actor = engine.getCurrentTurnPlayer()!;
        const legal = engine.getLegalActions(actor.id)!;
        if (legal.canCheck) {
          expect(engine.applyAction(actor.id, { type: 'check' }).ok).toBe(true);
        } else {
          expect(engine.applyAction(actor.id, { type: 'call' }).ok).toBe(true);
        }
      }
      expect(engine.stage).toBe('hand_complete');
      const totalAfter = engine.players.reduce((s, p) => s + p.stack, 0);
      expect(totalAfter).toBe(initialTotal);
      for (const p of engine.players) {
        expect(p.stack).toBeGreaterThanOrEqual(0);
      }
    }
  });

  it('handles multi-way all-in runout with unequal stacks and uncalled excess refund', () => {
    const engine = new PokerEngine('TEST04', { smallBlind: 5, bigBlind: 10, startingStack: 1000 });
    engine.addPlayer({ id: 'short', nickname: 'Shorty', stack: 50 });
    engine.addPlayer({ id: 'mid', nickname: 'Mid', stack: 200 });
    engine.addPlayer({ id: 'big', nickname: 'Big', stack: 500 });
    const total = 750;

    engine.startNewHand();
    let guard = 0;
    while (engine.stage !== 'hand_complete' && guard < 20) {
      guard += 1;
      const actor = engine.getCurrentTurnPlayer()!;
      expect(engine.applyAction(actor.id, { type: 'all_in' }).ok).toBe(true);
    }

    expect(engine.stage).toBe('hand_complete');
    expect(engine.communityCards).toHaveLength(5);
    const totalAfter = engine.players.reduce((s, p) => s + p.stack, 0);
    expect(totalAfter).toBe(total);
    // Big always gets at least the 300 uncalled excess back
    expect(engine.getPlayer('big')!.stack).toBeGreaterThanOrEqual(300);
  });

  it('never leaks opponent hole cards in getPlayerView during active play', () => {
    const engine = new PokerEngine('PRIV01');
    engine.addPlayer({ id: 'a', nickname: 'Alice' });
    engine.addPlayer({ id: 'b', nickname: 'Bob' });
    engine.startNewHand();

    const aliceView = engine.getPlayerView({
      viewerId: 'a',
      hostId: 'a',
      turnDeadline: null,
      nextHandAt: null,
      chat: [],
    });

    const selfInAlice = aliceView.players.find((p) => p.id === 'a')!;
    const bobInAlice = aliceView.players.find((p) => p.id === 'b')!;
    expect(selfInAlice.holeCards).toHaveLength(2);
    expect(bobInAlice.holeCards).toBeUndefined();
    expect(bobInAlice.hasCards).toBe(true);
    expect(aliceView.showdownCards).toEqual({});
  });

  it('does not reopen raising after a short all-in raise for players who already acted', () => {
    const engine = new PokerEngine('SHORT01', { smallBlind: 5, bigBlind: 10, startingStack: 200 });
    engine.addPlayer({ id: 'p1', nickname: 'P1', stack: 200 }); // Dealer
    engine.addPlayer({ id: 'p2', nickname: 'P2', stack: 200 }); // SB
    engine.addPlayer({ id: 'p3', nickname: 'P3', stack: 45 });  // BB short stack
    engine.startNewHand();

    // P1 raises to 30 (raise delta = 20, fullRaiseSize becomes 20)
    expect(engine.applyAction('p1', { type: 'raise', amount: 30 }).ok).toBe(true);
    // P2 calls 30
    expect(engine.applyAction('p2', { type: 'call' }).ok).toBe(true);
    // P3 shoves all-in to 45 (raise delta = 15 < 20, short all-in!)
    expect(engine.applyAction('p3', { type: 'all_in' }).ok).toBe(true);

    // Action returns to P1 who already acted on this full bet level -> cannot re-raise!
    const p1Legal = engine.getLegalActions('p1')!;
    expect(p1Legal.canCall).toBe(true);
    expect(p1Legal.callAmount).toBe(15);
    expect(p1Legal.canRaise).toBe(false);
    expect(engine.applyAction('p1', { type: 'raise', amount: 80 }).ok).toBe(false);
  });

  it('prevents starting with fewer than 2 players with chips (elimination check)', () => {
    const engine = new PokerEngine('ELIM01');
    engine.addPlayer({ id: 'a', nickname: 'Winner', stack: 1000 });
    engine.addPlayer({ id: 'b', nickname: 'Busted', stack: 0 });
    expect(engine.canStartGame()).toBe(false);
    expect(engine.startNewHand().ok).toBe(false);
  });
});
