import React, { useEffect, useState } from 'react';
import {
  Heart,
  Monitor,
  Moon,
  ReceiptText,
  RotateCcw,
  Sparkles,
  Sun,
  Trophy,
} from 'lucide-react';
import { avatars } from '../data/urbanForkSeedData';
import { DineSyncUiState } from '../state/useDineSyncStore';
import { TableOrder, ThemePreference, getOrderTotalInr } from '../types/dinesync';

interface ProfileScreenProps {
  uiState: DineSyncUiState;
  onChangeTheme: (pref: ThemePreference) => void;
  onSaveProfile: (nickname: string, avatarId: string) => void;
  onClaimReward: (rewardId: string) => void;
  onToggleFavoriteDish: (dishId: string) => void;
  onReorderOrder: (order: TableOrder) => Promise<void>;
  onJumpToMenu: () => void;
  onJumpToOrders: () => void;
}

export const ProfileScreen: React.FC<ProfileScreenProps> = ({
  uiState,
  onChangeTheme,
  onSaveProfile,
  onClaimReward,
  onToggleFavoriteDish,
  onReorderOrder,
  onJumpToMenu,
  onJumpToOrders,
}) => {
  const [nicknameDraft, setNicknameDraft] = useState(uiState.nickname);
  const [selectedAvatarId, setSelectedAvatarId] = useState(uiState.avatarId);

  useEffect(() => {
    setNicknameDraft(uiState.nickname);
    setSelectedAvatarId(uiState.avatarId);
  }, [uiState.nickname, uiState.avatarId]);

  const currentAvatar = avatars.find((a) => a.id === selectedAvatarId) ?? avatars[0];
  const savedDishes = uiState.menuItems.filter((m) => uiState.favoriteDishIds.has(m.id));
  const tableOrders = uiState.orders.filter((o) => o.tableCode === uiState.tableCode);

  return (
    <div className="space-y-4">
      {/* 1. Player Stats Card */}
      <section className="rounded-[22px] border border-surface-border bg-surface-banner p-4 text-ink-banner sm:p-5">
        <div className="flex items-center gap-3.5">
          <div
            className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full text-2xl sm:h-16 sm:w-16 sm:text-3xl"
            style={{ backgroundColor: `${currentAvatar.bgColorHex}40` }}
          >
            {currentAvatar.emoji}
          </div>
          <div className="min-w-0">
            <h2 className="truncate font-display text-lg font-bold sm:text-xl">
              {uiState.nickname}
            </h2>
            <p className="truncate text-xs text-ink-banner-muted">
              Table {uiState.tableCode} · The Urban Fork
            </p>
            <p className="mt-0.5 truncate text-[11px] text-soft-lavender/90">
              Guest {uiState.guestId ?? '...'} · Session {uiState.diningSession?.id ?? 'None'}
            </p>
          </div>
        </div>

        <div className="mt-4 grid grid-cols-3 gap-2">
          <StatPill label="DinePoints" value={`${uiState.dinePoints}`} colorClass="text-gold-amber" />
          <StatPill
            label="Matches"
            value={`${uiState.matchesPlayed}`}
            colorClass="text-soft-lavender"
          />
          <StatPill label="Victories" value={`${uiState.wins}`} colorClass="text-fresh-green" />
        </div>
      </section>

      {/* 2. Appearance Theme Switcher (Dark / Light / System) */}
      <section className="space-y-2.5 rounded-2xl border border-surface-border bg-surface-card p-4">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h3 className="font-display text-base font-bold text-ink-primary">
              Appearance Theme
            </h3>
            <p className="text-xs text-ink-muted">
              Dark is default; choose Light or follow your device System theme.
            </p>
          </div>
          <span className="rounded-md bg-surface-muted px-2 py-0.5 text-[10px] font-bold uppercase text-ink-secondary">
            Active: {uiState.resolvedTheme}
          </span>
        </div>

        <div className="grid grid-cols-3 gap-2">
          {[
            { id: 'dark' as ThemePreference, label: 'Dark', icon: Moon },
            { id: 'light' as ThemePreference, label: 'Light', icon: Sun },
            { id: 'system' as ThemePreference, label: 'System', icon: Monitor },
          ].map(({ id, label, icon: Icon }) => {
            const selected = uiState.themePreference === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => onChangeTheme(id)}
                className={`flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl border text-xs font-bold transition ${
                  selected
                    ? 'border-coral-orange bg-coral-orange text-white'
                    : 'border-surface-border bg-surface-muted text-ink-primary hover:bg-surface-border/60'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                <span>{label}</span>
              </button>
            );
          })}
        </div>
      </section>

      {/* 3. Edit Nickname & Avatar */}
      <section className="space-y-3 rounded-2xl border border-surface-border bg-surface-card p-4">
        <h3 className="font-display text-base font-bold text-ink-primary">
          Customize Guest Identity
        </h3>
        <div>
          <label className="mb-1 block text-xs font-semibold text-ink-primary">Nickname</label>
          <input
            type="text"
            value={nicknameDraft}
            maxLength={24}
            onChange={(e) => setNicknameDraft(e.target.value)}
            className="w-full rounded-xl border border-surface-border bg-surface-input px-3 py-2 text-sm text-ink-primary outline-none focus:border-coral-orange"
          />
        </div>
        <div className="grid grid-cols-6 gap-1.5">
          {avatars.map((av) => {
            const sel = av.id === selectedAvatarId;
            return (
              <button
                key={av.id}
                type="button"
                onClick={() => setSelectedAvatarId(av.id)}
                className={`flex aspect-square items-center justify-center rounded-full text-xl transition ${
                  sel
                    ? 'border-2 border-coral-orange bg-coral-tint'
                    : 'bg-surface-muted hover:bg-surface-border/60'
                }`}
              >
                {av.emoji}
              </button>
            );
          })}
        </div>
        <button
          type="button"
          onClick={() => onSaveProfile(nicknameDraft, selectedAvatarId)}
          className="min-h-[40px] w-full rounded-xl bg-coral-orange py-2.5 text-sm font-bold text-white hover:bg-coral-orange/90"
        >
          Save Identity
        </button>
      </section>

      {/* 4. Saved Favorite Dishes */}
      <section className="space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <h3 className="font-display text-lg font-bold text-ink-primary">
            Saved Favorite Dishes ({savedDishes.length})
          </h3>
          <button
            type="button"
            onClick={onJumpToMenu}
            className="text-xs font-bold text-coral-accent hover:underline"
          >
            Browse Menu
          </button>
        </div>
        {savedDishes.length === 0 ? (
          <div className="rounded-2xl border border-surface-border bg-surface-card p-3.5 text-xs text-ink-muted">
            Tap the heart icon on any dish in the Menu to bookmark your favorites here.
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            {savedDishes.map((dish) => (
              <div
                key={dish.id}
                className="flex items-center justify-between gap-2.5 rounded-2xl border border-surface-border bg-surface-card p-2.5"
              >
                <div className="flex min-w-0 items-center gap-2.5">
                  <img
                    src={dish.imageSrc || '/assets/img_urban_fork_dish_1796134742516.jpg'}
                    alt={dish.name}
                    loading="lazy"
                    className="h-12 w-12 shrink-0 rounded-xl object-cover"
                  />
                  <div className="min-w-0">
                    <p className="truncate text-xs font-bold text-ink-primary">{dish.name}</p>
                    <p className="text-[11px] font-semibold text-coral-accent">
                      ₹{dish.priceInr} · {dish.category}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => onToggleFavoriteDish(dish.id)}
                  aria-label={`Remove ${dish.name} from favorites`}
                  className="shrink-0 rounded-full p-2 text-coral-orange hover:bg-coral-tint"
                >
                  <Heart className="h-4 w-4 fill-coral-orange" />
                </button>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* 5. Order History & One-Tap Reorder */}
      <section className="space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <h3 className="font-display text-lg font-bold text-ink-primary">
            Table {uiState.tableCode} Order History
          </h3>
          <button
            type="button"
            onClick={onJumpToOrders}
            className="text-xs font-bold text-green-accent hover:underline"
          >
            View All in Orders
          </button>
        </div>

        {tableOrders.length === 0 ? (
          <div className="rounded-2xl border border-surface-border bg-surface-card p-3.5 text-xs text-ink-muted">
            No table orders placed yet.
          </div>
        ) : (
          tableOrders.slice(0, 4).map((order) => (
            <div
              key={order.id}
              className="flex items-center justify-between gap-3 rounded-2xl border border-surface-border bg-surface-card p-3"
            >
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <ReceiptText className="h-3.5 w-3.5 text-coral-orange" />
                  <p className="truncate text-xs font-bold text-ink-primary">
                    {order.id} · ₹{getOrderTotalInr(order)} ({order.status})
                  </p>
                </div>
                <p className="mt-0.5 truncate text-[11px] text-ink-muted">
                  {order.items.map((i) => `${i.quantity}x ${i.dishName}`).join(', ')}
                </p>
              </div>
              <button
                type="button"
                onClick={async () => {
                  await onReorderOrder(order);
                  onJumpToOrders();
                }}
                className="inline-flex shrink-0 items-center gap-1 rounded-xl border border-surface-border bg-surface-muted px-2.5 py-1.5 text-xs font-bold text-ink-primary hover:bg-surface-border"
              >
                <RotateCcw className="h-3 w-3 text-coral-orange" />
                <span>Reorder</span>
              </button>
            </div>
          ))
        )}
      </section>

      {/* 6. DinePoints Rewards */}
      <section className="space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <h3 className="font-display text-lg font-bold text-ink-primary">
            DinePoints Rewards (The Urban Fork)
          </h3>
          <span className="rounded-md bg-amber-tint px-2 py-0.5 text-[10px] font-bold text-amber-accent">
            In-Store Vouchers
          </span>
        </div>
        {uiState.rewards.map((reward) => (
          <div
            key={reward.id}
            className="flex items-center justify-between gap-3 rounded-2xl border border-surface-border bg-surface-card p-3.5"
          >
            <div className="flex min-w-0 items-center gap-3">
              {reward.imageSrc && (
                <img
                  src={reward.imageSrc}
                  alt={reward.title}
                  loading="lazy"
                  className="h-12 w-12 shrink-0 rounded-xl object-cover"
                />
              )}
              <div className="min-w-0">
                <p className="truncate font-bold text-ink-primary">{reward.title}</p>
                <p className="truncate text-xs text-ink-muted">{reward.description}</p>
                <p className="mt-1 flex items-center gap-1 text-xs font-bold text-ink-primary">
                  <Sparkles className="h-3.5 w-3.5 text-gold-amber" />
                  {reward.pointsCost} pts
                </p>
              </div>
            </div>
            <button
              type="button"
              disabled={reward.claimed || uiState.dinePoints < reward.pointsCost}
              onClick={() => onClaimReward(reward.id)}
              className="min-h-[36px] shrink-0 rounded-xl bg-fresh-green px-4 py-2 text-xs font-bold text-deep-charcoal hover:bg-fresh-green/90 disabled:opacity-45"
            >
              {reward.claimed ? 'Claimed' : 'Redeem'}
            </button>
          </div>
        ))}
      </section>

      {/* 7. Achievements */}
      <section className="space-y-2.5">
        <h3 className="font-display text-lg font-bold text-ink-primary">Arcade Achievements</h3>
        {uiState.achievements.map((ach) => (
          <div
            key={ach.id}
            className={`flex items-center justify-between gap-3 rounded-2xl border p-3.5 ${
              ach.unlocked
                ? 'border-fresh-green/45 bg-green-tint'
                : 'border-surface-border bg-surface-card'
            }`}
          >
            <div className="flex min-w-0 items-center gap-2.5">
              <Trophy
                className={`h-5 w-5 shrink-0 ${
                  ach.unlocked ? 'text-gold-amber' : 'text-ink-muted'
                }`}
              />
              <div className="min-w-0">
                <p className="text-sm font-bold text-ink-primary">{ach.title}</p>
                <p className="text-xs text-ink-muted">{ach.description}</p>
              </div>
            </div>
            <span
              className={`shrink-0 text-xs font-bold ${
                ach.unlocked ? 'text-green-accent' : 'text-coral-accent'
              }`}
            >
              {ach.unlocked ? 'Unlocked' : `+${ach.pointsBonus} pts`}
            </span>
          </div>
        ))}
      </section>

      {/* 8. Recent Play History */}
      {uiState.playHistory.length > 0 && (
        <section className="space-y-2">
          <h3 className="font-display text-lg font-bold text-ink-primary">Recent Matches</h3>
          {uiState.playHistory.slice(0, 6).map((h, i) => (
            <div
              key={i}
              className="flex items-center justify-between rounded-xl border border-surface-border bg-surface-card px-3.5 py-2.5 text-xs"
            >
              <div className="min-w-0">
                <p className="truncate font-bold text-ink-primary">{h.gameTitle}</p>
                <p className="truncate text-ink-muted">
                  {h.modeLabel} · Score {h.score}
                </p>
              </div>
              <span className="shrink-0 font-bold text-green-accent">+{h.pointsEarned} pts</span>
            </div>
          ))}
        </section>
      )}
    </div>
  );
};

const StatPill: React.FC<{ label: string; value: string; colorClass: string }> = ({
  label,
  value,
  colorClass,
}) => (
  <div className="flex flex-col items-center rounded-xl bg-white/10 px-2 py-2.5 sm:px-3">
    <span className={`font-display text-lg font-bold sm:text-xl ${colorClass}`}>{value}</span>
    <span className="text-[11px] text-ink-banner-muted">{label}</span>
  </div>
);
