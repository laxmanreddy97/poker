import React from 'react';
import { motion } from 'framer-motion';
import { formatRank, isRedSuit, suitSymbol, type Card } from '../types/poker';

interface PlayingCardProps {
  card?: Card;
  faceDown?: boolean;
  size?: 'xs' | 'sm' | 'md' | 'lg';
  highlighted?: boolean;
  dimmed?: boolean;
  className?: string;
  delay?: number;
}

const SIZE_CLASSES: Record<NonNullable<PlayingCardProps['size']>, string> = {
  xs: 'w-7 h-10 rounded-[4px] text-[10px]',
  sm: 'w-10 h-14 rounded-md text-xs',
  md: 'w-11 h-[62px] sm:w-12 sm:h-[68px] lg:w-14 lg:h-[78px] rounded-md sm:rounded-lg text-xs sm:text-sm',
  lg: 'w-14 h-20 sm:w-16 sm:h-[92px] rounded-lg text-base',
};

export const PlayingCard: React.FC<PlayingCardProps> = ({
  card,
  faceDown = false,
  size = 'md',
  highlighted = false,
  dimmed = false,
  className = '',
  delay = 0,
}) => {
  const showBack = faceDown || !card;

  if (showBack) {
    return (
      <motion.div
        initial={{ opacity: 0, y: -12, scale: 0.9 }}
        animate={{ opacity: dimmed ? 0.45 : 1, y: 0, scale: 1 }}
        transition={{ duration: 0.28, delay }}
        className={`relative select-none overflow-hidden border border-gold/45 bg-[#102A43] p-[2px] shadow-card ${SIZE_CLASSES[size]} ${className}`}
      >
        <div className="h-full w-full rounded-[3px] border border-gold/35 card-back-pattern flex items-center justify-center">
          <div className="h-3 w-3 rounded-full border border-gold/50 bg-[#0B0E11]/70 flex items-center justify-center">
            <div className="h-1 w-1 rotate-45 bg-gold" />
          </div>
        </div>
      </motion.div>
    );
  }

  const red = isRedSuit(card.suit);
  const rank = formatRank(card.rank);
  const symbol = suitSymbol(card.suit);

  return (
    <motion.div
      initial={{ opacity: 0, rotateY: 90, scale: 0.92 }}
      animate={{ opacity: dimmed ? 0.45 : 1, rotateY: 0, scale: 1 }}
      transition={{ duration: 0.32, delay, ease: 'easeOut' }}
      className={`relative select-none flex flex-col justify-between bg-gradient-to-br from-[#FFFFFF] via-[#FAF8F2] to-[#ECE7DA] shadow-card border ${
        highlighted
          ? 'border-gold ring-2 ring-gold/80 shadow-[0_0_20px_rgba(212,175,55,0.65)] -translate-y-1'
          : 'border-slate-300/90'
      } ${red ? 'text-[#C92A3E]' : 'text-[#181B22]'} ${SIZE_CLASSES[size]} p-1 sm:p-1.5 font-sans ${className}`}
    >
      {/* Top-left index */}
      <div className="flex flex-col items-start leading-none font-bold tracking-tight">
        <span>{rank}</span>
        <span className={size === 'xs' ? 'text-[8px]' : 'text-[10px] sm:text-xs'}>{symbol}</span>
      </div>

      {/* Center suit watermark */}
      <div
        className={`absolute inset-0 flex items-center justify-center pointer-events-none ${
          size === 'xs' ? 'text-sm' : size === 'sm' ? 'text-lg' : size === 'md' ? 'text-2xl sm:text-3xl' : 'text-3xl'
        }`}
      >
        <span className="opacity-90 drop-shadow-[0_1px_1px_rgba(0,0,0,0.06)]">{symbol}</span>
      </div>

      {/* Bottom-right inverted index */}
      {size !== 'xs' && (
        <div className="flex flex-col items-end leading-none font-bold tracking-tight rotate-180">
          <span>{rank}</span>
        </div>
      )}
    </motion.div>
  );
};
