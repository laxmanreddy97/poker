import { randomBytes, randomInt } from 'crypto';
import type { Server } from 'socket.io';
import { createAIStrategy, type PokerAIStrategy } from '../ai';
import { PokerEngine } from '../poker/engine';
import type {
  BotObservation,
  BotProfile,
  ChatMessage,
  HandCompletePayload,
  PlayerAction,
  RoomConfig,
} from '../types/poker';

const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

const BOT_NAMES: Record<BotProfile, string[]> = {
  conservative: ['Stone', 'Granite', 'Alder', 'Cautious Ivy', 'Ledger'],
  balanced: ['Vega', 'Atlas', 'Orion', 'Kestrel', 'Mercer'],
  aggressive: ['Blaze', 'Maverick', 'Viper', 'Rogue', 'Cobalt'],
};

const DISCONNECT_GRACE_MS = 10 * 60 * 1000; // Preserve disconnected seats for 10 min
const EMPTY_ROOM_TTL_MS = 30 * 60 * 1000;

interface PlayerSession {
  playerId: string;
  sessionToken: string;
  socketId: string | null;
  disconnectedAt: number | null;
}

export interface PokerRoom {
  code: string;
  engine: PokerEngine;
  hostId: string;
  sessions: Map<string, PlayerSession>; // playerId -> session
  tokenToPlayerId: Map<string, string>; // sessionToken -> playerId
  chat: ChatMessage[];
  createdAt: number;
  lastActivityAt: number;
  turnDeadline: number | null;
  nextHandAt: number | null;
  botTimer: NodeJS.Timeout | null;
  turnTimer: NodeJS.Timeout | null;
  nextHandTimer: NodeJS.Timeout | null;
  botNameCounter: number;
  disconnectTimers: Map<string, NodeJS.Timeout>;
}

export class RoomManager {
  private readonly rooms = new Map<string, PokerRoom>();
  private readonly socketToRoom = new Map<string, { roomCode: string; playerId: string }>();
  private readonly aiStrategy: PokerAIStrategy;
  private io: Server | null = null;
  private cleanupInterval: NodeJS.Timeout | null = null;

  constructor(aiStrategy?: PokerAIStrategy) {
    this.aiStrategy = aiStrategy ?? createAIStrategy();
  }

  public attachIO(io: Server): void {
    this.io = io;
    if (!this.cleanupInterval) {
      this.cleanupInterval = setInterval(() => this.cleanupStaleRooms(), 60_000);
      this.cleanupInterval.unref();
    }
  }

  public dispose(): void {
    if (this.cleanupInterval) {
      clearInterval(this.cleanupInterval);
      this.cleanupInterval = null;
    }
    for (const room of this.rooms.values()) {
      this.clearRoomTimers(room);
    }
    this.rooms.clear();
    this.socketToRoom.clear();
  }

  public getRoomCount(): number {
    return this.rooms.size;
  }

  public getRoom(code: string): PokerRoom | undefined {
    return this.rooms.get(code.toUpperCase());
  }

  public getRoomBySocket(socketId: string): { room: PokerRoom; playerId: string } | undefined {
    const mapping = this.socketToRoom.get(socketId);
    if (!mapping) return undefined;
    const room = this.rooms.get(mapping.roomCode);
    if (!room) return undefined;
    return { room, playerId: mapping.playerId };
  }

  private generateRoomCode(): string {
    for (let attempt = 0; attempt < 50; attempt++) {
      let code = '';
      for (let i = 0; i < 6; i++) {
        code += CODE_ALPHABET[randomInt(0, CODE_ALPHABET.length)];
      }
      if (!this.rooms.has(code)) return code;
    }
    return `P${randomBytes(3).toString('hex').toUpperCase().slice(0, 5)}`;
  }

  private generateId(prefix: string): string {
    return `${prefix}_${randomBytes(6).toString('hex')}`;
  }

  private generateToken(): string {
    return randomBytes(24).toString('hex');
  }

  public createRoom(params: {
    socketId: string;
    nickname: string;
    config?: Partial<RoomConfig>;
    practiceMode?: boolean;
    botProfiles?: BotProfile[];
  }): { room: PokerRoom; playerId: string; sessionToken: string } {
    // If socket was already in another room, remove cleanly
    this.leaveCurrentRoom(params.socketId, false);

    const code = this.generateRoomCode();
    const engine = new PokerEngine(code, params.config);
    const hostId = this.generateId('p');
    const sessionToken = this.generateToken();

    engine.addPlayer({ id: hostId, nickname: params.nickname, isBot: false });

    const room: PokerRoom = {
      code,
      engine,
      hostId,
      sessions: new Map(),
      tokenToPlayerId: new Map(),
      chat: [],
      createdAt: Date.now(),
      lastActivityAt: Date.now(),
      turnDeadline: null,
      nextHandAt: null,
      botTimer: null,
      turnTimer: null,
      nextHandTimer: null,
      botNameCounter: 0,
      disconnectTimers: new Map(),
    };

    room.sessions.set(hostId, {
      playerId: hostId,
      sessionToken,
      socketId: params.socketId,
      disconnectedAt: null,
    });
    room.tokenToPlayerId.set(sessionToken, hostId);

    this.rooms.set(code, room);
    this.socketToRoom.set(params.socketId, { roomCode: code, playerId: hostId });

    this.addSystemChat(room, `${params.nickname} created room ${code}.`);

    // Optionally pre-populate bots for practice mode
    const profiles = params.botProfiles?.length
      ? params.botProfiles
      : params.practiceMode
        ? (['balanced', 'conservative', 'aggressive'] as BotProfile[])
        : [];

    for (const profile of profiles) {
      if (room.engine.players.length >= room.engine.config.maxSeats) break;
      this.addBotInternal(room, profile);
    }

    this.broadcastGameState(room);
    return { room, playerId: hostId, sessionToken };
  }

  public joinRoom(params: {
    socketId: string;
    roomCode: string;
    nickname: string;
    sessionToken?: string;
  }): { ok: boolean; room?: PokerRoom; playerId?: string; sessionToken?: string; error?: string; reconnected?: boolean } {
    const code = params.roomCode.toUpperCase();
    const room = this.rooms.get(code);
    if (!room) {
      return { ok: false, error: `Room "${code}" not found.` };
    }

    room.lastActivityAt = Date.now();

    // Check reconnection via secure session token
    if (params.sessionToken) {
      const existingPlayerId = room.tokenToPlayerId.get(params.sessionToken);
      if (existingPlayerId) {
        const player = room.engine.getPlayer(existingPlayerId);
        const session = room.sessions.get(existingPlayerId);
        if (player && session) {
          // Disconnect previous socket binding if still lingering
          if (session.socketId && session.socketId !== params.socketId) {
            this.socketToRoom.delete(session.socketId);
          }

          const pendingTimer = room.disconnectTimers.get(existingPlayerId);
          if (pendingTimer) {
            clearTimeout(pendingTimer);
            room.disconnectTimers.delete(existingPlayerId);
          }

          session.socketId = params.socketId;
          session.disconnectedAt = null;
          player.isConnected = true;

          this.socketToRoom.set(params.socketId, { roomCode: code, playerId: existingPlayerId });

          this.io?.to(code).emit('player_reconnected', {
            playerId: existingPlayerId,
            nickname: player.nickname,
          });
          this.addSystemChat(room, `${player.nickname} reconnected.`);
          this.broadcastGameState(room);

          return {
            ok: true,
            room,
            playerId: existingPlayerId,
            sessionToken: session.sessionToken,
            reconnected: true,
          };
        }
      }
    }

    // Leave any other room first
    this.leaveCurrentRoom(params.socketId, false);

    // Check capacity
    if (room.engine.players.length >= room.engine.config.maxSeats) {
      return { ok: false, error: 'This room is full (6/6 seats).' };
    }

    // Disambiguate duplicate nicknames nicely
    const existingNames = new Set(
      room.engine.players.map((p) => p.nickname.toLowerCase())
    );
    let finalName = params.nickname;
    let suffix = 2;
    while (existingNames.has(finalName.toLowerCase())) {
      finalName = `${params.nickname.slice(0, 15)} ${suffix}`;
      suffix += 1;
    }

    const playerId = this.generateId('p');
    const sessionToken = this.generateToken();

    room.engine.addPlayer({
      id: playerId,
      nickname: finalName,
      isBot: false,
      stack: room.engine.config.startingStack,
    });

    room.sessions.set(playerId, {
      playerId,
      sessionToken,
      socketId: params.socketId,
      disconnectedAt: null,
    });
    room.tokenToPlayerId.set(sessionToken, playerId);
    this.socketToRoom.set(params.socketId, { roomCode: code, playerId });

    // If a hand is in progress, sit out the new arrival until next hand
    const joined = room.engine.getPlayer(playerId)!;
    const handActive =
      room.engine.stage === 'preflop' ||
      room.engine.stage === 'flop' ||
      room.engine.stage === 'turn' ||
      room.engine.stage === 'river';
    if (handActive) {
      joined.hasFolded = true;
      joined.lastAction = 'Waiting for next hand';
    }

    this.io?.to(code).emit('player_joined', {
      playerId,
      nickname: finalName,
      seatIndex: joined.seatIndex,
    });
    this.addSystemChat(room, `${finalName} joined the table.`);
    this.broadcastGameState(room);

    return { ok: true, room, playerId, sessionToken, reconnected: false };
  }

  public addBot(params: {
    socketId: string;
    roomCode: string;
    profile: BotProfile;
    nickname?: string;
  }): { ok: boolean; error?: string; botId?: string } {
    const binding = this.getRoomBySocket(params.socketId);
    if (!binding || binding.room.code !== params.roomCode.toUpperCase()) {
      return { ok: false, error: 'You are not in this room.' };
    }
    const { room, playerId } = binding;
    if (room.hostId !== playerId) {
      return { ok: false, error: 'Only the room host can add AI opponents.' };
    }
    if (room.engine.players.length >= room.engine.config.maxSeats) {
      return { ok: false, error: 'Table is already full.' };
    }

    const bot = this.addBotInternal(room, params.profile, params.nickname);
    room.lastActivityAt = Date.now();
    this.broadcastGameState(room);
    return { ok: true, botId: bot.id };
  }

  private addBotInternal(room: PokerRoom, profile: BotProfile, preferredName?: string) {
    room.botNameCounter += 1;
    const pool = BOT_NAMES[profile];
    const used = new Set(room.engine.players.map((p) => p.nickname.toLowerCase()));
    let botName = preferredName?.trim() || '';
    if (!botName) {
      for (const candidate of pool) {
        const label = `${candidate} Bot`;
        if (!used.has(label.toLowerCase())) {
          botName = label;
          break;
        }
      }
      if (!botName) {
        botName = `AI Bot ${room.botNameCounter}`;
      }
    }

    const botId = this.generateId('bot');
    const bot = room.engine.addPlayer({
      id: botId,
      nickname: botName,
      isBot: true,
      botProfile: profile,
      stack: room.engine.config.startingStack,
    });

    const handActive =
      room.engine.stage === 'preflop' ||
      room.engine.stage === 'flop' ||
      room.engine.stage === 'turn' ||
      room.engine.stage === 'river';
    if (handActive) {
      bot.hasFolded = true;
      bot.lastAction = 'Waiting for next hand';
    }

    const profileLabel = profile.charAt(0).toUpperCase() + profile.slice(1);
    this.addSystemChat(room, `${bot.nickname} (${profileLabel} heuristic AI) joined.`);
    return bot;
  }

  public removeBot(params: {
    socketId: string;
    roomCode: string;
    botId: string;
  }): { ok: boolean; error?: string } {
    const binding = this.getRoomBySocket(params.socketId);
    if (!binding || binding.room.code !== params.roomCode.toUpperCase()) {
      return { ok: false, error: 'You are not in this room.' };
    }
    const { room, playerId } = binding;
    if (room.hostId !== playerId) {
      return { ok: false, error: 'Only the room host can remove AI opponents.' };
    }
    const target = room.engine.getPlayer(params.botId);
    if (!target || !target.isBot) {
      return { ok: false, error: 'AI opponent not found.' };
    }

    room.engine.removePlayer(target.id);
    room.lastActivityAt = Date.now();
    this.addSystemChat(room, `${target.nickname} was removed from the table.`);

    this.scheduleNextActionTimers(room);
    this.broadcastGameState(room);
    return { ok: true };
  }

  public updateConfig(params: {
    socketId: string;
    roomCode: string;
    config: Partial<RoomConfig>;
  }): { ok: boolean; error?: string } {
    const binding = this.getRoomBySocket(params.socketId);
    if (!binding || binding.room.code !== params.roomCode.toUpperCase()) {
      return { ok: false, error: 'You are not in this room.' };
    }
    const { room, playerId } = binding;
    if (room.hostId !== playerId) {
      return { ok: false, error: 'Only the room host can change room settings.' };
    }
    if (room.engine.status === 'playing' && room.engine.stage !== 'hand_complete' && room.engine.stage !== 'waiting') {
      return { ok: false, error: 'Cannot change settings during an active hand.' };
    }

    const oldStack = room.engine.config.startingStack;
    room.engine.updateConfig(params.config);
    if (
      room.engine.status === 'lobby' &&
      room.engine.config.startingStack !== oldStack
    ) {
      room.engine.resetStacksForNewGame();
    }

    room.lastActivityAt = Date.now();
    this.broadcastGameState(room);
    return { ok: true };
  }

  public startGame(params: {
    socketId: string;
    roomCode: string;
  }): { ok: boolean; error?: string } {
    const binding = this.getRoomBySocket(params.socketId);
    if (!binding || binding.room.code !== params.roomCode.toUpperCase()) {
      return { ok: false, error: 'You are not in this room.' };
    }
    const { room, playerId } = binding;
    if (room.hostId !== playerId) {
      return { ok: false, error: 'Only the room host can start the game.' };
    }

    // If restarting after tournament ended (fewer than 2 have chips), reset stacks
    if (!room.engine.canStartGame()) {
      if (room.engine.players.length >= 2) {
        room.engine.resetStacksForNewGame();
        this.addSystemChat(room, 'Stacks reset to starting chips for a new match.');
      } else {
        return { ok: false, error: 'Need at least 2 players to start the game.' };
      }
    }

    this.clearRoomTimers(room);
    const result = room.engine.startNewHand();
    if (!result.ok) {
      return { ok: false, error: result.error };
    }

    room.lastActivityAt = Date.now();
    this.handlePostStateTransition(room, Boolean(result.handCompleted));
    return { ok: true };
  }

  public startNextHand(params: {
    socketId: string;
    roomCode: string;
  }): { ok: boolean; error?: string } {
    const binding = this.getRoomBySocket(params.socketId);
    if (!binding || binding.room.code !== params.roomCode.toUpperCase()) {
      return { ok: false, error: 'You are not in this room.' };
    }
    const { room } = binding;
    if (room.engine.stage !== 'hand_complete' && room.engine.stage !== 'waiting') {
      return { ok: false, error: 'Current hand is not finished yet.' };
    }

    // Rebuy/reset stacks automatically if fewer than 2 players remain with chips
    if (!room.engine.canStartGame()) {
      if (room.engine.players.length >= 2) {
        room.engine.resetStacksForNewGame();
        this.addSystemChat(room, 'Table stacks reset to starting chips for a fresh round.');
      } else {
        return { ok: false, error: 'Need at least 2 players to deal another hand.' };
      }
    }

    this.clearRoomTimers(room);
    const result = room.engine.startNewHand();
    if (!result.ok) return { ok: false, error: result.error };

    room.lastActivityAt = Date.now();
    this.handlePostStateTransition(room, Boolean(result.handCompleted));
    return { ok: true };
  }

  public handlePlayerAction(params: {
    socketId: string;
    roomCode: string;
    action: PlayerAction;
  }): { ok: boolean; error?: string } {
    const binding = this.getRoomBySocket(params.socketId);
    if (!binding || binding.room.code !== params.roomCode.toUpperCase()) {
      return { ok: false, error: 'You are not in this room.' };
    }
    const { room, playerId } = binding;
    return this.executeAction(room, playerId, params.action);
  }

  public executeAction(room: PokerRoom, playerId: string, action: PlayerAction): { ok: boolean; error?: string } {
    const result = room.engine.applyAction(playerId, action);
    if (!result.ok) {
      return { ok: false, error: result.error };
    }

    room.lastActivityAt = Date.now();
    this.clearTurnAndBotTimers(room);
    this.handlePostStateTransition(room, Boolean(result.handCompleted));
    return { ok: true };
  }

  private handlePostStateTransition(room: PokerRoom, handCompleted: boolean): void {
    if (handCompleted) {
      room.turnDeadline = null;
      this.broadcastGameState(room);
      this.emitHandComplete(room);

      if (room.engine.config.autoNextHandSec > 0 && room.engine.players.length >= 2) {
        const delayMs = room.engine.config.autoNextHandSec * 1000;
        room.nextHandAt = Date.now() + delayMs;
        this.broadcastGameState(room);
        room.nextHandTimer = setTimeout(() => {
          room.nextHandTimer = null;
          room.nextHandAt = null;
          if (room.engine.stage !== 'hand_complete') return;
          if (!room.engine.canStartGame()) {
            this.broadcastGameState(room);
            return;
          }
          const next = room.engine.startNewHand();
          if (next.ok) {
            this.handlePostStateTransition(room, Boolean(next.handCompleted));
          }
        }, delayMs);
      }
      return;
    }

    room.nextHandAt = null;
    this.scheduleNextActionTimers(room);
    this.broadcastGameState(room);
  }

  private scheduleNextActionTimers(room: PokerRoom): void {
    this.clearTurnAndBotTimers(room);

    const activeStage =
      room.engine.stage === 'preflop' ||
      room.engine.stage === 'flop' ||
      room.engine.stage === 'turn' ||
      room.engine.stage === 'river';

    if (!activeStage) {
      room.turnDeadline = null;
      return;
    }

    const actor = room.engine.getCurrentTurnPlayer();
    if (!actor) {
      room.turnDeadline = null;
      return;
    }

    if (actor.isBot) {
      room.turnDeadline = null;
      const delayMs = 650 + randomInt(0, 550);
      room.botTimer = setTimeout(() => {
        room.botTimer = null;
        this.runBotTurn(room, actor.id);
      }, delayMs);
      return;
    }

    // Human turn timeout (check if free, otherwise fold)
    const timeoutMs = room.engine.config.turnTimeoutSec * 1000;
    room.turnDeadline = Date.now() + timeoutMs;
    const expectedHand = room.engine.handNumber;
    const expectedStage = room.engine.stage;

    room.turnTimer = setTimeout(() => {
      room.turnTimer = null;
      if (
        room.engine.handNumber !== expectedHand ||
        room.engine.stage !== expectedStage ||
        room.engine.getCurrentTurnPlayer()?.id !== actor.id
      ) {
        return;
      }
      const legal = room.engine.getLegalActions(actor.id);
      if (!legal) return;
      const fallback: PlayerAction = legal.canCheck ? { type: 'check' } : { type: 'fold' };
      this.addSystemChat(
        room,
        `${actor.nickname} timed out and auto-${fallback.type}ed.`
      );
      this.executeAction(room, actor.id, fallback);
    }, timeoutMs);
  }

  private runBotTurn(room: PokerRoom, botId: string): void {
    const bot = room.engine.getPlayer(botId);
    if (!bot || !bot.isBot) return;
    if (room.engine.getCurrentTurnPlayer()?.id !== botId) return;

    const legal = room.engine.getLegalActions(botId);
    if (!legal) return;

    const activeOpponents = room.engine.players.filter(
      (p) => p.id !== bot.id && !p.hasFolded && p.holeCards.length > 0
    ).length;

    // Bot observation strictly contains ONLY bot's own hole cards & public state.
    const observation: BotObservation = {
      selfId: bot.id,
      seatIndex: bot.seatIndex,
      holeCards: bot.holeCards.map((c) => ({ ...c })),
      communityCards: room.engine.communityCards.map((c) => ({ ...c })),
      stage: room.engine.stage,
      potSize: room.engine.getTotalPot(),
      currentBet: room.engine.currentBet,
      myCurrentBet: bot.currentBet,
      amountToCall: Math.max(0, room.engine.currentBet - bot.currentBet),
      stack: bot.stack,
      bigBlind: room.engine.config.bigBlind,
      activeOpponents,
      positionRatio: room.engine.getPositionRatio(bot.id),
      isAggressor: room.engine.lastAggressorId === bot.id,
      legalActions: { ...legal },
      recentActions: room.engine.gameLog.slice(-12).map((entry) => ({ ...entry })),
    };

    let chosen: PlayerAction;
    try {
      chosen = this.aiStrategy.decide(observation, bot.botProfile ?? 'balanced');
    } catch (err) {
      console.error(
        `[POKER LAB] AI strategy "${this.aiStrategy.id}" threw an error; falling back to safe legal action.`,
        err
      );
      const safeFallback: PlayerAction = legal.canCheck ? { type: 'check' } : { type: 'fold' };
      this.executeAction(room, bot.id, safeFallback);
      return;
    }

    const result = this.executeAction(room, bot.id, chosen);

    // Defensive fallback if strategy ever returned an illegal or malformed action
    if (!result.ok) {
      const safeFallback: PlayerAction = legal.canCheck ? { type: 'check' } : { type: 'fold' };
      this.executeAction(room, bot.id, safeFallback);
    }
  }

  public addChatMessage(params: {
    socketId: string;
    roomCode: string;
    text: string;
  }): { ok: boolean; error?: string; message?: ChatMessage } {
    const binding = this.getRoomBySocket(params.socketId);
    if (!binding || binding.room.code !== params.roomCode.toUpperCase()) {
      return { ok: false, error: 'You are not in this room.' };
    }
    const { room, playerId } = binding;
    const player = room.engine.getPlayer(playerId);
    if (!player) return { ok: false, error: 'Player not found.' };

    const msg: ChatMessage = {
      id: this.generateId('msg'),
      senderId: player.id,
      senderName: player.nickname,
      text: params.text,
      timestamp: Date.now(),
    };
    room.chat.push(msg);
    if (room.chat.length > 100) room.chat.shift();
    room.lastActivityAt = Date.now();

    this.io?.to(room.code).emit('chat_message', msg);
    return { ok: true, message: msg };
  }

  private addSystemChat(room: PokerRoom, text: string): void {
    const msg: ChatMessage = {
      id: this.generateId('sys'),
      senderId: 'system',
      senderName: 'POKER LAB',
      text,
      timestamp: Date.now(),
      isSystem: true,
    };
    room.chat.push(msg);
    if (room.chat.length > 100) room.chat.shift();
    this.io?.to(room.code).emit('chat_message', msg);
  }

  public handleDisconnect(socketId: string): void {
    const binding = this.socketToRoom.get(socketId);
    if (!binding) return;
    this.socketToRoom.delete(socketId);

    const room = this.rooms.get(binding.roomCode);
    if (!room) return;
    const session = room.sessions.get(binding.playerId);
    const player = room.engine.getPlayer(binding.playerId);
    if (!session || !player) return;

    // Only mark disconnected if this socket is the active one for that player
    if (session.socketId !== socketId) return;

    session.socketId = null;
    session.disconnectedAt = Date.now();
    player.isConnected = false;

    this.io?.to(room.code).emit('player_disconnected', {
      playerId: player.id,
      nickname: player.nickname,
    });
    this.addSystemChat(room, `${player.nickname} disconnected. Seat preserved temporarily.`);
    this.broadcastGameState(room);

    // Schedule seat release if they do not reconnect in time
    const existingTimer = room.disconnectTimers.get(player.id);
    if (existingTimer) clearTimeout(existingTimer);

    const timer = setTimeout(() => {
      room.disconnectTimers.delete(player.id);
      const stillMissing = room.sessions.get(player.id);
      if (stillMissing && !stillMissing.socketId) {
        this.removeHumanPlayer(room, player.id, 'timed out');
      }
    }, DISCONNECT_GRACE_MS);
    timer.unref();
    room.disconnectTimers.set(player.id, timer);
  }

  public leaveCurrentRoom(socketId: string, emitLeft = true): { ok: boolean; roomCode?: string } {
    const binding = this.socketToRoom.get(socketId);
    if (!binding) return { ok: false };
    this.socketToRoom.delete(socketId);

    const room = this.rooms.get(binding.roomCode);
    if (!room) return { ok: false };

    const pendingTimer = room.disconnectTimers.get(binding.playerId);
    if (pendingTimer) {
      clearTimeout(pendingTimer);
      room.disconnectTimers.delete(binding.playerId);
    }

    this.removeHumanPlayer(room, binding.playerId, emitLeft ? 'left' : 'switched rooms');
    return { ok: true, roomCode: room.code };
  }

  private removeHumanPlayer(room: PokerRoom, playerId: string, reason: string): void {
    const removed = room.engine.removePlayer(playerId);
    const session = room.sessions.get(playerId);
    if (session) {
      room.tokenToPlayerId.delete(session.sessionToken);
      room.sessions.delete(playerId);
    }

    if (removed) {
      this.io?.to(room.code).emit('player_left', {
        playerId,
        nickname: removed.nickname,
        reason,
      });
      this.addSystemChat(room, `${removed.nickname} ${reason} the table.`);
    }

    // Reassign host if needed
    if (room.hostId === playerId) {
      const nextHuman = room.engine.players.find((p) => !p.isBot);
      if (nextHuman) {
        room.hostId = nextHuman.id;
        this.addSystemChat(room, `${nextHuman.nickname} is now the room host.`);
      }
    }

    // Delete room if no human players remain
    const hasHumans = room.engine.players.some((p) => !p.isBot);
    if (!hasHumans) {
      this.clearRoomTimers(room);
      this.rooms.delete(room.code);
      return;
    }

    if (room.engine.stage === 'hand_complete') {
      this.broadcastGameState(room);
      this.emitHandComplete(room);
    } else {
      this.scheduleNextActionTimers(room);
      this.broadcastGameState(room);
    }
  }

  private emitHandComplete(room: PokerRoom): void {
    if (!this.io) return;
    const latestHistory = room.engine.handHistory[0];
    if (!latestHistory) return;

    const payload: HandCompletePayload = {
      handNumber: room.engine.handNumber,
      reason: room.engine.handCompleteReason ?? 'showdown',
      totalPot: latestHistory.totalPot,
      communityCards: room.engine.communityCards.map((c) => ({ ...c })),
      awards: room.engine.winners.map((w) => ({
        ...w,
        winningCards: w.winningCards?.map((c) => ({ ...c })),
      })),
      historyRecord: latestHistory,
    };

    this.io.to(room.code).emit('hand_complete', payload);
  }

  /**
   * Sends a strictly isolated player-specific state payload to each connected human socket.
   * Never broadcasts one player's hole cards to another player.
   */
  public broadcastGameState(room: PokerRoom): void {
    if (!this.io) return;

    for (const session of room.sessions.values()) {
      if (!session.socketId) continue;
      const view = room.engine.getPlayerView({
        viewerId: session.playerId,
        hostId: room.hostId,
        turnDeadline: room.turnDeadline,
        nextHandAt: room.nextHandAt,
        chat: room.chat,
      });
      this.io.to(session.socketId).emit('game_state', view);
    }
  }

  private clearTurnAndBotTimers(room: PokerRoom): void {
    if (room.botTimer) {
      clearTimeout(room.botTimer);
      room.botTimer = null;
    }
    if (room.turnTimer) {
      clearTimeout(room.turnTimer);
      room.turnTimer = null;
    }
  }

  private clearRoomTimers(room: PokerRoom): void {
    this.clearTurnAndBotTimers(room);
    if (room.nextHandTimer) {
      clearTimeout(room.nextHandTimer);
      room.nextHandTimer = null;
    }
    for (const t of room.disconnectTimers.values()) {
      clearTimeout(t);
    }
    room.disconnectTimers.clear();
  }

  private cleanupStaleRooms(): void {
    const now = Date.now();
    for (const [code, room] of this.rooms.entries()) {
      const anyConnected = Array.from(room.sessions.values()).some((s) => s.socketId !== null);
      if (!anyConnected && now - room.lastActivityAt > EMPTY_ROOM_TTL_MS) {
        this.clearRoomTimers(room);
        this.rooms.delete(code);
      }
    }
  }
}
