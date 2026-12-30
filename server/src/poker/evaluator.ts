import type { Card, HandCategory, HandEvaluation, Rank } from '../types/poker';

const RANK_NAMES_PLURAL: Record<number, string> = {
  2: 'Twos',
  3: 'Threes',
  4: 'Fours',
  5: 'Fives',
  6: 'Sixes',
  7: 'Sevens',
  8: 'Eights',
  9: 'Nines',
  10: 'Tens',
  11: 'Jacks',
  12: 'Queens',
  13: 'Kings',
  14: 'Aces',
};

const RANK_NAMES_SINGULAR: Record<number, string> = {
  2: '2',
  3: '3',
  4: '4',
  5: '5',
  6: '6',
  7: '7',
  8: '8',
  9: '9',
  10: '10',
  11: 'Jack',
  12: 'Queen',
  13: 'King',
  14: 'Ace',
};

const CATEGORY_RANK_VALUE: Record<HandCategory, number> = {
  high_card: 0,
  one_pair: 1,
  two_pair: 2,
  three_of_a_kind: 3,
  straight: 4,
  flush: 5,
  full_house: 6,
  four_of_a_kind: 7,
  straight_flush: 8,
  royal_flush: 9,
};

function findStraightHigh(uniqueRanksDesc: number[]): number | null {
  if (uniqueRanksDesc.length < 5) return null;
  for (let i = 0; i <= uniqueRanksDesc.length - 5; i++) {
    const high = uniqueRanksDesc[i];
    if (
      uniqueRanksDesc[i + 1] === high - 1 &&
      uniqueRanksDesc[i + 2] === high - 2 &&
      uniqueRanksDesc[i + 3] === high - 3 &&
      uniqueRanksDesc[i + 4] === high - 4
    ) {
      return high;
    }
  }
  // Wheel straight: A-2-3-4-5
  if (
    uniqueRanksDesc.includes(14) &&
    uniqueRanksDesc.includes(5) &&
    uniqueRanksDesc.includes(4) &&
    uniqueRanksDesc.includes(3) &&
    uniqueRanksDesc.includes(2)
  ) {
    return 5;
  }
  return null;
}

function evaluateFiveCards(cards: readonly Card[]): HandEvaluation {
  const sorted = [...cards].sort((a, b) => b.rank - a.rank);
  const rankCounts = new Map<number, number>();
  for (const card of sorted) {
    rankCounts.set(card.rank, (rankCounts.get(card.rank) ?? 0) + 1);
  }

  const isFlush = sorted.every((c) => c.suit === sorted[0].suit);
  const uniqueRanksDesc = Array.from(rankCounts.keys()).sort((a, b) => b - a);
  const straightHigh = findStraightHigh(uniqueRanksDesc);

  const groups = Array.from(rankCounts.entries()).sort((a, b) => {
    if (b[1] !== a[1]) return b[1] - a[1];
    return b[0] - a[0];
  });

  if (isFlush && straightHigh !== null) {
    if (straightHigh === 14) {
      return {
        rankValue: CATEGORY_RANK_VALUE.royal_flush,
        category: 'royal_flush',
        name: 'Royal Flush',
        tiebreakers: [14],
        bestFive: sorted,
      };
    }
    return {
      rankValue: CATEGORY_RANK_VALUE.straight_flush,
      category: 'straight_flush',
      name: `Straight Flush (${RANK_NAMES_SINGULAR[straightHigh]}-high)`,
      tiebreakers: [straightHigh],
      bestFive: sorted,
    };
  }

  if (groups[0][1] === 4) {
    const quad = groups[0][0];
    const kicker = groups[1][0];
    return {
      rankValue: CATEGORY_RANK_VALUE.four_of_a_kind,
      category: 'four_of_a_kind',
      name: `Four of a Kind, ${RANK_NAMES_PLURAL[quad]}`,
      tiebreakers: [quad, kicker],
      bestFive: sorted,
    };
  }

  if (groups[0][1] === 3 && groups[1][1] === 2) {
    const trips = groups[0][0];
    const pair = groups[1][0];
    return {
      rankValue: CATEGORY_RANK_VALUE.full_house,
      category: 'full_house',
      name: `Full House, ${RANK_NAMES_PLURAL[trips]} full of ${RANK_NAMES_PLURAL[pair]}`,
      tiebreakers: [trips, pair],
      bestFive: sorted,
    };
  }

  if (isFlush) {
    const ranks = sorted.map((c) => c.rank);
    return {
      rankValue: CATEGORY_RANK_VALUE.flush,
      category: 'flush',
      name: `Flush (${RANK_NAMES_SINGULAR[ranks[0]]}-high)`,
      tiebreakers: ranks,
      bestFive: sorted,
    };
  }

  if (straightHigh !== null) {
    return {
      rankValue: CATEGORY_RANK_VALUE.straight,
      category: 'straight',
      name: `Straight (${RANK_NAMES_SINGULAR[straightHigh]}-high)`,
      tiebreakers: [straightHigh],
      bestFive: sorted,
    };
  }

  if (groups[0][1] === 3) {
    const trips = groups[0][0];
    const kickers = groups.slice(1).map((g) => g[0]);
    return {
      rankValue: CATEGORY_RANK_VALUE.three_of_a_kind,
      category: 'three_of_a_kind',
      name: `Three of a Kind, ${RANK_NAMES_PLURAL[trips]}`,
      tiebreakers: [trips, ...kickers],
      bestFive: sorted,
    };
  }

  if (groups[0][1] === 2 && groups[1][1] === 2) {
    const highPair = groups[0][0];
    const lowPair = groups[1][0];
    const kicker = groups[2][0];
    return {
      rankValue: CATEGORY_RANK_VALUE.two_pair,
      category: 'two_pair',
      name: `Two Pair, ${RANK_NAMES_PLURAL[highPair]} and ${RANK_NAMES_PLURAL[lowPair]}`,
      tiebreakers: [highPair, lowPair, kicker],
      bestFive: sorted,
    };
  }

  if (groups[0][1] === 2) {
    const pair = groups[0][0];
    const kickers = groups.slice(1).map((g) => g[0]);
    return {
      rankValue: CATEGORY_RANK_VALUE.one_pair,
      category: 'one_pair',
      name: `Pair of ${RANK_NAMES_PLURAL[pair]}`,
      tiebreakers: [pair, ...kickers],
      bestFive: sorted,
    };
  }

  const ranks = sorted.map((c) => c.rank);
  return {
    rankValue: CATEGORY_RANK_VALUE.high_card,
    category: 'high_card',
    name: `High Card, ${RANK_NAMES_SINGULAR[ranks[0]]}`,
    tiebreakers: ranks,
    bestFive: sorted,
  };
}

/**
 * Compares two evaluated hands.
 * Returns > 0 if a beats b, < 0 if b beats a, 0 if exact tie.
 */
export function compareHandEvaluations(a: HandEvaluation, b: HandEvaluation): number {
  if (a.rankValue !== b.rankValue) {
    return a.rankValue - b.rankValue;
  }
  const len = Math.max(a.tiebreakers.length, b.tiebreakers.length);
  for (let i = 0; i < len; i++) {
    const diff = (a.tiebreakers[i] ?? 0) - (b.tiebreakers[i] ?? 0);
    if (diff !== 0) return diff;
  }
  return 0;
}

/**
 * Evaluates the best 5-card Texas Hold'em hand from 5 to 7 cards.
 */
export function evaluateBestHand(cards: readonly Card[]): HandEvaluation {
  if (cards.length < 5 || cards.length > 7) {
    throw new Error(`Expected 5 to 7 cards to evaluate, received ${cards.length}`);
  }
  if (cards.length === 5) {
    return evaluateFiveCards(cards);
  }

  let best: HandEvaluation | null = null;
  const n = cards.length;
  const combo: Card[] = new Array(5);

  function choose(start: number, depth: number): void {
    if (depth === 5) {
      const evaluated = evaluateFiveCards(combo);
      if (!best || compareHandEvaluations(evaluated, best) > 0) {
        best = evaluated;
      }
      return;
    }
    const remaining = 5 - depth;
    for (let i = start; i <= n - remaining; i++) {
      combo[depth] = cards[i];
      choose(i + 1, depth + 1);
    }
  }

  choose(0, 0);
  return best!;
}

/**
 * Numeric helper used by AI equity simulations for fast comparison.
 */
export function numericHandScore(evaluation: HandEvaluation): number {
  let score = evaluation.rankValue * 1_000_000_000;
  let weight = 15 ** 4;
  for (let i = 0; i < 5; i++) {
    score += (evaluation.tiebreakers[i] ?? 0) * weight;
    weight = Math.floor(weight / 15);
  }
  return score;
}

export function rankLabel(rank: Rank): string {
  return RANK_NAMES_SINGULAR[rank];
}
