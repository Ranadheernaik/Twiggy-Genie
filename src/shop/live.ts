import { setTimeout as wait } from "node:timers/promises";
import type { User } from "@/auth/tokens";
import type { Database } from "@/db/client";
import { getOrder } from "./orders";

const LOOK_EVERY_MS = 2000;

/** Gives the order now, and again each time it changes, until it is over or nobody listens. */
export async function* watchOrder(
  db: Database,
  user: User,
  orderId: string,
  signal: AbortSignal,
  lookEveryMs = LOOK_EVERY_MS,
) {
  let last = "";
  while (!signal.aborted) {
    const order = await getOrder(db, user, orderId);
    const seen = `${order.status} ${order.minutesLeft} ${order.canCancel}`;
    if (seen !== last) yield order;
    last = seen;
    if (order.status === "DELIVERED" || order.status === "CANCELLED") return;
    await wait(lookEveryMs, undefined, { signal }).catch(() => {}); // stops waiting when aborted
  }
}
