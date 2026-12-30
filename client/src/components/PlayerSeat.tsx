import React, { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import { Bot, Crown, WifiOff } from 'lucide-react';
import { ChipStack } from './ChipStack';
import { PlayingCard } from './PlayingCard';
import type { Card, PublicPlayerView } from '../types/poker';
import { cardId } from '../types/poker';

interface PlayerSeatProps {
  player: PublicPlayerView;
  isSelf: boolean;
  /** Places the active street bet chip pill & status inward toward the center of the table. */
  betPlacement?: 'above' | 'below';
  turnDeadline: number | null;
  turnTimeoutSec: number;
  winningCardKeys: Set<string>;
  showdownMode: boolean;
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length >= 2) return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  return name.slice(0, 2).toUpperCase();
}

function actionBadgeTone(type?: PublicPlayerView['lastActionType']): string {
  switch (type) {
    case 'fold':
      return 'bg-slate-800/95 text-slate-300 border-slate-600/50';
    case 'check':
      return 'bg-sky-950/95 text-sky-200 border-sky-500/45';
    case 'call':
      return 'bg-emerald-950/95 text-emerald-200 border-emerald-500/45';
    case 'bet':
    case 'raise':
      return 'bg-amber-950/95 text-gold-light border-gold/55';
    case 'all_in':
      return 'bg-rose-950/95 text-rose-100 border-rose-400/65';
    case 'blind':
      return 'bg-[#1D2430]/95 text-slate-200 border-white/20';
    default:
      return 'bg-[#161B22]/95 text-slate-200 border-white/15';
  }
}

export const PlayerSeat: React.FC<PlayerSeatProps> = ({
  player,
  isSelf,
  betPlacement = 'below',
  turnDeadline,
  turnTimeoutSec,
  winningCardKeys,
  showdownMode,
}) => {
  const [remainingPct, setRemainingPct] = useState<number>(100);

  useEffect(() => {
    if (!player.isCurrentTurn || !turnDeadline) {
      setRemainingPct(100);
      return;
    }
    const totalMs = Math.max(1000, turnTimeoutSec * 1000);
    const update = () => {
      const left = Math.max(0, turnDeadline - Date.now());
      setRemainingPct(Math.max(0, Math.min(100, (left / totalMs) * 100)));
    };
    update();
    const id = window.setInterval(update, 200);
    return () => window.clearInterval(id);
  }, [player.isCurrentTurn, turnDeadline, turnTimeoutSec]);

  const cards: Card[] | undefined = player.holeCards;
  const isFolded = player.hasFolded;

  const hasStatus =
    Boolean(player.isWinner && player.wonAmount) ||
    Boolean(player.handDescription && showdownMode && !isFolded) ||
    Boolean(player.lastAction);

  // Single compact inward row combining bet chip stack + action/winner pill
  // Keeps seat height compact & steady so seats never push into header or action bar.
  const inwardRow = (
    <div className="min-h-[24px] flex flex-wrap items-center justify-center gap-1 shrink-0 w-full">
      {player.currentBet > 0 && (
        <motion.div
          initial={{ scale: 0.8, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          className="inline-flex items-center rounded-full border border-gold/45 bg-[#0A0E12]/92 px-2 py-0.5 shadow-md backdrop-blur-sm"
        >
          <ChipStack amount={player.currentBet} size="sm" />
        </motion.div>
      )}

      {player.isWinner && player.wonAmount ? (
        <motion.div
          initial={{ y: 2, opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          className="rounded-full border border-gold bg-gradient-to-r from-gold-dark via-gold to-gold-dark px-2 py-0.5 text-[10px] font-bold text-[#0B0E11] shadow-md whitespace-nowrap"
        >
          +{player.wonAmount.toLocaleString()}
        </motion.div>
      ) : player.handDescription && showdownMode && !isFolded ? (
        <div
          className="rounded-full border border-emerald-400/45 bg-emerald-950/95 px-2 py-0.5 text-[10px] font-medium text-emerald-200 max-w-[140px] truncate shadow"
          title={player.handDescription}
        >
          {player.handDescription}
        </div>
      ) : player.lastAction ? (
        <div
          className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold tracking-wide shadow whitespace-nowrap max-w-[130px] truncate ${actionBadgeTone(
            player.lastActionType
          )}`}
          title={player.lastAction}
        >
          {player.lastAction}
        </div>
      ) : !hasStatus && player.currentBet === 0 ? (
        <div className="h-[20px]" aria-hidden="true" />
      ) : null}
    </div>
  );

  const roleBadges = (
    <>
      {player.isDealer && (
        <span
          className="inline-flex h-4 min-w-[16px] items-center justify-center rounded-full border border-[#0B0E11] bg-gradient-to-br from-gold-soft to-gold-dark px-1 text-[9px] font-black text-[#0B0E11] shadow shrink-0"
          title="Dealer Button"
        >
          D
        </span>
      )}
      {player.isSmallBlind && (
        <span
          className="inline-flex h-4 items-center rounded-full border border-sky-400/50 bg-sky-950 px-1.5 text-[9px] font-bold text-sky-200 shrink-0"
          title="Small Blind"
        >
          SB
        </span>
      )}
      {player.isBigBlind && (
        <span
          className="inline-flex h-4 items-center rounded-full border border-amber-400/50 bg-amber-950 px-1.5 text-[9px] font-bold text-amber-200 shrink-0"
          title="Big Blind"
        >
          BB
        </span>
      )}
      {!player.isConnected && !player.isBot && (
        <span
          className="inline-flex h-4 items-center gap-0.5 rounded-full border border-rose-400/60 bg-rose-950 px-1 text-[9px] font-semibold text-rose-200 shrink-0"
          title="Player disconnected (seat preserved)"
        >
          <WifiOff className="h-2.5 w-2.5" />
        </span>
      )}
    </>
  );

  return (
    <motion.div
      layout
      initial={{ opacity: 0, scale: 0.94 }}
      animate={{ opacity: 1, scale: 1 }}
      transition={{ duration: 0.22 }}
      className="relative flex flex-col items-center gap-1 select-none w-full min-w-0 max-w-[180px]"
    >
      {/* Inward bet & action strip for bottom-half seats */}
      {betPlacement === 'above' && inwardRow}

      {/* Hole cards row (separated cleanly from nameplate and badges) */}
      <div className="flex items-end justify-center gap-1 min-h-[42px] sm:min-h-[56px] shrink-0">
        {cards && cards.length > 0 ? (
          cards.map((card, i) => (
            <PlayingCard
              key={cardId(card)}
              card={card}
              size="sm"
              highlighted={showdownMode && winningCardKeys.has(cardId(card))}
              dimmed={isFolded}
              delay={i * 0.06}
            />
          ))
        ) : player.hasCards ? (
          <>
            <PlayingCard faceDown size="sm" dimmed={isFolded} />
            <PlayingCard faceDown size="sm" dimmed={isFolded} delay={0.04} />
          </>
        ) : (
          <div className="h-[42px] sm:h-[56px]" aria-hidden="true" />
        )}
      </div>

      {/* Main nameplate panel */}
      <div
        className={`relative w-full min-w-0 rounded-xl border px-2 py-1.5 backdrop-blur-md transition-all duration-300 ${
          player.isWinner
            ? 'border-gold bg-[#14231A]/95 shadow-[0_0_24px_rgba(212,175,55,0.5)]'
            : player.isCurrentTurn
              ? 'border-gold/95 bg-[#141A22]/96 gold-border-glow'
              : isFolded
                ? 'border-white/10 bg-[#0E1217]/82 opacity-70'
                : 'border-white/15 bg-[#11161D]/94 shadow-xl'
        }`}
      >
        <div className="flex items-center gap-2 min-w-0">
          {/* Avatar */}
          <div
            className={`relative flex h-7 w-7 sm:h-8 sm:w-8 shrink-0 items-center justify-center rounded-full border text-[11px] sm:text-xs font-bold ${
              player.isBot
                ? 'border-gold/45 bg-gradient-to-br from-[#1C2A3A] to-[#0F1722] text-gold-light'
                : isSelf
                  ? 'border-emerald-400/65 bg-gradient-to-br from-[#0F5138] to-[#082E1F] text-emerald-100'
                  : 'border-white/20 bg-gradient-to-br from-[#232A35] to-[#13171D] text-slate-200'
            }`}
          >
            {player.isBot ? <Bot className="h-3.5 w-3.5 sm:h-4 sm:w-4" /> : getInitials(player.nickname)}
          </div>

          {/* Nickname, stack, and inline role badges */}
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1 min-w-0">
              {player.isHost && (
                <Crown
                  className="h-3 w-3 text-gold shrink-0"
                  aria-label="Room Host"
                />
              )}
              <span
                className="truncate text-[11px] sm:text-xs font-semibold text-white leading-tight"
                title={player.nickname}
              >
                {player.nickname}
              </span>
              {isSelf && (
                <span className="shrink-0 text-[9px] font-bold uppercase tracking-wide text-emerald-300">
                  You
                </span>
              )}
            </div>

            <div className="flex items-center justify-between gap-1 mt-0.5 min-w-0">
              <span className="font-mono text-[11px] sm:text-xs font-bold tabular-nums text-gold-light leading-tight truncate">
                {player.stack.toLocaleString()}
              </span>
              <div className="flex items-center gap-1 shrink-0">
                {roleBadges}
                {player.isBot && player.botProfile && !player.isDealer && !player.isSmallBlind && !player.isBigBlind && (
                  <span className="rounded bg-white/[0.07] px-1 py-0.5 text-[9px] uppercase tracking-wider text-slate-300 leading-none">
                    {player.botProfile.slice(0, 3)}
                  </span>
                )}
              </div>
            </div>
          </div>
        </div>

        {/* Turn timer progress bar */}
        {player.isCurrentTurn && turnDeadline && (
          <div className="mt-1.5 h-1 w-full overflow-hidden rounded-full bg-white/10">
            <div
              className={`h-full transition-all duration-200 ${
                remainingPct < 25 ? 'bg-rose-500' : 'bg-gold'
              }`}
              style={{ width: `${remainingPct}%` }}
            />
          </div>
        )}
      </div>

      {/* Inward bet & action strip for top-half seats */}
      {betPlacement === 'below' && inwardRow}
    </motion.div>
  );
};
