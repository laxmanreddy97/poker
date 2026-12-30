import { randomInt } from 'crypto';
import type { Card, Rank, Suit } from '../types/poker';

export const SUITS: readonly Suit[] = ['s', 'h', 'd', 'c'] as const;
export const RANKS: readonly Rank[] = [2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14] as const;

const RANK_LABELS: Record<Rank, string> = {
  2: '2',
  3: '3',
  4: '4',
  5: '5',
  6: '6',
  7: '7',
  8: '8',
  9: '9',
  10: 'T',
  11: 'J',
  12: 'Q',
  13: 'K',
  14: 'A',
};

const SUIT_SYMBOLS: Record<Suit, string> = {
  s: '♠',
  h: '♥',
  d: '♦',
  c: '♣',
};

export function createDeck(): Card[] {
  const deck: Card[] = [];
  for (const suit of SUITS) {
    for (const rank of RANKS) {
      deck.push({ suit, rank });
    }
  }
  return deck;
}

/**
 * Cryptographically secure Fisher-Yates shuffle using Node's crypto.randomInt.
 * Returns a new shuffled deck without mutating the input array.
 */
export function shuffleDeck(cards: readonly Card[]): Card[] {
  const deck = cards.map((card) => ({ ...card }));
  for (let i = deck.length - 1; i > 0; i--) {
    const j = randomInt(0, i + 1);
    const temp = deck[i];
    deck[i] = deck[j];
    deck[j] = temp;
  }
  return deck;
}

export function createShuffledDeck(): Card[] {
  return shuffleDeck(createDeck());
}

export function cardKey(card: Card): string {
  return `${card.rank}${card.suit}`;
}

export function formatCard(card: Card): string {
  return `${RANK_LABELS[card.rank]}${SUIT_SYMBOLS[card.suit]}`;
}

export function formatCards(cards: readonly Card[]): string {
  return cards.map(formatCard).join(' ');
}

export function hasDuplicateCards(cards: readonly Card[]): boolean {
  const seen = new Set<string>();
  for (const card of cards) {
    const key = cardKey(card);
    if (seen.has(key)) return true;
    seen.add(key);
  }
  return false;
}
