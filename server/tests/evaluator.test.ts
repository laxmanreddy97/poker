import { describe, expect, it } from 'vitest';
import { compareHandEvaluations, evaluateBestHand } from '../src/poker/evaluator';
import type { Card, Rank, Suit } from '../src/types/poker';

function c(str: string): Card {
  const rankChar = str.slice(0, -1);
  const suitChar = str.slice(-1) as Suit;
  const rankMap: Record<string, Rank> = {
    '2': 2, '3': 3, '4': 4, '5': 5, '6': 6, '7': 7, '8': 8, '9': 9,
    T: 10, J: 11, Q: 12, K: 13, A: 14,
  };
  return { rank: rankMap[rankChar], suit: suitChar };
}

function hand(spec: string): Card[] {
  return spec.split(' ').map(c);
}

describe('Hand Evaluator', () => {
  it('recognizes all 10 Texas Hold’em hand rankings in strict order', () => {
    const ordered = [
      evaluateBestHand(hand('As Kd Qc 9h 7s')), // High card
      evaluateBestHand(hand('As Ad Kc 9h 7s')), // One pair
      evaluateBestHand(hand('As Ad Kc Kh 7s')), // Two pair
      evaluateBestHand(hand('As Ad Ac Kh 7s')), // Trips
      evaluateBestHand(hand('5s 4d 3c 2h As')), // Wheel straight
      evaluateBestHand(hand('As Kd Qc 9h 7s').map((x) => ({ ...x, suit: 'h' as Suit }))), // Flush
      evaluateBestHand(hand('As Ad Ac Kh Kd')), // Full house
      evaluateBestHand(hand('As Ad Ac Ah Kd')), // Quads
      evaluateBestHand(hand('9h 8h 7h 6h 5h')), // Straight flush
      evaluateBestHand(hand('Ah Kh Qh Jh Th')), // Royal flush
    ];

    for (let i = 0; i < ordered.length - 1; i++) {
      expect(compareHandEvaluations(ordered[i + 1], ordered[i])).toBeGreaterThan(0);
    }

    expect(ordered[0].category).toBe('high_card');
    expect(ordered[1].category).toBe('one_pair');
    expect(ordered[2].category).toBe('two_pair');
    expect(ordered[3].category).toBe('three_of_a_kind');
    expect(ordered[4].category).toBe('straight');
    expect(ordered[5].category).toBe('flush');
    expect(ordered[6].category).toBe('full_house');
    expect(ordered[7].category).toBe('four_of_a_kind');
    expect(ordered[8].category).toBe('straight_flush');
    expect(ordered[9].category).toBe('royal_flush');
  });

  it('correctly resolves wheel straight vs higher straight', () => {
    const wheel = evaluateBestHand(hand('Ah 2d 3c 4s 5h 9d Kc'));
    const sixHigh = evaluateBestHand(hand('2d 3c 4s 5h 6d 9c Ks'));
    expect(wheel.category).toBe('straight');
    expect(wheel.tiebreakers[0]).toBe(5);
    expect(compareHandEvaluations(sixHigh, wheel)).toBeGreaterThan(0);
  });

  it('correctly breaks ties using kickers and secondary pairs', () => {
    const pairAK = evaluateBestHand(hand('As Ad Kh 9c 2d'));
    const pairAQ = evaluateBestHand(hand('Ah Ac Qh 9s 2c'));
    expect(compareHandEvaluations(pairAK, pairAQ)).toBeGreaterThan(0);

    const twoPairA9K = evaluateBestHand(hand('As Ad 9h 9c Kd'));
    const twoPairA9Q = evaluateBestHand(hand('Ah Ac 9s 9d Qc'));
    expect(compareHandEvaluations(twoPairA9K, twoPairA9Q)).toBeGreaterThan(0);

    const fhKingsOverTwos = evaluateBestHand(hand('Ks Kd Kc 2h 2d'));
    const fhQueensOverAces = evaluateBestHand(hand('Qs Qd Qc Ah Ad'));
    expect(compareHandEvaluations(fhKingsOverTwos, fhQueensOverAces)).toBeGreaterThan(0);

    const exactTieA = evaluateBestHand(hand('As Kd Qc Jh 9s 2d 3c'));
    const exactTieB = evaluateBestHand(hand('Ad Kc Qh Js 9h 4d 5c'));
    expect(compareHandEvaluations(exactTieA, exactTieB)).toBe(0);
  });

  it('picks the best 5 cards out of 7 (including board-only straight flush)', () => {
    const res = evaluateBestHand(hand('2c 3d Ts Js Qs Ks As'));
    expect(res.category).toBe('royal_flush');
  });

  it('handles steel wheel straight flush (A-2-3-4-5 suited)', () => {
    const res = evaluateBestHand(hand('As 2s 3s 4s 5s Kd Qc'));
    expect(res.category).toBe('straight_flush');
    expect(res.tiebreakers[0]).toBe(5);
  });
});
