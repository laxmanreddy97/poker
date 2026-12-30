import { createShuffledDeck, formatCards } from './deck';
import { compareHandEvaluations, evaluateBestHand } from './evaluator';
import { calculatePots, splitPotAmount, totalPotValue } from './pots';
import type {
  ActionLogEntry,
  BotProfile,
  Card,
  GameStage,
  GameStateView,
  HandEvaluation,
  HandHistoryRecord,
  LegalActions,
  PlayerAction,
  PlayerState,
  Pot,
  PublicPlayerView,
  RoomConfig,
} from '../types/poker';

export const DEFAULT_ROOM_CONFIG: RoomConfig = {
  smallBlind: 5,
  bigBlind: 10,
  startingStack: 1000,
  maxSeats: 6,
  turnTimeoutSec: 30,
  autoNextHandSec: 0,
};

let logCounter = 0;
function nextLogId(): string {
  logCounter += 1;
  return `log_${Date.now()}_${logCounter}`;
}

export interface ActionResult {
  ok: boolean;
  error?: string;
  handCompleted?: boolean;
  stageChanged?: boolean;
  summary?: string;
}

export class PokerEngine {
  public readonly roomCode: string;
  public config: RoomConfig;
  public players: PlayerState[] = [];
  public status: 'lobby' | 'playing' = 'lobby';
  public handNumber = 0;
  public stage: GameStage = 'waiting';
  public dealerSeatIndex = -1;
  public smallBlindSeatIndex = -1;
  public bigBlindSeatIndex = -1;
  public currentTurnSeatIndex: number | null = null;
  public communityCards: Card[] = [];
  public currentBet = 0;
  public lastFullRaiseSize = 0;
  public fullRaiseCounter = 0;
  public lastAggressorId: string | null = null;
  public winners: GameStateView['winners'] = [];
  public showdownCards: Record<string, Card[]> = {};
  public handCompleteReason?: 'fold' | 'showdown';
  public gameLog: ActionLogEntry[] = [];
  public handHistory: HandHistoryRecord[] = [];
  private deck: Card[] = [];
  private currentHandActions: string[] = [];

  constructor(roomCode: string, config?: Partial<RoomConfig>) {
    this.roomCode = roomCode;
    this.config = { ...DEFAULT_ROOM_CONFIG, ...config };
  }

  public updateConfig(partial: Partial<RoomConfig>): void {
    const next: RoomConfig = { ...this.config, ...partial };
    if (next.smallBlind < 1) next.smallBlind = 1;
    if (next.bigBlind <= next.smallBlind) next.bigBlind = next.smallBlind * 2;
    if (next.startingStack < next.bigBlind * 5) next.startingStack = next.bigBlind * 5;
    if (next.maxSeats < 2) next.maxSeats = 2;
    if (next.maxSeats > 6) next.maxSeats = 6;
    if (next.turnTimeoutSec < 10) next.turnTimeoutSec = 10;
    if (next.turnTimeoutSec > 120) next.turnTimeoutSec = 120;
    if (next.autoNextHandSec < 0) next.autoNextHandSec = 0;
    if (next.autoNextHandSec > 30) next.autoNextHandSec = 30;
    this.config = next;
  }

  public addPlayer(params: {
    id: string;
    nickname: string;
    isBot?: boolean;
    botProfile?: BotProfile;
    stack?: number;
  }): PlayerState {
    if (this.players.length >= this.config.maxSeats) {
      throw new Error('Table is full');
    }
    const usedSeats = new Set(this.players.map((p) => p.seatIndex));
    let seatIndex = -1;
    for (let i = 0; i < this.config.maxSeats; i++) {
      if (!usedSeats.has(i)) {
        seatIndex = i;
        break;
      }
    }
    if (seatIndex === -1) {
      throw new Error('No seats available');
    }

    const player: PlayerState = {
      id: params.id,
      nickname: params.nickname,
      seatIndex,
      stack: params.stack ?? this.config.startingStack,
      isBot: params.isBot ?? false,
      botProfile: params.botProfile,
      isConnected: true,
      isSittingOut: false,
      holeCards: [],
      currentBet: 0,
      totalContributed: 0,
      hasFolded: false,
      isAllIn: false,
      hasActedThisStreet: false,
      lastFullRaiseSeen: 0,
    };

    this.players.push(player);
    this.players.sort((a, b) => a.seatIndex - b.seatIndex);
    return player;
  }

  public removePlayer(playerId: string): PlayerState | undefined {
    const idx = this.players.findIndex((p) => p.id === playerId);
    if (idx === -1) return undefined;

    const removed = this.players[idx];
    const wasCurrentTurn = this.currentTurnSeatIndex === removed.seatIndex;
    const handActive =
      this.stage === 'preflop' ||
      this.stage === 'flop' ||
      this.stage === 'turn' ||
      this.stage === 'river';

    // If leaving mid-hand, fold first if they still have live cards
    if (handActive && !removed.hasFolded && removed.holeCards.length > 0) {
      removed.hasFolded = true;
      removed.lastAction = 'Left (Fold)';
      this.appendLog(`${removed.nickname} left and folded their hand.`, 'action', removed);
    }

    this.players.splice(idx, 1);

    if (handActive) {
      const remaining = this.getNonFoldedPlayers();
      if (remaining.length === 1) {
        this.settleFoldWin(remaining[0]);
      } else if (remaining.length === 0) {
        this.stage = 'waiting';
        this.currentTurnSeatIndex = null;
      } else if (wasCurrentTurn) {
        this.advanceTurnOrStreet(removed.seatIndex);
      }
    }

    return removed;
  }

  public getPlayer(playerId: string): PlayerState | undefined {
    return this.players.find((p) => p.id === playerId);
  }

  public getEligibleForNextHand(): PlayerState[] {
    return this.players.filter((p) => p.stack > 0 && !p.isSittingOut);
  }

  public canStartGame(): boolean {
    return this.getEligibleForNextHand().length >= 2;
  }

  public getCurrentTurnPlayer(): PlayerState | undefined {
    if (this.currentTurnSeatIndex === null) return undefined;
    return this.players.find((p) => p.seatIndex === this.currentTurnSeatIndex);
  }

  public resetStacksForNewGame(): void {
    for (const p of this.players) {
      p.stack = this.config.startingStack;
      p.isSittingOut = false;
    }
  }

  public startNewHand(): ActionResult {
    const eligible = this.getEligibleForNextHand().sort((a, b) => a.seatIndex - b.seatIndex);
    if (eligible.length < 2) {
      this.stage = 'waiting';
      this.currentTurnSeatIndex = null;
      return { ok: false, error: 'Need at least 2 players with chips to start a hand.' };
    }

    this.status = 'playing';
    this.handNumber += 1;
    this.stage = 'posting_blinds';
    this.deck = createShuffledDeck();
    this.communityCards = [];
    this.winners = [];
    this.showdownCards = {};
    this.handCompleteReason = undefined;
    this.currentHandActions = [];
    this.currentBet = 0;
    this.lastFullRaiseSize = this.config.bigBlind;
    this.fullRaiseCounter = 0;
    this.lastAggressorId = null;

    // Reset all players' hand state
    for (const p of this.players) {
      p.holeCards = [];
      p.currentBet = 0;
      p.totalContributed = 0;
      p.hasFolded = p.stack <= 0 || p.isSittingOut;
      p.isAllIn = false;
      p.hasActedThisStreet = false;
      p.lastFullRaiseSeen = 0;
      p.lastAction = undefined;
      p.lastActionType = undefined;
      p.revealedCards = undefined;
      p.handDescription = undefined;
    }

    // Rotate dealer button clockwise among eligible players
    if (this.dealerSeatIndex === -1) {
      this.dealerSeatIndex = eligible[0].seatIndex;
    } else {
      const nextDealer = this.findNextInList(eligible, this.dealerSeatIndex);
      this.dealerSeatIndex = nextDealer.seatIndex;
    }

    // Assign Small Blind and Big Blind seats (handles heads-up properly!)
    const dealerPlayer = eligible.find((p) => p.seatIndex === this.dealerSeatIndex)!;
    let sbPlayer: PlayerState;
    let bbPlayer: PlayerState;

    if (eligible.length === 2) {
      sbPlayer = dealerPlayer;
      bbPlayer = this.findNextInList(eligible, sbPlayer.seatIndex);
    } else {
      sbPlayer = this.findNextInList(eligible, dealerPlayer.seatIndex);
      bbPlayer = this.findNextInList(eligible, sbPlayer.seatIndex);
    }

    this.smallBlindSeatIndex = sbPlayer.seatIndex;
    this.bigBlindSeatIndex = bbPlayer.seatIndex;

    this.appendLog(`--- Hand #${this.handNumber} started ---`, 'stage');

    // Post blinds
    this.postBlind(sbPlayer, this.config.smallBlind, 'SB');
    this.postBlind(bbPlayer, this.config.bigBlind, 'BB');
    this.currentBet = this.config.bigBlind;
    this.lastFullRaiseSize = this.config.bigBlind;

    // Deal 2 hole cards to each eligible player in round-robin order starting left of dealer
    const dealOrder = this.getClockwiseOrder(eligible, dealerPlayer.seatIndex);
    for (let round = 0; round < 2; round++) {
      for (const p of dealOrder) {
        const card = this.deck.pop();
        if (!card) throw new Error('Deck exhausted during deal');
        p.holeCards.push(card);
      }
    }

    // Move to preflop
    this.stage = 'preflop';

    // Determine first player to act preflop
    // Heads-up: SB/Dealer acts first. Multi-way: player left of BB acts first.
    const firstActorSeat =
      eligible.length === 2 ? sbPlayer.seatIndex : bbPlayer.seatIndex;
    const firstActor =
      eligible.length === 2
        ? sbPlayer
        : this.findNextActionableFromSeat(firstActorSeat);

    if (!firstActor || this.getActionablePlayers().length === 0) {
      this.runOutBoardToShowdown();
      return { ok: true, handCompleted: true, stageChanged: true };
    }

    if (firstActor.isAllIn) {
      const next = this.findNextActionableFromSeat(firstActor.seatIndex);
      if (!next) {
        this.runOutBoardToShowdown();
        return { ok: true, handCompleted: true, stageChanged: true };
      }
      this.currentTurnSeatIndex = next.seatIndex;
    } else {
      this.currentTurnSeatIndex = firstActor.seatIndex;
    }

    return { ok: true, stageChanged: true };
  }

  private postBlind(player: PlayerState, blindAmount: number, label: 'SB' | 'BB'): void {
    const posted = Math.min(player.stack, blindAmount);
    player.stack -= posted;
    player.currentBet += posted;
    player.totalContributed += posted;
    if (player.stack === 0) {
      player.isAllIn = true;
      player.lastAction = `${label} ${posted} (All-in)`;
    } else {
      player.lastAction = `${label} ${posted}`;
    }
    player.lastActionType = 'blind';
    this.appendLog(
      `${player.nickname} posts ${label === 'SB' ? 'small blind' : 'big blind'} (${posted}).`,
      'blind',
      player
    );
  }

  public getLegalActions(playerId: string): LegalActions | null {
    if (
      this.stage !== 'preflop' &&
      this.stage !== 'flop' &&
      this.stage !== 'turn' &&
      this.stage !== 'river'
    ) {
      return null;
    }

    const player = this.getPlayer(playerId);
    if (!player || player.seatIndex !== this.currentTurnSeatIndex) return null;
    if (player.hasFolded || player.isAllIn || player.stack <= 0) return null;

    const toCall = Math.max(0, this.currentBet - player.currentBet);
    const maxBetOrRaise = player.currentBet + player.stack;
    const canCheck = toCall === 0;
    const canCall = toCall > 0 && player.stack > 0;
    const callAmount = Math.min(toCall, player.stack);
    const canFold = toCall > 0; // Allow fold strictly when facing a bet

    const hasOtherActionableOpponent = this.players.some(
      (p) => p.id !== player.id && !p.hasFolded && !p.isAllIn && p.stack > 0
    );

    const reopenedForPlayer =
      !player.hasActedThisStreet || player.lastFullRaiseSeen < this.fullRaiseCounter;

    const isBet = this.currentBet === 0;
    const minRaiseTotal = isBet
      ? this.config.bigBlind
      : this.currentBet + Math.max(this.lastFullRaiseSize, this.config.bigBlind);

    // Player can bet/raise only if they have chips strictly above currentBet, action is open to them,
    // and there is at least one opponent who can still act (or they're facing a bet that's not just calling all-in).
    const canIncreaseWager =
      maxBetOrRaise > this.currentBet &&
      reopenedForPlayer &&
      hasOtherActionableOpponent;

    const canBet = isBet && canIncreaseWager;
    const canRaise = !isBet && canIncreaseWager;

    const effectiveMin = Math.min(minRaiseTotal, maxBetOrRaise);

    return {
      canFold,
      canCheck,
      canCall,
      callAmount,
      canBet,
      canRaise,
      minBetOrRaise: effectiveMin,
      maxBetOrRaise,
      canAllIn: player.stack > 0,
      allInAmount: player.stack,
    };
  }

  public applyAction(playerId: string, action: PlayerAction): ActionResult {
    if (
      this.stage !== 'preflop' &&
      this.stage !== 'flop' &&
      this.stage !== 'turn' &&
      this.stage !== 'river'
    ) {
      return { ok: false, error: 'No active betting round.' };
    }

    const player = this.getPlayer(playerId);
    if (!player) {
      return { ok: false, error: 'Player not found.' };
    }
    if (player.seatIndex !== this.currentTurnSeatIndex) {
      return { ok: false, error: 'It is not your turn.' };
    }
    if (player.hasFolded || player.isAllIn) {
      return { ok: false, error: 'Player cannot act.' };
    }

    const legal = this.getLegalActions(playerId);
    if (!legal) {
      return { ok: false, error: 'No legal actions available.' };
    }

    const prevBet = this.currentBet;
    let actionSummary = '';

    switch (action.type) {
      case 'fold': {
        player.hasFolded = true;
        player.hasActedThisStreet = true;
        player.lastFullRaiseSeen = this.fullRaiseCounter;
        player.lastAction = 'Fold';
        player.lastActionType = 'fold';
        actionSummary = `${player.nickname} folds.`;
        this.appendLog(actionSummary, 'action', player);
        break;
      }

      case 'check': {
        if (!legal.canCheck) {
          return { ok: false, error: 'Cannot check when facing a bet.' };
        }
        player.hasActedThisStreet = true;
        player.lastFullRaiseSeen = this.fullRaiseCounter;
        player.lastAction = 'Check';
        player.lastActionType = 'check';
        actionSummary = `${player.nickname} checks.`;
        this.appendLog(actionSummary, 'action', player);
        break;
      }

      case 'call': {
        if (!legal.canCall) {
          return { ok: false, error: 'Nothing to call.' };
        }
        const paid = Math.min(legal.callAmount, player.stack);
        player.stack -= paid;
        player.currentBet += paid;
        player.totalContributed += paid;
        player.hasActedThisStreet = true;
        player.lastFullRaiseSeen = this.fullRaiseCounter;
        if (player.stack === 0) {
          player.isAllIn = true;
          player.lastAction = `Call ${paid} (All-in)`;
          player.lastActionType = 'all_in';
          actionSummary = `${player.nickname} calls ${paid} (All-in).`;
        } else {
          player.lastAction = `Call ${paid}`;
          player.lastActionType = 'call';
          actionSummary = `${player.nickname} calls ${paid}.`;
        }
        this.appendLog(actionSummary, 'action', player);
        break;
      }

      case 'bet': {
        if (!legal.canBet) {
          return { ok: false, error: 'Cannot bet right now.' };
        }
        const target = Math.floor(action.amount ?? NaN);
        if (!Number.isFinite(target) || target < legal.minBetOrRaise || target > legal.maxBetOrRaise) {
          return {
            ok: false,
            error: `Bet must be between ${legal.minBetOrRaise} and ${legal.maxBetOrRaise}.`,
          };
        }
        const add = target - player.currentBet;
        player.stack -= add;
        player.currentBet = target;
        player.totalContributed += add;
        this.currentBet = target;
        if (target >= this.config.bigBlind) {
          this.lastFullRaiseSize = target;
          this.fullRaiseCounter += 1;
        }
        this.lastAggressorId = player.id;
        player.hasActedThisStreet = true;
        player.lastFullRaiseSeen = this.fullRaiseCounter;
        if (player.stack === 0) {
          player.isAllIn = true;
          player.lastAction = `Bet ${target} (All-in)`;
          player.lastActionType = 'all_in';
          actionSummary = `${player.nickname} bets ${target} (All-in).`;
        } else {
          player.lastAction = `Bet ${target}`;
          player.lastActionType = 'bet';
          actionSummary = `${player.nickname} bets ${target}.`;
        }
        this.appendLog(actionSummary, 'action', player);
        break;
      }

      case 'raise': {
        if (!legal.canRaise) {
          return { ok: false, error: 'Cannot raise right now.' };
        }
        const target = Math.floor(action.amount ?? NaN);
        if (!Number.isFinite(target) || target < legal.minBetOrRaise || target > legal.maxBetOrRaise) {
          return {
            ok: false,
            error: `Raise must be between ${legal.minBetOrRaise} and ${legal.maxBetOrRaise}.`,
          };
        }
        const add = target - player.currentBet;
        const raiseDelta = target - prevBet;
        player.stack -= add;
        player.currentBet = target;
        player.totalContributed += add;
        this.currentBet = target;
        if (raiseDelta >= this.lastFullRaiseSize) {
          this.lastFullRaiseSize = raiseDelta;
          this.fullRaiseCounter += 1;
        }
        this.lastAggressorId = player.id;
        player.hasActedThisStreet = true;
        player.lastFullRaiseSeen = this.fullRaiseCounter;
        if (player.stack === 0) {
          player.isAllIn = true;
          player.lastAction = `Raise to ${target} (All-in)`;
          player.lastActionType = 'all_in';
          actionSummary = `${player.nickname} raises to ${target} (All-in).`;
        } else {
          player.lastAction = `Raise to ${target}`;
          player.lastActionType = 'raise';
          actionSummary = `${player.nickname} raises to ${target}.`;
        }
        this.appendLog(actionSummary, 'action', player);
        break;
      }

      case 'all_in': {
        if (!legal.canAllIn || player.stack <= 0) {
          return { ok: false, error: 'Cannot go all-in.' };
        }
        const add = player.stack;
        const target = player.currentBet + add;
        player.stack = 0;
        player.currentBet = target;
        player.totalContributed += add;
        player.isAllIn = true;

        if (target > prevBet) {
          const raiseDelta = target - prevBet;
          this.currentBet = target;
          if (raiseDelta >= this.lastFullRaiseSize) {
            this.lastFullRaiseSize = raiseDelta;
            this.fullRaiseCounter += 1;
          }
          this.lastAggressorId = player.id;
        }

        player.hasActedThisStreet = true;
        player.lastFullRaiseSeen = this.fullRaiseCounter;
        player.lastAction = `All-in ${target}`;
        player.lastActionType = 'all_in';
        actionSummary = `${player.nickname} goes all-in (${target}).`;
        this.appendLog(actionSummary, 'action', player);
        break;
      }

      default:
        return { ok: false, error: 'Unknown action type.' };
    }

    // Safety invariant: never negative stack
    if (player.stack < 0) {
      player.stack = 0;
    }

    const nonFolded = this.getNonFoldedPlayers();
    if (nonFolded.length === 1) {
      this.settleFoldWin(nonFolded[0]);
      return { ok: true, handCompleted: true, stageChanged: true, summary: actionSummary };
    }

    const prevStage = this.stage;
    this.advanceTurnOrStreet(player.seatIndex);
    const nextStage = this.stage as GameStage;
    const handCompleted = nextStage === 'hand_complete';
    const stageChanged = nextStage !== prevStage;
    return { ok: true, handCompleted, stageChanged, summary: actionSummary };
  }

  private advanceTurnOrStreet(lastSeatIndex: number): void {
    const actionable = this.getActionablePlayers();

    // Check if everyone who can still act has acted and matched the current bet
    const needsToAct = actionable.filter(
      (p) => !p.hasActedThisStreet || p.currentBet < this.currentBet
    );

    if (needsToAct.length > 0) {
      // Find next player clockwise from lastSeatIndex who still needs to act
      const ordered = this.getClockwiseOrder(needsToAct, lastSeatIndex);
      this.currentTurnSeatIndex = ordered[0].seatIndex;
      return;
    }

    // Betting round complete! Check if there is at least 2 players who still have chips to bet.
    const canContinueBetting = this.getNonFoldedPlayers().filter((p) => !p.isAllIn);
    if (canContinueBetting.length <= 1) {
      this.runOutBoardToShowdown();
      return;
    }

    this.advanceToNextStreet();
  }

  private advanceToNextStreet(): void {
    // Reset street state
    for (const p of this.players) {
      p.currentBet = 0;
      p.hasActedThisStreet = false;
      p.lastFullRaiseSeen = 0;
      if (!p.hasFolded && !p.isAllIn) {
        p.lastAction = undefined;
        p.lastActionType = undefined;
      }
    }
    this.currentBet = 0;
    this.lastFullRaiseSize = this.config.bigBlind;
    this.fullRaiseCounter = 0;

    if (this.stage === 'preflop') {
      this.burnCard();
      this.communityCards.push(this.drawCard(), this.drawCard(), this.drawCard());
      this.stage = 'flop';
      this.appendLog(`Flop dealt: ${formatCards(this.communityCards)}`, 'stage');
    } else if (this.stage === 'flop') {
      this.burnCard();
      const card = this.drawCard();
      this.communityCards.push(card);
      this.stage = 'turn';
      this.appendLog(`Turn dealt: ${formatCards([card])}`, 'stage');
    } else if (this.stage === 'turn') {
      this.burnCard();
      const card = this.drawCard();
      this.communityCards.push(card);
      this.stage = 'river';
      this.appendLog(`River dealt: ${formatCards([card])}`, 'stage');
    } else if (this.stage === 'river') {
      this.settleShowdown();
      return;
    }

    // First actionable player clockwise from dealer button acts first postflop
    const nextActor = this.findNextActionableFromSeat(this.dealerSeatIndex);
    if (!nextActor) {
      this.runOutBoardToShowdown();
      return;
    }
    this.currentTurnSeatIndex = nextActor.seatIndex;
  }

  private runOutBoardToShowdown(): void {
    this.currentTurnSeatIndex = null;
    while (this.communityCards.length < 5) {
      this.burnCard();
      if (this.communityCards.length === 0) {
        this.communityCards.push(this.drawCard(), this.drawCard(), this.drawCard());
        this.appendLog(`Flop dealt: ${formatCards(this.communityCards)}`, 'stage');
      } else if (this.communityCards.length === 3) {
        const c = this.drawCard();
        this.communityCards.push(c);
        this.appendLog(`Turn dealt: ${formatCards([c])}`, 'stage');
      } else if (this.communityCards.length === 4) {
        const c = this.drawCard();
        this.communityCards.push(c);
        this.appendLog(`River dealt: ${formatCards([c])}`, 'stage');
      }
    }
    this.settleShowdown();
  }

  private settleFoldWin(winner: PlayerState): void {
    const pots = this.getCurrentPots();
    const total = totalPotValue(pots);
    winner.stack += total;

    this.winners = [
      {
        playerId: winner.id,
        nickname: winner.nickname,
        amount: total,
        potLabel: 'Main Pot',
      },
    ];
    this.showdownCards = {};
    this.handCompleteReason = 'fold';
    this.stage = 'hand_complete';
    this.currentTurnSeatIndex = null;

    this.appendLog(
      `${winner.nickname} wins ${total} chips (everyone else folded).`,
      'winner',
      winner
    );
    this.recordHandHistory(total, [
      {
        potLabel: 'Main Pot',
        amount: total,
        winners: [{ id: winner.id, nickname: winner.nickname, share: total }],
      },
    ]);
  }

  private settleShowdown(): void {
    this.stage = 'showdown';
    this.currentTurnSeatIndex = null;

    const nonFolded = this.getNonFoldedPlayers();
    const evalByPlayer = new Map<string, HandEvaluation>();

    for (const p of nonFolded) {
      const combined = [...p.holeCards, ...this.communityCards];
      const evaluation = evaluateBestHand(combined);
      evalByPlayer.set(p.id, evaluation);
      p.revealedCards = [...p.holeCards];
      p.handDescription = evaluation.name;
      this.showdownCards[p.id] = [...p.holeCards];
    }

    // Calculate pots and refund any uncalled excess (a pot tier with only 1 eligible player)
    const allPots = calculatePots(this.players);
    const seatById = new Map(this.players.map((p) => [p.id, p.seatIndex]));
    const winnersSummary: GameStateView['winners'] = [];
    const historyAwards: HandHistoryRecord['awards'] = [];
    let totalAwardedPot = 0;

    for (const pot of allPots) {
      const eligiblePlayers = pot.eligiblePlayerIds
        .map((id) => this.getPlayer(id))
        .filter((p): p is PlayerState => Boolean(p && !p.hasFolded));

      if (eligiblePlayers.length === 0) continue;

      // Single eligible player = uncalled excess bet returned to them
      if (eligiblePlayers.length === 1) {
        const only = eligiblePlayers[0];
        only.stack += pot.amount;
        this.appendLog(
          `Uncalled bet of ${pot.amount} returned to ${only.nickname}.`,
          'system',
          only
        );
        continue;
      }

      totalAwardedPot += pot.amount;

      let bestEval: HandEvaluation | null = null;
      let potWinners: PlayerState[] = [];

      for (const p of eligiblePlayers) {
        const ev = evalByPlayer.get(p.id)!;
        if (!bestEval) {
          bestEval = ev;
          potWinners = [p];
        } else {
          const cmp = compareHandEvaluations(ev, bestEval);
          if (cmp > 0) {
            bestEval = ev;
            potWinners = [p];
          } else if (cmp === 0) {
            potWinners.push(p);
          }
        }
      }

      const { shares } = splitPotAmount(
        pot.amount,
        potWinners.map((w) => w.id),
        seatById,
        this.dealerSeatIndex,
        this.config.maxSeats
      );

      const awardWinners: { id: string; nickname: string; share: number }[] = [];
      for (const w of potWinners) {
        const share = shares.get(w.id) ?? 0;
        w.stack += share;
        awardWinners.push({ id: w.id, nickname: w.nickname, share });
        winnersSummary.push({
          playerId: w.id,
          nickname: w.nickname,
          amount: share,
          handName: bestEval?.name,
          potLabel: pot.label,
          winningCards: bestEval?.bestFive,
        });
      }

      const names = awardWinners.map((w) => `${w.nickname} (${w.share})`).join(', ');
      this.appendLog(
        `${pot.label} (${pot.amount}): ${names} with ${bestEval?.name}.`,
        'winner'
      );

      historyAwards.push({
        potLabel: pot.label,
        amount: pot.amount,
        winners: awardWinners,
        handName: bestEval?.name,
        cards: bestEval?.bestFive,
      });
    }

    this.winners = winnersSummary;
    this.handCompleteReason = 'showdown';
    this.stage = 'hand_complete';

    this.recordHandHistory(totalAwardedPot, historyAwards);
  }

  private recordHandHistory(totalPot: number, awards: HandHistoryRecord['awards']): void {
    const summaryParts = awards.map((a) => {
      const winnerNames = a.winners.map((w) => `${w.nickname} (+${w.share})`).join(', ');
      return a.handName ? `${winnerNames} — ${a.handName}` : winnerNames;
    });

    const record: HandHistoryRecord = {
      handNumber: this.handNumber,
      timestamp: Date.now(),
      communityCards: [...this.communityCards],
      totalPot,
      awards,
      summary: summaryParts.join(' | '),
      actions: [...this.currentHandActions],
    };

    this.handHistory.unshift(record);
    if (this.handHistory.length > 50) {
      this.handHistory.length = 50;
    }
  }

  public getCurrentPots(): Pot[] {
    return calculatePots(this.players);
  }

  public getTotalPot(): number {
    return totalPotValue(this.getCurrentPots());
  }

  private getNonFoldedPlayers(): PlayerState[] {
    return this.players.filter((p) => !p.hasFolded && p.holeCards.length > 0);
  }

  private getActionablePlayers(): PlayerState[] {
    return this.players.filter(
      (p) => !p.hasFolded && !p.isAllIn && p.stack > 0 && p.holeCards.length > 0
    );
  }

  private findNextInList(list: readonly PlayerState[], fromSeat: number): PlayerState {
    const sorted = [...list].sort((a, b) => a.seatIndex - b.seatIndex);
    for (const p of sorted) {
      if (p.seatIndex > fromSeat) return p;
    }
    return sorted[0];
  }

  private getClockwiseOrder(list: readonly PlayerState[], afterSeat: number): PlayerState[] {
    const sorted = [...list].sort((a, b) => a.seatIndex - b.seatIndex);
    const after = sorted.filter((p) => p.seatIndex > afterSeat);
    const beforeOrEq = sorted.filter((p) => p.seatIndex <= afterSeat);
    return [...after, ...beforeOrEq];
  }

  private findNextActionableFromSeat(fromSeat: number): PlayerState | null {
    const actionable = this.getActionablePlayers();
    if (actionable.length === 0) return null;
    const ordered = this.getClockwiseOrder(actionable, fromSeat);
    return ordered[0];
  }

  private burnCard(): void {
    this.deck.pop();
  }

  private drawCard(): Card {
    const card = this.deck.pop();
    if (!card) throw new Error('Deck exhausted');
    return card;
  }

  public appendLog(
    message: string,
    kind: ActionLogEntry['kind'],
    player?: PlayerState
  ): void {
    const entry: ActionLogEntry = {
      id: nextLogId(),
      timestamp: Date.now(),
      handNumber: this.handNumber,
      stage: this.stage,
      playerId: player?.id,
      playerName: player?.nickname,
      message,
      kind,
    };
    this.gameLog.push(entry);
    if (this.gameLog.length > 150) {
      this.gameLog.shift();
    }
    if (kind === 'action' || kind === 'blind' || kind === 'winner' || kind === 'stage') {
      this.currentHandActions.push(message);
    }
  }

  /**
   * Builds a strictly isolated player-specific view of the game state.
   * NEVER leaks another player's unrevealed hole cards or deck contents.
   */
  public getPlayerView(params: {
    viewerId: string;
    hostId: string;
    turnDeadline: number | null;
    nextHandAt: number | null;
    chat: GameStateView['chat'];
  }): GameStateView {
    const pots = this.getCurrentPots();
    const totalPot = totalPotValue(pots);
    const winnerTotals = new Map<string, number>();
    for (const w of this.winners) {
      winnerTotals.set(w.playerId, (winnerTotals.get(w.playerId) ?? 0) + w.amount);
    }

    const revealAtShowdown =
      this.stage === 'showdown' ||
      (this.stage === 'hand_complete' && this.handCompleteReason === 'showdown');

    const playerViews: PublicPlayerView[] = this.players.map((p) => {
      const isSelf = p.id === params.viewerId;
      const shouldShowCards =
        (isSelf && p.holeCards.length > 0) ||
        (revealAtShowdown && !p.hasFolded && p.revealedCards && p.revealedCards.length > 0);

      const cardsToSend = shouldShowCards
        ? isSelf
          ? p.holeCards.map((c) => ({ ...c }))
          : p.revealedCards!.map((c) => ({ ...c }))
        : undefined;

      return {
        id: p.id,
        nickname: p.nickname,
        seatIndex: p.seatIndex,
        stack: p.stack,
        isBot: p.isBot,
        botProfile: p.botProfile,
        isConnected: p.isConnected,
        isHost: p.id === params.hostId,
        isDealer: p.seatIndex === this.dealerSeatIndex,
        isSmallBlind: p.seatIndex === this.smallBlindSeatIndex,
        isBigBlind: p.seatIndex === this.bigBlindSeatIndex,
        isCurrentTurn: p.seatIndex === this.currentTurnSeatIndex,
        currentBet: p.currentBet,
        totalContributed: p.totalContributed,
        hasFolded: p.hasFolded,
        isAllIn: p.isAllIn,
        hasCards: p.holeCards.length > 0 && !p.hasFolded,
        cardCount: p.hasFolded ? 0 : p.holeCards.length,
        ...(cardsToSend ? { holeCards: cardsToSend } : {}),
        lastAction: p.lastAction,
        lastActionType: p.lastActionType,
        handDescription: revealAtShowdown && !p.hasFolded ? p.handDescription : undefined,
        isWinner: winnerTotals.has(p.id),
        wonAmount: winnerTotals.get(p.id),
      };
    });

    const currentTurnPlayer = this.getCurrentTurnPlayer();

    return {
      roomCode: this.roomCode,
      status: this.status,
      config: { ...this.config },
      hostId: params.hostId,
      selfPlayerId: params.viewerId,
      handNumber: this.handNumber,
      stage: this.stage,
      dealerSeatIndex: this.dealerSeatIndex,
      smallBlindSeatIndex: this.smallBlindSeatIndex,
      bigBlindSeatIndex: this.bigBlindSeatIndex,
      currentTurnSeatIndex: this.currentTurnSeatIndex,
      currentTurnPlayerId: currentTurnPlayer?.id ?? null,
      turnDeadline: params.turnDeadline,
      communityCards: this.communityCards.map((c) => ({ ...c })),
      totalPot,
      pots,
      currentBet: this.currentBet,
      minRaise: this.lastFullRaiseSize,
      players: playerViews,
      legalActions: this.getLegalActions(params.viewerId),
      winners: this.winners.map((w) => ({
        ...w,
        winningCards: w.winningCards?.map((c) => ({ ...c })),
      })),
      showdownCards: revealAtShowdown
        ? Object.fromEntries(
            Object.entries(this.showdownCards).map(([k, v]) => [k, v.map((c) => ({ ...c }))])
          )
        : {},
      handCompleteReason: this.handCompleteReason,
      nextHandAt: params.nextHandAt,
      canStartGame: this.canStartGame(),
      gameLog: this.gameLog.slice(-60),
      handHistory: this.handHistory.slice(0, 20),
      chat: params.chat.slice(-80),
    };
  }

  /**
   * Computes a position ratio in [0, 1] where 0 = earliest (UTG) and 1 = button.
   * Used exclusively by the AI observation builder.
   */
  public getPositionRatio(playerId: string): number {
    const active = this.players.filter((p) => !p.hasFolded && p.holeCards.length > 0);
    if (active.length <= 1) return 1;
    const ordered = this.getClockwiseOrder(active, this.dealerSeatIndex);
    const idx = ordered.findIndex((p) => p.id === playerId);
    if (idx === -1) return 0.5;
    return idx / (ordered.length - 1);
  }
}
