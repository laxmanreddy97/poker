import React, { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { Bot, Check, Copy, Link2, LogOut, MessageSquare, PanelRightClose } from 'lucide-react';
import { ActionControls } from '../components/ActionControls';
import { ChatPanel } from '../components/ChatPanel';
import { Navbar } from '../components/Navbar';
import { PokerTable } from '../components/PokerTable';
import { buildInviteLink } from '../services/socket';
import { useGame } from '../store/gameStore';

export const TablePage: React.FC = () => {
  const { roomCode } = useParams<{ roomCode: string }>();
  const navigate = useNavigate();
  const {
    gameState,
    nickname,
    joinRoom,
    leaveRoom,
    submitAction,
    nextHand,
    sendChat,
    addBot,
    isSubmittingAction,
    notify,
  } = useGame();

  const [drawerOpen, setDrawerOpen] = useState(true);
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);

  // If user opens /table/CODE directly on refresh, redirect to lobby to rejoin cleanly with token
  useEffect(() => {
    if (!gameState && roomCode) {
      const code = roomCode.toUpperCase();
      if (nickname) {
        joinRoom({ roomCode: code, nickname }).then((ack) => {
          if (!ack.ok) {
            navigate(`/lobby?room=${code}`, { replace: true });
          }
        });
      } else {
        navigate(`/lobby?room=${code}`, { replace: true });
      }
    }
  }, [gameState, roomCode, nickname, joinRoom, navigate]);

  const handleLeave = async () => {
    await leaveRoom();
    navigate('/');
  };

  const handleCopyCode = async () => {
    if (!gameState) return;
    try {
      await navigator.clipboard.writeText(gameState.roomCode);
      setCopiedCode(true);
      setTimeout(() => setCopiedCode(false), 1600);
      notify(`Copied code ${gameState.roomCode}`, 'success');
    } catch {
      notify('Could not copy room code.', 'error');
    }
  };

  const handleCopyInvite = async () => {
    if (!gameState) return;
    try {
      await navigator.clipboard.writeText(buildInviteLink(gameState.roomCode));
      notify('Invite link copied!', 'success');
    } catch {
      notify('Could not copy invite link.', 'error');
    }
  };

  if (!gameState) {
    return (
      <div className="min-h-screen bg-casino-radial flex items-center justify-center">
        <div className="text-center space-y-2">
          <div className="font-display text-xl text-gold-light tracking-widest">POKER LAB</div>
          <p className="text-xs text-slate-400">Connecting to table…</p>
        </div>
      </div>
    );
  }

  const isHost = gameState.hostId === gameState.selfPlayerId;
  const canQuickAddBot = isHost && gameState.players.length < gameState.config.maxSeats;

  return (
    <div className="min-h-screen lg:h-screen bg-casino-radial flex flex-col lg:overflow-hidden">
      <div className="sticky top-0 z-40 shrink-0">
        <Navbar
          compact
          rightSlot={
            <div className="flex items-center gap-1 sm:gap-2 shrink-0">
              {/* Room Code pill */}
              <button
                type="button"
                onClick={handleCopyCode}
                className="inline-flex items-center gap-1 rounded-lg border border-gold/35 bg-gold/10 px-2 py-1.5 font-mono text-[11px] font-bold tracking-wider text-gold-light hover:bg-gold/20 transition-colors"
                title="Click to copy room code"
              >
                {copiedCode ? <Check className="h-3 w-3 text-emerald-400" /> : <Copy className="h-3 w-3" />}
                <span>{gameState.roomCode}</span>
              </button>

              <button
                type="button"
                onClick={handleCopyInvite}
                className="hidden sm:inline-flex h-8 w-8 items-center justify-center rounded-lg border border-white/10 bg-white/[0.03] text-slate-300 hover:border-gold/40 hover:text-gold transition-colors"
                title="Copy invite link"
              >
                <Link2 className="h-4 w-4" />
              </button>

              {canQuickAddBot && (
                <button
                  type="button"
                  onClick={() => addBot('balanced')}
                  className="hidden md:inline-flex items-center gap-1 rounded-lg border border-emerald-500/35 bg-emerald-950/50 px-2.5 py-1.5 text-[11px] font-semibold text-emerald-200 hover:bg-emerald-900/60 transition-colors"
                  title="Add Balanced AI opponent for next hand"
                >
                  <Bot className="h-3.5 w-3.5" />
                  <span>+ AI</span>
                </button>
              )}

              {/* Desktop drawer toggle */}
              <button
                type="button"
                onClick={() => setDrawerOpen((v) => !v)}
                className="hidden lg:inline-flex h-8 w-8 items-center justify-center rounded-lg border border-white/10 bg-white/[0.03] text-slate-300 hover:border-gold/40 hover:text-gold transition-colors"
                title="Toggle Chat / Log / History"
              >
                {drawerOpen ? <PanelRightClose className="h-4 w-4" /> : <MessageSquare className="h-4 w-4" />}
              </button>

              {/* Mobile drawer toggle */}
              <button
                type="button"
                onClick={() => setMobileDrawerOpen(true)}
                className="lg:hidden inline-flex h-8 w-8 items-center justify-center rounded-lg border border-white/10 bg-white/[0.03] text-slate-300 hover:border-gold/40 hover:text-gold transition-colors"
                title="Open Chat / Log / History"
                aria-label="Open chat and log"
              >
                <MessageSquare className="h-4 w-4" />
              </button>

              <button
                type="button"
                onClick={handleLeave}
                className="inline-flex h-8 items-center gap-1 rounded-lg border border-white/10 bg-white/[0.03] px-2 sm:px-2.5 text-[11px] font-semibold text-slate-200 hover:border-rose-400/50 hover:text-rose-200 transition-colors"
                title="Leave Room"
                aria-label="Leave room"
              >
                <LogOut className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Leave</span>
              </button>
            </div>
          }
        />
      </div>

      {/* Main Content Area */}
      <div className="flex-1 flex min-h-0 lg:overflow-hidden">
        {/* Table + Controls Column (automatically receives remaining width beside sidebar) */}
        <div className="flex-1 flex flex-col min-w-0 min-h-0">
          <div className="flex-1 flex flex-col min-h-0 lg:overflow-y-auto overflow-x-hidden slim-scroll">
            <PokerTable gameState={gameState} />
          </div>
          <div className="sticky lg:static bottom-0 z-30 shrink-0 border-t border-white/[0.06] bg-[#0B0E11]/95 backdrop-blur-md pt-2">
            <ActionControls
              gameState={gameState}
              isSubmitting={isSubmittingAction}
              onAction={submitAction}
              onNextHand={nextHand}
            />
          </div>
        </div>

        {/* Desktop Side Drawer */}
        {drawerOpen && (
          <div className="hidden lg:block w-[280px] xl:w-[320px] shrink-0 h-full">
            <ChatPanel gameState={gameState} onSendChat={sendChat} />
          </div>
        )}
      </div>

      {/* Mobile Drawer Overlay */}
      {mobileDrawerOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex justify-end bg-black/60 backdrop-blur-sm">
          <div className="w-[88%] max-w-[340px] h-full shadow-2xl">
            <ChatPanel
              gameState={gameState}
              onSendChat={sendChat}
              onClose={() => setMobileDrawerOpen(false)}
            />
          </div>
        </div>
      )}
    </div>
  );
};
