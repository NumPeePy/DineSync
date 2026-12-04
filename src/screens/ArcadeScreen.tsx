import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  Ban,
  Check,
  Crown,
  Dices,
  ExternalLink,
  Gamepad2,
  Link2,
  Play,
  Plus,
  QrCode,
  RotateCcw,
  Search,
  Sparkles,
  Trophy,
  Users,
  Wifi,
} from 'lucide-react';
import { avatars, demoPlayers } from '../data/urbanForkSeedData';
import { DineSyncUiState } from '../state/useDineSyncStore';
import {
  ActiveGameRoom,
  GameCategory,
  GameDefinition,
  GameResultSummary,
  IntegrationType,
  OrderStatus,
  PlayMode,
  ServiceRequestType,
} from '../types/dinesync';
import { CompactInGameOrderStrip, GameCard } from '../components/DineSyncComponents';
import { QrCodeGraphic } from '../components/QrWidgets';
import {
  ChessGame,
  ConnectFourGame,
  DotsAndBoxesGame,
  LudoGame,
  TicTacToeGame,
} from '../components/games/BoardGames';
import {
  GuessThePriceGame,
  MysteryPlateGame,
  SketchAndGuessGame,
} from '../components/games/ExclusiveAndCreativeGames';
import {
  MemoryMatchGame,
  ReactionRushGame,
  RockPaperScissorsGame,
} from '../components/games/QuickGames';
import {
  EmojiMysteryGame,
  QuizArenaGame,
  WordScrambleGame,
} from '../components/games/WordAndQuizGames';

const ONLINE_MULTIPLAYER_GAME_IDS = new Set([
  'tic_tac_toe',
  'connect_four',
  'rock_paper_scissors',
  'chess',
  'ludo',
  'food_trivia',
  'word_scramble',
  'reaction_rush',
]);

interface OnlineMovePayload {
  cellIndex?: number;
  column?: number;
  choice?: 'rock' | 'paper' | 'scissors';
  from?: number;
  to?: number;
  promotion?: 'Q' | 'R' | 'B' | 'N';
  resign?: boolean;
  action?: 'roll' | 'moveToken' | 'advance' | 'tap' | 'nextRound' | 'finishRound';
  tokenIndex?: number;
  answerIndex?: number;
  guessWord?: string;
  usedHint?: boolean;
  skip?: boolean;
}

interface ArcadeScreenProps {
  uiState: DineSyncUiState;
  onUpdateFilters: (search?: string, category?: GameCategory, mode?: PlayMode | null) => void;
  onSurpriseMe: () => void;
  onLaunchGame: (game: GameDefinition, mode: PlayMode) => void;
  onCreateOnlineRoom: (
    game: GameDefinition,
    mode: PlayMode,
    visibility?: 'TABLE' | 'CROSS_TABLE'
  ) => Promise<string | null>;
  onJoinOnlineRoomByCode: (roomCode: string) => Promise<boolean>;
  onToggleOnlineRoomReady: () => Promise<void> | void;
  onStartOnlineRoom: () => Promise<void> | void;
  onJoinDemoRoom: (room: ActiveGameRoom) => void;
  onSendOnlineMove: (payload: OnlineMovePayload) => void;
  onRequestOnlineRematch: () => void;
  onToggleFavorite: (gameId: string) => void;
  onGameCompleted: (
    score: number,
    didWin: boolean,
    outcomeLabel: string,
    detailNote: string
  ) => void;
  onReplayGame: () => void;
  onExitGame: () => void;
  onQuickServiceRequest: (type: ServiceRequestType) => void;
  onJumpToOrders: () => void;
  onSendLoungeReaction: (reaction: string) => void;
  onToggleBlockDemoPlayer: (playerId: string) => void;
}

export const ArcadeScreen: React.FC<ArcadeScreenProps> = ({
  uiState,
  onUpdateFilters,
  onSurpriseMe,
  onLaunchGame,
  onCreateOnlineRoom,
  onJoinOnlineRoomByCode,
  onToggleOnlineRoomReady,
  onStartOnlineRoom,
  onJoinDemoRoom,
  onSendOnlineMove,
  onRequestOnlineRematch,
  onToggleFavorite,
  onGameCompleted,
  onReplayGame,
  onExitGame,
  onQuickServiceRequest,
  onJumpToOrders,
  onSendLoungeReaction,
  onToggleBlockDemoPlayer,
}) => {
  const [selectedGameForDialog, setSelectedGameForDialog] = useState<GameDefinition | null>(null);
  const [arcadeSubTab, setArcadeSubTab] = useState<'discover' | 'lounge'>('discover');
  const [roomCodeInput, setRoomCodeInput] = useState('');
  const [copiedLink, setCopiedLink] = useState(false);
  const [showInviteQr, setShowInviteQr] = useState(false);
  const [countdownSeconds, setCountdownSeconds] = useState<number | null>(null);

  const activeSession = uiState.activeGameSession;
  const lastResult = uiState.lastGameResult;
  const activeOnlineRoom =
    uiState.activeOnlineRoom &&
    activeSession?.roomCode &&
    uiState.activeOnlineRoom.roomCode === activeSession.roomCode
      ? uiState.activeOnlineRoom
      : null;

  useEffect(() => {
    if (!activeOnlineRoom || activeOnlineRoom.status !== 'STARTING' || !activeOnlineRoom.countdownEndsAt) {
      setCountdownSeconds(null);
      return;
    }
    const tick = () => {
      const ms = new Date(activeOnlineRoom.countdownEndsAt!).getTime() - Date.now();
      setCountdownSeconds(Math.max(1, Math.ceil(ms / 1000)));
    };
    tick();
    const timer = setInterval(tick, 200);
    return () => clearInterval(timer);
  }, [activeOnlineRoom?.status, activeOnlineRoom?.countdownEndsAt]);

  const filteredGames = useMemo(() => {
    return uiState.games.filter((g) => {
      if (!g.isEnabled) return false;
      if (
        uiState.selectedGameCategory !== GameCategory.ALL &&
        g.category !== uiState.selectedGameCategory
      ) {
        return false;
      }
      if (uiState.selectedModeFilter && !g.supportedModes.includes(uiState.selectedModeFilter)) {
        return false;
      }
      if (uiState.arcadeSearch.trim()) {
        const q = uiState.arcadeSearch.toLowerCase();
        return (
          g.title.toLowerCase().includes(q) || g.shortDescription.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [uiState.games, uiState.arcadeSearch, uiState.selectedGameCategory, uiState.selectedModeFilter]);

  const liveOnlineRooms = useMemo(
    () => uiState.activeRooms.filter((r) => !r.isDemoRoom),
    [uiState.activeRooms]
  );
  const demoRooms = useMemo(
    () => uiState.activeRooms.filter((r) => r.isDemoRoom),
    [uiState.activeRooms]
  );

  const getRoomInviteUrl = (roomCode: string) =>
    typeof window !== 'undefined'
      ? `${window.location.origin}/play/room/${roomCode}`
      : `/play/room/${roomCode}`;

  const handleCopyInviteLink = async (roomCode: string) => {
    const shareUrl = getRoomInviteUrl(roomCode);
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 1800);
    } catch {
      // ignore
    }
  };

  if (activeSession) {
    const activeOrder = uiState.orders.find(
      (o) => o.tableCode === uiState.tableCode && o.status !== OrderStatus.COMPLETED
    );

    const isHost = Boolean(activeOnlineRoom && activeOnlineRoom.hostGuestId === uiState.guestId);
    const myPlayer = activeOnlineRoom?.players.find((p) => p.guestId === uiState.guestId) ?? null;
    const unreadyNonHosts = activeOnlineRoom
      ? activeOnlineRoom.players.filter(
          (p) => p.guestId !== activeOnlineRoom.hostGuestId && !p.ready
        )
      : [];
    const canHostStart = Boolean(
      activeOnlineRoom &&
        isHost &&
        activeOnlineRoom.status === 'WAITING' &&
        activeOnlineRoom.players.length >= activeOnlineRoom.minPlayers &&
        unreadyNonHosts.length === 0
    );

    return (
      <div className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2">
            <button
              type="button"
              onClick={onExitGame}
              aria-label="Back to Arcade"
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-surface-border bg-surface-card text-ink-primary hover:bg-surface-muted"
            >
              <ArrowLeft className="h-5 w-5" />
            </button>
            <div className="min-w-0">
              <h2 className="truncate font-display text-lg font-bold text-ink-primary">
                {activeSession.game.title}
              </h2>
              <p className="truncate text-xs font-semibold text-coral-accent">
                {activeOnlineRoom
                  ? `${activeOnlineRoom.visibility === 'CROSS_TABLE' ? 'Cross-Table' : `Table ${activeOnlineRoom.tableCode}`} Room · ${activeOnlineRoom.roomCode}`
                  : activeSession.game.id === 'dots_and_boxes' &&
                    activeSession.mode !== PlayMode.SOLO
                  ? 'Local Pass & Play (Same Device)'
                  : activeSession.mode}
              </p>
            </div>
          </div>

          <span className="shrink-0 rounded-xl bg-green-tint px-2.5 py-1 text-xs font-bold text-green-accent">
            +{activeSession.game.dinePointsReward} pts
          </span>
        </div>

        <CompactInGameOrderStrip
          tableCode={uiState.tableCode}
          activeOrder={activeOrder}
          onQuickServiceRequest={onQuickServiceRequest}
          onJumpToOrders={onJumpToOrders}
        />

        {activeOnlineRoom && (
          <div className="space-y-3 rounded-2xl border border-surface-border bg-surface-banner p-3.5 text-ink-banner">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <Wifi className="h-4 w-4 text-fresh-green" />
                <span className="font-display text-sm font-bold">
                  Room {activeOnlineRoom.roomCode}
                </span>
                <span className="rounded-md bg-white/15 px-2 py-0.5 text-[10px] font-bold uppercase text-gold-amber">
                  {activeOnlineRoom.status}
                </span>
                <span className="rounded-md bg-white/10 px-2 py-0.5 text-[10px] font-semibold text-ink-banner-muted">
                  {activeOnlineRoom.players.length}/{activeOnlineRoom.maxPlayers} Players
                </span>
              </div>

              <div className="flex flex-wrap gap-1.5">
                <button
                  type="button"
                  onClick={() => setShowInviteQr((prev) => !prev)}
                  className="flex min-h-[32px] items-center gap-1 rounded-xl bg-white/15 px-2.5 py-1 text-xs font-semibold text-ink-banner hover:bg-white/25"
                >
                  <QrCode className="h-3.5 w-3.5" />
                  <span>{showInviteQr ? 'Hide QR' : 'Invite QR'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleCopyInviteLink(activeOnlineRoom.roomCode)}
                  className="flex min-h-[32px] items-center gap-1 rounded-xl bg-white/15 px-2.5 py-1 text-xs font-semibold text-ink-banner hover:bg-white/25"
                >
                  {copiedLink ? (
                    <Check className="h-3.5 w-3.5 text-fresh-green" />
                  ) : (
                    <Link2 className="h-3.5 w-3.5" />
                  )}
                  <span>{copiedLink ? 'Invite Copied' : 'Copy Link'}</span>
                </button>
              </div>
            </div>

            {showInviteQr && (
              <div className="flex flex-col items-center gap-2 rounded-2xl bg-white p-3 text-[#222522]">
                <QrCodeGraphic
                  value={getRoomInviteUrl(activeOnlineRoom.roomCode)}
                  size={140}
                  hideActions
                  title={`Room ${activeOnlineRoom.roomCode}`}
                  subtitle={
                    activeOnlineRoom.visibility === 'TABLE'
                      ? `Table ${activeOnlineRoom.tableCode} diners scan to join`
                      : 'Scan to join this Cross-Table room'
                  }
                />
              </div>
            )}

            {/* Joined Players Roster */}
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {activeOnlineRoom.players.map((p) => {
                const avatar = avatars.find((a) => a.id === p.avatarId) ?? avatars[0];
                const isRoomHost = p.guestId === activeOnlineRoom.hostGuestId;
                return (
                  <div
                    key={p.guestId}
                    className={`flex items-center justify-between gap-2 rounded-xl px-3 py-2 text-xs ${
                      p.seatIndex === activeOnlineRoom.mySeatIndex
                        ? 'bg-coral-orange/25 ring-1 ring-coral-orange/60 text-ink-banner'
                        : 'bg-white/10 text-ink-banner-muted'
                    }`}
                  >
                    <div className="flex min-w-0 items-center gap-2">
                      <span className="text-base">{avatar.emoji}</span>
                      <div className="min-w-0">
                        <p className="flex items-center gap-1 truncate font-bold text-ink-banner">
                          <span>{p.nickname}</span>
                          {isRoomHost && (
                            <Crown className="h-3 w-3 shrink-0 text-gold-amber" aria-label="Host" />
                          )}
                        </p>
                        <p className="text-[10px] text-ink-banner-muted">
                          Seat {p.seatIndex + 1} · {p.score} pts
                        </p>
                      </div>
                    </div>

                    <div className="flex shrink-0 items-center gap-1.5">
                      {activeOnlineRoom.status === 'WAITING' && (
                        <span
                          className={`rounded-md px-2 py-0.5 text-[10px] font-bold ${
                            p.ready
                              ? 'bg-fresh-green/25 text-fresh-green'
                              : 'bg-white/10 text-gold-amber'
                          }`}
                        >
                          {p.ready ? 'Ready' : 'Not Ready'}
                        </span>
                      )}
                      <span
                        className={`h-2 w-2 rounded-full ${
                          p.connected ? 'bg-fresh-green' : 'bg-muted-grey'
                        }`}
                        title={p.connected ? 'Connected' : 'Disconnected'}
                      />
                    </div>
                  </div>
                );
              })}

              {activeOnlineRoom.players.length < activeOnlineRoom.maxPlayers && (
                <div className="flex items-center justify-center rounded-xl border border-dashed border-white/25 px-3 py-2 text-xs text-ink-banner-muted">
                  Share code <span className="mx-1 font-bold text-ink-banner">{activeOnlineRoom.roomCode}</span> ({activeOnlineRoom.players.length}/{activeOnlineRoom.maxPlayers} joined)
                </div>
              )}
            </div>

            {/* Lobby Ready & Host Start Controls */}
            {activeOnlineRoom.status === 'WAITING' && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-white/10 p-3">
                <p className="text-xs text-ink-banner-muted">
                  {activeOnlineRoom.players.length < activeOnlineRoom.minPlayers
                    ? `Need at least ${activeOnlineRoom.minPlayers} real diners to start.`
                    : unreadyNonHosts.length > 0
                    ? `Waiting for ${unreadyNonHosts.map((u) => u.nickname).join(', ')} to tap Ready.`
                    : isHost
                    ? 'Everyone is ready! Tap Start Game to begin the countdown.'
                    : 'All players ready — waiting for host to start!'}
                </p>

                <div className="flex flex-wrap gap-2">
                  {!isHost && myPlayer && (
                    <button
                      type="button"
                      onClick={() => onToggleOnlineRoomReady()}
                      className={`flex min-h-[36px] items-center gap-1.5 rounded-xl px-4 py-1.5 text-xs font-bold transition ${
                        myPlayer.ready
                          ? 'border border-fresh-green/60 bg-fresh-green/20 text-fresh-green'
                          : 'bg-fresh-green text-deep-charcoal hover:bg-fresh-green/90'
                      }`}
                    >
                      <Check className="h-3.5 w-3.5" />
                      <span>{myPlayer.ready ? 'Ready ✓' : 'Ready Up'}</span>
                    </button>
                  )}
                  {isHost && (
                    <button
                      type="button"
                      disabled={!canHostStart}
                      onClick={() => onStartOnlineRoom()}
                      className="flex min-h-[36px] items-center gap-1.5 rounded-xl bg-coral-orange px-4 py-1.5 text-xs font-bold text-white transition hover:bg-coral-orange/90 disabled:opacity-45"
                    >
                      <Play className="h-3.5 w-3.5" />
                      <span>Start Game</span>
                    </button>
                  )}
                </div>
              </div>
            )}

            {/* Synchronized Countdown */}
            {activeOnlineRoom.status === 'STARTING' && (
              <div className="flex flex-col items-center justify-center gap-1 rounded-xl bg-coral-orange/25 py-4 text-center">
                <p className="text-xs font-bold uppercase tracking-wider text-gold-amber">
                  Get Ready! Match Starting In
                </p>
                <p className="font-display text-4xl font-extrabold text-white">
                  {countdownSeconds ?? 3}
                </p>
              </div>
            )}

            {/* Final Ranked Scoreboard */}
            {activeOnlineRoom.status === 'FINISHED' && (
              <div className="space-y-2.5 rounded-xl bg-white/10 p-3">
                <div className="flex items-center justify-between gap-2">
                  <p className="flex items-center gap-1.5 text-xs font-bold text-fresh-green">
                    <Trophy className="h-4 w-4 text-gold-amber" />
                    <span>
                      {activeOnlineRoom.state?.isDraw
                        ? 'Match Draw! +DinePoints credited.'
                        : activeOnlineRoom.state?.winnerSeat === activeOnlineRoom.mySeatIndex
                        ? 'Victory! Server credited your DinePoints.'
                        : 'Match Complete — Final Standings'}
                    </span>
                  </p>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={onExitGame}
                      className="rounded-lg border border-white/30 px-3 py-1.5 text-xs font-semibold text-ink-banner hover:bg-white/10"
                    >
                      Leave
                    </button>
                    <button
                      type="button"
                      onClick={onRequestOnlineRematch}
                      className="flex items-center gap-1 rounded-lg bg-coral-orange px-3 py-1.5 text-xs font-bold text-white hover:bg-coral-orange/90"
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                      <span>Rematch</span>
                    </button>
                  </div>
                </div>

                {activeOnlineRoom.scoreboard && activeOnlineRoom.scoreboard.length > 0 && (
                  <div className="space-y-1.5">
                    {activeOnlineRoom.scoreboard.map((entry) => {
                      const av = avatars.find((a) => a.id === entry.avatarId) ?? avatars[0];
                      return (
                        <div
                          key={entry.guestId}
                          className={`flex items-center justify-between rounded-lg px-2.5 py-1.5 text-xs ${
                            entry.isWinner
                              ? 'bg-gold-amber/20 font-bold text-white'
                              : 'bg-white/5 text-ink-banner-muted'
                          }`}
                        >
                          <span className="flex items-center gap-2">
                            <span className="w-5 text-center font-bold text-gold-amber">
                              #{entry.rank}
                            </span>
                            <span>{av.emoji}</span>
                            <span>{entry.nickname}</span>
                            {entry.isWinner && <span>🏆</span>}
                          </span>
                          <span className="font-bold text-fresh-green">{entry.score} pts</span>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {lastResult && !activeOnlineRoom ? (
          <GameResultsCard
            result={lastResult}
            onReplay={onReplayGame}
            onBackToArcade={onExitGame}
          />
        ) : (
          <div className="space-y-3">
            <div className="rounded-xl border border-surface-border bg-surface-muted p-3 text-xs text-ink-secondary">
              {activeSession.game.rulesSummary}
            </div>

            {(!activeOnlineRoom ||
              activeOnlineRoom.status === 'PLAYING' ||
              activeOnlineRoom.status === 'FINISHED') && (
              <div
                key={`${activeSession.instanceKey}-${activeOnlineRoom?.matchSeq ?? 0}`}
                className="rounded-3xl border border-surface-border bg-surface-card p-3.5 shadow-xs sm:p-4"
              >
                {activeSession.game.id === 'rock_paper_scissors' && (
                  <RockPaperScissorsGame
                    onlineRoom={activeOnlineRoom}
                    onOnlineMove={onSendOnlineMove}
                    onGameFinished={onGameCompleted}
                  />
                )}
                {activeSession.game.id === 'tic_tac_toe' && (
                  <TicTacToeGame
                    mode={activeSession.mode}
                    onlineRoom={activeOnlineRoom}
                    onOnlineMove={onSendOnlineMove}
                    onGameFinished={onGameCompleted}
                  />
                )}
                {activeSession.game.id === 'connect_four' && (
                  <ConnectFourGame
                    mode={activeSession.mode}
                    onlineRoom={activeOnlineRoom}
                    onOnlineMove={onSendOnlineMove}
                    onGameFinished={onGameCompleted}
                  />
                )}
                {activeSession.game.id === 'chess' && (
                  <ChessGame
                    mode={activeSession.mode}
                    onlineRoom={activeOnlineRoom}
                    onOnlineMove={onSendOnlineMove}
                    onGameFinished={onGameCompleted}
                  />
                )}
                {activeSession.game.id === 'ludo' && (
                  <LudoGame
                    mode={activeSession.mode}
                    onlineRoom={activeOnlineRoom}
                    onOnlineMove={onSendOnlineMove}
                    onGameFinished={onGameCompleted}
                  />
                )}
                {activeSession.game.id === 'dots_and_boxes' && (
                  <DotsAndBoxesGame mode={activeSession.mode} onGameFinished={onGameCompleted} />
                )}
                {activeSession.game.id === 'memory_match' && (
                  <MemoryMatchGame onGameFinished={onGameCompleted} />
                )}
                {activeSession.game.id === 'reaction_rush' && (
                  <ReactionRushGame
                    onlineRoom={activeOnlineRoom}
                    onOnlineMove={onSendOnlineMove}
                    onGameFinished={onGameCompleted}
                  />
                )}
                {activeSession.game.id === 'word_scramble' && (
                  <WordScrambleGame
                    onlineRoom={activeOnlineRoom}
                    onOnlineMove={onSendOnlineMove}
                    onGameFinished={onGameCompleted}
                  />
                )}
                {activeSession.game.id === 'food_trivia' && (
                  <QuizArenaGame
                    questionsPool={uiState.triviaQuestions}
                    onlineRoom={activeOnlineRoom}
                    onOnlineMove={onSendOnlineMove}
                    onGameFinished={onGameCompleted}
                  />
                )}
                {activeSession.game.id === 'emoji_quiz' && (
                  <EmojiMysteryGame onGameFinished={onGameCompleted} />
                )}
                {activeSession.game.id === 'guess_the_price' && (
                  <GuessThePriceGame menuItems={uiState.menuItems} onGameFinished={onGameCompleted} />
                )}
                {activeSession.game.id === 'mystery_plate' && (
                  <MysteryPlateGame menuItems={uiState.menuItems} onGameFinished={onGameCompleted} />
                )}
                {activeSession.game.id === 'sketch_guess' && (
                  <SketchAndGuessGame onGameFinished={onGameCompleted} />
                )}
              </div>
            )}
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 rounded-2xl border border-surface-border bg-surface-card p-1">
        <button
          type="button"
          onClick={() => setArcadeSubTab('discover')}
          className={`flex min-h-[38px] items-center justify-center gap-2 rounded-xl py-2 text-xs font-bold transition ${
            arcadeSubTab === 'discover'
              ? 'bg-coral-orange text-white shadow-xs'
              : 'text-ink-muted hover:text-ink-primary'
          }`}
        >
          <Gamepad2 className="h-4 w-4" />
          <span>Discover ({filteredGames.length})</span>
        </button>
        <button
          type="button"
          onClick={() => setArcadeSubTab('lounge')}
          className={`flex min-h-[38px] items-center justify-center gap-2 rounded-xl py-2 text-xs font-bold transition ${
            arcadeSubTab === 'lounge'
              ? 'bg-coral-orange text-white shadow-xs'
              : 'text-ink-muted hover:text-ink-primary'
          }`}
        >
          <Users className="h-4 w-4" />
          <span>Social Lounge</span>
        </button>
      </div>

      {arcadeSubTab === 'discover' ? (
        <div className="space-y-3.5">
          <div className="flex items-center gap-2">
            <div className="relative flex-1">
              <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted" />
              <input
                type="text"
                value={uiState.arcadeSearch}
                onChange={(e) =>
                  onUpdateFilters(e.target.value, undefined, uiState.selectedModeFilter)
                }
                placeholder="Search chess, ludo, trivia, connect four..."
                className="w-full rounded-2xl border border-surface-border bg-surface-input py-2.5 pl-9 pr-3 text-sm text-ink-primary placeholder:text-ink-muted outline-none focus:border-coral-orange"
              />
            </div>
            <button
              type="button"
              onClick={onSurpriseMe}
              title="Surprise Me"
              className="flex h-10 w-12 shrink-0 items-center justify-center rounded-2xl border border-surface-border bg-surface-banner-elevated text-coral-orange transition hover:bg-coral-orange hover:text-white"
            >
              <Dices className="h-5 w-5" />
            </button>
          </div>

          <div className="flex gap-2 overflow-x-auto pb-1">
            {Object.values(GameCategory).map((cat) => {
              const selected = cat === uiState.selectedGameCategory;
              return (
                <button
                  key={cat}
                  type="button"
                  onClick={() => onUpdateFilters(undefined, cat, uiState.selectedModeFilter)}
                  className={`shrink-0 rounded-xl px-3 py-1.5 text-xs font-semibold transition ${
                    selected
                      ? 'bg-coral-orange text-white'
                      : 'border border-surface-border bg-surface-card text-ink-primary hover:bg-surface-muted'
                  }`}
                >
                  {cat}
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap gap-1.5">
            <button
              type="button"
              onClick={() => onUpdateFilters(undefined, undefined, null)}
              className={`rounded-lg px-2.5 py-1 text-xs font-semibold ${
                uiState.selectedModeFilter === null
                  ? 'bg-coral-orange text-white'
                  : 'border border-surface-border bg-surface-card text-ink-primary hover:bg-surface-muted'
              }`}
            >
              All Modes
            </button>
            {[
              PlayMode.SOLO,
              PlayMode.TABLE_ROOM,
              PlayMode.CROSS_TABLE,
              PlayMode.PUBLIC_LOBBY,
              PlayMode.QUICK_MATCH,
            ].map((mode) => (
              <button
                key={mode}
                type="button"
                onClick={() =>
                  onUpdateFilters(
                    undefined,
                    undefined,
                    uiState.selectedModeFilter === mode ? null : mode
                  )
                }
                className={`rounded-lg px-2.5 py-1 text-xs font-semibold ${
                  uiState.selectedModeFilter === mode
                    ? 'bg-coral-orange text-white'
                    : 'border border-surface-border bg-surface-card text-ink-primary hover:bg-surface-muted'
                }`}
              >
                {mode}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            {filteredGames.map((game) => (
              <GameCard
                key={game.id}
                game={game}
                isFavorite={uiState.favoriteGameIds.has(game.id)}
                onToggleFavorite={() => onToggleFavorite(game.id)}
                onPlayClick={() => setSelectedGameForDialog(game)}
              />
            ))}
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          {/* Join Live Online Room by Code */}
          <div className="rounded-2xl border border-coral-orange/40 bg-surface-card p-3.5">
            <p className="font-display text-sm font-bold text-ink-primary">
              Join Live Online Room by Code
            </p>
            <p className="mt-0.5 text-xs text-ink-muted">
              Supports real-time Chess, Ludo, Quiz Arena, Word Scramble, Reaction Rush, Tic-Tac-Toe, Connect Four &amp; Rock Paper Scissors across phones.
            </p>
            <div className="mt-2.5 flex gap-2">
              <input
                type="text"
                value={roomCodeInput}
                onChange={(e) => setRoomCodeInput(e.target.value.toUpperCase())}
                placeholder="Enter room code (e.g. AB12CD)"
                maxLength={10}
                className="min-w-0 flex-1 rounded-xl border border-surface-border bg-surface-input px-3 py-2 text-xs font-bold uppercase tracking-wider text-ink-primary placeholder:text-ink-muted outline-none focus:border-coral-orange"
              />
              <button
                type="button"
                onClick={async () => {
                  if (!roomCodeInput.trim()) return;
                  const ok = await onJoinOnlineRoomByCode(roomCodeInput.trim());
                  if (ok) setRoomCodeInput('');
                }}
                className="shrink-0 rounded-xl bg-coral-orange px-4 py-2 text-xs font-bold text-white hover:bg-coral-orange/90"
              >
                Join Room
              </button>
            </div>
          </div>

          <div className="rounded-2xl border border-surface-border bg-surface-banner p-4 text-ink-banner">
            <h3 className="font-display text-base font-bold">Quick Safe Lounge Reactions</h3>
            <p className="mt-1 text-xs text-ink-banner-muted">
              Preset table reactions keep public dining lobbies friendly &amp; moderated.
            </p>
            <div className="mt-3 flex flex-wrap gap-2">
              {[
                'GG!',
                'Rematch?',
                "Food's here!",
                'Nice move!',
                `Table ${uiState.tableCode} FTW!`,
              ].map((reaction) => (
                <button
                  key={reaction}
                  type="button"
                  onClick={() => onSendLoungeReaction(reaction)}
                  className="rounded-full bg-white/15 px-3 py-1.5 text-xs font-semibold text-ink-banner transition hover:bg-white/25"
                >
                  {reaction}
                </button>
              ))}
            </div>
            <div className="mt-3 space-y-1">
              {uiState.loungeReactionsLog.slice(0, 4).map((msg, idx) => (
                <p key={idx} className="text-xs text-fresh-green">
                  • {msg}
                </p>
              ))}
            </div>
          </div>

          <div className="space-y-2.5">
            <h3 className="font-display text-base font-bold text-ink-primary">
              Live Online Rooms ({liveOnlineRooms.length})
            </h3>
            {liveOnlineRooms.length === 0 ? (
              <p className="rounded-2xl border border-surface-border bg-surface-card p-3.5 text-xs text-ink-muted">
                No active live rooms yet. Create an online lobby for Chess, Ludo, Quiz Arena, Word Scramble, Reaction Rush, Tic-Tac-Toe, Connect Four, or RPS in the Discover tab!
              </p>
            ) : (
              liveOnlineRooms.map((room) => (
                <div
                  key={room.id}
                  className="flex items-center justify-between gap-3 rounded-2xl border border-fresh-green/50 bg-surface-card p-3.5"
                >
                  <div className="flex min-w-0 items-center gap-2.5">
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-fresh-green text-xs font-bold text-deep-charcoal">
                      {(room.hostName || 'P').slice(0, 1).toUpperCase()}
                    </span>
                    <div className="min-w-0">
                      <p className="truncate font-bold text-ink-primary">
                        {room.gameTitle} · {room.roomCode}
                      </p>
                      <p className="truncate text-xs text-ink-muted">
                        Host: {room.hostName} · {room.visibility === 'CROSS_TABLE' ? 'Cross-Table' : `Table ${room.tableCode}`} ({room.currentPlayers}/
                        {room.maxPlayers})
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => onJoinOnlineRoomByCode(room.roomCode)}
                    className="shrink-0 rounded-xl bg-fresh-green px-4 py-2 text-xs font-bold text-deep-charcoal hover:bg-fresh-green/90"
                  >
                    Join Live
                  </button>
                </div>
              ))
            )}
          </div>

          {demoRooms.length > 0 && (
            <div className="space-y-2.5">
              <h3 className="font-display text-base font-bold text-ink-primary">
                Sample Demo Rooms (Simulated vs Bot)
              </h3>
              {demoRooms.map((room) => (
                <div
                  key={room.id}
                  className="flex items-center justify-between gap-3 rounded-2xl border border-surface-border bg-surface-card p-3.5"
                >
                  <div className="min-w-0">
                    <p className="truncate font-bold text-ink-primary">
                      {room.gameTitle} · {room.roomCode}
                    </p>
                    <p className="truncate text-xs text-ink-muted">
                      {room.hostName} · Demo Bot ({room.currentPlayers}/{room.maxPlayers})
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => onJoinDemoRoom(room)}
                    className="shrink-0 rounded-xl bg-surface-banner-elevated px-4 py-2 text-xs font-bold text-ink-banner hover:bg-coral-orange hover:text-white"
                  >
                    Play Solo Demo
                  </button>
                </div>
              ))}
            </div>
          )}

          <h3 className="font-display text-base font-bold text-ink-primary">
            Players Online (Demo Players)
          </h3>
          <div className="space-y-2">
            {demoPlayers.map((player) => {
              const isBlocked = uiState.blockedDemoIds.has(player.id);
              return (
                <div
                  key={player.id}
                  className="flex items-center justify-between rounded-2xl border border-surface-border bg-surface-card p-3"
                >
                  <div className="flex items-center gap-3">
                    <span className="text-2xl">{player.avatarEmoji}</span>
                    <div>
                      <p className="text-sm font-semibold text-ink-primary">
                        {isBlocked ? `${player.nickname} (Muted)` : player.nickname}
                      </p>
                      <p className="text-xs text-ink-muted">
                        {player.statusLabel} · Table {player.tableCode}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => onToggleBlockDemoPlayer(player.id)}
                    aria-label="Mute or unmute demo player"
                    className={`rounded-lg p-2 ${
                      isBlocked ? 'text-coral-orange' : 'text-ink-muted hover:bg-surface-muted'
                    }`}
                  >
                    <Ban className="h-4 w-4" />
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {selectedGameForDialog && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4 backdrop-blur-xs">
          <div className="w-full max-w-md rounded-3xl border border-surface-border bg-surface-card p-6 text-ink-primary shadow-2xl">
            <h2 className="font-display text-xl font-bold">{selectedGameForDialog.title}</h2>
            <p className="mt-2 text-sm text-ink-secondary">
              {selectedGameForDialog.rulesSummary}
            </p>
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <span className="rounded-xl bg-lavender-tint px-3 py-1.5 text-xs font-bold text-lavender-accent">
                {selectedGameForDialog.integrationType}
              </span>
              {selectedGameForDialog.playerRangeLabel && (
                <span className="rounded-xl bg-green-tint px-3 py-1.5 text-xs font-bold text-green-accent">
                  {selectedGameForDialog.playerRangeLabel}
                </span>
              )}
            </div>

            {selectedGameForDialog.integrationType === IntegrationType.EXTERNAL_LAUNCH &&
            selectedGameForDialog.officialUrl ? (
              <div className="mt-4 space-y-4">
                <p className="text-xs text-ink-muted">
                  This opens the official external website ({selectedGameForDialog.officialUrl}) in a new browser tab. Return to DineSync anytime for food &amp; orders.
                </p>
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setSelectedGameForDialog(null)}
                    className="rounded-xl px-4 py-2 text-sm font-semibold text-ink-muted hover:bg-surface-muted"
                  >
                    Close
                  </button>
                  <a
                    href={selectedGameForDialog.officialUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={() => setSelectedGameForDialog(null)}
                    className="flex items-center gap-1.5 rounded-xl bg-coral-orange px-4 py-2 text-sm font-bold text-white"
                  >
                    <ExternalLink className="h-4 w-4" />
                    <span>Open Official Site</span>
                  </a>
                </div>
              </div>
            ) : ONLINE_MULTIPLAYER_GAME_IDS.has(selectedGameForDialog.id) ? (
              <div className="mt-4 space-y-2">
                <p className="text-xs font-bold text-ink-primary">Choose Multiplayer or Solo Mode:</p>
                <button
                  type="button"
                  onClick={async () => {
                    const g = selectedGameForDialog;
                    setSelectedGameForDialog(null);
                    await onCreateOnlineRoom(g, PlayMode.TABLE_ROOM, 'TABLE');
                  }}
                  className="flex min-h-[42px] w-full items-center justify-center gap-2 rounded-xl bg-coral-orange py-2.5 text-sm font-bold text-white transition hover:bg-coral-orange/90"
                >
                  <Plus className="h-4 w-4" />
                  <span>Create Table-Only Room (Table {uiState.tableCode})</span>
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    const g = selectedGameForDialog;
                    setSelectedGameForDialog(null);
                    await onCreateOnlineRoom(g, PlayMode.CROSS_TABLE, 'CROSS_TABLE');
                  }}
                  className="flex min-h-[42px] w-full items-center justify-center gap-2 rounded-xl border border-coral-orange/50 bg-coral-tint py-2.5 text-sm font-bold text-coral-accent transition hover:bg-coral-orange hover:text-white"
                >
                  <Users className="h-4 w-4" />
                  <span>Create Cross-Table Lounge Room</span>
                </button>
                {selectedGameForDialog.supportedModes.includes(PlayMode.SOLO) && (
                  <button
                    type="button"
                    onClick={() => {
                      const g = selectedGameForDialog;
                      setSelectedGameForDialog(null);
                      onLaunchGame(g, PlayMode.SOLO);
                    }}
                    className="flex min-h-[42px] w-full items-center justify-center gap-2 rounded-xl bg-surface-banner-elevated py-2.5 text-sm font-bold text-ink-banner transition hover:bg-coral-orange hover:text-white"
                  >
                    <Gamepad2 className="h-4 w-4" />
                    <span>Solo Practice vs Bot</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setSelectedGameForDialog(null)}
                  className="mt-2 w-full rounded-xl py-2 text-xs font-semibold text-ink-muted hover:bg-surface-muted"
                >
                  Close
                </button>
              </div>
            ) : (
              <div className="mt-4 space-y-2">
                <p className="text-xs font-bold text-ink-primary">Choose Play Mode:</p>
                {selectedGameForDialog.supportedModes.map((mode) => {
                  const isLocalPassAndPlay =
                    selectedGameForDialog.id === 'dots_and_boxes' && mode !== PlayMode.SOLO;
                  const label = isLocalPassAndPlay ? 'Local Pass & Play (Same Device)' : mode;

                  return (
                    <button
                      key={mode}
                      type="button"
                      onClick={() => {
                        const g = selectedGameForDialog;
                        setSelectedGameForDialog(null);
                        onLaunchGame(g, mode);
                      }}
                      className={`flex min-h-[42px] w-full items-center justify-center gap-2 rounded-xl py-2.5 text-sm font-bold text-white transition ${
                        mode === PlayMode.SOLO
                          ? 'bg-surface-banner-elevated text-ink-banner hover:bg-coral-orange'
                          : 'bg-coral-orange hover:bg-coral-orange/90'
                      }`}
                    >
                      <Gamepad2 className="h-4 w-4" />
                      <span>{label}</span>
                    </button>
                  );
                })}
                <button
                  type="button"
                  onClick={() => setSelectedGameForDialog(null)}
                  className="mt-2 w-full rounded-xl py-2 text-xs font-semibold text-ink-muted hover:bg-surface-muted"
                >
                  Close
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};

const GameResultsCard: React.FC<{
  result: GameResultSummary;
  onReplay: () => void;
  onBackToArcade: () => void;
}> = ({ result, onReplay, onBackToArcade }) => (
  <div className="flex flex-col items-center gap-4 rounded-3xl border border-surface-border bg-surface-banner p-6 text-center text-ink-banner shadow-md">
    <Trophy className={`h-14 w-14 ${result.didWin ? 'text-gold-amber' : 'text-soft-lavender'}`} />
    <h3 className="font-display text-2xl font-bold">{result.outcomeLabel}</h3>
    <p className="text-sm text-ink-banner-muted">{result.detailNote}</p>

    <div className="flex gap-3">
      <div className="rounded-xl bg-white/10 px-5 py-2.5">
        <p className="text-[11px] text-soft-lavender">Match Score</p>
        <p className="font-display text-xl font-bold">{result.score}</p>
      </div>
      <div className="rounded-xl bg-fresh-green/20 px-5 py-2.5">
        <p className="text-[11px] text-fresh-green">DinePoints</p>
        <p className="flex items-center justify-center gap-1 font-display text-xl font-bold text-fresh-green">
          <Sparkles className="h-4 w-4 text-gold-amber" />+{result.dinePointsEarned}
        </p>
      </div>
    </div>

    {result.unlockedAchievementTitle && (
      <div className="w-full rounded-xl bg-soft-lavender/20 p-3 text-xs font-bold text-soft-lavender">
        Achievement Unlocked: {result.unlockedAchievementTitle}!
      </div>
    )}

    <div className="flex w-full gap-2.5">
      <button
        type="button"
        onClick={onBackToArcade}
        className="flex-1 rounded-xl border border-white/25 py-2.5 text-sm font-semibold text-ink-banner hover:bg-white/10"
      >
        Arcade
      </button>
      <button
        type="button"
        onClick={onReplay}
        className="flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-coral-orange py-2.5 text-sm font-bold text-white hover:bg-coral-orange/90"
      >
        <RotateCcw className="h-4 w-4" />
        <span>Play Again</span>
      </button>
    </div>
  </div>
);
