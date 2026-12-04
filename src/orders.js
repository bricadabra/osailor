/**
 * The orders of an attempt and the rules for giving them. An order is
 * `{ t, hdg?, sail? }`, t in milliseconds since the start. Orders in the past
 * are history and never change; at most MAX_SCHEDULED orders wait in the
 * future, none further than HORIZON_MS ahead.
 */

export const MAX_SCHEDULED = 3;
export const HORIZON_MS = 12 * 3600e3;

export const scheduled = (orders, now) => orders.filter((o) => o.t > now);

/**
 * Add an order at `order.t` (now or before means now).
 * @returns `{ orders }` or `{ error: "full" | "horizon" }`
 */
export function give(orders, order, now) {
  const o = { ...order, t: Math.max(now, Math.round(order.t ?? now)) };
  if (o.t > now) {
    if (o.t > now + HORIZON_MS) return { error: "horizon" };
    if (scheduled(orders, now).length >= MAX_SCHEDULED) return { error: "full" };
  }
  return { orders: [...orders, o].sort((a, b) => a.t - b.t) };
}

/** Cancel a scheduled order (the past stays). */
export const cancel = (orders, order, now) => (order.t > now ? orders.filter((o) => o !== order) : orders);
