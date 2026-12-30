import React, { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  Bot,
  Check,
  Copy,
  Crown,
  Link2,
  LogOut,
  Play,
  Plus,
  Settings2,
  Trash2,
  Users,
} from 'lucide-react';
import { Navbar } from '../components/Navbar';
import { buildInviteLink } from '../services/socket';
import { useGame } from '../store/gameStore';
import type { BotProfile } from '../types/poker';

const BOT_PROFILES: { value: BotProfile; label: string; desc: string }[] = [
  { value: 'conservative', label: 'Conservative', desc: 'Cautious heuristic strategy' },
  { value: 'balanced', label: 'Balanced', desc: 'Balanced heuristic strategy' },
  { value: 'aggressive', label: 'Aggressive', desc: 'Higher-risk betting heuristic' },
];

export const LobbyPage: React.FC = () => {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const roomParam = (searchParams.get('room') ?? '').toUpperCase();

  const {
    gameState,
    nickname,
    setNickname,
    createRoom,
    joinRoom,
    leaveRoom,
    addBot,
    removeBot,
    updateConfig,
    startGame,
    notify,
  } = useGame();

  const [nameInput, setNameInput] = useState(nickname || '');
  const [codeInput, setCodeInput] = useState(roomParam);
  const [copiedCode, setCopiedCode] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [selectedProfile, setSelectedProfile] = useState<BotProfile>('balanced');
  const [starting, setStarting] = useState(false);

  // Sync roomParam if URL changes
  useEffect(() => {
    if (roomParam) setCodeInput(roomParam);
  }, [roomParam]);

  // If game already started in this room, jump straight to table
  useEffect(() => {
    if (gameState && gameState.status === 'playing' && gameState.stage !== 'waiting') {
      navigate(`/table/${gameState.roomCode}`, { replace: true });
    }
  }, [gameState, navigate]);

  const handleCopy = async (text: string, type: 'code' | 'link') => {
    try {
      await navigator.clipboard.writeText(text);
      if (type === 'code') {
        setCopiedCode(true);
        setTimeout(() => setCopiedCode(false), 1800);
      } else {
        setCopiedLink(true);
        setTimeout(() => setCopiedLink(false), 1800);
      }
      notify(type === 'code' ? 'Room code copied!' : 'Invite link copied!', 'success');
    } catch {
      notify('Could not copy to clipboard.', 'error');
    }
  };

  const handleCreate = async () => {
    const clean = nameInput.trim();
    if (clean.length < 2) {
      notify('Enter a nickname (2+ chars).', 'error');
      return;
    }
    setNickname(clean);
    const ack = await createRoom({ nickname: clean });
    if (ack.ok && ack.roomCode) {
      navigate(`/lobby?room=${ack.roomCode}`, { replace: true });
    }
  };

  const handleJoin = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = nameInput.trim();
    if (clean.length < 2) {
      notify('Enter a nickname (2+ chars).', 'error');
      return;
    }
    const code = codeInput.trim().toUpperCase();
    if (code.length < 4) {
      notify('Enter a valid room code.', 'error');
      return;
    }
    setNickname(clean);
    const ack = await joinRoom({ roomCode: code, nickname: clean });
    if (ack.ok && ack.roomCode) {
      navigate(`/lobby?room=${ack.roomCode}`, { replace: true });
    }
  };

  const handleLeave = async () => {
    await leaveRoom();
    navigate('/');
  };

  const handleStart = async () => {
    setStarting(true);
    try {
      const ack = await startGame();
      if (ack.ok && gameState) {
        navigate(`/table/${gameState.roomCode}`);
      }
    } finally {
      setStarting(false);
    }
  };

  // Pre-room lobby gate (when visiting /lobby or invite link directly)
  if (!gameState) {
    return (
      <div className="min-h-screen bg-casino-radial flex flex-col">
        <Navbar />
        <main className="flex-1 flex items-center justify-center px-4 py-10">
          <div className="w-full max-w-md rounded-3xl border border-gold/25 bg-[#11161E]/95 p-6 sm:p-8 shadow-2xl space-y-5">
            <div className="text-center">
              <h2 className="font-display text-2xl font-bold tracking-[0.12em] text-gold-light">
                {roomParam ? `JOIN ROOM ${roomParam}` : 'ENTER LOBBY'}
              </h2>
              <p className="text-xs text-slate-400 mt-1">
                Pick a nickname to create a new private table or join an existing room.
              </p>
            </div>

            <div>
              <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-400 mb-1.5">
                Nickname
              </label>
              <input
                type="text"
                maxLength={18}
                value={nameInput}
                onChange={(e) => setNameInput(e.target.value)}
                placeholder="Your poker nickname"
                className="w-full rounded-xl border border-white/15 bg-[#0A0E12] px-4 py-3 text-sm text-white focus:border-gold focus:outline-none"
              />
            </div>

            <form onSubmit={handleJoin} className="space-y-3">
              <div>
                <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-400 mb-1.5">
                  Room Code
                </label>
                <input
                  type="text"
                  maxLength={8}
                  value={codeInput}
                  onChange={(e) => setCodeInput(e.target.value.toUpperCase())}
                  placeholder="e.g. K7M4PQ"
                  className="w-full rounded-xl border border-white/15 bg-[#0A0E12] px-4 py-3 font-mono text-sm font-bold tracking-[0.2em] uppercase text-gold-light focus:border-gold focus:outline-none"
                />
              </div>
              <button
                type="submit"
                className="w-full rounded-xl bg-gradient-to-b from-gold-light via-gold to-gold-dark py-3 text-sm font-bold text-[#0B0E11] shadow-gold hover:brightness-110 transition-all"
              >
                Join Room
              </button>
            </form>

            <div className="relative flex py-1 items-center">
              <div className="flex-grow border-t border-white/10" />
              <span className="shrink mx-3 text-[10px] uppercase tracking-widest text-slate-500">or</span>
              <div className="flex-grow border-t border-white/10" />
            </div>

            <button
              type="button"
              onClick={handleCreate}
              className="w-full rounded-xl border border-white/15 bg-white/[0.04] py-3 text-sm font-semibold text-white hover:border-gold/40 hover:text-gold-light transition-colors"
            >
              Create New Private Room
            </button>
          </div>
        </main>
      </div>
    );
  }

  const isHost = gameState.hostId === gameState.selfPlayerId;
  const seatsFull = gameState.players.length >= gameState.config.maxSeats;
  const inviteLink = buildInviteLink(gameState.roomCode);

  return (
    <div className="min-h-screen bg-casino-radial flex flex-col">
      <Navbar
        rightSlot={
          <button
            type="button"
            onClick={handleLeave}
            className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-white/[0.04] px-3 py-1.5 text-xs font-medium text-slate-200 hover:border-rose-400/50 hover:text-rose-200 transition-colors"
          >
            <LogOut className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Leave</span>
          </button>
        }
      />

      <main className="flex-1 w-full max-w-5xl mx-auto px-4 sm:px-6 py-8 space-y-6">
        {/* Room Header + Invite Bar */}
        <div className="rounded-3xl border border-gold/25 bg-[#11161E]/90 p-5 sm:p-6 shadow-xl flex flex-col md:flex-row md:items-center md:justify-between gap-4">
          <div>
            <div className="text-[11px] font-semibold uppercase tracking-[0.2em] text-slate-400">
              Private Poker Lobby
            </div>
            <div className="flex items-center gap-3 mt-1">
              <span className="font-mono text-3xl sm:text-4xl font-bold tracking-[0.18em] text-gold-light">
                {gameState.roomCode}
              </span>
              <span className="rounded-full border border-emerald-500/35 bg-emerald-950/60 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-300">
                {gameState.players.length}/{gameState.config.maxSeats} Seated
              </span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={() => handleCopy(gameState.roomCode, 'code')}
              className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/[0.04] px-3.5 py-2.5 text-xs font-semibold text-white hover:border-gold/50 transition-colors"
            >
              {copiedCode ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5 text-gold" />}
              <span>{copiedCode ? 'Copied' : 'Copy Code'}</span>
            </button>
            <button
              type="button"
              onClick={() => handleCopy(inviteLink, 'link')}
              className="inline-flex items-center gap-1.5 rounded-xl border border-gold/40 bg-gold/10 px-3.5 py-2.5 text-xs font-semibold text-gold-light hover:bg-gold/20 transition-colors"
            >
              {copiedLink ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Link2 className="h-3.5 w-3.5" />}
              <span>{copiedLink ? 'Link Copied' : 'Copy Invite Link'}</span>
            </button>
          </div>
        </div>

        <div className="grid lg:grid-cols-12 gap-6">
          {/* Player Roster */}
          <section className="lg:col-span-7 rounded-3xl border border-white/[0.08] bg-[#11161E]/85 p-5 sm:p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="inline-flex items-center gap-2 font-display text-lg font-bold tracking-wide text-white">
                <Users className="h-4 w-4 text-gold" />
                <span>Table Roster</span>
              </h2>
              <span className="text-xs text-slate-400">6 seats max</span>
            </div>

            <div className="space-y-2.5">
              {gameState.players.map((p) => (
                <div
                  key={p.id}
                  className="flex items-center justify-between rounded-2xl border border-white/[0.07] bg-[#0B0F14] px-4 py-3"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div
                      className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full border text-xs font-bold ${
                        p.isBot
                          ? 'border-gold/40 bg-[#1B2635] text-gold-light'
                          : 'border-emerald-500/40 bg-emerald-950/60 text-emerald-200'
                      }`}
                    >
                      {p.isBot ? <Bot className="h-4 w-4" /> : p.nickname.slice(0, 2).toUpperCase()}
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-semibold text-white truncate">
                          {p.nickname}
                          {p.id === gameState.selfPlayerId ? ' (You)' : ''}
                        </span>
                        {p.isHost && (
                          <span className="inline-flex items-center gap-1 rounded-full border border-gold/40 bg-gold/10 px-2 py-0.5 text-[10px] font-bold text-gold-light">
                            <Crown className="h-2.5 w-2.5" /> Host
                          </span>
                        )}
                        {p.isBot && (
                          <span className="rounded-full border border-sky-400/30 bg-sky-950/60 px-2 py-0.5 text-[10px] font-semibold uppercase text-sky-200">
                            {p.botProfile} AI
                          </span>
                        )}
                      </div>
                      <div className="font-mono text-xs text-slate-400">
                        Seat {p.seatIndex + 1} · Stack {p.stack.toLocaleString()}
                      </div>
                    </div>
                  </div>

                  {isHost && p.isBot && (
                    <button
                      type="button"
                      onClick={() => removeBot(p.id)}
                      className="rounded-lg p-2 text-slate-400 hover:bg-rose-950/50 hover:text-rose-300 transition-colors"
                      title="Remove bot"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  )}
                </div>
              ))}

              {/* Empty seat placeholders */}
              {Array.from({ length: Math.max(0, gameState.config.maxSeats - gameState.players.length) }).map(
                (_, i) => (
                  <div
                    key={`empty-${i}`}
                    className="flex items-center justify-center rounded-2xl border border-dashed border-white/10 bg-white/[0.015] px-4 py-3 text-xs text-slate-500"
                  >
                    Open Seat — Share room code or add a heuristic AI opponent
                  </div>
                )
              )}
            </div>

            {/* Add AI Bot Controls (Host only) */}
            {isHost && (
              <div className="pt-3 border-t border-white/[0.08] space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                    Add AI Opponent
                  </span>
                  <span className="text-[10px] text-slate-500">Heuristic strategy (not GTO)</span>
                </div>
                <div className="flex flex-col sm:flex-row gap-2">
                  <div className="grid grid-cols-3 gap-1.5 flex-1">
                    {BOT_PROFILES.map((bp) => (
                      <button
                        key={bp.value}
                        type="button"
                        onClick={() => setSelectedProfile(bp.value)}
                        title={bp.desc}
                        className={`rounded-xl border px-2 py-2 text-xs font-semibold transition-colors ${
                          selectedProfile === bp.value
                            ? 'border-gold/60 bg-gold/15 text-gold-light'
                            : 'border-white/10 bg-white/[0.03] text-slate-300 hover:border-white/25'
                        }`}
                      >
                        {bp.label}
                      </button>
                    ))}
                  </div>
                  <button
                    type="button"
                    disabled={seatsFull}
                    onClick={() => addBot(selectedProfile)}
                    className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-emerald-500/40 bg-emerald-950/70 px-4 py-2 text-xs font-bold text-emerald-100 hover:bg-emerald-900/70 disabled:opacity-40 transition-colors shrink-0"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span>Add Bot</span>
                  </button>
                </div>
              </div>
            )}
          </section>

          {/* Config & Start Panel */}
          <section className="lg:col-span-5 flex flex-col gap-5">
            <div className="rounded-3xl border border-white/[0.08] bg-[#11161E]/85 p-5 sm:p-6 space-y-4">
              <h2 className="inline-flex items-center gap-2 font-display text-lg font-bold tracking-wide text-white">
                <Settings2 className="h-4 w-4 text-gold" />
                <span>Table Settings</span>
              </h2>

              <div className="space-y-3 text-xs">
                <div className="flex items-center justify-between">
                  <label className="text-slate-300">Blinds (SB / BB)</label>
                  {isHost ? (
                    <select
                      value={`${gameState.config.smallBlind}/${gameState.config.bigBlind}`}
                      onChange={(e) => {
                        const [sb, bb] = e.target.value.split('/').map(Number);
                        updateConfig({ smallBlind: sb, bigBlind: bb });
                      }}
                      className="rounded-lg border border-white/15 bg-[#0A0E12] px-2.5 py-1.5 font-mono text-gold-light focus:border-gold focus:outline-none"
                    >
                      <option value="5/10">5 / 10</option>
                      <option value="10/20">10 / 20</option>
                      <option value="25/50">25 / 50</option>
                      <option value="50/100">50 / 100</option>
                    </select>
                  ) : (
                    <span className="font-mono text-gold-light font-semibold">
                      {gameState.config.smallBlind} / {gameState.config.bigBlind}
                    </span>
                  )}
                </div>

                <div className="flex items-center justify-between">
                  <label className="text-slate-300">Starting Stack</label>
                  {isHost ? (
                    <select
                      value={gameState.config.startingStack}
                      onChange={(e) => updateConfig({ startingStack: Number(e.target.value) })}
                      className="rounded-lg border border-white/15 bg-[#0A0E12] px-2.5 py-1.5 font-mono text-gold-light focus:border-gold focus:outline-none"
                    >
                      <option value={500}>500 chips</option>
                      <option value={1000}>1,000 chips</option>
                      <option value={2500}>2,500 chips</option>
                      <option value={5000}>5,000 chips</option>
                    </select>
                  ) : (
                    <span className="font-mono text-gold-light font-semibold">
                      {gameState.config.startingStack.toLocaleString()}
                    </span>
                  )}
                </div>

                <div className="flex items-center justify-between">
                  <label className="text-slate-300">Turn Timer</label>
                  {isHost ? (
                    <select
                      value={gameState.config.turnTimeoutSec}
                      onChange={(e) => updateConfig({ turnTimeoutSec: Number(e.target.value) })}
                      className="rounded-lg border border-white/15 bg-[#0A0E12] px-2.5 py-1.5 font-mono text-gold-light focus:border-gold focus:outline-none"
                    >
                      <option value={20}>20s</option>
                      <option value={30}>30s</option>
                      <option value={45}>45s</option>
                      <option value={60}>60s</option>
                    </select>
                  ) : (
                    <span className="font-mono text-gold-light font-semibold">
                      {gameState.config.turnTimeoutSec}s
                    </span>
                  )}
                </div>

                <div className="flex items-center justify-between">
                  <label className="text-slate-300">Auto-Deal Next Hand</label>
                  {isHost ? (
                    <select
                      value={gameState.config.autoNextHandSec}
                      onChange={(e) => updateConfig({ autoNextHandSec: Number(e.target.value) })}
                      className="rounded-lg border border-white/15 bg-[#0A0E12] px-2.5 py-1.5 font-mono text-gold-light focus:border-gold focus:outline-none"
                    >
                      <option value={0}>Manual</option>
                      <option value={5}>After 5s</option>
                      <option value={8}>After 8s</option>
                      <option value={12}>After 12s</option>
                    </select>
                  ) : (
                    <span className="font-mono text-gold-light font-semibold">
                      {gameState.config.autoNextHandSec === 0
                        ? 'Manual'
                        : `${gameState.config.autoNextHandSec}s`}
                    </span>
                  )}
                </div>
              </div>

              {!isHost && (
                <p className="text-[11px] text-slate-400 bg-white/[0.03] rounded-xl px-3 py-2 border border-white/[0.06]">
                  Waiting for the room host to start the game.
                </p>
              )}
            </div>

            {isHost && (
              <div className="space-y-2">
                <button
                  type="button"
                  disabled={!gameState.canStartGame || starting}
                  onClick={handleStart}
                  className="w-full inline-flex items-center justify-center gap-2 rounded-2xl bg-gradient-to-b from-gold-light via-gold to-gold-dark px-6 py-4 text-base font-bold text-[#0B0E11] shadow-gold hover:brightness-110 active:scale-[0.99] disabled:opacity-45 disabled:cursor-not-allowed transition-all"
                >
                  <Play className="h-5 w-5" />
                  <span>{starting ? 'Dealing First Hand…' : 'Start Game'}</span>
                </button>
                {!gameState.canStartGame && (
                  <p className="text-center text-xs text-amber-300/90">
                    Add at least one AI opponent or invite a friend to begin (minimum 2 players).
                  </p>
                )}
              </div>
            )}
          </section>
        </div>
      </main>
    </div>
  );
};
