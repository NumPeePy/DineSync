import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  BellRing,
  CalendarClock,
  Check,
  CheckCircle2,
  ChefHat,
  Clock,
  Copy,
  Gamepad2,
  KeyRound,
  Loader2,
  LogOut,
  Package,
  Plus,
  QrCode,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Trash2,
  Utensils,
  Wifi,
} from 'lucide-react';
import { DineSyncUiState } from '../state/useDineSyncStore';
import {
  BackendStaffRole,
  KitchenStation,
  OrderStatus,
  ReservationStatus,
  RestaurantTable,
  TableStatus,
  getOrderTotalInr,
} from '../types/dinesync';
import { CombinedTabletopSign, QrCodeGraphic } from '../components/QrWidgets';
import {
  buildWifiQrPayload,
  validateWifiConfig,
  type WifiConfig,
  type WifiSecurityType,
} from '../utils/wifiQr';

interface StaffAuthPanelProps {
  uiState: DineSyncUiState;
  requiredRoleLabel: string;
  defaultRole: BackendStaffRole;
  onBootstrap: (
    ownerPasscode: string,
    kitchenPasscode?: string,
    waiterPasscode?: string
  ) => Promise<{ ok: boolean; error?: string }>;
  onLogin: (role: BackendStaffRole, passcode: string) => Promise<{ ok: boolean; error?: string }>;
}

const StaffAuthPanel: React.FC<StaffAuthPanelProps> = ({
  uiState,
  requiredRoleLabel,
  defaultRole,
  onBootstrap,
  onLogin,
}) => {
  const status = uiState.staffAuthStatus;
  const [role, setRole] = useState<BackendStaffRole>(defaultRole);
  const [passcode, setPasscode] = useState('');
  const [ownerSetupPass, setOwnerSetupPass] = useState('');
  const [kitchenSetupPass, setKitchenSetupPass] = useState('');
  const [waiterSetupPass, setWaiterSetupPass] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    setRole(defaultRole);
  }, [defaultRole]);

  if (!status) {
    return (
      <div className="flex items-center justify-center gap-2 rounded-2xl border border-surface-border bg-surface-card p-6 text-sm text-ink-muted">
        <Loader2 className="h-4 w-4 animate-spin text-coral-orange" />
        <span>Checking staff authentication status...</span>
      </div>
    );
  }

  if (status.bootstrapRequired) {
    return (
      <div className="mx-auto max-w-md space-y-4 rounded-[24px] border border-surface-border bg-surface-card p-5 shadow-sm sm:p-6">
        <div className="flex items-start gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-coral-tint text-coral-accent">
            <KeyRound className="h-5 w-5" />
          </div>
          <div>
            <h2 className="font-display text-lg font-bold text-ink-primary">
              First-Run Staff Passcode Setup
            </h2>
            <p className="mt-0.5 text-xs text-ink-muted">
              No staff passcodes are configured in environment variables yet. Claim an Owner passcode (stored hashed with scrypt on the server) to lock operations routes.
            </p>
          </div>
        </div>

        <form
          className="space-y-3"
          onSubmit={async (e) => {
            e.preventDefault();
            setErrorMsg(null);
            setSubmitting(true);
            const res = await onBootstrap(
              ownerSetupPass,
              kitchenSetupPass.trim() || undefined,
              waiterSetupPass.trim() || undefined
            );
            setSubmitting(false);
            if (!res.ok) setErrorMsg(res.error || 'Setup failed.');
          }}
        >
          <div>
            <label className="mb-1 block text-xs font-bold text-ink-primary">
              Owner Passcode (required, min 6 chars)
            </label>
            <input
              type="password"
              required
              minLength={6}
              value={ownerSetupPass}
              onChange={(e) => setOwnerSetupPass(e.target.value)}
              placeholder="Set Owner passcode"
              className="w-full rounded-xl border border-surface-border bg-surface-input px-3 py-2 text-sm text-ink-primary placeholder:text-ink-muted outline-none focus:border-coral-orange"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-ink-primary">
              Kitchen Staff Passcode (optional)
            </label>
            <input
              type="password"
              value={kitchenSetupPass}
              onChange={(e) => setKitchenSetupPass(e.target.value)}
              placeholder="Optional Kitchen passcode (min 6 chars)"
              className="w-full rounded-xl border border-surface-border bg-surface-input px-3 py-2 text-sm text-ink-primary placeholder:text-ink-muted outline-none focus:border-coral-orange"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-ink-primary">
              Waiter Passcode (optional)
            </label>
            <input
              type="password"
              value={waiterSetupPass}
              onChange={(e) => setWaiterSetupPass(e.target.value)}
              placeholder="Optional Waiter passcode (min 6 chars)"
              className="w-full rounded-xl border border-surface-border bg-surface-input px-3 py-2 text-sm text-ink-primary placeholder:text-ink-muted outline-none focus:border-coral-orange"
            />
          </div>

          {errorMsg && (
            <p className="rounded-xl bg-coral-tint px-3 py-2 text-xs font-semibold text-coral-accent">
              {errorMsg}
            </p>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="min-h-[42px] w-full rounded-xl bg-coral-orange py-2.5 text-sm font-bold text-white hover:bg-coral-orange/90 disabled:opacity-50"
          >
            {submitting ? 'Saving...' : 'Save Passcodes & Sign In as Owner'}
          </button>
        </form>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-md space-y-4 rounded-[24px] border border-surface-border bg-surface-card p-5 shadow-sm sm:p-6">
      <div className="flex items-start gap-3">
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-surface-banner text-fresh-green">
          <ShieldCheck className="h-5 w-5" />
        </div>
        <div>
          <h2 className="font-display text-lg font-bold text-ink-primary">
            Staff Sign-In · {requiredRoleLabel}
          </h2>
          <p className="mt-0.5 text-xs text-ink-muted">
            Operations routes require a verified staff session token from the backend.
          </p>
        </div>
      </div>

      {status.demoModeEnabled && (
        <div className="rounded-xl border border-soft-lavender/40 bg-lavender-tint px-3 py-2 text-[11px] text-ink-secondary">
          <span className="font-bold text-ink-primary">Demo Mode Active:</span> Role switcher in the header previews operations views; enter your configured{' '}
          <code className="font-mono">STAFF_PASSCODE_*</code> to unlock live staff actions.
        </div>
      )}

      <form
        className="space-y-3"
        onSubmit={async (e) => {
          e.preventDefault();
          setErrorMsg(null);
          setSubmitting(true);
          const res = await onLogin(role, passcode);
          setSubmitting(false);
          if (!res.ok) setErrorMsg(res.error || 'Invalid passcode.');
          else setPasscode('');
        }}
      >
        <div>
          <label className="mb-1 block text-xs font-semibold text-ink-primary">Staff Role</label>
          <div className="grid grid-cols-3 gap-1.5">
            {(['KITCHEN', 'WAITER', 'OWNER'] as BackendStaffRole[]).map((r) => (
              <button
                key={r}
                type="button"
                onClick={() => setRole(r)}
                className={`rounded-xl py-2 text-xs font-bold transition ${
                  role === r
                    ? 'bg-coral-orange text-white'
                    : 'bg-surface-muted text-ink-primary hover:bg-surface-border/60'
                }`}
              >
                {r}
              </button>
            ))}
          </div>
        </div>

        <div>
          <label className="mb-1 block text-xs font-semibold text-ink-primary">Passcode</label>
          <input
            type="password"
            required
            value={passcode}
            onChange={(e) => setPasscode(e.target.value)}
            placeholder={`Enter ${role} passcode`}
            className="w-full rounded-xl border border-surface-border bg-surface-input px-3 py-2 text-sm text-ink-primary placeholder:text-ink-muted outline-none focus:border-coral-orange"
          />
        </div>

        {errorMsg && (
          <p className="rounded-xl bg-coral-tint px-3 py-2 text-xs font-semibold text-coral-accent">
            {errorMsg}
          </p>
        )}

        <button
          type="submit"
          disabled={submitting}
          className="min-h-[42px] w-full rounded-xl bg-coral-orange py-2.5 text-sm font-bold text-white hover:bg-coral-orange/90 disabled:opacity-50"
        >
          {submitting ? 'Verifying...' : `Unlock ${role} Operations`}
        </button>
      </form>
    </div>
  );
};

export const KitchenDisplayScreen: React.FC<{
  uiState: DineSyncUiState;
  onBootstrapStaff: StaffAuthPanelProps['onBootstrap'];
  onLoginStaff: StaffAuthPanelProps['onLogin'];
  onLogoutStaff: () => void;
  onAdvanceOrderStatus: (orderId: string) => void;
  onToggleItemReady: (orderId: string, itemIndex: number) => void;
  onUpdateMenuStock: (itemId: string, stockQty: number, lowStockThreshold?: number) => Promise<void>;
}> = ({
  uiState,
  onBootstrapStaff,
  onLoginStaff,
  onLogoutStaff,
  onAdvanceOrderStatus,
  onToggleItemReady,
  onUpdateMenuStock,
}) => {
  const [selectedStatus, setSelectedStatus] = useState<OrderStatus | null>(null);
  const [selectedStation, setSelectedStation] = useState<KitchenStation | null>(null);

  const hasAccess =
    Boolean(uiState.staffToken) &&
    (uiState.staffRole === 'KITCHEN' || uiState.staffRole === 'OWNER');

  const filteredOrders = useMemo(() => {
    return uiState.orders.filter((order) => {
      const statusMatch = selectedStatus === null || order.status === selectedStatus;
      const stationMatch =
        selectedStation === null || order.items.some((i) => i.station === selectedStation);
      return statusMatch && stationMatch;
    });
  }, [uiState.orders, selectedStatus, selectedStation]);

  const lowStockItems = useMemo(
    () =>
      uiState.menuItems.filter(
        (m) => (m.stockQty ?? 25) <= (m.lowStockThreshold ?? 5) || !m.isAvailable
      ),
    [uiState.menuItems]
  );

  if (!hasAccess) {
    return (
      <StaffAuthPanel
        uiState={uiState}
        requiredRoleLabel="Kitchen Display System"
        defaultRole="KITCHEN"
        onBootstrap={onBootstrapStaff}
        onLogin={onLoginStaff}
      />
    );
  }

  return (
    <div className="space-y-4">
      <div className="rounded-[20px] border border-surface-border bg-surface-banner p-4 text-ink-banner">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <ChefHat className="h-5 w-5 text-coral-orange" />
            <h2 className="font-display text-lg font-bold">Kitchen Display System (KDS)</h2>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1 rounded-xl bg-white/10 px-2.5 py-1 text-xs font-semibold text-gold-amber">
              <Clock className="h-3.5 w-3.5" />
              Est. Wait ~{uiState.indicativeWaitMinutes}m
            </span>
            <span className="rounded-xl bg-fresh-green/20 px-2.5 py-1 text-xs font-bold text-fresh-green">
              {uiState.orders.filter((o) => o.status !== OrderStatus.COMPLETED).length} Active
            </span>
            <button
              type="button"
              onClick={onLogoutStaff}
              className="flex items-center gap-1 rounded-xl bg-white/10 px-2.5 py-1 text-xs font-semibold text-ink-banner hover:bg-white/20"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span>Sign Out</span>
            </button>
          </div>
        </div>
        <p className="mt-1.5 text-xs text-ink-banner-muted">
          The Urban Fork · Signed in as {uiState.staffRole} · Allergen alerts &amp; live ticket queue
        </p>
      </div>

      {lowStockItems.length > 0 && (
        <div className="space-y-2 rounded-2xl border border-gold-amber/45 bg-amber-tint p-3.5">
          <div className="flex items-center gap-2 text-xs font-bold text-amber-accent">
            <Package className="h-4 w-4" />
            <span>Low-Stock &amp; Sold-Out Kitchen Alerts ({lowStockItems.length})</span>
          </div>
          <div className="flex flex-wrap gap-2">
            {lowStockItems.map((item) => (
              <div
                key={item.id}
                className="flex items-center gap-2 rounded-xl border border-surface-border bg-surface-card px-3 py-1.5 text-xs"
              >
                <span className="font-semibold text-ink-primary">
                  {item.name}:{' '}
                  <span className="text-coral-accent">{item.stockQty ?? 0} left</span>
                </span>
                <button
                  type="button"
                  onClick={() => onUpdateMenuStock(item.id, (item.stockQty ?? 0) + 10)}
                  className="rounded-lg bg-fresh-green px-2 py-0.5 text-[11px] font-bold text-deep-charcoal hover:bg-fresh-green/90"
                >
                  +10 Restock
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="flex gap-2 overflow-x-auto pb-1">
        <button
          type="button"
          onClick={() => setSelectedStatus(null)}
          className={`shrink-0 rounded-xl px-3 py-1.5 text-xs font-semibold ${
            selectedStatus === null
              ? 'bg-coral-orange text-white'
              : 'border border-surface-border bg-surface-card text-ink-primary hover:bg-surface-muted'
          }`}
        >
          All ({uiState.orders.length})
        </button>
        {Object.values(OrderStatus).map((st) => {
          const count = uiState.orders.filter((o) => o.status === st).length;
          return (
            <button
              key={st}
              type="button"
              onClick={() => setSelectedStatus(selectedStatus === st ? null : st)}
              className={`shrink-0 rounded-xl px-3 py-1.5 text-xs font-semibold ${
                selectedStatus === st
                  ? 'bg-coral-orange text-white'
                  : 'border border-surface-border bg-surface-card text-ink-primary hover:bg-surface-muted'
              }`}
            >
              {st} ({count})
            </button>
          );
        })}
      </div>

      <div className="flex gap-2 overflow-x-auto pb-1">
        <button
          type="button"
          onClick={() => setSelectedStation(null)}
          className={`shrink-0 rounded-xl px-3 py-1.5 text-xs font-semibold ${
            selectedStation === null
              ? 'bg-surface-banner-elevated text-ink-banner'
              : 'border border-surface-border bg-surface-card text-ink-primary hover:bg-surface-muted'
          }`}
        >
          All Stations
        </button>
        {Object.values(KitchenStation).map((station) => (
          <button
            key={station}
            type="button"
            onClick={() => setSelectedStation(selectedStation === station ? null : station)}
            className={`shrink-0 rounded-xl px-3 py-1.5 text-xs font-semibold ${
              selectedStation === station
                ? 'bg-surface-banner-elevated text-ink-banner'
                : 'border border-surface-border bg-surface-card text-ink-primary hover:bg-surface-muted'
            }`}
          >
            {station}
          </button>
        ))}
      </div>

      <div className="space-y-3">
        {filteredOrders.map((order) => {
          const isDelayed = order.elapsedMinutes >= 15 && order.status !== OrderStatus.COMPLETED;
          const allAllergens = Array.from(new Set(order.items.flatMap((i) => i.allergens)));
          const nextLabel =
            order.status === OrderStatus.NEW
              ? 'Accept Order'
              : order.status === OrderStatus.ACCEPTED
              ? 'Start Preparing'
              : order.status === OrderStatus.PREPARING
              ? 'Mark Ready to Serve'
              : order.status === OrderStatus.READY
              ? 'Complete & Archive'
              : 'Done';

          return (
            <div
              key={order.id}
              className={`space-y-3 rounded-[18px] bg-surface-card p-4 ${
                isDelayed
                  ? 'border-2 border-coral-orange'
                  : 'border border-surface-border'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-display text-base font-bold text-ink-primary">
                    {order.id} · Table {order.tableCode}
                  </span>
                  {(order.isPriority || isDelayed) && (
                    <span className="rounded-lg bg-coral-tint px-2 py-0.5 text-[11px] font-bold text-coral-accent">
                      {isDelayed ? `DELAYED ${order.elapsedMinutes}m` : 'PRIORITY'}
                    </span>
                  )}
                </div>

                <span
                  className={`shrink-0 rounded-lg px-2.5 py-1 text-xs font-bold ${
                    order.status === OrderStatus.READY
                      ? 'bg-green-tint text-green-accent'
                      : order.status === OrderStatus.COMPLETED
                      ? 'bg-surface-muted text-ink-muted'
                      : 'bg-amber-tint text-amber-accent'
                  }`}
                >
                  {order.status}
                </span>
              </div>

              {allAllergens.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {allAllergens.map((allergen) => (
                    <span
                      key={allergen}
                      className="flex items-center gap-1 rounded-lg bg-coral-tint px-2 py-1 text-[11px] font-semibold text-coral-accent"
                    >
                      <AlertTriangle className="h-3.5 w-3.5" />
                      Allergen: {allergen}
                    </span>
                  ))}
                </div>
              )}

              <div className="space-y-2">
                {order.items.map((line, idx) => (
                  <label
                    key={idx}
                    className="flex cursor-pointer items-center gap-2.5 rounded-xl bg-surface-muted/75 px-3 py-2"
                  >
                    <input
                      type="checkbox"
                      checked={line.isReady}
                      onChange={() => onToggleItemReady(order.id, idx)}
                      className="h-4 w-4 accent-fresh-green"
                    />
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-semibold text-ink-primary">
                        {line.quantity}x {line.dishName}
                      </p>
                      <p className="text-xs text-ink-muted">
                        {line.station} · {line.ownerName}
                        {line.note ? ` · Note: ${line.note}` : ''}
                      </p>
                    </div>
                  </label>
                ))}
              </div>

              {order.status !== OrderStatus.COMPLETED && (
                <button
                  type="button"
                  onClick={() => onAdvanceOrderStatus(order.id)}
                  className={`min-h-[40px] w-full rounded-xl py-2.5 text-sm font-bold transition ${
                    order.status === OrderStatus.PREPARING
                      ? 'bg-fresh-green text-deep-charcoal hover:bg-fresh-green/90'
                      : 'bg-surface-banner-elevated text-ink-banner hover:bg-coral-orange hover:text-white'
                  }`}
                >
                  {nextLabel}
                </button>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
};

export const WaiterDashboardScreen: React.FC<{
  uiState: DineSyncUiState;
  onBootstrapStaff: StaffAuthPanelProps['onBootstrap'];
  onLoginStaff: StaffAuthPanelProps['onLogin'];
  onLogoutStaff: () => void;
  onResolveServiceRequest: (requestId: string, action?: 'ACKNOWLEDGE' | 'RESOLVE') => void;
  onAdvanceOrderStatus: (orderId: string) => void;
  onUpdateTableStatus: (tableCode: string, status: TableStatus) => void;
  onCloseDiningSession: (sessionId: string) => void;
  onCreateReservation: (input: {
    guestName: string;
    guestContact?: string;
    tableCode: string;
    partySize: number;
    reservedFor: string;
    durationMinutes?: number;
    notes?: string;
  }) => Promise<{ ok: boolean; error?: string }>;
  onUpdateReservationStatus: (reservationId: string, status: ReservationStatus) => Promise<void>;
}> = ({
  uiState,
  onBootstrapStaff,
  onLoginStaff,
  onLogoutStaff,
  onResolveServiceRequest,
  onAdvanceOrderStatus,
  onUpdateTableStatus,
  onCloseDiningSession,
  onCreateReservation,
  onUpdateReservationStatus,
}) => {
  const [selectedTable, setSelectedTable] = useState<RestaurantTable | null>(null);
  const [resGuest, setResGuest] = useState('');
  const [resTable, setResTable] = useState(uiState.tables[0]?.code || 'T-01');
  const [resParty, setResParty] = useState(2);
  const [resWhen, setResWhen] = useState(() => {
    const dt = new Date(Date.now() + 2 * 60 * 60 * 1000);
    dt.setMinutes(0, 0, 0);
    const pad = (n: number) => String(n).padStart(2, '0');
    return `${dt.getFullYear()}-${pad(dt.getMonth() + 1)}-${pad(dt.getDate())}T${pad(dt.getHours())}:00`;
  });
  const [resError, setResError] = useState<string | null>(null);

  const hasAccess =
    Boolean(uiState.staffToken) &&
    (uiState.staffRole === 'WAITER' || uiState.staffRole === 'OWNER');

  if (!hasAccess) {
    return (
      <StaffAuthPanel
        uiState={uiState}
        requiredRoleLabel="Waiter Floor Hub"
        defaultRole="WAITER"
        onBootstrap={onBootstrapStaff}
        onLogin={onLoginStaff}
      />
    );
  }

  const pendingRequests = uiState.serviceRequests.filter((r) => !r.resolved);
  const readyOrders = uiState.orders.filter((o) => o.status === OrderStatus.READY);

  return (
    <div className="space-y-4">
      <div className="rounded-[20px] border border-surface-border bg-surface-banner p-4 text-ink-banner">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-display text-lg font-bold">Waiter Floor Hub · Koregaon Park</h2>
          <button
            type="button"
            onClick={onLogoutStaff}
            className="flex items-center gap-1 rounded-xl bg-white/10 px-2.5 py-1 text-xs font-semibold text-ink-banner hover:bg-white/20"
          >
            <LogOut className="h-3.5 w-3.5" />
            <span>Sign Out</span>
          </button>
        </div>
        <p className="mt-1 text-xs text-ink-banner-muted">
          {pendingRequests.length} Open Table Requests · {readyOrders.length} Dishes Ready for Pickup
        </p>
      </div>

      <section className="space-y-2.5">
        <h3 className="font-display text-base font-bold text-ink-primary">
          Service Request Centre
        </h3>
        {pendingRequests.length === 0 ? (
          <div className="rounded-2xl border border-fresh-green/35 bg-green-tint p-3.5 text-sm font-medium text-green-accent">
            All table requests resolved! Great floor pace.
          </div>
        ) : (
          pendingRequests.map((req) => (
            <div
              key={req.id}
              className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-coral-orange/45 bg-surface-card p-3.5"
            >
              <div className="flex items-center gap-2.5">
                <BellRing className="h-5 w-5 shrink-0 text-coral-orange" />
                <div>
                  <p className="text-sm font-bold text-ink-primary">
                    Table {req.tableCode} · {req.type}
                  </p>
                  <p className="text-xs text-ink-muted">
                    {req.note} · {req.timeLabel} · {req.status ?? 'PENDING'}
                  </p>
                </div>
              </div>
              <div className="flex shrink-0 gap-1.5">
                {req.status !== 'ACKNOWLEDGED' && (
                  <button
                    type="button"
                    onClick={() => onResolveServiceRequest(req.id, 'ACKNOWLEDGE')}
                    className="rounded-xl border border-surface-border bg-surface-muted px-3 py-2 text-xs font-bold text-ink-primary hover:bg-surface-border"
                  >
                    Acknowledge
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => onResolveServiceRequest(req.id, 'RESOLVE')}
                  className="rounded-xl bg-coral-orange px-3.5 py-2 text-xs font-bold text-white hover:bg-coral-orange/90"
                >
                  Resolve
                </button>
              </div>
            </div>
          ))
        )}
      </section>

      {readyOrders.length > 0 && (
        <section className="space-y-2.5">
          <h3 className="font-display text-base font-bold text-ink-primary">
            Ready for Table Delivery
          </h3>
          {readyOrders.map((order) => (
            <div
              key={order.id}
              className="flex items-center justify-between gap-3 rounded-2xl border border-fresh-green/50 bg-green-tint p-3.5"
            >
              <div className="min-w-0">
                <p className="text-sm font-bold text-ink-primary">
                  {order.id} · Table {order.tableCode}
                </p>
                <p className="truncate text-xs text-ink-secondary">
                  {order.items.map((i) => `${i.quantity}x ${i.dishName}`).join(', ')}
                </p>
              </div>
              <button
                type="button"
                onClick={() => onAdvanceOrderStatus(order.id)}
                className="shrink-0 rounded-xl bg-surface-banner-elevated px-3.5 py-2 text-xs font-bold text-ink-banner hover:bg-coral-orange hover:text-white"
              >
                Mark Served
              </button>
            </div>
          ))}
        </section>
      )}

      <section className="space-y-2.5">
        <h3 className="font-display text-base font-bold text-ink-primary">
          Interactive Floor Plan (Tap a table to manage status or close session)
        </h3>
        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
          {uiState.tables.map((table) => {
            const borderClass =
              table.status === TableStatus.AVAILABLE
                ? 'border-fresh-green/60 text-green-accent'
                : table.status === TableStatus.NEEDS_ATTENTION
                ? 'border-coral-orange text-coral-accent'
                : table.status === TableStatus.PAYMENT_PENDING
                ? 'border-gold-amber text-amber-accent'
                : table.status === TableStatus.RESERVED
                ? 'border-soft-lavender text-lavender-accent'
                : 'border-surface-border text-ink-secondary';

            return (
              <button
                key={table.code}
                type="button"
                onClick={() => setSelectedTable(table)}
                className={`flex flex-col items-start gap-1 rounded-2xl border-2 bg-surface-card p-3 text-left transition hover:shadow-sm ${borderClass}`}
              >
                <div className="flex w-full items-center justify-between text-ink-primary">
                  <span className="font-display font-bold">{table.code}</span>
                  <span className="text-[11px] text-ink-muted">{table.seats} seats</span>
                </div>
                <span className="text-xs font-bold">{table.status}</span>
                <span className="text-[11px] text-ink-muted">
                  {table.zone}
                  {table.activeDinersCount > 0 ? ` · ${table.activeDinersCount} seated` : ''}
                </span>
                {table.activeGameTitle && (
                  <span className="text-[11px] font-semibold text-coral-accent">
                    Playing: {table.activeGameTitle}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </section>

      {/* Table Reservations Section */}
      <section className="space-y-3 rounded-2xl border border-surface-border bg-surface-card p-4">
        <div className="flex items-center gap-2">
          <CalendarClock className="h-5 w-5 text-coral-orange" />
          <h3 className="font-display text-base font-bold text-ink-primary">
            Table Reservations ({uiState.reservations.length})
          </h3>
        </div>

        <form
          className="grid grid-cols-1 gap-2 sm:grid-cols-4"
          onSubmit={async (e) => {
            e.preventDefault();
            setResError(null);
            const res = await onCreateReservation({
              guestName: resGuest.trim(),
              tableCode: resTable,
              partySize: resParty,
              reservedFor: new Date(resWhen).toISOString(),
            });
            if (!res.ok) setResError(res.error || 'Could not create reservation.');
            else setResGuest('');
          }}
        >
          <input
            type="text"
            required
            value={resGuest}
            onChange={(e) => setResGuest(e.target.value)}
            placeholder="Guest name"
            className="rounded-xl border border-surface-border bg-surface-input px-3 py-2 text-xs text-ink-primary placeholder:text-ink-muted outline-none"
          />
          <select
            value={resTable}
            onChange={(e) => setResTable(e.target.value)}
            className="rounded-xl border border-surface-border bg-surface-input px-3 py-2 text-xs text-ink-primary outline-none"
          >
            {uiState.tables.map((t) => (
              <option key={t.code} value={t.code}>
                {t.code} ({t.seats} seats)
              </option>
            ))}
          </select>
          <input
            type="number"
            min={1}
            max={12}
            value={resParty}
            onChange={(e) => setResParty(Number(e.target.value))}
            className="rounded-xl border border-surface-border bg-surface-input px-3 py-2 text-xs text-ink-primary outline-none"
          />
          <input
            type="datetime-local"
            required
            value={resWhen}
            onChange={(e) => setResWhen(e.target.value)}
            className="rounded-xl border border-surface-border bg-surface-input px-3 py-2 text-xs text-ink-primary outline-none"
          />
          {resError && (
            <p className="rounded-xl bg-coral-tint px-3 py-2 text-xs font-semibold text-coral-accent sm:col-span-4">
              {resError}
            </p>
          )}
          <button
            type="submit"
            className="rounded-xl bg-coral-orange py-2 text-xs font-bold text-white hover:bg-coral-orange/90 sm:col-span-4"
          >
            Add Host Stand Reservation
          </button>
        </form>

        <div className="space-y-2">
          {uiState.reservations.map((r) => (
            <div
              key={r.id}
              className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-surface-border bg-surface-muted/60 px-3 py-2 text-xs"
            >
              <div className="min-w-0">
                <p className="font-bold text-ink-primary">
                  Table {r.tableCode} · {r.guestName} ({r.partySize} guests)
                </p>
                <p className="text-[11px] text-ink-muted">
                  {new Date(r.reservedFor).toLocaleString()} · {r.status}
                </p>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {r.status !== 'CONFIRMED' && r.status !== 'SEATED' && (
                  <button
                    type="button"
                    onClick={() => onUpdateReservationStatus(r.id, 'CONFIRMED')}
                    className="rounded-lg bg-green-tint px-2.5 py-1 text-[11px] font-bold text-green-accent"
                  >
                    Confirm
                  </button>
                )}
                {r.status !== 'SEATED' && r.status !== 'CANCELLED' && (
                  <button
                    type="button"
                    onClick={() => onUpdateReservationStatus(r.id, 'SEATED')}
                    className="rounded-lg bg-coral-orange px-2.5 py-1 text-[11px] font-bold text-white"
                  >
                    Seat Now
                  </button>
                )}
                {r.status !== 'CANCELLED' && (
                  <button
                    type="button"
                    onClick={() => onUpdateReservationStatus(r.id, 'CANCELLED')}
                    className="rounded-lg border border-surface-border bg-surface-card px-2.5 py-1 text-[11px] font-semibold text-ink-muted"
                  >
                    Cancel
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      </section>

      {selectedTable && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4 backdrop-blur-xs">
          <div className="w-full max-w-sm rounded-3xl border border-surface-border bg-surface-card p-5 text-ink-primary shadow-2xl">
            <h3 className="font-display text-lg font-bold">
              Table {selectedTable.code} · {selectedTable.zone}
            </h3>
            <p className="mt-1 text-xs text-ink-muted">
              Waiter: {selectedTable.assignedWaiter}
              {selectedTable.activeSessionId
                ? ` · Session ${selectedTable.activeSessionId}`
                : ' · No active session'}
            </p>
            <div className="mt-3 space-y-1.5">
              {Object.values(TableStatus).map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => {
                    onUpdateTableStatus(selectedTable.code, st);
                    setSelectedTable(null);
                  }}
                  className={`w-full rounded-xl border px-3 py-2 text-left text-xs font-semibold transition ${
                    st === selectedTable.status
                      ? 'border-coral-orange bg-coral-tint text-coral-accent'
                      : 'border-surface-border hover:bg-surface-muted'
                  }`}
                >
                  {st === selectedTable.status ? `${st} (Current)` : st}
                </button>
              ))}
            </div>

            {selectedTable.activeSessionId && (
              <button
                type="button"
                onClick={() => {
                  if (selectedTable.activeSessionId) {
                    onCloseDiningSession(selectedTable.activeSessionId);
                  }
                  setSelectedTable(null);
                }}
                className="mt-3 w-full rounded-xl bg-coral-orange py-2.5 text-xs font-bold text-white hover:bg-coral-orange/90"
              >
                Close Seating Session &amp; Free Table
              </button>
            )}

            <button
              type="button"
              onClick={() => setSelectedTable(null)}
              className="mt-2 w-full rounded-xl py-2 text-xs font-semibold text-ink-muted hover:bg-surface-muted"
            >
              Close
            </button>
          </div>
        </div>
      )}
    </div>
  );
};

export const OwnerDashboardScreen: React.FC<{
  uiState: DineSyncUiState;
  onBootstrapStaff: StaffAuthPanelProps['onBootstrap'];
  onLoginStaff: StaffAuthPanelProps['onLogin'];
  onLogoutStaff: () => void;
  onOpenQrManager: () => void;
  onGenerateOwnerAiInsights: () => void;
  onToggleGameEnabled: (gameId: string) => void;
  onToggleMenuAvailability: (itemId: string) => void;
  onUpdateMenuStock: (itemId: string, stockQty: number, lowStockThreshold?: number) => Promise<void>;
  onUpdateReservationStatus: (reservationId: string, status: ReservationStatus) => Promise<void>;
  onAddCustomTrivia: (q: string, opts: string[], idx: number) => void;
}> = ({
  uiState,
  onBootstrapStaff,
  onLoginStaff,
  onLogoutStaff,
  onOpenQrManager,
  onGenerateOwnerAiInsights,
  onToggleGameEnabled,
  onToggleMenuAvailability,
  onUpdateMenuStock,
  onUpdateReservationStatus,
  onAddCustomTrivia,
}) => {
  const [showTriviaDialog, setShowTriviaDialog] = useState(false);
  const [showAllGames, setShowAllGames] = useState(false);
  const [showAllMenu, setShowAllMenu] = useState(false);

  const hasAccess = Boolean(uiState.staffToken) && uiState.staffRole === 'OWNER';

  if (!hasAccess) {
    return (
      <StaffAuthPanel
        uiState={uiState}
        requiredRoleLabel="Owner Command Center"
        defaultRole="OWNER"
        onBootstrap={onBootstrapStaff}
        onLogin={onLoginStaff}
      />
    );
  }

  const liveOrders = uiState.orders.filter((o) => !o.isDemo);
  const livePayments = uiState.payments.filter((p) => !p.isDemo);
  const demoOrders = uiState.orders.filter((o) => o.isDemo);
  const demoPayments = uiState.payments.filter((p) => p.isDemo);

  const liveRevenueInr =
    livePayments.reduce((s, p) => s + p.amountInr, 0) +
    liveOrders.reduce((s, o) => s + getOrderTotalInr(o), 0);
  const demoBaselineInr =
    demoPayments.reduce((s, p) => s + p.amountInr, 0) +
    demoOrders.reduce((s, o) => s + getOrderTotalInr(o), 0);

  const occupiedCount = uiState.tables.filter(
    (t) => t.status !== TableStatus.AVAILABLE && t.status !== TableStatus.RESERVED
  ).length;
  const activeOrdersCount = uiState.orders.filter(
    (o) => o.status !== OrderStatus.COMPLETED
  ).length;
  const lowStockCount = uiState.menuItems.filter(
    (m) => (m.stockQty ?? 25) <= (m.lowStockThreshold ?? 5)
  ).length;
  const topGame = uiState.games.find((g) => g.isTrending)?.title ?? 'Guess the Price';

  const visibleGames = showAllGames ? uiState.games : uiState.games.slice(0, 8);
  const visibleMenu = showAllMenu ? uiState.menuItems : uiState.menuItems.slice(0, 8);

  return (
    <div className="space-y-4">
      <div className="space-y-3 rounded-[22px] border border-surface-border bg-surface-banner p-4 text-ink-banner sm:p-5">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <h2 className="font-display text-xl font-bold">Owner Command Center</h2>
            <p className="text-xs text-ink-banner-muted">The Urban Fork · Koregaon Park, Pune</p>
          </div>
          <div className="flex flex-wrap gap-1.5">
            <button
              type="button"
              onClick={onOpenQrManager}
              className="flex items-center gap-1.5 rounded-xl bg-coral-orange px-3 py-1.5 text-xs font-bold text-white hover:bg-coral-orange/90"
            >
              <QrCode className="h-3.5 w-3.5" />
              <span>QR &amp; Wi-Fi Setup</span>
            </button>
            <button
              type="button"
              onClick={onLogoutStaff}
              className="flex items-center gap-1 rounded-xl bg-white/10 px-2.5 py-1.5 text-xs font-semibold text-ink-banner hover:bg-white/20"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span>Sign Out</span>
            </button>
          </div>
        </div>

        <div className="grid grid-cols-3 gap-2">
          <div className="rounded-xl bg-white/10 p-2.5 sm:p-3">
            <p className="font-display text-base font-bold">₹{liveRevenueInr}</p>
            <p className="text-[11px] text-ink-banner-muted">Live Rev.</p>
            <p className="text-[10px] text-soft-lavender/90">+₹{demoBaselineInr} demo</p>
          </div>
          <div className="rounded-xl bg-white/10 p-2.5 sm:p-3">
            <p className="font-display text-base font-bold">
              {occupiedCount}/{uiState.tables.length}
            </p>
            <p className="text-[11px] text-ink-banner-muted">Tables</p>
          </div>
          <div className="rounded-xl bg-white/10 p-2.5 sm:p-3">
            <p className="font-display text-base font-bold">{activeOrdersCount} active</p>
            <p className="text-[11px] text-ink-banner-muted">
              Kitchen · {lowStockCount} low stock
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-white/10 px-3 py-2 text-xs">
          <span className="font-bold text-fresh-green">Top Trending: {topGame}</span>
          <span className="font-semibold text-gold-amber">
            {uiState.activeRooms.filter((r) => !r.isDemoRoom).length} Live Rooms · ~
            {uiState.indicativeWaitMinutes}m prep est.
          </span>
        </div>
      </div>

      {/* AI Operations Coach */}
      <section className="space-y-2.5 rounded-2xl border border-soft-lavender/40 bg-lavender-tint p-4">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Sparkles className="h-5 w-5 text-lavender-accent" />
            <h3 className="font-display text-base font-bold text-ink-primary">
              AI Operations Coach
            </h3>
          </div>
          <button
            type="button"
            onClick={onGenerateOwnerAiInsights}
            className="rounded-xl bg-surface-banner-elevated px-3.5 py-2 text-xs font-bold text-ink-banner hover:bg-coral-orange hover:text-white"
          >
            Analyze Shift
          </button>
        </div>

        {uiState.ownerCoachAiState.status === 'idle' && (
          <p className="text-xs text-ink-secondary">
            Tap &apos;Analyze Shift&apos; for server-computed SQLite floor metrics &amp; Gemini coaching insights (distinguishing live vs demo baseline).
          </p>
        )}

        {uiState.ownerCoachAiState.status === 'loading' && (
          <div className="flex items-center gap-2 text-xs text-ink-secondary">
            <Loader2 className="h-4 w-4 animate-spin text-coral-orange" />
            <span>Generating floor &amp; arcade briefing...</span>
          </div>
        )}

        {uiState.ownerCoachAiState.status === 'streaming' && (
          <p className="whitespace-pre-wrap text-sm leading-relaxed text-ink-primary">
            {uiState.ownerCoachAiState.text}
          </p>
        )}

        {uiState.ownerCoachAiState.status === 'success' && (
          <p className="whitespace-pre-wrap text-sm leading-relaxed text-ink-primary">
            {uiState.ownerCoachAiState.data}
          </p>
        )}

        {uiState.ownerCoachAiState.status === 'error' && (
          <div className="flex items-start gap-2 rounded-xl bg-coral-tint p-2.5 text-xs font-semibold text-coral-accent">
            <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" />
            <span>
              {uiState.ownerCoachAiState.message} (Configure{' '}
              <code className="font-mono">GEMINI_API_KEY</code> in Settings &gt; Secrets or{' '}
              <code className="font-mono">.env</code> on the server.)
            </span>
          </div>
        )}
      </section>

      {/* Arcade Management & Custom Trivia */}
      <section className="space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Gamepad2 className="h-5 w-5 text-coral-orange" />
            <h3 className="font-display text-base font-bold text-ink-primary">
              Arcade Management ({uiState.games.length})
            </h3>
          </div>
          <button
            type="button"
            onClick={() => setShowTriviaDialog(true)}
            className="flex items-center gap-1 rounded-xl border border-surface-border bg-surface-card px-3 py-1.5 text-xs font-bold text-ink-primary hover:bg-surface-muted"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>Add Trivia</span>
          </button>
        </div>

        <div className="space-y-2">
          {visibleGames.map((game) => (
            <div
              key={game.id}
              className="flex items-center justify-between rounded-2xl border border-surface-border bg-surface-card px-3.5 py-2.5"
            >
              <div className="min-w-0 pr-2">
                <p className="truncate text-sm font-semibold text-ink-primary">{game.title}</p>
                <p className="truncate text-xs text-ink-muted">
                  {game.category} · +{game.dinePointsReward} pts
                </p>
              </div>
              <input
                type="checkbox"
                checked={game.isEnabled}
                onChange={() => onToggleGameEnabled(game.id)}
                className="h-5 w-5 shrink-0 accent-coral-orange"
              />
            </div>
          ))}
        </div>
        {uiState.games.length > 8 && (
          <button
            type="button"
            onClick={() => setShowAllGames((v) => !v)}
            className="text-xs font-bold text-coral-accent underline"
          >
            {showAllGames ? 'Show fewer games' : `Show all ${uiState.games.length} games`}
          </button>
        )}
      </section>

      {/* Menu Availability & Inventory */}
      <section className="space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Utensils className="h-5 w-5 text-green-accent" />
            <h3 className="font-display text-base font-bold text-ink-primary">
              Menu Inventory &amp; Availability ({uiState.menuItems.length})
            </h3>
          </div>
        </div>
        <div className="space-y-2">
          {visibleMenu.map((dish) => {
            const qty = dish.stockQty ?? 25;
            const threshold = dish.lowStockThreshold ?? 5;
            const isLow = qty <= threshold;

            return (
              <div
                key={dish.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-surface-border bg-surface-card px-3.5 py-2.5"
              >
                <div className="min-w-0 flex-1 pr-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <p className="truncate text-sm font-semibold text-ink-primary">{dish.name}</p>
                    {isLow && (
                      <span className="rounded bg-amber-tint px-1.5 py-0.5 text-[10px] font-bold text-amber-accent">
                        {qty === 0 ? 'Out of stock' : `Low (${qty})`}
                      </span>
                    )}
                  </div>
                  <p className="truncate text-xs text-ink-muted">
                    ₹{dish.priceInr} · {dish.station} · Stock: {qty}
                  </p>
                </div>

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => onUpdateMenuStock(dish.id, Math.max(0, qty - 1))}
                    className="rounded-lg border border-surface-border bg-surface-muted px-2 py-1 text-xs font-bold text-ink-primary"
                  >
                    -1
                  </button>
                  <button
                    type="button"
                    onClick={() => onUpdateMenuStock(dish.id, qty + 5)}
                    className="rounded-lg border border-surface-border bg-surface-muted px-2 py-1 text-xs font-bold text-ink-primary"
                  >
                    +5
                  </button>
                  <button
                    type="button"
                    onClick={() => onUpdateMenuStock(dish.id, 25)}
                    className="rounded-lg bg-green-tint px-2 py-1 text-[11px] font-bold text-green-accent"
                  >
                    25
                  </button>
                  <input
                    type="checkbox"
                    checked={dish.isAvailable}
                    onChange={() => onToggleMenuAvailability(dish.id)}
                    aria-label={`Toggle availability for ${dish.name}`}
                    className="ml-1 h-5 w-5 shrink-0 accent-fresh-green"
                  />
                </div>
              </div>
            );
          })}
        </div>
        {uiState.menuItems.length > 8 && (
          <button
            type="button"
            onClick={() => setShowAllMenu((v) => !v)}
            className="text-xs font-bold text-green-accent underline"
          >
            {showAllMenu ? 'Show fewer dishes' : `Show all ${uiState.menuItems.length} dishes`}
          </button>
        )}
      </section>

      {/* Reservations Overview */}
      {uiState.reservations.length > 0 && (
        <section className="space-y-2 rounded-2xl border border-surface-border bg-surface-card p-4">
          <div className="flex items-center gap-2">
            <CalendarClock className="h-4 w-4 text-coral-orange" />
            <h3 className="font-display text-base font-bold text-ink-primary">
              Upcoming Reservations ({uiState.reservations.length})
            </h3>
          </div>
          <div className="space-y-1.5">
            {uiState.reservations.slice(0, 5).map((r) => (
              <div
                key={r.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-surface-muted/70 px-3 py-2 text-xs"
              >
                <span className="font-semibold text-ink-primary">
                  Table {r.tableCode} · {r.guestName} ({r.partySize}) ·{' '}
                  {new Date(r.reservedFor).toLocaleString()}
                </span>
                <div className="flex items-center gap-1.5">
                  <span className="font-bold text-coral-accent">{r.status}</span>
                  {r.status === 'PENDING' && (
                    <button
                      type="button"
                      onClick={() => onUpdateReservationStatus(r.id, 'CONFIRMED')}
                      className="rounded bg-green-tint px-2 py-0.5 text-[10px] font-bold text-green-accent"
                    >
                      Confirm
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {showTriviaDialog && (
        <AddCustomTriviaDialog
          onDismiss={() => setShowTriviaDialog(false)}
          onSave={(q, opts, idx) => {
            onAddCustomTrivia(q, opts, idx);
            setShowTriviaDialog(false);
          }}
        />
      )}
    </div>
  );
};

export const OwnerQrSettingsScreen: React.FC<{
  uiState: DineSyncUiState;
  onBootstrapStaff: StaffAuthPanelProps['onBootstrap'];
  onLoginStaff: StaffAuthPanelProps['onLogin'];
  onBackToOwner: () => void;
  onFetchQrManagement: () => Promise<void>;
  onRotateTableQr: (tableId: string, expiresInHours?: number) => Promise<void>;
  onRevokeTableQr: (tableId: string) => Promise<void>;
  onCloseDiningSession: (sessionId: string) => Promise<void>;
  onSaveWifiConfig: (
    config: WifiConfig & { captivePortalEnabled?: boolean; captivePortalNote?: string }
  ) => Promise<{ ok: boolean; error?: string }>;
  onSavePublicUrl: (publicAppUrl: string) => Promise<{ ok: boolean; error?: string }>;
}> = ({
  uiState,
  onBootstrapStaff,
  onLoginStaff,
  onBackToOwner,
  onFetchQrManagement,
  onRotateTableQr,
  onRevokeTableQr,
  onCloseDiningSession,
  onSaveWifiConfig,
  onSavePublicUrl,
}) => {
  const hasAccess = Boolean(uiState.staffToken) && uiState.staffRole === 'OWNER';

  const [ssid, setSsid] = useState(uiState.ownerQrData?.wifi.ssid || 'UrbanFork_Guest_5G');
  const [security, setSecurity] = useState<WifiSecurityType>(
    uiState.ownerQrData?.wifi.security || 'WPA'
  );
  const [password, setPassword] = useState(uiState.ownerQrData?.wifi.password || '');
  const [hidden, setHidden] = useState(Boolean(uiState.ownerQrData?.wifi.hidden));
  const [captivePortalEnabled, setCaptivePortalEnabled] = useState(
    Boolean(uiState.ownerQrData?.wifi.captivePortalEnabled)
  );
  const [captivePortalNote, setCaptivePortalNote] = useState(
    uiState.ownerQrData?.wifi.captivePortalNote || ''
  );
  const [wifiError, setWifiError] = useState<string | null>(null);
  const [savingWifi, setSavingWifi] = useState(false);

  const [publicUrlInput, setPublicUrlInput] = useState(
    uiState.ownerQrData?.configuredPublicAppUrl || ''
  );
  const [publicUrlError, setPublicUrlError] = useState<string | null>(null);
  const [savingPublicUrl, setSavingPublicUrl] = useState(false);

  const [expandedTableId, setExpandedTableId] = useState<string | null>(null);
  const [expiryHours, setExpiryHours] = useState<number>(0);
  const [copiedTableId, setCopiedTableId] = useState<string | null>(null);

  useEffect(() => {
    if (hasAccess && !uiState.ownerQrData) {
      onFetchQrManagement();
    }
  }, [hasAccess, uiState.ownerQrData, onFetchQrManagement]);

  useEffect(() => {
    if (uiState.ownerQrData?.wifi) {
      setSsid(uiState.ownerQrData.wifi.ssid);
      setSecurity(uiState.ownerQrData.wifi.security);
      setPassword(uiState.ownerQrData.wifi.password);
      setHidden(uiState.ownerQrData.wifi.hidden);
      setCaptivePortalEnabled(Boolean(uiState.ownerQrData.wifi.captivePortalEnabled));
      setCaptivePortalNote(uiState.ownerQrData.wifi.captivePortalNote || '');
    }
    if (uiState.ownerQrData) {
      setPublicUrlInput(uiState.ownerQrData.configuredPublicAppUrl || '');
    }
  }, [uiState.ownerQrData]);

  if (!hasAccess) {
    return (
      <StaffAuthPanel
        uiState={uiState}
        requiredRoleLabel="Owner QR & Wi-Fi Manager"
        defaultRole="OWNER"
        onBootstrap={onBootstrapStaff}
        onLogin={onLoginStaff}
      />
    );
  }

  const wifiConfigDraft: WifiConfig = {
    ssid,
    security,
    password: security === 'nopass' ? '' : password,
    hidden,
  };
  const wifiValidation = validateWifiConfig(wifiConfigDraft);
  const liveValidationError = wifiValidation.valid
    ? null
    : (wifiValidation.error ?? 'Invalid Wi-Fi settings.');
  const previewWifiPayload = liveValidationError ? '' : buildWifiQrPayload(wifiConfigDraft);

  const handleCopyJoinUrl = async (tableId: string, url: string) => {
    try {
      await navigator.clipboard.writeText(url);
      setCopiedTableId(tableId);
      setTimeout(() => setCopiedTableId(null), 1600);
    } catch {
      // ignore
    }
  };

  return (
    <div className="space-y-5">
      <div className="no-print flex items-center justify-between gap-2 rounded-[20px] border border-surface-border bg-surface-banner p-4 text-ink-banner">
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={onBackToOwner}
            aria-label="Back to Owner Dashboard"
            className="flex h-9 w-9 items-center justify-center rounded-full bg-white/10 text-ink-banner hover:bg-white/20"
          >
            <ArrowLeft className="h-5 w-5" />
          </button>
          <div>
            <h2 className="font-display text-lg font-bold">
              Two-Step Tabletop Sign &amp; Wi-Fi QR Manager
            </h2>
            <p className="text-xs text-ink-banner-muted">
              QR 1 (Guest Wi-Fi) + QR 2 (Unique Revocable Table Token)
            </p>
          </div>
        </div>
      </div>

      {/* Wi-Fi QR Configurator */}
      <section className="no-print space-y-4 rounded-[22px] border border-surface-border bg-surface-card p-4 sm:p-5">
        <div className="flex items-center gap-2">
          <Wifi className="h-5 w-5 text-green-accent" />
          <h3 className="font-display text-base font-bold text-ink-primary">
            Step 1 · Guest Wi-Fi QR Configuration
          </h3>
        </div>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <form
            className="space-y-3"
            onSubmit={async (e) => {
              e.preventDefault();
              if (liveValidationError) {
                setWifiError(liveValidationError);
                return;
              }
              setWifiError(null);
              setSavingWifi(true);
              const res = await onSaveWifiConfig({
                ...wifiConfigDraft,
                captivePortalEnabled,
                captivePortalNote: captivePortalNote.trim(),
              });
              setSavingWifi(false);
              if (!res.ok) setWifiError(res.error || 'Could not save Wi-Fi config.');
            }}
          >
            <div>
              <label className="mb-1 block text-xs font-semibold text-ink-primary">
                Network Name (SSID)
              </label>
              <input
                type="text"
                value={ssid}
                onChange={(e) => setSsid(e.target.value)}
                required
                className="w-full rounded-xl border border-surface-border bg-surface-input px-3 py-2 text-sm text-ink-primary outline-none focus:border-coral-orange"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-ink-primary">
                Security Type
              </label>
              <div className="grid grid-cols-3 gap-1.5">
                {(['WPA', 'WEP', 'nopass'] as WifiSecurityType[]).map((sec) => (
                  <button
                    key={sec}
                    type="button"
                    onClick={() => setSecurity(sec)}
                    className={`rounded-xl py-2 text-xs font-bold transition ${
                      security === sec
                        ? 'bg-coral-orange text-white'
                        : 'bg-surface-muted text-ink-primary hover:bg-surface-border'
                    }`}
                  >
                    {sec === 'nopass' ? 'Open (nopass)' : sec}
                  </button>
                ))}
              </div>
            </div>

            {security !== 'nopass' && (
              <div>
                <label className="mb-1 block text-xs font-semibold text-ink-primary">
                  Wi-Fi Password
                </label>
                <input
                  type="text"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full rounded-xl border border-surface-border bg-surface-input px-3 py-2 text-sm text-ink-primary outline-none focus:border-coral-orange"
                />
              </div>
            )}

            <label className="flex cursor-pointer items-center gap-2 text-xs font-semibold text-ink-primary">
              <input
                type="checkbox"
                checked={hidden}
                onChange={(e) => setHidden(e.target.checked)}
                className="h-4 w-4 accent-coral-orange"
              />
              <span>Hidden SSID (H:true)</span>
            </label>

            <div className="space-y-2 rounded-xl border border-surface-border bg-surface-muted/60 p-3">
              <label className="flex cursor-pointer items-center gap-2 text-xs font-bold text-ink-primary">
                <input
                  type="checkbox"
                  checked={captivePortalEnabled}
                  onChange={(e) => setCaptivePortalEnabled(e.target.checked)}
                  className="h-4 w-4 accent-coral-orange"
                />
                <span>Optional Router Captive-Portal Redirect Integration</span>
              </label>
              <p className="text-[11px] leading-relaxed text-ink-muted">
                Requires access-point / router captive-portal configuration (not a universal browser feature). Standard browsers cannot silently connect Wi-Fi or skip the OS prompt; the two-QR tabletop sign below is the reliable default.
              </p>
              {captivePortalEnabled && (
                <input
                  type="text"
                  value={captivePortalNote}
                  onChange={(e) => setCaptivePortalNote(e.target.value)}
                  placeholder="Optional captive-portal welcome URL / router note..."
                  className="w-full rounded-lg border border-surface-border bg-surface-input px-2.5 py-1.5 text-xs text-ink-primary placeholder:text-ink-muted outline-none focus:border-coral-orange"
                />
              )}
            </div>

            {(wifiError || liveValidationError) && (
              <p className="rounded-xl bg-coral-tint px-3 py-2 text-xs font-semibold text-coral-accent">
                {wifiError || liveValidationError}
              </p>
            )}

            <button
              type="submit"
              disabled={savingWifi || Boolean(liveValidationError)}
              className="min-h-[40px] w-full rounded-xl bg-coral-orange py-2.5 text-sm font-bold text-white hover:bg-coral-orange/90 disabled:opacity-50"
            >
              {savingWifi ? 'Saving...' : 'Save Guest Wi-Fi QR Settings'}
            </button>
          </form>

          <div className="flex flex-col items-center justify-center rounded-2xl border border-surface-border bg-surface-muted/60 p-4">
            {previewWifiPayload ? (
              <QrCodeGraphic
                value={previewWifiPayload}
                size={170}
                downloadFilename="urbanfork-wifi-qr.png"
                title={ssid}
                subtitle={security === 'nopass' ? 'Open Wi-Fi (No Password)' : `${security} Wi-Fi`}
              />
            ) : (
              <p className="text-xs text-ink-muted">Complete Wi-Fi fields to preview QR.</p>
            )}
          </div>
        </div>
      </section>

      {/* Public Domain Configuration for Table QR Links */}
      <section className="no-print space-y-3 rounded-[22px] border border-surface-border bg-surface-card p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="font-display text-base font-bold text-ink-primary">
              Public Website URL for Table QR Links
            </h3>
            <p className="text-xs text-ink-muted">
              Table QR codes must point to your public HTTPS domain (never localhost or private LAN IPs in production).
            </p>
          </div>
          {uiState.ownerQrData?.isPublicBaseValid ? (
            <span className="rounded-lg bg-green-tint px-2.5 py-1 text-[11px] font-bold text-green-accent">
              Public Domain Ready
            </span>
          ) : (
            <span className="rounded-lg bg-amber-tint px-2.5 py-1 text-[11px] font-bold text-amber-accent">
              Action Needed Before Print
            </span>
          )}
        </div>

        {uiState.ownerQrData?.publicBaseWarning && (
          <p className="rounded-xl border border-gold-amber/40 bg-amber-tint px-3 py-2 text-xs font-semibold text-amber-accent">
            {uiState.ownerQrData.publicBaseWarning}
          </p>
        )}

        <form
          className="flex flex-col gap-2 sm:flex-row"
          onSubmit={async (e) => {
            e.preventDefault();
            setPublicUrlError(null);
            setSavingPublicUrl(true);
            const res = await onSavePublicUrl(publicUrlInput);
            setSavingPublicUrl(false);
            if (!res.ok) setPublicUrlError(res.error || 'Invalid URL.');
          }}
        >
          <input
            type="url"
            value={publicUrlInput}
            onChange={(e) => setPublicUrlInput(e.target.value)}
            placeholder="https://dinesync.urbanfork.in"
            className="flex-1 rounded-xl border border-surface-border bg-surface-input px-3 py-2 text-sm text-ink-primary placeholder:text-ink-muted outline-none focus:border-coral-orange"
          />
          <button
            type="submit"
            disabled={savingPublicUrl}
            className="min-h-[40px] shrink-0 rounded-xl bg-surface-banner-elevated px-4 py-2 text-xs font-bold text-ink-banner hover:bg-coral-orange disabled:opacity-50"
          >
            {savingPublicUrl ? 'Saving...' : 'Save Public URL'}
          </button>
        </form>
        {publicUrlError && (
          <p className="rounded-xl bg-coral-tint px-3 py-2 text-xs font-semibold text-coral-accent">
            {publicUrlError}
          </p>
        )}
        {uiState.ownerQrData?.publicBaseUrl && (
          <p className="text-[11px] text-ink-muted">
            Active QR base: <span className="font-mono font-semibold text-ink-primary">{uiState.ownerQrData.publicBaseUrl}</span>
          </p>
        )}
      </section>

      {/* Table QR Codes & Combined 2-QR Tabletop Signs */}
      <section className="space-y-3 rounded-[22px] border border-surface-border bg-surface-card p-4 sm:p-5">
        <div className="no-print flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <QrCode className="h-5 w-5 text-coral-orange" />
            <h3 className="font-display text-base font-bold text-ink-primary">
              Step 2 · Table QR Tokens &amp; Combined Tent Signs ({uiState.ownerQrData?.tables.length ?? 0})
            </h3>
          </div>
          <div className="flex items-center gap-2 text-xs">
            <span className="font-semibold text-ink-muted">Rotate expiry:</span>
            <select
              value={expiryHours}
              onChange={(e) => setExpiryHours(Number(e.target.value))}
              className="rounded-xl border border-surface-border bg-surface-input px-2.5 py-1.5 text-xs font-semibold text-ink-primary outline-none"
            >
              <option value={0}>No expiry</option>
              <option value={12}>12 hours</option>
              <option value={24}>24 hours</option>
              <option value={168}>7 days</option>
            </select>
          </div>
        </div>

        <div className="space-y-3">
          {(uiState.ownerQrData?.tables ?? []).map((t) => {
            const base = uiState.ownerQrData?.publicBaseUrl || '';
            const joinUrl =
              t.joinUrl ??
              (t.qrToken && base ? `${base.replace(/\/+$/, '')}/join/${t.qrToken}` : '');
            const isExpanded = expandedTableId === t.tableId;

            return (
              <div
                key={t.tableId}
                className="space-y-3 rounded-2xl border border-surface-border bg-surface-muted/45 p-3.5"
              >
                <div className="no-print flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-display text-base font-bold text-ink-primary">
                        Table {t.tableCode}
                      </span>
                      <span className="rounded-md bg-surface-muted px-2 py-0.5 text-[11px] font-semibold text-ink-secondary">
                        {t.zone} · {t.seats} seats
                      </span>
                      <span
                        className={`rounded-md px-2 py-0.5 text-[10px] font-bold ${
                          t.qrToken
                            ? 'bg-green-tint text-green-accent'
                            : 'bg-coral-tint text-coral-accent'
                        }`}
                      >
                        {t.qrToken ? 'QR Active' : 'Revoked / Inactive'}
                      </span>
                    </div>
                    <p className="mt-0.5 text-[11px] text-ink-muted">
                      Status: {t.status}
                      {t.activeSessionId ? ` · Active Session ${t.activeSessionId}` : ''}
                      {t.expiresAt ? ` · Expires ${new Date(t.expiresAt).toLocaleString()}` : ''}
                    </p>
                  </div>

                  <div className="flex flex-wrap gap-1.5">
                    {t.qrToken && (
                      <>
                        <button
                          type="button"
                          onClick={() => handleCopyJoinUrl(t.tableId, joinUrl)}
                          className="flex items-center gap-1 rounded-xl border border-surface-border bg-surface-card px-2.5 py-1.5 text-xs font-semibold text-ink-primary hover:bg-surface-muted"
                        >
                          {copiedTableId === t.tableId ? (
                            <Check className="h-3.5 w-3.5 text-green-accent" />
                          ) : (
                            <Copy className="h-3.5 w-3.5" />
                          )}
                          <span>{copiedTableId === t.tableId ? 'Copied' : 'Copy Link'}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setExpandedTableId(isExpanded ? null : t.tableId)}
                          className="rounded-xl bg-surface-banner-elevated px-2.5 py-1.5 text-xs font-bold text-ink-banner hover:bg-coral-orange hover:text-white"
                        >
                          {isExpanded ? 'Hide 2-QR Sign' : 'View / Print 2-QR Sign'}
                        </button>
                      </>
                    )}

                    <button
                      type="button"
                      onClick={() =>
                        onRotateTableQr(t.tableId, expiryHours > 0 ? expiryHours : undefined)
                      }
                      className="flex items-center gap-1 rounded-xl bg-coral-orange px-2.5 py-1.5 text-xs font-bold text-white hover:bg-coral-orange/90"
                    >
                      <RefreshCw className="h-3.5 w-3.5" />
                      <span>Rotate QR</span>
                    </button>

                    {t.qrToken && (
                      <button
                        type="button"
                        onClick={() => onRevokeTableQr(t.tableId)}
                        className="flex items-center gap-1 rounded-xl border border-coral-orange/40 bg-coral-tint px-2.5 py-1.5 text-xs font-bold text-coral-accent hover:bg-coral-orange hover:text-white"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        <span>Revoke</span>
                      </button>
                    )}

                    {t.activeSessionId && (
                      <button
                        type="button"
                        onClick={() => t.activeSessionId && onCloseDiningSession(t.activeSessionId)}
                        className="rounded-xl border border-surface-border bg-surface-card px-2.5 py-1.5 text-xs font-semibold text-ink-primary hover:bg-surface-muted"
                      >
                        Close Session
                      </button>
                    )}
                  </div>
                </div>

                {isExpanded && joinUrl && previewWifiPayload && (
                  <div className="pt-1">
                    <CombinedTabletopSign
                      restaurantName={uiState.ownerQrData?.restaurantName || 'The Urban Fork'}
                      branchName={uiState.ownerQrData?.branchName || 'Koregaon Park, Pune'}
                      tableCode={t.tableCode}
                      zone={t.zone}
                      seats={t.seats}
                      wifiSsid={wifiConfigDraft.ssid}
                      wifiSecurity={wifiConfigDraft.security}
                      wifiPassword={wifiConfigDraft.password}
                      wifiQrPayload={previewWifiPayload}
                      tableJoinUrl={joinUrl}
                    />
                    <p className="no-print mt-2 break-all text-center font-mono text-[10px] text-ink-muted">
                      Table URL: {joinUrl}
                    </p>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
};

const AddCustomTriviaDialog: React.FC<{
  onDismiss: () => void;
  onSave: (q: string, opts: string[], idx: number) => void;
}> = ({ onDismiss, onSave }) => {
  const [question, setQuestion] = useState('');
  const [opts, setOpts] = useState(['', '', '', '']);
  const [correctIdx, setCorrectIdx] = useState(0);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4 backdrop-blur-xs">
      <div className="w-full max-w-md rounded-3xl border border-surface-border bg-surface-card p-6 text-ink-primary shadow-2xl">
        <h3 className="font-display text-lg font-bold">Add Restaurant Trivia</h3>
        <div className="mt-3 space-y-2.5">
          <input
            type="text"
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            placeholder="Question about The Urban Fork"
            className="w-full rounded-xl border border-surface-border bg-surface-input px-3 py-2 text-sm text-ink-primary placeholder:text-ink-muted outline-none"
          />
          {opts.map((val, i) => (
            <input
              key={i}
              type="text"
              value={val}
              onChange={(e) =>
                setOpts((prev) => prev.map((v, idx) => (idx === i ? e.target.value : v)))
              }
              placeholder={`Option ${i + 1}`}
              className="w-full rounded-xl border border-surface-border bg-surface-input px-3 py-2 text-sm text-ink-primary placeholder:text-ink-muted outline-none"
            />
          ))}
          <div>
            <p className="mb-1 text-xs font-semibold text-ink-primary">Correct Option:</p>
            <div className="flex gap-2">
              {[0, 1, 2, 3].map((idx) => (
                <button
                  key={idx}
                  type="button"
                  onClick={() => setCorrectIdx(idx)}
                  className={`rounded-lg px-3 py-1 text-xs font-bold ${
                    correctIdx === idx
                      ? 'bg-coral-orange text-white'
                      : 'bg-surface-muted text-ink-primary'
                  }`}
                >
                  #{idx + 1}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="mt-5 flex justify-end gap-2">
          <button
            type="button"
            onClick={onDismiss}
            className="rounded-xl px-4 py-2 text-sm font-semibold text-ink-muted hover:bg-surface-muted"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={() => onSave(question, opts, correctIdx)}
            className="flex items-center gap-1 rounded-xl bg-coral-orange px-4 py-2 text-sm font-bold text-white"
          >
            <CheckCircle2 className="h-4 w-4" />
            <span>Publish</span>
          </button>
        </div>
      </div>
    </div>
  );
};
