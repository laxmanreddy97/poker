import { HeuristicPokerBot } from './heuristicBot';
import type { PokerAIStrategy } from './strategy';

export type { PokerAIStrategy } from './strategy';
export { HeuristicPokerBot } from './heuristicBot';

export type StrategyFactory = () => PokerAIStrategy;

const STRATEGY_REGISTRY: Record<string, StrategyFactory> = {
  'heuristic-v1': () => new HeuristicPokerBot(),
  // Future CFR / GTO strategy modules register here, e.g.:
  // 'cfr-v1': () => new CfrPokerBot(),
};

export const DEFAULT_AI_STRATEGY_ID = 'heuristic-v1';

/**
 * Resolves a server-side AI strategy by id (or AI_STRATEGY env var).
 * Keeps RoomManager decoupled from concrete heuristic or future CFR/GTO implementations.
 */
export function createAIStrategy(strategyId?: string): PokerAIStrategy {
  const id = (strategyId ?? process.env.AI_STRATEGY ?? DEFAULT_AI_STRATEGY_ID).trim();
  const factory = STRATEGY_REGISTRY[id];
  if (!factory) {
    const known = Object.keys(STRATEGY_REGISTRY).join(', ');
    throw new Error(`Unknown AI strategy "${id}". Registered strategies: ${known}`);
  }
  return factory();
}

export function listRegisteredAIStrategies(): string[] {
  return Object.keys(STRATEGY_REGISTRY);
}
