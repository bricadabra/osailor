/**
 * Milestones and the workshop's unlocks, kept in this browser.
 *
 * A race sets its milestones (`milestones` in race.json and the catalog): a
 * reference time per boat (tools/reference.mjs: an isochrone router knowing
 * all the weather) and levels — finishing, then finishing within `factor` ×
 * the reference. Each level reached on a race with a boat is earned once for
 * that race and that boat, and is worth one token: progress goes across the
 * races and up the fleet. Tokens unlock items of the workshop: a boat
 * (`<boat>`, BOAT_COST tokens) or a piece of its gear (`<boat>/<gear>`, one
 * token). The boats the races sail by default are open from the start.
 *
 * Races are not bought: a race with `unlock: { finishes: n }` opens once n
 * finishes are earned (any race, any boat) — experience, not prowess, and
 * the tokens stay for the fleet.
 *
 * `{ earned: { "<race>/<boat>": [level id…] }, unlocked: [item…] }` under
 * `osailor.progress`.
 */

const KEY = "osailor.progress";
const BOAT_COST = 2;

/** Tokens an item costs: a boat more than a piece of gear. */
export const cost = (item) => (item.includes("/") ? 1 : BOAT_COST);

export function loadProgress() {
  try {
    const p = JSON.parse(localStorage.getItem(KEY) ?? "null");
    return {
      earned: p?.earned && typeof p.earned === "object" ? p.earned : {},
      unlocked: Array.isArray(p?.unlocked) ? p.unlocked : [],
    };
  } catch {
    return { earned: {}, unlocked: [] };
  }
}

function save(p) {
  try {
    localStorage.setItem(KEY, JSON.stringify(p));
  } catch {
    /* storage blocked: kept for this visit only */
  }
}

/** The levels of `milestones` a finish in `ms` with `boatId` reaches. */
export function reached(milestones, boatId, ms) {
  const ref = milestones?.reference_h?.[boatId];
  return (milestones?.levels ?? [])
    .filter((l) => l.factor == null || (ref != null && ms <= l.factor * ref * 3600e3))
    .map((l) => l.id);
}

/** The level's target time (ms) for this boat, or null (none, or no reference). */
export function target(milestones, level, boatId) {
  const ref = milestones?.reference_h?.[boatId];
  return level.factor == null || ref == null ? null : level.factor * ref * 3600e3;
}

/** The levels earned on a race with a boat. */
export const earnedWith = (p, raceId, boatId) => p.earned[`${raceId}/${boatId}`] ?? [];

/** Records the levels reached on a race with a boat; returns those new. */
export function award(raceId, boatId, ids) {
  const p = loadProgress();
  const had = earnedWith(p, raceId, boatId);
  const fresh = ids.filter((id) => !had.includes(id));
  if (fresh.length) {
    p.earned[`${raceId}/${boatId}`] = [...had, ...fresh];
    save(p);
  }
  return fresh;
}

/** Tokens left: levels earned, less what the unlocked items cost. */
export const tokens = (p) =>
  Object.values(p.earned).reduce((n, l) => n + l.length, 0) - p.unlocked.reduce((n, item) => n + cost(item), 0);

/** Open: a race's default boat, or unlocked. `free`: the default boats. */
export const isOpen = (p, item, free) => free.includes(item) || p.unlocked.includes(item);

/** Spends tokens on `item`; false when too few are left or it is open already. */
export function unlock(item) {
  const p = loadProgress();
  if (tokens(p) < cost(item) || p.unlocked.includes(item)) return false;
  p.unlocked.push(item);
  save(p);
  return true;
}

/** Finishes earned, every race and boat together. */
export const finishes = (p) => Object.values(p.earned).filter((l) => l.includes("finish")).length;

/** Finishes still needed to open a race (0: open). */
export const finishesToGo = (p, race) => Math.max(0, (race.unlock?.finishes ?? 0) - finishes(p));

/** The gear ids of `boat` open in this browser. */
export const openGear = (p, boat) => (boat.gear ?? []).map((g) => g.id).filter((id) => p.unlocked.includes(`${boat.id}/${id}`));
