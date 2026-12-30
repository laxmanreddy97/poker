import React, { useEffect, useRef, useState } from 'react';
import { History, MessageSquare, ScrollText, Send, X } from 'lucide-react';
import { PlayingCard } from './PlayingCard';
import { cardId, type GameStateView } from '../types/poker';

interface ChatPanelProps {
  gameState: GameStateView;
  onSendChat: (text: string) => void;
  onClose?: () => void;
}

type TabKey = 'chat' | 'log' | 'history';

export const ChatPanel: React.FC<ChatPanelProps> = ({ gameState, onSendChat, onClose }) => {
  const [tab, setTab] = useState<TabKey>('chat');
  const [draft, setDraft] = useState('');
  const chatEndRef = useRef<HTMLDivElement | null>(null);
  const logEndRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (tab === 'chat') {
      chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    } else if (tab === 'log') {
      logEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [gameState.chat.length, gameState.gameLog.length, tab]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = draft.trim();
    if (!trimmed) return;
    onSendChat(trimmed);
    setDraft('');
  };

  return (
    <aside className="flex h-full w-full flex-col border-l border-white/[0.08] bg-[#0F1319]/98 backdrop-blur-xl">
      {/* Header tabs */}
      <div className="flex items-center justify-between border-b border-white/[0.08] px-2 py-2 gap-1">
        <div className="flex items-center gap-1 flex-1">
          <button
            type="button"
            onClick={() => setTab('chat')}
            className={`flex-1 inline-flex items-center justify-center gap-1.5 rounded-lg px-2 py-1.5 text-xs font-semibold transition-colors ${
              tab === 'chat'
                ? 'bg-gold/15 text-gold-light border border-gold/30'
                : 'text-slate-400 hover:text-slate-200 border border-transparent'
            }`}
          >
            <MessageSquare className="h-3.5 w-3.5" />
            <span>Chat</span>
          </button>
          <button
            type="button"
            onClick={() => setTab('log')}
            className={`flex-1 inline-flex items-center justify-center gap-1.5 rounded-lg px-2 py-1.5 text-xs font-semibold transition-colors ${
              tab === 'log'
                ? 'bg-gold/15 text-gold-light border border-gold/30'
                : 'text-slate-400 hover:text-slate-200 border border-transparent'
            }`}
          >
            <ScrollText className="h-3.5 w-3.5" />
            <span>Log</span>
          </button>
          <button
            type="button"
            onClick={() => setTab('history')}
            className={`flex-1 inline-flex items-center justify-center gap-1.5 rounded-lg px-2 py-1.5 text-xs font-semibold transition-colors ${
              tab === 'history'
                ? 'bg-gold/15 text-gold-light border border-gold/30'
                : 'text-slate-400 hover:text-slate-200 border border-transparent'
            }`}
          >
            <History className="h-3.5 w-3.5" />
            <span>Hands</span>
          </button>
        </div>
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-white/5 hover:text-white lg:hidden"
            aria-label="Close panel"
          >
            <X className="h-4 w-4" />
          </button>
        )}
      </div>

      {/* Tab Body */}
      <div className="flex-1 overflow-y-auto slim-scroll p-3 space-y-2">
        {tab === 'chat' && (
          <>
            {gameState.chat.length === 0 ? (
              <p className="text-center text-xs text-slate-500 mt-8">No messages yet. Say hello!</p>
            ) : (
              gameState.chat.map((msg) => (
                <div
                  key={msg.id}
                  className={
                    msg.isSystem
                      ? 'text-[11px] text-slate-400 italic py-0.5 border-l-2 border-gold/30 pl-2'
                      : 'rounded-xl bg-white/[0.04] border border-white/[0.06] px-2.5 py-2'
                  }
                >
                  {!msg.isSystem && (
                    <div className="flex items-center justify-between gap-2 mb-0.5">
                      <span
                        className={`text-[11px] font-semibold ${
                          msg.senderId === gameState.selfPlayerId ? 'text-gold-light' : 'text-emerald-300'
                        }`}
                      >
                        {msg.senderName}
                      </span>
                      <span className="text-[10px] text-slate-500 font-mono">
                        {new Date(msg.timestamp).toLocaleTimeString([], {
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </span>
                    </div>
                  )}
                  <p className="text-xs text-slate-200 break-words leading-relaxed">{msg.text}</p>
                </div>
              ))
            )}
            <div ref={chatEndRef} />
          </>
        )}

        {tab === 'log' && (
          <>
            {gameState.gameLog.length === 0 ? (
              <p className="text-center text-xs text-slate-500 mt-8">Game log will appear once play starts.</p>
            ) : (
              gameState.gameLog.map((entry) => (
                <div
                  key={entry.id}
                  className={`text-[11px] leading-relaxed py-0.5 ${
                    entry.kind === 'stage'
                      ? 'text-gold-light font-semibold pt-2 border-t border-white/[0.06]'
                      : entry.kind === 'winner'
                        ? 'text-emerald-300 font-semibold'
                        : entry.kind === 'blind'
                          ? 'text-slate-400'
                          : 'text-slate-200'
                  }`}
                >
                  {entry.message}
                </div>
              ))
            )}
            <div ref={logEndRef} />
          </>
        )}

        {tab === 'history' && (
          <>
            {gameState.handHistory.length === 0 ? (
              <p className="text-center text-xs text-slate-500 mt-8">Completed hands will be recorded here.</p>
            ) : (
              gameState.handHistory.map((h) => (
                <div
                  key={`${h.handNumber}-${h.timestamp}`}
                  className="rounded-xl border border-white/[0.08] bg-white/[0.03] p-2.5 space-y-2"
                >
                  <div className="flex items-center justify-between">
                    <span className="font-mono text-[11px] font-bold text-gold-light">
                      Hand #{h.handNumber}
                    </span>
                    <span className="font-mono text-[11px] text-slate-300">
                      Pot {h.totalPot.toLocaleString()}
                    </span>
                  </div>
                  {h.communityCards.length > 0 && (
                    <div className="flex items-center gap-1">
                      {h.communityCards.map((c) => (
                        <PlayingCard key={cardId(c)} card={c} size="xs" />
                      ))}
                    </div>
                  )}
                  <p className="text-[11px] text-emerald-200 leading-snug">{h.summary}</p>
                </div>
              ))
            )}
          </>
        )}
      </div>

      {/* Chat Input */}
      {tab === 'chat' && (
        <form onSubmit={handleSubmit} className="border-t border-white/[0.08] p-2.5 flex items-center gap-2">
          <input
            type="text"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            maxLength={280}
            placeholder="Message table…"
            className="flex-1 rounded-xl border border-white/10 bg-[#0A0D12] px-3 py-2 text-xs text-white placeholder:text-slate-500 focus:border-gold/50 focus:outline-none"
          />
          <button
            type="submit"
            disabled={!draft.trim()}
            className="inline-flex h-8 w-8 items-center justify-center rounded-xl bg-gold text-[#0B0E11] hover:bg-gold-light disabled:opacity-40 transition-colors"
            aria-label="Send message"
          >
            <Send className="h-3.5 w-3.5" />
          </button>
        </form>
      )}
    </aside>
  );
};
