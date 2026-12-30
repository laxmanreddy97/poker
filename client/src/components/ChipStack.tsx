import React from 'react';

interface ChipStackProps {
  amount: number;
  size?: 'sm' | 'md';
  showLabel?: boolean;
  className?: string;
}

function getChipColor(amount: number): { main: string; rim: string } {
  if (amount >= 500) return { main: '#1B1F27', rim: '#D4AF37' }; // Black / Gold
  if (amount >= 100) return { main: '#1D5B3F', rim: '#E8C96A' }; // Emerald
  if (amount >= 50) return { main: '#1E3A8A', rim: '#93C5FD' };  // Royal blue
  if (amount >= 25) return { main: '#8B1E2D', rim: '#FCA5A5' };  // Crimson
  return { main: '#B08922', rim: '#F8E7A6' };                    // Gold / Amber
}

export const ChipStack: React.FC<ChipStackProps> = ({
  amount,
  size = 'sm',
  showLabel = true,
  className = '',
}) => {
  const { main, rim } = getChipColor(amount);
  const stackCount = amount >= 500 ? 3 : amount >= 100 ? 2 : 1;
  const dim = size === 'sm' ? 14 : 18;
  const totalHeight = dim + (stackCount - 1) * 3;

  return (
    <div className={`inline-flex items-center gap-1.5 shrink-0 whitespace-nowrap leading-none ${className}`}>
      <div
        className="relative shrink-0"
        style={{ width: dim, height: totalHeight }}
        aria-hidden="true"
      >
        {Array.from({ length: stackCount }).map((_, idx) => (
          <span
            key={idx}
            className="absolute left-0 rounded-full border-2"
            style={{
              width: dim,
              height: dim,
              bottom: idx * 3,
              backgroundColor: main,
              borderColor: rim,
              boxShadow: 'inset 0 0 0 1px rgba(0,0,0,0.45), 0 1px 2px rgba(0,0,0,0.6)',
            }}
          />
        ))}
      </div>
      {showLabel && (
        <span
          className={`font-mono font-semibold tabular-nums text-gold-soft drop-shadow ${
            size === 'md' ? 'text-xs sm:text-sm' : 'text-[11px] sm:text-xs'
          }`}
        >
          {amount.toLocaleString()}
        </span>
      )}
    </div>
  );
};
