import type { BotObservation, BotProfile, PlayerAction } from '../types/poker';

/**
 * Pluggable AI strategy contract.
 * Designed so a future CFR (Counterfactual Regret Minimization) engine or solver
 * can replace or supplement the heuristic bot without changing the game engine,
 * Socket.IO protocol, or frontend UI.
 */
export interface PokerAIStrategy {
  readonly id: string;
  readonly name: string;
  readonly isGtoCertified: boolean;
  decide(observation: BotObservation, profile: BotProfile): PlayerAction;
}
