import React from 'react';
import {
  ArrowRight,
  Clock,
  Dices,
  Gamepad2,
  QrCode,
  ReceiptText,
  Trophy,
  Users,
  Utensils,
  X,
  Zap,
} from 'lucide-react';
import { avatars, demoPlayers } from '../data/urbanForkSeedData';
import { DineSyncUiState } from '../state/useDineSyncStore';
import { ActiveGameRoom, CustomerTab, GameDefinition, OrderStatus, PlayMode } from '../types/dinesync';
import { GameCard } from '../components/DineSyncComponents';

interface HomeScreenProps {
  uiState: DineSyncUiState;
  onOpenQrCheckIn: () => void;
  onDismissQrBanner: () => void;
  onNavigateTab: (tab: CustomerTab) => void;
  onSurpriseMe: () => void;
  onPlayGame: (game: GameDefinition, mode: PlayMode) => void;
  onJoinRoom: (room: ActiveGameRoom) => void;
  onToggleFavorite: (gameId: string) => void;
}

export const HomeScreen: React.FC<HomeScreenProps> = ({
  uiState,
  onOpenQrCheckIn,
  onDismissQrBanner,
  onNavigateTab,
  onSurpriseMe,
  onPlayGame,
  onJoinRoom,
  onToggleFavorite,
}) => {
  const avatar = avatars.find((a) => a.id === uiState.avatarId) ?? avatars[0];
  const trendingGames = uiState.games.filter((g) => g.isEnabled && g.isTrending);
  const activeOrder = uiState.orders.find(
    (o) => o.tableCode === uiState.tableCode && o.status !== OrderStatus.COMPLETED
  );
  const cartCount = uiState.cartItems.reduce((sum, item) => sum + item.quantity, 0);
  const liveRoomsCount = uiState.activeRooms.filter((r) => !r.isDemoRoom).length;

  return (
    <div className="space-y-5">
      {uiState.showQrWelcomeBanner && (
        <div className="flex items-start gap-3 rounded-2xl border border-soft-lavender/45 bg-lavender-tint p-3.5">
          <QrCode className="mt-0.5 h-7 w-7 shrink-0 text-lavender-accent" />
          <div className="min-w-0 flex-1">
            <h3 className="font-display text-sm font-bold text-ink-primary">
              Table {uiState.tableCode} QR Active · {uiState.sessionMembers.length} Diner
              {uiState.sessionMembers.length === 1 ? '' : 's'} Seated
            </h3>
            <p className="mt-0.5 text-xs text-ink-secondary">
              Session {uiState.diningSession?.id ?? 'Active'} · Customize your nickname or switch tables anytime.
            </p>
            <button
              type="button"
              onClick={onOpenQrCheckIn}
              className="mt-2 rounded-xl border border-surface-border bg-surface-card px-3 py-1.5 text-xs font-bold text-ink-primary transition hover:bg-surface-muted"
            >
              Identity &amp; Table QR
            </button>
          </div>
          <button
            type="button"
            onClick={onDismissQrBanner}
            aria-label="Dismiss check-in banner"
            className="rounded-lg p-1 text-ink-muted hover:bg-surface-muted hover:text-ink-primary"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Gaming-First Arcade Hero Banner */}
      <div className="relative h-60 w-full overflow-hidden rounded-[26px] border border-surface-border bg-deep-charcoal shadow-md sm:h-64">
        <img
          src="/assets/img_arcade_hero_1796134742243.jpg"
          alt="DineSync Arcade Lounge"
          className="h-full w-full object-cover"
        />
        <div className="absolute inset-0 bg-gradient-to-b from-deep-charcoal/40 via-deep-charcoal/65 to-deep-charcoal/95" />

        <div className="absolute inset-0 flex flex-col justify-between p-4 sm:p-5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex min-w-0 items-center gap-2 rounded-full bg-deep-charcoal/85 px-3 py-1.5 text-warm-ivory backdrop-blur-xs">
              <span className="text-base">{avatar.emoji}</span>
              <span className="truncate text-xs font-bold">Hey, {uiState.nickname}</span>
            </div>

            <span className="shrink-0 rounded-xl bg-fresh-green/20 px-2.5 py-1 text-[11px] font-bold text-fresh-green backdrop-blur-xs">
              {liveRoomsCount > 0
                ? `${liveRoomsCount} Live Room${liveRoomsCount === 1 ? '' : 's'}`
                : `${demoPlayers.length} Demo Players`}
            </span>
          </div>

          <div>
            <h1 className="font-display text-2xl font-bold text-warm-ivory sm:text-3xl">
              DineSync Arcade
            </h1>
            <p className="mt-1 max-w-xl text-xs leading-relaxed text-warm-ivory/85 sm:text-sm">
              Play multiplayer table duels, trivia &amp; food challenges while The Urban Fork prepares your meal.
            </p>
            <div className="mt-3 flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => onNavigateTab(CustomerTab.PLAY)}
                className="flex min-h-[38px] items-center gap-1.5 rounded-xl bg-coral-orange px-4 py-2 text-xs font-bold text-white shadow-sm transition hover:bg-coral-orange/90"
              >
                <Gamepad2 className="h-4 w-4" />
                <span>Play Now</span>
              </button>
              <button
                type="button"
                onClick={onSurpriseMe}
                className="flex min-h-[38px] items-center gap-1.5 rounded-xl border border-warm-ivory/50 bg-deep-charcoal/45 px-4 py-2 text-xs font-semibold text-warm-ivory transition hover:bg-white/15"
              >
                <Dices className="h-4 w-4" />
                <span>Surprise Me</span>
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Active Rooms */}
      <section className="space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Users className="h-5 w-5 text-coral-orange" />
            <h2 className="font-display text-base font-bold text-ink-primary sm:text-lg">
              {liveRoomsCount > 0 ? 'Active Rooms' : 'Active Rooms (Demo)'}
            </h2>
          </div>
          <button
            type="button"
            onClick={() => onNavigateTab(CustomerTab.PLAY)}
            className="text-xs font-bold text-coral-accent hover:underline"
          >
            See Lounge
          </button>
        </div>

        <div className="flex gap-3 overflow-x-auto pb-2">
          {uiState.activeRooms.map((room) => {
            const hostInitial = (room.hostName || 'D').slice(0, 1).toUpperCase();
            return (
              <div
                key={room.id}
                className="flex w-64 shrink-0 flex-col justify-between gap-2.5 rounded-[18px] border border-surface-border bg-surface-card p-3.5 shadow-xs"
              >
                <div>
                  <div className="flex items-center justify-between">
                    <span
                      className={`rounded-md px-2 py-0.5 text-[10px] font-bold ${
                        room.isDemoRoom
                          ? 'bg-lavender-tint text-lavender-accent'
                          : 'bg-green-tint text-green-accent'
                      }`}
                    >
                      {room.isDemoRoom ? `DEMO ROOM · ${room.roomCode}` : `LIVE · ${room.roomCode}`}
                    </span>
                    <span className="text-xs font-bold text-green-accent">
                      {room.currentPlayers}/{room.maxPlayers}
                    </span>
                  </div>
                  <h3 className="mt-2 truncate font-display text-base font-bold text-ink-primary">
                    {room.gameTitle}
                  </h3>
                  <div className="mt-1.5 flex items-center gap-2">
                    <div className="flex -space-x-1.5">
                      <span className="flex h-6 w-6 items-center justify-center rounded-full border border-surface-card bg-coral-orange text-[10px] font-bold text-white">
                        {hostInitial}
                      </span>
                      {room.currentPlayers > 1 && (
                        <span className="flex h-6 w-6 items-center justify-center rounded-full border border-surface-card bg-fresh-green text-[10px] font-bold text-deep-charcoal">
                          {room.isDemoRoom ? '🤖' : 'P2'}
                        </span>
                      )}
                    </div>
                    <p className="min-w-0 truncate text-xs text-ink-muted">
                      {room.hostName} · Table {room.tableCode}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => onJoinRoom(room)}
                  className="flex min-h-[36px] w-full items-center justify-center gap-1 rounded-xl bg-surface-banner-elevated py-2 text-xs font-bold text-ink-banner transition hover:bg-coral-orange hover:text-white"
                >
                  <Zap className="h-3.5 w-3.5 text-gold-amber" />
                  <span>{room.isDemoRoom ? 'Play Solo Demo' : 'Join Live Room'}</span>
                </button>
              </div>
            );
          })}
        </div>
      </section>

      {/* Trending Games */}
      <section className="space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <h2 className="font-display text-base font-bold text-ink-primary sm:text-lg">
            Trending at The Urban Fork
          </h2>
          <button
            type="button"
            onClick={() => onNavigateTab(CustomerTab.PLAY)}
            className="shrink-0 text-xs font-bold text-coral-accent hover:underline"
          >
            All {uiState.games.filter((g) => g.isEnabled).length} Games
          </button>
        </div>

        <div className="flex gap-3.5 overflow-x-auto pb-2">
          {trendingGames.map((game) => (
            <GameCard
              key={game.id}
              game={game}
              isFavorite={uiState.favoriteGameIds.has(game.id)}
              onToggleFavorite={() => onToggleFavorite(game.id)}
              onPlayClick={() => onPlayGame(game, game.supportedModes[0])}
              className="w-68 shrink-0 sm:w-72"
            />
          ))}
        </div>
      </section>

      {/* Table Clash Live Standings */}
      <section className="rounded-[22px] border border-surface-border bg-surface-banner p-4 text-ink-banner shadow-sm">
        <div className="mb-3 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Trophy className="h-5 w-5 text-gold-amber" />
            <h2 className="font-display text-base font-bold">Table Clash Leaderboard</h2>
          </div>
          <span className="rounded-md bg-white/10 px-2 py-0.5 text-[11px] font-semibold text-soft-lavender">
            Daily Demo
          </span>
        </div>

        <div className="space-y-2">
          {uiState.tableClashStandings.slice(0, 3).map((standing, idx) => {
            const isYours = standing.tableCode === uiState.tableCode;
            return (
              <div
                key={standing.tableCode}
                className={`flex items-center justify-between rounded-xl px-3 py-2.5 ${
                  isYours ? 'bg-coral-orange/25 ring-1 ring-coral-orange/50' : 'bg-white/5'
                }`}
              >
                <div className="flex items-center gap-2.5">
                  <div
                    className={`flex h-6 w-6 items-center justify-center rounded-full text-xs font-bold ${
                      idx === 0
                        ? 'bg-gold-amber text-deep-charcoal'
                        : 'bg-white/20 text-ink-banner'
                    }`}
                  >
                    {idx + 1}
                  </div>
                  <div>
                    <p className="text-xs font-bold text-ink-banner">
                      {standing.tableCode} · {standing.teamName}
                    </p>
                    <p className="text-[11px] text-ink-banner-muted">
                      {standing.matchesWon} wins today
                    </p>
                  </div>
                </div>
                <span className="text-sm font-bold text-fresh-green">{standing.points} pts</span>
              </div>
            );
          })}
        </div>
      </section>

      {/* Compact Dining & Order Access Strip */}
      <section className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <button
          type="button"
          onClick={() => onNavigateTab(CustomerTab.MENU)}
          className="flex flex-col items-start gap-1.5 rounded-[18px] border border-surface-border bg-surface-card p-4 text-left transition hover:border-coral-orange/45 hover:shadow-sm"
        >
          <Utensils className="h-5 w-5 text-coral-orange" />
          <h3 className="font-display text-base font-bold text-ink-primary">Digital Menu</h3>
          <p className="text-xs text-ink-muted">
            {uiState.menuItems.length} dishes + AI &quot;What&apos;s Inside My Food?&quot;
          </p>
          <span className="mt-1 flex items-center gap-1 text-xs font-bold text-coral-accent">
            Browse <ArrowRight className="h-3.5 w-3.5" />
          </span>
        </button>

        <button
          type="button"
          onClick={() => onNavigateTab(CustomerTab.ORDERS)}
          className="flex flex-col items-start gap-1.5 rounded-[18px] border border-surface-border bg-surface-card p-4 text-left transition hover:border-fresh-green/50 hover:shadow-sm"
        >
          <div className="flex w-full items-center justify-between">
            <ReceiptText className="h-5 w-5 text-green-accent" />
            <span className="inline-flex items-center gap-1 rounded-md bg-green-tint px-2 py-0.5 text-[10px] font-bold text-green-accent">
              <Clock className="h-3 w-3" />~{uiState.indicativeWaitMinutes}m est. prep
            </span>
          </div>
          <h3 className="font-display text-base font-bold text-ink-primary">
            Table {uiState.tableCode} Order
          </h3>
          <p className="text-xs text-ink-muted">
            {activeOrder
              ? `${activeOrder.id}: ${activeOrder.status} (${activeOrder.elapsedMinutes}m)`
              : `${cartCount} items in shared cart`}
          </p>
          <span className="mt-1 flex items-center gap-1 text-xs font-bold text-green-accent">
            Track &amp; Pay <ArrowRight className="h-3.5 w-3.5" />
          </span>
        </button>
      </section>
    </div>
  );
};
