export type Suit = 's' | 'h' | 'd' | 'c';
export type Rank = 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12 | 13 | 14; // 11=J, 12=Q, 13=K, 14=A

export interface Card {
  suit: Suit;
  rank: Rank;
}

export type BotProfile = 'conservative' | 'balanced' | 'aggressive';

export type GameStage =
  | 'waiting'
  | 'posting_blinds'
  | 'preflop'
  | 'flop'
  | 'turn'
  | 'river'
  | 'showdown'
  | 'hand_complete';

export type PlayerActionType = 'fold' | 'check' | 'call' | 'bet' | 'raise' | 'all_in';

export interface PlayerAction {
  type: PlayerActionType;
  amount?: number; // Total bet amount on current street for bet/raise; ignored for fold/check/call/all_in
}

export type HandCategory =
  | 'high_card'
  | 'one_pair'
  | 'two_pair'
  | 'three_of_a_kind'
  | 'straight'
  | 'flush'
  | 'full_house'
  | 'four_of_a_kind'
  | 'straight_flush'
  | 'royal_flush';

export interface HandEvaluation {
  rankValue: number; // 0..9 (high_card..royal_flush)
  category: HandCategory;
  name: string;
  tiebreakers: number[]; // Descending comparison array
  bestFive: Card[];
}

export interface Pot {
  amount: number;
  eligiblePlayerIds: string[];
  label: string; // "Main Pot", "Side Pot 1", etc.
}

export interface PotAward {
  potLabel: string;
  amount: number;
  winnerIds: string[];
  winningHandName?: string;
  winningCards?: Card[];
  oddChipRecipientId?: string;
}

export interface LegalActions {
  canFold: boolean;
  canCheck: boolean;
  canCall: boolean;
  callAmount: number;
  canBet: boolean;
  canRaise: boolean;
  minBetOrRaise: number; // Minimum total street bet to bet/raise
  maxBetOrRaise: number; // Player's currentStreetBet + stack (all-in total)
  canAllIn: boolean;
  allInAmount: number; // Additional chips player would put in
}

export interface PlayerState {
  id: string;
  nickname: string;
  seatIndex: number; // 0..5
  stack: number;
  isBot: boolean;
  botProfile?: BotProfile;
  isConnected: boolean;
  isSittingOut: boolean;
  // Hand-scoped state
  holeCards: Card[];
  currentBet: number; // Chips contributed on current betting street
  totalContributed: number; // Chips contributed across entire hand
  hasFolded: boolean;
  isAllIn: boolean;
  hasActedThisStreet: boolean;
  lastFullRaiseSeen: number; // Tracks whether a short all-in reopened betting for this player
  lastAction?: string;
  lastActionType?: PlayerActionType | 'blind' | 'ante';
  revealedCards?: Card[];
  handDescription?: string;
}

export interface PublicPlayerView {
  id: string;
  nickname: string;
  seatIndex: number;
  stack: number;
  isBot: boolean;
  botProfile?: BotProfile;
  isConnected: boolean;
  isHost: boolean;
  isDealer: boolean;
  isSmallBlind: boolean;
  isBigBlind: boolean;
  isCurrentTurn: boolean;
  currentBet: number;
  totalContributed: number;
  hasFolded: boolean;
  isAllIn: boolean;
  hasCards: boolean;
  cardCount: number; // 0 or 2
  holeCards?: Card[]; // ONLY populated for the requesting player OR at showdown for non-folded players
  lastAction?: string;
  lastActionType?: PlayerActionType | 'blind' | 'ante';
  handDescription?: string;
  isWinner?: boolean;
  wonAmount?: number;
}

export interface RoomConfig {
  smallBlind: number;
  bigBlind: number;
  startingStack: number;
  maxSeats: number;
  turnTimeoutSec: number;
  autoNextHandSec: number; // 0 = manual only
}

export interface ActionLogEntry {
  id: string;
  timestamp: number;
  handNumber: number;
  stage: GameStage;
  playerId?: string;
  playerName?: string;
  message: string;
  kind: 'system' | 'action' | 'stage' | 'winner' | 'blind';
}

export interface HandHistoryRecord {
  handNumber: number;
  timestamp: number;
  communityCards: Card[];
  totalPot: number;
  awards: {
    potLabel: string;
    amount: number;
    winners: { id: string; nickname: string; share: number }[];
    handName?: string;
    cards?: Card[];
  }[];
  summary: string;
  actions: string[];
}

export interface ChatMessage {
  id: string;
  senderId: string;
  senderName: string;
  text: string;
  timestamp: number;
  isSystem?: boolean;
}

export interface GameStateView {
  roomCode: string;
  status: 'lobby' | 'playing';
  config: RoomConfig;
  hostId: string;
  selfPlayerId: string;
  handNumber: number;
  stage: GameStage;
  dealerSeatIndex: number;
  smallBlindSeatIndex: number;
  bigBlindSeatIndex: number;
  currentTurnSeatIndex: number | null;
  currentTurnPlayerId: string | null;
  turnDeadline: number | null;
  communityCards: Card[];
  totalPot: number;
  pots: Pot[];
  currentBet: number;
  minRaise: number;
  players: PublicPlayerView[]; // Ordered by seatIndex
  legalActions: LegalActions | null;
  winners: {
    playerId: string;
    nickname: string;
    amount: number;
    handName?: string;
    potLabel: string;
    winningCards?: Card[];
  }[];
  showdownCards: Record<string, Card[]>;
  handCompleteReason?: 'fold' | 'showdown';
  nextHandAt: number | null;
  canStartGame: boolean;
  gameLog: ActionLogEntry[];
  handHistory: HandHistoryRecord[];
  chat: ChatMessage[];
}

// Client -> Server payloads
export interface CreateRoomPayload {
  nickname: string;
  config?: Partial<RoomConfig>;
  practiceMode?: boolean;
  botProfiles?: BotProfile[];
}

export interface JoinRoomPayload {
  roomCode: string;
  nickname: string;
  sessionToken?: string;
}

export interface AddBotPayload {
  roomCode: string;
  profile: BotProfile;
  nickname?: string;
}

export interface RemoveBotPayload {
  roomCode: string;
  botId: string;
}

export interface UpdateConfigPayload {
  roomCode: string;
  config: Partial<RoomConfig>;
}

export interface PlayerActionPayload {
  roomCode: string;
  action: PlayerAction;
}

export interface ChatMessagePayload {
  roomCode: string;
  text: string;
}

export interface RoomActionAck {
  ok: boolean;
  roomCode?: string;
  playerId?: string;
  sessionToken?: string;
  error?: string;
}

export interface HandCompletePayload {
  handNumber: number;
  reason: 'fold' | 'showdown';
  totalPot: number;
  communityCards: Card[];
  awards: GameStateView['winners'];
  historyRecord: HandHistoryRecord;
}

// Bot observation contract passed into pluggable server-side AI strategies.
// See `src/ai/strategy.ts` for the canonical `PokerAIStrategy` interface.
export interface BotObservation {
  selfId: string;
  seatIndex: number;
  holeCards: Card[];
  communityCards: Card[];
  stage: GameStage;
  potSize: number;
  currentBet: number;
  myCurrentBet: number;
  amountToCall: number;
  stack: number;
  bigBlind: number;
  activeOpponents: number;
  positionRatio: number; // 0 (earliest) .. 1 (button)
  isAggressor: boolean;
  legalActions: LegalActions;
  recentActions: ActionLogEntry[];
}
