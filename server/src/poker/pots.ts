import type { Pot, PotAward } from '../types/poker';

export interface PotContributor {
  id: string;
  seatIndex: number;
  totalContributed: number;
  hasFolded: boolean;
}

/**
 * Calculates main pot and side pots from players' total contributions.
 * Folded players' chips stay in the pots they contributed to, but they are never eligible to win.
 * Consecutive pot tiers with the exact same eligible player set are merged automatically.
 */
export function calculatePots(contributors: readonly PotContributor[]): Pot[] {
  const activeWithContribution = contributors.filter((p) => p.totalContributed > 0);
  if (activeWithContribution.length === 0) return [];

  const nonFoldedLevels = Array.from(
    new Set(
      activeWithContribution
        .filter((p) => !p.hasFolded)
        .map((p) => p.totalContributed)
    )
  ).sort((a, b) => a - b);

  // If somehow every contributor folded, treat max contribution as single pot level
  const levels =
    nonFoldedLevels.length > 0
      ? nonFoldedLevels
      : [Math.max(...activeWithContribution.map((p) => p.totalContributed))];

  const rawPots: { amount: number; eligiblePlayerIds: string[] }[] = [];
  let prevLevel = 0;

  for (const level of levels) {
    if (level <= prevLevel) continue;
    let amount = 0;
    for (const p of activeWithContribution) {
      const slice = Math.min(p.totalContributed, level) - Math.min(p.totalContributed, prevLevel);
      if (slice > 0) amount += slice;
    }
    const eligible = activeWithContribution
      .filter((p) => !p.hasFolded && p.totalContributed >= level)
      .map((p) => p.id)
      .sort();

    if (amount > 0) {
      const prevPot = rawPots[rawPots.length - 1];
      const sameEligible =
        prevPot &&
        prevPot.eligiblePlayerIds.length === eligible.length &&
        prevPot.eligiblePlayerIds.every((id, idx) => id === eligible[idx]);

      if (sameEligible) {
        prevPot.amount += amount;
      } else {
        rawPots.push({ amount, eligiblePlayerIds: eligible });
      }
    }
    prevLevel = level;
  }

  // Handle excess contribution above highest non-folded level (dead money from folded player)
  const maxContributed = Math.max(...activeWithContribution.map((p) => p.totalContributed));
  if (maxContributed > prevLevel) {
    let extra = 0;
    for (const p of activeWithContribution) {
      if (p.totalContributed > prevLevel) {
        extra += p.totalContributed - prevLevel;
      }
    }
    if (extra > 0 && rawPots.length > 0) {
      rawPots[rawPots.length - 1].amount += extra;
    }
  }

  return rawPots.map((pot, index) => ({
    ...pot,
    label: index === 0 ? 'Main Pot' : `Side Pot ${index}`,
  }));
}

/**
 * Distributes a pot equally among tied winners.
 * Any odd chip goes to the winner closest clockwise after the dealer button seat.
 */
export function splitPotAmount(
  potAmount: number,
  winnerIds: readonly string[],
  seatByPlayerId: ReadonlyMap<string, number>,
  dealerSeatIndex: number,
  maxSeats: number
): { shares: Map<string, number>; oddChipRecipientId?: string } {
  const shares = new Map<string, number>();
  if (winnerIds.length === 0 || potAmount <= 0) {
    return { shares };
  }

  const baseShare = Math.floor(potAmount / winnerIds.length);
  const remainder = potAmount - baseShare * winnerIds.length;

  for (const id of winnerIds) {
    shares.set(id, baseShare);
  }

  let oddChipRecipientId: string | undefined;
  if (remainder > 0) {
    const ordered = [...winnerIds].sort((a, b) => {
      const seatA = seatByPlayerId.get(a) ?? 0;
      const seatB = seatByPlayerId.get(b) ?? 0;
      const distA = (seatA - dealerSeatIndex + maxSeats) % maxSeats || maxSeats;
      const distB = (seatB - dealerSeatIndex + maxSeats) % maxSeats || maxSeats;
      return distA - distB;
    });

    for (let i = 0; i < remainder; i++) {
      const targetId = ordered[i % ordered.length];
      shares.set(targetId, (shares.get(targetId) ?? 0) + 1);
      if (i === 0) oddChipRecipientId = targetId;
    }
  }

  return { shares, oddChipRecipientId };
}

export function totalPotValue(pots: readonly Pot[]): number {
  return pots.reduce((sum, p) => sum + p.amount, 0);
}

export type { PotAward };
