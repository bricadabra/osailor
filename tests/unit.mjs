/**
 * The pure modules: geometry, polar and gear, sea state, wind and waves,
 * land, exclusion zones, simulation, order rules, milestones, share links. No
 * network, no browser, a synthetic race.
 *
 *   pnpm test
 */

import test from "node:test";
import assert from "node:assert/strict";

import { signed, fromUV, twaOf, distNm, move, bearing } from "../src/geo.js";
import { speed, bestSail, seaFactor, SEA_MAX, equip } from "../src/polar.js";
import { reached, tokens, isOpen, finishes, finishesToGo } from "../src/progress.js";
import { shareLink, readLink, JOIN } from "../src/share.js";
import { createZones } from "../src/zones.js";
import { createWind } from "../src/wind.js";
import { createLand } from "../src/land.js";
import { simulate, stateAt } from "../src/sim.js";
import { give, cancel, scheduled, HORIZON_MS } from "../src/orders.js";

const H = 3600e3;

// A boat whose every sail does 10 kn from 40° to 180°, nothing closer.
const boat = {
  tws: [0, 10, 40],
  twa: [0, 39, 40, 180],
  penalties: { factor: 0.5, tack_min: 6, gybe_min: 6, sail_min: 10 },
  sails: ["jib", "spi"].map((id) => ({
    id,
    bsp: [[0, 0, 0], [0, 0, 0], [0, id === "jib" ? 10 : 8, 10], [0, 10, 10]],
  })),
};

// Two days at 3-hour steps, 1° grid.
const GRID = { lon0: -10, lat0: 50, d: 1, nx: 11, ny: 11, step_h: 3, per_day: 8, steps: 16, days: 2, from: "2020-01-01T00:00:00Z" };

// 15 kn from the north everywhere.
function northerly() {
  const wind = createWind({ ...GRID, scale: 0.5 });
  for (const day of [0, 1]) {
    const b = new Int8Array(8 * 2 * 121);
    for (let s = 0; s < 8; s++) b.fill(-30, (s * 2 + 1) * 121, (s * 2 + 2) * 121); // v = -15 kn
    wind.add(day, b);
  }
  return wind;
}

const race = { start: { lon: -5, lat: 45 }, finish: { lon: -5, lat: 47, radius_nm: 1 } };
const sea = () => false;

test("geo: angles, wind, distances", () => {
  assert.equal(signed(270), -90);
  assert.deepEqual(fromUV(0, -15), { tws: 15, twd: 0 });
  assert.equal(twaOf(90, 0), -90);
  assert.equal(twaOf(270, 0), 90);
  assert.ok(Math.abs(distNm({ lon: 0, lat: 0 }, { lon: 0, lat: 1 }) - 60) < 0.1);
  const p = move({ lon: 0, lat: 45 }, 90, 60);
  assert.ok(Math.abs(distNm({ lon: 0, lat: 45 }, p) - 60) < 0.2);
  assert.equal(Math.round(bearing({ lon: 0, lat: 0 }, { lon: 0, lat: 1 })), 0);
});

test("polar: interpolation and best sail", () => {
  assert.equal(speed(boat, "jib", 90, 10), 10);
  assert.equal(speed(boat, "jib", -90, 25), 10);
  assert.equal(speed(boat, "jib", 20, 10), 0);
  assert.deepEqual(bestSail(boat, 40, 10), { id: "jib", bsp: 10 });
});

test("wind: interpolation, window and missing days", () => {
  const wind = northerly();
  assert.deepEqual(wind.at(wind.from + 1.5 * H, -5.5, 45.5), { u: 0, v: -15 });
  assert.equal(wind.at(wind.from - 1, -5, 45), null);
  assert.equal(wind.at(wind.end + 1, -5, 45), null);
  assert.equal(wind.at(wind.from, -20, 45), null);
  assert.equal(wind.dayOf(wind.from + 30 * H), 1);
});

test("land: bit order and the box", () => {
  // 2 × 2 cells of 1°, north-east cell land.
  const isLand = createLand({ lon0: 0, lat0: 2, res: 1, nx: 2, ny: 2 }, new Uint8Array([0b01000000]));
  assert.equal(isLand(1.5, 1.5), true);
  assert.equal(isLand(0.5, 1.5), false);
  assert.equal(isLand(0.5, 0.5), false);
  assert.equal(isLand(5, 5), true);
});

test("sim: a beam reach runs at polar speed", () => {
  const wind = northerly();
  const r = simulate({ race, boat, wind, isLand: sea, orders: [{ t: 0, hdg: 90 }], until: 2 * H });
  assert.ok(Math.abs(distNm(race.start, r.end) - 20) < 0.1);
  assert.equal(r.end.status, "sailing");
  assert.equal(r.end.twa, -90);
});

test("sim: deterministic, and read back at any time", () => {
  const wind = northerly();
  const orders = [{ t: 0, hdg: 60 }, { t: 1.3 * H, hdg: 300 }, { t: 2 * H, sail: "spi" }];
  const a = simulate({ race, boat, wind, isLand: sea, orders, until: 5 * H });
  const b = simulate({ race, boat, wind, isLand: sea, orders, until: 9 * H });
  assert.deepEqual(stateAt(b, 5 * H), a.end);
  const mid = stateAt(a, 1.5 * H);
  assert.equal(mid.hdg, 300);
  assert.equal(mid.t, 1.5 * H);
});

test("sim: a tack costs time", () => {
  const wind = northerly();
  const straight = simulate({ race, boat, wind, isLand: sea, orders: [{ t: 0, hdg: 45 }], until: 2 * H });
  const tacked = simulate({ race, boat, wind, isLand: sea, orders: [{ t: 0, hdg: 45 }, { t: H, hdg: 315 }], until: 2 * H });
  // 6 min at half speed = 0.5 nm less sailed.
  const sailed = (r) => r.track.reduce((d, p, i) => (i ? d + distNm(r.track[i - 1], p) : 0), 0);
  assert.ok(Math.abs(sailed(straight) - sailed(tacked) - 0.5) < 0.05);
});

test("sim: aground on land until a new heading", () => {
  const wind = northerly();
  const wall = (lon) => lon > -4.8;
  const g = simulate({ race, boat, wind, isLand: wall, orders: [{ t: 0, hdg: 90 }], until: 3 * H });
  assert.equal(g.end.status, "aground");
  assert.ok(g.end.lon <= -4.8 && g.end.lon > -4.82);
  const freed = simulate({ race, boat, wind, isLand: wall, orders: [{ t: 0, hdg: 90 }, { t: 2 * H, hdg: 270 }], until: 3 * H });
  assert.equal(freed.end.status, "sailing");
});

test("zones: inside, outside, stop and resume", () => {
  const zoneAt = createZones([{ id: "tss", polygon: [[-4.8, 44], [-4.6, 44], [-4.6, 46], [-4.8, 46], [-4.8, 44]] }]);
  assert.equal(zoneAt(-4.7, 45)?.id, "tss");
  assert.equal(zoneAt(-4.9, 45), null);
  assert.equal(createZones()(-4.7, 45), null);
  const wind = northerly();
  const z = simulate({ race, boat, wind, isLand: sea, zoneAt, orders: [{ t: 0, hdg: 90 }], until: 3 * H });
  assert.equal(z.end.status, "zone");
  assert.equal(z.end.zone, "tss");
  assert.ok(z.end.lon <= -4.8 && z.end.lon > -4.82);
  const out = simulate({ race, boat, wind, isLand: sea, zoneAt, orders: [{ t: 0, hdg: 90 }, { t: 2 * H, hdg: 270 }], until: 3 * H });
  assert.equal(out.end.status, "sailing");
  assert.equal(out.end.zone, null);
});

test("sea: no loss in small waves, most into them, capped", () => {
  assert.equal(seaFactor(1.5, 0), 1);
  assert.ok(Math.abs(seaFactor(5, 0) - (1 - 0.05 * 3.5)) < 1e-9);
  assert.ok(seaFactor(5, 180) > seaFactor(5, 90) && seaFactor(5, 90) > seaFactor(5, 0));
  assert.equal(seaFactor(20, 0), 1 - SEA_MAX);
});

test("sim: waves from the north slow a beam reach", () => {
  const wind = northerly();
  // 5 m waves from the north: they run south, v = -5 m at 0.1 m a unit.
  const waves = createWind({ ...GRID, scale: 0.1 });
  for (const day of [0, 1]) {
    const b = new Int8Array(8 * 2 * 121);
    for (let s = 0; s < 8; s++) b.fill(-50, (s * 2 + 1) * 121, (s * 2 + 2) * 121);
    waves.add(day, b);
  }
  const r = simulate({ race, boat, wind, isLand: sea, waves, orders: [{ t: 0, hdg: 90 }], until: 2 * H });
  assert.ok(Math.abs(r.end.hs - 5) < 1e-9);
  assert.ok(Math.abs(r.end.sea - seaFactor(5, -90)) < 1e-9);
  assert.ok(Math.abs(distNm(race.start, r.end) - 20 * seaFactor(5, 90)) < 0.1);
});

test("sim: reaching the finish", () => {
  const wind = northerly();
  const r = { start: { lon: -5, lat: 45 }, finish: { lon: -3, lat: 45, radius_nm: 2 } };
  const f = simulate({ race: r, boat, wind, isLand: sea, orders: [{ t: 0, hdg: 90 }], until: 20 * H });
  assert.equal(f.end.status, "finished");
  // 85 nm east at 45°N less the 2 nm circle, at 10 kn.
  assert.ok(Math.abs(f.end.finishedAt / H - (distNm(r.start, r.finish) - 2) / 10) < 0.06);
  // Head to wind, going nowhere until the weather window closes.
  const c = simulate({ race: r, boat, wind, isLand: sea, orders: [{ t: 0, hdg: 0 }], until: 100 * H });
  assert.equal(c.end.status, "closed");
});

test("orders: now, scheduled, at most 3, within 12 h", () => {
  const now = 5 * H;
  let o = give([], { t: 0, hdg: 10 }, now).orders;
  assert.equal(o[0].t, now);
  for (const k of [1, 2, 3]) o = give(o, { t: now + k * H, hdg: k }, now).orders;
  assert.equal(scheduled(o, now).length, 3);
  assert.deepEqual(give(o, { t: now + 4 * H, hdg: 4 }, now), { error: "full" });
  assert.deepEqual(give([], { t: now + HORIZON_MS + 1, hdg: 4 }, now), { error: "horizon" });
  assert.equal(cancel(o, o[0], now), o, "the past stays");
  assert.equal(cancel(o, o[1], now).length, 3);
});

test("gear: a sail joins the others, a boost lifts every sail", () => {
  const gain = boat.twa.map(() => boat.tws.map(() => 1.1));
  const g = { ...boat, gear: [{ id: "big", kind: "sail", bsp: boat.sails[0].bsp.map((r) => r.map((v) => v * 2)) }, { id: "foils", kind: "boost", gain }] };
  assert.equal(equip(g, []).sails.length, 2);
  const all = equip(g, ["big", "foils"]);
  assert.deepEqual(all.sails.map((s) => s.id), ["jib", "spi", "big"]);
  assert.ok(Math.abs(speed(all, "jib", 90, 10) - 11) < 1e-9);
  assert.equal(bestSail(all, 90, 10).id, "big");
});

test("milestones: levels by time against the boat's reference", () => {
  const ms = { reference_h: { b: 100 }, levels: [{ id: "finish" }, { id: "sailor", factor: 1.2 }, { id: "top", factor: 1.08 }] };
  assert.deepEqual(reached(ms, "b", 130 * H), ["finish"]);
  assert.deepEqual(reached(ms, "b", 110 * H), ["finish", "sailor"]);
  assert.deepEqual(reached(ms, "b", 108 * H), ["finish", "sailor", "top"]);
  assert.deepEqual(reached(ms, "other", 50 * H), ["finish"], "no reference, finishing only");
  const p = { earned: { r1: ["finish", "sailor"], r2: ["finish"] }, unlocked: ["tri50"] };
  assert.equal(tokens(p), 1, "3 earned, a boat costs 2");
  assert.ok(isOpen(p, "monohull60", ["monohull60"]) && isOpen(p, "tri50", []) && !isOpen(p, "tri32m", []));
  // Races open with finishes, any race, any boat.
  const q = { earned: { "r1/a": ["finish", "sailor"], "r1/b": ["finish"], "r2/a": [] }, unlocked: [] };
  assert.equal(finishes(q), 2);
  assert.equal(finishesToGo(q, { unlock: { finishes: 3 } }), 1);
  assert.equal(finishesToGo(q, {}), 0);
});

test("share: a link carries the attempt and reads back", async () => {
  const attempt = { id: "abc123", boat: "tri50", gear: ["foils"], startedAt: 1.7e12, orders: [{ t: 0, hdg: 320, sail: "jib" }, { t: 3 * H, hdg: 250 }] };
  const url = await shareLink("https://x.test/osailor/", { id: "r1" }, attempt, "Ana");
  assert.ok(url.endsWith("#r1"));
  const f = await readLink(new URL(url).searchParams.get(JOIN));
  assert.equal(f.race, "r1");
  assert.equal(f.name, "Ana");
  assert.deepEqual([f.id, f.boat, f.gear, f.startedAt], ["abc123", "tri50", ["foils"], 1.7e12]);
  assert.deepEqual(f.orders, attempt.orders);
  assert.equal(await readLink("not-a-link"), null);
});
