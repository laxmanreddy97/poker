import React, { useMemo } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Trophy } from 'lucide-react';
import { ChipStack } from './ChipStack';
import { PlayerSeat } from './PlayerSeat';
import { PlayingCard } from './PlayingCard';
import { cardId, type GameStateView, type PublicPlayerView } from '../types/poker';

interface PokerTableProps {
  gameState: GameStateView;
}

/**
 * Six distinct visual slots distributed evenly clockwise around the oval table:
 *   Slot 0: Bottom-Center (always reserved for the local player)
 *   Slot 1: Bottom-Left
 *   Slot 2: Top-Left
 *   Slot 3: Top-Center
 *   Slot 4: Top-Right
 *   Slot 5: Bottom-Right
 *
 * NOTE: Slots 0 and 3 explicitly reset `md:col-span-1` so they stay centered in column 2
 * and NEVER span into column 3 on desktop/laptop viewports.
 */
interface SlotLayout {
  gridClass: string;
  betPlacement: 'above' | 'below';
}

const SLOT_LAYOUTS: Record<number, SlotLayout> = {
  0: {
    // Bottom-Center (Self)
    gridClass:
      'col-start-1 col-span-2 row-start-5 md:col-span-1 md:col-start-2 md:row-start-3 justify-self-center self-start',
    betPlacement: 'above',
  },
  1: {
    // Bottom-Left
    gridClass:
      'col-span-1 col-start-1 row-start-4 md:col-start-1 md:row-start-3 justify-self-center self-start',
    betPlacement: 'above',
  },
  2: {
    // Top-Left
    gridClass:
      'col-span-1 col-start-1 row-start-2 md:col-start-1 md:row-start-1 justify-self-center self-end',
    betPlacement: 'below',
  },
  3: {
    // Top-Center
    gridClass:
      'col-start-1 col-span-2 row-start-1 md:col-span-1 md:col-start-2 md:row-start-1 justify-self-center self-end',
    betPlacement: 'below',
  },
  4: {
    // Top-Right
    gridClass:
      'col-span-1 col-start-2 row-start-2 md:col-start-3 md:row-start-1 justify-self-center self-end',
    betPlacement: 'below',
  },
  5: {
    // Bottom-Right
    gridClass:
      'col-span-1 col-start-2 row-start-4 md:col-start-3 md:row-start-3 justify-self-center self-start',
    betPlacement: 'above',
  },
};

/**
 * Bijective visual slot assignment for 2–6 players so every player gets a distinct,
 * symmetrically balanced seat while preserving clockwise table order.
 */
function mapRelativeToVisualSlot(relativeIndex: number, playerCount: number): number {
  if (playerCount <= 2) {
    return relativeIndex === 0 ? 0 : 3;
  }
  if (playerCount === 3) {
    return [0, 2, 4][relativeIndex] ?? relativeIndex;
  }
  if (playerCount === 4) {
    return [0, 1, 3, 5][relativeIndex] ?? relativeIndex;
  }
  if (playerCount === 5) {
    return [0, 1, 2, 4, 5][relativeIndex] ?? relativeIndex;
  }
  return relativeIndex % 6;
}

function stageLabel(stage: GameStateView['stage']): string {
  switch (stage) {
    case 'waiting': return 'Waiting for players';
    case 'posting_blinds': return 'Posting Blinds';
    case 'preflop': return 'Pre-Flop';
    case 'flop': return 'Flop';
    case 'turn': return 'Turn';
    case 'river': return 'River';
    case 'showdown': return 'Showdown';
    case 'hand_complete': return 'Hand Complete';
  }
}

export const PokerTable: React.FC<PokerTableProps> = ({ gameState }) => {
  const selfPlayer = useMemo(
    () => gameState.players.find((p) => p.id === gameState.selfPlayerId),
    [gameState.players, gameState.selfPlayerId]
  );

  // Rotate seating clockwise so the local player always sits at slot 0 (bottom center)
  const positionedPlayers = useMemo(() => {
    const sorted = [...gameState.players].sort((a, b) => a.seatIndex - b.seatIndex);
    const anchorIdx = Math.max(
      0,
      sorted.findIndex((p) => p.id === (selfPlayer?.id ?? sorted[0]?.id))
    );
    const ordered: PublicPlayerView[] = [
      ...sorted.slice(anchorIdx),
      ...sorted.slice(0, anchorIdx),
    ];

    return ordered.map((player, relativeIndex) => ({
      player,
      visualSlot: mapRelativeToVisualSlot(relativeIndex, ordered.length),
    }));
  }, [gameState.players, selfPlayer]);

  const showdownMode =
    gameState.stage === 'showdown' ||
    (gameState.stage === 'hand_complete' && gameState.handCompleteReason === 'showdown');

  const winningCardKeys = useMemo(() => {
    const keys = new Set<string>();
    for (const w of gameState.winners) {
      if (w.winningCards) {
        for (const c of w.winningCards) {
          keys.add(cardId(c));
        }
      }
    }
    return keys;
  }, [gameState.winners]);

  const primaryWinner = gameState.winners[0];
  const isActiveBettingStage =
    gameState.stage === 'preflop' ||
    gameState.stage === 'flop' ||
    gameState.stage === 'turn' ||
    gameState.stage === 'river';

  return (
    <div className="poker-table-container w-full max-w-[1140px] mx-auto my-auto px-2 sm:px-4 lg:px-5 py-2 sm:py-3">
      {/*
        Responsive CSS Grid wrapping the oval poker table:
        - Mobile (< md): 2 equal columns (`minmax(0, 1fr)`) × 5 rows (vertical oval)
        - Desktop/Laptop (md+): 3 symmetric columns × 3 rows (classic horizontal oval)
        Uses `my-auto` inside parent instead of flexbox vertical centering so the top row
        can NEVER be pushed above y=0 behind the navbar on shorter screens.
      */}
      <div className="relative w-full grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)] md:grid-cols-[minmax(0,1fr)_minmax(260px,1.6fr)_minmax(0,1fr)] gap-x-2 sm:gap-x-3 lg:gap-x-4 gap-y-2 md:gap-y-2.5 items-center">
        {/* Oval wooden rail & emerald felt background aligned to sit cleanly behind the seat perimeter */}
        <div
          aria-hidden="true"
          className="pointer-events-none col-start-1 col-span-2 row-start-2 row-end-5 md:col-start-1 md:col-end-4 md:row-start-1 md:row-end-4 self-stretch mx-0 sm:mx-2 md:mx-4 my-12 md:my-[58px] rounded-[72px] sm:rounded-[110px] md:rounded-[190px] table-rail p-2.5 sm:p-3 md:p-3.5"
        >
          <div className="felt-surface relative h-full w-full rounded-[62px] sm:rounded-[98px] md:rounded-[176px] border-2 border-gold/30 shadow-[inset_0_0_75px_rgba(0,0,0,0.62)]">
            <div className="absolute inset-2.5 sm:inset-4 md:inset-5 rounded-[52px] sm:rounded-[84px] md:rounded-[158px] border border-gold/20" />
          </div>
        </div>

        {/* Center Board Area: Branding, Stage, Pot, Side Pots, 5 Community Cards, Current Bet / Winner Banner */}
        <div className="relative z-10 col-start-1 col-span-2 row-start-3 md:col-start-1 md:col-end-4 md:row-start-2 flex flex-col items-center justify-center gap-1.5 py-2 sm:py-3 px-4 sm:px-8 min-w-0">
          {/* Subtle table watermark branding */}
          <div className="flex flex-col items-center opacity-25 select-none pointer-events-none">
            <span className="font-display text-xs sm:text-sm lg:text-base font-bold tracking-[0.26em] text-gold-light">
              POKER LAB
            </span>
            <span className="text-[9px] sm:text-[10px] tracking-[0.2em] uppercase text-gold-soft">
              Texas Hold’em · {gameState.config.smallBlind}/{gameState.config.bigBlind}
            </span>
          </div>

          {/* Hand stage pill & pot row */}
          <div className="flex flex-wrap items-center justify-center gap-2">
            <div className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-black/45 px-2.5 py-0.5 backdrop-blur-sm shadow">
              <span className="font-mono text-[10px] font-semibold uppercase tracking-widest text-gold-light">
                Hand #{gameState.handNumber || '—'}
              </span>
              <span className="h-1 w-1 rounded-full bg-gold/60" />
              <span className="text-[11px] font-medium text-emerald-100">
                {stageLabel(gameState.stage)}
              </span>
            </div>

            {gameState.totalPot > 0 && (
              <div className="inline-flex items-center gap-1.5 rounded-full border border-gold/45 bg-[#090F0C]/90 px-3 py-0.5 shadow-lg backdrop-blur-sm">
                <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-300">
                  Pot
                </span>
                <ChipStack amount={gameState.totalPot} size="sm" />
              </div>
            )}
          </div>

          {/* Side pot pills */}
          {gameState.pots.length > 1 && (
            <div className="flex flex-wrap items-center justify-center gap-1.5">
              {gameState.pots.map((pot) => (
                <span
                  key={pot.label}
                  className="rounded-full border border-white/15 bg-black/50 px-2 py-0.5 font-mono text-[10px] text-slate-200 whitespace-nowrap"
                >
                  {pot.label}: {pot.amount.toLocaleString()}
                </span>
              ))}
            </div>
          )}

          {/* Five community cards */}
          <div className="flex items-center justify-center gap-1.5 sm:gap-2 my-0.5 min-h-[62px] sm:min-h-[68px] lg:min-h-[78px]">
            {[0, 1, 2, 3, 4].map((idx) => {
              const card = gameState.communityCards[idx];
              if (!card) {
                return (
                  <div
                    key={`slot-${idx}`}
                    className="w-11 h-[62px] sm:w-12 sm:h-[68px] lg:w-14 lg:h-[78px] rounded-md sm:rounded-lg border border-dashed border-white/20 bg-black/20 shrink-0"
                  />
                );
              }
              return (
                <PlayingCard
                  key={cardId(card)}
                  card={card}
                  size="md"
                  highlighted={showdownMode && winningCardKeys.has(cardId(card))}
                  delay={idx >= 3 ? 0.06 : idx * 0.08}
                  className="shrink-0"
                />
              );
            })}
          </div>

          {/* Current bet line OR Winner announcement banner */}
          <div className="min-h-[28px] flex items-center justify-center">
            <AnimatePresence mode="wait">
              {gameState.stage === 'hand_complete' && primaryWinner ? (
                <motion.div
                  key="winner-banner"
                  initial={{ opacity: 0, y: 6, scale: 0.96 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: 4 }}
                  className="rounded-xl border border-gold/70 bg-[#0B1410]/95 px-3.5 py-1.5 text-center shadow-[0_8px_24px_rgba(0,0,0,0.65),0_0_16px_rgba(212,175,55,0.28)] backdrop-blur-md"
                >
                  <div className="flex items-center justify-center gap-1.5 text-gold-light">
                    <Trophy className="h-3.5 w-3.5 text-gold shrink-0" />
                    <span className="font-display text-xs sm:text-sm font-bold tracking-wide">
                      {gameState.winners.length === 1
                        ? `${primaryWinner.nickname} wins ${primaryWinner.amount.toLocaleString()}!`
                        : 'Split / Multi-Pot Result'}
                    </span>
                  </div>
                  {gameState.winners.length === 1 && primaryWinner.handName && (
                    <div className="text-[11px] text-emerald-200 font-medium">
                      {primaryWinner.handName}
                    </div>
                  )}
                  {gameState.winners.length > 1 && (
                    <div className="mt-0.5 flex flex-wrap items-center justify-center gap-x-2.5 gap-y-0.5 text-[10px] text-emerald-100">
                      {gameState.winners.map((w, idx) => (
                        <span key={`${w.playerId}-${w.potLabel}-${idx}`}>
                          <strong>{w.nickname}</strong> +{w.amount.toLocaleString()} ({w.potLabel}
                          {w.handName ? ` · ${w.handName}` : ''})
                        </span>
                      ))}
                    </div>
                  )}
                </motion.div>
              ) : gameState.currentBet > 0 && isActiveBettingStage ? (
                <motion.div
                  key="current-bet"
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  className="text-[11px] font-medium text-emerald-100/90 font-mono rounded-full bg-black/35 border border-white/10 px-2.5 py-0.5"
                >
                  Current bet: {gameState.currentBet.toLocaleString()}
                </motion.div>
              ) : null}
            </AnimatePresence>
          </div>
        </div>

        {/* Six distinct seat grid cells distributed evenly around the oval */}
        {positionedPlayers.map(({ player, visualSlot }) => {
          const layout = SLOT_LAYOUTS[visualSlot] ?? SLOT_LAYOUTS[0];
          return (
            <div
              key={player.id}
              data-seat-slot={visualSlot}
              className={`relative z-20 flex items-center justify-center min-w-0 w-full max-w-[180px] ${layout.gridClass}`}
            >
              <PlayerSeat
                player={player}
                isSelf={player.id === gameState.selfPlayerId}
                betPlacement={layout.betPlacement}
                turnDeadline={gameState.turnDeadline}
                turnTimeoutSec={gameState.config.turnTimeoutSec}
                winningCardKeys={winningCardKeys}
                showdownMode={showdownMode}
              />
            </div>
          );
        })}
      </div>
    </div>
  );
};
