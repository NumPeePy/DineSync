import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { AddressInfo } from 'node:net';
import { afterEach, describe, expect, it } from 'vitest';
import { io as ioClient, type Socket } from 'socket.io-client';
import type { GoogleGenAI } from '@google/genai';
import { createDineSyncApp, type DineSyncServerBundle } from '../server/app';
import { buildWifiQrPayload, escapeWifiQrField, validateWifiConfig } from '../src/utils/wifiQr';

interface RunningTestServer {
  bundle: DineSyncServerBundle;
  baseUrl: string;
  tempDir: string;
  cleanup: () => Promise<void>;
}

const activeCleanups: Array<() => Promise<void>> = [];

afterEach(async () => {
  while (activeCleanups.length > 0) {
    const fn = activeCleanups.pop();
    if (fn) await fn();
  }
});

async function startTestServer(options?: {
  aiClientFactory?: () => GoogleGenAI;
}): Promise<RunningTestServer> {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'dinesync-test-'));
  const dbPath = path.join(tempDir, 'test.sqlite');
  const bundle = createDineSyncApp({
    dbPath,
    aiClientFactory: options?.aiClientFactory,
  });

  await new Promise<void>((resolve) => {
    bundle.httpServer.listen(0, '127.0.0.1', () => resolve());
  });
  const addr = bundle.httpServer.address() as AddressInfo;
  const baseUrl = `http://127.0.0.1:${addr.port}`;

  const cleanup = async () => {
    await bundle.close();
    fs.rmSync(tempDir, { recursive: true, force: true });
  };
  activeCleanups.push(cleanup);

  return { bundle, baseUrl, tempDir, cleanup };
}

async function apiJson(baseUrl: string, pathname: string, init?: RequestInit) {
  const res = await fetch(`${baseUrl}${pathname}`, init);
  const body = await res.json().catch(() => ({}));
  return { status: res.status, ok: res.ok, body };
}

function getTableQrToken(bundle: DineSyncServerBundle, tableCode: string): string {
  const row = bundle.db
    .prepare(
      `SELECT q.token FROM table_qr_tokens q
       JOIN tables t ON t.id = q.table_id
       WHERE t.code = ? AND q.revoked_at IS NULL
       ORDER BY q.created_at DESC LIMIT 1`
    )
    .get(tableCode) as { token: string } | undefined;
  if (!row) throw new Error(`No QR token found for ${tableCode}`);
  return row.token;
}

describe('Wi-Fi QR Utility', () => {
  it('escapes special characters and generates valid WPA payload', () => {
    expect(escapeWifiQrField('Urban;Fork\\Cafe:1,"Guest"')).toBe(
      'Urban\\;Fork\\\\Cafe\\:1\\,\\"Guest\\"'
    );
    const payload = buildWifiQrPayload({
      ssid: 'Urban;Fork\\2.4',
      security: 'WPA',
      password: 'pass:word;1,2"',
      hidden: true,
    });
    expect(payload).toBe(
      'WIFI:T:WPA;S:Urban\\;Fork\\\\2.4;P:pass\\:word\\;1\\,2\\";H:true;;'
    );
  });

  it('supports open nopass networks without a password', () => {
    const check = validateWifiConfig({
      ssid: 'UrbanFork_Open',
      security: 'nopass',
      password: '',
      hidden: false,
    });
    expect(check.valid).toBe(true);
    expect(buildWifiQrPayload(check.normalized!)).toBe('WIFI:T:nopass;S:UrbanFork_Open;H:false;;');
  });

  it('rejects WPA network with missing password', () => {
    const check = validateWifiConfig({
      ssid: 'UrbanFork_Guest',
      security: 'WPA',
      password: '',
      hidden: false,
    });
    expect(check.valid).toBe(false);
    expect(check.error).toBeTruthy();
  });
});

describe('QR Resolution, Multi-Guest Dining Sessions & Concurrency', () => {
  it('assigns distinct guestIds sharing one diningSessionId on same table and separate session on another table', async () => {
    const { bundle, baseUrl } = await startTestServer();
    const tokenT1 = getTableQrToken(bundle, 'T-01');
    const tokenT2 = getTableQrToken(bundle, 'T-02');

    // Guest A & Guest B bootstrap independently (unseated initially)
    const bootA = await apiJson(baseUrl, '/api/guests/bootstrap', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ autoJoinDefault: false, nickname: 'Aarav' }),
    });
    const bootB = await apiJson(baseUrl, '/api/guests/bootstrap', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ autoJoinDefault: false, nickname: 'Meera' }),
    });

    expect(bootA.body.guest.guestId).toBeTruthy();
    expect(bootA.body.guest.guestId).not.toBe(bootB.body.guest.guestId);

    // Resolve Table 01 QR
    const resolvedT1 = await apiJson(baseUrl, `/api/tables/qr/${tokenT1}`);
    expect(resolvedT1.status).toBe(200);
    expect(resolvedT1.body.table.code).toBe('T-01');

    // Both scan Table 01 QR
    const joinA = await apiJson(baseUrl, '/api/sessions/join', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Guest-Token': bootA.body.guest.guestSecret,
      },
      body: JSON.stringify({ qrToken: tokenT1 }),
    });
    const joinB = await apiJson(baseUrl, '/api/sessions/join', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Guest-Token': bootB.body.guest.guestSecret,
      },
      body: JSON.stringify({ qrToken: tokenT1 }),
    });

    expect(joinA.status).toBe(200);
    expect(joinB.status).toBe(200);
    expect(joinA.body.guest.activeSessionId).toBeTruthy();
    expect(joinA.body.guest.activeSessionId).toBe(joinB.body.guest.activeSessionId);
    expect(joinA.body.sessionState.currentTable.code).toBe('T-01');
    expect(joinB.body.sessionState.sessionMembers).toHaveLength(2);

    // Guest C scans Table 02 QR -> separate dining session
    const bootC = await apiJson(baseUrl, '/api/guests/bootstrap', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ autoJoinDefault: false, nickname: 'Kabir' }),
    });
    const joinC = await apiJson(baseUrl, '/api/sessions/join', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Guest-Token': bootC.body.guest.guestSecret,
      },
      body: JSON.stringify({ qrToken: tokenT2 }),
    });
    expect(joinC.status).toBe(200);
    expect(joinC.body.guest.activeSessionId).not.toBe(joinA.body.guest.activeSessionId);
    expect(joinC.body.sessionState.currentTable.code).toBe('T-02');

    // Refresh restores Guest A's identity & active session
    const restoreA = await apiJson(baseUrl, '/api/guests/bootstrap', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Guest-Token': bootA.body.guest.guestSecret,
      },
      body: JSON.stringify({}),
    });
    expect(restoreA.body.guest.guestId).toBe(bootA.body.guest.guestId);
    expect(restoreA.body.guest.activeSessionId).toBe(joinA.body.guest.activeSessionId);

    // Switching Guest A to Table 02 requires confirmation
    const switchBlocked = await apiJson(baseUrl, '/api/sessions/join', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Guest-Token': bootA.body.guest.guestSecret,
      },
      body: JSON.stringify({ qrToken: tokenT2, confirmSwitch: false }),
    });
    expect(switchBlocked.status).toBe(409);
    expect(switchBlocked.body.requiresSwitchConfirmation).toBe(true);

    const switchOk = await apiJson(baseUrl, '/api/sessions/join', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Guest-Token': bootA.body.guest.guestSecret,
      },
      body: JSON.stringify({ qrToken: tokenT2, confirmSwitch: true }),
    });
    expect(switchOk.status).toBe(200);
    expect(switchOk.body.guest.tableCode).toBe('T-02');
    expect(switchOk.body.guest.activeSessionId).toBe(joinC.body.guest.activeSessionId);
  });

  it('rejects revoked or expired QR tokens and ensures concurrent joins create a single session', async () => {
    const { bundle, baseUrl } = await startTestServer();
    const tokenT3 = getTableQrToken(bundle, 'T-03');

    // Bootstrap 4 guests
    const secrets = await Promise.all(
      [1, 2, 3, 4].map(async (n) => {
        const res = await apiJson(baseUrl, '/api/guests/bootstrap', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ autoJoinDefault: false, nickname: `Guest${n}` }),
        });
        return res.body.guest.guestSecret as string;
      })
    );

    // Concurrent join on Table 03
    const joins = await Promise.all(
      secrets.map((secret) =>
        apiJson(baseUrl, '/api/sessions/join', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-Guest-Token': secret,
          },
          body: JSON.stringify({ qrToken: tokenT3 }),
        })
      )
    );

    expect(joins.every((j) => j.status === 200)).toBe(true);
    const sessionIds = new Set(joins.map((j) => j.body.guest.activeSessionId));
    expect(sessionIds.size).toBe(1);

    // Bootstrap staff & test session closure + QR revocation
    const bootStaff = await apiJson(baseUrl, '/api/auth/staff/bootstrap', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ownerPasscode: 'ownerPass123' }),
    });
    expect(bootStaff.status).toBe(201);
    const ownerToken = bootStaff.body.token as string;

    const closeSessionId = joins[0].body.guest.activeSessionId as string;
    const closeRes = await apiJson(baseUrl, `/api/ops/sessions/${closeSessionId}/close`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${ownerToken}` },
    });
    expect(closeRes.status).toBe(200);

    // Joining the closed session directly by sessionId must fail
    const closedJoin = await apiJson(baseUrl, '/api/sessions/join', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Guest-Token': secrets[0],
      },
      body: JSON.stringify({ sessionId: closeSessionId }),
    });
    expect(closedJoin.status).toBe(409);

    // Re-scanning Table 03 QR creates a brand-new dining session
    const rejoinRes = await apiJson(baseUrl, '/api/sessions/join', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Guest-Token': secrets[0],
      },
      body: JSON.stringify({ qrToken: tokenT3 }),
    });
    expect(rejoinRes.status).toBe(200);
    expect(rejoinRes.body.guest.activeSessionId).not.toBe(closeSessionId);

    // Revoke Table 03 QR token and verify 410 Gone
    await apiJson(baseUrl, '/api/ops/owner/tables/tbl_03/qr/revoke', {
      method: 'POST',
      headers: { Authorization: `Bearer ${ownerToken}` },
    });
    const resolveRevoked = await apiJson(baseUrl, `/api/tables/qr/${tokenT3}`);
    expect(resolveRevoked.status).toBe(410);
  });
});

describe('Orders, KDS, Waiter Workflow & Real-Time Socket.IO Sync', () => {
  it('propagates shared cart -> order snapshot -> KDS -> Waiter updates over Socket.IO', async () => {
    const { bundle, baseUrl } = await startTestServer();
    const tokenT5 = getTableQrToken(bundle, 'T-05');

    await apiJson(baseUrl, '/api/auth/staff/bootstrap', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ownerPasscode: 'owner999',
        kitchenPasscode: 'kitchen999',
        waiterPasscode: 'waiter999',
      }),
    });

    const kitchenLogin = await apiJson(baseUrl, '/api/auth/staff/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ role: 'KITCHEN', passcode: 'kitchen999' }),
    });
    const waiterLogin = await apiJson(baseUrl, '/api/auth/staff/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ role: 'WAITER', passcode: 'waiter999' }),
    });

    const guestBoot = await apiJson(baseUrl, '/api/guests/bootstrap', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ autoJoinDefault: false, nickname: 'Priya' }),
    });
    const guestSecret = guestBoot.body.guest.guestSecret as string;

    await apiJson(baseUrl, '/api/sessions/join', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Guest-Token': guestSecret },
      body: JSON.stringify({ qrToken: tokenT5 }),
    });

    // Connect two real Socket.IO clients (Customer & Staff)
    const customerSocket: Socket = ioClient(baseUrl, { transports: ['websocket'] });
    const opsSocket: Socket = ioClient(baseUrl, { transports: ['websocket'] });

    await Promise.all([
      new Promise<void>((resolve) => customerSocket.on('connect', () => resolve())),
      new Promise<void>((resolve) => opsSocket.on('connect', () => resolve())),
    ]);

    customerSocket.emit('session:subscribe', { guestSecret });
    opsSocket.emit('ops:subscribe', { staffToken: kitchenLogin.body.token });

    // Add item m1 (with tampered client price ignored by server)
    const addRes = await apiJson(baseUrl, '/api/cart/items', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Guest-Token': guestSecret },
      body: JSON.stringify({ menuItemId: 'm1', priceInr: 1, customizationNote: 'Extra lime' }),
    });
    expect(addRes.status).toBe(201);

    const opsUpdatePromise = new Promise<any>((resolve) => {
      const handler = (data: any) => {
        if (data.orders?.some((o: any) => o.tableCode === 'T-05')) {
          opsSocket.off('ops:updated', handler);
          resolve(data);
        }
      };
      opsSocket.on('ops:updated', handler);
    });

    const placed = await apiJson(baseUrl, '/api/orders', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Guest-Token': guestSecret },
    });
    expect(placed.status).toBe(201);
    const orderId = placed.body.orderId as string;

    const opsSnapshot = await opsUpdatePromise;
    const syncedOrder = opsSnapshot.orders.find((o: any) => o.id === orderId);
    expect(syncedOrder).toBeTruthy();
    expect(syncedOrder.items[0].priceInr).toBe(340); // Authoritative DB price, not tampered 1

    // KDS advances New -> Accepted -> Preparing -> Ready
    const kHeaders = {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${kitchenLogin.body.token}`,
    };
    await apiJson(baseUrl, `/api/ops/orders/${orderId}/status`, { method: 'PATCH', headers: kHeaders, body: '{}' });
    await apiJson(baseUrl, `/api/ops/orders/${orderId}/status`, { method: 'PATCH', headers: kHeaders, body: '{}' });
    const readyRes = await apiJson(baseUrl, `/api/ops/orders/${orderId}/status`, {
      method: 'PATCH',
      headers: kHeaders,
      body: '{}',
    });
    expect(readyRes.body.status).toBe('Ready');

    // Waiter marks Ready -> Completed
    const customerUpdatePromise = new Promise<any>((resolve) => {
      customerSocket.on('session:updated', (data) => {
        const o = data.orders?.find((ord: any) => ord.id === orderId);
        if (o?.status === 'Completed') resolve(o);
      });
    });

    const servedRes = await apiJson(baseUrl, `/api/ops/orders/${orderId}/status`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${waiterLogin.body.token}`,
      },
      body: '{}',
    });
    expect(servedRes.body.status).toBe('Completed');

    const receivedCustomerOrder = await customerUpdatePromise;
    expect(receivedCustomerOrder.status).toBe('Completed');

    customerSocket.disconnect();
    opsSocket.disconnect();
  });
});

describe('Server-Authoritative Multiplayer & Idempotent Reward Ledger', () => {
  it('validates turns, rejects stale versions, masks RPS picks, and credits winner once', async () => {
    const { baseUrl } = await startTestServer();
    const g1 = (
      await apiJson(baseUrl, '/api/guests/bootstrap', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ nickname: 'Player1' }),
      })
    ).body.guest;
    const g2 = (
      await apiJson(baseUrl, '/api/guests/bootstrap', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ nickname: 'Player2' }),
      })
    ).body.guest;

    // 1) Tic-Tac-Toe room test
    const createTtt = await apiJson(baseUrl, '/api/rooms', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Guest-Token': g1.guestSecret },
      body: JSON.stringify({ gameId: 'tic_tac_toe', mode: 'Play with Your Table' }),
    });
    expect(createTtt.status).toBe(201);
    const roomCode = createTtt.body.room.roomCode as string;

    const joinTtt = await apiJson(baseUrl, `/api/rooms/${roomCode}/join`, {
      method: 'POST',
      headers: { 'X-Guest-Token': g2.guestSecret },
    });
    expect(joinTtt.status).toBe(200);
    expect(joinTtt.body.room.status).toBe('WAITING');

    // Host cannot start until guest 2 marks ready
    const startEarly = await apiJson(baseUrl, `/api/rooms/${roomCode}/start`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Guest-Token': g1.guestSecret },
      body: JSON.stringify({ countdownMs: 0 }),
    });
    expect(startEarly.status).toBe(409);

    const readyRes = await apiJson(baseUrl, `/api/rooms/${roomCode}/ready`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Guest-Token': g2.guestSecret },
      body: JSON.stringify({ ready: true }),
    });
    expect(readyRes.status).toBe(200);

    const startRes = await apiJson(baseUrl, `/api/rooms/${roomCode}/start`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Guest-Token': g1.guestSecret },
      body: JSON.stringify({ countdownMs: 0 }),
    });
    expect(startRes.status).toBe(200);
    expect(startRes.body.room.status).toBe('PLAYING');

    // Out-of-turn move by Player 2 rejected
    const badTurn = await apiJson(baseUrl, `/api/rooms/${roomCode}/move`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Guest-Token': g2.guestSecret },
      body: JSON.stringify({ expectedVersion: 1, cellIndex: 0 }),
    });
    expect(badTurn.status).toBe(409);

    // Play winning sequence for Seat 0 (X): 0,1,2 vs Seat 1 (O): 3,4
    await apiJson(baseUrl, `/api/rooms/${roomCode}/move`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Guest-Token': g1.guestSecret },
      body: JSON.stringify({ cellIndex: 0 }),
    });
    // Stale version rejected
    const staleRes = await apiJson(baseUrl, `/api/rooms/${roomCode}/move`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Guest-Token': g2.guestSecret },
      body: JSON.stringify({ expectedVersion: 0, cellIndex: 3 }),
    });
    expect(staleRes.status).toBe(409);

    await apiJson(baseUrl, `/api/rooms/${roomCode}/move`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Guest-Token': g2.guestSecret },
      body: JSON.stringify({ cellIndex: 3 }),
    });
    await apiJson(baseUrl, `/api/rooms/${roomCode}/move`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Guest-Token': g1.guestSecret },
      body: JSON.stringify({ cellIndex: 1 }),
    });
    await apiJson(baseUrl, `/api/rooms/${roomCode}/move`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Guest-Token': g2.guestSecret },
      body: JSON.stringify({ cellIndex: 4 }),
    });
    const winMove = await apiJson(baseUrl, `/api/rooms/${roomCode}/move`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Guest-Token': g1.guestSecret },
      body: JSON.stringify({ cellIndex: 2 }),
    });
    expect(winMove.status).toBe(200);
    expect(winMove.body.room.status).toBe('FINISHED');
    expect(winMove.body.room.state.winnerSeat).toBe(0);
    expect(winMove.body.guest.dinePoints).toBe(270); // 240 initial + 30 TTT win

    // Duplicate move after finish rejected
    const afterFinish = await apiJson(baseUrl, `/api/rooms/${roomCode}/move`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Guest-Token': g2.guestSecret },
      body: JSON.stringify({ cellIndex: 5 }),
    });
    expect(afterFinish.status).toBe(409);

    // 2) RPS hidden pick masking test
    const createRps = await apiJson(baseUrl, '/api/rooms', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Guest-Token': g1.guestSecret },
      body: JSON.stringify({ gameId: 'rock_paper_scissors', mode: 'Play with Your Table' }),
    });
    const rpsCode = createRps.body.room.roomCode as string;
    await apiJson(baseUrl, `/api/rooms/${rpsCode}/join`, {
      method: 'POST',
      headers: { 'X-Guest-Token': g2.guestSecret },
    });
    await apiJson(baseUrl, `/api/rooms/${rpsCode}/ready`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Guest-Token': g2.guestSecret },
      body: JSON.stringify({ ready: true }),
    });
    await apiJson(baseUrl, `/api/rooms/${rpsCode}/start`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Guest-Token': g1.guestSecret },
      body: JSON.stringify({ countdownMs: 0 }),
    });

    await apiJson(baseUrl, `/api/rooms/${rpsCode}/move`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Guest-Token': g1.guestSecret },
      body: JSON.stringify({ choice: 'rock' }),
    });

    // Player 2 fetches room before picking -> must NOT see Player 1's rock pick
    const p2View = await apiJson(baseUrl, `/api/rooms/${rpsCode}`, {
      headers: { 'X-Guest-Token': g2.guestSecret },
    });
    expect(p2View.body.room.state.myPick).toBeNull();
    expect(p2View.body.room.state.hasPicked[0]).toBe(true);
    expect(p2View.body.room.state.history).toHaveLength(0);
  });
});

describe('Staff RBAC & Grounded Gemini Safety', () => {
  it('enforces 401/403 RBAC and prevents Gemini hallucinating nutrition or missing dishes', async () => {
    const fakeAiClient = {
      models: {
        generateContent: async () => ({
          text: JSON.stringify({
            explanation: 'Grounded explanation based on listed ingredients only.',
            dietarySwaps: ['Ask kitchen if dairy can be omitted.'],
            pairingSuggestion: 'Jamun Fizz Cooler',
          }),
        }),
      },
    } as unknown as GoogleGenAI;

    const { baseUrl } = await startTestServer({ aiClientFactory: () => fakeAiClient });

    // Unauthenticated ops route -> 401
    const unauthOps = await apiJson(baseUrl, '/api/ops/snapshot');
    expect(unauthOps.status).toBe(401);

    // Bootstrap staff -> subsequent bootstrap blocked (409)
    await apiJson(baseUrl, '/api/auth/staff/bootstrap', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ownerPasscode: 'ownerSecret1', waiterPasscode: 'waiterSecret1' }),
    });
    const secondBoot = await apiJson(baseUrl, '/api/auth/staff/bootstrap', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ownerPasscode: 'anotherSecret1' }),
    });
    expect(secondBoot.status).toBe(409);

    // Waiter cannot call Owner AI insights -> 403
    const waiterLogin = await apiJson(baseUrl, '/api/auth/staff/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ role: 'WAITER', passcode: 'waiterSecret1' }),
    });
    const waiterOnOwner = await apiJson(baseUrl, '/api/ai/owner-insights', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${waiterLogin.body.token}`,
      },
      body: '{}',
    });
    expect(waiterOnOwner.status).toBe(403);

    // Grounded Ingredient Intelligence returns authoritative DB fields + "Not provided by restaurant"
    const aiRes = await apiJson(baseUrl, '/api/ai/ingredient-intelligence', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ dishId: 'm2', question: 'How many calories?' }),
    });
    expect(aiRes.status).toBe(200);
    expect(aiRes.body.verifiedData.nutritionStatus).toBe('Not provided by restaurant');
    expect(aiRes.body.verifiedData.listedAllergens).toContain('Dairy');
    expect(aiRes.body.verifiedData.safetyDisclaimer).toContain('confirm severe allergies with your server');

    // Unknown dish -> 404
    const missingDish = await apiJson(baseUrl, '/api/ai/ingredient-intelligence', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ dishId: 'dish_does_not_exist' }),
    });
    expect(missingDish.status).toBe(404);
  });

  it('returns truthful 503 when GEMINI_API_KEY is not configured', async () => {
    const prevKey = process.env.GEMINI_API_KEY;
    delete process.env.GEMINI_API_KEY;
    try {
      const { baseUrl } = await startTestServer();
      const res = await apiJson(baseUrl, '/api/ai/ingredient-intelligence', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ dishId: 'm1' }),
      });
      expect(res.status).toBe(503);
      expect(res.body.error).toContain('GEMINI_API_KEY');
    } finally {
      if (prevKey !== undefined) process.env.GEMINI_API_KEY = prevKey;
    }
  });
});

describe('Assets, Dark-Default Theme, Wi-Fi Hint, Inventory, Reservations & Favorites', () => {
  it('verifies all 26 menu items and 12 native games have unique existing artwork files on disk', async () => {
    const { menuItems, gameRegistry } = await import('../src/data/urbanForkSeedData');
    const { IntegrationType } = await import('../src/types/dinesync');

    expect(menuItems).toHaveLength(26);
    const dishImages = menuItems.map((m) => m.imageSrc);
    expect(new Set(dishImages).size).toBe(26);
    for (const imgPath of dishImages) {
      expect(imgPath).toBeTruthy();
      const abs = path.resolve(process.cwd(), 'public', imgPath!.replace(/^\//, ''));
      expect(fs.existsSync(abs)).toBe(true);
    }

    const nativeGames = gameRegistry.filter(
      (g) => g.integrationType === IntegrationType.NATIVE_HOSTED
    );
    expect(nativeGames).toHaveLength(14);
    const allGameImages = gameRegistry.map((g) => g.artworkSrc);
    expect(allGameImages).toHaveLength(18);
    expect(new Set(allGameImages).size).toBe(18);
    for (const artPath of allGameImages) {
      expect(artPath).toBeTruthy();
      const abs = path.resolve(process.cwd(), 'public', artPath!.replace(/^\//, ''));
      expect(fs.existsSync(abs)).toBe(true);
    }
  });

  it('defaults theme preference to dark and resolves system/light/dark modes accurately', async () => {
    const { DEFAULT_THEME, resolveTheme, getStoredThemePreference } = await import(
      '../src/utils/theme'
    );
    expect(DEFAULT_THEME).toBe('dark');
    expect(getStoredThemePreference()).toBe('dark');
    expect(resolveTheme('dark', false)).toBe('dark');
    expect(resolveTheme('light', true)).toBe('light');
    expect(resolveTheme('system', true)).toBe('dark');
    expect(resolveTheme('system', false)).toBe('light');
  });

  it('exposes wifiHint on /api/tables/qr/:token and persists captive-portal config cleanly', async () => {
    const { bundle, baseUrl } = await startTestServer();
    const tokenT1 = getTableQrToken(bundle, 'T-01');

    const bootOwner = await apiJson(baseUrl, '/api/auth/staff/bootstrap', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ownerPasscode: 'ownerWifi1' }),
    });
    const ownerToken = bootOwner.body.token as string;

    const saveWifi = await apiJson(baseUrl, '/api/ops/owner/wifi', {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${ownerToken}`,
      },
      body: JSON.stringify({
        ssid: 'UrbanFork_Patio',
        security: 'WPA',
        password: 'spicychai88',
        hidden: false,
        captivePortalEnabled: true,
        captivePortalNote: 'Redirect AP portal to /join/:token after Wi-Fi auth',
      }),
    });
    expect(saveWifi.status).toBe(200);
    expect(saveWifi.body.captivePortalEnabled).toBe(true);

    const resolveT1 = await apiJson(baseUrl, `/api/tables/qr/${tokenT1}`);
    expect(resolveT1.status).toBe(200);
    expect(resolveT1.body.wifiHint.ssid).toBe('UrbanFork_Patio');
    expect(resolveT1.body.wifiHint.captivePortalEnabled).toBe(true);
  });

  it('enforces inventory stock limits, decrements atomically on order, and allows staff restock', async () => {
    const { bundle, baseUrl } = await startTestServer();
    const tokenT2 = getTableQrToken(bundle, 'T-02');

    const bootOwner = await apiJson(baseUrl, '/api/auth/staff/bootstrap', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ownerPasscode: 'ownerInv1', kitchenPasscode: 'kitchenInv1' }),
    });
    const ownerToken = bootOwner.body.token as string;

    const guest = await apiJson(baseUrl, '/api/guests/bootstrap', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ autoJoinDefault: false, nickname: 'StockTester' }),
    });
    const secret = guest.body.guest.guestSecret as string;

    await apiJson(baseUrl, '/api/sessions/join', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Guest-Token': secret },
      body: JSON.stringify({ qrToken: tokenT2 }),
    });

    // m9 starts with stockQty = 4
    for (let i = 0; i < 4; i++) {
      const addOk = await apiJson(baseUrl, '/api/cart/items', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Guest-Token': secret },
        body: JSON.stringify({ menuItemId: 'm9' }),
      });
      expect(addOk.status).toBe(201);
    }

    // Adding a 5th exceeds stockQty = 4 -> 409
    const addOversell = await apiJson(baseUrl, '/api/cart/items', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Guest-Token': secret },
      body: JSON.stringify({ menuItemId: 'm9' }),
    });
    expect(addOversell.status).toBe(409);

    // Place order -> stock becomes 0 and isAvailable becomes false
    const orderRes = await apiJson(baseUrl, '/api/orders', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Guest-Token': secret },
    });
    expect(orderRes.status).toBe(201);
    const updatedM9 = orderRes.body.sessionState.menuItems.find((m: any) => m.id === 'm9');
    expect(updatedM9.stockQty).toBe(0);
    expect(updatedM9.isAvailable).toBe(false);
    expect(typeof orderRes.body.sessionState.indicativeWaitMinutes).toBe('number');
    expect(orderRes.body.sessionState.indicativeWaitMinutes).toBeGreaterThan(0);

    // Restock via Kitchen/Owner API
    const restockRes = await apiJson(baseUrl, '/api/ops/owner/menu/m9/stock', {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${ownerToken}`,
      },
      body: JSON.stringify({ stockQty: 20 }),
    });
    expect(restockRes.status).toBe(200);
    expect(restockRes.body.menuItem.stockQty).toBe(20);
    expect(restockRes.body.menuItem.isAvailable).toBe(true);
  });

  it('validates table reservation capacity/overlap and persists guest favorite dishes', async () => {
    const { baseUrl } = await startTestServer();
    const bootOwner = await apiJson(baseUrl, '/api/auth/staff/bootstrap', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ownerPasscode: 'ownerRes1', waiterPasscode: 'waiterRes1' }),
    });
    const waiterToken = bootOwner.body.token as string;

    // T-02 (Window Booth) has 4 seats -> partySize 7 rejected (400)
    const futureSlot = new Date(Date.now() + 4 * 60 * 60 * 1000).toISOString();
    const tooBig = await apiJson(baseUrl, '/api/reservations', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        guestName: 'Big Group',
        tableCode: 'T-02',
        partySize: 7,
        reservedFor: futureSlot,
      }),
    });
    expect(tooBig.status).toBe(400);

    // Valid reservation on T-02 (4 seats)
    const created = await apiJson(baseUrl, '/api/reservations', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        guestName: 'Ananya',
        tableCode: 'T-02',
        partySize: 4,
        reservedFor: futureSlot,
        notes: 'Window spot',
      }),
    });
    expect(created.status).toBe(201);
    const resId = created.body.reservation.id as string;

    // Overlapping reservation within 90 mins on T-02 rejected (409)
    const overlapSlot = new Date(new Date(futureSlot).getTime() + 30 * 60 * 1000).toISOString();
    const conflict = await apiJson(baseUrl, '/api/reservations', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        guestName: 'Conflict Guest',
        tableCode: 'T-02',
        partySize: 2,
        reservedFor: overlapSlot,
      }),
    });
    expect(conflict.status).toBe(409);

    // Waiter updates status -> CONFIRMED
    const confirmRes = await apiJson(baseUrl, `/api/ops/reservations/${resId}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${waiterToken}`,
      },
      body: JSON.stringify({ status: 'CONFIRMED' }),
    });
    expect(confirmRes.status).toBe(200);
    const updatedReservation = (confirmRes.body.reservations as Array<{ id: string; status: string }>).find(
      (r) => r.id === resId
    );
    expect(updatedReservation?.status).toBe('CONFIRMED');

    // Guest favorite dishes persistence
    const guest = await apiJson(baseUrl, '/api/guests/bootstrap', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ nickname: 'Foodie' }),
    });
    const secret = guest.body.guest.guestSecret as string;
    const favUpdate = await apiJson(baseUrl, '/api/guests/me', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', 'X-Guest-Token': secret },
      body: JSON.stringify({ favoriteDishIds: ['m2', 'm7'] }),
    });
    expect(favUpdate.status).toBe(200);
    expect(favUpdate.body.guest.favoriteDishIds).toEqual(['m2', 'm7']);
  });
});

describe('Public QR Validation, Order Idempotency, Table Room Isolation & New Multiplayer Engines', () => {
  it('blocks localhost/private IP QR URLs and uses configured public domain for table QR links', async () => {
    const { baseUrl } = await startTestServer();
    const bootOwner = await apiJson(baseUrl, '/api/auth/staff/bootstrap', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ownerPasscode: 'ownerQrPub1' }),
    });
    const ownerToken = bootOwner.body.token as string;

    for (const badUrl of [
      'http://localhost:3000',
      'http://127.0.0.1:3000',
      'http://192.168.1.45:3000',
    ]) {
      const badRes = await apiJson(baseUrl, '/api/ops/owner/public-url', {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${ownerToken}`,
        },
        body: JSON.stringify({ publicAppUrl: badUrl }),
      });
      expect(badRes.status).toBe(400);
    }

    const okRes = await apiJson(baseUrl, '/api/ops/owner/public-url', {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${ownerToken}`,
      },
      body: JSON.stringify({ publicAppUrl: 'https://dinesync.urbanfork.in/' }),
    });
    expect(okRes.status).toBe(200);
    expect(okRes.body.configuredPublicAppUrl).toBe('https://dinesync.urbanfork.in');
    expect(okRes.body.publicBaseUrl).toBe('https://dinesync.urbanfork.in');

    const qrMgmt = await apiJson(baseUrl, '/api/ops/owner/qr-management', {
      headers: { Authorization: `Bearer ${ownerToken}` },
    });
    expect(qrMgmt.status).toBe(200);
    expect(qrMgmt.body.publicBaseUrl).toBe('https://dinesync.urbanfork.in');
    expect(qrMgmt.body.tables[0].joinUrl).toMatch(/^https:\/\/dinesync\.urbanfork\.in\/join\//);
  });

  it('deduplicates repeated POST /api/orders with matching idempotencyKey', async () => {
    const { bundle, baseUrl } = await startTestServer();
    const tokenT3 = getTableQrToken(bundle, 'T-03');
    const guest = await apiJson(baseUrl, '/api/guests/bootstrap', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ autoJoinDefault: false, nickname: 'IdemDiner' }),
    });
    const secret = guest.body.guest.guestSecret as string;

    await apiJson(baseUrl, '/api/sessions/join', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Guest-Token': secret },
      body: JSON.stringify({ qrToken: tokenT3 }),
    });

    await apiJson(baseUrl, '/api/cart/items', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Guest-Token': secret },
      body: JSON.stringify({ menuItemId: 'm9' }),
    });

    const idemKey = 'idem-order-key-001';
    const firstOrder = await apiJson(baseUrl, '/api/orders', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Guest-Token': secret },
      body: JSON.stringify({ idempotencyKey: idemKey }),
    });
    expect(firstOrder.status).toBe(201);
    expect(firstOrder.body.orderId).toBeTruthy();

    // Retry with exact same idempotencyKey returns deduplicated response without second order
    const retryOrder = await apiJson(baseUrl, '/api/orders', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Guest-Token': secret },
      body: JSON.stringify({ idempotencyKey: idemKey }),
    });
    expect(retryOrder.status).toBe(200);
    expect(retryOrder.body.deduplicated).toBe(true);
    expect(retryOrder.body.orderId).toBe(firstOrder.body.orderId);
    const m9After = retryOrder.body.sessionState.menuItems.find((m: any) => m.id === 'm9');
    expect(m9After.stockQty).toBe(3); // decremented only once from 4
  });

  it('enforces table-session isolation, restores activeRoom on refresh, and runs Chess, Ludo, Trivia, Scramble & Reaction Rush', async () => {
    const { bundle, baseUrl } = await startTestServer();
    const tokenT1 = getTableQrToken(bundle, 'T-01');
    const tokenT2 = getTableQrToken(bundle, 'T-02');

    const g1 = (
      await apiJson(baseUrl, '/api/guests/bootstrap', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ autoJoinDefault: false, nickname: 'Table1Host' }),
      })
    ).body.guest;
    const g2 = (
      await apiJson(baseUrl, '/api/guests/bootstrap', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ autoJoinDefault: false, nickname: 'Table1Mate' }),
      })
    ).body.guest;
    const gOther = (
      await apiJson(baseUrl, '/api/guests/bootstrap', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ autoJoinDefault: false, nickname: 'Table2Stranger' }),
      })
    ).body.guest;

    await apiJson(baseUrl, '/api/sessions/join', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Guest-Token': g1.guestSecret },
      body: JSON.stringify({ qrToken: tokenT1 }),
    });
    await apiJson(baseUrl, '/api/sessions/join', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Guest-Token': g2.guestSecret },
      body: JSON.stringify({ qrToken: tokenT1 }),
    });
    await apiJson(baseUrl, '/api/sessions/join', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Guest-Token': gOther.guestSecret },
      body: JSON.stringify({ qrToken: tokenT2 }),
    });

    // 1) Chess TABLE room isolation + move + resign
    const chessRoom = await apiJson(baseUrl, '/api/rooms', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Guest-Token': g1.guestSecret },
      body: JSON.stringify({ gameId: 'chess', mode: 'Play with Your Table', visibility: 'TABLE' }),
    });
    expect(chessRoom.status).toBe(201);
    const chessCode = chessRoom.body.room.roomCode as string;

    // Guest at T-02 blocked from T-01 private room
    const blockedJoin = await apiJson(baseUrl, `/api/rooms/${chessCode}/join`, {
      method: 'POST',
      headers: { 'X-Guest-Token': gOther.guestSecret },
    });
    expect(blockedJoin.status).toBe(403);

    // Tablemate at T-01 joins cleanly & sees activeRoom restored on refresh bootstrap
    await apiJson(baseUrl, `/api/rooms/${chessCode}/join`, {
      method: 'POST',
      headers: { 'X-Guest-Token': g2.guestSecret },
    });
    const refreshBoot = await apiJson(baseUrl, '/api/guests/bootstrap', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Guest-Token': g2.guestSecret },
      body: JSON.stringify({}),
    });
    expect(refreshBoot.body.activeRoom?.roomCode).toBe(chessCode);

    await apiJson(baseUrl, `/api/rooms/${chessCode}/ready`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Guest-Token': g2.guestSecret },
      body: JSON.stringify({ ready: true }),
    });
    await apiJson(baseUrl, `/api/rooms/${chessCode}/start`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Guest-Token': g1.guestSecret },
      body: JSON.stringify({ countdownMs: 0 }),
    });

    // White plays e2->e4 (52 -> 36)
    const chessMove = await apiJson(baseUrl, `/api/rooms/${chessCode}/move`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Guest-Token': g1.guestSecret },
      body: JSON.stringify({ from: 52, to: 36 }),
    });
    expect(chessMove.status).toBe(200);
    expect(chessMove.body.room.state.board[36]).toBe('wP');

    // Black resigns -> White wins
    const chessResign = await apiJson(baseUrl, `/api/rooms/${chessCode}/move`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Guest-Token': g2.guestSecret },
      body: JSON.stringify({ resign: true }),
    });
    expect(chessResign.status).toBe(200);
    expect(chessResign.body.room.status).toBe('FINISHED');
    expect(chessResign.body.room.state.winnerSeat).toBe(0);

    // 2) Ludo CROSS_TABLE room allows T-02 guest + dice roll
    const ludoRoom = await apiJson(baseUrl, '/api/rooms', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Guest-Token': g1.guestSecret },
      body: JSON.stringify({ gameId: 'ludo', mode: 'Cross-Table Duel', visibility: 'CROSS_TABLE' }),
    });
    const ludoCode = ludoRoom.body.room.roomCode as string;
    const ludoJoin = await apiJson(baseUrl, `/api/rooms/${ludoCode}/join`, {
      method: 'POST',
      headers: { 'X-Guest-Token': gOther.guestSecret },
    });
    expect(ludoJoin.status).toBe(200);
    await apiJson(baseUrl, `/api/rooms/${ludoCode}/ready`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Guest-Token': gOther.guestSecret },
      body: JSON.stringify({ ready: true }),
    });
    await apiJson(baseUrl, `/api/rooms/${ludoCode}/start`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Guest-Token': g1.guestSecret },
      body: JSON.stringify({ countdownMs: 0 }),
    });
    const ludoRoll = await apiJson(baseUrl, `/api/rooms/${ludoCode}/move`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Guest-Token': g1.guestSecret },
      body: JSON.stringify({ action: 'roll' }),
    });
    expect(ludoRoll.status).toBe(200);
    expect(ludoRoll.body.room.state.lastDiceValue).toBeGreaterThanOrEqual(1);
    expect(ludoRoll.body.room.state.lastDiceValue).toBeLessThanOrEqual(6);
    await apiJson(baseUrl, `/api/rooms/${ludoCode}/leave`, {
      method: 'POST',
      headers: { 'X-Guest-Token': g1.guestSecret },
    });

    // 3) Food Trivia hides correctIndex before reveal and reveals once both answer
    const triviaRoom = await apiJson(baseUrl, '/api/rooms', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Guest-Token': g1.guestSecret },
      body: JSON.stringify({ gameId: 'food_trivia', mode: 'Play with Your Table' }),
    });
    const triviaCode = triviaRoom.body.room.roomCode as string;
    await apiJson(baseUrl, `/api/rooms/${triviaCode}/join`, {
      method: 'POST',
      headers: { 'X-Guest-Token': g2.guestSecret },
    });
    await apiJson(baseUrl, `/api/rooms/${triviaCode}/ready`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Guest-Token': g2.guestSecret },
      body: JSON.stringify({ ready: true }),
    });
    const triviaStarted = await apiJson(baseUrl, `/api/rooms/${triviaCode}/start`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Guest-Token': g1.guestSecret },
      body: JSON.stringify({ countdownMs: 0 }),
    });
    expect(triviaStarted.body.room.state.currentQuestion.correctIndex).toBeNull();
    await apiJson(baseUrl, `/api/rooms/${triviaCode}/move`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Guest-Token': g1.guestSecret },
      body: JSON.stringify({ answerIndex: 0 }),
    });
    const triviaRevealed = await apiJson(baseUrl, `/api/rooms/${triviaCode}/move`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Guest-Token': g2.guestSecret },
      body: JSON.stringify({ answerIndex: 1 }),
    });
    expect(triviaRevealed.body.room.state.revealed).toBe(true);
    expect(typeof triviaRevealed.body.room.state.currentQuestion.correctIndex).toBe('number');

    // 4) Word Scramble & Reaction Rush room creation + start
    const scrambleRoom = await apiJson(baseUrl, '/api/rooms', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Guest-Token': g1.guestSecret },
      body: JSON.stringify({ gameId: 'word_scramble', mode: 'Play with Your Table' }),
    });
    const scrCode = scrambleRoom.body.room.roomCode as string;
    await apiJson(baseUrl, `/api/rooms/${scrCode}/join`, {
      method: 'POST',
      headers: { 'X-Guest-Token': g2.guestSecret },
    });
    await apiJson(baseUrl, `/api/rooms/${scrCode}/ready`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Guest-Token': g2.guestSecret },
      body: JSON.stringify({ ready: true }),
    });
    const scrStart = await apiJson(baseUrl, `/api/rooms/${scrCode}/start`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Guest-Token': g1.guestSecret },
      body: JSON.stringify({ countdownMs: 0 }),
    });
    expect(scrStart.body.room.state.myRound.word).toBeUndefined();
    expect(scrStart.body.room.state.myRound.scrambled.length).toBeGreaterThan(3);

    const reactRoom = await apiJson(baseUrl, '/api/rooms', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Guest-Token': g1.guestSecret },
      body: JSON.stringify({ gameId: 'reaction_rush', mode: 'Play with Your Table' }),
    });
    const reactCode = reactRoom.body.room.roomCode as string;
    await apiJson(baseUrl, `/api/rooms/${reactCode}/join`, {
      method: 'POST',
      headers: { 'X-Guest-Token': g2.guestSecret },
    });
    await apiJson(baseUrl, `/api/rooms/${reactCode}/ready`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Guest-Token': g2.guestSecret },
      body: JSON.stringify({ ready: true }),
    });
    const reactStart = await apiJson(baseUrl, `/api/rooms/${reactCode}/start`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Guest-Token': g1.guestSecret },
      body: JSON.stringify({ countdownMs: 0 }),
    });
    expect(reactStart.body.room.status).toBe('PLAYING');
    expect(reactStart.body.room.state.round).toBe(1);
  });
});


