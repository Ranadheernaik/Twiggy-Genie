/**
 * The order simulator. No background job moves an order along: its status is worked out
 * from how long ago it was placed. The whole journey takes 3 minutes, so it can be watched.
 */
const STAGES = [
  { status: "PLACED", fromSecond: 0 },
  { status: "ACCEPTED", fromSecond: 20 },
  { status: "PREPARING", fromSecond: 60 },
  { status: "OUT_FOR_DELIVERY", fromSecond: 120 },
  { status: "DELIVERED", fromSecond: 180 },
] as const;

export const ORDER_STATUSES = [
  "PLACED",
  "ACCEPTED",
  "PREPARING",
  "OUT_FOR_DELIVERY",
  "DELIVERED",
  "CANCELLED",
] as const;
export type OrderStatus = (typeof ORDER_STATUSES)[number];

const DELIVERED_AFTER_SECONDS = 180;

/** An order can be cancelled until the restaurant starts preparing it. */
export const CANCEL_WINDOW_SECONDS = 60;

type OrderTimes = { placedAt: Date; cancelledAt: Date | null; etaMinutes: number };

const secondsSince = (start: Date, now: Date) => (now.getTime() - start.getTime()) / 1000;

export function orderStatus(order: OrderTimes, now: Date): OrderStatus {
  if (order.cancelledAt) return "CANCELLED";
  const elapsed = secondsSince(order.placedAt, now);
  return STAGES.findLast((stage) => elapsed >= stage.fromSecond)?.status ?? "PLACED";
}

export function canCancel(order: OrderTimes, now: Date): boolean {
  return !order.cancelledAt && secondsSince(order.placedAt, now) < CANCEL_WINDOW_SECONDS;
}

/** Minutes left on the simulated clock, which runs faster than a real delivery. */
export function minutesLeft(order: OrderTimes, now: Date): number {
  if (order.cancelledAt) return 0;
  const done = secondsSince(order.placedAt, now) / DELIVERED_AFTER_SECONDS;
  return Math.ceil(order.etaMinutes * Math.min(1, Math.max(0, 1 - done)));
}
