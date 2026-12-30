import React from 'react';
import { Link } from 'react-router-dom';
import { Wifi, WifiOff, Volume2, VolumeX } from 'lucide-react';
import { useGame } from '../store/gameStore';

interface NavbarProps {
  rightSlot?: React.ReactNode;
  compact?: boolean;
}

export const ConnectionBadge: React.FC = () => {
  const { connectionStatus } = useGame();
  const styles =
    connectionStatus === 'connected'
      ? 'border-emerald-500/35 bg-emerald-950/50 text-emerald-300'
      : connectionStatus === 'connecting'
        ? 'border-amber-500/35 bg-amber-950/50 text-amber-300'
        : 'border-rose-500/35 bg-rose-950/50 text-rose-300';

  const label =
    connectionStatus === 'connected'
      ? 'Live'
      : connectionStatus === 'connecting'
        ? 'Connecting'
        : 'Offline';

  return (
    <div
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-medium tracking-wide ${styles}`}
      title={
        connectionStatus === 'connected'
          ? 'Connected to multiplayer server'
          : 'Waiting for server (free-tier backend may take ~30s to wake up)'
      }
    >
      {connectionStatus === 'connected' ? (
        <>
          <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 shadow-[0_0_8px_#34d399]" />
          <Wifi className="h-3 w-3 hidden sm:block" />
        </>
      ) : (
        <WifiOff className="h-3 w-3" />
      )}
      <span className="hidden sm:inline">{label}</span>
    </div>
  );
};

export const Navbar: React.FC<NavbarProps> = ({ rightSlot, compact = false }) => {
  const { soundEnabled, toggleSound } = useGame();

  return (
    <header
      className={`w-full border-b border-white/[0.06] bg-[#0B0E11]/92 backdrop-blur-md z-30 ${
        compact ? 'h-14 px-2.5 sm:px-5' : 'h-16 px-4 sm:px-8'
      } flex items-center justify-between gap-2 min-w-0`}
    >
      <Link to="/" className="flex items-center gap-2 group shrink-0">
        <div className="relative flex h-8 w-8 sm:h-9 sm:w-9 items-center justify-center rounded-xl border border-gold/40 bg-gradient-to-br from-[#1B222C] to-[#0E1318] shadow-md group-hover:border-gold/70 transition-colors">
          <svg viewBox="0 0 24 24" className="h-4 w-4 sm:h-5 sm:w-5 text-gold" fill="currentColor">
            <path d="M12 2.2C12 2.2 5 8.6 5 13c0 2.5 1.9 4 4 4 1.3 0 2.4-.7 2.8-1.6l-1 4.1h2.4l-1-4.1c.4.9 1.5 1.6 2.8 1.6 2.1 0 4-1.5 4-4 0-4.4-7-10.8-7-10.8z" />
          </svg>
        </div>
        <div className="leading-none">
          <div className="font-display text-xs sm:text-base font-bold tracking-[0.12em] sm:tracking-[0.16em] text-gold-light whitespace-nowrap">
            POKER LAB
          </div>
          {!compact && (
            <div className="text-[10px] tracking-[0.2em] uppercase text-slate-400 mt-0.5 hidden sm:block">
              Play. Think. Outsmart.
            </div>
          )}
        </div>
      </Link>

      <div className="flex items-center gap-1.5 sm:gap-2.5 min-w-0 shrink-0">
        <ConnectionBadge />
        <button
          onClick={toggleSound}
          type="button"
          className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-white/10 bg-white/[0.03] text-slate-300 hover:border-gold/40 hover:text-gold transition-colors"
          title={soundEnabled ? 'Mute sound effects' : 'Enable sound effects'}
          aria-label="Toggle sound"
        >
          {soundEnabled ? <Volume2 className="h-4 w-4" /> : <VolumeX className="h-4 w-4" />}
        </button>
        {rightSlot}
      </div>
    </header>
  );
};
