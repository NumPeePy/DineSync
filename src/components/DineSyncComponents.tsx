import React, { useState } from 'react';
import {
  ArrowLeftRight,
  BellRing,
  Check,
  Copy,
  ExternalLink,
  Gamepad2,
  Heart,
  Home,
  Monitor,
  Moon,
  Play,
  QrCode,
  ReceiptText,
  ShieldCheck,
  Sparkles,
  Sun,
  User,
  Utensils,
  Wifi,
  X,
} from 'lucide-react';
import { avatars } from '../data/urbanForkSeedData';
import {
  AppRole,
  CustomerTab,
  DiningSessionInfo,
  GameDefinition,
  IntegrationType,
  OrderStatus,
  PendingTableSwitch,
  ServiceRequestType,
  TableOrder,
  ThemePreference,
  WifiInfo,
} from '../types/dinesync';
import { QrCodeGraphic, TableQrScannerPanel } from './QrWidgets';

interface TopBarProps {
  currentRole: AppRole;
  tableCode: string;
  dinePoints: number;
  themePreference: ThemePreference;
  resolvedTheme: 'dark' | 'light';
  demoModeEnabled?: boolean;
  isStaffAuthenticated?: boolean;
  onChangeTheme: (pref: ThemePreference) => void;
  onRoleSelected: (role: AppRole) => void;
  onOpenWifiDialog: () => void;
  onOpenQrCheckIn: () => void;
}

export const DineSyncTopBar: React.FC<TopBarProps> = ({
  currentRole,
  tableCode,
  dinePoints,
  themePreference,
  resolvedTheme,
  demoModeEnabled = true,
  isStaffAuthenticated = false,
  onChangeTheme,
  onRoleSelected,
  onOpenWifiDialog,
  onOpenQrCheckIn,
}) => {
  const [roleMenuOpen, setRoleMenuOpen] = useState(false);

  const cycleTheme = () => {
    const next: ThemePreference =
      themePreference === 'dark' ? 'light' : themePreference === 'light' ? 'system' : 'dark';
    onChangeTheme(next);
  };

  const ThemeIcon =
    themePreference === 'system' ? Monitor : resolvedTheme === 'dark' ? Moon : Sun;
  const themeLabel =
    themePreference === 'dark'
      ? 'Theme: Dark (tap for Light)'
      : themePreference === 'light'
      ? 'Theme: Light (tap for System)'
      : `Theme: System (${resolvedTheme}, tap for Dark)`;

  return (
    <header className="no-print sticky top-0 z-30 w-full border-b border-surface-border bg-surface-banner text-ink-banner shadow-sm">
      <div className="mx-auto flex max-w-5xl items-center justify-between gap-2 px-3 py-2.5 sm:px-4">
        <button
          type="button"
          onClick={onOpenQrCheckIn}
          className="flex min-w-0 items-center gap-2 rounded-xl pr-1 text-left transition hover:opacity-90 sm:gap-2.5"
        >
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] bg-coral-orange text-white shadow-sm">
            <Gamepad2 className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <span className="font-display text-sm font-bold tracking-tight text-ink-banner sm:text-base">
                DineSync
              </span>
              <span className="shrink-0 rounded-md bg-fresh-green/20 px-1.5 py-0.5 text-[11px] font-bold text-fresh-green">
                {tableCode || 'Scan QR'}
              </span>
            </div>
            <p className="hidden truncate text-[11px] text-ink-banner-muted sm:block">
              The Urban Fork · Pune
            </p>
          </div>
        </button>

        <div className="flex shrink-0 items-center gap-1 sm:gap-2">
          {currentRole === AppRole.CUSTOMER && (
            <div className="flex items-center gap-1 rounded-full bg-white/10 px-2 py-1 text-xs font-bold text-ink-banner sm:px-2.5">
              <Sparkles className="h-3.5 w-3.5 text-gold-amber" />
              <span>{dinePoints}</span>
            </div>
          )}

          <button
            type="button"
            onClick={cycleTheme}
            aria-label={themeLabel}
            title={themeLabel}
            className="flex h-9 items-center gap-1 rounded-full px-2 text-ink-banner/85 transition hover:bg-white/10"
          >
            <ThemeIcon className="h-4 w-4" />
            <span className="hidden text-[11px] font-semibold capitalize md:inline">
              {themePreference}
            </span>
          </button>

          <button
            type="button"
            onClick={onOpenWifiDialog}
            aria-label="Guest Wi-Fi info"
            className="flex h-9 w-9 items-center justify-center rounded-full text-ink-banner/85 transition hover:bg-white/10"
          >
            <Wifi className="h-4 w-4" />
          </button>

          <div className="relative">
            <button
              type="button"
              onClick={() => setRoleMenuOpen((o) => !o)}
              className="flex min-h-[36px] items-center gap-1 rounded-xl border border-soft-lavender/40 bg-soft-lavender/15 px-2 py-1.5 text-[11px] font-semibold text-soft-lavender transition hover:bg-soft-lavender/25 sm:gap-1.5 sm:px-2.5 sm:text-xs"
            >
              {isStaffAuthenticated && currentRole !== AppRole.CUSTOMER ? (
                <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-fresh-green" />
              ) : (
                <ArrowLeftRight className="h-3.5 w-3.5 shrink-0" />
              )}
              <span className="max-w-[74px] truncate sm:max-w-none">{currentRole}</span>
            </button>

            {roleMenuOpen && (
              <>
                <div
                  className="fixed inset-0 z-40"
                  onClick={() => setRoleMenuOpen(false)}
                />
                <div className="absolute right-0 z-50 mt-1.5 w-52 overflow-hidden rounded-xl border border-surface-border bg-surface-elevated py-1 text-ink-primary shadow-xl">
                  <div className="border-b border-surface-border px-3.5 py-1.5 text-[10px] font-bold uppercase tracking-wide text-ink-muted">
                    {demoModeEnabled ? 'Switch View · Staff Auth' : 'Staff & Guest Views'}
                  </div>
                  {Object.values(AppRole).map((role) => (
                    <button
                      key={role}
                      type="button"
                      onClick={() => {
                        setRoleMenuOpen(false);
                        onRoleSelected(role);
                      }}
                      className={`flex w-full items-center justify-between px-3.5 py-2.5 text-left text-sm transition hover:bg-surface-muted ${
                        role === currentRole ? 'font-bold text-coral-accent' : 'font-medium text-ink-primary'
                      }`}
                    >
                      <span>{role === currentRole ? `${role} (Active)` : role}</span>
                    </button>
                  ))}
                </div>
              </>
            )}
          </div>
        </div>
      </div>
    </header>
  );
};

interface BottomBarProps {
  selectedTab: CustomerTab;
  cartCount: number;
  activeOrdersCount: number;
  onTabSelected: (tab: CustomerTab) => void;
}

export const DineSyncBottomBar: React.FC<BottomBarProps> = ({
  selectedTab,
  cartCount,
  activeOrdersCount,
  onTabSelected,
}) => {
  const badgeCount = cartCount + activeOrdersCount;

  return (
    <nav className="no-print fixed bottom-0 left-0 right-0 z-30 border-t border-surface-border bg-surface-card/95 pb-[env(safe-area-inset-bottom)] backdrop-blur-md">
      <div className="mx-auto flex max-w-5xl items-center justify-around px-1.5 py-2 sm:px-2">
        {Object.values(CustomerTab).map((tab) => {
          const isSelected = tab === selectedTab;
          if (tab === CustomerTab.PLAY) {
            return (
              <button
                key={tab}
                type="button"
                onClick={() => onTabSelected(tab)}
                className={`flex min-h-[44px] items-center gap-1 rounded-2xl px-3.5 py-2 text-xs font-bold text-white shadow-md transition sm:gap-1.5 sm:px-4 sm:py-2.5 sm:text-sm ${
                  isSelected
                    ? 'bg-coral-orange'
                    : 'border border-surface-border bg-surface-banner-elevated hover:bg-coral-orange/90'
                }`}
              >
                <Gamepad2 className="h-5 w-5" />
                <span>{tab}</span>
              </button>
            );
          }

          const Icon =
            tab === CustomerTab.HOME
              ? Home
              : tab === CustomerTab.MENU
              ? Utensils
              : tab === CustomerTab.ORDERS
              ? ReceiptText
              : User;

          return (
            <button
              key={tab}
              type="button"
              onClick={() => onTabSelected(tab)}
              className="relative flex min-h-[44px] min-w-[48px] flex-col items-center justify-center gap-0.5 rounded-xl px-2 py-1 transition hover:bg-surface-muted/70 sm:px-3"
            >
              <div className="relative">
                <Icon
                  className={`h-5 w-5 ${isSelected ? 'text-coral-accent' : 'text-ink-muted'}`}
                />
                {tab === CustomerTab.ORDERS && badgeCount > 0 && (
                  <span className="absolute -right-2 -top-1.5 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-coral-orange px-1 text-[10px] font-bold text-white">
                    {badgeCount}
                  </span>
                )}
              </div>
              <span
                className={`text-[10px] sm:text-[11px] ${
                  isSelected ? 'font-bold text-coral-accent' : 'font-medium text-ink-muted'
                }`}
              >
                {tab}
              </span>
            </button>
          );
        })}
      </div>
    </nav>
  );
};

interface StripProps {
  tableCode: string;
  activeOrder?: TableOrder;
  onQuickServiceRequest: (type: ServiceRequestType) => void;
  onJumpToOrders: () => void;
}

export const CompactInGameOrderStrip: React.FC<StripProps> = ({
  tableCode,
  activeOrder,
  onQuickServiceRequest,
  onJumpToOrders,
}) => {
  const dotColor =
    activeOrder?.status === OrderStatus.READY
      ? 'bg-fresh-green'
      : activeOrder?.status === OrderStatus.PREPARING
      ? 'bg-coral-orange'
      : 'bg-gold-amber';

  return (
    <div className="flex w-full flex-wrap items-center justify-between gap-2 rounded-2xl border border-surface-border bg-surface-banner px-3 py-2 text-ink-banner">
      <button
        type="button"
        onClick={onJumpToOrders}
        className="flex min-w-0 flex-1 items-center gap-2 text-left"
      >
        <span className={`h-2.5 w-2.5 shrink-0 rounded-full ${dotColor}`} />
        <span className="truncate text-xs font-medium">
          {activeOrder
            ? `${activeOrder.id} · ${activeOrder.status} (${activeOrder.elapsedMinutes}m)`
            : `Table ${tableCode} · Ready to order`}
        </span>
      </button>

      <div className="flex shrink-0 items-center gap-1.5">
        <button
          type="button"
          onClick={() => onQuickServiceRequest(ServiceRequestType.WATER)}
          className="min-h-[34px] rounded-lg bg-white/10 px-2.5 py-1.5 text-xs font-semibold text-ink-banner transition hover:bg-white/20"
        >
          Water
        </button>
        <button
          type="button"
          onClick={() => onQuickServiceRequest(ServiceRequestType.ASSISTANCE)}
          className="flex min-h-[34px] items-center gap-1 rounded-lg bg-coral-orange/25 px-2.5 py-1.5 text-xs font-bold text-coral-orange transition hover:bg-coral-orange/35"
        >
          <BellRing className="h-3.5 w-3.5" />
          <span>Waiter</span>
        </button>
      </div>
    </div>
  );
};

interface GameCardProps {
  game: GameDefinition;
  isFavorite: boolean;
  onToggleFavorite: () => void;
  onPlayClick: () => void;
  className?: string;
}

export const GameCard: React.FC<GameCardProps> = ({
  game,
  isFavorite,
  onToggleFavorite,
  onPlayClick,
  className = '',
}) => {
  const isExternal = game.integrationType === IntegrationType.EXTERNAL_LAUNCH;
  const hasSolo = game.supportedModes.some((m) => m === 'Solo vs Bot');
  const hasMulti = game.maxPlayers > 1;
  const modeSummaryBadge = isExternal
    ? 'External Multiplayer'
    : hasSolo && hasMulti
    ? 'Solo & Multiplayer'
    : hasMulti
    ? 'Multiplayer'
    : 'Single Player';

  return (
    <div
      className={`overflow-hidden rounded-[20px] border border-surface-border bg-surface-card shadow-sm transition hover:shadow-md ${className}`}
    >
      <div className="relative aspect-[16/10] w-full overflow-hidden bg-surface-muted">
        {game.artworkSrc ? (
          <>
            <img
              src={game.artworkSrc}
              alt={`${game.title} — ${game.category} arcade artwork`}
              loading="lazy"
              referrerPolicy="no-referrer"
              className="h-full w-full object-cover transition duration-300 hover:scale-[1.03]"
            />
            <div className="absolute inset-0 bg-gradient-to-b from-black/25 via-black/15 to-[#141614]/90" />
          </>
        ) : (
          <div
            className="h-full w-full"
            style={{
              background: `linear-gradient(135deg, #222522 0%, ${game.accentHex}cc 100%)`,
            }}
          />
        )}

        <div className="absolute inset-x-0 top-0 flex items-start justify-between gap-2 p-3">
          <div className="flex flex-wrap items-center gap-1.5">
            <span
              className={`rounded-lg px-2 py-1 text-[10px] font-bold ${
                isExternal
                  ? 'bg-deep-charcoal/85 text-warm-ivory'
                  : 'bg-fresh-green/95 text-deep-charcoal'
              }`}
            >
              {isExternal ? 'External Site' : game.category}
            </span>
            <span className="rounded-lg bg-deep-charcoal/80 px-2 py-1 text-[10px] font-semibold text-warm-ivory backdrop-blur-xs">
              {modeSummaryBadge}
            </span>
          </div>

          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onToggleFavorite();
            }}
            aria-label={`Favorite ${game.title}`}
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-deep-charcoal/65 transition hover:bg-deep-charcoal/85"
          >
            <Heart
              className={`h-4 w-4 ${
                isFavorite ? 'fill-coral-orange text-coral-orange' : 'text-warm-ivory'
              }`}
            />
          </button>
        </div>

        <div className="absolute bottom-2.5 left-3 right-3">
          <h3 className="truncate font-display text-lg font-bold text-warm-ivory">
            {game.title}
          </h3>
        </div>
      </div>

      <div className="flex flex-col gap-3 p-3.5">
        <p className="line-clamp-2 text-xs leading-relaxed text-ink-secondary">
          {game.shortDescription}
        </p>

        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <p className="truncate text-[11px] font-medium text-ink-muted">
              {game.minPlayers === game.maxPlayers
                ? `${game.maxPlayers} Player${game.maxPlayers === 1 ? '' : 's'}`
                : `${game.minPlayers}–${game.maxPlayers} Players`}{' '}
              · ~{game.durationMinutes}m · {game.difficulty}
            </p>
            <p
              className={`truncate text-[11px] font-semibold ${
                isExternal ? 'text-coral-accent' : 'text-green-accent'
              }`}
            >
              {isExternal
                ? game.integrationType
                : `+${game.dinePointsReward} DinePoints · ${game.integrationType}`}
            </p>
          </div>

          <button
            type="button"
            onClick={onPlayClick}
            className={`flex min-h-[38px] shrink-0 items-center gap-1 rounded-xl px-3.5 py-2 text-xs font-bold text-white transition ${
              isExternal
                ? 'bg-surface-banner-elevated hover:bg-coral-orange'
                : 'bg-coral-orange hover:bg-coral-orange/90'
            }`}
          >
            {isExternal ? <ExternalLink className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
            <span>{isExternal ? 'Open' : 'Play'}</span>
          </button>
        </div>
      </div>
    </div>
  );
};

interface QrDialogProps {
  tableCode: string;
  guestId: string | null;
  diningSession: DiningSessionInfo | null;
  currentNickname: string;
  currentAvatarId: string;
  onSaveAndExplore: (nick: string, avatarId: string) => void;
  onScanTableQr: (rawInput: string) => Promise<void>;
  onDismiss: () => void;
}

export const QrWelcomeDialog: React.FC<QrDialogProps> = ({
  tableCode,
  guestId,
  diningSession,
  currentNickname,
  currentAvatarId,
  onSaveAndExplore,
  onScanTableQr,
  onDismiss,
}) => {
  const [nicknameInput, setNicknameInput] = useState(currentNickname);
  const [selectedAvatarId, setSelectedAvatarId] = useState(currentAvatarId);
  const [showScanner, setShowScanner] = useState(false);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-3 backdrop-blur-xs sm:p-4">
      <div className="max-h-[92vh] w-full max-w-md overflow-y-auto rounded-3xl border border-surface-border bg-surface-elevated p-5 text-ink-primary shadow-2xl sm:p-6">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <QrCode className="mt-0.5 h-7 w-7 shrink-0 text-coral-orange" />
            <div>
              <h2 className="font-display text-lg font-bold text-ink-primary">
                The Urban Fork · Table {tableCode || 'Check-In'}
              </h2>
              <p className="text-xs text-ink-muted">Koregaon Park, Pune · Table QR Session</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onDismiss}
            aria-label="Close"
            className="flex h-8 w-8 items-center justify-center rounded-full text-ink-muted hover:bg-surface-muted"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-3 rounded-xl bg-surface-muted px-3 py-2 text-[11px] text-ink-secondary">
          <p>
            <span className="font-bold text-ink-primary">Guest ID:</span> {guestId ?? 'Pending'}
          </p>
          <p>
            <span className="font-bold text-ink-primary">Dining Session:</span>{' '}
            {diningSession ? `${diningSession.id} (${diningSession.status})` : 'Not seated yet'}
          </p>
        </div>

        <div className="mt-3">
          <button
            type="button"
            onClick={() => setShowScanner((s) => !s)}
            className="flex min-h-[38px] w-full items-center justify-center gap-1.5 rounded-xl border border-coral-orange/45 bg-coral-tint px-3 py-2 text-xs font-bold text-coral-accent hover:opacity-90"
          >
            <QrCode className="h-4 w-4" />
            <span>{showScanner ? 'Hide Table QR Scanner' : 'Scan or Switch Table QR'}</span>
          </button>
        </div>

        {showScanner && (
          <div className="mt-3">
            <TableQrScannerPanel
              onDecoded={async (val) => {
                await onScanTableQr(val);
                setShowScanner(false);
              }}
            />
          </div>
        )}

        <div className="mt-4 space-y-3">
          <div>
            <label className="mb-1 block text-xs font-semibold text-ink-primary">
              Arcade Nickname
            </label>
            <input
              type="text"
              value={nicknameInput}
              maxLength={24}
              onChange={(e) => setNicknameInput(e.target.value)}
              className="w-full rounded-xl border border-surface-border bg-surface-input px-3 py-2 text-sm font-medium text-ink-primary outline-none focus:border-coral-orange"
            />
          </div>

          <div>
            <p className="mb-2 text-xs font-semibold text-ink-primary">Choose Avatar</p>
            <div className="grid grid-cols-6 gap-1.5">
              {avatars.map((av) => {
                const selected = av.id === selectedAvatarId;
                return (
                  <button
                    key={av.id}
                    type="button"
                    onClick={() => setSelectedAvatarId(av.id)}
                    className={`flex aspect-square items-center justify-center rounded-full text-xl transition ${
                      selected
                        ? 'border-2 border-coral-orange bg-coral-tint'
                        : 'bg-surface-muted hover:bg-surface-border/60'
                    }`}
                    title={av.label}
                  >
                    {av.emoji}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        <div className="mt-6 flex justify-end gap-2">
          <button
            type="button"
            onClick={onDismiss}
            className="min-h-[40px] rounded-xl px-4 py-2 text-sm font-semibold text-ink-muted hover:bg-surface-muted"
          >
            Keep Current
          </button>
          <button
            type="button"
            onClick={() => onSaveAndExplore(nicknameInput, selectedAvatarId)}
            className="min-h-[40px] rounded-xl bg-coral-orange px-4 py-2 text-sm font-bold text-white shadow-sm hover:bg-coral-orange/90"
          >
            Save &amp; Explore
          </button>
        </div>
      </div>
    </div>
  );
};

export const WifiInfoDialog: React.FC<{
  wifiInfo: WifiInfo | null;
  onDismiss: () => void;
}> = ({ wifiInfo, onDismiss }) => {
  const [copied, setCopied] = useState(false);

  const handleCopy = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // ignore
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-3 backdrop-blur-xs sm:p-4">
      <div className="max-h-[92vh] w-full max-w-sm overflow-y-auto rounded-3xl border border-surface-border bg-surface-elevated p-5 text-ink-primary shadow-2xl sm:p-6">
        <div className="flex flex-col items-center text-center">
          <div className="flex h-11 w-11 items-center justify-center rounded-full bg-green-tint text-green-accent">
            <Wifi className="h-5 w-5" />
          </div>
          <h2 className="mt-2.5 font-display text-lg font-bold text-ink-primary">
            Step 1 · {wifiInfo?.restaurantName || 'The Urban Fork'} Guest Wi-Fi
          </h2>
          <p className="mt-1 text-xs text-ink-muted">
            Scan QR 1 with your phone&apos;s camera and confirm joining in your phone OS, or enter the network details manually.
          </p>

          {wifiInfo ? (
            <div className="mt-3.5 w-full space-y-3">
              <QrCodeGraphic
                value={wifiInfo.qrPayload}
                size={168}
                downloadFilename="urbanfork-wifi-qr.png"
                title={wifiInfo.ssid}
                subtitle={
                  wifiInfo.security === 'nopass'
                    ? 'Open Network (No Password)'
                    : `${wifiInfo.security} Security`
                }
              />

              <div className="w-full space-y-1.5 rounded-xl bg-surface-muted p-3 text-left text-xs">
                <p className="font-bold text-ink-primary">
                  Network (SSID): {wifiInfo.ssid}
                </p>
                <p className="text-ink-secondary">
                  Security:{' '}
                  {wifiInfo.security === 'nopass' ? 'Open (No password required)' : wifiInfo.security}
                </p>
                {wifiInfo.security !== 'nopass' && (
                  <div className="flex items-center justify-between gap-2 pt-0.5">
                    <span className="font-mono text-xs font-semibold text-ink-primary">
                      Password: {wifiInfo.password}
                    </span>
                    <button
                      type="button"
                      onClick={() => handleCopy(wifiInfo.password)}
                      className="flex items-center gap-1 rounded-lg border border-surface-border bg-surface-card px-2 py-1 text-[11px] font-bold text-ink-primary shadow-2xs"
                    >
                      {copied ? <Check className="h-3 w-3 text-green-accent" /> : <Copy className="h-3 w-3" />}
                      <span>{copied ? 'Copied' : 'Copy'}</span>
                    </button>
                  </div>
                )}
                <p className="pt-1 text-[11px] text-ink-muted">{wifiInfo.manualInstructions}</p>
                {wifiInfo.captivePortalEnabled && (
                  <p className="rounded-lg bg-amber-tint px-2 py-1 text-[10px] text-amber-accent">
                    Router captive-portal redirect enabled on venue router. ({wifiInfo.captivePortalNote || 'Requires router configuration.'})
                  </p>
                )}
              </div>
            </div>
          ) : (
            <p className="mt-4 text-xs text-ink-muted">Loading Wi-Fi configuration...</p>
          )}

          <button
            type="button"
            onClick={onDismiss}
            className="no-print mt-4 flex min-h-[40px] items-center gap-1.5 rounded-xl border border-surface-border bg-surface-banner-elevated px-5 py-2 text-sm font-semibold text-ink-banner hover:bg-coral-orange"
          >
            <X className="h-4 w-4" />
            <span>Close</span>
          </button>
        </div>
      </div>
    </div>
  );
};

export const TableSwitchConfirmDialog: React.FC<{
  pending: PendingTableSwitch;
  onConfirm: () => void;
  onCancel: () => void;
}> = ({ pending, onConfirm, onCancel }) => (
  <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs">
    <div className="w-full max-w-sm rounded-3xl border border-surface-border bg-surface-elevated p-6 text-ink-primary shadow-2xl">
      <h2 className="font-display text-lg font-bold text-ink-primary">Switch Active Table?</h2>
      <p className="mt-2 text-sm text-ink-secondary">
        You are currently checked in at <span className="font-bold text-ink-primary">Table {pending.currentTableCode}</span>. Do you want to leave that session and join{' '}
        <span className="font-bold text-coral-accent">Table {pending.targetTableCode}</span>?
      </p>
      <div className="mt-5 flex justify-end gap-2">
        <button
          type="button"
          onClick={onCancel}
          className="min-h-[40px] rounded-xl px-4 py-2 text-sm font-semibold text-ink-muted hover:bg-surface-muted"
        >
          Stay at {pending.currentTableCode}
        </button>
        <button
          type="button"
          onClick={onConfirm}
          className="min-h-[40px] rounded-xl bg-coral-orange px-4 py-2 text-sm font-bold text-white hover:bg-coral-orange/90"
        >
          Switch to {pending.targetTableCode}
        </button>
      </div>
    </div>
  </div>
);
