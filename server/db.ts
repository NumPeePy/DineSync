import { DatabaseSync } from 'node:sqlite';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {
  gameRegistry,
  initialOrders,
  initialPayments,
  initialServiceRequests,
  initialTables,
  initialTriviaQuestions,
  menuItems as seedMenuItems,
} from '../src/data/urbanForkSeedData';
import type { WifiSecurityType } from '../src/utils/wifiQr';

export interface DbTableRow {
  id: string;
  code: string;
  zone: string;
  seats: number;
  status: string;
  assigned_waiter: string;
  active_session_id: string | null;
  active_game_title: string | null;
}

export interface DbMenuItemRow {
  id: string;
  name: string;
  category: string;
  price_inr: number;
  description: string;
  portion_size: string;
  prep_minutes: number;
  is_veg: number;
  is_chef_special: number;
  spice_level: number;
  ingredients_json: string;
  allergens_json: string;
  station: string;
  rating: number;
  is_available: number;
  stock_qty: number;
  low_stock_threshold: number;
  image_src: string | null;
  nutrition_verified: number;
  calories_info: string | null;
  allergen_verified: number;
}

export interface DbDiningSessionRow {
  id: string;
  table_id: string;
  table_code: string;
  status: 'ACTIVE' | 'CLOSED';
  created_at: string;
  closed_at: string | null;
}

export interface DbGuestRow {
  id: string;
  guest_secret: string;
  nickname: string;
  avatar_id: string;
  dine_points: number;
  wins: number;
  matches_played: number;
  unlocked_achievements_json: string;
  favorite_games_json: string;
  favorite_dishes_json: string;
  active_session_id: string | null;
  created_at: string;
  last_seen_at: string;
}

export interface DbReservationRow {
  id: string;
  table_id: string;
  table_code: string;
  guest_name: string;
  guest_contact: string;
  party_size: number;
  reserved_for: string;
  duration_minutes: number;
  status: 'PENDING' | 'CONFIRMED' | 'SEATED' | 'CANCELLED';
  notes: string;
  created_at: string;
}

export interface DbQrTokenRow {
  token: string;
  table_id: string;
  expires_at: string | null;
  revoked_at: string | null;
  created_at: string;
}

export function generateOpaqueToken(bytes = 18): string {
  return crypto.randomBytes(bytes).toString('base64url');
}

export function generateShortId(prefix: string): string {
  return `${prefix}_${crypto.randomBytes(8).toString('hex')}`;
}

export function hashPasscode(passcode: string, salt?: string): { hash: string; salt: string } {
  const actualSalt = salt ?? crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(passcode, actualSalt, 64).toString('hex');
  return { hash: derived, salt: actualSalt };
}

export function verifyPasscodeHash(passcode: string, expectedHash: string, salt: string): boolean {
  const { hash } = hashPasscode(passcode, salt);
  const a = Buffer.from(hash, 'hex');
  const b = Buffer.from(expectedHash, 'hex');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export function createDatabase(dbPath?: string): DatabaseSync {
  const targetPath = dbPath ?? process.env.DATABASE_PATH ?? './data/dinesync.sqlite';
  if (targetPath !== ':memory:') {
    const dir = path.dirname(path.resolve(targetPath));
    fs.mkdirSync(dir, { recursive: true });
  }

  const db = new DatabaseSync(targetPath);
  db.exec('PRAGMA journal_mode = WAL;');
  db.exec('PRAGMA foreign_keys = ON;');

  db.exec(`
    CREATE TABLE IF NOT EXISTS restaurant_settings (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      restaurant_name TEXT NOT NULL,
      branch_name TEXT NOT NULL,
      wifi_ssid TEXT NOT NULL,
      wifi_security TEXT NOT NULL,
      wifi_password TEXT NOT NULL,
      wifi_hidden INTEGER NOT NULL DEFAULT 0,
      captive_portal_enabled INTEGER NOT NULL DEFAULT 0,
      captive_portal_note TEXT NOT NULL DEFAULT '',
      public_app_url TEXT NOT NULL DEFAULT '',
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS dining_sessions (
      id TEXT PRIMARY KEY,
      table_id TEXT NOT NULL,
      table_code TEXT NOT NULL,
      status TEXT NOT NULL CHECK (status IN ('ACTIVE', 'CLOSED')),
      created_at TEXT NOT NULL,
      closed_at TEXT
    );

    CREATE TABLE IF NOT EXISTS tables (
      id TEXT PRIMARY KEY,
      code TEXT NOT NULL UNIQUE,
      zone TEXT NOT NULL,
      seats INTEGER NOT NULL,
      status TEXT NOT NULL,
      assigned_waiter TEXT NOT NULL,
      active_session_id TEXT,
      active_game_title TEXT
    );

    CREATE TABLE IF NOT EXISTS table_qr_tokens (
      token TEXT PRIMARY KEY,
      table_id TEXT NOT NULL,
      expires_at TEXT,
      revoked_at TEXT,
      created_at TEXT NOT NULL,
      FOREIGN KEY (table_id) REFERENCES tables(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS guests (
      id TEXT PRIMARY KEY,
      guest_secret TEXT NOT NULL UNIQUE,
      nickname TEXT NOT NULL,
      avatar_id TEXT NOT NULL,
      dine_points INTEGER NOT NULL DEFAULT 240,
      wins INTEGER NOT NULL DEFAULT 0,
      matches_played INTEGER NOT NULL DEFAULT 0,
      unlocked_achievements_json TEXT NOT NULL,
      favorite_games_json TEXT NOT NULL,
      favorite_dishes_json TEXT NOT NULL DEFAULT '[]',
      active_session_id TEXT,
      created_at TEXT NOT NULL,
      last_seen_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS session_members (
      session_id TEXT NOT NULL,
      guest_id TEXT NOT NULL,
      joined_at TEXT NOT NULL,
      PRIMARY KEY (session_id, guest_id),
      FOREIGN KEY (session_id) REFERENCES dining_sessions(id) ON DELETE CASCADE,
      FOREIGN KEY (guest_id) REFERENCES guests(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS menu_items (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      category TEXT NOT NULL,
      price_inr INTEGER NOT NULL,
      description TEXT NOT NULL,
      portion_size TEXT NOT NULL,
      prep_minutes INTEGER NOT NULL,
      is_veg INTEGER NOT NULL,
      is_chef_special INTEGER NOT NULL DEFAULT 0,
      spice_level INTEGER NOT NULL DEFAULT 0,
      ingredients_json TEXT NOT NULL,
      allergens_json TEXT NOT NULL,
      station TEXT NOT NULL,
      rating REAL NOT NULL,
      is_available INTEGER NOT NULL DEFAULT 1,
      stock_qty INTEGER NOT NULL DEFAULT 25,
      low_stock_threshold INTEGER NOT NULL DEFAULT 5,
      image_src TEXT,
      nutrition_verified INTEGER NOT NULL DEFAULT 0,
      calories_info TEXT,
      allergen_verified INTEGER NOT NULL DEFAULT 1
    );

    CREATE TABLE IF NOT EXISTS reservations (
      id TEXT PRIMARY KEY,
      table_id TEXT NOT NULL,
      table_code TEXT NOT NULL,
      guest_name TEXT NOT NULL,
      guest_contact TEXT NOT NULL DEFAULT '',
      party_size INTEGER NOT NULL,
      reserved_for TEXT NOT NULL,
      duration_minutes INTEGER NOT NULL DEFAULT 90,
      status TEXT NOT NULL CHECK (status IN ('PENDING', 'CONFIRMED', 'SEATED', 'CANCELLED')),
      notes TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL,
      FOREIGN KEY (table_id) REFERENCES tables(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS cart_items (
      id TEXT PRIMARY KEY,
      session_id TEXT NOT NULL,
      guest_id TEXT NOT NULL,
      owner_name TEXT NOT NULL,
      menu_item_id TEXT NOT NULL,
      quantity INTEGER NOT NULL CHECK (quantity > 0),
      customization_note TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL,
      FOREIGN KEY (session_id) REFERENCES dining_sessions(id) ON DELETE CASCADE,
      FOREIGN KEY (menu_item_id) REFERENCES menu_items(id)
    );

    CREATE TABLE IF NOT EXISTS orders (
      id TEXT PRIMARY KEY,
      seq_num INTEGER,
      session_id TEXT NOT NULL,
      table_id TEXT NOT NULL,
      table_code TEXT NOT NULL,
      guest_id TEXT,
      status TEXT NOT NULL,
      placed_at TEXT NOT NULL,
      is_priority INTEGER NOT NULL DEFAULT 0,
      is_demo INTEGER NOT NULL DEFAULT 0,
      idempotency_key TEXT
    );

    CREATE TABLE IF NOT EXISTS order_items (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      order_id TEXT NOT NULL,
      menu_item_id TEXT NOT NULL,
      dish_name TEXT NOT NULL,
      unit_price_inr INTEGER NOT NULL,
      quantity INTEGER NOT NULL,
      owner_name TEXT NOT NULL,
      guest_id TEXT,
      note TEXT NOT NULL DEFAULT '',
      allergens_json TEXT NOT NULL,
      station TEXT NOT NULL,
      is_ready INTEGER NOT NULL DEFAULT 0,
      FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS service_requests (
      id TEXT PRIMARY KEY,
      session_id TEXT,
      table_id TEXT NOT NULL,
      table_code TEXT NOT NULL,
      guest_id TEXT,
      type TEXT NOT NULL,
      note TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'PENDING',
      resolved INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      acknowledged_at TEXT,
      resolved_at TEXT
    );

    CREATE TABLE IF NOT EXISTS payments (
      id TEXT PRIMARY KEY,
      session_id TEXT,
      table_code TEXT NOT NULL,
      guest_id TEXT,
      method_label TEXT NOT NULL,
      split_mode TEXT NOT NULL,
      amount_inr INTEGER NOT NULL,
      status_label TEXT NOT NULL,
      created_at TEXT NOT NULL,
      is_demo INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS feedback (
      id TEXT PRIMARY KEY,
      session_id TEXT,
      order_id TEXT NOT NULL,
      guest_id TEXT,
      food_rating INTEGER NOT NULL,
      service_rating INTEGER NOT NULL,
      ambience_rating INTEGER NOT NULL,
      comment TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS game_settings (
      game_id TEXT PRIMARY KEY,
      is_enabled INTEGER NOT NULL DEFAULT 1
    );

    CREATE TABLE IF NOT EXISTS trivia_questions (
      id TEXT PRIMARY KEY,
      category TEXT NOT NULL,
      question TEXT NOT NULL,
      options_json TEXT NOT NULL,
      correct_index INTEGER NOT NULL,
      is_custom INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS game_rooms (
      id TEXT PRIMARY KEY,
      room_code TEXT NOT NULL UNIQUE,
      game_id TEXT NOT NULL,
      game_title TEXT NOT NULL,
      host_guest_id TEXT NOT NULL,
      host_name TEXT NOT NULL,
      table_code TEXT NOT NULL,
      session_id TEXT,
      mode TEXT NOT NULL,
      visibility TEXT NOT NULL DEFAULT 'TABLE',
      min_players INTEGER NOT NULL DEFAULT 2,
      max_players INTEGER NOT NULL,
      status TEXT NOT NULL CHECK (status IN ('WAITING', 'STARTING', 'PLAYING', 'FINISHED', 'EXPIRED')),
      countdown_ends_at TEXT,
      is_demo_room INTEGER NOT NULL DEFAULT 0,
      state_json TEXT NOT NULL,
      version INTEGER NOT NULL DEFAULT 1,
      match_seq INTEGER NOT NULL DEFAULT 1,
      rewarded_match_seq INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      expires_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS game_room_players (
      room_id TEXT NOT NULL,
      guest_id TEXT NOT NULL,
      nickname TEXT NOT NULL,
      avatar_id TEXT NOT NULL,
      seat_index INTEGER NOT NULL,
      ready INTEGER NOT NULL DEFAULT 0,
      score INTEGER NOT NULL DEFAULT 0,
      connected INTEGER NOT NULL DEFAULT 1,
      joined_at TEXT NOT NULL,
      last_seen_at TEXT NOT NULL,
      PRIMARY KEY (room_id, guest_id),
      FOREIGN KEY (room_id) REFERENCES game_rooms(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS reward_ledger (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      guest_id TEXT NOT NULL,
      reference_key TEXT NOT NULL UNIQUE,
      points_delta INTEGER NOT NULL,
      reason TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS claimed_rewards (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      guest_id TEXT NOT NULL,
      reward_id TEXT NOT NULL,
      session_id TEXT NOT NULL,
      claimed_at TEXT NOT NULL,
      UNIQUE (guest_id, reward_id, session_id)
    );

    CREATE TABLE IF NOT EXISTS play_history (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      guest_id TEXT NOT NULL,
      game_id TEXT NOT NULL,
      game_title TEXT NOT NULL,
      mode_label TEXT NOT NULL,
      score INTEGER NOT NULL,
      won INTEGER NOT NULL,
      points_earned INTEGER NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS lounge_reactions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      guest_id TEXT,
      nickname TEXT NOT NULL,
      table_code TEXT NOT NULL,
      reaction TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS staff_credentials (
      role TEXT PRIMARY KEY CHECK (role IN ('KITCHEN', 'WAITER', 'OWNER')),
      passcode_hash TEXT NOT NULL,
      salt TEXT NOT NULL,
      claimed_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS staff_sessions (
      token TEXT PRIMARY KEY,
      role TEXT NOT NULL CHECK (role IN ('KITCHEN', 'WAITER', 'OWNER')),
      staff_name TEXT NOT NULL,
      expires_at TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
  `);

  runColumnMigrations(db);
  seedInitialData(db);
  return db;
}

function hasColumn(db: DatabaseSync, tableName: string, colName: string): boolean {
  const rows = db.prepare(`PRAGMA table_info(${tableName})`).all() as Array<{ name: string }>;
  return rows.some((r) => r.name === colName);
}

function runColumnMigrations(db: DatabaseSync) {
  if (!hasColumn(db, 'restaurant_settings', 'captive_portal_enabled')) {
    db.exec('ALTER TABLE restaurant_settings ADD COLUMN captive_portal_enabled INTEGER NOT NULL DEFAULT 0;');
  }
  if (!hasColumn(db, 'restaurant_settings', 'captive_portal_note')) {
    db.exec("ALTER TABLE restaurant_settings ADD COLUMN captive_portal_note TEXT NOT NULL DEFAULT '';");
  }
  if (!hasColumn(db, 'guests', 'favorite_dishes_json')) {
    db.exec("ALTER TABLE guests ADD COLUMN favorite_dishes_json TEXT NOT NULL DEFAULT '[]';");
  }
  if (!hasColumn(db, 'menu_items', 'stock_qty')) {
    db.exec('ALTER TABLE menu_items ADD COLUMN stock_qty INTEGER NOT NULL DEFAULT 25;');
  }
  if (!hasColumn(db, 'menu_items', 'low_stock_threshold')) {
    db.exec('ALTER TABLE menu_items ADD COLUMN low_stock_threshold INTEGER NOT NULL DEFAULT 5;');
  }
  if (!hasColumn(db, 'restaurant_settings', 'public_app_url')) {
    db.exec("ALTER TABLE restaurant_settings ADD COLUMN public_app_url TEXT NOT NULL DEFAULT '';");
  }
  if (!hasColumn(db, 'orders', 'idempotency_key')) {
    db.exec('ALTER TABLE orders ADD COLUMN idempotency_key TEXT;');
  }
  db.exec(
    'CREATE UNIQUE INDEX IF NOT EXISTS idx_orders_session_idem ON orders(session_id, idempotency_key) WHERE idempotency_key IS NOT NULL;'
  );

  // Upgrade pre-existing game_rooms table to support STARTING status and lobby metadata
  const gameRoomsSchema = db
    .prepare("SELECT sql FROM sqlite_master WHERE type='table' AND name='game_rooms'")
    .get() as { sql?: string } | undefined;
  if (gameRoomsSchema?.sql && !gameRoomsSchema.sql.includes("'STARTING'")) {
    db.exec('PRAGMA foreign_keys = OFF;');
    db.exec('BEGIN IMMEDIATE;');
    try {
      db.exec(`
        CREATE TABLE game_rooms_new (
          id TEXT PRIMARY KEY,
          room_code TEXT NOT NULL UNIQUE,
          game_id TEXT NOT NULL,
          game_title TEXT NOT NULL,
          host_guest_id TEXT NOT NULL,
          host_name TEXT NOT NULL,
          table_code TEXT NOT NULL,
          session_id TEXT,
          mode TEXT NOT NULL,
          visibility TEXT NOT NULL DEFAULT 'TABLE',
          min_players INTEGER NOT NULL DEFAULT 2,
          max_players INTEGER NOT NULL,
          status TEXT NOT NULL CHECK (status IN ('WAITING', 'STARTING', 'PLAYING', 'FINISHED', 'EXPIRED')),
          countdown_ends_at TEXT,
          is_demo_room INTEGER NOT NULL DEFAULT 0,
          state_json TEXT NOT NULL,
          version INTEGER NOT NULL DEFAULT 1,
          match_seq INTEGER NOT NULL DEFAULT 1,
          rewarded_match_seq INTEGER NOT NULL DEFAULT 0,
          created_at TEXT NOT NULL,
          updated_at TEXT NOT NULL,
          expires_at TEXT NOT NULL
        );
        INSERT INTO game_rooms_new (
          id, room_code, game_id, game_title, host_guest_id, host_name, table_code, session_id,
          mode, max_players, status, is_demo_room, state_json, version, match_seq, rewarded_match_seq,
          created_at, updated_at, expires_at
        )
        SELECT
          id, room_code, game_id, game_title, host_guest_id, host_name, table_code, session_id,
          mode, max_players, status, is_demo_room, state_json, version, match_seq, rewarded_match_seq,
          created_at, updated_at, expires_at
        FROM game_rooms;
        DROP TABLE game_rooms;
        ALTER TABLE game_rooms_new RENAME TO game_rooms;
      `);
      db.exec('COMMIT;');
    } catch (err) {
      db.exec('ROLLBACK;');
      throw err;
    } finally {
      db.exec('PRAGMA foreign_keys = ON;');
    }
  } else {
    if (!hasColumn(db, 'game_rooms', 'visibility')) {
      db.exec("ALTER TABLE game_rooms ADD COLUMN visibility TEXT NOT NULL DEFAULT 'TABLE';");
    }
    if (!hasColumn(db, 'game_rooms', 'min_players')) {
      db.exec('ALTER TABLE game_rooms ADD COLUMN min_players INTEGER NOT NULL DEFAULT 2;');
    }
    if (!hasColumn(db, 'game_rooms', 'countdown_ends_at')) {
      db.exec('ALTER TABLE game_rooms ADD COLUMN countdown_ends_at TEXT;');
    }
  }

  if (!hasColumn(db, 'game_room_players', 'ready')) {
    db.exec('ALTER TABLE game_room_players ADD COLUMN ready INTEGER NOT NULL DEFAULT 0;');
  }
  if (!hasColumn(db, 'game_room_players', 'score')) {
    db.exec('ALTER TABLE game_room_players ADD COLUMN score INTEGER NOT NULL DEFAULT 0;');
  }
}

function seedInitialData(db: DatabaseSync) {
  const now = new Date().toISOString();

  const existingSettings = db.prepare('SELECT id FROM restaurant_settings WHERE id = 1').get();
  if (!existingSettings) {
    const defaultSsid = process.env.WIFI_DEFAULT_SSID || 'UrbanFork_Guest_5G';
    const rawSec = process.env.WIFI_DEFAULT_SECURITY;
    const defaultSec: WifiSecurityType =
      rawSec === 'WEP' || rawSec === 'nopass' ? rawSec : 'WPA';
    const defaultPass =
      defaultSec === 'nopass' ? '' : (process.env.WIFI_DEFAULT_PASSWORD || 'urbanfork2026');

    db.prepare(
      `INSERT INTO restaurant_settings (
        id, restaurant_name, branch_name, wifi_ssid, wifi_security, wifi_password, wifi_hidden,
        captive_portal_enabled, captive_portal_note, public_app_url, updated_at
      ) VALUES (1, ?, ?, ?, ?, ?, 0, 0, ?, ?, ?)`
    ).run(
      process.env.RESTAURANT_NAME || 'The Urban Fork',
      process.env.RESTAURANT_BRANCH || 'Koregaon Park, Pune',
      defaultSsid,
      defaultSec,
      defaultPass,
      'Optional router integration: configure router captive-portal splash redirect to your DineSync join URL. Not a universal browser capability.',
      process.env.PUBLIC_APP_URL || '',
      now
    );
  }

  const tableCountRow = db.prepare('SELECT COUNT(*) as cnt FROM tables').get() as { cnt: number };
  if (tableCountRow.cnt === 0) {
    const insertTable = db.prepare(
      `INSERT INTO tables (id, code, zone, seats, status, assigned_waiter, active_session_id, active_game_title)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    );
    const insertSession = db.prepare(
      `INSERT INTO dining_sessions (id, table_id, table_code, status, created_at)
       VALUES (?, ?, ?, 'ACTIVE', ?)`
    );
    const insertQr = db.prepare(
      `INSERT INTO table_qr_tokens (token, table_id, expires_at, revoked_at, created_at)
       VALUES (?, ?, NULL, NULL, ?)`
    );

    initialTables.forEach((t, index) => {
      const tableId = `tbl_${String(index + 1).padStart(2, '0')}`;
      const needsActiveSession =
        t.status !== 'Available' && t.status !== 'Reserved';
      const sessionId = needsActiveSession ? `ses_seed_${t.code.toLowerCase().replace('-', '')}` : null;
      if (sessionId) {
        insertSession.run(sessionId, tableId, t.code, now);
      }
      insertTable.run(
        tableId,
        t.code,
        t.zone,
        t.seats,
        t.status,
        t.assignedWaiter,
        sessionId,
        t.activeGameTitle
      );
      insertQr.run(generateOpaqueToken(18), tableId, now);
    });
  }

  const menuCountRow = db.prepare('SELECT COUNT(*) as cnt FROM menu_items').get() as { cnt: number };
  if (menuCountRow.cnt === 0) {
    const insertMenu = db.prepare(
      `INSERT INTO menu_items (
        id, name, category, price_inr, description, portion_size, prep_minutes,
        is_veg, is_chef_special, spice_level, ingredients_json, allergens_json,
        station, rating, is_available, stock_qty, low_stock_threshold, image_src,
        nutrition_verified, calories_info, allergen_verified
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, NULL, 1)`
    );
    for (const item of seedMenuItems) {
      insertMenu.run(
        item.id,
        item.name,
        item.category,
        item.priceInr,
        item.description,
        item.portionSize,
        item.prepMinutes,
        item.isVeg ? 1 : 0,
        item.isChefSpecial ? 1 : 0,
        item.spiceLevel,
        JSON.stringify(item.ingredients),
        JSON.stringify(item.allergens),
        item.station,
        item.rating,
        item.isAvailable ? 1 : 0,
        item.stockQty ?? 25,
        item.lowStockThreshold ?? 5,
        item.imageSrc ?? null
      );
    }
  } else {
    // Sync per-dish artwork paths on pre-existing SQLite databases
    const updateArtwork = db.prepare(
      `UPDATE menu_items SET image_src = ? WHERE id = ? AND (image_src IS NULL OR image_src LIKE '/assets/img_%')`
    );
    for (const item of seedMenuItems) {
      if (item.imageSrc) {
        updateArtwork.run(item.imageSrc, item.id);
      }
    }
  }

  const resCountRow = db.prepare('SELECT COUNT(*) as cnt FROM reservations').get() as { cnt: number };
  if (resCountRow.cnt === 0) {
    const t05 = db.prepare("SELECT id, code FROM tables WHERE code = 'T-05'").get() as
      | { id: string; code: string }
      | undefined;
    if (t05) {
      const twoHoursLater = new Date(Date.now() + 2 * 3600_000).toISOString();
      db.prepare(
        `INSERT INTO reservations (id, table_id, table_code, guest_name, guest_contact, party_size, reserved_for, duration_minutes, status, notes, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, 90, 'CONFIRMED', ?, ?)`
      ).run(
        'res_seed_t05',
        t05.id,
        t05.code,
        'Meera & Party (Sample)',
        '+91 98200 11223',
        5,
        twoHoursLater,
        'Arcade Lounge corner table · Birthday dessert prep',
        now
      );
    }
  }

  const insertGame = db.prepare(
    'INSERT OR IGNORE INTO game_settings (game_id, is_enabled) VALUES (?, ?)'
  );
  for (const g of gameRegistry) {
    insertGame.run(g.id, g.isEnabled ? 1 : 0);
  }

  const triviaCountRow = db.prepare('SELECT COUNT(*) as cnt FROM trivia_questions').get() as { cnt: number };
  if (triviaCountRow.cnt === 0) {
    const insertTrivia = db.prepare(
      `INSERT INTO trivia_questions (id, category, question, options_json, correct_index, is_custom)
       VALUES (?, ?, ?, ?, ?, ?)`
    );
    for (const q of initialTriviaQuestions) {
      insertTrivia.run(
        q.id,
        q.category,
        q.question,
        JSON.stringify(q.options),
        q.correctIndex,
        q.isCustomRestaurantTrivia ? 1 : 0
      );
    }
  }

  const ordersCountRow = db.prepare('SELECT COUNT(*) as cnt FROM orders').get() as { cnt: number };
  if (ordersCountRow.cnt === 0) {
    const insertOrder = db.prepare(
      `INSERT INTO orders (id, seq_num, session_id, table_id, table_code, guest_id, status, placed_at, is_priority, is_demo)
       VALUES (?, ?, ?, ?, ?, NULL, ?, ?, ?, 1)`
    );
    const insertOrderItem = db.prepare(
      `INSERT INTO order_items (
        order_id, menu_item_id, dish_name, unit_price_inr, quantity, owner_name, guest_id, note, allergens_json, station, is_ready
      ) VALUES (?, ?, ?, ?, ?, ?, NULL, ?, ?, ?, ?)`
    );

    initialOrders.forEach((order, i) => {
      const tableRow = db.prepare('SELECT id, active_session_id FROM tables WHERE code = ?').get(order.tableCode) as
        | { id: string; active_session_id: string | null }
        | undefined;
      const tableId = tableRow?.id ?? 'tbl_04';
      const sessionId = tableRow?.active_session_id ?? `ses_seed_${order.tableCode.toLowerCase().replace('-', '')}`;
      const placedDate = new Date(Date.now() - order.elapsedMinutes * 60_000).toISOString();
      const parsedNum = Number.parseInt(order.id.replace(/\D+/g, ''), 10);
      const seqNum = Number.isFinite(parsedNum) ? parsedNum : 102 + i;

      insertOrder.run(
        order.id,
        seqNum,
        sessionId,
        tableId,
        order.tableCode,
        order.status,
        placedDate,
        order.isPriority ? 1 : 0
      );

      for (const line of order.items) {
        const matchedMenu = seedMenuItems.find((m) => m.name === line.dishName);
        insertOrderItem.run(
          order.id,
          matchedMenu?.id ?? 'm1',
          line.dishName,
          line.priceInr,
          line.quantity,
          line.ownerName,
          line.note,
          JSON.stringify(line.allergens),
          line.station,
          line.isReady ? 1 : 0
        );
      }
    });
  }

  const srCountRow = db.prepare('SELECT COUNT(*) as cnt FROM service_requests').get() as { cnt: number };
  if (srCountRow.cnt === 0) {
    const insertSr = db.prepare(
      `INSERT INTO service_requests (id, session_id, table_id, table_code, guest_id, type, note, status, resolved, created_at)
       VALUES (?, ?, ?, ?, NULL, ?, ?, 'PENDING', ?, ?)`
    );
    for (const sr of initialServiceRequests) {
      const tableRow = db.prepare('SELECT id, active_session_id FROM tables WHERE code = ?').get(sr.tableCode) as
        | { id: string; active_session_id: string | null }
        | undefined;
      insertSr.run(
        sr.id,
        tableRow?.active_session_id ?? null,
        tableRow?.id ?? 'tbl_08',
        sr.tableCode,
        sr.type,
        sr.note,
        sr.resolved ? 1 : 0,
        now
      );
    }
  }

  const payCountRow = db.prepare('SELECT COUNT(*) as cnt FROM payments').get() as { cnt: number };
  if (payCountRow.cnt === 0) {
    const insertPay = db.prepare(
      `INSERT INTO payments (id, session_id, table_code, guest_id, method_label, split_mode, amount_inr, status_label, created_at, is_demo)
       VALUES (?, NULL, ?, NULL, ?, ?, ?, ?, ?, 1)`
    );
    for (const p of initialPayments) {
      insertPay.run(p.id, p.tableCode, p.methodLabel, p.splitMode, p.amountInr, p.statusLabel, now);
    }
  }

  const loungeCountRow = db.prepare('SELECT COUNT(*) as cnt FROM lounge_reactions').get() as { cnt: number };
  if (loungeCountRow.cnt === 0) {
    const insertReaction = db.prepare(
      'INSERT INTO lounge_reactions (guest_id, nickname, table_code, reaction, created_at) VALUES (NULL, ?, ?, ?, ?)'
    );
    insertReaction.run('Rohan (Demo Diner)', 'T-04', 'GG!', now);
    insertReaction.run('Ananya (Demo Diner)', 'T-04', "Let's play Guess the Price!", now);
  }
}
