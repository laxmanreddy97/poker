# AI Strategy Architecture

POKER LAB isolates all AI decision-making behind the server-side `PokerAIStrategy` interface so future **CFR (Counterfactual Regret Minimization)** or solver-backed strategies can replace or supplement the default heuristic bot without changing:

- The Texas Hold'em game engine (`server/src/poker/*`)
- Socket.IO event contracts (`server/src/sockets/*`)
- Any React frontend component (`client/src/*`)

## Module Layout

| File | Responsibility |
|---|---|
| `strategy.ts` | Canonical `PokerAIStrategy` interface contract |
| `handStrength.ts` | Preflop Chen heuristic & fair postflop Monte Carlo equity estimator |
| `heuristicBot.ts` | Default `HeuristicPokerBot` (`heuristic-v1`, `isGtoCertified: false`) with Conservative / Balanced / Aggressive profiles |
| `index.ts` | Strategy registry and `createAIStrategy(strategyId?)` factory (reads `AI_STRATEGY` env var) |

## Security & Validation Guarantees

1. **Fair Observation Isolation:** `RoomManager.runBotTurn()` constructs a cloned `BotObservation` containing **only** the bot's own two hole cards, public community cards, betting context, legal actions, and recent public log entries. Strategies never receive opponent hole cards or the deck.
2. **Authoritative Action Validation:** Every action returned by a strategy goes through `RoomManager.executeAction()` → `PokerEngine.applyAction()`. A strategy cannot bypass turn checks, minimum-raise rules, or chip-stack limits.
3. **Crash & Invalid-Action Containment:** If a strategy throws an exception or returns an illegal action, `RoomManager` falls back safely to `check` (when free) or `fold`.

## How to Replace the Heuristic Strategy with a CFR Implementation

1. **Create a separate module** (do not modify `heuristicBot.ts`):
   ```ts
   // server/src/ai/cfrStrategy.ts
   import type { PokerAIStrategy } from './strategy';
   import type { BotObservation, BotProfile, PlayerAction } from '../types/poker';

   export class CfrPokerBot implements PokerAIStrategy {
     public readonly id = 'cfr-v1';
     public readonly name = 'CFR Strategy Engine v1';
     public readonly isGtoCertified = false; // Set true only if formally verified

     public decide(observation: BotObservation, profile: BotProfile): PlayerAction {
       // 1. Map observation (holeCards, communityCards, stage, pot, stack, recentActions)
       //    to an information set key.
       // 2. Look up mixed-strategy action probabilities from your trained policy/blueprint.
       // 3. Sample an action constrained to observation.legalActions.
       return observation.legalActions.canCheck
         ? { type: 'check' }
         : { type: 'fold' };
     }
   }
   ```
2. **Register it in `server/src/ai/index.ts`:**
   ```ts
   import { CfrPokerBot } from './cfrStrategy';

   const STRATEGY_REGISTRY: Record<string, StrategyFactory> = {
     'heuristic-v1': () => new HeuristicPokerBot(),
     'cfr-v1': () => new CfrPokerBot(),
   };
   ```
3. **Activate it via environment variable** (no code changes to `RoomManager`, `PokerEngine`, Socket.IO, or React):
   ```bash
   AI_STRATEGY=cfr-v1
   ```
   Or inject it directly in tests/custom servers:
   ```ts
   const roomManager = new RoomManager(new CfrPokerBot());
   ```
4. **Add tests in `server/tests/ai.test.ts`** confirming legal actions across all three `BotProfile` modes and chip conservation over multi-hand self-play.
