/**
 * The attempt in progress, kept in this browser: when it started (real time),
 * the boat and gear it sails with (frozen at the start, so the replay never
 * changes), the orders given, and its time once finished; and the best time per race
 * (the personal record). No account, no server. Guarded: localStorage throws in
 * private windows and when site data is blocked.
 */

const key = (raceId) => `osailor.attempt.${raceId}`;

/** An order as stored, or null when it does not read. */
export const cleanOrder = (o) =>
  o && Number.isFinite(o.t) && (Number.isFinite(o.hdg) || typeof o.sail === "string")
    ? { t: o.t, ...(Number.isFinite(o.hdg) && { hdg: o.hdg }), ...(typeof o.sail === "string" && { sail: o.sail }) }
    : null;

/** A short random id (crypto.randomUUID needs a secure context). */
export const newId = () => Array.from(crypto.getRandomValues(new Uint8Array(8)), (b) => b.toString(36).padStart(2, "0")).join("");

/** `{ startedAt, id, boat?, gear, orders, finishedAt? }` or null. */
export function loadAttempt(raceId) {
  try {
    const a = JSON.parse(localStorage.getItem(key(raceId)) ?? "null");
    if (!a || !Number.isFinite(a.startedAt) || !Array.isArray(a.orders)) return null;
    return {
      startedAt: a.startedAt,
      // Unique, for friends to tell a new link of it from another race.
      id: typeof a.id === "string" ? a.id : newId(),
      ...(typeof a.boat === "string" && { boat: a.boat }),
      gear: Array.isArray(a.gear) ? a.gear.filter((g) => typeof g === "string") : [],
      orders: a.orders.map(cleanOrder).filter(Boolean),
      ...(Number.isFinite(a.finishedAt) && { finishedAt: a.finishedAt }),
    };
  } catch {
    return null;
  }
}

export function saveAttempt(raceId, attempt) {
  try {
    localStorage.setItem(key(raceId), JSON.stringify(attempt));
  } catch {
    /* storage blocked: kept for this visit only */
  }
}

export function dropAttempt(raceId) {
  try {
    localStorage.removeItem(key(raceId));
  } catch {
    /* nothing to drop */
  }
}

const recordKey = (raceId) => `osailor.record.${raceId}`;

/** Best race time (ms) in this browser, or null. */
export function loadRecord(raceId) {
  try {
    const ms = Number(localStorage.getItem(recordKey(raceId)));
    return ms > 0 ? ms : null;
  } catch {
    return null;
  }
}

/** Keeps `ms` if it beats the record; true if it did. */
export function saveRecord(raceId, ms) {
  const best = loadRecord(raceId);
  if (best != null && best <= ms) return false;
  try {
    localStorage.setItem(recordKey(raceId), String(ms));
  } catch {
    /* storage blocked */
  }
  return true;
}
