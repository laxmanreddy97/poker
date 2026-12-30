import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import type { Socket } from 'socket.io-client';
import { soundEngine } from '../services/audio';
import {
  clearSessionToken,
  createPokerSocket,
  loadNickname,
  loadSessionToken,
  saveNickname,
  saveSessionToken,
} from '../services/socket';
import type {
  BotProfile,
  ChatMessage,
  ConnectionStatus,
  GameStateView,
  HandCompletePayload,
  PlayerAction,
  RoomActionAck,
  RoomConfig,
} from '../types/poker';

export interface ToastItem {
  id: string;
  message: string;
  kind: 'info' | 'success' | 'error';
}

interface GameContextValue {
  connectionStatus: ConnectionStatus;
  nickname: string;
  setNickname: (name: string) => void;
  gameState: GameStateView | null;
  lastHandComplete: HandCompletePayload | null;
  clearLastHandComplete: () => void;
  toasts: ToastItem[];
  dismissToast: (id: string) => void;
  notify: (message: string, kind?: ToastItem['kind']) => void;
  soundEnabled: boolean;
  toggleSound: () => void;
  isSubmittingAction: boolean;
  createRoom: (params: {
    nickname: string;
    config?: Partial<RoomConfig>;
    practiceMode?: boolean;
    botProfiles?: BotProfile[];
  }) => Promise<RoomActionAck>;
  joinRoom: (params: { roomCode: string; nickname: string }) => Promise<RoomActionAck>;
  leaveRoom: () => Promise<void>;
  addBot: (profile: BotProfile, nickname?: string) => Promise<RoomActionAck>;
  removeBot: (botId: string) => Promise<RoomActionAck>;
  updateConfig: (config: Partial<RoomConfig>) => Promise<RoomActionAck>;
  startGame: () => Promise<RoomActionAck>;
  nextHand: () => Promise<RoomActionAck>;
  submitAction: (action: PlayerAction) => Promise<RoomActionAck>;
  sendChat: (text: string) => Promise<RoomActionAck>;
}

const GameContext = createContext<GameContextValue | null>(null);

export const GameProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const socketRef = useRef<Socket | null>(null);
  const activeRoomRef = useRef<string | null>(null);
  const nicknameRef = useRef<string>(loadNickname());
  const prevTurnIdRef = useRef<string | null>(null);
  const prevCommunityCountRef = useRef<number>(0);

  const [connectionStatus, setConnectionStatus] = useState<ConnectionStatus>('connecting');
  const [nickname, setNicknameState] = useState<string>(loadNickname());
  const [gameState, setGameState] = useState<GameStateView | null>(null);
  const [lastHandComplete, setLastHandComplete] = useState<HandCompletePayload | null>(null);
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [soundEnabled, setSoundEnabled] = useState<boolean>(true);
  const [isSubmittingAction, setIsSubmittingAction] = useState<boolean>(false);

  const notify = useCallback((message: string, kind: ToastItem['kind'] = 'info') => {
    const id = `t_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    setToasts((prev) => [...prev.slice(-3), { id, message, kind }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 3600);
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const setNickname = useCallback((name: string) => {
    setNicknameState(name);
    nicknameRef.current = name;
    saveNickname(name);
  }, []);

  const toggleSound = useCallback(() => {
    setSoundEnabled((prev) => {
      const next = !prev;
      soundEngine.setEnabled(next);
      return next;
    });
  }, []);

  const clearLastHandComplete = useCallback(() => {
    setLastHandComplete(null);
  }, []);

  useEffect(() => {
    const socket = createPokerSocket();
    socketRef.current = socket;

    const onConnect = () => {
      setConnectionStatus('connected');
      // Auto-rejoin active room with persisted session token on reconnect
      const code = activeRoomRef.current;
      if (code) {
        const token = loadSessionToken(code);
        const nick = nicknameRef.current || 'Player';
        if (token) {
          socket.emit(
            'join_room',
            { roomCode: code, nickname: nick, sessionToken: token },
            (ack: RoomActionAck) => {
              if (!ack?.ok) {
                activeRoomRef.current = null;
                setGameState(null);
                notify(ack?.error ?? 'Could not restore room session.', 'error');
              } else {
                notify('Reconnected to table.', 'success');
              }
            }
          );
        }
      }
    };

    const onDisconnect = () => {
      setConnectionStatus('disconnected');
    };

    const onConnectError = () => {
      setConnectionStatus('error');
    };

    const onGameState = (state: GameStateView) => {
      activeRoomRef.current = state.roomCode;

      // Play subtle sounds on meaningful transitions
      if (
        state.currentTurnPlayerId === state.selfPlayerId &&
        prevTurnIdRef.current !== state.selfPlayerId &&
        (state.stage === 'preflop' || state.stage === 'flop' || state.stage === 'turn' || state.stage === 'river')
      ) {
        soundEngine.playYourTurn();
      }
      if (state.communityCards.length > prevCommunityCountRef.current) {
        soundEngine.playCard();
      }
      prevTurnIdRef.current = state.currentTurnPlayerId;
      prevCommunityCountRef.current = state.communityCards.length;

      if (state.stage !== 'hand_complete') {
        setLastHandComplete(null);
      }
      setGameState(state);
    };

    const onChatMessage = (msg: ChatMessage) => {
      setGameState((prev) => {
        if (!prev) return prev;
        if (prev.chat.some((c) => c.id === msg.id)) return prev;
        return { ...prev, chat: [...prev.chat, msg].slice(-80) };
      });
    };

    const onHandComplete = (payload: HandCompletePayload) => {
      setLastHandComplete(payload);
      soundEngine.playWin();
    };

    const onServerError = (payload: { message?: string }) => {
      if (payload?.message) {
        notify(payload.message, 'error');
      }
    };

    const onPlayerJoined = (payload: { nickname: string }) => {
      notify(`${payload.nickname} joined the room.`, 'info');
    };

    const onPlayerLeft = (payload: { nickname: string }) => {
      notify(`${payload.nickname} left the room.`, 'info');
    };

    const onPlayerDisconnected = (payload: { nickname: string }) => {
      notify(`${payload.nickname} disconnected.`, 'info');
    };

    const onPlayerReconnected = (payload: { nickname: string }) => {
      notify(`${payload.nickname} reconnected.`, 'success');
    };

    socket.on('connect', onConnect);
    socket.on('disconnect', onDisconnect);
    socket.on('connect_error', onConnectError);
    socket.on('game_state', onGameState);
    socket.on('chat_message', onChatMessage);
    socket.on('hand_complete', onHandComplete);
    socket.on('error', onServerError);
    socket.on('player_joined', onPlayerJoined);
    socket.on('player_left', onPlayerLeft);
    socket.on('player_disconnected', onPlayerDisconnected);
    socket.on('player_reconnected', onPlayerReconnected);

    return () => {
      socket.removeAllListeners();
      socket.disconnect();
      socketRef.current = null;
    };
  }, [notify]);

  const emitWithAck = useCallback(
    (event: string, payload?: unknown): Promise<RoomActionAck> => {
      return new Promise((resolve) => {
        const socket = socketRef.current;
        if (!socket || !socket.connected) {
          resolve({
            ok: false,
            error: 'Not connected to the server yet. Please wait a moment and try again.',
          });
          return;
        }
        let settled = false;
        const timer = window.setTimeout(() => {
          if (!settled) {
            settled = true;
            resolve({ ok: false, error: 'Server response timed out.' });
          }
        }, 12000);
        socket.emit(event, payload, (ack: RoomActionAck) => {
          if (!settled) {
            settled = true;
            window.clearTimeout(timer);
            resolve(ack ?? { ok: false, error: 'Empty server response.' });
          }
        });
      });
    },
    []
  );

  const createRoom = useCallback(
    async (params: {
      nickname: string;
      config?: Partial<RoomConfig>;
      practiceMode?: boolean;
      botProfiles?: BotProfile[];
    }) => {
      const cleanName = params.nickname.trim();
      setNickname(cleanName);
      const ack = await emitWithAck('create_room', { ...params, nickname: cleanName });
      if (ack.ok && ack.roomCode && ack.sessionToken) {
        activeRoomRef.current = ack.roomCode;
        saveSessionToken(ack.roomCode, ack.sessionToken);
      } else if (!ack.ok && ack.error) {
        notify(ack.error, 'error');
      }
      return ack;
    },
    [emitWithAck, notify, setNickname]
  );

  const joinRoom = useCallback(
    async (params: { roomCode: string; nickname: string }) => {
      const cleanCode = params.roomCode.trim().toUpperCase();
      const cleanName = params.nickname.trim();
      setNickname(cleanName);
      const sessionToken = loadSessionToken(cleanCode);
      const ack = await emitWithAck('join_room', {
        roomCode: cleanCode,
        nickname: cleanName,
        sessionToken,
      });
      if (ack.ok && ack.roomCode && ack.sessionToken) {
        activeRoomRef.current = ack.roomCode;
        saveSessionToken(ack.roomCode, ack.sessionToken);
      } else if (!ack.ok && ack.error) {
        notify(ack.error, 'error');
      }
      return ack;
    },
    [emitWithAck, notify, setNickname]
  );

  const leaveRoom = useCallback(async () => {
    const code = activeRoomRef.current;
    await emitWithAck('leave_room');
    if (code) clearSessionToken(code);
    activeRoomRef.current = null;
    setGameState(null);
    setLastHandComplete(null);
  }, [emitWithAck]);

  const addBot = useCallback(
    async (profile: BotProfile, botNickname?: string) => {
      const roomCode = activeRoomRef.current;
      if (!roomCode) return { ok: false, error: 'Not in a room.' };
      return emitWithAck('add_bot', { roomCode, profile, nickname: botNickname });
    },
    [emitWithAck]
  );

  const removeBot = useCallback(
    async (botId: string) => {
      const roomCode = activeRoomRef.current;
      if (!roomCode) return { ok: false, error: 'Not in a room.' };
      return emitWithAck('remove_bot', { roomCode, botId });
    },
    [emitWithAck]
  );

  const updateConfig = useCallback(
    async (config: Partial<RoomConfig>) => {
      const roomCode = activeRoomRef.current;
      if (!roomCode) return { ok: false, error: 'Not in a room.' };
      return emitWithAck('update_config', { roomCode, config });
    },
    [emitWithAck]
  );

  const startGame = useCallback(async () => {
    const roomCode = activeRoomRef.current;
    if (!roomCode) return { ok: false, error: 'Not in a room.' };
    return emitWithAck('start_game', { roomCode });
  }, [emitWithAck]);

  const nextHand = useCallback(async () => {
    const roomCode = activeRoomRef.current;
    if (!roomCode) return { ok: false, error: 'Not in a room.' };
    setLastHandComplete(null);
    return emitWithAck('next_hand', { roomCode });
  }, [emitWithAck]);

  const submitAction = useCallback(
    async (action: PlayerAction) => {
      const roomCode = activeRoomRef.current;
      if (!roomCode) return { ok: false, error: 'Not in a room.' };
      setIsSubmittingAction(true);
      try {
        const ack = await emitWithAck('player_action', { roomCode, action });
        if (ack.ok) {
          if (action.type === 'fold' || action.type === 'check') {
            soundEngine.playCard();
          } else {
            soundEngine.playChip();
          }
        }
        return ack;
      } finally {
        setIsSubmittingAction(false);
      }
    },
    [emitWithAck]
  );

  const sendChat = useCallback(
    async (text: string) => {
      const roomCode = activeRoomRef.current;
      if (!roomCode) return { ok: false, error: 'Not in a room.' };
      return emitWithAck('chat_message', { roomCode, text });
    },
    [emitWithAck]
  );

  return (
    <GameContext.Provider
      value={{
        connectionStatus,
        nickname,
        setNickname,
        gameState,
        lastHandComplete,
        clearLastHandComplete,
        toasts,
        dismissToast,
        notify,
        soundEnabled,
        toggleSound,
        isSubmittingAction,
        createRoom,
        joinRoom,
        leaveRoom,
        addBot,
        removeBot,
        updateConfig,
        startGame,
        nextHand,
        submitAction,
        sendChat,
      }}
    >
      {children}
      {/* Floating Toast Notifications */}
      <div className="pointer-events-none fixed bottom-4 right-4 z-50 flex flex-col gap-2 max-w-xs w-full px-3 sm:px-0">
        {toasts.map((t) => (
          <div
            key={t.id}
            onClick={() => dismissToast(t.id)}
            className={`pointer-events-auto cursor-pointer rounded-xl border px-3.5 py-2.5 text-xs font-medium shadow-2xl backdrop-blur-md transition-all ${
              t.kind === 'error'
                ? 'border-rose-500/40 bg-rose-950/90 text-rose-100'
                : t.kind === 'success'
                  ? 'border-emerald-500/40 bg-emerald-950/90 text-emerald-100'
                  : 'border-gold/30 bg-[#141920]/95 text-slate-100'
            }`}
          >
            {t.message}
          </div>
        ))}
      </div>
    </GameContext.Provider>
  );
};

export function useGame(): GameContextValue {
  const ctx = useContext(GameContext);
  if (!ctx) throw new Error('useGame must be used inside GameProvider');
  return ctx;
}
