import React, { useEffect, useState } from 'react';
import { Navigate, Route, Routes, useLocation, useNavigate, useParams } from 'react-router-dom';
import {
  AlertTriangle,
  CheckCircle2,
  Loader2,
  MapPin,
  QrCode,
  Sparkles,
  Users,
  Wifi,
} from 'lucide-react';
import {
  DineSyncBottomBar,
  DineSyncTopBar,
  QrWelcomeDialog,
  TableSwitchConfirmDialog,
  WifiInfoDialog,
} from './components/DineSyncComponents';
import { TableQrScannerPanel } from './components/QrWidgets';
import { avatars } from './data/urbanForkSeedData';
import { ArcadeScreen } from './screens/ArcadeScreen';
import { HomeScreen } from './screens/HomeScreen';
import { MenuScreen } from './screens/MenuScreen';
import {
  KitchenDisplayScreen,
  OwnerDashboardScreen,
  OwnerQrSettingsScreen,
  WaiterDashboardScreen,
} from './screens/OperationsScreens';
import { OrdersAndBillingScreen } from './screens/OrdersAndBillingScreen';
import { ProfileScreen } from './screens/ProfileScreen';
import { extractQrTokenFromInput, useDineSyncStore } from './state/useDineSyncStore';
import { AppRole, CustomerTab, OrderStatus, TableQrResolution } from './types/dinesync';
import { apiFetch } from './utils/apiClient';

const TAB_TO_PATH: Record<CustomerTab, string> = {
  [CustomerTab.HOME]: '/home',
  [CustomerTab.PLAY]: '/arcade',
  [CustomerTab.MENU]: '/menu',
  [CustomerTab.ORDERS]: '/orders',
  [CustomerTab.PROFILE]: '/profile',
};

const ROLE_TO_PATH: Record<AppRole, string> = {
  [AppRole.CUSTOMER]: '/home',
  [AppRole.KITCHEN]: '/ops/kitchen',
  [AppRole.WAITER]: '/ops/waiter',
  [AppRole.OWNER]: '/ops/owner',
};

export function App() {
  const location = useLocation();
  const navigate = useNavigate();
  const isJoinRoute = location.pathname.startsWith('/join/');
  const store = useDineSyncStore(isJoinRoute);
  const { uiState } = store;

  const [showQrDialog, setShowQrDialog] = useState(false);
  const [showWifiDialog, setShowWifiDialog] = useState(false);

  // Sync URL -> role & tab state so Back/Forward and direct URLs work cleanly
  useEffect(() => {
    const p = location.pathname;
    if (p.startsWith('/ops/kitchen')) {
      store.setRoleState(AppRole.KITCHEN);
    } else if (p.startsWith('/ops/waiter')) {
      store.setRoleState(AppRole.WAITER);
    } else if (p.startsWith('/ops/owner')) {
      store.setRoleState(AppRole.OWNER);
    } else {
      store.setRoleState(AppRole.CUSTOMER);
      if (p.startsWith('/arcade') || p.startsWith('/play/room/')) {
        store.setTabState(CustomerTab.PLAY);
      } else if (p.startsWith('/menu')) {
        store.setTabState(CustomerTab.MENU);
      } else if (p.startsWith('/orders')) {
        store.setTabState(CustomerTab.ORDERS);
      } else if (p.startsWith('/profile')) {
        store.setTabState(CustomerTab.PROFILE);
      } else {
        store.setTabState(CustomerTab.HOME);
      }
    }
  }, [location.pathname, store.setRoleState, store.setTabState]);

  useEffect(() => {
    if (!uiState.bannerToast) return;
    const timer = setTimeout(() => store.clearToast(), 3200);
    return () => clearTimeout(timer);
  }, [uiState.bannerToast, store.clearToast]);

  const navigateToRole = (role: AppRole) => {
    store.setRoleState(role);
    navigate(ROLE_TO_PATH[role]);
  };

  const navigateToTab = (tab: CustomerTab) => {
    store.setTabState(tab);
    navigate(TAB_TO_PATH[tab]);
  };

  const showCustomerBottomBar =
    uiState.currentRole === AppRole.CUSTOMER &&
    uiState.activeGameSession === null &&
    !location.pathname.startsWith('/join/');

  const cartCount = uiState.cartItems.reduce((sum, item) => sum + item.quantity, 0);
  const activeOrdersCount = uiState.orders.filter(
    (o) => o.tableCode === uiState.tableCode && o.status !== OrderStatus.COMPLETED
  ).length;

  const isStaffAuthed = Boolean(uiState.staffToken);

  return (
    <div className="min-h-screen bg-surface-page text-ink-primary transition-colors">
      <DineSyncTopBar
        currentRole={uiState.currentRole}
        tableCode={uiState.tableCode}
        dinePoints={uiState.dinePoints}
        themePreference={uiState.themePreference}
        resolvedTheme={uiState.resolvedTheme}
        demoModeEnabled={uiState.staffAuthStatus?.demoModeEnabled ?? true}
        isStaffAuthenticated={isStaffAuthed}
        onChangeTheme={store.setThemePreference}
        onRoleSelected={navigateToRole}
        onOpenWifiDialog={() => setShowWifiDialog(true)}
        onOpenQrCheckIn={() => setShowQrDialog(true)}
      />

      <main className={`mx-auto max-w-5xl px-3 py-4 sm:px-4 ${showCustomerBottomBar ? 'pb-24' : 'pb-8'}`}>
        <Routes>
          <Route path="/" element={<Navigate to="/home" replace />} />
          <Route
            path="/home"
            element={
              <HomeScreen
                uiState={uiState}
                onOpenQrCheckIn={() => setShowQrDialog(true)}
                onDismissQrBanner={store.dismissQrWelcome}
                onNavigateTab={navigateToTab}
                onSurpriseMe={() => {
                  store.surpriseMe();
                  navigate('/arcade');
                }}
                onPlayGame={(game, mode) => {
                  store.launchGame(game, mode);
                  navigate('/arcade');
                }}
                onJoinRoom={async (room) => {
                  if (room.isDemoRoom) {
                    const game = uiState.games.find((g) => g.id === room.gameId);
                    if (game) {
                      store.launchGame(game, game.supportedModes[0]);
                      navigate('/arcade');
                    }
                  } else {
                    const ok = await store.joinOnlineRoomByCode(room.roomCode);
                    if (ok) navigate('/arcade');
                  }
                }}
                onToggleFavorite={store.toggleFavoriteGame}
              />
            }
          />

          <Route
            path="/arcade"
            element={
              <ArcadeScreen
                uiState={uiState}
                onUpdateFilters={store.updateArcadeFilters}
                onSurpriseMe={store.surpriseMe}
                onLaunchGame={(game, mode) => store.launchGame(game, mode)}
                onCreateOnlineRoom={store.createOnlineRoom}
                onJoinOnlineRoomByCode={store.joinOnlineRoomByCode}
                onToggleOnlineRoomReady={store.toggleOnlineRoomReady}
                onStartOnlineRoom={store.startOnlineRoom}
                onJoinDemoRoom={(room) => {
                  const game = uiState.games.find((g) => g.id === room.gameId);
                  if (game) store.launchGame(game, game.supportedModes[0]);
                }}
                onSendOnlineMove={store.sendOnlineMove}
                onRequestOnlineRematch={store.requestOnlineRematch}
                onToggleFavorite={store.toggleFavoriteGame}
                onGameCompleted={(score, didWin, outcome, note) =>
                  store.completeActiveGame(score, didWin, outcome, note)
                }
                onReplayGame={store.replayActiveGame}
                onExitGame={store.exitGameToArcade}
                onQuickServiceRequest={(type) => store.sendServiceRequest(type)}
                onJumpToOrders={() => navigateToTab(CustomerTab.ORDERS)}
                onSendLoungeReaction={store.sendLoungeReaction}
                onToggleBlockDemoPlayer={store.toggleBlockDemoPlayer}
              />
            }
          />

          <Route
            path="/play/room/:roomCode"
            element={
              <RoomDeepLinkHandler
                bootstrapping={uiState.bootstrapping}
                onJoinRoomCode={store.joinOnlineRoomByCode}
              />
            }
          />

          <Route
            path="/join/:token"
            element={
              <TableQrJoinHandler
                bootstrapping={uiState.bootstrapping}
                guestId={uiState.guestId}
                currentNickname={uiState.nickname}
                currentAvatarId={uiState.avatarId}
                currentTableCode={uiState.diningSession ? uiState.tableCode : null}
                activeSessionId={uiState.diningSession?.id ?? null}
                onSaveProfile={store.updateGuestProfile}
                onJoinTableQr={store.joinTableByQrToken}
                onOpenWifiDialog={() => setShowWifiDialog(true)}
              />
            }
          />

          <Route
            path="/menu"
            element={
              <MenuScreen
                uiState={uiState}
                onUpdateFilters={store.updateMenuFilters}
                onToggleFavoriteDish={store.toggleFavoriteDish}
                onSetCartOwnerTag={store.setCartOwnerTag}
                onAddToCart={store.addToCart}
                onAnalyzeDishWithAi={store.analyzeDishWithAi}
                onResetIngredientAi={store.resetIngredientAi}
              />
            }
          />

          <Route
            path="/orders"
            element={
              <OrdersAndBillingScreen
                uiState={uiState}
                onUpdateCartQty={store.updateCartQuantity}
                onPlaceOrder={store.placeTableOrder}
                onReorderOrder={store.reorderOrderItems}
                onServiceRequest={(type) => store.sendServiceRequest(type)}
                onPaySandbox={(methodLabel, splitMode, splitPeople) =>
                  store.processSandboxPayment(methodLabel, splitMode, splitPeople)
                }
                onCreateReservation={store.createReservation}
                onSubmitFeedback={store.submitFeedback}
              />
            }
          />

          <Route
            path="/profile"
            element={
              <ProfileScreen
                uiState={uiState}
                onChangeTheme={store.setThemePreference}
                onSaveProfile={store.updateGuestProfile}
                onClaimReward={store.claimReward}
                onToggleFavoriteDish={store.toggleFavoriteDish}
                onReorderOrder={store.reorderOrderItems}
                onJumpToMenu={() => navigateToTab(CustomerTab.MENU)}
                onJumpToOrders={() => navigateToTab(CustomerTab.ORDERS)}
              />
            }
          />

          <Route
            path="/ops/kitchen"
            element={
              <KitchenDisplayScreen
                uiState={uiState}
                onBootstrapStaff={store.bootstrapStaffPasscodes}
                onLoginStaff={store.loginStaff}
                onLogoutStaff={store.logoutStaff}
                onAdvanceOrderStatus={store.advanceOrderStatus}
                onToggleItemReady={store.toggleOrderItemReady}
                onUpdateMenuStock={store.updateMenuItemStock}
              />
            }
          />

          <Route
            path="/ops/waiter"
            element={
              <WaiterDashboardScreen
                uiState={uiState}
                onBootstrapStaff={store.bootstrapStaffPasscodes}
                onLoginStaff={store.loginStaff}
                onLogoutStaff={store.logoutStaff}
                onResolveServiceRequest={store.resolveServiceRequest}
                onAdvanceOrderStatus={store.advanceOrderStatus}
                onUpdateTableStatus={store.updateTableStatus}
                onCloseDiningSession={store.closeDiningSession}
                onCreateReservation={store.createReservation}
                onUpdateReservationStatus={store.updateReservationStatus}
              />
            }
          />

          <Route
            path="/ops/owner"
            element={
              <OwnerDashboardScreen
                uiState={uiState}
                onBootstrapStaff={store.bootstrapStaffPasscodes}
                onLoginStaff={store.loginStaff}
                onLogoutStaff={store.logoutStaff}
                onOpenQrManager={() => navigate('/ops/owner/qr')}
                onGenerateOwnerAiInsights={store.generateOwnerAiInsights}
                onToggleGameEnabled={store.toggleGameEnabled}
                onToggleMenuAvailability={store.toggleMenuItemAvailability}
                onUpdateMenuStock={store.updateMenuItemStock}
                onUpdateReservationStatus={store.updateReservationStatus}
                onAddCustomTrivia={store.addCustomRestaurantTrivia}
              />
            }
          />

          <Route
            path="/ops/owner/qr"
            element={
              <OwnerQrSettingsScreen
                uiState={uiState}
                onBootstrapStaff={store.bootstrapStaffPasscodes}
                onLoginStaff={store.loginStaff}
                onBackToOwner={() => navigate('/ops/owner')}
                onFetchQrManagement={store.fetchOwnerQrManagement}
                onRotateTableQr={store.rotateTableQrToken}
                onRevokeTableQr={store.revokeTableQrToken}
                onCloseDiningSession={store.closeDiningSession}
                onSaveWifiConfig={store.updateOwnerWifiSettings}
                onSavePublicUrl={store.updateOwnerPublicUrl}
              />
            }
          />

          <Route path="*" element={<Navigate to="/home" replace />} />
        </Routes>
      </main>

      {showCustomerBottomBar && (
        <DineSyncBottomBar
          selectedTab={uiState.currentTab}
          cartCount={cartCount}
          activeOrdersCount={activeOrdersCount}
          onTabSelected={navigateToTab}
        />
      )}

      {uiState.bannerToast && (
        <div
          className={`no-print fixed left-1/2 z-50 w-[min(92vw,28rem)] -translate-x-1/2 rounded-2xl border border-surface-border bg-surface-banner px-4 py-2.5 text-center text-xs font-bold text-ink-banner shadow-xl ${
            showCustomerBottomBar ? 'bottom-24' : 'bottom-6'
          }`}
        >
          {uiState.bannerToast}
        </div>
      )}

      {showQrDialog && (
        <QrWelcomeDialog
          tableCode={uiState.tableCode}
          guestId={uiState.guestId}
          diningSession={uiState.diningSession}
          currentNickname={uiState.nickname}
          currentAvatarId={uiState.avatarId}
          onSaveAndExplore={(nick, avatarId) => {
            store.updateGuestProfile(nick, avatarId);
            store.dismissQrWelcome();
            setShowQrDialog(false);
          }}
          onScanTableQr={async (rawInput) => {
            const token = extractQrTokenFromInput(rawInput);
            if (!token) return;
            const res = await store.joinTableByQrToken(token, false);
            if (res.ok) {
              setShowQrDialog(false);
              navigate('/home');
            }
          }}
          onDismiss={() => setShowQrDialog(false)}
        />
      )}

      {showWifiDialog && (
        <WifiInfoDialog wifiInfo={uiState.wifiInfo} onDismiss={() => setShowWifiDialog(false)} />
      )}

      {uiState.pendingTableSwitch && (
        <TableSwitchConfirmDialog
          pending={uiState.pendingTableSwitch}
          onConfirm={async () => {
            const tok = uiState.pendingTableSwitch?.qrToken;
            if (!tok) return;
            const res = await store.joinTableByQrToken(tok, true);
            if (res.ok) {
              setShowQrDialog(false);
              navigate('/home');
            }
          }}
          onCancel={store.cancelPendingTableSwitch}
        />
      )}
    </div>
  );
}

const TableQrJoinHandler: React.FC<{
  bootstrapping: boolean;
  guestId: string | null;
  currentNickname: string;
  currentAvatarId: string;
  currentTableCode: string | null;
  activeSessionId: string | null;
  onSaveProfile: (nick: string, avatarId: string) => Promise<void>;
  onJoinTableQr: (
    qrToken: string,
    confirmSwitch?: boolean
  ) => Promise<{ ok: boolean; needsConfirmation?: boolean; error?: string; tableCode?: string }>;
  onOpenWifiDialog: () => void;
}> = ({
  bootstrapping,
  guestId,
  currentNickname,
  currentAvatarId,
  currentTableCode,
  activeSessionId,
  onSaveProfile,
  onJoinTableQr,
  onOpenWifiDialog,
}) => {
  const { token } = useParams<{ token: string }>();
  const navigate = useNavigate();
  const [resolution, setResolution] = useState<TableQrResolution | null>(null);
  const [errorStatus, setErrorStatus] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [joining, setJoining] = useState(false);
  const [enteredSessionOk, setEnteredSessionOk] = useState(false);

  const [nicknameInput, setNicknameInput] = useState(currentNickname);
  const [avatarInput, setAvatarInput] = useState(currentAvatarId);

  useEffect(() => {
    if (currentNickname && nicknameInput === 'Guest') {
      setNicknameInput(currentNickname);
    }
  }, [currentNickname, nicknameInput]);

  useEffect(() => {
    setAvatarInput(currentAvatarId);
  }, [currentAvatarId]);

  useEffect(() => {
    if (!token) return;
    let active = true;
    setError(null);
    setErrorStatus(null);
    setResolution(null);

    apiFetch(`/api/tables/qr/${encodeURIComponent(token)}`)
      .then(async (res) => {
        const data = await res.json();
        if (!active) return;
        if (!res.ok) {
          setErrorStatus(res.status);
          setError(data.error || 'Invalid or expired Table QR code.');
          return;
        }
        setResolution(data as TableQrResolution);
      })
      .catch(() => {
        if (active) {
          setErrorStatus(0);
          setError('Network error resolving Table QR code.');
        }
      });
    return () => {
      active = false;
    };
  }, [token]);

  const handleEnterTable = async () => {
    if (!token || !resolution || joining) return;
    setJoining(true);
    setError(null);
    const joinRes = await onJoinTableQr(token, false);
    if (joinRes.ok) {
      const cleanNick = nicknameInput.trim();
      if (cleanNick && (cleanNick !== currentNickname || avatarInput !== currentAvatarId)) {
        await onSaveProfile(cleanNick, avatarInput);
      }
      setEnteredSessionOk(true);
      setTimeout(() => navigate('/home', { replace: true }), 450);
    } else if (!joinRes.needsConfirmation && joinRes.error) {
      setError(joinRes.error);
    }
    setJoining(false);
  };

  if (bootstrapping) {
    return (
      <div className="mx-auto mt-8 max-w-md rounded-3xl border border-surface-border bg-surface-card p-6 text-center shadow-sm">
        <Loader2 className="mx-auto h-7 w-7 animate-spin text-coral-orange" />
        <h2 className="mt-3 font-display text-lg font-bold text-ink-primary">
          Restoring Your Guest Pass...
        </h2>
        <p className="mt-1 text-xs text-ink-muted">Checking your device identity &amp; table QR</p>
      </div>
    );
  }

  if (error) {
    const heading =
      errorStatus === 410
        ? 'Table QR Expired or Revoked'
        : errorStatus === 404
        ? 'Unrecognized Table QR'
        : 'Table QR Unavailable';

    return (
      <div className="mx-auto mt-6 max-w-md space-y-4 rounded-3xl border border-surface-border bg-surface-card p-6 shadow-sm">
        <div className="flex flex-col items-center text-center">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-coral-tint text-coral-accent">
            <AlertTriangle className="h-6 w-6" />
          </div>
          <h2 className="mt-3 font-display text-lg font-bold text-ink-primary">{heading}</h2>
          <p className="mt-1 text-xs leading-relaxed text-coral-accent">{error}</p>
          <p className="mt-1.5 text-[11px] text-ink-muted">
            Ask your server for the latest tabletop tent card, or scan/paste a valid table QR below.
          </p>
        </div>

        <TableQrScannerPanel
          onDecoded={(raw) => {
            const nextToken = extractQrTokenFromInput(raw);
            if (nextToken) {
              navigate(`/join/${encodeURIComponent(nextToken)}`);
            }
          }}
        />

        <div className="flex justify-center">
          <button
            type="button"
            onClick={() => navigate('/home', { replace: true })}
            className="min-h-[40px] rounded-xl bg-surface-banner-elevated px-4 py-2 text-xs font-bold text-ink-banner hover:bg-coral-orange"
          >
            Return to Home
          </button>
        </div>
      </div>
    );
  }

  if (!resolution) {
    return (
      <div className="mx-auto mt-8 max-w-md rounded-3xl border border-surface-border bg-surface-card p-6 text-center shadow-sm">
        <Loader2 className="mx-auto h-7 w-7 animate-spin text-coral-orange" />
        <h2 className="mt-3 font-display text-lg font-bold text-ink-primary">
          Verifying Table QR...
        </h2>
        <p className="mt-1 text-xs text-ink-muted">Confirming branch, table &amp; live session</p>
      </div>
    );
  }

  const alreadyAtThisTable =
    Boolean(currentTableCode) &&
    currentTableCode === resolution.table.code &&
    Boolean(activeSessionId);

  return (
    <div className="mx-auto mt-4 max-w-md space-y-4 rounded-3xl border border-surface-border bg-surface-card p-5 shadow-xl sm:p-6">
      <div className="rounded-2xl border border-surface-border bg-surface-banner p-4 text-ink-banner">
        <div className="flex items-start justify-between gap-2">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-wide text-coral-orange">
              Step 2 · Table Check-In
            </p>
            <h1 className="font-display text-2xl font-bold">
              {resolution.restaurantName}
            </h1>
            <p className="mt-0.5 flex items-center gap-1 text-xs text-ink-banner-muted">
              <MapPin className="h-3.5 w-3.5 text-fresh-green" />
              <span>
                {resolution.branchName} · {resolution.table.zone}
              </span>
            </p>
          </div>
          <span className="shrink-0 rounded-xl bg-fresh-green px-3 py-1.5 font-display text-sm font-extrabold text-deep-charcoal">
            {resolution.table.code}
          </span>
        </div>

        <div className="mt-3 flex flex-wrap items-center gap-2 text-[11px] text-ink-banner-muted">
          <span className="inline-flex items-center gap-1 rounded-lg bg-white/10 px-2 py-1">
            <Users className="h-3 w-3 text-soft-lavender" />
            {resolution.table.seats} Seats
          </span>
          <span className="inline-flex items-center gap-1 rounded-lg bg-white/10 px-2 py-1">
            <QrCode className="h-3 w-3 text-coral-orange" />
            {resolution.activeSessionId
              ? `Active Session ${resolution.activeSessionId.slice(0, 12)}`
              : 'New Dining Session Ready'}
          </span>
        </div>
      </div>

      {/* Step 1 Wi-Fi reminder — honest about OS camera handling */}
      <div className="flex items-center justify-between gap-3 rounded-2xl border border-fresh-green/35 bg-green-tint px-3.5 py-2.5 text-xs">
        <div className="flex min-w-0 items-center gap-2">
          <Wifi className="h-4 w-4 shrink-0 text-green-accent" />
          <div className="min-w-0">
            <p className="truncate font-bold text-ink-primary">
              Guest Wi-Fi: {resolution.wifiHint?.ssid || 'UrbanFork_Guest_5G'}
            </p>
            <p className="text-[11px] text-ink-muted">
              Need Wi-Fi QR 1 or password again? View credentials anytime.
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={onOpenWifiDialog}
          className="shrink-0 rounded-xl border border-surface-border bg-surface-card px-2.5 py-1.5 text-[11px] font-bold text-ink-primary hover:bg-surface-muted"
        >
          Wi-Fi Info
        </button>
      </div>

      {alreadyAtThisTable && (
        <div className="flex items-center gap-2 rounded-2xl border border-fresh-green/40 bg-green-tint px-3.5 py-2.5 text-xs font-semibold text-green-accent">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>
            You&apos;re already checked into Table {resolution.table.code} with Guest ID{' '}
            <span className="font-mono">{guestId?.slice(0, 10)}</span>.
          </span>
        </div>
      )}

      {enteredSessionOk ? (
        <div className="flex flex-col items-center gap-2 rounded-2xl bg-green-tint p-4 text-center text-green-accent">
          <CheckCircle2 className="h-7 w-7" />
          <p className="font-display text-base font-bold">
            Checked in to Table {resolution.table.code}!
          </p>
          <p className="text-xs">Opening your DineSync table experience...</p>
        </div>
      ) : (
        <div className="space-y-3">
          <div className="flex items-center justify-between rounded-xl bg-surface-muted px-3 py-2 text-[11px] text-ink-secondary">
            <span>
              <strong className="text-ink-primary">Guest Identity:</strong>{' '}
              <span className="font-mono">{guestId ?? 'Created'}</span>
            </span>
            <span className="font-semibold text-green-accent">Saved across refresh</span>
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-ink-primary">
              Your Table Nickname
            </label>
            <input
              type="text"
              value={nicknameInput}
              maxLength={24}
              onChange={(e) => setNicknameInput(e.target.value)}
              placeholder="Enter nickname for table & arcade"
              className="w-full rounded-xl border border-surface-border bg-surface-input px-3 py-2.5 text-sm font-medium text-ink-primary outline-none focus:border-coral-orange"
            />
          </div>

          <div>
            <p className="mb-1.5 text-xs font-semibold text-ink-primary">Choose Your Avatar</p>
            <div className="grid grid-cols-6 gap-1.5">
              {avatars.map((av) => {
                const selected = av.id === avatarInput;
                return (
                  <button
                    key={av.id}
                    type="button"
                    onClick={() => setAvatarInput(av.id)}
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

          <button
            type="button"
            disabled={joining}
            onClick={handleEnterTable}
            className="flex min-h-[46px] w-full items-center justify-center gap-2 rounded-2xl bg-coral-orange px-4 py-3 text-sm font-bold text-white shadow-md transition hover:bg-coral-orange/90 disabled:opacity-60"
          >
            {joining ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Sparkles className="h-4 w-4" />
            )}
            <span>
              {alreadyAtThisTable
                ? `Continue to Table ${resolution.table.code}`
                : `Enter Table ${resolution.table.code} Experience`}
            </span>
          </button>
        </div>
      )}
    </div>
  );
};

const RoomDeepLinkHandler: React.FC<{
  bootstrapping: boolean;
  onJoinRoomCode: (roomCode: string) => Promise<boolean>;
}> = ({ bootstrapping, onJoinRoomCode }) => {
  const { roomCode } = useParams<{ roomCode: string }>();
  const navigate = useNavigate();

  useEffect(() => {
    if (bootstrapping || !roomCode) return;
    onJoinRoomCode(roomCode).then(() => {
      navigate('/arcade', { replace: true });
    });
  }, [bootstrapping, roomCode, onJoinRoomCode, navigate]);

  return (
    <div className="mx-auto mt-8 flex max-w-sm flex-col items-center gap-3 rounded-3xl border border-surface-border bg-surface-card p-6 text-center">
      <Loader2 className="h-6 w-6 animate-spin text-coral-orange" />
      <p className="font-display text-base font-bold text-ink-primary">
        Joining Online Room {roomCode}...
      </p>
    </div>
  );
};

export default App;
