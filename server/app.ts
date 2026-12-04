import crypto from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import http from 'node:http';
import express, { type NextFunction, type Request, type Response } from 'express';
import { Server as SocketIOServer, type Socket } from 'socket.io';
import { GoogleGenAI, Type } from '@google/genai';
import {
  createDatabase,
  type DbDiningSessionRow,
  type DbGuestRow,
  type DbMenuItemRow,
  type DbTableRow,
  generateOpaqueToken,
  generateShortId,
  hashPasscode,
  verifyPasscodeHash,
} from './db';
import {
  applyMultiplayerMove,
  createMultiplayerRoom,
  getActiveRoomForGuest,
  getRoomViewForGuest,
  joinMultiplayerRoom,
  leaveMultiplayerRoom,
  ONLINE_MULTIPLAYER_GAME_IDS,
  type OnlineMultiplayerGameId,
  promoteStartingRoomIfReady,
  resetRoomForRematch,
  setRoomPlayerConnection,
  startMultiplayerRoom,
  toggleRoomReady,
} from './multiplayer';
import { gameRegistry, initialRewards, tableClashStandings } from '../src/data/urbanForkSeedData';
import { buildWifiQrPayload, validateWifiConfig, type WifiSecurityType } from '../src/utils/wifiQr';
import { buildTableJoinUrl, resolvePublicBaseUrl, validatePublicAppUrl } from '../src/utils/publicUrl';

export type StaffRole = 'KITCHEN' | 'WAITER' | 'OWNER';

interface GuestRequest extends Request {
  guest?: DbGuestRow;
}

interface StaffRequest extends Request {
  staffSession?: {
    token: string;
    role: StaffRole;
    staffName: string;
  };
}

const VALID_STAFF_ROLES: ReadonlySet<string> = new Set(['KITCHEN', 'WAITER', 'OWNER']);

const ALLOWED_ORDER_TRANSITIONS: Record<string, string[]> = {
  New: ['Accepted'],
  Accepted: ['Preparing'],
  Preparing: ['Ready'],
  Ready: ['Completed'],
  Completed: [],
};

const VALID_TABLE_STATUSES = new Set([
  'Available',
  'Occupied',
  'Reserved',
  'Ordering',
  'Preparing',
  'Serving',
  'Needs Attention',
  'Payment Pending',
]);

class SlidingWindowRateLimiter {
  private hits = new Map<string, number[]>();
  constructor(private readonly maxRequests: number, private readonly windowMs: number) {}

  allow(key: string): { allowed: boolean; retryAfterSeconds: number } {
    const now = Date.now();
    const cutoff = now - this.windowMs;
    const prev = this.hits.get(key) ?? [];
    const recent = prev.filter((ts) => ts > cutoff);
    if (recent.length >= this.maxRequests) {
      const oldest = recent[0] ?? now;
      const retryAfterSeconds = Math.max(1, Math.ceil((oldest + this.windowMs - now) / 1000));
      this.hits.set(key, recent);
      return { allowed: false, retryAfterSeconds };
    }
    recent.push(now);
    this.hits.set(key, recent);
    return { allowed: true, retryAfterSeconds: 0 };
  }
}

function getClientIp(req: Request): string {
  const fwd = req.headers['x-forwarded-for'];
  if (typeof fwd === 'string' && fwd.trim()) {
    return fwd.split(',')[0].trim();
  }
  return req.socket.remoteAddress || 'unknown';
}

function paramStr(val: string | string[] | undefined): string {
  return Array.isArray(val) ? (val[0] ?? '') : (val ?? '');
}

function getEnvStaffPasscode(role: StaffRole): string | undefined {
  const key = `STAFF_PASSCODE_${role}`;
  const val = process.env[key];
  return val && val.trim().length > 0 ? val.trim() : undefined;
}

function timingSafeComparePlaintext(a: string, b: string): boolean {
  const hashA = crypto.createHash('sha256').update(a).digest();
  const hashB = crypto.createHash('sha256').update(b).digest();
  return crypto.timingSafeEqual(hashA, hashB);
}

function formatRelativeTime(iso: string): string {
  const diffMs = Math.max(0, Date.now() - new Date(iso).getTime());
  const mins = Math.floor(diffMs / 60_000);
  if (mins < 1) return 'Just now';
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  return `${hrs}h ago`;
}

import type { DbReservationRow } from './db';

function mapMenuRow(row: DbMenuItemRow) {
  return {
    id: row.id,
    name: row.name,
    category: row.category,
    priceInr: row.price_inr,
    description: row.description,
    portionSize: row.portion_size,
    prepMinutes: row.prep_minutes,
    isVeg: row.is_veg === 1,
    isChefSpecial: row.is_chef_special === 1,
    spiceLevel: row.spice_level,
    ingredients: JSON.parse(row.ingredients_json) as string[],
    allergens: JSON.parse(row.allergens_json) as string[],
    station: row.station,
    rating: row.rating,
    isAvailable: row.is_available === 1,
    stockQty: row.stock_qty ?? 25,
    lowStockThreshold: row.low_stock_threshold ?? 5,
    imageSrc: row.image_src ?? undefined,
    nutritionVerified: row.nutrition_verified === 1,
    caloriesInfo: row.calories_info,
    allergenVerified: row.allergen_verified === 1,
  };
}

function mapReservationRow(row: DbReservationRow, includeContact: boolean) {
  return {
    id: row.id,
    tableId: row.table_id,
    tableCode: row.table_code,
    guestName: row.guest_name,
    guestContact: includeContact ? row.guest_contact : '',
    partySize: row.party_size,
    reservedFor: row.reserved_for,
    durationMinutes: row.duration_minutes,
    status: row.status,
    notes: row.notes,
    createdAt: row.created_at,
  };
}

export interface DineSyncServerBundle {
  app: express.Express;
  httpServer: http.Server;
  io: SocketIOServer;
  db: DatabaseSync;
  close: () => Promise<void>;
}

export function createDineSyncApp(options?: {
  dbPath?: string;
  aiClientFactory?: () => GoogleGenAI;
}): DineSyncServerBundle {
  const db = createDatabase(options?.dbPath);
  const app = express();
  app.set('trust proxy', 1);
  const httpServer = http.createServer(app);
  const pendingTimers = new Set<NodeJS.Timeout>();

  const allowedOriginsEnv = (process.env.CORS_ALLOWED_ORIGINS || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

  const io = new SocketIOServer(httpServer, {
    cors:
      allowedOriginsEnv.length > 0
        ? { origin: allowedOriginsEnv, credentials: true }
        : undefined,
  });

  app.use(express.json({ limit: '512kb' }));

  app.use((req, res, next) => {
    const origin = req.headers.origin;
    if (origin && allowedOriginsEnv.includes(origin)) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Vary', 'Origin');
      res.setHeader('Access-Control-Allow-Credentials', 'true');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-Guest-Token');
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PATCH, PUT, DELETE, OPTIONS');
      if (req.method === 'OPTIONS') {
        return res.status(204).end();
      }
    }
    return next();
  });

  const aiRateLimiter = new SlidingWindowRateLimiter(12, 60_000);
  const authRateLimiter = new SlidingWindowRateLimiter(20, 5 * 60_000);

  const getAiClient = (): GoogleGenAI => {
    if (options?.aiClientFactory) return options.aiClientFactory();
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey || apiKey === 'your_gemini_api_key_here') {
      throw Object.assign(new Error('GEMINI_API_KEY is not configured on the server.'), {
        statusCode: 503,
      });
    }
    return new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
  };

  function getRestaurantSettings() {
    return db.prepare('SELECT * FROM restaurant_settings WHERE id = 1').get() as {
      id: number;
      restaurant_name: string;
      branch_name: string;
      wifi_ssid: string;
      wifi_security: WifiSecurityType;
      wifi_password: string;
      wifi_hidden: number;
      captive_portal_enabled: number;
      captive_portal_note: string;
      public_app_url: string;
      updated_at: string;
    };
  }

  function computeIndicativeWaitMinutes(sessionId: string | null): number {
    const queueRow = db
      .prepare(
        `SELECT COUNT(*) as active_count
         FROM orders
         WHERE status IN ('New', 'Accepted', 'Preparing')`
      )
      .get() as { active_count: number };

    let maxSessionItemPrep = 10;
    if (sessionId) {
      const prepRow = db
        .prepare(
          `SELECT MAX(m.prep_minutes) as max_prep
           FROM order_items oi
           JOIN orders o ON o.id = oi.order_id
           JOIN menu_items m ON m.id = oi.menu_item_id
           WHERE o.session_id = ? AND o.status IN ('New', 'Accepted', 'Preparing')`
        )
        .get(sessionId) as { max_prep: number | null };
      if (prepRow?.max_prep) {
        maxSessionItemPrep = prepRow.max_prep;
      }
    }

    const queueLoadExtra = Math.min(18, Math.max(0, queueRow.active_count - 1) * 3);
    return Math.min(45, Math.max(6, maxSessionItemPrep + queueLoadExtra));
  }

  function getActiveSessionForGuest(guest: DbGuestRow): DbDiningSessionRow | null {
    if (!guest.active_session_id) return null;
    const ses = db
      .prepare('SELECT * FROM dining_sessions WHERE id = ?')
      .get(guest.active_session_id) as DbDiningSessionRow | undefined;
    if (!ses || ses.status !== 'ACTIVE') return null;
    return ses;
  }

  function getSessionPayload(sessionId: string | null) {
    const settings = getRestaurantSettings();
    const menuRows = db.prepare('SELECT * FROM menu_items ORDER BY rowid ASC').all() as unknown as DbMenuItemRow[];
    const gameSettingRows = db.prepare('SELECT game_id, is_enabled FROM game_settings').all() as Array<{
      game_id: string;
      is_enabled: number;
    }>;
    const enabledMap = new Map(gameSettingRows.map((g) => [g.game_id, g.is_enabled === 1]));
    const games = gameRegistry.map((g) => ({
      ...g,
      isEnabled: enabledMap.has(g.id) ? Boolean(enabledMap.get(g.id)) : g.isEnabled,
    }));

    const triviaRows = db.prepare('SELECT * FROM trivia_questions ORDER BY rowid DESC').all() as Array<{
      id: string;
      category: string;
      question: string;
      options_json: string;
      correct_index: number;
      is_custom: number;
    }>;

    const triviaQuestions = triviaRows.map((q) => ({
      id: q.id,
      category: q.category,
      question: q.question,
      options: JSON.parse(q.options_json) as string[],
      correctIndex: q.correct_index,
      isCustomRestaurantTrivia: q.is_custom === 1,
    }));

    const tableRows = db.prepare('SELECT * FROM tables ORDER BY code ASC').all() as unknown as DbTableRow[];
    const tables = tableRows.map((t) => {
      let activeDinersCount = 0;
      if (t.active_session_id) {
        const cnt = db
          .prepare('SELECT COUNT(*) as cnt FROM session_members WHERE session_id = ?')
          .get(t.active_session_id) as { cnt: number };
        activeDinersCount = cnt.cnt;
      }
      return {
        id: t.id,
        code: t.code,
        zone: t.zone,
        seats: t.seats,
        status: t.status,
        assignedWaiter: t.assigned_waiter,
        activeSessionId: t.active_session_id,
        activeDinersCount,
        activeGameTitle: t.active_game_title,
      };
    });

    const activeRoomsRows = db
      .prepare(
        "SELECT * FROM game_rooms WHERE status IN ('WAITING', 'STARTING', 'PLAYING') ORDER BY created_at DESC LIMIT 30"
      )
      .all() as Array<{
      id: string;
      room_code: string;
      game_id: string;
      game_title: string;
      host_name: string;
      table_code: string;
      session_id: string | null;
      mode: string;
      visibility: string;
      min_players: number;
      max_players: number;
      is_demo_room: number;
      status: string;
      expires_at: string;
    }>;

    const activeRooms = activeRoomsRows
      .filter((r) => new Date(r.expires_at).getTime() > Date.now())
      .filter(
        (r) =>
          r.visibility === 'CROSS_TABLE' ||
          !r.session_id ||
          !sessionId ||
          r.session_id === sessionId
      )
      .map((r) => {
        const participants = db
          .prepare('SELECT nickname FROM game_room_players WHERE room_id = ? ORDER BY seat_index ASC')
          .all(r.id) as Array<{ nickname: string }>;
        return {
          id: r.id,
          roomCode: r.room_code,
          gameId: r.game_id,
          gameTitle: r.game_title,
          hostName: r.host_name,
          tableCode: r.table_code,
          mode: r.mode,
          visibility: r.visibility === 'CROSS_TABLE' ? 'CROSS_TABLE' : 'TABLE',
          currentPlayers: participants.length,
          minPlayers: r.min_players ?? 2,
          maxPlayers: r.max_players,
          isDemoRoom: r.is_demo_room === 1,
          status: r.status,
          participants: participants.map((p) => p.nickname),
        };
      });

    const reactionsRows = db
      .prepare('SELECT nickname, table_code, reaction FROM lounge_reactions ORDER BY id DESC LIMIT 10')
      .all() as Array<{ nickname: string; table_code: string; reaction: string }>;
    const loungeReactionsLog = reactionsRows.map((r) => `${r.nickname} (${r.table_code}): ${r.reaction}`);

    // Compute Table Clash Standings combining demo baseline + real reward ledger
    const ledgerByTable = db
      .prepare(
        `SELECT ds.table_code, SUM(rl.points_delta) as pts,
          SUM(CASE WHEN rl.reason LIKE '%(Win)%' THEN 1 ELSE 0 END) as wins
         FROM reward_ledger rl
         JOIN guests g ON g.id = rl.guest_id
         LEFT JOIN dining_sessions ds ON ds.id = g.active_session_id
         WHERE ds.table_code IS NOT NULL AND rl.points_delta > 0
         GROUP BY ds.table_code`
      )
      .all() as Array<{ table_code: string; pts: number; wins: number }>;
    const extraMap = new Map(ledgerByTable.map((r) => [r.table_code, r]));
    const standings = tableClashStandings
      .map((st) => {
        const extra = extraMap.get(st.tableCode);
        return {
          ...st,
          points: st.points + (extra?.pts ?? 0),
          matchesWon: st.matchesWon + (extra?.wins ?? 0),
        };
      })
      .sort((a, b) => b.points - a.points);

    let cartItems: Array<{
      id: string;
      menuItem: ReturnType<typeof mapMenuRow>;
      quantity: number;
      ownerName: string;
      guestId: string;
      customizationNote: string;
    }> = [];
    let orders: Array<unknown> = [];
    let serviceRequests: Array<unknown> = [];
    let payments: Array<unknown> = [];
    let sessionMembers: Array<{ guestId: string; nickname: string; avatarId: string }> = [];
    let currentTable: ReturnType<typeof tables.find> | null = null;
    let diningSession: DbDiningSessionRow | null = null;

    if (sessionId) {
      const sesRow = db
        .prepare('SELECT * FROM dining_sessions WHERE id = ?')
        .get(sessionId) as DbDiningSessionRow | undefined;
      if (sesRow) {
        diningSession = sesRow;
        currentTable = tables.find((t) => t.id === sesRow.table_id) ?? null;

        const explicitCartRows = db
          .prepare(
            `SELECT c.id as cart_id, c.quantity, c.owner_name, c.guest_id, c.customization_note, m.*
             FROM cart_items c
             JOIN menu_items m ON m.id = c.menu_item_id
             WHERE c.session_id = ?
             ORDER BY c.created_at ASC`
          )
          .all(sessionId) as unknown as Array<
          DbMenuItemRow & {
            cart_id: string;
            quantity: number;
            owner_name: string;
            guest_id: string;
            customization_note: string;
          }
        >;
        cartItems = explicitCartRows.map((row) => ({
          id: row.cart_id,
          menuItem: mapMenuRow(row),
          quantity: row.quantity,
          ownerName: row.owner_name,
          guestId: row.guest_id,
          customizationNote: row.customization_note,
        }));

        const orderRows = db
          .prepare('SELECT * FROM orders WHERE session_id = ? ORDER BY placed_at DESC')
          .all(sessionId) as Array<{
          id: string;
          table_code: string;
          status: string;
          placed_at: string;
          is_priority: number;
          is_demo: number;
        }>;
        orders = orderRows.map((o) => {
          const lines = db
            .prepare('SELECT * FROM order_items WHERE order_id = ? ORDER BY id ASC')
            .all(o.id) as Array<{
            dish_name: string;
            quantity: number;
            unit_price_inr: number;
            owner_name: string;
            guest_id: string | null;
            note: string;
            allergens_json: string;
            station: string;
            is_ready: number;
          }>;
          const elapsedMinutes = Math.max(
            0,
            Math.floor((Date.now() - new Date(o.placed_at).getTime()) / 60_000)
          );
          return {
            id: o.id,
            tableCode: o.table_code,
            status: o.status,
            isPriority: o.is_priority === 1,
            isDemo: o.is_demo === 1,
            placedTimeLabel: formatRelativeTime(o.placed_at),
            elapsedMinutes,
            items: lines.map((l) => ({
              dishName: l.dish_name,
              quantity: l.quantity,
              priceInr: l.unit_price_inr,
              ownerName: l.owner_name,
              guestId: l.guest_id,
              note: l.note,
              allergens: JSON.parse(l.allergens_json) as string[],
              station: l.station,
              isReady: l.is_ready === 1,
            })),
          };
        });

        const srRows = db
          .prepare('SELECT * FROM service_requests WHERE session_id = ? OR table_code = ? ORDER BY created_at DESC LIMIT 20')
          .all(sessionId, sesRow.table_code) as Array<{
          id: string;
          table_code: string;
          type: string;
          note: string;
          status: string;
          resolved: number;
          created_at: string;
        }>;
        serviceRequests = srRows.map((sr) => ({
          id: sr.id,
          tableCode: sr.table_code,
          type: sr.type,
          note: sr.note,
          status: sr.status,
          resolved: sr.resolved === 1,
          timeLabel: formatRelativeTime(sr.created_at),
        }));

        const payRows = db
          .prepare('SELECT * FROM payments WHERE session_id = ? OR table_code = ? ORDER BY created_at DESC LIMIT 10')
          .all(sessionId, sesRow.table_code) as Array<{
          id: string;
          table_code: string;
          method_label: string;
          amount_inr: number;
          split_mode: string;
          status_label: string;
          created_at: string;
        }>;
        payments = payRows.map((p) => ({
          id: p.id,
          tableCode: p.table_code,
          methodLabel: p.method_label,
          amountInr: p.amount_inr,
          splitMode: p.split_mode,
          statusLabel: p.status_label,
          timeLabel: formatRelativeTime(p.created_at),
        }));

        const memRows = db
          .prepare(
            `SELECT g.id, g.nickname, g.avatar_id
             FROM session_members sm
             JOIN guests g ON g.id = sm.guest_id
             WHERE sm.session_id = ?
             ORDER BY sm.joined_at ASC`
          )
          .all(sessionId) as Array<{ id: string; nickname: string; avatar_id: string }>;
        sessionMembers = memRows.map((m) => ({
          guestId: m.id,
          nickname: m.nickname,
          avatarId: m.avatar_id,
        }));
      }
    }

    const reservationRows = db
      .prepare("SELECT * FROM reservations WHERE status IN ('PENDING', 'CONFIRMED', 'SEATED') ORDER BY reserved_for ASC LIMIT 30")
      .all() as unknown as DbReservationRow[];

    return {
      restaurantName: settings.restaurant_name,
      branchName: settings.branch_name,
      menuItems: menuRows.map(mapMenuRow),
      games,
      triviaQuestions,
      tables,
      currentTable,
      diningSession,
      sessionMembers,
      cartItems,
      orders,
      serviceRequests,
      payments,
      reservations: reservationRows.map((r) => mapReservationRow(r, false)),
      indicativeWaitMinutes: computeIndicativeWaitMinutes(sessionId),
      activeRooms,
      tableClashStandings: standings,
      loungeReactionsLog,
    };
  }

  function getOpsSnapshotPayload() {
    const orderRows = db
      .prepare('SELECT * FROM orders ORDER BY placed_at DESC LIMIT 100')
      .all() as Array<{
      id: string;
      session_id: string;
      table_code: string;
      status: string;
      placed_at: string;
      is_priority: number;
      is_demo: number;
    }>;

    const orders = orderRows.map((o) => {
      const lines = db
        .prepare('SELECT * FROM order_items WHERE order_id = ? ORDER BY id ASC')
        .all(o.id) as Array<{
        dish_name: string;
        quantity: number;
        unit_price_inr: number;
        owner_name: string;
        note: string;
        allergens_json: string;
        station: string;
        is_ready: number;
      }>;
      const elapsedMinutes = Math.max(
        0,
        Math.floor((Date.now() - new Date(o.placed_at).getTime()) / 60_000)
      );
      return {
        id: o.id,
        sessionId: o.session_id,
        tableCode: o.table_code,
        status: o.status,
        isPriority: o.is_priority === 1,
        isDemo: o.is_demo === 1,
        placedTimeLabel: formatRelativeTime(o.placed_at),
        elapsedMinutes,
        items: lines.map((l) => ({
          dishName: l.dish_name,
          quantity: l.quantity,
          priceInr: l.unit_price_inr,
          ownerName: l.owner_name,
          note: l.note,
          allergens: JSON.parse(l.allergens_json) as string[],
          station: l.station,
          isReady: l.is_ready === 1,
        })),
      };
    });

    const tableRows = db.prepare('SELECT * FROM tables ORDER BY code ASC').all() as unknown as DbTableRow[];
    const tables = tableRows.map((t) => {
      const cnt = t.active_session_id
        ? (
            db
              .prepare('SELECT COUNT(*) as cnt FROM session_members WHERE session_id = ?')
              .get(t.active_session_id) as { cnt: number }
          ).cnt
        : 0;
      return {
        id: t.id,
        code: t.code,
        zone: t.zone,
        seats: t.seats,
        status: t.status,
        assignedWaiter: t.assigned_waiter,
        activeSessionId: t.active_session_id,
        activeDinersCount: cnt,
        activeGameTitle: t.active_game_title,
      };
    });

    const srRows = db
      .prepare('SELECT * FROM service_requests ORDER BY resolved ASC, created_at DESC LIMIT 60')
      .all() as Array<{
      id: string;
      table_code: string;
      type: string;
      note: string;
      status: string;
      resolved: number;
      created_at: string;
    }>;
    const serviceRequests = srRows.map((sr) => ({
      id: sr.id,
      tableCode: sr.table_code,
      type: sr.type,
      note: sr.note,
      status: sr.status,
      resolved: sr.resolved === 1,
      timeLabel: formatRelativeTime(sr.created_at),
    }));

    const payRows = db
      .prepare('SELECT * FROM payments ORDER BY created_at DESC LIMIT 50')
      .all() as Array<{
      id: string;
      table_code: string;
      method_label: string;
      amount_inr: number;
      split_mode: string;
      status_label: string;
      created_at: string;
      is_demo: number;
    }>;
    const payments = payRows.map((p) => ({
      id: p.id,
      tableCode: p.table_code,
      methodLabel: p.method_label,
      amountInr: p.amount_inr,
      splitMode: p.split_mode,
      statusLabel: p.status_label,
      timeLabel: formatRelativeTime(p.created_at),
      isDemo: p.is_demo === 1,
    }));

    const reservationRows = db
      .prepare('SELECT * FROM reservations ORDER BY reserved_for ASC LIMIT 60')
      .all() as unknown as DbReservationRow[];
    const reservations = reservationRows.map((r) => mapReservationRow(r, true));

    const menuRows = db.prepare('SELECT * FROM menu_items ORDER BY rowid ASC').all() as unknown as DbMenuItemRow[];
    const menuItems = menuRows.map(mapMenuRow);

    return {
      orders,
      tables,
      serviceRequests,
      payments,
      reservations,
      menuItems,
      indicativeWaitMinutes: computeIndicativeWaitMinutes(null),
    };
  }

  function formatGuestView(guest: DbGuestRow) {
    const activeSession = getActiveSessionForGuest(guest);
    const history = db
      .prepare(
        'SELECT game_title, mode_label, score, won, points_earned FROM play_history WHERE guest_id = ? ORDER BY id DESC LIMIT 20'
      )
      .all(guest.id) as Array<{
      game_title: string;
      mode_label: string;
      score: number;
      won: number;
      points_earned: number;
    }>;
    const claimed = activeSession
      ? (
          db
            .prepare('SELECT reward_id FROM claimed_rewards WHERE guest_id = ? AND session_id = ?')
            .all(guest.id, activeSession.id) as Array<{ reward_id: string }>
        ).map((r) => r.reward_id)
      : [];

    return {
      guestId: guest.id,
      guestSecret: guest.guest_secret,
      nickname: guest.nickname,
      avatarId: guest.avatar_id,
      dinePoints: guest.dine_points,
      wins: guest.wins,
      matchesPlayed: guest.matches_played,
      unlockedAchievements: JSON.parse(guest.unlocked_achievements_json) as string[],
      favoriteGameIds: JSON.parse(guest.favorite_games_json) as string[],
      favoriteDishIds: JSON.parse(guest.favorite_dishes_json || '[]') as string[],
      activeSessionId: activeSession?.id ?? null,
      tableId: activeSession?.table_id ?? null,
      tableCode: activeSession?.table_code ?? null,
      playHistory: history.map((h) => ({
        gameTitle: h.game_title,
        modeLabel: h.mode_label,
        score: h.score,
        won: h.won === 1,
        pointsEarned: h.points_earned,
      })),
      claimedRewardIds: claimed,
    };
  }

  function broadcastSessionAndOps(sessionId?: string | null) {
    if (sessionId) {
      io.to(`session:${sessionId}`).emit('session:updated', getSessionPayload(sessionId));
    }
    io.to('ops:staff').emit('ops:updated', getOpsSnapshotPayload());
  }

  function broadcastRoomsList() {
    io.emit('rooms:updated');
  }

  function broadcastRoomStateToMembers(roomCode: string) {
    const socketsInRoom = io.sockets.adapter.rooms.get(`game:${roomCode.toUpperCase()}`);
    if (!socketsInRoom) return;
    for (const socketId of socketsInRoom) {
      const sock = io.sockets.sockets.get(socketId);
      const gid = (sock?.data?.guestId as string | undefined) ?? null;
      const view = getRoomViewForGuest(db, roomCode, gid);
      if (view && sock) {
        sock.emit('room:state', view);
      }
    }
  }

  function requireGuest(req: GuestRequest, res: Response, next: NextFunction) {
    const token =
      (req.headers['x-guest-token'] as string | undefined) ||
      (req.body?.guestSecret as string | undefined);
    if (!token) {
      return res.status(401).json({ error: 'Guest token required.' });
    }
    const guest = db
      .prepare('SELECT * FROM guests WHERE guest_secret = ?')
      .get(token.trim()) as DbGuestRow | undefined;
    if (!guest) {
      return res.status(401).json({ error: 'Invalid guest token.' });
    }
    req.guest = guest;
    return next();
  }

  function resolveStaffSessionFromHeader(req: Request) {
    const auth = req.headers.authorization;
    if (!auth || !auth.startsWith('Bearer ')) return null;
    const token = auth.slice(7).trim();
    if (!token) return null;
    const row = db
      .prepare('SELECT token, role, staff_name, expires_at FROM staff_sessions WHERE token = ?')
      .get(token) as
      | { token: string; role: StaffRole; staff_name: string; expires_at: string }
      | undefined;
    if (!row) return null;
    if (new Date(row.expires_at).getTime() < Date.now()) {
      db.prepare('DELETE FROM staff_sessions WHERE token = ?').run(token);
      return null;
    }
    return { token: row.token, role: row.role, staffName: row.staff_name };
  }

  function requireStaffRole(allowedRoles: StaffRole[]) {
    return (req: StaffRequest, res: Response, next: NextFunction) => {
      const session = resolveStaffSessionFromHeader(req);
      if (!session) {
        return res.status(401).json({ error: 'Staff authentication required.' });
      }
      // OWNER has oversight across Kitchen, Waiter, and Owner operations
      if (session.role !== 'OWNER' && !allowedRoles.includes(session.role)) {
        return res.status(403).json({
          error: `Role ${session.role} does not have permission for this endpoint.`,
        });
      }
      req.staffSession = session;
      return next();
    };
  }

  // ==================== HEALTH & CONFIG ====================

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, service: 'dinesync-web' });
  });

  app.get('/api/wifi', (_req, res) => {
    const s = getRestaurantSettings();
    const config = {
      ssid: s.wifi_ssid,
      security: s.wifi_security,
      password: s.wifi_password,
      hidden: s.wifi_hidden === 1,
    };
    const qrPayload = buildWifiQrPayload(config);
    return res.json({
      restaurantName: s.restaurant_name,
      branchName: s.branch_name,
      ssid: config.ssid,
      security: config.security,
      password: config.security === 'nopass' ? '' : config.password,
      hidden: config.hidden,
      qrPayload,
      captivePortalEnabled: s.captive_portal_enabled === 1,
      captivePortalNote:
        s.captive_portal_note ||
        'Optional router integration only: requires configuring your venue router splash page. The two-QR tabletop sign works on any phone camera.',
      manualInstructions:
        config.security === 'nopass'
          ? `Open your device Wi-Fi settings, choose "${config.ssid}", and connect directly (Open network, no password required).`
          : `Open your device Wi-Fi settings, choose "${config.ssid}", select ${config.security} security, and enter the guest password shown above.`,
    });
  });

  app.get('/api/menu', (_req, res) => {
    const rows = db.prepare('SELECT * FROM menu_items ORDER BY rowid ASC').all() as unknown as DbMenuItemRow[];
    res.json({ menuItems: rows.map(mapMenuRow) });
  });

  // ==================== GUEST IDENTITY & TABLE QR / DINING SESSION ====================

  app.post('/api/guests/bootstrap', (req, res) => {
    const providedSecret =
      (req.headers['x-guest-token'] as string | undefined) ||
      (typeof req.body?.guestSecret === 'string' ? req.body.guestSecret : undefined);
    const autoJoinDefault = Boolean(req.body?.autoJoinDefault);
    const now = new Date().toISOString();

    if (providedSecret) {
      const existing = db
        .prepare('SELECT * FROM guests WHERE guest_secret = ?')
        .get(providedSecret.trim()) as DbGuestRow | undefined;
      if (existing) {
        db.prepare('UPDATE guests SET last_seen_at = ? WHERE id = ?').run(now, existing.id);
        const activeSession = getActiveSessionForGuest(existing);
        if (existing.active_session_id && !activeSession) {
          db.prepare('UPDATE guests SET active_session_id = NULL WHERE id = ?').run(existing.id);
          existing.active_session_id = null;
        }
        return res.json({
          guest: formatGuestView(existing),
          sessionState: getSessionPayload(existing.active_session_id),
          activeRoom: getActiveRoomForGuest(db, existing.id),
        });
      }
    }

    const guestId = generateShortId('gst');
    const guestSecret = generateOpaqueToken(24);
    const requestedNickname =
      typeof req.body?.nickname === 'string' && req.body.nickname.trim()
        ? req.body.nickname.trim().slice(0, 24)
        : `Guest-${guestId.slice(-4).toUpperCase()}`;
    const avatarId =
      typeof req.body?.avatarId === 'string' && req.body.avatarId.trim()
        ? req.body.avatarId.trim()
        : 'fox';

    let initialSessionId: string | null = null;
    if (autoJoinDefault) {
      db.exec('BEGIN IMMEDIATE');
      try {
        const defaultTable = db
          .prepare("SELECT * FROM tables WHERE code = 'T-04'")
          .get() as DbTableRow | undefined;
        if (defaultTable) {
          let sesId = defaultTable.active_session_id;
          if (sesId) {
            const ses = db
              .prepare("SELECT id FROM dining_sessions WHERE id = ? AND status = 'ACTIVE'")
              .get(sesId);
            if (!ses) sesId = null;
          }
          if (!sesId) {
            sesId = generateShortId('ses');
            db.prepare(
              "INSERT INTO dining_sessions (id, table_id, table_code, status, created_at) VALUES (?, ?, ?, 'ACTIVE', ?)"
            ).run(sesId, defaultTable.id, defaultTable.code, now);
            db.prepare('UPDATE tables SET active_session_id = ? WHERE id = ?').run(
              sesId,
              defaultTable.id
            );
          }
          initialSessionId = sesId;
        }
        db.prepare(
          `INSERT INTO guests (
            id, guest_secret, nickname, avatar_id, dine_points, wins, matches_played,
            unlocked_achievements_json, favorite_games_json, active_session_id, created_at, last_seen_at
          ) VALUES (?, ?, ?, ?, 240, 0, 0, ?, ?, ?, ?, ?)`
        ).run(
          guestId,
          guestSecret,
          requestedNickname,
          avatarId,
          JSON.stringify(['first_victory']),
          JSON.stringify(['connect_four', 'guess_the_price', 'food_trivia']),
          initialSessionId,
          now,
          now
        );
        if (initialSessionId) {
          db.prepare(
            'INSERT OR IGNORE INTO session_members (session_id, guest_id, joined_at) VALUES (?, ?, ?)'
          ).run(initialSessionId, guestId, now);
        }
        db.exec('COMMIT');
      } catch (err) {
        db.exec('ROLLBACK');
        throw err;
      }
    } else {
      db.prepare(
        `INSERT INTO guests (
          id, guest_secret, nickname, avatar_id, dine_points, wins, matches_played,
          unlocked_achievements_json, favorite_games_json, active_session_id, created_at, last_seen_at
        ) VALUES (?, ?, ?, ?, 240, 0, 0, ?, ?, NULL, ?, ?)`
      ).run(
        guestId,
        guestSecret,
        requestedNickname,
        avatarId,
        JSON.stringify(['first_victory']),
        JSON.stringify(['connect_four', 'guess_the_price', 'food_trivia']),
        now,
        now
      );
    }

    const created = db.prepare('SELECT * FROM guests WHERE id = ?').get(guestId) as unknown as DbGuestRow;
    return res.status(201).json({
      guest: formatGuestView(created),
      sessionState: getSessionPayload(created.active_session_id),
      activeRoom: getActiveRoomForGuest(db, created.id),
    });
  });

  app.get('/api/tables/qr/:token', (req, res) => {
    const token = paramStr(req.params.token).trim();
    if (!token) {
      return res.status(400).json({ error: 'QR token is required.' });
    }
    const qrRow = db
      .prepare('SELECT * FROM table_qr_tokens WHERE token = ?')
      .get(token) as
      | {
          token: string;
          table_id: string;
          expires_at: string | null;
          revoked_at: string | null;
          created_at: string;
        }
      | undefined;

    if (!qrRow) {
      return res.status(404).json({ error: 'Invalid table QR token.' });
    }
    if (qrRow.revoked_at) {
      return res.status(410).json({ error: 'This table QR code has been revoked by the restaurant.' });
    }
    if (qrRow.expires_at && new Date(qrRow.expires_at).getTime() < Date.now()) {
      return res.status(410).json({ error: 'This table QR code has expired. Please scan the latest table tent.' });
    }

    const table = db.prepare('SELECT * FROM tables WHERE id = ?').get(qrRow.table_id) as
      | DbTableRow
      | undefined;
    if (!table) {
      return res.status(404).json({ error: 'Table not found.' });
    }

    let activeSession: DbDiningSessionRow | null = null;
    if (table.active_session_id) {
      const ses = db
        .prepare("SELECT * FROM dining_sessions WHERE id = ? AND status = 'ACTIVE'")
        .get(table.active_session_id) as DbDiningSessionRow | undefined;
      if (ses) activeSession = ses;
    }

    const settings = getRestaurantSettings();
    const wifiHintConfig = {
      ssid: settings.wifi_ssid,
      security: settings.wifi_security,
      password: settings.wifi_security === 'nopass' ? '' : settings.wifi_password,
      hidden: settings.wifi_hidden === 1,
    };
    return res.json({
      restaurantName: settings.restaurant_name,
      branchName: settings.branch_name,
      table: {
        id: table.id,
        code: table.code,
        zone: table.zone,
        seats: table.seats,
        status: table.status,
      },
      activeSessionId: activeSession?.id ?? null,
      wifiHint: {
        ...wifiHintConfig,
        captivePortalEnabled: settings.captive_portal_enabled === 1,
        captivePortalNote: settings.captive_portal_note || '',
        qrPayload: buildWifiQrPayload(wifiHintConfig),
      },
    });
  });

  app.post('/api/sessions/join', requireGuest, (req: GuestRequest, res) => {
    const guest = req.guest!;
    const qrToken = typeof req.body?.qrToken === 'string' ? req.body.qrToken.trim() : '';
    const explicitSessionId =
      typeof req.body?.sessionId === 'string' ? req.body.sessionId.trim() : '';
    const confirmSwitch = Boolean(req.body?.confirmSwitch);
    const now = new Date().toISOString();

    if (!qrToken && !explicitSessionId) {
      return res.status(400).json({ error: 'A valid qrToken or sessionId is required to join a table.' });
    }

    db.exec('BEGIN IMMEDIATE');
    try {
      let targetTable: DbTableRow | undefined;
      let targetSession: DbDiningSessionRow | undefined;

      if (qrToken) {
        const qrRow = db
          .prepare('SELECT * FROM table_qr_tokens WHERE token = ?')
          .get(qrToken) as
          | { token: string; table_id: string; expires_at: string | null; revoked_at: string | null }
          | undefined;
        if (!qrRow) {
          db.exec('ROLLBACK');
          return res.status(404).json({ error: 'Invalid table QR token.' });
        }
        if (qrRow.revoked_at) {
          db.exec('ROLLBACK');
          return res.status(410).json({ error: 'This table QR token has been revoked.' });
        }
        if (qrRow.expires_at && new Date(qrRow.expires_at).getTime() < Date.now()) {
          db.exec('ROLLBACK');
          return res.status(410).json({ error: 'This table QR token has expired.' });
        }
        targetTable = db.prepare('SELECT * FROM tables WHERE id = ?').get(qrRow.table_id) as
          | DbTableRow
          | undefined;
        if (!targetTable) {
          db.exec('ROLLBACK');
          return res.status(404).json({ error: 'Target table does not exist.' });
        }

        if (targetTable.active_session_id) {
          const existingSes = db
            .prepare('SELECT * FROM dining_sessions WHERE id = ?')
            .get(targetTable.active_session_id) as DbDiningSessionRow | undefined;
          if (existingSes && existingSes.status === 'ACTIVE') {
            targetSession = existingSes;
          }
        }
      } else {
        const ses = db
          .prepare('SELECT * FROM dining_sessions WHERE id = ?')
          .get(explicitSessionId) as DbDiningSessionRow | undefined;
        if (!ses) {
          db.exec('ROLLBACK');
          return res.status(404).json({ error: 'Dining session not found.' });
        }
        if (ses.status === 'CLOSED') {
          db.exec('ROLLBACK');
          return res.status(409).json({
            error: 'This dining session has been closed and no longer accepts new joins.',
            sessionClosed: true,
          });
        }
        targetSession = ses;
        targetTable = db.prepare('SELECT * FROM tables WHERE id = ?').get(ses.table_id) as
          | DbTableRow
          | undefined;
      }

      if (!targetTable) {
        db.exec('ROLLBACK');
        return res.status(404).json({ error: 'Table not found.' });
      }

      const currentActiveSession = getActiveSessionForGuest(guest);
      if (
        currentActiveSession &&
        currentActiveSession.table_id !== targetTable.id &&
        !confirmSwitch
      ) {
        db.exec('ROLLBACK');
        return res.status(409).json({
          requiresSwitchConfirmation: true,
          currentTableCode: currentActiveSession.table_code,
          currentSessionId: currentActiveSession.id,
          targetTableCode: targetTable.code,
          targetTableId: targetTable.id,
          error: `You are currently seated at Table ${currentActiveSession.table_code}. Confirm switch to Table ${targetTable.code}.`,
        });
      }

      if (!targetSession) {
        const newSessionId = generateShortId('ses');
        db.prepare(
          "INSERT INTO dining_sessions (id, table_id, table_code, status, created_at) VALUES (?, ?, ?, 'ACTIVE', ?)"
        ).run(newSessionId, targetTable.id, targetTable.code, now);

        const nextTableStatus =
          targetTable.status === 'Available' || targetTable.status === 'Reserved'
            ? 'Occupied'
            : targetTable.status;

        db.prepare(
          'UPDATE tables SET active_session_id = ?, status = ? WHERE id = ?'
        ).run(newSessionId, nextTableStatus, targetTable.id);

        targetSession = db
          .prepare('SELECT * FROM dining_sessions WHERE id = ?')
          .get(newSessionId) as unknown as DbDiningSessionRow;
      }

      db.prepare('UPDATE guests SET active_session_id = ?, last_seen_at = ? WHERE id = ?').run(
        targetSession.id,
        now,
        guest.id
      );
      db.prepare(
        'INSERT OR IGNORE INTO session_members (session_id, guest_id, joined_at) VALUES (?, ?, ?)'
      ).run(targetSession.id, guest.id, now);

      db.exec('COMMIT');

      const updatedGuest = db.prepare('SELECT * FROM guests WHERE id = ?').get(guest.id) as unknown as DbGuestRow;
      if (currentActiveSession && currentActiveSession.id !== targetSession.id) {
        broadcastSessionAndOps(currentActiveSession.id);
      }
      broadcastSessionAndOps(targetSession.id);

      return res.json({
        guest: formatGuestView(updatedGuest),
        sessionState: getSessionPayload(targetSession.id),
      });
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }
  });

  app.get('/api/state/session', requireGuest, (req: GuestRequest, res) => {
    const guest = req.guest!;
    const activeSession = getActiveSessionForGuest(guest);
    return res.json({
      guest: formatGuestView(guest),
      sessionState: getSessionPayload(activeSession?.id ?? null),
      activeRoom: getActiveRoomForGuest(db, guest.id),
    });
  });

  app.patch('/api/guests/me', requireGuest, (req: GuestRequest, res) => {
    const guest = req.guest!;
    const nickname =
      typeof req.body?.nickname === 'string' && req.body.nickname.trim()
        ? req.body.nickname.trim().slice(0, 24)
        : guest.nickname;
    const avatarId =
      typeof req.body?.avatarId === 'string' && req.body.avatarId.trim()
        ? req.body.avatarId.trim()
        : guest.avatar_id;
    const favoriteGameIds = Array.isArray(req.body?.favoriteGameIds)
      ? req.body.favoriteGameIds.filter((id: unknown): id is string => typeof id === 'string')
      : (JSON.parse(guest.favorite_games_json) as string[]);
    const favoriteDishIds = Array.isArray(req.body?.favoriteDishIds)
      ? req.body.favoriteDishIds.filter((id: unknown): id is string => typeof id === 'string')
      : (JSON.parse(guest.favorite_dishes_json || '[]') as string[]);

    db.prepare(
      'UPDATE guests SET nickname = ?, avatar_id = ?, favorite_games_json = ?, favorite_dishes_json = ?, last_seen_at = ? WHERE id = ?'
    ).run(
      nickname,
      avatarId,
      JSON.stringify(favoriteGameIds),
      JSON.stringify(favoriteDishIds),
      new Date().toISOString(),
      guest.id
    );

    const updated = db.prepare('SELECT * FROM guests WHERE id = ?').get(guest.id) as unknown as DbGuestRow;
    const ses = getActiveSessionForGuest(updated);
    if (ses) broadcastSessionAndOps(ses.id);
    return res.json({ guest: formatGuestView(updated) });
  });

  // ==================== RESERVATIONS ====================

  app.get('/api/reservations', (req, res) => {
    const staff = resolveStaffSessionFromHeader(req);
    const rows = db
      .prepare('SELECT * FROM reservations ORDER BY reserved_for ASC LIMIT 80')
      .all() as unknown as DbReservationRow[];
    return res.json({
      reservations: rows.map((r) => mapReservationRow(r, Boolean(staff))),
    });
  });

  app.post('/api/reservations', (req, res) => {
    const guestName = typeof req.body?.guestName === 'string' ? req.body.guestName.trim().slice(0, 48) : '';
    const guestContact = typeof req.body?.guestContact === 'string' ? req.body.guestContact.trim().slice(0, 48) : '';
    const tableCode = typeof req.body?.tableCode === 'string' ? req.body.tableCode.trim().toUpperCase() : '';
    const partySize = Number(req.body?.partySize);
    const reservedForRaw = typeof req.body?.reservedFor === 'string' ? req.body.reservedFor.trim() : '';
    const durationMinutes = Math.max(30, Math.min(240, Number(req.body?.durationMinutes) || 90));
    const notes = typeof req.body?.notes === 'string' ? req.body.notes.trim().slice(0, 160) : '';

    if (!guestName) {
      return res.status(400).json({ error: 'Guest name is required for a reservation.' });
    }
    if (!tableCode) {
      return res.status(400).json({ error: 'Table code is required.' });
    }
    if (!Number.isInteger(partySize) || partySize < 1) {
      return res.status(400).json({ error: 'Party size must be a positive whole number.' });
    }
    const reservedDate = new Date(reservedForRaw);
    if (!reservedForRaw || Number.isNaN(reservedDate.getTime())) {
      return res.status(400).json({ error: 'A valid reservation date/time is required.' });
    }

    const table = db.prepare('SELECT * FROM tables WHERE code = ?').get(tableCode) as DbTableRow | undefined;
    if (!table) {
      return res.status(404).json({ error: `Table ${tableCode} not found.` });
    }
    if (partySize > table.seats) {
      return res.status(400).json({
        error: `Party size (${partySize}) exceeds Table ${table.code} capacity (${table.seats} seats).`,
      });
    }

    const reqStartMs = reservedDate.getTime();
    const reqEndMs = reqStartMs + durationMinutes * 60_000;

    const existingRows = db
      .prepare(
        "SELECT * FROM reservations WHERE table_id = ? AND status IN ('PENDING', 'CONFIRMED', 'SEATED')"
      )
      .all(table.id) as unknown as DbReservationRow[];

    const conflict = existingRows.find((r) => {
      const exStartMs = new Date(r.reserved_for).getTime();
      const exEndMs = exStartMs + r.duration_minutes * 60_000;
      return exStartMs < reqEndMs && reqStartMs < exEndMs;
    });

    if (conflict) {
      return res.status(409).json({
        error: `Table ${table.code} already has an overlapping reservation (${conflict.guest_name}) around that time.`,
      });
    }

    const resId = generateShortId('res');
    const now = new Date().toISOString();
    const staff = resolveStaffSessionFromHeader(req);
    const initialStatus = staff ? 'CONFIRMED' : 'PENDING';

    db.prepare(
      `INSERT INTO reservations (id, table_id, table_code, guest_name, guest_contact, party_size, reserved_for, duration_minutes, status, notes, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      resId,
      table.id,
      table.code,
      guestName,
      guestContact,
      partySize,
      reservedDate.toISOString(),
      durationMinutes,
      initialStatus,
      notes,
      now
    );

    if (table.status === 'Available' && reqStartMs - Date.now() <= 2 * 3600_000) {
      db.prepare("UPDATE tables SET status = 'Reserved' WHERE id = ?").run(table.id);
    }

    const created = db.prepare('SELECT * FROM reservations WHERE id = ?').get(resId) as unknown as DbReservationRow;
    broadcastSessionAndOps(table.active_session_id);
    return res.status(201).json({
      reservation: mapReservationRow(created, Boolean(staff)),
    });
  });

  app.patch(
    '/api/ops/reservations/:reservationId',
    requireStaffRole(['WAITER', 'OWNER']),
    (req, res) => {
      const reservationId = paramStr(req.params.reservationId);
      const statusRaw = typeof req.body?.status === 'string' ? req.body.status.trim().toUpperCase() : '';
      if (!['PENDING', 'CONFIRMED', 'SEATED', 'CANCELLED'].includes(statusRaw)) {
        return res.status(400).json({ error: 'Invalid reservation status.' });
      }
      const existing = db.prepare('SELECT * FROM reservations WHERE id = ?').get(reservationId) as
        | DbReservationRow
        | undefined;
      if (!existing) {
        return res.status(404).json({ error: 'Reservation not found.' });
      }

      db.prepare('UPDATE reservations SET status = ? WHERE id = ?').run(statusRaw, reservationId);
      const table = db.prepare('SELECT * FROM tables WHERE id = ?').get(existing.table_id) as DbTableRow | undefined;
      if (table) {
        if (statusRaw === 'SEATED' && (table.status === 'Available' || table.status === 'Reserved')) {
          db.prepare("UPDATE tables SET status = 'Occupied' WHERE id = ?").run(table.id);
        } else if (statusRaw === 'CANCELLED' && table.status === 'Reserved' && !table.active_session_id) {
          db.prepare("UPDATE tables SET status = 'Available' WHERE id = ?").run(table.id);
        } else if (statusRaw === 'CONFIRMED' && table.status === 'Available') {
          db.prepare("UPDATE tables SET status = 'Reserved' WHERE id = ?").run(table.id);
        }
        broadcastSessionAndOps(table.active_session_id);
      }
      return res.json(getOpsSnapshotPayload());
    }
  );

  // ==================== SHARED CART, ORDERS, SERVICE REQUESTS, BILLING ====================

  app.post('/api/cart/items', requireGuest, (req: GuestRequest, res) => {
    const guest = req.guest!;
    const ses = getActiveSessionForGuest(guest);
    if (!ses) {
      return res.status(409).json({ error: 'Please scan or select a table before adding items to cart.' });
    }

    const menuItemId = typeof req.body?.menuItemId === 'string' ? req.body.menuItemId.trim() : '';
    const customNote =
      typeof req.body?.customizationNote === 'string'
        ? req.body.customizationNote.trim().slice(0, 120)
        : '';
    const ownerName =
      typeof req.body?.ownerName === 'string' && req.body.ownerName.trim()
        ? req.body.ownerName.trim().slice(0, 32)
        : guest.nickname;

    const dish = db.prepare('SELECT * FROM menu_items WHERE id = ?').get(menuItemId) as
      | DbMenuItemRow
      | undefined;
    if (!dish) {
      return res.status(404).json({ error: 'Menu item not found.' });
    }
    if (dish.is_available !== 1 || dish.stock_qty <= 0) {
      return res.status(409).json({ error: `${dish.name} is currently sold out.` });
    }

    const totalCartRow = db
      .prepare('SELECT COALESCE(SUM(quantity), 0) as total FROM cart_items WHERE session_id = ? AND menu_item_id = ?')
      .get(ses.id, menuItemId) as { total: number };
    if (totalCartRow.total + 1 > dish.stock_qty) {
      return res.status(409).json({
        error: `Only ${dish.stock_qty} portion(s) of ${dish.name} left in kitchen stock.`,
      });
    }

    const existing = db
      .prepare(
        `SELECT id, quantity FROM cart_items
         WHERE session_id = ? AND menu_item_id = ? AND owner_name = ? AND customization_note = ?`
      )
      .get(ses.id, menuItemId, ownerName, customNote) as { id: string; quantity: number } | undefined;

    if (existing) {
      db.prepare('UPDATE cart_items SET quantity = quantity + 1 WHERE id = ?').run(existing.id);
    } else {
      db.prepare(
        `INSERT INTO cart_items (id, session_id, guest_id, owner_name, menu_item_id, quantity, customization_note, created_at)
         VALUES (?, ?, ?, ?, ?, 1, ?, ?)`
      ).run(generateShortId('crt'), ses.id, guest.id, ownerName, menuItemId, customNote, new Date().toISOString());
    }

    broadcastSessionAndOps(ses.id);
    return res.status(201).json({ sessionState: getSessionPayload(ses.id) });
  });

  app.patch('/api/cart/items/:cartItemId', requireGuest, (req: GuestRequest, res) => {
    const guest = req.guest!;
    const ses = getActiveSessionForGuest(guest);
    if (!ses) {
      return res.status(409).json({ error: 'No active dining session.' });
    }
    const delta = Number(req.body?.delta);
    if (!Number.isInteger(delta) || delta === 0 || Math.abs(delta) > 20) {
      return res.status(400).json({ error: 'Invalid quantity delta.' });
    }

    const existing = db
      .prepare('SELECT id, menu_item_id, quantity FROM cart_items WHERE id = ? AND session_id = ?')
      .get(paramStr(req.params.cartItemId), ses.id) as
      | { id: string; menu_item_id: string; quantity: number }
      | undefined;
    if (!existing) {
      return res.status(404).json({ error: 'Cart item not found in your table session.' });
    }

    const nextQty = existing.quantity + delta;
    if (delta > 0) {
      const dish = db.prepare('SELECT name, stock_qty, is_available FROM menu_items WHERE id = ?').get(existing.menu_item_id) as
        | { name: string; stock_qty: number; is_available: number }
        | undefined;
      const totalCartRow = db
        .prepare('SELECT COALESCE(SUM(quantity), 0) as total FROM cart_items WHERE session_id = ? AND menu_item_id = ?')
        .get(ses.id, existing.menu_item_id) as { total: number };
      if (!dish || dish.is_available !== 1 || totalCartRow.total + delta > dish.stock_qty) {
        return res.status(409).json({
          error: `Only ${dish?.stock_qty ?? 0} portion(s) of ${dish?.name ?? 'dish'} left in stock.`,
        });
      }
    }

    if (nextQty <= 0) {
      db.prepare('DELETE FROM cart_items WHERE id = ?').run(existing.id);
    } else {
      db.prepare('UPDATE cart_items SET quantity = ? WHERE id = ?').run(nextQty, existing.id);
    }

    broadcastSessionAndOps(ses.id);
    return res.json({ sessionState: getSessionPayload(ses.id) });
  });

  app.post('/api/orders', requireGuest, (req: GuestRequest, res) => {
    const guest = req.guest!;
    const ses = getActiveSessionForGuest(guest);
    if (!ses) {
      return res.status(409).json({ error: 'Join an active table session before placing an order.' });
    }

    const rawIdemKey =
      (typeof req.body?.idempotencyKey === 'string' ? req.body.idempotencyKey : undefined) ||
      (typeof req.headers['idempotency-key'] === 'string'
        ? req.headers['idempotency-key']
        : undefined);
    const idempotencyKey =
      rawIdemKey && rawIdemKey.trim() ? rawIdemKey.trim().slice(0, 80) : null;

    const now = new Date().toISOString();
    db.exec('BEGIN IMMEDIATE');
    try {
      if (idempotencyKey) {
        const existingOrder = db
          .prepare('SELECT id FROM orders WHERE session_id = ? AND idempotency_key = ?')
          .get(ses.id, idempotencyKey) as { id: string } | undefined;
        if (existingOrder) {
          db.exec('ROLLBACK');
          return res.status(200).json({
            orderId: existingOrder.id,
            deduplicated: true,
            sessionState: getSessionPayload(ses.id),
          });
        }
      }

      const cartRows = db
        .prepare(
          `SELECT c.id as cart_id, c.quantity, c.owner_name, c.guest_id, c.customization_note,
                  m.id as menu_id, m.name, m.price_inr, m.allergens_json, m.station, m.is_available, m.stock_qty
           FROM cart_items c
           JOIN menu_items m ON m.id = c.menu_item_id
           WHERE c.session_id = ?`
        )
        .all(ses.id) as Array<{
        cart_id: string;
        quantity: number;
        owner_name: string;
        guest_id: string;
        customization_note: string;
        menu_id: string;
        name: string;
        price_inr: number;
        allergens_json: string;
        station: string;
        is_available: number;
        stock_qty: number;
      }>;

      if (cartRows.length === 0) {
        db.exec('ROLLBACK');
        return res.status(400).json({ error: 'Shared table cart is empty.' });
      }

      const qtyByDish = new Map<string, { name: string; totalQty: number; isAvailable: number; stockQty: number }>();
      for (const row of cartRows) {
        const prev = qtyByDish.get(row.menu_id);
        qtyByDish.set(row.menu_id, {
          name: row.name,
          totalQty: (prev?.totalQty ?? 0) + row.quantity,
          isAvailable: row.is_available,
          stockQty: row.stock_qty,
        });
      }

      for (const info of qtyByDish.values()) {
        if (info.isAvailable !== 1 || info.stockQty <= 0) {
          db.exec('ROLLBACK');
          return res.status(409).json({
            error: `${info.name} became sold out. Please remove it before ordering.`,
          });
        }
        if (info.totalQty > info.stockQty) {
          db.exec('ROLLBACK');
          return res.status(409).json({
            error: `Insufficient kitchen stock for ${info.name} (${info.stockQty} left, ${info.totalQty} requested).`,
          });
        }
      }

      const maxSeqRow = db.prepare('SELECT COALESCE(MAX(seq_num), 105) as max_seq FROM orders').get() as {
        max_seq: number;
      };
      let nextSeq = maxSeqRow.max_seq + 1;
      let orderId = `UF-${nextSeq}`;
      while (db.prepare('SELECT 1 FROM orders WHERE id = ?').get(orderId)) {
        nextSeq += 1;
        orderId = `UF-${nextSeq}`;
      }

      db.prepare(
        `INSERT INTO orders (id, seq_num, session_id, table_id, table_code, guest_id, status, placed_at, is_priority, is_demo, idempotency_key)
         VALUES (?, ?, ?, ?, ?, ?, 'New', ?, 0, 0, ?)`
      ).run(orderId, nextSeq, ses.id, ses.table_id, ses.table_code, guest.id, now, idempotencyKey);

      const insertItem = db.prepare(
        `INSERT INTO order_items (
          order_id, menu_item_id, dish_name, unit_price_inr, quantity, owner_name, guest_id, note, allergens_json, station, is_ready
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0)`
      );

      for (const line of cartRows) {
        insertItem.run(
          orderId,
          line.menu_id,
          line.name,
          line.price_inr,
          line.quantity,
          line.owner_name,
          line.guest_id,
          line.customization_note,
          line.allergens_json,
          line.station
        );
      }

      const updateStock = db.prepare(
        `UPDATE menu_items
         SET stock_qty = MAX(0, stock_qty - ?),
             is_available = CASE WHEN stock_qty - ? <= 0 THEN 0 ELSE is_available END
         WHERE id = ?`
      );
      for (const [dishId, info] of qtyByDish.entries()) {
        updateStock.run(info.totalQty, info.totalQty, dishId);
      }

      db.prepare('DELETE FROM cart_items WHERE session_id = ?').run(ses.id);
      db.prepare("UPDATE tables SET status = 'Ordering' WHERE id = ?").run(ses.table_id);

      db.exec('COMMIT');
      io.emit('catalog:updated');
      broadcastSessionAndOps(ses.id);

      return res.status(201).json({
        orderId,
        sessionState: getSessionPayload(ses.id),
      });
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }
  });

  app.post('/api/service-requests', requireGuest, (req: GuestRequest, res) => {
    const guest = req.guest!;
    const ses = getActiveSessionForGuest(guest);
    if (!ses) {
      return res.status(409).json({ error: 'Join an active table session to notify a waiter.' });
    }
    const type = typeof req.body?.type === 'string' ? req.body.type.trim() : '';
    const note = typeof req.body?.note === 'string' ? req.body.note.trim().slice(0, 140) : '';
    if (!type) {
      return res.status(400).json({ error: 'Service request type is required.' });
    }

    const reqId = generateShortId('sr');
    const now = new Date().toISOString();
    db.prepare(
      `INSERT INTO service_requests (id, session_id, table_id, table_code, guest_id, type, note, status, resolved, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'PENDING', 0, ?)`
    ).run(reqId, ses.id, ses.table_id, ses.table_code, guest.id, type, note || type, now);

    db.prepare("UPDATE tables SET status = 'Needs Attention' WHERE id = ?").run(ses.table_id);
    broadcastSessionAndOps(ses.id);

    return res.status(201).json({ requestId: reqId, sessionState: getSessionPayload(ses.id) });
  });

  app.post('/api/payments/sandbox', requireGuest, (req: GuestRequest, res) => {
    const guest = req.guest!;
    const ses = getActiveSessionForGuest(guest);
    if (!ses) {
      return res.status(409).json({ error: 'No active dining session for payment.' });
    }

    const methodLabel =
      typeof req.body?.methodLabel === 'string' && req.body.methodLabel.trim()
        ? req.body.methodLabel.trim().slice(0, 40)
        : 'UPI Sandbox';
    const splitMode =
      typeof req.body?.splitMode === 'string' && req.body.splitMode.trim()
        ? req.body.splitMode.trim()
        : 'Full Table Bill';
    const splitPeople = Math.max(2, Math.min(12, Number(req.body?.splitPeople) || 2));

    db.exec('BEGIN IMMEDIATE');
    try {
      const activeOrders = db
        .prepare("SELECT id FROM orders WHERE session_id = ? AND status != 'Completed'")
        .all(ses.id) as Array<{ id: string }>;
      if (activeOrders.length === 0) {
        db.exec('ROLLBACK');
        return res.status(400).json({ error: 'No active unpaid orders on this table.' });
      }

      const allLines = db
        .prepare(
          `SELECT oi.unit_price_inr, oi.quantity, oi.guest_id, oi.owner_name
           FROM order_items oi
           JOIN orders o ON o.id = oi.order_id
           WHERE o.session_id = ? AND o.status != 'Completed'`
        )
        .all(ses.id) as Array<{
        unit_price_inr: number;
        quantity: number;
        guest_id: string | null;
        owner_name: string;
      }>;

      const fullTotalInr = allLines.reduce((sum, l) => sum + l.unit_price_inr * l.quantity, 0);
      const myItemsTotalInr = allLines
        .filter((l) => l.guest_id === guest.id || l.owner_name === guest.nickname || l.owner_name === 'You')
        .reduce((sum, l) => sum + l.unit_price_inr * l.quantity, 0);

      const amountInr =
        splitMode === 'Full Table Bill'
          ? fullTotalInr
          : splitMode === 'Equal Split'
          ? Math.floor(fullTotalInr / splitPeople)
          : myItemsTotalInr;

      if (amountInr <= 0) {
        db.exec('ROLLBACK');
        return res.status(400).json({ error: 'Calculated payable amount is ₹0.' });
      }

      const payId = `PAY-${crypto.randomInt(1000, 9999)}`;
      const now = new Date().toISOString();
      db.prepare(
        `INSERT INTO payments (id, session_id, table_code, guest_id, method_label, split_mode, amount_inr, status_label, created_at, is_demo)
         VALUES (?, ?, ?, ?, ?, ?, ?, 'Verified (Sandbox)', ?, 0)`
      ).run(payId, ses.id, ses.table_code, guest.id, methodLabel, splitMode, amountInr, now);

      if (splitMode === 'Full Table Bill') {
        db.prepare("UPDATE orders SET status = 'Completed' WHERE session_id = ?").run(ses.id);
        db.prepare("UPDATE tables SET status = 'Occupied' WHERE id = ?").run(ses.table_id);
      }

      db.exec('COMMIT');
      broadcastSessionAndOps(ses.id);
      return res.status(201).json({ paymentId: payId, amountInr, sessionState: getSessionPayload(ses.id) });
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }
  });

  app.post('/api/feedback', requireGuest, (req: GuestRequest, res) => {
    const guest = req.guest!;
    const ses = getActiveSessionForGuest(guest);
    const orderId = typeof req.body?.orderId === 'string' ? req.body.orderId.trim() : 'UF-GENERAL';
    const foodRating = Math.max(1, Math.min(5, Number(req.body?.foodRating) || 5));
    const serviceRating = Math.max(1, Math.min(5, Number(req.body?.serviceRating) || 5));
    const ambienceRating = Math.max(1, Math.min(5, Number(req.body?.ambienceRating) || 5));
    const comment = typeof req.body?.comment === 'string' ? req.body.comment.trim().slice(0, 400) : '';
    const now = new Date().toISOString();

    db.exec('BEGIN IMMEDIATE');
    try {
      const fbId = generateShortId('fb');
      db.prepare(
        `INSERT INTO feedback (id, session_id, order_id, guest_id, food_rating, service_rating, ambience_rating, comment, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(fbId, ses?.id ?? null, orderId, guest.id, foodRating, serviceRating, ambienceRating, comment, now);

      const refKey = `feedback:${guest.id}:${orderId}`;
      const ledgerRes = db
        .prepare(
          `INSERT OR IGNORE INTO reward_ledger (guest_id, reference_key, points_delta, reason, created_at)
           VALUES (?, ?, 25, 'Dining Feedback Bonus', ?)`
        )
        .run(guest.id, refKey, now);

      if (ledgerRes.changes > 0) {
        db.prepare('UPDATE guests SET dine_points = dine_points + 25 WHERE id = ?').run(guest.id);
      }
      db.exec('COMMIT');
      const updated = db.prepare('SELECT * FROM guests WHERE id = ?').get(guest.id) as unknown as DbGuestRow;
      return res.status(201).json({
        guest: formatGuestView(updated),
        pointsAwarded: ledgerRes.changes > 0 ? 25 : 0,
      });
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }
  });

  // ==================== SOLO GAME REWARDS & LOUNGE REACTIONS ====================

  app.post('/api/games/solo-complete', requireGuest, (req: GuestRequest, res) => {
    const guest = req.guest!;
    const gameId = typeof req.body?.gameId === 'string' ? req.body.gameId.trim() : '';
    const modeLabel = typeof req.body?.modeLabel === 'string' ? req.body.modeLabel.trim() : 'Solo vs Bot';
    const score = Math.max(0, Math.min(10_000, Number(req.body?.score) || 0));
    const didWin = Boolean(req.body?.didWin);
    const clientMatchId =
      typeof req.body?.clientMatchId === 'string' && req.body.clientMatchId.trim()
        ? req.body.clientMatchId.trim()
        : generateShortId('solo');
    const extraAchievementId =
      typeof req.body?.extraAchievementId === 'string' ? req.body.extraAchievementId : undefined;

    const game = gameRegistry.find((g) => g.id === gameId);
    if (!game) {
      return res.status(404).json({ error: 'Unknown game.' });
    }

    const earnedBase = didWin ? game.dinePointsReward : Math.max(10, Math.floor(game.dinePointsReward / 3));
    const unlockedList = new Set(JSON.parse(guest.unlocked_achievements_json) as string[]);
    let newlyUnlockedTitle: string | undefined;
    let bonusFromAchievement = 0;

    const checks: Array<{ id: string; title: string; bonus: number; cond: boolean }> = [
      { id: 'first_victory', title: 'First Victory', bonus: 50, cond: didWin },
      { id: 'quiz_master', title: 'Quiz Master', bonus: 80, cond: game.id === 'food_trivia' && score >= 400 },
      { id: 'word_wizard', title: 'Word Wizard', bonus: 60, cond: game.id === 'word_scramble' && didWin },
      { id: 'drawing_expert', title: 'Drawing Expert', bonus: 65, cond: game.id === 'sketch_guess' },
      {
        id: 'table_champion',
        title: 'Table Champion',
        bonus: 100,
        cond: game.category === 'Restaurant Challenges' && didWin,
      },
    ];
    if (extraAchievementId) {
      checks.push({ id: extraAchievementId, title: 'Reaction Champion', bonus: 75, cond: true });
    }

    for (const c of checks) {
      if (c.cond && !unlockedList.has(c.id)) {
        unlockedList.add(c.id);
        newlyUnlockedTitle = c.title;
        bonusFromAchievement += c.bonus;
      }
    }

    const totalEarned = earnedBase + bonusFromAchievement;
    const now = new Date().toISOString();

    db.exec('BEGIN IMMEDIATE');
    try {
      const refKey = `solo:${guest.id}:${clientMatchId}`;
      const ledgerRes = db
        .prepare(
          `INSERT OR IGNORE INTO reward_ledger (guest_id, reference_key, points_delta, reason, created_at)
           VALUES (?, ?, ?, ?, ?)`
        )
        .run(guest.id, refKey, totalEarned, `${game.title} (${modeLabel})`, now);

      if (ledgerRes.changes > 0) {
        db.prepare(
          `UPDATE guests
           SET dine_points = dine_points + ?,
               wins = wins + ?,
               matches_played = matches_played + 1,
               unlocked_achievements_json = ?
           WHERE id = ?`
        ).run(
          totalEarned,
          didWin ? 1 : 0,
          JSON.stringify(Array.from(unlockedList)),
          guest.id
        );

        db.prepare(
          `INSERT INTO play_history (guest_id, game_id, game_title, mode_label, score, won, points_earned, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
        ).run(guest.id, game.id, game.title, modeLabel, score, didWin ? 1 : 0, totalEarned, now);
      }

      db.exec('COMMIT');
      const updated = db.prepare('SELECT * FROM guests WHERE id = ?').get(guest.id) as unknown as DbGuestRow;
      const ses = getActiveSessionForGuest(updated);
      if (ses) broadcastSessionAndOps(ses.id);

      return res.json({
        guest: formatGuestView(updated),
        dinePointsEarned: ledgerRes.changes > 0 ? totalEarned : 0,
        unlockedAchievementTitle: newlyUnlockedTitle,
      });
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }
  });

  app.post('/api/rewards/claim', requireGuest, (req: GuestRequest, res) => {
    const guest = req.guest!;
    const rewardId = typeof req.body?.rewardId === 'string' ? req.body.rewardId.trim() : '';
    const reward = initialRewards.find((r) => r.id === rewardId);
    if (!reward) {
      return res.status(404).json({ error: 'Reward not found.' });
    }
    const ses = getActiveSessionForGuest(guest);
    const sessionScope = ses?.id ?? 'global';
    const now = new Date().toISOString();

    db.exec('BEGIN IMMEDIATE');
    try {
      const freshGuest = db.prepare('SELECT * FROM guests WHERE id = ?').get(guest.id) as unknown as DbGuestRow;
      if (freshGuest.dine_points < reward.pointsCost) {
        db.exec('ROLLBACK');
        return res.status(400).json({ error: 'Not enough DinePoints to redeem this reward.' });
      }
      const already = db
        .prepare('SELECT 1 FROM claimed_rewards WHERE guest_id = ? AND reward_id = ? AND session_id = ?')
        .get(guest.id, rewardId, sessionScope);
      if (already) {
        db.exec('ROLLBACK');
        return res.status(409).json({ error: 'Reward already redeemed in this session.' });
      }

      db.prepare(
        'INSERT INTO claimed_rewards (guest_id, reward_id, session_id, claimed_at) VALUES (?, ?, ?, ?)'
      ).run(guest.id, rewardId, sessionScope, now);

      db.prepare(
        `INSERT INTO reward_ledger (guest_id, reference_key, points_delta, reason, created_at)
         VALUES (?, ?, ?, ?, ?)`
      ).run(guest.id, `claim:${guest.id}:${rewardId}:${sessionScope}`, -reward.pointsCost, `Redeemed ${reward.title}`, now);

      db.prepare('UPDATE guests SET dine_points = dine_points - ? WHERE id = ?').run(
        reward.pointsCost,
        guest.id
      );

      db.exec('COMMIT');
      const updated = db.prepare('SELECT * FROM guests WHERE id = ?').get(guest.id) as unknown as DbGuestRow;
      return res.json({ guest: formatGuestView(updated), reward });
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }
  });

  app.post('/api/lounge/reactions', requireGuest, (req: GuestRequest, res) => {
    const guest = req.guest!;
    const ses = getActiveSessionForGuest(guest);
    const reaction = typeof req.body?.reaction === 'string' ? req.body.reaction.trim().slice(0, 60) : '';
    if (!reaction) return res.status(400).json({ error: 'Reaction text required.' });

    db.prepare(
      'INSERT INTO lounge_reactions (guest_id, nickname, table_code, reaction, created_at) VALUES (?, ?, ?, ?, ?)'
    ).run(guest.id, guest.nickname, ses?.table_code ?? 'Lobby', reaction, new Date().toISOString());

    io.emit('lounge:updated');
    return res.status(201).json({ ok: true });
  });

  // ==================== ONLINE MULTIPLAYER ROOMS ====================

  function scheduleRoomStartCountdown(roomCode: string, countdownMs: number) {
    if (countdownMs <= 0) return;
    const timer = setTimeout(() => {
      pendingTimers.delete(timer);
      try {
        if (promoteStartingRoomIfReady(db, roomCode)) {
          broadcastRoomStateToMembers(roomCode);
          broadcastRoomsList();
        }
      } catch {
        // ignore if db already closed
      }
    }, countdownMs + 30);
    pendingTimers.add(timer);
  }

  app.get('/api/rooms', (req, res) => {
    const token = req.headers['x-guest-token'] as string | undefined;
    const guest = token
      ? (db.prepare('SELECT active_session_id FROM guests WHERE guest_secret = ?').get(token.trim()) as
          | { active_session_id: string | null }
          | undefined)
      : undefined;
    const requesterSessionId = guest?.active_session_id ?? null;

    const rows = db
      .prepare(
        "SELECT * FROM game_rooms WHERE status IN ('WAITING', 'STARTING', 'PLAYING') ORDER BY created_at DESC LIMIT 30"
      )
      .all() as Array<{
      id: string;
      room_code: string;
      game_id: string;
      game_title: string;
      host_name: string;
      table_code: string;
      session_id: string | null;
      mode: string;
      visibility: string;
      min_players: number;
      max_players: number;
      status: string;
      expires_at: string;
    }>;

    const rooms = rows
      .filter((r) => new Date(r.expires_at).getTime() > Date.now())
      .filter(
        (r) =>
          r.visibility === 'CROSS_TABLE' ||
          !r.session_id ||
          !requesterSessionId ||
          r.session_id === requesterSessionId
      )
      .map((r) => {
        const players = db
          .prepare('SELECT nickname FROM game_room_players WHERE room_id = ? ORDER BY seat_index ASC')
          .all(r.id) as Array<{ nickname: string }>;
        return {
          id: r.id,
          roomCode: r.room_code,
          gameId: r.game_id,
          gameTitle: r.game_title,
          hostName: r.host_name,
          tableCode: r.table_code,
          mode: r.mode,
          visibility: r.visibility === 'CROSS_TABLE' ? 'CROSS_TABLE' : 'TABLE',
          currentPlayers: players.length,
          minPlayers: r.min_players ?? 2,
          maxPlayers: r.max_players,
          isDemoRoom: false,
          status: r.status,
          participants: players.map((p) => p.nickname),
        };
      });

    res.json({ rooms });
  });

  app.post('/api/rooms', requireGuest, (req: GuestRequest, res) => {
    const guest = req.guest!;
    const ses = getActiveSessionForGuest(guest);
    const gameId = typeof req.body?.gameId === 'string' ? req.body.gameId.trim() : '';
    const mode = typeof req.body?.mode === 'string' ? req.body.mode.trim() : 'Play with Your Table';
    const visibility =
      req.body?.visibility === 'CROSS_TABLE' ? 'CROSS_TABLE' : 'TABLE';

    if (!ONLINE_MULTIPLAYER_GAME_IDS.has(gameId)) {
      return res.status(400).json({
        error:
          'Online server-authoritative multiplayer rooms are supported for Tic-Tac-Toe, Connect Four, Rock Paper Scissors, Chess, Ludo, Quiz Arena, Word Scramble, and Reaction Rush.',
      });
    }

    const room = createMultiplayerRoom(db, {
      gameId: gameId as OnlineMultiplayerGameId,
      guestId: guest.id,
      nickname: guest.nickname,
      avatarId: guest.avatar_id,
      tableCode: ses?.table_code ?? 'Lobby',
      sessionId: ses?.id ?? null,
      mode,
      visibility,
    });

    broadcastRoomsList();
    return res.status(201).json({ room });
  });

  app.get('/api/rooms/:roomCode', (req, res) => {
    const token = req.headers['x-guest-token'] as string | undefined;
    const guest = token
      ? (db.prepare('SELECT id FROM guests WHERE guest_secret = ?').get(token.trim()) as
          | { id: string }
          | undefined)
      : undefined;
    const roomCode = paramStr(req.params.roomCode);
    const view = getRoomViewForGuest(db, roomCode, guest?.id ?? null);
    if (!view) {
      return res.status(404).json({ error: 'Room not found.' });
    }
    return res.json({ room: view });
  });

  app.post('/api/rooms/:roomCode/join', requireGuest, (req: GuestRequest, res) => {
    const guest = req.guest!;
    const ses = getActiveSessionForGuest(guest);
    const roomCode = paramStr(req.params.roomCode);
    const result = joinMultiplayerRoom(db, {
      roomCode,
      guestId: guest.id,
      nickname: guest.nickname,
      avatarId: guest.avatar_id,
      sessionId: ses?.id ?? null,
    });

    if (!result.ok) {
      return res.status(result.code).json({ error: result.error });
    }
    broadcastRoomsList();
    broadcastRoomStateToMembers(result.room.roomCode);
    return res.json({ room: result.room });
  });

  app.post('/api/rooms/:roomCode/ready', requireGuest, (req: GuestRequest, res) => {
    const guest = req.guest!;
    const roomCode = paramStr(req.params.roomCode);
    const explicitReady = typeof req.body?.ready === 'boolean' ? req.body.ready : undefined;
    const result = toggleRoomReady(db, roomCode, guest.id, explicitReady);
    if (!result.ok) {
      return res.status(result.code).json({ error: result.error });
    }
    broadcastRoomStateToMembers(result.room.roomCode);
    broadcastRoomsList();
    return res.json({ room: result.room });
  });

  app.post('/api/rooms/:roomCode/start', requireGuest, (req: GuestRequest, res) => {
    const guest = req.guest!;
    const roomCode = paramStr(req.params.roomCode);
    const countdownMs =
      typeof req.body?.countdownMs === 'number' ? req.body.countdownMs : 3000;
    const result = startMultiplayerRoom(db, roomCode, guest.id, countdownMs);
    if (!result.ok) {
      return res.status(result.code).json({ error: result.error });
    }
    broadcastRoomStateToMembers(result.room.roomCode);
    broadcastRoomsList();
    scheduleRoomStartCountdown(result.room.roomCode, result.countdownMs);
    return res.json({ room: result.room });
  });

  app.post('/api/rooms/:roomCode/move', requireGuest, (req: GuestRequest, res) => {
    const guest = req.guest!;
    const roomCode = paramStr(req.params.roomCode);
    const outcome = applyMultiplayerMove(db, roomCode, guest.id, {
      expectedVersion:
        typeof req.body?.expectedVersion === 'number' ? req.body.expectedVersion : undefined,
      cellIndex: typeof req.body?.cellIndex === 'number' ? req.body.cellIndex : undefined,
      column: typeof req.body?.column === 'number' ? req.body.column : undefined,
      choice: req.body?.choice,
      from: typeof req.body?.from === 'number' ? req.body.from : undefined,
      to: typeof req.body?.to === 'number' ? req.body.to : undefined,
      promotion: req.body?.promotion,
      resign: Boolean(req.body?.resign),
      action: req.body?.action,
      tokenIndex: typeof req.body?.tokenIndex === 'number' ? req.body.tokenIndex : undefined,
      answerIndex: typeof req.body?.answerIndex === 'number' ? req.body.answerIndex : undefined,
      guessWord: typeof req.body?.guessWord === 'string' ? req.body.guessWord : undefined,
      usedHint: Boolean(req.body?.usedHint),
      skip: Boolean(req.body?.skip),
    });

    if (!outcome.ok) {
      return res.status(outcome.code).json({ error: outcome.error });
    }

    broadcastRoomStateToMembers(outcome.roomCode);
    if (outcome.finishedNow) {
      broadcastRoomsList();
      for (const r of outcome.rewardsAwarded) {
        io.emit('guest:points_updated', { guestId: r.guestId });
      }
    }

    const updatedGuest = db.prepare('SELECT * FROM guests WHERE id = ?').get(guest.id) as unknown as DbGuestRow;
    return res.json({
      room: getRoomViewForGuest(db, outcome.roomCode, guest.id),
      guest: formatGuestView(updatedGuest),
    });
  });

  app.post('/api/rooms/:roomCode/rematch', requireGuest, (req: GuestRequest, res) => {
    const guest = req.guest!;
    const roomCode = paramStr(req.params.roomCode);
    const result = resetRoomForRematch(db, roomCode, guest.id);
    if (!result.ok) {
      return res.status(result.code).json({ error: result.error });
    }
    broadcastRoomStateToMembers(roomCode.toUpperCase());
    broadcastRoomsList();
    return res.json({ room: getRoomViewForGuest(db, roomCode, guest.id) });
  });

  app.post('/api/rooms/:roomCode/leave', requireGuest, (req: GuestRequest, res) => {
    const guest = req.guest!;
    const roomCode = paramStr(req.params.roomCode);
    leaveMultiplayerRoom(db, roomCode, guest.id);
    broadcastRoomStateToMembers(roomCode.toUpperCase());
    broadcastRoomsList();
    return res.json({ ok: true });
  });

  // ==================== STAFF AUTHENTICATION & RBAC ====================

  app.get('/api/auth/staff/status', (req, res) => {
    const envConfiguredRoles = (['KITCHEN', 'WAITER', 'OWNER'] as StaffRole[]).filter(
      (r) => getEnvStaffPasscode(r) !== undefined
    );
    const claimedRows = db.prepare('SELECT role FROM staff_credentials').all() as Array<{
      role: StaffRole;
    }>;
    const claimedRoles = claimedRows.map((r) => r.role);
    const bootstrapRequired =
      !envConfiguredRoles.includes('OWNER') && !claimedRoles.includes('OWNER');
    const session = resolveStaffSessionFromHeader(req);

    return res.json({
      bootstrapRequired,
      envConfiguredRoles,
      claimedRoles,
      demoModeEnabled: process.env.DEMO_MODE !== 'false',
      authenticatedRole: session?.role ?? null,
      staffName: session?.staffName ?? null,
    });
  });

  app.post('/api/auth/staff/bootstrap', (req, res) => {
    if (getEnvStaffPasscode('OWNER')) {
      return res.status(409).json({
        error: 'Owner passcode is already configured via environment secrets.',
      });
    }
    const existingOwner = db
      .prepare("SELECT role FROM staff_credentials WHERE role = 'OWNER'")
      .get();
    if (existingOwner) {
      return res.status(409).json({
        error: 'First-run staff setup has already been claimed. Please sign in with your passcode.',
      });
    }

    const ownerPasscode =
      typeof req.body?.ownerPasscode === 'string' ? req.body.ownerPasscode.trim() : '';
    const kitchenPasscode =
      typeof req.body?.kitchenPasscode === 'string' && req.body.kitchenPasscode.trim()
        ? req.body.kitchenPasscode.trim()
        : ownerPasscode;
    const waiterPasscode =
      typeof req.body?.waiterPasscode === 'string' && req.body.waiterPasscode.trim()
        ? req.body.waiterPasscode.trim()
        : ownerPasscode;

    if (ownerPasscode.length < 4) {
      return res.status(400).json({ error: 'Owner passcode must be at least 4 characters.' });
    }

    const now = new Date().toISOString();
    const token = generateOpaqueToken(24);
    const expiresAt = new Date(Date.now() + 12 * 3600_000).toISOString();

    db.exec('BEGIN IMMEDIATE');
    try {
      const doubleCheck = db
        .prepare("SELECT role FROM staff_credentials WHERE role = 'OWNER'")
        .get();
      if (doubleCheck) {
        db.exec('ROLLBACK');
        return res.status(409).json({ error: 'Staff setup already claimed.' });
      }

      const upsert = db.prepare(
        'INSERT OR REPLACE INTO staff_credentials (role, passcode_hash, salt, claimed_at) VALUES (?, ?, ?, ?)'
      );
      const ownerHashed = hashPasscode(ownerPasscode);
      const kitchenHashed = hashPasscode(kitchenPasscode);
      const waiterHashed = hashPasscode(waiterPasscode);

      upsert.run('OWNER', ownerHashed.hash, ownerHashed.salt, now);
      if (!getEnvStaffPasscode('KITCHEN')) {
        upsert.run('KITCHEN', kitchenHashed.hash, kitchenHashed.salt, now);
      }
      if (!getEnvStaffPasscode('WAITER')) {
        upsert.run('WAITER', waiterHashed.hash, waiterHashed.salt, now);
      }

      db.prepare(
        "INSERT INTO staff_sessions (token, role, staff_name, expires_at, created_at) VALUES (?, 'OWNER', 'Owner', ?, ?)"
      ).run(token, expiresAt, now);

      db.exec('COMMIT');
      return res.status(201).json({
        token,
        role: 'OWNER',
        staffName: 'Owner',
      });
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }
  });

  app.post('/api/auth/staff/login', (req, res) => {
    const ip = getClientIp(req);
    const limit = authRateLimiter.allow(`staff_login:${ip}`);
    if (!limit.allowed) {
      return res
        .status(429)
        .json({ error: `Too many login attempts. Retry in ${limit.retryAfterSeconds}s.` });
    }

    const roleRaw = typeof req.body?.role === 'string' ? req.body.role.trim().toUpperCase() : '';
    const passcode = typeof req.body?.passcode === 'string' ? req.body.passcode.trim() : '';
    const staffName =
      typeof req.body?.staffName === 'string' && req.body.staffName.trim()
        ? req.body.staffName.trim().slice(0, 32)
        : roleRaw;

    if (!VALID_STAFF_ROLES.has(roleRaw)) {
      return res.status(400).json({ error: 'Invalid staff role.' });
    }
    if (!passcode) {
      return res.status(400).json({ error: 'Passcode is required.' });
    }

    const role = roleRaw as StaffRole;
    const envPass = getEnvStaffPasscode(role);
    let verified = false;

    if (envPass) {
      verified = timingSafeComparePlaintext(passcode, envPass);
    } else {
      const cred = db
        .prepare('SELECT passcode_hash, salt FROM staff_credentials WHERE role = ?')
        .get(role) as { passcode_hash: string; salt: string } | undefined;
      if (!cred) {
        return res.status(409).json({
          bootstrapRequired: true,
          error: 'No staff passcode configured yet. Complete first-run staff setup first.',
        });
      }
      verified = verifyPasscodeHash(passcode, cred.passcode_hash, cred.salt);
    }

    if (!verified) {
      return res.status(401).json({ error: 'Invalid staff passcode.' });
    }

    const token = generateOpaqueToken(24);
    const now = new Date().toISOString();
    const expiresAt = new Date(Date.now() + 12 * 3600_000).toISOString();
    db.prepare(
      'INSERT INTO staff_sessions (token, role, staff_name, expires_at, created_at) VALUES (?, ?, ?, ?, ?)'
    ).run(token, role, staffName, expiresAt, now);

    return res.json({ token, role, staffName });
  });

  app.post('/api/auth/staff/logout', (req, res) => {
    const auth = req.headers.authorization;
    if (auth?.startsWith('Bearer ')) {
      db.prepare('DELETE FROM staff_sessions WHERE token = ?').run(auth.slice(7).trim());
    }
    return res.json({ ok: true });
  });

  // ==================== PROTECTED STAFF & OWNER OPERATIONS ====================

  app.get('/api/ops/snapshot', requireStaffRole(['KITCHEN', 'WAITER', 'OWNER']), (_req, res) => {
    return res.json(getOpsSnapshotPayload());
  });

  app.patch(
    '/api/ops/orders/:orderId/status',
    requireStaffRole(['KITCHEN', 'WAITER', 'OWNER']),
    (req: StaffRequest, res) => {
      const orderId = paramStr(req.params.orderId);
      const role = req.staffSession!.role;
      const order = db.prepare('SELECT * FROM orders WHERE id = ?').get(orderId) as
        | { id: string; status: string; session_id: string; table_id: string }
        | undefined;
      if (!order) {
        return res.status(404).json({ error: 'Order not found.' });
      }

      const allowedNext = ALLOWED_ORDER_TRANSITIONS[order.status] ?? [];
      if (allowedNext.length === 0) {
        return res.status(409).json({ error: `Order ${orderId} is already Completed.` });
      }

      const nextStatus =
        typeof req.body?.nextStatus === 'string' && allowedNext.includes(req.body.nextStatus)
          ? req.body.nextStatus
          : allowedNext[0];

      if (role === 'WAITER' && order.status !== 'Ready') {
        return res.status(403).json({
          error: 'Waiter can only mark Ready orders as Served/Completed.',
        });
      }

      db.prepare('UPDATE orders SET status = ? WHERE id = ?').run(nextStatus, orderId);

      if (nextStatus === 'Preparing') {
        db.prepare("UPDATE tables SET status = 'Preparing' WHERE id = ?").run(order.table_id);
      } else if (nextStatus === 'Ready') {
        db.prepare("UPDATE tables SET status = 'Serving' WHERE id = ?").run(order.table_id);
      } else if (nextStatus === 'Completed') {
        db.prepare("UPDATE tables SET status = 'Occupied' WHERE id = ?").run(order.table_id);
      }

      broadcastSessionAndOps(order.session_id);
      return res.json({ orderId, status: nextStatus, ...getOpsSnapshotPayload() });
    }
  );

  app.patch(
    '/api/ops/orders/:orderId/items/:itemIndex/ready',
    requireStaffRole(['KITCHEN', 'OWNER']),
    (req, res) => {
      const orderId = paramStr(req.params.orderId);
      const itemIndex = paramStr(req.params.itemIndex);
      const idx = Number(itemIndex);
      if (!Number.isInteger(idx) || idx < 0) {
        return res.status(400).json({ error: 'Invalid item index.' });
      }

      const order = db.prepare('SELECT session_id FROM orders WHERE id = ?').get(orderId) as
        | { session_id: string }
        | undefined;
      if (!order) {
        return res.status(404).json({ error: 'Order not found.' });
      }

      const lines = db
        .prepare('SELECT id, is_ready FROM order_items WHERE order_id = ? ORDER BY id ASC')
        .all(orderId) as Array<{ id: number; is_ready: number }>;
      const target = lines[idx];
      if (!target) {
        return res.status(404).json({ error: 'Order line item not found.' });
      }

      db.prepare('UPDATE order_items SET is_ready = ? WHERE id = ?').run(
        target.is_ready === 1 ? 0 : 1,
        target.id
      );

      broadcastSessionAndOps(order.session_id);
      return res.json(getOpsSnapshotPayload());
    }
  );

  app.patch(
    '/api/ops/service-requests/:requestId',
    requireStaffRole(['WAITER', 'OWNER']),
    (req, res) => {
      const requestId = paramStr(req.params.requestId);
      const sr = db.prepare('SELECT * FROM service_requests WHERE id = ?').get(requestId) as
        | { id: string; session_id: string | null; table_id: string; status: string }
        | undefined;
      if (!sr) {
        return res.status(404).json({ error: 'Service request not found.' });
      }

      const action = typeof req.body?.action === 'string' ? req.body.action.toUpperCase() : 'RESOLVE';
      const now = new Date().toISOString();

      if (action === 'ACKNOWLEDGE') {
        db.prepare(
          "UPDATE service_requests SET status = 'ACKNOWLEDGED', acknowledged_at = ? WHERE id = ?"
        ).run(now, requestId);
      } else {
        db.prepare(
          "UPDATE service_requests SET status = 'RESOLVED', resolved = 1, resolved_at = ? WHERE id = ?"
        ).run(now, requestId);

        const remainingPending = (
          db
            .prepare('SELECT COUNT(*) as cnt FROM service_requests WHERE table_id = ? AND resolved = 0')
            .get(sr.table_id) as { cnt: number }
        ).cnt;
        if (remainingPending === 0) {
          db.prepare(
            "UPDATE tables SET status = 'Occupied' WHERE id = ? AND status = 'Needs Attention'"
          ).run(sr.table_id);
        }
      }

      broadcastSessionAndOps(sr.session_id);
      return res.json(getOpsSnapshotPayload());
    }
  );

  app.patch(
    '/api/ops/tables/:tableCode/status',
    requireStaffRole(['WAITER', 'OWNER']),
    (req, res) => {
      const tableCode = paramStr(req.params.tableCode).trim().toUpperCase();
      const status = typeof req.body?.status === 'string' ? req.body.status.trim() : '';
      if (!VALID_TABLE_STATUSES.has(status)) {
        return res.status(400).json({ error: 'Invalid table status.' });
      }

      const table = db.prepare('SELECT * FROM tables WHERE code = ?').get(tableCode) as
        | DbTableRow
        | undefined;
      if (!table) {
        return res.status(404).json({ error: 'Table not found.' });
      }

      db.prepare('UPDATE tables SET status = ? WHERE id = ?').run(status, table.id);
      broadcastSessionAndOps(table.active_session_id);
      return res.json(getOpsSnapshotPayload());
    }
  );

  app.post(
    '/api/ops/sessions/:sessionId/close',
    requireStaffRole(['WAITER', 'OWNER']),
    (req, res) => {
      const sessionId = paramStr(req.params.sessionId);
      const now = new Date().toISOString();

      db.exec('BEGIN IMMEDIATE');
      try {
        const ses = db
          .prepare('SELECT * FROM dining_sessions WHERE id = ?')
          .get(sessionId) as DbDiningSessionRow | undefined;
        if (!ses) {
          db.exec('ROLLBACK');
          return res.status(404).json({ error: 'Dining session not found.' });
        }

        db.prepare("UPDATE dining_sessions SET status = 'CLOSED', closed_at = ? WHERE id = ?").run(
          now,
          sessionId
        );
        db.prepare(
          "UPDATE tables SET active_session_id = NULL, status = 'Available' WHERE active_session_id = ?"
        ).run(sessionId);
        db.prepare('UPDATE guests SET active_session_id = NULL WHERE active_session_id = ?').run(
          sessionId
        );
        db.prepare('DELETE FROM cart_items WHERE session_id = ?').run(sessionId);

        db.exec('COMMIT');
        broadcastSessionAndOps(sessionId);
        return res.json({ closedSessionId: sessionId, ...getOpsSnapshotPayload() });
      } catch (err) {
        db.exec('ROLLBACK');
        throw err;
      }
    }
  );

  // ==================== OWNER QR, WI-FI, MENU, ARCADE, TRIVIA ====================

  function computeQrBaseResolution(req: Request, settings: ReturnType<typeof getRestaurantSettings>) {
    const originHeader = typeof req.headers.origin === 'string' ? req.headers.origin : '';
    const hostHeader = req.get('host') || '';
    const fallbackOrigin = originHeader || (hostHeader ? `${req.protocol}://${hostHeader}` : '');
    return resolvePublicBaseUrl({
      configuredUrl: settings.public_app_url,
      envUrl: process.env.PUBLIC_APP_URL,
      fallbackOrigin,
      isProduction: process.env.NODE_ENV === 'production',
    });
  }

  app.get('/api/ops/owner/qr-management', requireStaffRole(['OWNER']), (req, res) => {
    const settings = getRestaurantSettings();
    const baseResolution = computeQrBaseResolution(req, settings);
    const tables = db.prepare('SELECT * FROM tables ORDER BY code ASC').all() as unknown as DbTableRow[];
    const tokens = db
      .prepare('SELECT * FROM table_qr_tokens WHERE revoked_at IS NULL ORDER BY created_at DESC')
      .all() as Array<{
      token: string;
      table_id: string;
      expires_at: string | null;
      created_at: string;
    }>;

    const tokenByTable = new Map<string, (typeof tokens)[number]>();
    for (const tk of tokens) {
      if (!tokenByTable.has(tk.table_id)) {
        tokenByTable.set(tk.table_id, tk);
      }
    }

    const tableQrList = tables.map((t) => {
      const activeToken = tokenByTable.get(t.id);
      const joinUrl =
        activeToken?.token && baseResolution.baseUrl
          ? buildTableJoinUrl(baseResolution.baseUrl, activeToken.token)
          : null;
      return {
        tableId: t.id,
        tableCode: t.code,
        zone: t.zone,
        seats: t.seats,
        status: t.status,
        activeSessionId: t.active_session_id,
        qrToken: activeToken?.token ?? null,
        joinUrl,
        expiresAt: activeToken?.expires_at ?? null,
        createdAt: activeToken?.created_at ?? null,
      };
    });

    const wifiConfig = {
      ssid: settings.wifi_ssid,
      security: settings.wifi_security,
      password: settings.wifi_password,
      hidden: settings.wifi_hidden === 1,
      captivePortalEnabled: settings.captive_portal_enabled === 1,
      captivePortalNote: settings.captive_portal_note || '',
      qrPayload: buildWifiQrPayload({
        ssid: settings.wifi_ssid,
        security: settings.wifi_security,
        password: settings.wifi_password,
        hidden: settings.wifi_hidden === 1,
      }),
    };

    return res.json({
      restaurantName: settings.restaurant_name,
      branchName: settings.branch_name,
      publicBaseUrl: baseResolution.baseUrl,
      configuredPublicAppUrl: settings.public_app_url || '',
      isPublicBaseValid: baseResolution.isPublicValid,
      publicBaseWarning: baseResolution.warning,
      tables: tableQrList,
      wifi: wifiConfig,
    });
  });

  app.put('/api/ops/owner/public-url', requireStaffRole(['OWNER']), (req, res) => {
    const raw = typeof req.body?.publicAppUrl === 'string' ? req.body.publicAppUrl : '';
    const check = validatePublicAppUrl(raw);
    if (!check.valid) {
      return res.status(400).json({ error: check.error || 'Invalid Public App URL.' });
    }
    const normalized = check.normalized ?? '';
    db.prepare('UPDATE restaurant_settings SET public_app_url = ?, updated_at = ? WHERE id = 1').run(
      normalized,
      new Date().toISOString()
    );
    const settings = getRestaurantSettings();
    const baseResolution = computeQrBaseResolution(req, settings);
    return res.json({
      configuredPublicAppUrl: normalized,
      publicBaseUrl: baseResolution.baseUrl,
      isPublicBaseValid: baseResolution.isPublicValid,
      publicBaseWarning: baseResolution.warning,
    });
  });

  app.post('/api/ops/owner/tables/:tableId/qr/rotate', requireStaffRole(['OWNER']), (req, res) => {
    const tableId = paramStr(req.params.tableId);
    const table = db.prepare('SELECT * FROM tables WHERE id = ?').get(tableId) as
      | DbTableRow
      | undefined;
    if (!table) {
      return res.status(404).json({ error: 'Table not found.' });
    }

    const expiresInHours =
      typeof req.body?.expiresInHours === 'number' && req.body.expiresInHours > 0
        ? Math.min(24 * 365, req.body.expiresInHours)
        : null;
    const now = new Date();
    const expiresAt = expiresInHours
      ? new Date(now.getTime() + expiresInHours * 3600_000).toISOString()
      : null;
    const newToken = generateOpaqueToken(18);
    const settings = getRestaurantSettings();
    const baseResolution = computeQrBaseResolution(req, settings);

    db.exec('BEGIN IMMEDIATE');
    try {
      db.prepare(
        'UPDATE table_qr_tokens SET revoked_at = ? WHERE table_id = ? AND revoked_at IS NULL'
      ).run(now.toISOString(), tableId);
      db.prepare(
        'INSERT INTO table_qr_tokens (token, table_id, expires_at, revoked_at, created_at) VALUES (?, ?, ?, NULL, ?)'
      ).run(newToken, tableId, expiresAt, now.toISOString());
      db.exec('COMMIT');
      return res.status(201).json({
        tableId,
        tableCode: table.code,
        qrToken: newToken,
        joinUrl: baseResolution.baseUrl ? buildTableJoinUrl(baseResolution.baseUrl, newToken) : null,
        expiresAt,
      });
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }
  });

  app.post('/api/ops/owner/tables/:tableId/qr/revoke', requireStaffRole(['OWNER']), (req, res) => {
    const tableId = paramStr(req.params.tableId);
    const table = db.prepare('SELECT id FROM tables WHERE id = ?').get(tableId);
    if (!table) return res.status(404).json({ error: 'Table not found.' });

    db.prepare(
      'UPDATE table_qr_tokens SET revoked_at = ? WHERE table_id = ? AND revoked_at IS NULL'
    ).run(new Date().toISOString(), tableId);
    return res.json({ tableId, revoked: true });
  });

  app.put('/api/ops/owner/wifi', requireStaffRole(['OWNER']), (req, res) => {
    const check = validateWifiConfig(req.body ?? {});
    if (!check.valid || !check.normalized) {
      return res.status(400).json({ error: check.error || 'Invalid Wi-Fi settings.' });
    }
    const cfg = check.normalized;
    const captiveEnabled = Boolean(req.body?.captivePortalEnabled);
    const captiveNote =
      typeof req.body?.captivePortalNote === 'string'
        ? req.body.captivePortalNote.trim().slice(0, 220)
        : '';

    let nextPublicUrl: string | null = null;
    if (typeof req.body?.publicAppUrl === 'string') {
      const urlCheck = validatePublicAppUrl(req.body.publicAppUrl);
      if (!urlCheck.valid) {
        return res.status(400).json({ error: urlCheck.error || 'Invalid Public App URL.' });
      }
      nextPublicUrl = urlCheck.normalized ?? '';
    }

    if (nextPublicUrl !== null) {
      db.prepare(
        `UPDATE restaurant_settings
         SET wifi_ssid = ?, wifi_security = ?, wifi_password = ?, wifi_hidden = ?,
             captive_portal_enabled = ?, captive_portal_note = ?, public_app_url = ?, updated_at = ?
         WHERE id = 1`
      ).run(
        cfg.ssid,
        cfg.security,
        cfg.password,
        cfg.hidden ? 1 : 0,
        captiveEnabled ? 1 : 0,
        captiveNote,
        nextPublicUrl,
        new Date().toISOString()
      );
    } else {
      db.prepare(
        `UPDATE restaurant_settings
         SET wifi_ssid = ?, wifi_security = ?, wifi_password = ?, wifi_hidden = ?,
             captive_portal_enabled = ?, captive_portal_note = ?, updated_at = ?
         WHERE id = 1`
      ).run(
        cfg.ssid,
        cfg.security,
        cfg.password,
        cfg.hidden ? 1 : 0,
        captiveEnabled ? 1 : 0,
        captiveNote,
        new Date().toISOString()
      );
    }

    io.emit('wifi:updated');
    return res.json({
      ...cfg,
      captivePortalEnabled: captiveEnabled,
      captivePortalNote: captiveNote,
      qrPayload: buildWifiQrPayload(cfg),
    });
  });

  app.patch('/api/ops/owner/games/:gameId', requireStaffRole(['OWNER']), (req, res) => {
    const gameId = paramStr(req.params.gameId);
    const row = db.prepare('SELECT is_enabled FROM game_settings WHERE game_id = ?').get(gameId) as
      | { is_enabled: number }
      | undefined;
    if (!row) return res.status(404).json({ error: 'Game not found.' });

    const next = row.is_enabled === 1 ? 0 : 1;
    db.prepare('UPDATE game_settings SET is_enabled = ? WHERE game_id = ?').run(next, gameId);
    io.emit('catalog:updated');
    return res.json({ gameId, isEnabled: next === 1 });
  });

  app.patch('/api/ops/owner/menu/:itemId', requireStaffRole(['OWNER']), (req, res) => {
    const itemId = paramStr(req.params.itemId);
    const row = db.prepare('SELECT is_available, stock_qty FROM menu_items WHERE id = ?').get(itemId) as
      | { is_available: number; stock_qty: number }
      | undefined;
    if (!row) return res.status(404).json({ error: 'Menu item not found.' });

    const next = row.is_available === 1 ? 0 : 1;
    const nextStock = next === 1 && row.stock_qty <= 0 ? 15 : row.stock_qty;
    db.prepare('UPDATE menu_items SET is_available = ?, stock_qty = ? WHERE id = ?').run(next, nextStock, itemId);
    io.emit('catalog:updated');
    broadcastSessionAndOps(null);
    return res.json({ itemId, isAvailable: next === 1, stockQty: nextStock });
  });

  app.patch('/api/ops/owner/menu/:itemId/stock', requireStaffRole(['OWNER', 'KITCHEN']), (req, res) => {
    const itemId = paramStr(req.params.itemId);
    const row = db.prepare('SELECT * FROM menu_items WHERE id = ?').get(itemId) as
      | DbMenuItemRow
      | undefined;
    if (!row) return res.status(404).json({ error: 'Menu item not found.' });

    const nextStock =
      typeof req.body?.stockQty === 'number' && Number.isFinite(req.body.stockQty)
        ? Math.max(0, Math.min(500, Math.floor(req.body.stockQty)))
        : row.stock_qty;
    const nextThreshold =
      typeof req.body?.lowStockThreshold === 'number' && Number.isFinite(req.body.lowStockThreshold)
        ? Math.max(1, Math.min(50, Math.floor(req.body.lowStockThreshold)))
        : row.low_stock_threshold;
    const nextAvailable =
      typeof req.body?.isAvailable === 'boolean'
        ? (req.body.isAvailable && nextStock > 0 ? 1 : 0)
        : (nextStock > 0 ? 1 : 0);

    db.prepare(
      'UPDATE menu_items SET stock_qty = ?, low_stock_threshold = ?, is_available = ? WHERE id = ?'
    ).run(nextStock, nextThreshold, nextAvailable, itemId);

    io.emit('catalog:updated');
    broadcastSessionAndOps(null);
    const updated = db.prepare('SELECT * FROM menu_items WHERE id = ?').get(itemId) as unknown as DbMenuItemRow;
    return res.json({ menuItem: mapMenuRow(updated), ...getOpsSnapshotPayload() });
  });

  app.post('/api/ops/owner/trivia', requireStaffRole(['OWNER']), (req, res) => {
    const question = typeof req.body?.question === 'string' ? req.body.question.trim() : '';
    const options = Array.isArray(req.body?.options)
      ? req.body.options.map((o: unknown) => (typeof o === 'string' ? o.trim() : ''))
      : [];
    const correctIndex = Math.max(0, Math.min(3, Number(req.body?.correctIndex) || 0));

    if (!question || options.length < 4 || options.some((o: string) => !o)) {
      return res.status(400).json({ error: 'Question and 4 non-empty options are required.' });
    }

    const id = `q_custom_${Date.now()}`;
    db.prepare(
      `INSERT INTO trivia_questions (id, category, question, options_json, correct_index, is_custom)
       VALUES (?, 'Urban Fork Special', ?, ?, ?, 1)`
    ).run(id, question, JSON.stringify(options.slice(0, 4)), correctIndex);

    io.emit('catalog:updated');
    return res.status(201).json({
      id,
      category: 'Urban Fork Special',
      question,
      options: options.slice(0, 4),
      correctIndex,
      isCustomRestaurantTrivia: true,
    });
  });

  // ==================== GROUNDED GEMINI ENDPOINTS ====================

  app.post('/api/ai/ingredient-intelligence', async (req, res) => {
    const ip = getClientIp(req);
    const limit = aiRateLimiter.allow(`ai_ing:${ip}`);
    if (!limit.allowed) {
      return res
        .status(429)
        .json({ error: `Rate limit reached. Please retry in ${limit.retryAfterSeconds}s.` });
    }

    const dishId = typeof req.body?.dishId === 'string' ? req.body.dishId.trim() : '';
    const userQuestion =
      typeof req.body?.question === 'string' ? req.body.question.trim().slice(0, 200) : '';

    if (!dishId) {
      return res.status(400).json({ error: 'A valid dishId is required.' });
    }

    const row = db.prepare('SELECT * FROM menu_items WHERE id = ?').get(dishId) as
      | DbMenuItemRow
      | undefined;
    if (!row) {
      return res.status(404).json({ error: 'Authoritative dish record not found.' });
    }

    const dish = mapMenuRow(row);
    const modelId = process.env.GEMINI_MODEL?.trim() || 'gemini-4-hydrogen';

    try {
      const ai = getAiClient();
      const nutritionText = dish.nutritionVerified && dish.caloriesInfo
        ? dish.caloriesInfo
        : 'Not provided by restaurant';
      const allergensText =
        dish.allergens.length > 0 ? dish.allergens.join(', ') : 'None listed in menu record';

      const prompt = [
        'You are the culinary assistant at The Urban Fork in Koregaon Park, Pune.',
        'STRICT GROUNDING RULES:',
        '1. Use ONLY the authoritative restaurant dish record provided below.',
        '2. NEVER invent, guess, or estimate calories, macros, ingredient weights, or allergen-free safety claims.',
        '3. If nutrition/calorie data is "Not provided by restaurant", state "Not provided by restaurant" instead of estimating a number.',
        '4. Never claim a dish is allergen-free or safe for severe allergies; absence from the listed allergens is NOT a safety guarantee (cross-contact is possible).',
        '5. Clearly separate restaurant-verified ingredients/allergens from your culinary commentary, practical swap requests to ask the waiter, and a pairing suggestion.',
        '',
        'AUTHORITATIVE DISH RECORD:',
        `Name: ${dish.name}`,
        `Category: ${dish.category}`,
        `Dietary Tag: ${dish.isVeg ? 'Vegetarian' : 'Non-Vegetarian'}`,
        `Portion Size: ${dish.portionSize}`,
        `Ingredients: ${dish.ingredients.join(', ')}`,
        `Listed Allergens (Menu Record): ${allergensText}`,
        `Verified Nutrition / Calories: ${nutritionText}`,
        `Description: ${dish.description}`,
        userQuestion ? `Diner Question: ${userQuestion}` : 'Diner Request: Explain what is inside this dish.',
      ].join('\n');

      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 15_000);

      const response = await Promise.race([
        ai.models.generateContent({
          model: modelId,
          contents: prompt,
          config: {
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                explanation: {
                  type: Type.STRING,
                  description: 'Grounded explanation based strictly on the listed ingredients and description',
                },
                dietarySwaps: {
                  type: Type.ARRAY,
                  items: { type: Type.STRING },
                  description: '2-3 modification requests the diner can ask kitchen staff to confirm',
                },
                pairingSuggestion: {
                  type: Type.STRING,
                  description: 'Suggested pairing from an Indian bistro menu',
                },
              },
              required: ['explanation', 'dietarySwaps', 'pairingSuggestion'],
            },
          },
        }),
        new Promise<never>((_, reject) => {
          controller.signal.addEventListener('abort', () =>
            reject(Object.assign(new Error('Gemini request timed out.'), { statusCode: 504 }))
          );
        }),
      ]).finally(() => clearTimeout(timeoutId));

      const rawText = (response.text ?? '').trim();
      if (!rawText) {
        return res.status(502).json({ error: 'Gemini returned an empty response.' });
      }
      const parsed = JSON.parse(rawText) as {
        explanation?: string;
        dietarySwaps?: string[];
        pairingSuggestion?: string;
      };
      if (!parsed.explanation) {
        return res.status(502).json({ error: 'Gemini response did not match expected format.' });
      }

      return res.json({
        dishId: dish.id,
        dishName: dish.name,
        verifiedData: {
          ingredients: dish.ingredients,
          listedAllergens: dish.allergens,
          allergenStatusLabel:
            dish.allergens.length > 0
              ? `Listed allergens: ${dish.allergens.join(', ')}`
              : 'No allergens listed in restaurant record (not a safety guarantee)',
          nutritionStatus: nutritionText,
          safetyDisclaimer:
            'Restaurant-listed ingredients and allergens are shown separately from AI commentary. Absence from the listed ingredients is not an allergy-safety guarantee—always confirm severe allergies with your server.',
        },
        aiGuidance: {
          explanation: parsed.explanation,
          dietarySwaps: Array.isArray(parsed.dietarySwaps) ? parsed.dietarySwaps : [],
          pairingSuggestion: parsed.pairingSuggestion || 'Ask your server for a fresh pairing.',
        },
      });
    } catch (err: unknown) {
      const status =
        typeof err === 'object' && err !== null && 'statusCode' in err
          ? Number((err as { statusCode: number }).statusCode)
          : 502;
      const message =
        err instanceof Error ? err.message : 'Failed to retrieve Gemini ingredient guidance.';
      return res.status(status >= 400 ? status : 502).json({ error: message });
    }
  });

  app.post(
    '/api/ai/owner-insights',
    requireStaffRole(['OWNER']),
    async (req: StaffRequest, res) => {
      const ip = getClientIp(req);
      const limit = aiRateLimiter.allow(`ai_owner:${ip}`);
      if (!limit.allowed) {
        return res
          .status(429)
          .json({ error: `Rate limit reached. Retry in ${limit.retryAfterSeconds}s.` });
      }

      // Compute verified server-side metrics directly from SQLite, separating live vs demo baseline
      const tableCounts = db
        .prepare(
          `SELECT COUNT(*) as total,
                  SUM(CASE WHEN status NOT IN ('Available', 'Reserved') THEN 1 ELSE 0 END) as occupied
           FROM tables`
        )
        .get() as { total: number; occupied: number };

      const orderStats = db
        .prepare(
          `SELECT
             SUM(CASE WHEN is_demo = 0 AND status != 'Completed' THEN 1 ELSE 0 END) as live_active,
             SUM(CASE WHEN is_demo = 1 AND status != 'Completed' THEN 1 ELSE 0 END) as demo_active
           FROM orders`
        )
        .get() as { live_active: number | null; demo_active: number | null };

      const revenueStats = db
        .prepare(
          `SELECT
             SUM(CASE WHEN is_demo = 0 THEN amount_inr ELSE 0 END) as live_paid,
             SUM(CASE WHEN is_demo = 1 THEN amount_inr ELSE 0 END) as demo_paid
           FROM payments`
        )
        .get() as { live_paid: number | null; demo_paid: number | null };

      const roomsCount = (
        db
          .prepare("SELECT COUNT(*) as cnt FROM game_rooms WHERE status IN ('WAITING', 'STARTING', 'PLAYING')")
          .get() as { cnt: number }
      ).cnt;

      const topGame = gameRegistry.find((g) => g.isTrending)?.title ?? 'Guess the Price';
      const modelId = process.env.GEMINI_MODEL?.trim() || 'gemini-4-hydrogen';

      try {
        const ai = getAiClient();
        const prompt = [
          'You are DineSync Operations Intelligence for The Urban Fork (Koregaon Park, Pune).',
          'Server-verified SQLite snapshot (clearly distinguishing live operational records from seeded demo baseline):',
          `- Occupied tables: ${tableCounts.occupied} / ${tableCounts.total}`,
          `- Live guest active orders: ${orderStats.live_active ?? 0}`,
          `- Seeded demo baseline active orders: ${orderStats.demo_active ?? 0}`,
          `- Live recorded payments: ₹${revenueStats.live_paid ?? 0}`,
          `- Seeded demo baseline payments: ₹${revenueStats.demo_paid ?? 0}`,
          `- Live online multiplayer rooms open: ${roomsCount} (Top featured game: ${topGame})`,
          'Provide 3 concise, grounded operational recommendations (under 110 words total, plain text bullets). Do not treat demo baseline counts as real customer revenue.',
        ].join('\n');

        res.setHeader('Content-Type', 'text/event-stream');
        res.setHeader('Cache-Control', 'no-cache');
        res.setHeader('Connection', 'keep-alive');

        const stream = await ai.models.generateContentStream({
          model: modelId,
          contents: prompt,
        });

        for await (const chunk of stream) {
          const text = chunk.text ?? '';
          if (text) {
            res.write(`data: ${JSON.stringify({ chunk: text })}\n\n`);
          }
        }
        res.write(`data: ${JSON.stringify({ done: true })}\n\n`);
        return res.end();
      } catch (err: unknown) {
        const status =
          typeof err === 'object' && err !== null && 'statusCode' in err
            ? Number((err as { statusCode: number }).statusCode)
            : 502;
        const message = err instanceof Error ? err.message : 'Gemini Owner Insights failed.';
        if (!res.headersSent) {
          return res.status(status >= 400 ? status : 502).json({ error: message });
        }
        res.write(`data: ${JSON.stringify({ error: message })}\n\n`);
        return res.end();
      }
    }
  );

  // ==================== SOCKET.IO REAL-TIME CHANNELS ====================

  io.on('connection', (socket: Socket) => {
    const guestSecret = socket.handshake.auth?.guestSecret as string | undefined;
    if (guestSecret) {
      const guest = db
        .prepare('SELECT id, nickname, active_session_id FROM guests WHERE guest_secret = ?')
        .get(guestSecret) as
        | { id: string; nickname: string; active_session_id: string | null }
        | undefined;
      if (guest) {
        socket.data.guestId = guest.id;
        socket.data.nickname = guest.nickname;
        if (guest.active_session_id) {
          socket.join(`session:${guest.active_session_id}`);
        }
      }
    }

    const staffToken = socket.handshake.auth?.staffToken as string | undefined;
    if (staffToken) {
      const staff = db
        .prepare('SELECT role, expires_at FROM staff_sessions WHERE token = ?')
        .get(staffToken) as { role: string; expires_at: string } | undefined;
      if (staff && new Date(staff.expires_at).getTime() > Date.now()) {
        socket.data.staffRole = staff.role;
        socket.join('ops:staff');
      }
    }

    socket.on('session:subscribe', (payload: { guestSecret?: string }) => {
      const sec = payload?.guestSecret;
      if (!sec) return;
      const guest = db
        .prepare('SELECT id, nickname, active_session_id FROM guests WHERE guest_secret = ?')
        .get(sec) as
        | { id: string; nickname: string; active_session_id: string | null }
        | undefined;
      if (!guest) return;
      socket.data.guestId = guest.id;
      socket.data.nickname = guest.nickname;
      for (const roomName of socket.rooms) {
        if (roomName.startsWith('session:')) socket.leave(roomName);
      }
      if (guest.active_session_id) {
        socket.join(`session:${guest.active_session_id}`);
      }
    });

    socket.on('ops:subscribe', (payload: { staffToken?: string }) => {
      const tok = payload?.staffToken;
      if (!tok) return;
      const staff = db
        .prepare('SELECT role, expires_at FROM staff_sessions WHERE token = ?')
        .get(tok) as { role: string; expires_at: string } | undefined;
      if (staff && new Date(staff.expires_at).getTime() > Date.now()) {
        socket.data.staffRole = staff.role;
        socket.join('ops:staff');
        socket.emit('ops:updated', getOpsSnapshotPayload());
      }
    });

    socket.on('room:join', (payload: { roomCode?: string; guestSecret?: string }) => {
      const roomCode = (payload?.roomCode || '').trim().toUpperCase();
      if (!roomCode) return;

      let guestId = socket.data.guestId as string | undefined;
      let nickname = (socket.data.nickname as string | undefined) || 'Guest';
      let avatarId = 'fox';
      let guestSessionId: string | null = null;

      if (payload?.guestSecret) {
        const g = db
          .prepare('SELECT id, nickname, avatar_id, active_session_id FROM guests WHERE guest_secret = ?')
          .get(payload.guestSecret) as
          | { id: string; nickname: string; avatar_id: string; active_session_id: string | null }
          | undefined;
        if (g) {
          guestId = g.id;
          nickname = g.nickname;
          avatarId = g.avatar_id;
          guestSessionId = g.active_session_id;
          socket.data.guestId = g.id;
          socket.data.nickname = g.nickname;
        }
      } else if (guestId) {
        const g = db
          .prepare('SELECT active_session_id, avatar_id FROM guests WHERE id = ?')
          .get(guestId) as { active_session_id: string | null; avatar_id: string } | undefined;
        if (g) {
          guestSessionId = g.active_session_id;
          avatarId = g.avatar_id;
        }
      }

      if (!guestId) {
        socket.emit('room:error', { error: 'Guest authentication required to join room.' });
        return;
      }

      const result = joinMultiplayerRoom(db, {
        roomCode,
        guestId,
        nickname,
        avatarId,
        sessionId: guestSessionId,
      });

      if (!result.ok) {
        socket.emit('room:error', { error: result.error });
        return;
      }

      socket.join(`game:${roomCode}`);
      socket.data.activeRoomCode = roomCode;
      setRoomPlayerConnection(db, roomCode, guestId, true);
      broadcastRoomStateToMembers(roomCode);
      broadcastRoomsList();
    });

    socket.on('room:ready', (payload: { roomCode?: string; ready?: boolean }) => {
      const guestId = socket.data.guestId as string | undefined;
      const roomCode = (payload?.roomCode || '').trim().toUpperCase();
      if (!guestId || !roomCode) return;
      const res = toggleRoomReady(db, roomCode, guestId, payload?.ready);
      if (!res.ok) {
        socket.emit('room:error', { error: res.error });
        return;
      }
      broadcastRoomStateToMembers(roomCode);
      broadcastRoomsList();
    });

    socket.on('room:start', (payload: { roomCode?: string; countdownMs?: number }) => {
      const guestId = socket.data.guestId as string | undefined;
      const roomCode = (payload?.roomCode || '').trim().toUpperCase();
      if (!guestId || !roomCode) return;
      const ms = typeof payload?.countdownMs === 'number' ? payload.countdownMs : 3000;
      const res = startMultiplayerRoom(db, roomCode, guestId, ms);
      if (!res.ok) {
        socket.emit('room:error', { error: res.error });
        return;
      }
      broadcastRoomStateToMembers(roomCode);
      broadcastRoomsList();
      scheduleRoomStartCountdown(roomCode, res.countdownMs);
    });

    socket.on(
      'room:move',
      (payload: {
        roomCode?: string;
        expectedVersion?: number;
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
        const guestId = socket.data.guestId as string | undefined;
        const roomCode = (payload?.roomCode || '').trim().toUpperCase();
        if (!guestId || !roomCode) {
          socket.emit('room:error', { error: 'Not authenticated in room.' });
          return;
        }
        const outcome = applyMultiplayerMove(db, roomCode, guestId, payload);
        if (!outcome.ok) {
          socket.emit('room:error', { error: outcome.error });
          const current = getRoomViewForGuest(db, roomCode, guestId);
          if (current) socket.emit('room:state', current);
          return;
        }
        broadcastRoomStateToMembers(roomCode);
        if (outcome.finishedNow) {
          broadcastRoomsList();
          for (const r of outcome.rewardsAwarded) {
            io.emit('guest:points_updated', { guestId: r.guestId });
          }
        }
      }
    );

    socket.on('room:rematch', (payload: { roomCode?: string }) => {
      const guestId = socket.data.guestId as string | undefined;
      const roomCode = (payload?.roomCode || '').trim().toUpperCase();
      if (!guestId || !roomCode) return;
      const res = resetRoomForRematch(db, roomCode, guestId);
      if (!res.ok) {
        socket.emit('room:error', { error: res.error });
        return;
      }
      broadcastRoomStateToMembers(roomCode);
      broadcastRoomsList();
    });

    socket.on('room:leave', (payload: { roomCode?: string }) => {
      const guestId = socket.data.guestId as string | undefined;
      const roomCode = (payload?.roomCode || '').trim().toUpperCase();
      if (!guestId || !roomCode) return;
      socket.leave(`game:${roomCode}`);
      leaveMultiplayerRoom(db, roomCode, guestId);
      broadcastRoomStateToMembers(roomCode);
      broadcastRoomsList();
    });

    socket.on('disconnect', () => {
      const guestId = socket.data.guestId as string | undefined;
      const roomCode = socket.data.activeRoomCode as string | undefined;
      if (guestId && roomCode) {
        setRoomPlayerConnection(db, roomCode, guestId, false);
        broadcastRoomStateToMembers(roomCode);
      }
    });
  });

  const close = () =>
    new Promise<void>((resolve) => {
      for (const t of pendingTimers) clearTimeout(t);
      pendingTimers.clear();
      io.close(() => {
        try {
          db.close();
        } catch {
          // ignore if already closed
        }
        resolve();
      });
    });

  return { app, httpServer, io, db, close };
}
