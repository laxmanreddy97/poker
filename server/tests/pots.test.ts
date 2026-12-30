import { describe, expect, it } from 'vitest';
import { calculatePots, splitPotAmount, totalPotValue } from '../src/poker/pots';

describe('Pot & Side Pot Calculations', () => {
  it('calculates a single main pot when all players contribute equally', () => {
    const pots = calculatePots([
      { id: 'a', seatIndex: 0, totalContributed: 100, hasFolded: false },
      { id: 'b', seatIndex: 1, totalContributed: 100, hasFolded: false },
      { id: 'c', seatIndex: 2, totalContributed: 100, hasFolded: false },
    ]);
    expect(pots).toHaveLength(1);
    expect(pots[0].label).toBe('Main Pot');
    expect(pots[0].amount).toBe(300);
    expect(pots[0].eligiblePlayerIds).toEqual(['a', 'b', 'c']);
  });

  it('creates exact side pots for multi-way all-ins with folded dead money', () => {
    const pots = calculatePots([
      { id: 'short', seatIndex: 0, totalContributed: 100, hasFolded: false },
      { id: 'folded', seatIndex: 1, totalContributed: 150, hasFolded: true },
      { id: 'mid', seatIndex: 2, totalContributed: 300, hasFolded: false },
      { id: 'big', seatIndex: 3, totalContributed: 500, hasFolded: false },
    ]);

    expect(totalPotValue(pots)).toBe(1050);
    expect(pots).toHaveLength(3);

    // Main pot: 100 from all 4 players = 400, eligible: short, mid, big
    expect(pots[0].amount).toBe(400);
    expect(pots[0].eligiblePlayerIds).toEqual(['big', 'mid', 'short']);

    // Side pot 1: (150-100) from folded, mid, big (=150) + (300-150) from mid, big (=300) = 450
    expect(pots[1].amount).toBe(450);
    expect(pots[1].eligiblePlayerIds).toEqual(['big', 'mid']);

    // Side pot 2 (uncalled excess): 200 from big only
    expect(pots[2].amount).toBe(200);
    expect(pots[2].eligiblePlayerIds).toEqual(['big']);
  });

  it('splits pots evenly and assigns odd chip clockwise from dealer button', () => {
    const seats = new Map([
      ['p0', 0],
      ['p1', 1],
      ['p2', 2],
    ]);
    // Dealer at seat 0 -> seat 1 is first clockwise after button
    const { shares, oddChipRecipientId } = splitPotAmount(101, ['p0', 'p1'], seats, 0, 6);
    expect(shares.get('p1')).toBe(51);
    expect(shares.get('p0')).toBe(50);
    expect(oddChipRecipientId).toBe('p1');
  });
});
