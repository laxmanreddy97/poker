import { cardKey, createDeck } from '../poker/deck';
import { compareHandEvaluations, evaluateBestHand } from '../poker/evaluator';
import type { Card } from '../types/poker';

/**
 * Preflop starting hand strength based on a normalized Chen formula in [0.05, 1.0].
 * Only inspects the bot's own two hole cards.
 */
export function preflopHandStrength(holeCards: readonly Card[]): number {
  if (holeCards.length < 2) return 0.2;
  const [a, b] = [...holeCards].sort((x, y) => y.rank - x.rank);
  const high = a.rank;
  const low = b.rank;
  const suited = a.suit === b.suit;
  const gap = high - low;

  const baseScore = (rank: number): number => {
    if (rank === 14) return 10;
    if (rank === 13) return 8;
    if (rank === 12) return 7;
    if (rank === 11) return 6;
    return rank / 2;
  };

  let score = baseScore(high);

  if (high === low) {
    score = Math.max(5, score * 2);
  } else {
    if (suited) score += 2;
    if (gap === 1) {
      // connected
    } else if (gap === 2) {
      score -= 1;
    } else if (gap === 3) {
      score -= 2;
    } else if (gap === 4) {
      score -= 4;
    } else {
      score -= 5;
    }

    if (gap <= 2 && high < 12) {
      score += 1;
    }
  }

  // Clamp & normalize Chen score (~ -1 to 20) into [0.05, 1.0]
  const normalized = (score + 1) / 21;
  return Math.max(0.05, Math.min(1.0, normalized));
}

/**
 * Estimates draw potential bonus for flop/turn (flush draw, open-ended straight draw, gutshot).
 */
function estimateDrawBonus(holeCards: readonly Card[], communityCards: readonly Card[]): number {
  if (communityCards.length >= 5) return 0;
  const all = [...holeCards, ...communityCards];
  let bonus = 0;

  // Flush draw check
  const suitCounts = new Map<string, number>();
  for (const c of all) {
    suitCounts.set(c.suit, (suitCounts.get(c.suit) ?? 0) + 1);
  }
  const maxSuit = Math.max(...suitCounts.values());
  if (maxSuit === 4) {
    bonus += communityCards.length === 3 ? 0.14 : 0.08;
  }

  // Straight draw check (unique ranks)
  const ranks: number[] = Array.from(new Set(all.map((c) => c.rank as number))).sort((a, b) => a - b);
  if (ranks.includes(14)) ranks.unshift(1); // Ace low
  let bestWindow = 0;
  for (let i = 0; i < ranks.length; i++) {
    let count = 1;
    for (let j = i + 1; j < ranks.length; j++) {
      if (ranks[j] - ranks[i] <= 4) count++;
    }
    if (count > bestWindow) bestWindow = count;
  }
  if (bestWindow === 4) {
    bonus += communityCards.length === 3 ? 0.1 : 0.05;
  }

  return bonus;
}

/**
 * Fast, fair Monte Carlo equity estimator against random unknown opponent hands.
 * Strictly builds its deck by excluding only the bot's own hole cards and public community cards.
 * It NEVER accesses any other player's cards or the server's real deck order.
 */
export function estimateEquity(
  holeCards: readonly Card[],
  communityCards: readonly Card[],
  activeOpponents: number,
  iterations = 90
): number {
  if (communityCards.length < 3) {
    const raw = preflopHandStrength(holeCards);
    // Adjust slightly for number of active opponents
    const penalty = Math.max(0, activeOpponents - 1) * 0.045;
    return Math.max(0.08, Math.min(0.95, raw - penalty));
  }

  const known = new Set<string>([...holeCards, ...communityCards].map(cardKey));
  const unseen = createDeck().filter((c) => !known.has(cardKey(c)));
  const opponents = Math.max(1, Math.min(activeOpponents, 5));
  const cardsNeededBoard = 5 - communityCards.length;

  let wins = 0;
  let ties = 0;

  for (let iter = 0; iter < iterations; iter++) {
    // Partial Fisher-Yates shuffle only for the cards we need to sample
    const needed = cardsNeededBoard + opponents * 2;
    const pool = [...unseen];
    for (let i = 0; i < needed; i++) {
      const j = i + Math.floor(Math.random() * (pool.length - i));
      const tmp = pool[i];
      pool[i] = pool[j];
      pool[j] = tmp;
    }

    const simBoard = [...communityCards, ...pool.slice(0, cardsNeededBoard)];
    const myEval = evaluateBestHand([...holeCards, ...simBoard]);

    let beaten = false;
    let tiedCount = 0;
    let offset = cardsNeededBoard;

    for (let o = 0; o < opponents; o++) {
      const oppHole = [pool[offset], pool[offset + 1]];
      offset += 2;
      const oppEval = evaluateBestHand([...oppHole, ...simBoard]);
      const cmp = compareHandEvaluations(myEval, oppEval);
      if (cmp < 0) {
        beaten = true;
        break;
      } else if (cmp === 0) {
        tiedCount += 1;
      }
    }

    if (!beaten) {
      if (tiedCount === 0) wins += 1;
      else ties += 1 / (tiedCount + 1);
    }
  }

  const equity = (wins + ties) / iterations;
  const drawBonus = estimateDrawBonus(holeCards, communityCards) * 0.25;
  return Math.max(0.02, Math.min(0.99, equity + drawBonus));
}
