import { useCallback, useEffect, useRef, useState } from 'react';
import { io, type Socket } from 'socket.io-client';
import {
  Achievement,
  ActiveGameRoom,
  ActiveGameSession,
  AiUiState,
  AppRole,
  BackendStaffRole,
  CartItem,
  CustomerTab,
  DiningFeedback,
  DiningSessionInfo,
  DinePointsReward,
  GameCategory,
  GameDefinition,
  GameResultSummary,
  IngredientIntelligenceResult,
  IntegrationType,
  MenuCategory,
  MenuItem,
  OnlineRoomView,
  OrderStatus,
  OwnerQrManagementData,
  PaymentRecord,
  PaymentSplitMode,
  PendingTableSwitch,
  PlayHistoryEntry,
  PlayMode,
  ReservationRecord,
  ReservationStatus,
  RestaurantTable,
  ServiceRequest,
  ServiceRequestType,
  SessionMember,
  StaffAuthStatus,
  TableClashStanding,
  TableOrder,
  TableStatus,
  ThemePreference,
  TriviaQuestion,
  WifiInfo,
} from '../types/dinesync';
import {
  gameRegistry,
  initialAchievements,
  initialRewards,
  initialTables,
  initialTriviaQuestions,
  menuItems as seedMenuItems,
  tableClashStandings as seedStandings,
} from '../data/urbanForkSeedData';
import type { WifiConfig } from '../utils/wifiQr';
import {
  applyThemeToDocument,
  getStoredThemePreference,
  getSystemPrefersDark,
  type ResolvedTheme,
  setStoredThemePreference,
} from '../utils/theme';
import { apiFetch, getSocketEndpoint } from '../utils/apiClient';

const GUEST_STORAGE_KEY = 'dinesync_guest_identity_v1';

interface StoredGuestLocal {
  guestSecret?: string;
  bannerDismissed?: boolean;
}

function loadGuestLocal(): StoredGuestLocal {
  try {
    const raw = localStorage.getItem(GUEST_STORAGE_KEY);
    return raw ? (JSON.parse(raw) as StoredGuestLocal) : {};
  } catch {
    return {};
  }
}

function saveGuestLocal(data: StoredGuestLocal) {
  try {
    localStorage.setItem(GUEST_STORAGE_KEY, JSON.stringify(data));
  } catch {
    // ignore storage errors
  }
}

export function extractQrTokenFromInput(rawInput: string): string {
  const trimmed = rawInput.trim();
  if (!trimmed) return '';
  try {
    if (trimmed.startsWith('http://') || trimmed.startsWith('https://')) {
      const url = new URL(trimmed);
      const match = url.pathname.match(/\/join\/([^/?#]+)/i);
      if (match?.[1]) return decodeURIComponent(match[1]);
    }
  } catch {
    // ignore URL parse error
  }
  const pathMatch = trimmed.match(/\/join\/([^/?#]+)/i);
  if (pathMatch?.[1]) return decodeURIComponent(pathMatch[1]);
  return trimmed;
}

export interface DineSyncUiState {
  bootstrapping: boolean;
  currentRole: AppRole;
  currentTab: CustomerTab;
  guestId: string | null;
  guestSecret: string | null;
  tableId: string | null;
  tableCode: string;
  diningSession: DiningSessionInfo | null;
  sessionMembers: SessionMember[];
  pendingTableSwitch: PendingTableSwitch | null;
  qrJoinError: string | null;
  showQrWelcomeBanner: boolean;
  nickname: string;
  avatarId: string;
  dinePoints: number;
  wins: number;
  matchesPlayed: number;
  favoriteGameIds: Set<string>;
  favoriteDishIds: Set<string>;
  recentlyPlayedIds: string[];
  playHistory: PlayHistoryEntry[];
  games: GameDefinition[];
  activeRooms: ActiveGameRoom[];
  activeOnlineRoom: OnlineRoomView | null;
  tableClashStandings: TableClashStanding[];
  achievements: Achievement[];
  rewards: DinePointsReward[];
  triviaQuestions: TriviaQuestion[];
  loungeReactionsLog: string[];
  blockedDemoIds: Set<string>;
  arcadeSearch: string;
  selectedGameCategory: GameCategory;
  selectedModeFilter: PlayMode | null;
  activeGameSession: ActiveGameSession | null;
  lastGameResult: GameResultSummary | null;
  menuItems: MenuItem[];
  menuSearch: string;
  selectedMenuCategory: MenuCategory;
  vegOnlyFilter: boolean;
  favoritesOnlyFilter: boolean;
  cartItems: CartItem[];
  cartOwnerTag: string;
  orders: TableOrder[];
  tables: RestaurantTable[];
  serviceRequests: ServiceRequest[];
  payments: PaymentRecord[];
  reservations: ReservationRecord[];
  indicativeWaitMinutes: number;
  feedbackList: DiningFeedback[];
  wifiInfo: WifiInfo | null;
  staffAuthStatus: StaffAuthStatus | null;
  staffToken: string | null;
  staffRole: BackendStaffRole | null;
  ownerQrData: OwnerQrManagementData | null;
  ingredientAiState: AiUiState<IngredientIntelligenceResult>;
  ownerCoachAiState: AiUiState<string>;
  placingOrder: boolean;
  bannerToast: string | null;
  socketConnected: boolean;
  themePreference: ThemePreference;
  resolvedTheme: ResolvedTheme;
}

export function useDineSyncStore(initialIsJoinRoute = false) {
  const localCache = loadGuestLocal();
  const initialThemePref = getStoredThemePreference();
  const initialResolvedTheme = applyThemeToDocument(initialThemePref, getSystemPrefersDark());

  const [state, setState] = useState<DineSyncUiState>(() => ({
    bootstrapping: true,
    currentRole: AppRole.CUSTOMER,
    currentTab: CustomerTab.HOME,
    guestId: null,
    guestSecret: localCache.guestSecret ?? null,
    tableId: null,
    tableCode: 'T-04',
    diningSession: null,
    sessionMembers: [],
    pendingTableSwitch: null,
    qrJoinError: null,
    showQrWelcomeBanner: !localCache.bannerDismissed,
    nickname: 'Guest',
    avatarId: 'fox',
    dinePoints: 240,
    wins: 0,
    matchesPlayed: 0,
    favoriteGameIds: new Set(['connect_four', 'guess_the_price', 'food_trivia']),
    favoriteDishIds: new Set(),
    recentlyPlayedIds: [],
    playHistory: [],
    games: gameRegistry,
    activeRooms: [],
    activeOnlineRoom: null,
    tableClashStandings: seedStandings,
    achievements: initialAchievements,
    rewards: initialRewards,
    triviaQuestions: initialTriviaQuestions,
    loungeReactionsLog: [],
    blockedDemoIds: new Set(),
    arcadeSearch: '',
    selectedGameCategory: GameCategory.ALL,
    selectedModeFilter: null,
    activeGameSession: null,
    lastGameResult: null,
    menuItems: seedMenuItems,
    menuSearch: '',
    selectedMenuCategory: MenuCategory.ALL,
    vegOnlyFilter: false,
    favoritesOnlyFilter: false,
    cartItems: [],
    cartOwnerTag: 'You',
    orders: [],
    tables: initialTables,
    serviceRequests: [],
    payments: [],
    reservations: [],
    indicativeWaitMinutes: 14,
    feedbackList: [],
    wifiInfo: null,
    staffAuthStatus: null,
    staffToken: null,
    staffRole: null,
    ownerQrData: null,
    ingredientAiState: { status: 'idle' },
    ownerCoachAiState: { status: 'idle' },
    placingOrder: false,
    bannerToast: null,
    socketConnected: false,
    themePreference: initialThemePref,
    resolvedTheme: initialResolvedTheme,
  }));

  const socketRef = useRef<Socket | null>(null);
  const stateRef = useRef(state);
  stateRef.current = state;
  const orderInFlightRef = useRef(false);

  useEffect(() => {
    const resolved = applyThemeToDocument(state.themePreference, getSystemPrefersDark());
    if (resolved !== state.resolvedTheme) {
      setState((s) => ({ ...s, resolvedTheme: resolved }));
    }
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const listener = (e: MediaQueryListEvent) => {
      if (stateRef.current.themePreference === 'system') {
        const nextResolved = applyThemeToDocument('system', e.matches);
        setState((s) => ({ ...s, resolvedTheme: nextResolved }));
      }
    };
    mq.addEventListener('change', listener);
    return () => mq.removeEventListener('change', listener);
  }, [state.themePreference, state.resolvedTheme]);

  const setThemePreference = useCallback((pref: ThemePreference) => {
    setStoredThemePreference(pref);
    const resolved = applyThemeToDocument(pref, getSystemPrefersDark());
    setState((s) => ({ ...s, themePreference: pref, resolvedTheme: resolved }));
  }, []);

  const applyServerSnapshot = useCallback(
    (guest: any, sessionState: any, activeRoom?: OnlineRoomView | null) => {
      setState((prev) => {
        const unlockedSet = new Set<string>(guest?.unlockedAchievements ?? ['first_victory']);
        const claimedSet = new Set<string>(guest?.claimedRewardIds ?? []);
        const tableCode = guest?.tableCode || sessionState?.diningSession?.table_code || prev.tableCode;
        const nextGames = (sessionState?.games ?? prev.games) as GameDefinition[];

        let nextOnlineRoom = prev.activeOnlineRoom;
        let nextGameSession = prev.activeGameSession;
        if (activeRoom !== undefined) {
          nextOnlineRoom = activeRoom;
          if (activeRoom && !prev.activeGameSession) {
            const matched = nextGames.find((g) => g.id === activeRoom.gameId);
            if (matched) {
              nextGameSession = {
                game: matched,
                mode: (activeRoom.mode as PlayMode) || PlayMode.TABLE_ROOM,
                roomCode: activeRoom.roomCode,
                instanceKey: Date.now(),
              };
            }
          }
        }

        return {
          ...prev,
          bootstrapping: false,
          guestId: guest?.guestId ?? prev.guestId,
          guestSecret: guest?.guestSecret ?? prev.guestSecret,
          tableId: guest?.tableId ?? prev.tableId,
          tableCode,
          diningSession: sessionState?.diningSession ?? null,
          sessionMembers: sessionState?.sessionMembers ?? [],
          nickname: guest?.nickname ?? prev.nickname,
          avatarId: guest?.avatarId ?? prev.avatarId,
          dinePoints: guest?.dinePoints ?? prev.dinePoints,
          wins: guest?.wins ?? prev.wins,
          matchesPlayed: guest?.matchesPlayed ?? prev.matchesPlayed,
          favoriteGameIds: new Set(guest?.favoriteGameIds ?? Array.from(prev.favoriteGameIds)),
          favoriteDishIds: new Set(guest?.favoriteDishIds ?? Array.from(prev.favoriteDishIds)),
          achievements: initialAchievements.map((a) => ({ ...a, unlocked: unlockedSet.has(a.id) })),
          rewards: initialRewards.map((r) => ({ ...r, claimed: claimedSet.has(r.id) })),
          playHistory: guest?.playHistory ?? prev.playHistory,
          menuItems: sessionState?.menuItems ?? prev.menuItems,
          games: nextGames,
          triviaQuestions: sessionState?.triviaQuestions ?? prev.triviaQuestions,
          tables: sessionState?.tables ?? prev.tables,
          cartItems: sessionState?.cartItems ?? [],
          orders: sessionState?.orders ?? [],
          serviceRequests: sessionState?.serviceRequests ?? [],
          payments: sessionState?.payments ?? [],
          reservations: sessionState?.reservations ?? prev.reservations,
          indicativeWaitMinutes:
            typeof sessionState?.indicativeWaitMinutes === 'number'
              ? sessionState.indicativeWaitMinutes
              : prev.indicativeWaitMinutes,
          activeRooms: sessionState?.activeRooms ?? prev.activeRooms,
          activeOnlineRoom: nextOnlineRoom,
          activeGameSession: nextGameSession,
          tableClashStandings: sessionState?.tableClashStandings ?? prev.tableClashStandings,
          loungeReactionsLog: sessionState?.loungeReactionsLog ?? prev.loungeReactionsLog,
        };
      });
    },
    []
  );

  const refreshGuestSession = useCallback(async () => {
    const secret = stateRef.current.guestSecret || loadGuestLocal().guestSecret;
    if (!secret) return;
    const res = await apiFetch('/api/state/session', {
      headers: { 'X-Guest-Token': secret },
    });
    if (res.ok) {
      const data = await res.json();
      applyServerSnapshot(data.guest, data.sessionState, data.activeRoom ?? undefined);
    }
  }, [applyServerSnapshot]);

  const refreshWifi = useCallback(async () => {
    try {
      const res = await apiFetch('/api/wifi');
      if (res.ok) {
        const wifi = (await res.json()) as WifiInfo;
        setState((s) => ({ ...s, wifiInfo: wifi }));
      }
    } catch {
      // ignore network error
    }
  }, []);

  const refreshStaffAuthStatus = useCallback(async (tokenOverride?: string | null) => {
    try {
      const tok = tokenOverride !== undefined ? tokenOverride : stateRef.current.staffToken;
      const res = await apiFetch('/api/auth/staff/status', {
        headers: tok ? { Authorization: `Bearer ${tok}` } : {},
      });
      if (res.ok) {
        const status = (await res.json()) as StaffAuthStatus;
        setState((s) => ({
          ...s,
          staffAuthStatus: status,
          staffRole: status.authenticatedRole,
          staffToken: status.authenticatedRole ? s.staffToken : null,
        }));
      }
    } catch {
      // ignore
    }
  }, []);

  const refreshOpsSnapshot = useCallback(async (tokenOverride?: string) => {
    const tok = tokenOverride ?? stateRef.current.staffToken;
    if (!tok) return;
    const res = await apiFetch('/api/ops/snapshot', {
      headers: { Authorization: `Bearer ${tok}` },
    });
    if (res.ok) {
      const ops = await res.json();
      setState((s) => ({
        ...s,
        orders: ops.orders,
        tables: ops.tables,
        serviceRequests: ops.serviceRequests,
        payments: ops.payments,
        reservations: ops.reservations ?? s.reservations,
        menuItems: ops.menuItems ?? s.menuItems,
        indicativeWaitMinutes:
          typeof ops.indicativeWaitMinutes === 'number'
            ? ops.indicativeWaitMinutes
            : s.indicativeWaitMinutes,
      }));
    }
  }, []);

  const fetchOwnerQrManagement = useCallback(async (tokenOverride?: string) => {
    const tok = tokenOverride ?? stateRef.current.staffToken;
    if (!tok) return;
    const res = await apiFetch('/api/ops/owner/qr-management', {
      headers: { Authorization: `Bearer ${tok}` },
    });
    if (res.ok) {
      const data = (await res.json()) as OwnerQrManagementData;
      setState((s) => ({ ...s, ownerQrData: data }));
    }
  }, []);

  // Initial bootstrap + Socket.IO connection
  useEffect(() => {
    let active = true;

    async function init() {
      const saved = loadGuestLocal();
      const res = await apiFetch('/api/guests/bootstrap', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(saved.guestSecret ? { 'X-Guest-Token': saved.guestSecret } : {}),
        },
        body: JSON.stringify({
          guestSecret: saved.guestSecret,
          autoJoinDefault: !initialIsJoinRoute,
        }),
      });
      if (res.ok && active) {
        const data = await res.json();
        saveGuestLocal({
          guestSecret: data.guest.guestSecret,
          bannerDismissed: saved.bannerDismissed,
        });
        applyServerSnapshot(data.guest, data.sessionState, data.activeRoom ?? null);

        const socket = io(getSocketEndpoint(), {
          auth: { guestSecret: data.guest.guestSecret },
        });
        socketRef.current = socket;

        socket.on('connect', () => {
          setState((s) => ({ ...s, socketConnected: true }));
          if (stateRef.current.guestSecret) {
            socket.emit('session:subscribe', { guestSecret: stateRef.current.guestSecret });
          }
          if (stateRef.current.staffToken) {
            socket.emit('ops:subscribe', { staffToken: stateRef.current.staffToken });
          }
          if (stateRef.current.activeOnlineRoom?.roomCode) {
            socket.emit('room:join', {
              roomCode: stateRef.current.activeOnlineRoom.roomCode,
              guestSecret: stateRef.current.guestSecret,
            });
          }
        });

        socket.on('disconnect', () => {
          setState((s) => ({ ...s, socketConnected: false }));
        });

        socket.on('session:updated', (sessionState: any) => {
          setState((prev) => ({
            ...prev,
            diningSession: sessionState?.diningSession ?? prev.diningSession,
            sessionMembers: sessionState?.sessionMembers ?? prev.sessionMembers,
            menuItems: sessionState?.menuItems ?? prev.menuItems,
            games: sessionState?.games ?? prev.games,
            triviaQuestions: sessionState?.triviaQuestions ?? prev.triviaQuestions,
            tables: sessionState?.tables ?? prev.tables,
            cartItems: sessionState?.cartItems ?? prev.cartItems,
            orders: sessionState?.orders ?? prev.orders,
            serviceRequests: sessionState?.serviceRequests ?? prev.serviceRequests,
            payments: sessionState?.payments ?? prev.payments,
            reservations: sessionState?.reservations ?? prev.reservations,
            indicativeWaitMinutes:
              typeof sessionState?.indicativeWaitMinutes === 'number'
                ? sessionState.indicativeWaitMinutes
                : prev.indicativeWaitMinutes,
            activeRooms: sessionState?.activeRooms ?? prev.activeRooms,
            tableClashStandings: sessionState?.tableClashStandings ?? prev.tableClashStandings,
            loungeReactionsLog: sessionState?.loungeReactionsLog ?? prev.loungeReactionsLog,
          }));
        });

        socket.on('ops:updated', (ops: any) => {
          if (!stateRef.current.staffToken) return;
          setState((prev) => ({
            ...prev,
            orders: ops.orders ?? prev.orders,
            tables: ops.tables ?? prev.tables,
            serviceRequests: ops.serviceRequests ?? prev.serviceRequests,
            payments: ops.payments ?? prev.payments,
            reservations: ops.reservations ?? prev.reservations,
            menuItems: ops.menuItems ?? prev.menuItems,
            indicativeWaitMinutes:
              typeof ops.indicativeWaitMinutes === 'number'
                ? ops.indicativeWaitMinutes
                : prev.indicativeWaitMinutes,
          }));
        });

        socket.on('rooms:updated', async () => {
          const sec = stateRef.current.guestSecret;
          const r = await apiFetch('/api/rooms', {
            headers: sec ? { 'X-Guest-Token': sec } : {},
          });
          if (r.ok) {
            const payload = await r.json();
            setState((prev) => ({ ...prev, activeRooms: payload.rooms }));
          }
        });

        socket.on('room:state', (roomView: OnlineRoomView) => {
          setState((prev) => {
            let lastGameResult = prev.lastGameResult;
            if (roomView.status === 'FINISHED' && roomView.mySeatIndex !== null) {
              const st = roomView.state;
              const isDraw = Boolean(st?.isDraw);
              const didWin = !isDraw && st?.winnerSeat === roomView.mySeatIndex;
              const gameDef = prev.games.find((g) => g.id === roomView.gameId);
              const pts = didWin
                ? gameDef?.dinePointsReward ?? 45
                : Math.max(10, Math.floor((gameDef?.dinePointsReward ?? 45) / 3));
              const myEntry = roomView.scoreboard?.find(
                (e) => e.seatIndex === roomView.mySeatIndex
              );
              const topEntry = roomView.scoreboard?.[0];
              lastGameResult = {
                gameId: roomView.gameId,
                gameTitle: roomView.gameTitle,
                mode: (roomView.mode as PlayMode) || PlayMode.TABLE_ROOM,
                outcomeLabel: isDraw
                  ? 'Draw Match!'
                  : didWin
                  ? 'Victory!'
                  : topEntry
                  ? `${topEntry.nickname} Won`
                  : 'Match Complete',
                didWin,
                score: myEntry?.score ?? (didWin ? 150 : isDraw ? 80 : 50),
                dinePointsEarned: pts,
                detailNote: `Server-verified multiplayer match (${roomView.roomCode})`,
              };
            }
            return {
              ...prev,
              activeOnlineRoom: roomView,
              lastGameResult:
                roomView.status === 'PLAYING' ||
                roomView.status === 'WAITING' ||
                roomView.status === 'STARTING'
                  ? null
                  : lastGameResult,
            };
          });
          if (roomView.status === 'FINISHED') {
            refreshGuestSession();
          }
        });

        socket.on('room:error', (payload: { error?: string }) => {
          if (payload?.error) {
            setState((prev) => ({ ...prev, bannerToast: payload.error! }));
          }
        });

        socket.on('guest:points_updated', (payload: { guestId?: string }) => {
          if (payload?.guestId && payload.guestId === stateRef.current.guestId) {
            refreshGuestSession();
          }
        });

        socket.on('catalog:updated', () => {
          refreshGuestSession();
        });

        socket.on('lounge:updated', () => {
          refreshGuestSession();
        });

        socket.on('wifi:updated', () => {
          refreshWifi();
        });
      }

      refreshWifi();
      refreshStaffAuthStatus(null);
    }

    init();

    return () => {
      active = false;
      socketRef.current?.disconnect();
      socketRef.current = null;
    };
  }, [applyServerSnapshot, initialIsJoinRoute, refreshGuestSession, refreshStaffAuthStatus, refreshWifi]);

  const clearToast = useCallback(() => {
    setState((s) => ({ ...s, bannerToast: null }));
  }, []);

  const dismissQrWelcome = useCallback(() => {
    const cached = loadGuestLocal();
    saveGuestLocal({ ...cached, bannerDismissed: true });
    setState((s) => ({ ...s, showQrWelcomeBanner: false }));
  }, []);

  const setRoleState = useCallback((role: AppRole) => {
    setState((s) => ({ ...s, currentRole: role, activeGameSession: null, lastGameResult: null }));
  }, []);

  const setTabState = useCallback((tab: CustomerTab) => {
    setState((s) => ({
      ...s,
      currentRole: AppRole.CUSTOMER,
      currentTab: tab,
      activeGameSession: null,
      lastGameResult: null,
    }));
  }, []);

  const joinTableByQrToken = useCallback(
    async (
      rawInput: string,
      confirmSwitch = false
    ): Promise<{ ok: boolean; needsConfirmation?: boolean; tableCode?: string; error?: string }> => {
      const qrToken = extractQrTokenFromInput(rawInput);
      if (!qrToken) {
        return { ok: false, error: 'Please enter or scan a valid table QR code.' };
      }

      // Ensure guest exists first
      let secret = stateRef.current.guestSecret || loadGuestLocal().guestSecret;
      if (!secret) {
        const bootRes = await apiFetch('/api/guests/bootstrap', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ autoJoinDefault: false }),
        });
        if (!bootRes.ok) return { ok: false, error: 'Failed to initialize guest session.' };
        const bootData = await bootRes.json();
        secret = bootData.guest.guestSecret;
        saveGuestLocal({ ...loadGuestLocal(), guestSecret: secret });
      }

      const res = await apiFetch('/api/sessions/join', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Guest-Token': secret!,
        },
        body: JSON.stringify({ qrToken, confirmSwitch }),
      });

      const payload = await res.json();
      if (res.status === 409 && payload.requiresSwitchConfirmation) {
        setState((s) => ({
          ...s,
          pendingTableSwitch: {
            qrToken,
            currentTableCode: payload.currentTableCode,
            targetTableCode: payload.targetTableCode,
          },
        }));
        return { ok: false, needsConfirmation: true, error: payload.error };
      }

      if (!res.ok) {
        setState((s) => ({ ...s, qrJoinError: payload.error || 'Could not join table.', bannerToast: payload.error || 'Could not join table.' }));
        return { ok: false, error: payload.error };
      }

      setState((s) => ({
        ...s,
        pendingTableSwitch: null,
        qrJoinError: null,
        bannerToast: `Checked in to Table ${payload.guest.tableCode} (Session active)`,
      }));
      applyServerSnapshot(payload.guest, payload.sessionState);
      socketRef.current?.emit('session:subscribe', { guestSecret: payload.guest.guestSecret });
      return { ok: true, tableCode: payload.guest.tableCode };
    },
    [applyServerSnapshot]
  );

  const cancelPendingTableSwitch = useCallback(() => {
    setState((s) => ({ ...s, pendingTableSwitch: null }));
  }, []);

  const updateGuestProfile = useCallback(async (nickname: string, avatarId: string) => {
    const cleanName = nickname.trim().slice(0, 24) || 'Diner';
    const secret = stateRef.current.guestSecret;
    if (!secret) return;
    const res = await apiFetch('/api/guests/me', {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        'X-Guest-Token': secret,
      },
      body: JSON.stringify({ nickname: cleanName, avatarId }),
    });
    if (res.ok) {
      const data = await res.json();
      setState((s) => ({
        ...s,
        nickname: data.guest.nickname,
        avatarId: data.guest.avatarId,
        bannerToast: `Profile updated for Table ${s.tableCode}`,
      }));
    }
  }, []);

  const updateArcadeFilters = useCallback(
    (search?: string, category?: GameCategory, mode?: PlayMode | null) => {
      setState((s) => ({
        ...s,
        arcadeSearch: search !== undefined ? search : s.arcadeSearch,
        selectedGameCategory: category !== undefined ? category : s.selectedGameCategory,
        selectedModeFilter: mode !== undefined ? mode : s.selectedModeFilter,
      }));
    },
    []
  );

  const toggleFavoriteGame = useCallback(async (gameId: string) => {
    const updated = new Set(stateRef.current.favoriteGameIds);
    if (updated.has(gameId)) updated.delete(gameId);
    else updated.add(gameId);

    setState((s) => ({ ...s, favoriteGameIds: updated }));
    if (stateRef.current.guestSecret) {
      await apiFetch('/api/guests/me', {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          'X-Guest-Token': stateRef.current.guestSecret,
        },
        body: JSON.stringify({ favoriteGameIds: Array.from(updated) }),
      });
    }
  }, []);

  const launchGame = useCallback((game: GameDefinition, mode: PlayMode, roomCode?: string) => {
    setState((s) => {
      const recent = [game.id, ...s.recentlyPlayedIds.filter((id) => id !== game.id)].slice(0, 6);
      return {
        ...s,
        currentRole: AppRole.CUSTOMER,
        currentTab: CustomerTab.PLAY,
        recentlyPlayedIds: recent,
        activeGameSession: { game, mode, roomCode, instanceKey: Date.now() },
        lastGameResult: null,
      };
    });
  }, []);

  const surpriseMe = useCallback(() => {
    setState((s) => {
      const candidates = s.games.filter(
        (g) =>
          g.isEnabled &&
          g.integrationType === IntegrationType.NATIVE_HOSTED &&
          (s.selectedModeFilter === null || g.supportedModes.includes(s.selectedModeFilter))
      );
      if (candidates.length === 0) return s;
      const pick = candidates[Math.floor(Math.random() * candidates.length)];
      const mode = PlayMode.SOLO;
      const recent = [pick.id, ...s.recentlyPlayedIds.filter((id) => id !== pick.id)].slice(0, 6);
      return {
        ...s,
        currentRole: AppRole.CUSTOMER,
        currentTab: CustomerTab.PLAY,
        recentlyPlayedIds: recent,
        activeGameSession: { game: pick, mode, instanceKey: Date.now() },
        lastGameResult: null,
      };
    });
  }, []);

  const createOnlineRoom = useCallback(
    async (
      game: GameDefinition,
      mode: PlayMode,
      visibility: 'TABLE' | 'CROSS_TABLE' = mode === PlayMode.CROSS_TABLE ? 'CROSS_TABLE' : 'TABLE'
    ): Promise<string | null> => {
      const secret = stateRef.current.guestSecret;
      if (!secret) return null;

      const res = await apiFetch('/api/rooms', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Guest-Token': secret,
        },
        body: JSON.stringify({ gameId: game.id, mode, visibility }),
      });
      const payload = await res.json();
      if (!res.ok) {
        setState((s) => ({ ...s, bannerToast: payload.error || 'Could not create online room.' }));
        return null;
      }

      const room = payload.room as OnlineRoomView;
      socketRef.current?.emit('room:join', { roomCode: room.roomCode, guestSecret: secret });
      setState((s) => ({
        ...s,
        currentRole: AppRole.CUSTOMER,
        currentTab: CustomerTab.PLAY,
        activeOnlineRoom: room,
        activeGameSession: { game, mode, roomCode: room.roomCode, instanceKey: Date.now() },
        lastGameResult: null,
        bannerToast: `Lobby ${room.roomCode} created! Share invite link or QR with tablemates.`,
      }));
      return room.roomCode;
    },
    []
  );

  const joinOnlineRoomByCode = useCallback(
    async (roomCode: string): Promise<boolean> => {
      const code = roomCode.trim().toUpperCase();
      if (!code) return false;
      const secret = stateRef.current.guestSecret || loadGuestLocal().guestSecret;
      if (!secret) return false;

      const res = await apiFetch(`/api/rooms/${encodeURIComponent(code)}/join`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Guest-Token': secret,
        },
      });
      const payload = await res.json();
      if (!res.ok) {
        setState((s) => ({ ...s, bannerToast: payload.error || 'Could not join room.' }));
        return false;
      }

      const room = payload.room as OnlineRoomView;
      const game = stateRef.current.games.find((g) => g.id === room.gameId);
      if (!game) return false;

      socketRef.current?.emit('room:join', { roomCode: room.roomCode, guestSecret: secret });
      setState((s) => ({
        ...s,
        currentRole: AppRole.CUSTOMER,
        currentTab: CustomerTab.PLAY,
        activeOnlineRoom: room,
        activeGameSession: {
          game,
          mode: (room.mode as PlayMode) || PlayMode.TABLE_ROOM,
          roomCode: room.roomCode,
          instanceKey: Date.now(),
        },
        lastGameResult: null,
      }));
      return true;
    },
    []
  );

  const toggleOnlineRoomReady = useCallback(async () => {
    const room = stateRef.current.activeOnlineRoom;
    const secret = stateRef.current.guestSecret;
    if (!room || !secret) return;
    if (socketRef.current?.connected) {
      socketRef.current.emit('room:ready', { roomCode: room.roomCode });
      return;
    }
    const res = await apiFetch(`/api/rooms/${encodeURIComponent(room.roomCode)}/ready`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Guest-Token': secret },
      body: JSON.stringify({}),
    });
    if (res.ok) {
      const payload = await res.json();
      setState((s) => ({ ...s, activeOnlineRoom: payload.room }));
    }
  }, []);

  const startOnlineRoom = useCallback(async () => {
    const room = stateRef.current.activeOnlineRoom;
    const secret = stateRef.current.guestSecret;
    if (!room || !secret) return;
    if (socketRef.current?.connected) {
      socketRef.current.emit('room:start', { roomCode: room.roomCode, countdownMs: 3000 });
      return;
    }
    const res = await apiFetch(`/api/rooms/${encodeURIComponent(room.roomCode)}/start`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Guest-Token': secret },
      body: JSON.stringify({ countdownMs: 3000 }),
    });
    const payload = await res.json();
    if (!res.ok) {
      setState((s) => ({ ...s, bannerToast: payload.error || 'Could not start game.' }));
      return;
    }
    setState((s) => ({ ...s, activeOnlineRoom: payload.room }));
  }, []);

  const sendOnlineMove = useCallback(
    (payload: {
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
    }) => {
      const room = stateRef.current.activeOnlineRoom;
      if (!room || !socketRef.current) return;
      socketRef.current.emit('room:move', {
        roomCode: room.roomCode,
        expectedVersion: room.version,
        ...payload,
      });
    },
    []
  );

  const requestOnlineRematch = useCallback(() => {
    const room = stateRef.current.activeOnlineRoom;
    if (!room || !socketRef.current) return;
    socketRef.current.emit('room:rematch', { roomCode: room.roomCode });
  }, []);

  const leaveOnlineRoom = useCallback(async () => {
    const room = stateRef.current.activeOnlineRoom;
    if (!room) return;
    socketRef.current?.emit('room:leave', { roomCode: room.roomCode });
    if (stateRef.current.guestSecret) {
      await apiFetch(`/api/rooms/${encodeURIComponent(room.roomCode)}/leave`, {
        method: 'POST',
        headers: { 'X-Guest-Token': stateRef.current.guestSecret },
      });
    }
    setState((s) => ({ ...s, activeOnlineRoom: null, activeGameSession: null, lastGameResult: null }));
  }, []);

  const completeActiveGame = useCallback(
    async (
      score: number,
      didWin: boolean,
      outcomeLabel: string,
      detailNote: string,
      extraAchievementId?: string
    ) => {
      const session = stateRef.current.activeGameSession;
      if (!session || !stateRef.current.guestSecret) return;

      const res = await apiFetch('/api/games/solo-complete', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Guest-Token': stateRef.current.guestSecret,
        },
        body: JSON.stringify({
          gameId: session.game.id,
          modeLabel: session.mode,
          score,
          didWin,
          clientMatchId: `${session.game.id}_${session.instanceKey}`,
          extraAchievementId,
        }),
      });

      if (res.ok) {
        const payload = await res.json();
        const unlockedSet = new Set<string>(payload.guest.unlockedAchievements ?? []);
        setState((s) => ({
          ...s,
          dinePoints: payload.guest.dinePoints,
          wins: payload.guest.wins,
          matchesPlayed: payload.guest.matchesPlayed,
          playHistory: payload.guest.playHistory,
          achievements: initialAchievements.map((a) => ({ ...a, unlocked: unlockedSet.has(a.id) })),
          lastGameResult: {
            gameId: session.game.id,
            gameTitle: session.game.title,
            mode: session.mode,
            outcomeLabel,
            didWin,
            score,
            dinePointsEarned: payload.dinePointsEarned,
            unlockedAchievementTitle: payload.unlockedAchievementTitle,
            detailNote,
          },
        }));
      }
    },
    []
  );

  const replayActiveGame = useCallback(() => {
    if (stateRef.current.activeOnlineRoom) {
      requestOnlineRematch();
      return;
    }
    setState((s) => {
      if (!s.activeGameSession) return s;
      return {
        ...s,
        lastGameResult: null,
        activeGameSession: { ...s.activeGameSession, instanceKey: Date.now() },
      };
    });
  }, [requestOnlineRematch]);

  const exitGameToArcade = useCallback(() => {
    if (stateRef.current.activeOnlineRoom) {
      leaveOnlineRoom();
      return;
    }
    setState((s) => ({ ...s, activeGameSession: null, lastGameResult: null }));
  }, [leaveOnlineRoom]);

  const sendLoungeReaction = useCallback(async (reaction: string) => {
    if (!stateRef.current.guestSecret) return;
    await apiFetch('/api/lounge/reactions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Guest-Token': stateRef.current.guestSecret,
      },
      body: JSON.stringify({ reaction }),
    });
  }, []);

  const toggleBlockDemoPlayer = useCallback((playerId: string) => {
    setState((s) => {
      const updated = new Set(s.blockedDemoIds);
      const isNowBlocked = !updated.has(playerId);
      if (isNowBlocked) updated.add(playerId);
      else updated.delete(playerId);
      return {
        ...s,
        blockedDemoIds: updated,
        bannerToast: isNowBlocked ? 'Player muted in Social Lounge' : 'Player unmuted',
      };
    });
  }, []);

  const claimReward = useCallback(async (rewardId: string) => {
    if (!stateRef.current.guestSecret) return;
    const res = await apiFetch('/api/rewards/claim', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Guest-Token': stateRef.current.guestSecret,
      },
      body: JSON.stringify({ rewardId }),
    });
    const payload = await res.json();
    if (!res.ok) {
      setState((s) => ({ ...s, bannerToast: payload.error || 'Cannot claim reward.' }));
      return;
    }
    const claimedSet = new Set<string>(payload.guest.claimedRewardIds ?? []);
    setState((s) => ({
      ...s,
      dinePoints: payload.guest.dinePoints,
      rewards: initialRewards.map((r) => ({ ...r, claimed: claimedSet.has(r.id) })),
      bannerToast: `Redeemed '${payload.reward.title}'! Show waiter at Table ${s.tableCode}.`,
    }));
  }, []);

  const updateMenuFilters = useCallback(
    (search?: string, category?: MenuCategory, vegOnly?: boolean, favoritesOnly?: boolean) => {
      setState((s) => ({
        ...s,
        menuSearch: search !== undefined ? search : s.menuSearch,
        selectedMenuCategory: category !== undefined ? category : s.selectedMenuCategory,
        vegOnlyFilter: vegOnly !== undefined ? vegOnly : s.vegOnlyFilter,
        favoritesOnlyFilter: favoritesOnly !== undefined ? favoritesOnly : s.favoritesOnlyFilter,
      }));
    },
    []
  );

  const toggleFavoriteDish = useCallback(async (dishId: string) => {
    const updated = new Set(stateRef.current.favoriteDishIds);
    if (updated.has(dishId)) updated.delete(dishId);
    else updated.add(dishId);

    setState((s) => ({ ...s, favoriteDishIds: updated }));
    if (stateRef.current.guestSecret) {
      await apiFetch('/api/guests/me', {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          'X-Guest-Token': stateRef.current.guestSecret,
        },
        body: JSON.stringify({ favoriteDishIds: Array.from(updated) }),
      });
    }
  }, []);

  const setCartOwnerTag = useCallback((owner: string) => {
    setState((s) => ({ ...s, cartOwnerTag: owner }));
  }, []);

  const addToCart = useCallback(async (item: MenuItem, customNote = '') => {
    const secret = stateRef.current.guestSecret;
    if (!secret) return;
    const ownerName =
      stateRef.current.cartOwnerTag === 'You'
        ? stateRef.current.nickname
        : stateRef.current.cartOwnerTag;

    const res = await apiFetch('/api/cart/items', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Guest-Token': secret,
      },
      body: JSON.stringify({
        menuItemId: item.id,
        customizationNote: customNote,
        ownerName,
      }),
    });
    const payload = await res.json();
    if (!res.ok) {
      setState((s) => ({ ...s, bannerToast: payload.error || 'Could not add item.' }));
      return;
    }
    setState((s) => ({
      ...s,
      cartItems: payload.sessionState.cartItems,
      bannerToast: `Added ${item.name} (${ownerName}) to Table Cart`,
    }));
  }, []);

  const reorderOrderItems = useCallback(async (order: TableOrder) => {
    const secret = stateRef.current.guestSecret;
    if (!secret) return;
    const ownerName = stateRef.current.nickname || 'You';
    let addedCount = 0;
    for (const line of order.items) {
      const matched = stateRef.current.menuItems.find((m) => m.name === line.dishName);
      if (!matched || !matched.isAvailable) continue;
      for (let q = 0; q < line.quantity; q++) {
        const res = await apiFetch('/api/cart/items', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-Guest-Token': secret,
          },
          body: JSON.stringify({
            menuItemId: matched.id,
            customizationNote: line.note || '',
            ownerName,
          }),
        });
        if (res.ok) {
          addedCount += 1;
          const payload = await res.json();
          setState((s) => ({ ...s, cartItems: payload.sessionState.cartItems }));
        }
      }
    }
    setState((s) => ({
      ...s,
      bannerToast:
        addedCount > 0
          ? `Added ${addedCount} item(s) from ${order.id} to shared cart`
          : 'Items from this order are currently unavailable.',
    }));
  }, []);

  const updateCartQuantity = useCallback(async (cartItemId: string, delta: number) => {
    const secret = stateRef.current.guestSecret;
    if (!secret) return;
    const res = await apiFetch(`/api/cart/items/${encodeURIComponent(cartItemId)}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        'X-Guest-Token': secret,
      },
      body: JSON.stringify({ delta }),
    });
    const payload = await res.json();
    if (res.ok) {
      setState((s) => ({ ...s, cartItems: payload.sessionState.cartItems }));
    } else {
      setState((s) => ({ ...s, bannerToast: payload.error || 'Could not update cart.' }));
    }
  }, []);

  const placeTableOrder = useCallback(async () => {
    const secret = stateRef.current.guestSecret;
    if (!secret || orderInFlightRef.current) return;
    orderInFlightRef.current = true;
    setState((s) => ({ ...s, placingOrder: true }));
    const idempotencyKey =
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? `ord_${crypto.randomUUID()}`
        : `ord_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;

    try {
      const res = await apiFetch('/api/orders', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Guest-Token': secret,
          'Idempotency-Key': idempotencyKey,
        },
        body: JSON.stringify({ idempotencyKey }),
      });
      const payload = await res.json();
      if (!res.ok) {
        setState((s) => ({
          ...s,
          placingOrder: false,
          bannerToast: payload.error || 'Failed to place order.',
        }));
        return;
      }
      setState((s) => ({
        ...s,
        placingOrder: false,
        cartItems: payload.sessionState.cartItems,
        orders: payload.sessionState.orders,
        tables: payload.sessionState.tables,
        menuItems: payload.sessionState.menuItems ?? s.menuItems,
        indicativeWaitMinutes:
          typeof payload.sessionState.indicativeWaitMinutes === 'number'
            ? payload.sessionState.indicativeWaitMinutes
            : s.indicativeWaitMinutes,
        bannerToast: `Order ${payload.orderId} sent to Kitchen Display!`,
      }));
    } catch {
      setState((s) => ({
        ...s,
        placingOrder: false,
        bannerToast: 'Network error while sending order. Please retry.',
      }));
    } finally {
      orderInFlightRef.current = false;
    }
  }, []);

  const sendServiceRequest = useCallback(async (type: ServiceRequestType, note = '') => {
    const secret = stateRef.current.guestSecret;
    if (!secret) return;
    const res = await apiFetch('/api/service-requests', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Guest-Token': secret,
      },
      body: JSON.stringify({ type, note }),
    });
    const payload = await res.json();
    if (res.ok) {
      setState((s) => ({
        ...s,
        serviceRequests: payload.sessionState.serviceRequests,
        tables: payload.sessionState.tables,
        bannerToast: `Waiter notified: ${type} at Table ${s.tableCode}`,
      }));
    } else {
      setState((s) => ({ ...s, bannerToast: payload.error || 'Could not send request.' }));
    }
  }, []);

  const processSandboxPayment = useCallback(
    async (methodLabel: string, splitMode: PaymentSplitMode, splitPeople = 2) => {
      const secret = stateRef.current.guestSecret;
      if (!secret) return;
      const res = await apiFetch('/api/payments/sandbox', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Guest-Token': secret,
        },
        body: JSON.stringify({ methodLabel, splitMode, splitPeople }),
      });
      const payload = await res.json();
      if (!res.ok) {
        setState((s) => ({ ...s, bannerToast: payload.error || 'Payment failed.' }));
        return;
      }
      setState((s) => ({
        ...s,
        payments: payload.sessionState.payments,
        orders: payload.sessionState.orders,
        tables: payload.sessionState.tables,
        bannerToast: `Sandbox payment ₹${payload.amountInr} verified (${payload.paymentId})`,
      }));
    },
    []
  );

  const submitFeedback = useCallback(
    async (
      orderId: string,
      foodRating: number,
      serviceRating: number,
      ambienceRating: number,
      comment: string
    ) => {
      const secret = stateRef.current.guestSecret;
      if (!secret) return;
      const res = await apiFetch('/api/feedback', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Guest-Token': secret,
        },
        body: JSON.stringify({ orderId, foodRating, serviceRating, ambienceRating, comment }),
      });
      if (res.ok) {
        const data = await res.json();
        setState((s) => ({
          ...s,
          feedbackList: [
            { orderId, foodRating, serviceRating, ambienceRating, comment: comment.trim() },
            ...s.feedbackList,
          ],
          dinePoints: data.guest.dinePoints,
          bannerToast:
            data.pointsAwarded > 0
              ? `Thank you for your feedback! +${data.pointsAwarded} DinePoints earned.`
              : 'Thank you for your feedback!',
        }));
      }
    },
    []
  );

  const resetIngredientAi = useCallback(() => {
    setState((s) => ({ ...s, ingredientAiState: { status: 'idle' } }));
  }, []);

  const analyzeDishWithAi = useCallback(async (dish: MenuItem, question = '') => {
    setState((s) => ({ ...s, ingredientAiState: { status: 'loading' } }));
    try {
      const response = await apiFetch('/api/ai/ingredient-intelligence', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ dishId: dish.id, question }),
      });
      const payload = await response.json();
      if (!response.ok) {
        throw new Error(payload?.error || 'Failed to analyze dish ingredients.');
      }
      setState((s) => ({
        ...s,
        ingredientAiState: { status: 'success', data: payload as IngredientIntelligenceResult },
      }));
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to analyze dish ingredients.';
      setState((s) => ({ ...s, ingredientAiState: { status: 'error', message: msg } }));
    }
  }, []);

  // ==================== STAFF AUTH & OPS MUTATIONS ====================

  const bootstrapStaffPasscodes = useCallback(
    async (ownerPasscode: string, kitchenPasscode?: string, waiterPasscode?: string) => {
      const res = await apiFetch('/api/auth/staff/bootstrap', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ownerPasscode, kitchenPasscode, waiterPasscode }),
      });
      const data = await res.json();
      if (!res.ok) return { ok: false, error: data.error || 'Setup failed.' };

      setState((s) => ({
        ...s,
        staffToken: data.token,
        staffRole: data.role,
        bannerToast: 'Staff passcodes saved and signed in as Owner.',
      }));
      socketRef.current?.emit('ops:subscribe', { staffToken: data.token });
      await Promise.all([refreshStaffAuthStatus(data.token), refreshOpsSnapshot(data.token), fetchOwnerQrManagement(data.token)]);
      return { ok: true };
    },
    [fetchOwnerQrManagement, refreshOpsSnapshot, refreshStaffAuthStatus]
  );

  const loginStaff = useCallback(
    async (role: BackendStaffRole, passcode: string) => {
      const res = await apiFetch('/api/auth/staff/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ role, passcode }),
      });
      const data = await res.json();
      if (!res.ok) return { ok: false, error: data.error || 'Login failed.' };

      setState((s) => ({
        ...s,
        staffToken: data.token,
        staffRole: data.role,
        bannerToast: `Signed in as ${data.role}`,
      }));
      socketRef.current?.emit('ops:subscribe', { staffToken: data.token });
      await Promise.all([
        refreshStaffAuthStatus(data.token),
        refreshOpsSnapshot(data.token),
        data.role === 'OWNER' ? fetchOwnerQrManagement(data.token) : Promise.resolve(),
      ]);
      return { ok: true };
    },
    [fetchOwnerQrManagement, refreshOpsSnapshot, refreshStaffAuthStatus]
  );

  const logoutStaff = useCallback(async () => {
    const tok = stateRef.current.staffToken;
    if (tok) {
      await apiFetch('/api/auth/staff/logout', {
        method: 'POST',
        headers: { Authorization: `Bearer ${tok}` },
      });
    }
    setState((s) => ({
      ...s,
      staffToken: null,
      staffRole: null,
      ownerQrData: null,
      currentRole: AppRole.CUSTOMER,
    }));
    await refreshStaffAuthStatus(null);
  }, [refreshStaffAuthStatus]);

  const generateOwnerAiInsights = useCallback(async () => {
    const tok = stateRef.current.staffToken;
    if (!tok) {
      setState((s) => ({
        ...s,
        ownerCoachAiState: { status: 'error', message: 'Owner sign-in required.' },
      }));
      return;
    }

    setState((s) => ({ ...s, ownerCoachAiState: { status: 'loading' } }));

    try {
      const response = await apiFetch('/api/ai/owner-insights', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${tok}`,
        },
        body: JSON.stringify({}),
      });

      if (!response.ok) {
        const errPayload = await response.json().catch(() => ({}));
        throw new Error(errPayload?.error || 'AI Coach failed to respond.');
      }

      const reader = response.body?.getReader();
      if (!reader) throw new Error('Streaming not supported.');
      const decoder = new TextDecoder();
      let accumulated = '';
      let buffer = '';

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const parts = buffer.split('\n\n');
        buffer = parts.pop() ?? '';
        for (const part of parts) {
          const line = part.trim();
          if (!line.startsWith('data:')) continue;
          const data = JSON.parse(line.slice(5).trim());
          if (data.error) throw new Error(data.error);
          if (data.chunk) {
            accumulated += data.chunk;
            setState((s) => ({ ...s, ownerCoachAiState: { status: 'streaming', text: accumulated } }));
          }
        }
      }

      if (!accumulated.trim()) throw new Error('AI Coach returned an empty response.');
      setState((s) => ({ ...s, ownerCoachAiState: { status: 'success', data: accumulated } }));
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'AI Coach failed to respond.';
      setState((s) => ({ ...s, ownerCoachAiState: { status: 'error', message: msg } }));
    }
  }, []);

  const advanceOrderStatus = useCallback(async (orderId: string) => {
    const tok = stateRef.current.staffToken;
    if (!tok) return;
    const res = await apiFetch(`/api/ops/orders/${encodeURIComponent(orderId)}/status`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${tok}`,
      },
      body: JSON.stringify({}),
    });
    const data = await res.json();
    if (!res.ok) {
      setState((s) => ({ ...s, bannerToast: data.error || 'Could not update order.' }));
      return;
    }
    setState((s) => ({ ...s, orders: data.orders, tables: data.tables }));
  }, []);

  const toggleOrderItemReady = useCallback(async (orderId: string, itemIndex: number) => {
    const tok = stateRef.current.staffToken;
    if (!tok) return;
    const res = await apiFetch(`/api/ops/orders/${encodeURIComponent(orderId)}/items/${itemIndex}/ready`, {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${tok}` },
    });
    if (res.ok) {
      const data = await res.json();
      setState((s) => ({ ...s, orders: data.orders }));
    }
  }, []);

  const resolveServiceRequest = useCallback(
    async (requestId: string, action: 'ACKNOWLEDGE' | 'RESOLVE' = 'RESOLVE') => {
      const tok = stateRef.current.staffToken;
      if (!tok) return;
      const res = await apiFetch(`/api/ops/service-requests/${encodeURIComponent(requestId)}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${tok}`,
        },
        body: JSON.stringify({ action }),
      });
      if (res.ok) {
        const data = await res.json();
        setState((s) => ({
          ...s,
          serviceRequests: data.serviceRequests,
          tables: data.tables,
          bannerToast:
            action === 'ACKNOWLEDGE'
              ? 'Service request acknowledged'
              : 'Service request marked resolved',
        }));
      }
    },
    []
  );

  const updateTableStatus = useCallback(async (tableCode: string, status: TableStatus) => {
    const tok = stateRef.current.staffToken;
    if (!tok) return;
    const res = await apiFetch(`/api/ops/tables/${encodeURIComponent(tableCode)}/status`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${tok}`,
      },
      body: JSON.stringify({ status }),
    });
    if (res.ok) {
      const data = await res.json();
      setState((s) => ({ ...s, tables: data.tables }));
    }
  }, []);

  const closeDiningSession = useCallback(async (sessionId: string) => {
    const tok = stateRef.current.staffToken;
    if (!tok) return;
    const res = await apiFetch(`/api/ops/sessions/${encodeURIComponent(sessionId)}/close`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${tok}` },
    });
    const data = await res.json();
    if (res.ok) {
      setState((s) => ({
        ...s,
        tables: data.tables,
        bannerToast: `Session closed. Table is now Available for next seating.`,
      }));
      fetchOwnerQrManagement();
    } else {
      setState((s) => ({ ...s, bannerToast: data.error || 'Could not close session.' }));
    }
  }, [fetchOwnerQrManagement]);

  const rotateTableQrToken = useCallback(
    async (tableId: string, expiresInHours?: number) => {
      const tok = stateRef.current.staffToken;
      if (!tok) return;
      const res = await apiFetch(`/api/ops/owner/tables/${encodeURIComponent(tableId)}/qr/rotate`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${tok}`,
        },
        body: JSON.stringify({ expiresInHours }),
      });
      if (res.ok) {
        setState((s) => ({ ...s, bannerToast: 'Generated new Table QR token (previous token revoked).' }));
        await fetchOwnerQrManagement();
      }
    },
    [fetchOwnerQrManagement]
  );

  const revokeTableQrToken = useCallback(
    async (tableId: string) => {
      const tok = stateRef.current.staffToken;
      if (!tok) return;
      const res = await apiFetch(`/api/ops/owner/tables/${encodeURIComponent(tableId)}/qr/revoke`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${tok}` },
      });
      if (res.ok) {
        setState((s) => ({ ...s, bannerToast: 'Table QR token revoked.' }));
        await fetchOwnerQrManagement();
      }
    },
    [fetchOwnerQrManagement]
  );

  const updateOwnerWifiSettings = useCallback(
    async (config: WifiConfig & { captivePortalEnabled?: boolean; captivePortalNote?: string }) => {
      const tok = stateRef.current.staffToken;
      if (!tok) return { ok: false, error: 'Owner authentication required.' };
      const res = await apiFetch('/api/ops/owner/wifi', {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${tok}`,
        },
        body: JSON.stringify(config),
      });
      const data = await res.json();
      if (!res.ok) return { ok: false, error: data.error || 'Could not save Wi-Fi config.' };
      await Promise.all([refreshWifi(), fetchOwnerQrManagement()]);
      setState((s) => ({ ...s, bannerToast: 'Guest Wi-Fi QR & settings updated.' }));
      return { ok: true };
    },
    [fetchOwnerQrManagement, refreshWifi]
  );

  const updateOwnerPublicUrl = useCallback(
    async (publicAppUrl: string): Promise<{ ok: boolean; error?: string }> => {
      const tok = stateRef.current.staffToken;
      if (!tok) return { ok: false, error: 'Owner authentication required.' };
      const res = await apiFetch('/api/ops/owner/public-url', {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${tok}`,
        },
        body: JSON.stringify({ publicAppUrl }),
      });
      const data = await res.json();
      if (!res.ok) return { ok: false, error: data.error || 'Invalid Public App URL.' };
      await fetchOwnerQrManagement();
      setState((s) => ({ ...s, bannerToast: 'Public Table QR domain updated.' }));
      return { ok: true };
    },
    [fetchOwnerQrManagement]
  );

  const toggleGameEnabled = useCallback(async (gameId: string) => {
    const tok = stateRef.current.staffToken;
    if (!tok) return;
    const res = await apiFetch(`/api/ops/owner/games/${encodeURIComponent(gameId)}`, {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${tok}` },
    });
    if (res.ok) {
      const data = await res.json();
      setState((s) => ({
        ...s,
        games: s.games.map((g) => (g.id === gameId ? { ...g, isEnabled: data.isEnabled } : g)),
      }));
    }
  }, []);

  const toggleMenuItemAvailability = useCallback(async (itemId: string) => {
    const tok = stateRef.current.staffToken;
    if (!tok) return;
    const res = await apiFetch(`/api/ops/owner/menu/${encodeURIComponent(itemId)}`, {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${tok}` },
    });
    if (res.ok) {
      const data = await res.json();
      setState((s) => ({
        ...s,
        menuItems: s.menuItems.map((m) =>
          m.id === itemId
            ? { ...m, isAvailable: data.isAvailable, stockQty: data.stockQty ?? m.stockQty }
            : m
        ),
      }));
    }
  }, []);

  const updateMenuItemStock = useCallback(
    async (itemId: string, stockQty: number, lowStockThreshold?: number) => {
      const tok = stateRef.current.staffToken;
      if (!tok) return;
      const res = await apiFetch(`/api/ops/owner/menu/${encodeURIComponent(itemId)}/stock`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${tok}`,
        },
        body: JSON.stringify({ stockQty, lowStockThreshold }),
      });
      const data = await res.json();
      if (!res.ok) {
        setState((s) => ({ ...s, bannerToast: data.error || 'Could not update inventory.' }));
        return;
      }
      setState((s) => ({
        ...s,
        menuItems: data.menuItems ?? s.menuItems,
        bannerToast: `Updated stock for ${data.menuItem?.name || 'item'} (${data.menuItem?.stockQty ?? stockQty} left)`,
      }));
    },
    []
  );

  const createReservation = useCallback(
    async (input: {
      guestName: string;
      guestContact?: string;
      tableCode: string;
      partySize: number;
      reservedFor: string;
      durationMinutes?: number;
      notes?: string;
    }): Promise<{ ok: boolean; error?: string }> => {
      const tok = stateRef.current.staffToken;
      const res = await apiFetch('/api/reservations', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(tok ? { Authorization: `Bearer ${tok}` } : {}),
        },
        body: JSON.stringify(input),
      });
      const data = await res.json();
      if (!res.ok) {
        setState((s) => ({ ...s, bannerToast: data.error || 'Reservation failed.' }));
        return { ok: false, error: data.error };
      }
      setState((s) => ({
        ...s,
        reservations: [...s.reservations, data.reservation],
        bannerToast: `Reservation created for ${data.reservation.guestName} (Table ${data.reservation.tableCode})`,
      }));
      if (tok) await refreshOpsSnapshot(tok);
      else await refreshGuestSession();
      return { ok: true };
    },
    [refreshGuestSession, refreshOpsSnapshot]
  );

  const updateReservationStatus = useCallback(
    async (reservationId: string, status: ReservationStatus) => {
      const tok = stateRef.current.staffToken;
      if (!tok) return;
      const res = await apiFetch(`/api/ops/reservations/${encodeURIComponent(reservationId)}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${tok}`,
        },
        body: JSON.stringify({ status }),
      });
      if (res.ok) {
        const data = await res.json();
        setState((s) => ({
          ...s,
          reservations: data.reservations ?? s.reservations,
          tables: data.tables ?? s.tables,
          bannerToast: `Reservation updated to ${status}`,
        }));
      }
    },
    []
  );

  const addCustomRestaurantTrivia = useCallback(
    async (question: string, options: string[], correctIdx: number) => {
      const tok = stateRef.current.staffToken;
      if (!tok) return;
      const res = await apiFetch('/api/ops/owner/trivia', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${tok}`,
        },
        body: JSON.stringify({ question, options, correctIndex: correctIdx }),
      });
      if (res.ok) {
        const newQ = await res.json();
        setState((s) => ({
          ...s,
          triviaQuestions: [newQ, ...s.triviaQuestions],
          bannerToast: 'Added custom trivia to Quiz Arena!',
        }));
      }
    },
    []
  );

  return {
    uiState: state,
    clearToast,
    dismissQrWelcome,
    setThemePreference,
    setRoleState,
    setTabState,
    joinTableByQrToken,
    cancelPendingTableSwitch,
    updateGuestProfile,
    updateArcadeFilters,
    toggleFavoriteGame,
    toggleFavoriteDish,
    surpriseMe,
    launchGame,
    createOnlineRoom,
    joinOnlineRoomByCode,
    toggleOnlineRoomReady,
    startOnlineRoom,
    sendOnlineMove,
    requestOnlineRematch,
    leaveOnlineRoom,
    completeActiveGame,
    replayActiveGame,
    exitGameToArcade,
    sendLoungeReaction,
    toggleBlockDemoPlayer,
    claimReward,
    updateMenuFilters,
    setCartOwnerTag,
    addToCart,
    reorderOrderItems,
    updateCartQuantity,
    placeTableOrder,
    sendServiceRequest,
    processSandboxPayment,
    submitFeedback,
    resetIngredientAi,
    analyzeDishWithAi,
    bootstrapStaffPasscodes,
    loginStaff,
    logoutStaff,
    refreshOpsSnapshot,
    fetchOwnerQrManagement,
    generateOwnerAiInsights,
    advanceOrderStatus,
    toggleOrderItemReady,
    resolveServiceRequest,
    updateTableStatus,
    closeDiningSession,
    rotateTableQrToken,
    revokeTableQrToken,
    updateOwnerWifiSettings,
    updateOwnerPublicUrl,
    toggleGameEnabled,
    toggleMenuItemAvailability,
    updateMenuItemStock,
    createReservation,
    updateReservationStatus,
    addCustomRestaurantTrivia,
  };
}
