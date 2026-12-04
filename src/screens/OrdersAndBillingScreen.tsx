import React, { useState } from 'react';
import {
  BellRing,
  CalendarClock,
  CheckCircle2,
  Clock,
  CreditCard,
  Droplets,
  Minus,
  Plus,
  ReceiptText,
  RotateCcw,
  Star,
} from 'lucide-react';
import { DineSyncUiState } from '../state/useDineSyncStore';
import {
  OrderStatus,
  PaymentSplitMode,
  ServiceRequestType,
  TableOrder,
  getOrderTotalInr,
} from '../types/dinesync';

interface OrdersProps {
  uiState: DineSyncUiState;
  onUpdateCartQty: (cartItemId: string, delta: number) => void;
  onPlaceOrder: () => void;
  onReorderOrder: (order: TableOrder) => Promise<void>;
  onServiceRequest: (type: ServiceRequestType) => void;
  onPaySandbox: (methodLabel: string, splitMode: PaymentSplitMode, splitPeople: number) => void;
  onCreateReservation: (input: {
    guestName: string;
    guestContact?: string;
    tableCode: string;
    partySize: number;
    reservedFor: string;
    durationMinutes?: number;
    notes?: string;
  }) => Promise<{ ok: boolean; error?: string }>;
  onSubmitFeedback: (
    orderId: string,
    food: number,
    service: number,
    ambience: number,
    comment: string
  ) => void;
}

function getDefaultReservationSlot(): string {
  const dt = new Date(Date.now() + 2 * 60 * 60 * 1000);
  dt.setMinutes(0, 0, 0);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${dt.getFullYear()}-${pad(dt.getMonth() + 1)}-${pad(dt.getDate())}T${pad(dt.getHours())}:00`;
}

export const OrdersAndBillingScreen: React.FC<OrdersProps> = ({
  uiState,
  onUpdateCartQty,
  onPlaceOrder,
  onReorderOrder,
  onServiceRequest,
  onPaySandbox,
  onCreateReservation,
  onSubmitFeedback,
}) => {
  const [splitMode, setSplitMode] = useState<PaymentSplitMode>(PaymentSplitMode.FULL_BILL);
  const [splitPeople, setSplitPeople] = useState(2);
  const [selectedMethod, setSelectedMethod] = useState('UPI Sandbox');
  const [foodStars, setFoodStars] = useState(5);
  const [serviceStars, setServiceStars] = useState(5);
  const [ambienceStars, setAmbienceStars] = useState(5);
  const [feedbackText, setFeedbackText] = useState('');

  // Guest Reservation Form state
  const [resGuestName, setResGuestName] = useState(uiState.nickname || 'Guest');
  const [resContact, setResContact] = useState('');
  const [resTableCode, setResTableCode] = useState(uiState.tables[0]?.code || 'T-01');
  const [resPartySize, setResPartySize] = useState(2);
  const [resDateTime, setResDateTime] = useState(getDefaultReservationSlot);
  const [resNotes, setResNotes] = useState('');
  const [resError, setResError] = useState<string | null>(null);
  const [resSubmitting, setResSubmitting] = useState(false);

  const tableOrders = uiState.orders.filter((o) => o.tableCode === uiState.tableCode);
  const activeBillOrders = tableOrders.filter((o) => o.status !== OrderStatus.COMPLETED);
  const totalBillInr = activeBillOrders.reduce((sum, o) => sum + getOrderTotalInr(o), 0);
  const myItemsTotalInr = activeBillOrders
    .flatMap((o) => o.items)
    .filter(
      (i) =>
        (uiState.guestId && i.guestId === uiState.guestId) ||
        i.ownerName === uiState.nickname ||
        i.ownerName === 'You'
    )
    .reduce((sum, i) => sum + i.priceInr * i.quantity, 0);

  const payableInr =
    splitMode === PaymentSplitMode.FULL_BILL
      ? totalBillInr
      : splitMode === PaymentSplitMode.EQUAL_SPLIT
      ? Math.floor(totalBillInr / Math.max(1, splitPeople))
      : myItemsTotalInr;

  const cartTotal = uiState.cartItems.reduce(
    (sum, item) => sum + item.menuItem.priceInr * item.quantity,
    0
  );

  const activeTableRequests = uiState.serviceRequests.filter(
    (r) => r.tableCode === uiState.tableCode && !r.resolved
  );

  return (
    <div className="space-y-4">
      {/* 1. Collaborative Table Cart */}
      <section className="rounded-[20px] border border-surface-border bg-surface-card p-4 shadow-xs">
        <div className="flex items-center justify-between gap-2">
          <h2 className="font-display text-lg font-bold text-ink-primary">
            Shared Table {uiState.tableCode} Cart
          </h2>
          <span className="font-display text-base font-bold text-coral-accent">
            ₹{cartTotal}
          </span>
        </div>

        {uiState.cartItems.length === 0 ? (
          <p className="mt-2 text-xs text-ink-muted">
            Your shared cart is empty. Browse the Menu anytime—or keep playing in the Arcade!
          </p>
        ) : (
          <div className="mt-3 space-y-2.5">
            {uiState.cartItems.map((cartItem) => (
              <div
                key={cartItem.id}
                className="flex items-center justify-between gap-2 border-b border-surface-border/60 pb-2 last:border-b-0 last:pb-0"
              >
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold text-ink-primary">
                    {cartItem.menuItem.name}
                  </p>
                  <p className="truncate text-xs text-ink-muted">
                    {cartItem.ownerName} · ₹{cartItem.menuItem.priceInr}
                    {cartItem.customizationNote ? ` · ${cartItem.customizationNote}` : ''}
                  </p>
                </div>
                <div className="flex shrink-0 items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => onUpdateCartQty(cartItem.id, -1)}
                    aria-label="Decrease quantity"
                    className="flex h-8 w-8 items-center justify-center rounded-lg bg-surface-muted text-ink-primary hover:bg-surface-border"
                  >
                    <Minus className="h-3.5 w-3.5" />
                  </button>
                  <span className="w-5 text-center text-sm font-bold text-ink-primary">
                    {cartItem.quantity}
                  </span>
                  <button
                    type="button"
                    onClick={() => onUpdateCartQty(cartItem.id, 1)}
                    aria-label="Increase quantity"
                    className="flex h-8 w-8 items-center justify-center rounded-lg bg-surface-muted text-ink-primary hover:bg-surface-border"
                  >
                    <Plus className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            ))}

            <button
              type="button"
              disabled={uiState.placingOrder}
              onClick={onPlaceOrder}
              className="mt-2 min-h-[42px] w-full rounded-xl bg-coral-orange py-3 text-sm font-bold text-white shadow-sm hover:bg-coral-orange/90 disabled:opacity-60"
            >
              {uiState.placingOrder ? 'Sending Order to Kitchen...' : 'Send Order to Kitchen Display'}
            </button>
          </div>
        )}
      </section>

      {/* 2. Service Request Centre */}
      <section className="rounded-2xl border border-surface-border bg-surface-banner p-4 text-ink-banner">
        <div className="flex items-center gap-2">
          <BellRing className="h-5 w-5 text-coral-orange" />
          <h2 className="font-display text-base font-bold">Service Request Centre</h2>
        </div>
        <div className="mt-3 flex flex-wrap gap-2">
          {Object.values(ServiceRequestType).map((reqType) => (
            <button
              key={reqType}
              type="button"
              onClick={() => onServiceRequest(reqType)}
              className="flex min-h-[36px] items-center gap-1.5 rounded-xl bg-white/15 px-3 py-2 text-xs font-semibold text-ink-banner transition hover:bg-white/25"
            >
              {reqType === ServiceRequestType.WATER && (
                <Droplets className="h-3.5 w-3.5 text-fresh-green" />
              )}
              <span>{reqType}</span>
            </button>
          ))}
        </div>

        {activeTableRequests.length > 0 && (
          <div className="mt-3 space-y-1.5 border-t border-white/10 pt-2.5">
            <p className="text-[11px] font-bold uppercase text-soft-lavender">
              Active Requests for Table {uiState.tableCode}
            </p>
            {activeTableRequests.map((req) => (
              <div
                key={req.id}
                className="flex items-center justify-between gap-2 rounded-xl bg-white/10 px-3 py-1.5 text-xs"
              >
                <span className="truncate font-semibold">{req.type}</span>
                <span
                  className={`shrink-0 rounded-md px-2 py-0.5 text-[10px] font-bold ${
                    req.status === 'ACKNOWLEDGED'
                      ? 'bg-fresh-green/25 text-fresh-green'
                      : 'bg-gold-amber/25 text-gold-amber'
                  }`}
                >
                  {req.status === 'ACKNOWLEDGED' ? 'Waiter Acknowledged' : 'Pending'}
                </span>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* 3. Live Order Tracking + Indicative Wait + One-Tap Reorder */}
      <section className="space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-display text-lg font-bold text-ink-primary">
            Live Table {uiState.tableCode} Orders
          </h2>
          <span className="inline-flex items-center gap-1 rounded-lg bg-green-tint px-2.5 py-1 text-[11px] font-bold text-green-accent">
            <Clock className="h-3.5 w-3.5" />
            Indicative prep estimate: ~{uiState.indicativeWaitMinutes}m
          </span>
        </div>

        {tableOrders.length === 0 ? (
          <p className="rounded-2xl border border-surface-border bg-surface-card p-3.5 text-xs text-ink-muted">
            No orders placed for Table {uiState.tableCode} yet.
          </p>
        ) : (
          tableOrders.map((order) => (
            <div
              key={order.id}
              className="space-y-2 rounded-2xl border border-surface-border bg-surface-card p-3.5"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  <ReceiptText className="h-4 w-4 text-coral-orange" />
                  <span className="font-bold text-ink-primary">Order {order.id}</span>
                </div>
                <span
                  className={`rounded-lg px-2.5 py-0.5 text-xs font-bold ${
                    order.status === OrderStatus.READY || order.status === OrderStatus.COMPLETED
                      ? 'bg-green-tint text-green-accent'
                      : order.status === OrderStatus.PREPARING
                      ? 'bg-coral-tint text-coral-accent'
                      : 'bg-lavender-tint text-lavender-accent'
                  }`}
                >
                  {order.status}
                </span>
              </div>

              <div className="space-y-1 text-ink-secondary">
                {order.items.map((item, idx) => (
                  <div key={idx} className="flex justify-between gap-2 text-xs">
                    <span className="min-w-0 truncate">
                      {item.quantity}x {item.dishName} ({item.ownerName})
                    </span>
                    <span className="shrink-0 font-semibold text-ink-primary">
                      ₹{item.priceInr * item.quantity}
                    </span>
                  </div>
                ))}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                <p className="text-xs font-medium text-ink-muted">
                  Total: ₹{getOrderTotalInr(order)} · Placed {order.placedTimeLabel}
                </p>
                <button
                  type="button"
                  onClick={() => onReorderOrder(order)}
                  className="inline-flex items-center gap-1 rounded-xl border border-surface-border bg-surface-muted px-2.5 py-1 text-xs font-bold text-ink-primary hover:bg-surface-elevated"
                >
                  <RotateCcw className="h-3 w-3 text-coral-orange" />
                  <span>Reorder</span>
                </button>
              </div>
            </div>
          ))
        )}
      </section>

      {/* 4. Itemized Bill & Split Payment Sandbox */}
      <section className="space-y-3 rounded-[20px] border-2 border-coral-orange/45 bg-surface-card p-4">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <CreditCard className="h-5 w-5 text-coral-orange" />
            <h2 className="font-display text-base font-bold text-ink-primary">
              Itemized Bill &amp; Split Pay
            </h2>
          </div>
          <span className="rounded-md bg-amber-tint px-2 py-0.5 text-[10px] font-bold text-amber-accent">
            Sandbox Payment Simulator
          </span>
        </div>

        <p className="text-sm font-semibold text-ink-primary">
          Active Table Bill: ₹{totalBillInr} · Your Items: ₹{myItemsTotalInr}
        </p>

        <div className="flex flex-wrap gap-1.5">
          {Object.values(PaymentSplitMode).map((mode) => (
            <button
              key={mode}
              type="button"
              onClick={() => setSplitMode(mode)}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold ${
                splitMode === mode
                  ? 'bg-coral-orange text-white'
                  : 'bg-surface-muted text-ink-primary hover:bg-surface-border'
              }`}
            >
              {mode}
            </button>
          ))}
        </div>

        {splitMode === PaymentSplitMode.EQUAL_SPLIT && (
          <div className="flex items-center gap-2 text-xs text-ink-primary">
            <span>Split between:</span>
            <button
              type="button"
              onClick={() => splitPeople > 2 && setSplitPeople((p) => p - 1)}
              className="rounded-lg bg-surface-muted p-1.5 text-ink-primary"
            >
              <Minus className="h-3.5 w-3.5" />
            </button>
            <span className="font-bold">{splitPeople} diners</span>
            <button
              type="button"
              onClick={() => splitPeople < 8 && setSplitPeople((p) => p + 1)}
              className="rounded-lg bg-surface-muted p-1.5 text-ink-primary"
            >
              <Plus className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        <div className="flex flex-wrap gap-1.5">
          {['UPI Sandbox', 'Card Sandbox', 'Cash at Counter'].map((method) => (
            <button
              key={method}
              type="button"
              onClick={() => setSelectedMethod(method)}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold ${
                selectedMethod === method
                  ? 'bg-coral-orange text-white'
                  : 'bg-surface-muted text-ink-primary hover:bg-surface-border'
              }`}
            >
              {method}
            </button>
          ))}
        </div>

        <button
          type="button"
          disabled={payableInr <= 0}
          onClick={() => onPaySandbox(selectedMethod, splitMode, splitPeople)}
          className="flex min-h-[42px] w-full items-center justify-center gap-2 rounded-xl bg-fresh-green py-3 text-sm font-bold text-deep-charcoal shadow-xs hover:bg-fresh-green/90 disabled:opacity-45"
        >
          <CheckCircle2 className="h-4.5 w-4.5" />
          <span>Verify Sandbox Payment · ₹{payableInr}</span>
        </button>

        {uiState.payments.length > 0 && (
          <p className="text-xs font-medium text-green-accent">
            Latest Receipt: {uiState.payments[0].id} · {uiState.payments[0].methodLabel} · ₹
            {uiState.payments[0].amountInr} ({uiState.payments[0].statusLabel})
          </p>
        )}
      </section>

      {/* 5. Table Reservations */}
      <section className="space-y-3 rounded-2xl border border-surface-border bg-surface-card p-4">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <CalendarClock className="h-5 w-5 text-coral-orange" />
            <h2 className="font-display text-base font-bold text-ink-primary">
              Book a Future Table Reservation
            </h2>
          </div>
          <span className="text-xs font-semibold text-ink-muted">
            {uiState.reservations.filter((r) => r.status !== 'CANCELLED').length} Active
          </span>
        </div>

        <form
          className="grid grid-cols-1 gap-2.5 sm:grid-cols-2"
          onSubmit={async (e) => {
            e.preventDefault();
            setResError(null);
            setResSubmitting(true);
            const result = await onCreateReservation({
              guestName: resGuestName.trim(),
              guestContact: resContact.trim() || undefined,
              tableCode: resTableCode,
              partySize: resPartySize,
              reservedFor: new Date(resDateTime).toISOString(),
              notes: resNotes.trim() || undefined,
            });
            setResSubmitting(false);
            if (!result.ok) {
              setResError(result.error || 'Could not create reservation.');
            } else {
              setResNotes('');
            }
          }}
        >
          <input
            type="text"
            required
            value={resGuestName}
            onChange={(e) => setResGuestName(e.target.value)}
            placeholder="Guest Name"
            className="rounded-xl border border-surface-border bg-surface-input px-3 py-2 text-xs text-ink-primary placeholder:text-ink-muted outline-none focus:border-coral-orange"
          />
          <input
            type="text"
            value={resContact}
            onChange={(e) => setResContact(e.target.value)}
            placeholder="Phone / Contact (optional)"
            className="rounded-xl border border-surface-border bg-surface-input px-3 py-2 text-xs text-ink-primary placeholder:text-ink-muted outline-none focus:border-coral-orange"
          />
          <select
            value={resTableCode}
            onChange={(e) => setResTableCode(e.target.value)}
            className="rounded-xl border border-surface-border bg-surface-input px-3 py-2 text-xs text-ink-primary outline-none focus:border-coral-orange"
          >
            {uiState.tables.map((t) => (
              <option key={t.code} value={t.code}>
                {t.code} ({t.zone} · {t.seats} seats)
              </option>
            ))}
          </select>
          <input
            type="number"
            min={1}
            max={12}
            value={resPartySize}
            onChange={(e) => setResPartySize(Number(e.target.value))}
            placeholder="Party Size"
            className="rounded-xl border border-surface-border bg-surface-input px-3 py-2 text-xs text-ink-primary outline-none focus:border-coral-orange"
          />
          <input
            type="datetime-local"
            required
            value={resDateTime}
            onChange={(e) => setResDateTime(e.target.value)}
            className="rounded-xl border border-surface-border bg-surface-input px-3 py-2 text-xs text-ink-primary outline-none focus:border-coral-orange"
          />
          <input
            type="text"
            value={resNotes}
            onChange={(e) => setResNotes(e.target.value)}
            placeholder="Notes (birthday, window seat...)"
            className="rounded-xl border border-surface-border bg-surface-input px-3 py-2 text-xs text-ink-primary placeholder:text-ink-muted outline-none focus:border-coral-orange"
          />

          {resError && (
            <p className="rounded-xl bg-coral-tint px-3 py-2 text-xs font-semibold text-coral-accent sm:col-span-2">
              {resError}
            </p>
          )}

          <button
            type="submit"
            disabled={resSubmitting}
            className="min-h-[38px] rounded-xl bg-surface-banner-elevated py-2 text-xs font-bold text-ink-banner hover:bg-coral-orange hover:text-white disabled:opacity-50 sm:col-span-2"
          >
            {resSubmitting ? 'Booking...' : 'Request Table Reservation'}
          </button>
        </form>

        {uiState.reservations.length > 0 && (
          <div className="space-y-1.5 border-t border-surface-border/60 pt-2.5">
            {uiState.reservations.slice(0, 4).map((r) => (
              <div
                key={r.id}
                className="flex items-center justify-between gap-2 rounded-xl bg-surface-muted/70 px-3 py-2 text-xs"
              >
                <div className="min-w-0">
                  <p className="truncate font-bold text-ink-primary">
                    Table {r.tableCode} · {r.guestName} ({r.partySize} guests)
                  </p>
                  <p className="truncate text-[11px] text-ink-muted">
                    {new Date(r.reservedFor).toLocaleString()}
                    {r.notes ? ` · ${r.notes}` : ''}
                  </p>
                </div>
                <span
                  className={`shrink-0 rounded-md px-2 py-0.5 text-[10px] font-bold ${
                    r.status === 'CONFIRMED' || r.status === 'SEATED'
                      ? 'bg-green-tint text-green-accent'
                      : r.status === 'CANCELLED'
                      ? 'bg-coral-tint text-coral-accent'
                      : 'bg-amber-tint text-amber-accent'
                  }`}
                >
                  {r.status}
                </span>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* 6. Dining Feedback Form */}
      <section className="space-y-3 rounded-2xl border border-surface-border bg-surface-card p-4">
        <h2 className="font-display text-base font-bold text-ink-primary">
          Share Dining &amp; Arcade Feedback
        </h2>
        <RatingRow label="Food Quality" rating={foodStars} onChange={setFoodStars} />
        <RatingRow label="Service" rating={serviceStars} onChange={setServiceStars} />
        <RatingRow label="Ambience & Arcade" rating={ambienceStars} onChange={setAmbienceStars} />
        <input
          type="text"
          value={feedbackText}
          onChange={(e) => setFeedbackText(e.target.value)}
          placeholder="Tell The Urban Fork team what you loved..."
          className="w-full rounded-xl border border-surface-border bg-surface-input px-3 py-2 text-sm text-ink-primary placeholder:text-ink-muted outline-none focus:border-coral-orange"
        />
        <button
          type="button"
          onClick={() => {
            onSubmitFeedback(
              tableOrders[0]?.id ?? 'TABLE',
              foodStars,
              serviceStars,
              ambienceStars,
              feedbackText
            );
            setFeedbackText('');
          }}
          className="min-h-[40px] w-full rounded-xl bg-surface-banner-elevated py-2.5 text-sm font-bold text-ink-banner hover:bg-coral-orange hover:text-white"
        >
          Submit Feedback (+25 DinePoints)
        </button>
      </section>
    </div>
  );
};

const RatingRow: React.FC<{
  label: string;
  rating: number;
  onChange: (val: number) => void;
}> = ({ label, rating, onChange }) => (
  <div className="flex items-center justify-between text-ink-primary">
    <span className="text-sm">{label}</span>
    <div className="flex gap-1">
      {[1, 2, 3, 4, 5].map((star) => (
        <button
          key={star}
          type="button"
          onClick={() => onChange(star)}
          aria-label={`${label} ${star} stars`}
        >
          <Star
            className={`h-5 w-5 ${
              star <= rating ? 'fill-gold-amber text-gold-amber' : 'text-surface-border'
            }`}
          />
        </button>
      ))}
    </div>
  </div>
);
