import { estimateEquity, preflopHandStrength } from './handStrength';
import type { PokerAIStrategy } from './strategy';
import type { BotObservation, BotProfile, PlayerAction } from '../types/poker';

interface ProfileParams {
  tightness: number; // Higher = folds more preflop / needs stronger hands
  aggression: number; // Higher = bets/raises more frequently
  bluffFrequency: number; // Chance to bluff with weak equity
  callTolerance: number; // Pot-odds slack
  sizingMultiplier: number; // Preferred bet/raise sizing factor
}

const PROFILE_PARAMS: Record<BotProfile, ProfileParams> = {
  conservative: {
    tightness: 0.12,
    aggression: 0.28,
    bluffFrequency: 0.04,
    callTolerance: -0.02,
    sizingMultiplier: 0.55,
  },
  balanced: {
    tightness: 0.02,
    aggression: 0.52,
    bluffFrequency: 0.12,
    callTolerance: 0.04,
    sizingMultiplier: 0.72,
  },
  aggressive: {
    tightness: -0.08,
    aggression: 0.78,
    bluffFrequency: 0.24,
    callTolerance: 0.1,
    sizingMultiplier: 0.95,
  },
};

function clampAmount(amount: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, Math.round(amount)));
}

/**
 * Heuristic probability-based Texas Hold'em strategy.
 * NOTE: This is explicitly a heuristic strategy, NOT a GTO-certified solver.
 */
export class HeuristicPokerBot implements PokerAIStrategy {
  public readonly id = 'heuristic-v1';
  public readonly name = 'Heuristic Poker Engine v1';
  public readonly isGtoCertified = false;

  public decide(obs: BotObservation, profile: BotProfile): PlayerAction {
    const { legalActions } = obs;
    const params = PROFILE_PARAMS[profile] ?? PROFILE_PARAMS.balanced;

    // Noise for controlled randomization so bots don't play identically every time
    const noise = (Math.random() - 0.5) * 0.1;

    const rawStrength =
      obs.stage === 'preflop'
        ? preflopHandStrength(obs.holeCards)
        : estimateEquity(obs.holeCards, obs.communityCards, obs.activeOpponents);

    // Position bonus: late position (button/cutoff) boosts playable range slightly
    const positionBonus = (obs.positionRatio - 0.5) * 0.08;
    const effectiveStrength = Math.max(
      0.01,
      Math.min(0.99, rawStrength + positionBonus - params.tightness + noise)
    );

    const potAfterCall = obs.potSize + obs.amountToCall;
    const potOdds = potAfterCall > 0 ? obs.amountToCall / potAfterCall : 0;
    const spr = obs.potSize > 0 ? obs.stack / obs.potSize : 20;

    // Decision roll for aggression / bluffing
    const roll = Math.random();

    // Case 1: Facing NO bet (can check or bet)
    if (legalActions.canCheck) {
      const shouldValueBet =
        effectiveStrength > 0.62 - params.aggression * 0.15 &&
        roll < params.aggression + (effectiveStrength - 0.5);
      const shouldBluffBet =
        obs.stage !== 'preflop' &&
        roll < params.bluffFrequency * (0.6 + obs.positionRatio * 0.6);

      if ((shouldValueBet || shouldBluffBet) && legalActions.canBet) {
        const baseBet =
          obs.stage === 'preflop'
            ? obs.bigBlind * (2.5 + params.sizingMultiplier)
            : Math.max(obs.bigBlind, obs.potSize * (0.4 + params.sizingMultiplier * 0.45));
        const jitter = 0.85 + Math.random() * 0.35;
        const target = clampAmount(
          obs.myCurrentBet + baseBet * jitter,
          legalActions.minBetOrRaise,
          legalActions.maxBetOrRaise
        );

        // If target is virtually all-in, emit all_in cleanly
        if (target >= legalActions.maxBetOrRaise) {
          return { type: 'all_in' };
        }
        return { type: 'bet', amount: target };
      }

      return { type: 'check' };
    }

    // Case 2: Facing a bet / raise
    const requiredEquity = potOdds - params.callTolerance;
    const facingSmallBet = obs.amountToCall <= obs.bigBlind * 2 && obs.amountToCall <= obs.stack * 0.15;
    const facingHugeBet = obs.amountToCall >= obs.stack * 0.55;

    // Strong hand: raise or shove for value
    const wantRaise =
      effectiveStrength > 0.74 - params.aggression * 0.12 &&
      roll < params.aggression + 0.15;
    const wantBluffRaise =
      obs.stage !== 'preflop' &&
      !facingHugeBet &&
      roll < params.bluffFrequency * 0.55;

    if ((wantRaise || wantBluffRaise) && legalActions.canRaise) {
      const raiseBase =
        obs.stage === 'preflop'
          ? obs.currentBet * (2.2 + params.sizingMultiplier * 0.7)
          : obs.currentBet +
            Math.max(
              obs.amountToCall,
              obs.potSize * (0.5 + params.sizingMultiplier * 0.5)
            );
      const jitter = 0.85 + Math.random() * 0.35;
      const target = clampAmount(
        raiseBase * jitter,
        legalActions.minBetOrRaise,
        legalActions.maxBetOrRaise
      );

      // Go all-in only with strong equity or low SPR
      if (target >= legalActions.maxBetOrRaise) {
        if (effectiveStrength > 0.72 || spr < 2.2) {
          return { type: 'all_in' };
        }
        return legalActions.canCall ? { type: 'call' } : { type: 'fold' };
      }
      return { type: 'raise', amount: target };
    }

    // Profitable call based on pot odds & heuristic strength
    if (
      legalActions.canCall &&
      (effectiveStrength >= requiredEquity ||
        (facingSmallBet && effectiveStrength > 0.34 - params.callTolerance))
    ) {
      // Avoid calling off entire stack with mediocre marginal hand
      if (facingHugeBet && effectiveStrength < 0.62 - params.callTolerance * 0.4) {
        return legalActions.canFold ? { type: 'fold' } : { type: 'call' };
      }
      return { type: 'call' };
    }

    // Rare heroic bluff call? No, respect fold threshold cleanly.
    if (legalActions.canFold) {
      return { type: 'fold' };
    }
    return legalActions.canCheck ? { type: 'check' } : { type: 'call' };
  }
}
