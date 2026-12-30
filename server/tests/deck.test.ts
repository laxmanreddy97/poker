import { describe, expect, it } from 'vitest';
import { createDeck, createShuffledDeck, hasDuplicateCards, shuffleDeck } from '../src/poker/deck';

describe('Deck', () => {
  it('creates a standard 52-card deck with 4 suits and 13 ranks', () => {
    const deck = createDeck();
    expect(deck).toHaveLength(52);
    expect(hasDuplicateCards(deck)).toBe(false);

    const suits = new Set(deck.map((c) => c.suit));
    const ranks = new Set(deck.map((c) => c.rank));
    expect(suits.size).toBe(4);
    expect(ranks.size).toBe(13);
  });

  it('shuffles without losing or duplicating cards and without mutating input', () => {
    const original = createDeck();
    const snapshot = JSON.stringify(original);
    const shuffled = shuffleDeck(original);

    expect(JSON.stringify(original)).toBe(snapshot);
    expect(shuffled).toHaveLength(52);
    expect(hasDuplicateCards(shuffled)).toBe(false);

    // Extremely high probability that order changes
    expect(JSON.stringify(shuffled)).not.toBe(snapshot);
  });

  it('produces distinct shuffles across repeated calls', () => {
    const d1 = createShuffledDeck();
    const d2 = createShuffledDeck();
    expect(JSON.stringify(d1)).not.toBe(JSON.stringify(d2));
  });
});
