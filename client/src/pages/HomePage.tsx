import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import { ArrowRight, Bot, Globe2, Plus, ShieldCheck, Users } from 'lucide-react';
import { Navbar } from '../components/Navbar';
import { PlayingCard } from '../components/PlayingCard';
import { useGame } from '../store/gameStore';
import type { BotProfile } from '../types/poker';

export const HomePage: React.FC = () => {
  const navigate = useNavigate();
  const { nickname, setNickname, createRoom, joinRoom, connectionStatus, notify } = useGame();

  const [nameInput, setNameInput] = useState(nickname || '');
  const [joinCode, setJoinCode] = useState('');
  const [showJoin, setShowJoin] = useState(false);
  const [busy, setBusy] = useState<'create' | 'join' | 'ai' | null>(null);

  const ensureNickname = (): string | null => {
    const clean = nameInput.trim();
    if (clean.length < 2) {
      notify('Enter a nickname (at least 2 characters) to continue.', 'error');
      return null;
    }
    setNickname(clean);
    return clean;
  };

  const handleCreateRoom = async () => {
    const clean = ensureNickname();
    if (!clean) return;
    setBusy('create');
    try {
      const ack = await createRoom({ nickname: clean });
      if (ack.ok && ack.roomCode) {
        navigate(`/lobby?room=${ack.roomCode}`);
      }
    } finally {
      setBusy(null);
    }
  };

  const handlePlayAI = async () => {
    const clean = ensureNickname();
    if (!clean) return;
    setBusy('ai');
    try {
      const botProfiles: BotProfile[] = ['conservative', 'balanced', 'aggressive'];
      const ack = await createRoom({ nickname: clean, practiceMode: true, botProfiles });
      if (ack.ok && ack.roomCode) {
        navigate(`/lobby?room=${ack.roomCode}`);
      }
    } finally {
      setBusy(null);
    }
  };

  const handleJoinRoom = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = ensureNickname();
    if (!clean) return;
    const code = joinCode.trim().toUpperCase();
    if (code.length < 4) {
      notify('Enter a valid room code.', 'error');
      return;
    }
    setBusy('join');
    try {
      const ack = await joinRoom({ roomCode: code, nickname: clean });
      if (ack.ok && ack.roomCode) {
        navigate(`/lobby?room=${ack.roomCode}`);
      }
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="min-h-screen bg-casino-radial flex flex-col">
      <Navbar />

      <main className="flex-1 flex items-center justify-center px-4 sm:px-8 py-10 sm:py-14">
        <div className="w-full max-w-5xl grid lg:grid-cols-12 gap-10 lg:gap-12 items-center">
          {/* Left Hero Branding */}
          <motion.div
            initial={{ opacity: 0, y: 18 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.45 }}
            className="lg:col-span-7 space-y-6 text-center lg:text-left"
          >
            <div className="inline-flex items-center gap-2 rounded-full border border-gold/30 bg-gold/10 px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.2em] text-gold-light">
              <span>Play-Money Texas Hold’em</span>
            </div>

            <div>
              <h1 className="font-display text-4xl sm:text-5xl lg:text-6xl font-bold tracking-[0.1em] text-transparent bg-clip-text bg-gradient-to-b from-[#FFF5D6] via-gold-light to-gold-dark drop-shadow">
                POKER LAB
              </h1>
              <p className="mt-2 font-display text-lg sm:text-xl tracking-[0.18em] text-emerald-200/90 uppercase">
                Play. Think. Outsmart.
              </p>
            </div>

            <p className="text-sm sm:text-base text-slate-300 max-w-xl mx-auto lg:mx-0 leading-relaxed">
              Launch a private six-seat Texas Hold’em table in seconds. Share one invite link to play
              across different devices and networks in real time—or sharpen your instincts against
              configurable heuristic AI opponents.
            </p>

            {/* Decorative card fan */}
            <div className="hidden sm:flex items-center justify-center lg:justify-start pt-2 pl-2">
              <div className="flex items-center -space-x-5">
                <PlayingCard card={{ rank: 14, suit: 's' }} size="lg" className="-rotate-12" delay={0.05} />
                <PlayingCard card={{ rank: 14, suit: 'h' }} size="lg" className="-rotate-3 -translate-y-2" delay={0.12} highlighted />
                <PlayingCard card={{ rank: 13, suit: 'd' }} size="lg" className="rotate-6" delay={0.2} />
                <PlayingCard faceDown size="lg" className="rotate-12 translate-y-1" delay={0.28} />
              </div>
            </div>

            {/* Feature highlights */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2">
              <div className="flex items-center gap-2.5 rounded-xl border border-white/[0.07] bg-white/[0.025] px-3 py-2.5 text-left">
                <Globe2 className="h-4 w-4 text-gold shrink-0" />
                <div className="text-xs">
                  <div className="font-semibold text-white">Cross-Network</div>
                  <div className="text-slate-400">Live Socket.IO sync</div>
                </div>
              </div>
              <div className="flex items-center gap-2.5 rounded-xl border border-white/[0.07] bg-white/[0.025] px-3 py-2.5 text-left">
                <ShieldCheck className="h-4 w-4 text-emerald-400 shrink-0" />
                <div className="text-xs">
                  <div className="font-semibold text-white">Server-Authoritative</div>
                  <div className="text-slate-400">Isolated hole cards</div>
                </div>
              </div>
              <div className="flex items-center gap-2.5 rounded-xl border border-white/[0.07] bg-white/[0.025] px-3 py-2.5 text-left">
                <Bot className="h-4 w-4 text-sky-400 shrink-0" />
                <div className="text-xs">
                  <div className="font-semibold text-white">Heuristic AI</div>
                  <div className="text-slate-400">3 distinct bot styles</div>
                </div>
              </div>
            </div>
          </motion.div>

          {/* Right Action Panel */}
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.45, delay: 0.1 }}
            className="lg:col-span-5"
          >
            <div className="rounded-3xl border border-gold/25 bg-[#11161E]/90 p-6 sm:p-7 shadow-[0_24px_70px_rgba(0,0,0,0.65)] backdrop-blur-xl space-y-5">
              <div>
                <label className="block text-[11px] font-semibold uppercase tracking-[0.16em] text-slate-400 mb-2">
                  Your Table Nickname
                </label>
                <input
                  type="text"
                  maxLength={18}
                  value={nameInput}
                  onChange={(e) => setNameInput(e.target.value)}
                  placeholder="e.g. Maverick"
                  className="w-full rounded-xl border border-white/15 bg-[#0A0E12] px-4 py-3 text-sm font-medium text-white placeholder:text-slate-500 focus:border-gold focus:outline-none focus:ring-1 focus:ring-gold/40"
                />
              </div>

              <div className="space-y-2.5">
                <button
                  type="button"
                  disabled={busy !== null}
                  onClick={handleCreateRoom}
                  className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-gradient-to-b from-gold-light via-gold to-gold-dark px-5 py-3.5 text-sm font-bold text-[#0B0E11] shadow-gold hover:brightness-110 active:scale-[0.99] disabled:opacity-60 transition-all"
                >
                  <Plus className="h-4 w-4" />
                  <span>{busy === 'create' ? 'Creating Room…' : 'Create Private Room'}</span>
                  <ArrowRight className="h-4 w-4" />
                </button>

                <button
                  type="button"
                  disabled={busy !== null}
                  onClick={handlePlayAI}
                  className="w-full inline-flex items-center justify-center gap-2 rounded-xl border border-emerald-500/40 bg-emerald-950/60 px-5 py-3 text-sm font-semibold text-emerald-100 hover:bg-emerald-900/70 active:scale-[0.99] disabled:opacity-60 transition-all"
                >
                  <Bot className="h-4 w-4 text-emerald-300" />
                  <span>{busy === 'ai' ? 'Setting up Table…' : 'Play Against AI'}</span>
                </button>

                <button
                  type="button"
                  onClick={() => setShowJoin((v) => !v)}
                  className="w-full inline-flex items-center justify-center gap-2 rounded-xl border border-white/15 bg-white/[0.04] px-5 py-3 text-sm font-semibold text-slate-100 hover:border-gold/40 hover:text-gold-light transition-all"
                >
                  <Users className="h-4 w-4" />
                  <span>Join Room with Code</span>
                </button>
              </div>

              {showJoin && (
                <form onSubmit={handleJoinRoom} className="pt-2 border-t border-white/[0.08] flex gap-2">
                  <input
                    type="text"
                    maxLength={8}
                    value={joinCode}
                    onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
                    placeholder="ROOM CODE"
                    className="flex-1 rounded-xl border border-white/15 bg-[#0A0E12] px-3.5 py-2.5 font-mono text-sm font-bold tracking-[0.2em] uppercase text-gold-light placeholder:text-slate-600 focus:border-gold focus:outline-none"
                  />
                  <button
                    type="submit"
                    disabled={busy !== null}
                    className="rounded-xl bg-white/10 border border-gold/40 px-4 py-2.5 text-sm font-bold text-gold-light hover:bg-gold hover:text-[#0B0E11] disabled:opacity-50 transition-colors"
                  >
                    {busy === 'join' ? '…' : 'Join'}
                  </button>
                </form>
              )}

              {connectionStatus !== 'connected' && (
                <p className="text-[11px] text-amber-300/90 text-center bg-amber-950/30 border border-amber-500/20 rounded-lg px-3 py-2">
                  Connecting to game server… Free-tier cloud servers may take 20–40 seconds to wake up.
                </p>
              )}
            </div>
          </motion.div>
        </div>
      </main>

      <footer className="border-t border-white/[0.05] py-4 px-6 text-center text-[11px] text-slate-500">
        POKER LAB is strictly a free play-money poker platform for learning and friendly games. No real money, deposits, or prizes.
      </footer>
    </div>
  );
};
