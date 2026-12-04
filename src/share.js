/**
 * Sailing with friends, without a server: an attempt travels in a link.
 *
 * The link carries everything needed to replay a friend's race (the
 * simulation is deterministic): the race, the attempt's unique id, a name,
 * the boat and gear, the start time and the orders. `?join=<payload>#<race>`,
 * the payload deflated and base64url-encoded. Opening it adds the friend to
 * that race in this browser; a later link of the same attempt (same id)
 * replaces it, so sharing again is how a friend's position is brought up to
 * date. Friends are kept per race under `osailor.friends.<race>` and can be
 * dropped.
 */

import { cleanOrder } from "./store.js";

const VERSION = 1;
export const JOIN = "join";
const key = (raceId) => `osailor.friends.${raceId}`;
const NAME_KEY = "osailor.name";
const NAME_MAX = 24;

const b64url = (bytes) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const unb64url = (s) => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));

async function pipe(bytes, stream) {
  return new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(stream)).arrayBuffer());
}

/** The link of an attempt, against `base` (the app's URL without hash or query). */
export async function shareLink(base, race, attempt, name) {
  const payload = {
    v: VERSION,
    r: race.id,
    id: attempt.id,
    n: name,
    b: attempt.boat,
    g: attempt.gear,
    s: attempt.startedAt,
    // Orders as [t, hdg, sail]: shorter links.
    o: attempt.orders.map((o) => [o.t, o.hdg ?? null, o.sail ?? null]),
    u: Date.now(),
  };
  const packed = await pipe(new TextEncoder().encode(JSON.stringify(payload)), new CompressionStream("deflate-raw"));
  return `${base}?${JOIN}=${b64url(packed)}#${encodeURIComponent(race.id)}`;
}

const str = (x, max = 64) => (typeof x === "string" && x.length <= max ? x : null);

/** A friend `{ race, id, name, boat, gear, startedAt, orders, sharedAt }`
 * from a link's payload, or null when it does not read. */
export async function readLink(text) {
  try {
    const json = new TextDecoder().decode(await pipe(unb64url(text), new DecompressionStream("deflate-raw")));
    const p = JSON.parse(json);
    if (p.v !== VERSION || !str(p.r) || !str(p.id) || !str(p.b) || !Number.isFinite(p.s) || !Array.isArray(p.o)) return null;
    return {
      race: p.r,
      id: p.id,
      name: str(p.n, NAME_MAX) || "?",
      boat: p.b,
      gear: Array.isArray(p.g) ? p.g.filter((g) => str(g)) : [],
      startedAt: p.s,
      orders: p.o.map((o) => Array.isArray(o) && cleanOrder({ t: o[0], hdg: o[1] ?? undefined, sail: o[2] ?? undefined })).filter(Boolean),
      sharedAt: Number.isFinite(p.u) ? p.u : 0,
    };
  } catch {
    return null;
  }
}

/** The friends of a race, by attempt id. */
export function loadFriends(raceId) {
  try {
    const all = JSON.parse(localStorage.getItem(key(raceId)) ?? "{}");
    return all && typeof all === "object" ? all : {};
  } catch {
    return {};
  }
}

function save(raceId, all) {
  try {
    localStorage.setItem(key(raceId), JSON.stringify(all));
  } catch {
    /* storage blocked: kept for this visit only */
  }
}

/** Adds or updates a friend; an older link than the one kept changes
 * nothing. Returns "added" | "updated" | "older". */
export function keepFriend(f) {
  const all = loadFriends(f.race);
  const had = all[f.id];
  if (had && had.sharedAt > f.sharedAt) return "older";
  all[f.id] = f;
  save(f.race, all);
  return had ? "updated" : "added";
}

export function dropFriend(raceId, id) {
  const all = loadFriends(raceId);
  delete all[id];
  save(raceId, all);
}

export function loadName() {
  try {
    return localStorage.getItem(NAME_KEY) ?? "";
  } catch {
    return "";
  }
}

export function saveName(name) {
  try {
    localStorage.setItem(NAME_KEY, name.slice(0, NAME_MAX));
  } catch {
    /* storage blocked */
  }
}

export { NAME_MAX };
