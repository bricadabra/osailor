/**
 * The reference time of a race, per boat: what a good routing makes of it,
 * the yardstick of the milestones (src/progress.js). An isochrone router on
 * the game's own simulation (src/sim.js), with every weather day known — more
 * than a player sees, so a player well placed comes within a few percent.
 * Bare boats: the gear is what makes the milestones easier to reach.
 *
 *   node tools/reference.mjs <race id> [boat id…]   (reads .cdn-local)
 *
 * Prints `{ "<boat>": hours }`, to put in the race definition of
 * osailor-data as `milestones.reference_h`.
 */

import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { createWind } from "../src/wind.js";
import { createLand } from "../src/land.js";
import { createZones } from "../src/zones.js";
import { simulate } from "../src/sim.js";
import { bestSail } from "../src/polar.js";
import { bearing, distNm, twaOf } from "../src/geo.js";

const CDN = new URL("../.cdn-local/", import.meta.url);
const H = 3600e3;
const HDG_STEP = 5; // headings tried from each node
const SECTORS = 240; // nodes kept per isochrone, one per bearing sector from the start

const json = (f) => JSON.parse(readFileSync(new URL(f, CDN)));
const bytes = (f) => readFileSync(new URL(f, CDN));

const [raceId, ...ids] = process.argv.slice(2);
if (!raceId) throw new Error("usage: node tools/reference.mjs <race id> [boat id…]");
const catalog = json("catalog.json");
const race = json(catalog.races.find((r) => r.id === raceId).file);
// One isochrone: 2 h on an ocean race, finer on a short one (½ h at least).
const STEP = Math.min(2 * H, Math.max(H / 2, (race.weather.days * 24 * H) / 120));
const field = (meta) => {
  const f = createWind(meta);
  meta.files.forEach((file, d) => f.add(d, bytes(file)));
  return f;
};
const world = {
  race,
  wind: field(race.wind),
  waves: race.waves ? field(race.waves) : null,
  zoneAt: createZones(race.zones),
  isLand: createLand(race.land, gunzipSync(bytes(race.land.file))),
};

/** The fastest time to the finish, in hours, or null. */
function route(boat) {
  const at = (from, hdg) => {
    const s = from.state;
    const sail = s.tws == null ? s.sail : bestSail(boat, twaOf(hdg, s.twd), s.tws).id;
    const r = simulate({ ...world, boat, from: s, orders: [{ t: s.t, hdg, sail }], until: s.t + STEP });
    return r.end;
  };
  const start = simulate({ ...world, boat, orders: [], until: 0 }).end;
  let front = [{ state: start }];
  let best = null;
  while (front.length) {
    const sectors = new Map();
    for (const node of front)
      for (let hdg = 0; hdg < 360; hdg += HDG_STEP) {
        const end = at(node, hdg);
        if (end.status === "finished") best = Math.min(best ?? Infinity, end.finishedAt);
        if (end.status !== "sailing") continue;
        const k = Math.floor((bearing(race.start, end) / 360) * SECTORS);
        const d = distNm(end, race.finish);
        if (!sectors.has(k) || d < sectors.get(k).d) sectors.set(k, { state: end, d });
      }
    // Nothing that has not finished by the time the best did can beat it.
    front = best == null ? [...sectors.values()] : [];
  }
  return best == null ? null : Math.round((best / H) * 10) / 10;
}

const out = {};
for (const id of ids.length ? ids : catalog.boats) {
  const t0 = performance.now();
  out[id] = route(json(`boats/${id}.json`));
  console.error(`${id}: ${out[id]} h (${((performance.now() - t0) / 1000).toFixed(0)} s)`);
}
console.log(JSON.stringify(out));
