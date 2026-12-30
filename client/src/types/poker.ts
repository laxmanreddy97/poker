export type Suit = 's' | 'h' | 'd' | 'c';
export type Rank = 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12 | 13 | 14;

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
  amount?: number;
}

export interface Pot {
  amount: number;
  eligiblePlayerIds: string[];
  label: string;
}

export interface LegalActions {
  canFold: boolean;
  canCheck: boolean;
  canCall: boolean;
  callAmount: number;
  canBet: boolean;
  canRaise: boolean;
  minBetOrRaise: number;
  maxBetOrRaise: number;
  canAllIn: boolean;
  allInAmount: number;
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
  cardCount: number;
  holeCards?: Card[];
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
  autoNextHandSec: number;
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
  players: PublicPlayerView[];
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

export type ConnectionStatus = 'connected' | 'connecting' | 'disconnected' | 'error';

export function cardId(card: Card): string {
  return `${card.rank}${card.suit}`;
}

export function formatRank(rank: Rank): string {
  if (rank === 14) return 'A';
  if (rank === 13) return 'K';
  if (rank === 12) return 'Q';
  if (rank === 11) return 'J';
  return String(rank);
}

export function suitSymbol(suit: Suit): string {
  switch (suit) {
    case 's': return '♠';
    case 'h': return '♥';
    case 'd': return '♦';
    case 'c': return '♣';
  }
}

export function isRedSuit(suit: Suit): boolean {
  return suit === 'h' || suit === 'd';
}
