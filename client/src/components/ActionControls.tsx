import React, { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import { ArrowRight, Play, RotateCcw } from 'lucide-react';
import type { GameStateView, PlayerAction } from '../types/poker';

interface ActionControlsProps {
  gameState: GameStateView;
  isSubmitting: boolean;
  onAction: (action: PlayerAction) => void;
  onNextHand: () => void;
}

export const ActionControls: React.FC<ActionControlsProps> = ({
  gameState,
  isSubmitting,
  onAction,
  onNextHand,
}) => {
  const legal = gameState.legalActions;
  const selfPlayer = gameState.players.find((p) => p.id === gameState.selfPlayerId);
  const currentTurnPlayer = gameState.players.find(
    (p) => p.id === gameState.currentTurnPlayerId
  );

  const [betAmount, setBetAmount] = useState<number>(0);

  useEffect(() => {
    if (legal && (legal.canBet || legal.canRaise)) {
      setBetAmount(legal.minBetOrRaise);
    }
  }, [legal?.minBetOrRaise, legal?.maxBetOrRaise, legal?.canBet, legal?.canRaise, gameState.stage, gameState.handNumber]);

  // Hand complete state -> prominent Deal Next Hand button
  if (gameState.stage === 'hand_complete') {
    const canDealMore = gameState.players.length >= 2;
    const isMatchReset = !gameState.canStartGame && gameState.players.length >= 2;
    return (
      <div className="w-full max-w-2xl mx-auto px-3 pb-3">
        <div className="flex flex-col sm:flex-row items-center justify-between gap-3 rounded-2xl border border-gold/35 bg-[#11171F]/95 px-4 py-3 shadow-2xl backdrop-blur-md">
          <div className="text-center sm:text-left">
            <div className="text-xs font-semibold uppercase tracking-wider text-gold-light">
              Hand #{gameState.handNumber} Finished
            </div>
            <div className="text-xs text-slate-300 mt-0.5">
              {isMatchReset
                ? 'One player holds all the chips. Deal again to reset stacks.'
                : gameState.nextHandAt
                  ? 'Next hand will start automatically, or deal now.'
                  : 'Ready for the next deal.'}
            </div>
          </div>
          {canDealMore && (
            <button
              type="button"
              onClick={onNextHand}
              className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-b from-gold-light via-gold to-gold-dark px-5 py-2.5 text-sm font-bold text-[#0B0E11] shadow-gold hover:brightness-110 active:scale-[0.98] transition-all shrink-0"
            >
              {isMatchReset ? <RotateCcw className="h-4 w-4" /> : <Play className="h-4 w-4" />}
              <span>{isMatchReset ? 'Reset & New Match' : 'Deal Next Hand'}</span>
              <ArrowRight className="h-4 w-4" />
            </button>
          )}
        </div>
      </div>
    );
  }

  // Not player's turn
  if (!legal || !selfPlayer || !selfPlayer.isCurrentTurn) {
    return (
      <div className="w-full max-w-2xl mx-auto px-3 pb-3">
        <div className="flex items-center justify-center gap-2.5 rounded-2xl border border-white/10 bg-[#10151C]/85 px-4 py-3.5 text-xs sm:text-sm text-slate-300 backdrop-blur-md">
          <span className="h-2 w-2 rounded-full bg-gold/70 animate-pulse" />
          <span>
            {currentTurnPlayer
              ? currentTurnPlayer.isBot
                ? `${currentTurnPlayer.nickname} is thinking…`
                : `Waiting for ${currentTurnPlayer.nickname} to act…`
              : gameState.stage === 'waiting'
                ? 'Waiting for the hand to begin.'
                : 'Dealing cards…'}
          </span>
        </div>
      </div>
    );
  }

  const isBet = legal.canBet;
  const isRaise = legal.canRaise;
  const canWager = isBet || isRaise;
  const wagerLabel = isBet ? 'Bet' : 'Raise to';

  const applyPreset = (fraction: number) => {
    const potBase = gameState.totalPot + legal.callAmount;
    const raw =
      isBet
        ? Math.round(gameState.totalPot * fraction)
        : Math.round(gameState.currentBet + potBase * fraction);
    const clamped = Math.max(legal.minBetOrRaise, Math.min(legal.maxBetOrRaise, raw));
    setBetAmount(clamped);
  };

  const handleWagerSubmit = () => {
    const clamped = Math.max(
      legal.minBetOrRaise,
      Math.min(legal.maxBetOrRaise, Math.floor(betAmount || legal.minBetOrRaise))
    );
    if (clamped >= legal.maxBetOrRaise) {
      onAction({ type: 'all_in' });
      return;
    }
    onAction({ type: isBet ? 'bet' : 'raise', amount: clamped });
  };

  return (
    <motion.div
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      className="w-full max-w-4xl mx-auto px-2 sm:px-4 pb-3"
    >
      <div className="rounded-2xl border border-gold/40 bg-[#10151C]/95 p-3 sm:p-3.5 shadow-[0_14px_45px_rgba(0,0,0,0.7),0_0_24px_rgba(212,175,55,0.12)] backdrop-blur-md space-y-2.5">
        {/* Raise / Bet slider row */}
        {canWager && (
          <div className="flex flex-wrap items-center gap-2 sm:gap-3">
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setBetAmount(legal.minBetOrRaise)}
                className="rounded-lg border border-white/10 bg-white/[0.04] px-2 py-1 text-[11px] font-medium text-slate-200 hover:border-gold/50 hover:text-gold transition-colors"
              >
                Min
              </button>
              <button
                type="button"
                onClick={() => applyPreset(0.5)}
                className="rounded-lg border border-white/10 bg-white/[0.04] px-2 py-1 text-[11px] font-medium text-slate-200 hover:border-gold/50 hover:text-gold transition-colors"
              >
                ½ Pot
              </button>
              <button
                type="button"
                onClick={() => applyPreset(0.75)}
                className="rounded-lg border border-white/10 bg-white/[0.04] px-2 py-1 text-[11px] font-medium text-slate-200 hover:border-gold/50 hover:text-gold transition-colors"
              >
                ¾ Pot
              </button>
              <button
                type="button"
                onClick={() => applyPreset(1)}
                className="rounded-lg border border-white/10 bg-white/[0.04] px-2 py-1 text-[11px] font-medium text-slate-200 hover:border-gold/50 hover:text-gold transition-colors"
              >
                Pot
              </button>
            </div>

            <div className="flex-1 min-w-[140px] flex items-center gap-2">
              <input
                type="range"
                className="poker-slider w-full"
                min={legal.minBetOrRaise}
                max={legal.maxBetOrRaise}
                step={Math.max(1, gameState.config.smallBlind)}
                value={Math.max(legal.minBetOrRaise, Math.min(legal.maxBetOrRaise, betAmount))}
                onChange={(e) => setBetAmount(Number(e.target.value))}
                disabled={isSubmitting}
              />
              <input
                type="number"
                min={legal.minBetOrRaise}
                max={legal.maxBetOrRaise}
                value={betAmount}
                onChange={(e) => {
                  const val = Number(e.target.value);
                  if (Number.isFinite(val)) setBetAmount(val);
                }}
                onBlur={() => {
                  setBetAmount((v) =>
                    Math.max(legal.minBetOrRaise, Math.min(legal.maxBetOrRaise, Math.floor(v)))
                  );
                }}
                className="w-24 rounded-lg border border-white/15 bg-[#0A0E12] px-2.5 py-1.5 text-right font-mono text-xs font-bold tabular-nums text-gold-light focus:border-gold focus:outline-none"
                disabled={isSubmitting}
              />
            </div>
          </div>
        )}

        {/* Primary Action Buttons (only legal actions displayed) */}
        <div className="grid grid-cols-2 sm:flex sm:items-center sm:justify-end gap-2">
          <div className="hidden sm:flex items-center gap-2 mr-auto">
            <span className="h-2 w-2 rounded-full bg-gold shadow-[0_0_8px_#D4AF37]" />
            <span className="text-xs font-semibold uppercase tracking-wider text-gold-light">
              Your Turn
            </span>
          </div>

          {legal.canFold && (
            <button
              type="button"
              disabled={isSubmitting}
              onClick={() => onAction({ type: 'fold' })}
              className="rounded-xl border border-rose-500/40 bg-rose-950/75 px-4 sm:px-5 py-2.5 text-xs sm:text-sm font-bold text-rose-100 hover:bg-rose-900/80 active:scale-[0.98] disabled:opacity-50 transition-all"
            >
              Fold
            </button>
          )}

          {legal.canCheck && (
            <button
              type="button"
              disabled={isSubmitting}
              onClick={() => onAction({ type: 'check' })}
              className="rounded-xl border border-sky-400/40 bg-sky-950/75 px-4 sm:px-6 py-2.5 text-xs sm:text-sm font-bold text-sky-100 hover:bg-sky-900/80 active:scale-[0.98] disabled:opacity-50 transition-all"
            >
              Check
            </button>
          )}

          {legal.canCall && (
            <button
              type="button"
              disabled={isSubmitting}
              onClick={() => onAction({ type: 'call' })}
              className="rounded-xl border border-emerald-400/50 bg-emerald-900/80 px-4 sm:px-6 py-2.5 text-xs sm:text-sm font-bold text-emerald-50 hover:bg-emerald-800/90 active:scale-[0.98] disabled:opacity-50 transition-all"
            >
              Call <span className="font-mono">{legal.callAmount.toLocaleString()}</span>
            </button>
          )}

          {canWager && (
            <button
              type="button"
              disabled={isSubmitting}
              onClick={handleWagerSubmit}
              className="rounded-xl bg-gradient-to-b from-gold-light via-gold to-gold-dark px-4 sm:px-6 py-2.5 text-xs sm:text-sm font-bold text-[#0B0E11] shadow-gold hover:brightness-110 active:scale-[0.98] disabled:opacity-50 transition-all"
            >
              {wagerLabel}{' '}
              <span className="font-mono">
                {Math.max(
                  legal.minBetOrRaise,
                  Math.min(legal.maxBetOrRaise, Math.floor(betAmount || legal.minBetOrRaise))
                ).toLocaleString()}
              </span>
            </button>
          )}

          {legal.canAllIn && (
            <button
              type="button"
              disabled={isSubmitting}
              onClick={() => onAction({ type: 'all_in' })}
              className="rounded-xl border border-amber-400/60 bg-gradient-to-b from-amber-700/85 to-red-900/85 px-4 sm:px-5 py-2.5 text-xs sm:text-sm font-bold text-amber-50 hover:brightness-110 active:scale-[0.98] disabled:opacity-50 transition-all"
            >
              All-In <span className="font-mono">{legal.allInAmount.toLocaleString()}</span>
            </button>
          )}
        </div>
      </div>
    </motion.div>
  );
};
