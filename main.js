/**
 * osailor — wiring. The empty hash is the home page (src/home.js); `#<race
 * id>` opens a race: loads it, keeps the attempt (start time + orders),
 * and every tick replays the boat from the start (src/sim.js) up to now and
 * on to the forecast limit: the wake behind, the projected route ahead. The
 * compass gives headings, now or scheduled (src/orders.js rules). Friends'
 * races, received as links (src/share.js), are replayed the same way and
 * shown on the chart, started or not.
 */

import "./app.css";
import { fetchJson, fetchBytes, cdnUrl } from "./src/data.js";
import { createWind } from "./src/wind.js";
import { createLand } from "./src/land.js";
import { createZones } from "./src/zones.js";
import { simulate, stateAt } from "./src/sim.js";
import { give, cancel, scheduled, MAX_SCHEDULED, HORIZON_MS } from "./src/orders.js";
import { speed, bestSail, seaFactor, equip } from "./src/polar.js";
import { twaOf, distNm, bearing, signed } from "./src/geo.js";
import { loadAttempt, saveAttempt, dropAttempt, saveRecord, newId } from "./src/store.js";
import { JOIN, shareLink, readLink, loadFriends, keepFriend, dropFriend, loadName, saveName } from "./src/share.js";
import { renderHome, WORKSHOP } from "./src/home.js";
import { loadProgress, reached, award, tokens, isOpen, openGear, finishesToGo } from "./src/progress.js";
import { createRoutePoints } from "./src/routepoints.js";
import { createMap } from "./src/map.js";
import { createCompass } from "./src/compass.js";
import { LOCK } from "./src/icons.js";
import { renderOverview } from "./src/overview.js";
import { gradient } from "./src/windscale.js";
import { t, setLang, getLang, applyStatic, num, utc, duration } from "./src/i18n.js";

const $ = (id) => document.getElementById(id);
const H = 3600e3;
const TICK_MS = 2000;
// Redraw the wind field when the time shown moved this much.
const WIND_REDRAW_MS = 10 * 60e3;
// Time marks on the projected route: close ones, then every so often.
const TICKS_FIRST_H = [1, 2, 4];
const TICK_EVERY_H = 6;

// Faster clock for development only (?speed=600): the race is real time 1:1.
const SPEED = import.meta.env.DEV ? Number(new URLSearchParams(location.search).get("speed")) || 1 : 1;

let catalog, race, boat, wind, waves, zoneAt, land, attempt, cmap, compass, points;
let sim = null;
// Friends of this race: `{ f, boat }` (src/share.js), replayed on the chart.
let friends = [];
const FRIENDS_MS = 30e3;
let cur = null;
let previewH = 0;
let windShownAt = null;
let pendingHdg = null;
// A scheduled point being moved: `{ k, hdg, t, orders }`, the orders as
// they would be.
let moving = null;
// The schedule being edited, validated or cancelled as a whole: the orders
// as they will be (null: not editing) and their route.
let draft = null;
let draftSim = null;
const plan = () => draft ?? attempt.orders;
const planSim = () => (draft ? draftSim : sim);

const since = (startedAt) => Math.max(0, (Date.now() - startedAt) * SPEED);
const now = () => (attempt ? since(attempt.startedAt) : 0);
const previewMs = () => race.preview_hours * H;
const sailName = (id) => boat.sails.find((s) => s.id === id)?.name[getLang()] ?? id;
// Out of the harbour first: the race may give a heading, else the finish.
const initialHdg = () => race.start.hdg ?? Math.round(bearing(race.start, race.finish));
const deg = (a) => `${String(Math.round(a)).padStart(3, "0")}°`;

function toast(msg) {
  const el = $("toast");
  el.textContent = msg;
  el.style.opacity = "1";
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => (el.style.opacity = "0"), 2400);
}

// --- data ------------------------------------------------------------------

/** Every weather day (wind, and waves when the race has them) from the start
 * to the forecast limit, and to where the friends are: the simulation reads
 * them on the same days. */
async function ensureWind() {
  const last = wind.dayOf(wind.from + Math.max(now() + previewMs(), ...friends.map(({ f }) => since(f.startedAt))));
  const missing = [];
  for (let d = 0; d <= last; d++) if (!wind.has(d) || (waves && !waves.has(d))) missing.push(d);
  await Promise.all(
    missing.map(async (d) => {
      const [w, h] = await Promise.all([fetchBytes(race.wind.files[d]), waves && fetchBytes(race.waves.files[d])]);
      wind.add(d, w);
      if (waves) waves.add(d, h);
    }),
  );
  return missing.length > 0;
}

// Polars by boat id, fetched once.
const polars = {};
const fetchBoat = (id) => (polars[id] ??= fetchJson(`boats/${id}.json`));
// The boats the races sail by default: open without unlocking.
const freeBoats = () => catalog.races.map((r) => r.boat);

/** The boat sailing: its polar with the gear aboard. */
async function setBoat(id, gear) {
  boat = equip(await fetchBoat(id), gear);
}

async function load(entry) {
  race = await fetchJson(entry.file);
  let isLand, shape;
  [, isLand, shape] = await Promise.all([
    fetchBoat(race.boat),
    fetchBytes(race.land.file).then((bits) => createLand(race.land, bits)),
    fetchJson(race.land.shape),
  ]);
  land = { isLand, shape };
  wind = createWind(race.wind);
  waves = race.waves ? createWind(race.waves) : null;
  zoneAt = createZones(race.zones);
}

/** Offline: once the service worker (public/sw.js) controls the page, what
 * the page loaded before it took over and every file of `paths` go through
 * it, into its cache — the whole race, not only the days in sight. One at a
 * time, behind what the game itself fetches. */
function keepOffline(paths = []) {
  const sw = navigator.serviceWorker;
  if (!import.meta.env.PROD || !sw) return;
  const pull = async () => {
    const loaded = performance.getEntriesByType("resource").map((e) => e.name);
    const urls = [location.pathname, ...loaded, ...paths.map(cdnUrl)].map((u) => new URL(u, location.href).href);
    for (const u of new Set(urls)) if (u.startsWith(location.origin)) await fetch(u).catch(() => {});
  };
  if (sw.controller) pull();
  else sw.addEventListener("controllerchange", pull, { once: true });
}

// --- the boat ----------------------------------------------------------------

/** The race replayed with these orders up to `until`. */
const run = (orders, until) => simulate({ race, boat, wind, isLand: land.isLand, waves, zoneAt, orders, until });

function replay(extra) {
  const orders = extra ? give(attempt.orders, extra, now()).orders ?? attempt.orders : attempt.orders;
  return run(orders, now() + previewMs());
}

function routeOf(result, n) {
  const past = result.track.filter((p) => p.t <= n);
  const ahead = result.track.filter((p) => p.t > n);
  const here = stateAt(result, n);
  return { past: [...past, here], ahead: [here, ...ahead] };
}

/** The route of `result`, and the scheduled points of `orders` on it. */
function draw(result, orders = attempt.orders) {
  const n = now();
  const { past, ahead } = routeOf(result, n);
  cmap.drawRoute(past, ahead, ticksOf(result, n));
  // Keys follow the order of the points, so a point keeps its marker while moved.
  points.set(scheduled(orders, n).map((o, i) => ({ key: `o${i}`, n: i + 1, hdg: o.hdg, ...stateAt(result, o.t), label: when(o.t) })));
}

// --- friends -------------------------------------------------------------------

/** A friend replayed to their own now: `{ result, state }`. */
function friendRace({ f, boat: b }) {
  const result = simulate({ race, boat: b, wind, isLand: land.isLand, waves, zoneAt, orders: f.orders, until: since(f.startedAt) });
  return { result, state: result.end };
}

async function loadFriendBoats() {
  const list = Object.values(loadFriends(race.id));
  const loaded = await Promise.all(
    list.map((f) => fetchBoat(f.boat).then((b) => ({ f, boat: equip(b, f.gear) }), () => null)),
  );
  friends = loaded.filter(Boolean);
}

/** Friends where they are, and, when they are further on in their race
 * than I am in mine (a finished race, an earlier start), a ghost where they
 * were at my race time: ahead of it or behind it. */
function showFriends() {
  const mine = attempt ? now() : null;
  cmap.drawFriends(
    friends.map((fr) => {
      const { result, state } = friendRace(fr);
      const ghost = mine != null && mine < state.t ? { ...stateAt(result, mine), name: t("friends.ghost", { name: fr.f.name }) } : null;
      return { name: fr.f.name, wake: result.track.map((p) => [p.lon, p.lat]), lon: state.lon, lat: state.lat, ghost };
    }),
  );
}

function renderFriends() {
  const list = $("friendList");
  list.replaceChildren();
  if (!friends.length) list.innerHTML = `<li class="text-sm text-soft">${t("friends.empty")}</li>`;
  for (const fr of friends) {
    const { state } = friendRace(fr);
    const status =
      state.status === "finished"
        ? t("friends.finished", { time: duration(state.finishedAt) })
        : state.status === "nodata"
          ? t("friends.waiting")
          : t("friends.sailing", { time: duration(state.t), nm: num(Math.max(0, distNm(state, race.finish) - race.finish.radius_nm)) });
    const li = document.createElement("li");
    li.className = "flex items-center gap-2 rounded-lg bg-raised px-3 py-2 text-sm";
    li.innerHTML = `<span class="min-w-0 flex-1"><span class="block font-semibold"></span><span class="block text-xs text-soft tnum"></span></span>`;
    li.querySelector(".font-semibold").textContent = fr.f.name;
    li.querySelector(".text-xs").textContent = t("friends.status", { boat: fr.boat.name[getLang()], status });
    const show = document.createElement("button");
    show.className = "btn btn-sm";
    show.textContent = t("friends.show");
    show.addEventListener("click", () => {
      $("friends").close();
      cmap.focus(state, { top: 70, bottom: innerWidth < 768 ? $("dock").offsetHeight : 0, left: innerWidth < 768 ? 0 : 400 });
    });
    const del = document.createElement("button");
    del.className = "lang-btn";
    del.textContent = "✕";
    del.setAttribute("aria-label", t("friends.drop", { name: fr.f.name }));
    del.addEventListener("click", () => {
      dropFriend(race.id, fr.f.id);
      friends = friends.filter((x) => x !== fr);
      toast(t("friends.dropped", { name: fr.f.name }));
      renderFriends();
      showFriends();
    });
    li.append(show, del);
    list.append(li);
  }
  $("shareName").value = loadName();
  $("shareBtn").disabled = !attempt;
  $("shareBtn").title = attempt ? "" : t("friends.notStarted");
  $("shareLink").hidden = true;
}

async function share() {
  const name = $("shareName").value.trim();
  saveName(name);
  const url = await shareLink(location.origin + location.pathname, race, attempt, name);
  try {
    if (navigator.share) return await navigator.share({ title: `osailor · ${race.name[getLang()]}`, url });
    await navigator.clipboard.writeText(url);
    toast(t("friends.copied"));
  } catch (err) {
    if (err?.name === "AbortError") return;
    // No share sheet nor clipboard (plain http): the link to copy by hand.
    $("shareLink").value = url;
    $("shareLink").hidden = false;
    $("shareLink").select();
  }
}

/** A link opened with `?join=`: the friend is kept, the query dropped (the
 * race opens by its hash). Returns the message to show once loaded. */
async function receive() {
  const params = new URLSearchParams(location.search);
  const text = params.get(JOIN);
  if (!text) return null;
  const f = await readLink(text);
  params.delete(JOIN);
  const query = params.size ? `?${params}` : "";
  history.replaceState(null, "", `${location.pathname}${query}${f ? `#${encodeURIComponent(f.race)}` : location.hash}`);
  if (!f) return t("friends.bad");
  if (loadAttempt(f.race)?.id === f.id) return t("friends.own");
  return t(`friends.${keepFriend(f)}`, { name: f.name });
}

// --- the route points ----------------------------------------------------------

// A scheduled point is where the boat turns. Moved anywhere, it is aimed
// at: the leg before it (the heading given now for the first point) points
// to it, and the turn falls where that leg passes closest to it. The heading
// after it stays. Keys move it along the route in time.
const RAIL_STEP = 5 * 60e3;
const when = (at) => `+${duration(at - now())} · ${utc(wind.from + at, false)}`;
const pointIndex = (key) => Number(key.slice(1));
const nm2 = (a, b) => ((a.lon - b.lon) * Math.cos((b.lat * Math.PI) / 180)) ** 2 + (a.lat - b.lat) ** 2;

/** The neighbours of point k and the times it can take. */
function around(k) {
  const n = now();
  const list = scheduled(plan(), n);
  const prev = list[k - 1];
  const next = list[k + 1];
  return { n, order: list[k], prev, from: prev ? prev.t : n, until: Math.min(next ? next.t - RAIL_STEP : Infinity, n + HORIZON_MS) };
}

/** Point k moved to `place`: the leg before aimed at it. */
function aim(k, place) {
  const { n, order, prev, from, until } = around(k);
  const start = stateAt(planSim(), from);
  const hdg = Math.round((bearing(start, place) + 360) % 360);
  let orders = plan().filter((o) => o !== order).map((o) => (o === prev ? { ...o, hdg } : o));
  if (!prev) orders = give(orders, { t: n, hdg }, n).orders;
  const r = run(orders, until);
  let best = null;
  for (let at = from + RAIL_STEP; at <= Math.min(until, r.end.t); at += RAIL_STEP) {
    const d = nm2(stateAt(r, at), place);
    if (!best || d < best.d) best = { d, at };
  }
  if (!best) return null;
  return { k, hdg, t: best.at, orders: [...orders, { ...order, t: best.at }].sort((a, b) => a.t - b.t) };
}

/** Point k moved `step` route samples in time, its heading kept. */
function shift(k, step) {
  const { order, from, until } = around(k);
  const at = Math.max(from + RAIL_STEP, Math.min(until, order.t + step * RAIL_STEP));
  return { k, hdg: null, t: at, orders: plan().map((o) => (o === order ? { ...o, t: at } : o)) };
}

const pointHandlers = {
  move(key, to) {
    const m = to.step != null ? shift(pointIndex(key), to.step) : aim(pointIndex(key), { lon: to.lngLat.lng, lat: to.lngLat.lat });
    if (!m) return null;
    moving = m;
    const result = run(m.orders, now() + previewMs());
    cancelAnimationFrame(pointHandlers.raf);
    pointHandlers.raf = requestAnimationFrame(() => moving && draw(result, moving.orders));
    const label = m.hdg == null ? when(m.t) : `${deg(m.hdg)} · ${when(m.t)}`;
    return { ...stateAt(result, m.t), label };
  },
  end() {
    if (!moving) return;
    const { orders } = moving;
    moving = null;
    edit(orders);
  },
  remove(key) {
    const order = around(pointIndex(key)).order;
    if (order) edit(cancel(plan(), order, now()));
  },
};

/** The schedule as edited so far; nothing is given until it is validated. */
function edit(orders) {
  draft = orders;
  draftSim = run(orders, now() + previewMs());
  tick();
}

/** Validation: the edited schedule becomes the orders. A heading given now
 * while editing, or a turn whose time went by meanwhile, counts from now:
 * the past is never rewritten. */
function validateProgram() {
  const n = now();
  const had = new Set(attempt.orders);
  const kept = attempt.orders.filter((o) => o.t <= n && !draft.includes(o));
  attempt.orders = [...kept, ...draft.map((o) => (had.has(o) || o.t > n ? o : { ...o, t: n }))].sort((a, b) => a.t - b.t);
  saveAttempt(race.id, attempt);
  draft = null;
  toast(t("toast.programmed", { n: scheduled(attempt.orders, n).length }));
  tick();
}

function cancelProgram() {
  draft = null;
  tick();
}

/** A new point at `at` (default: an hour after the last one), holding the
 * heading the boat has there: to move where the turn should be. */
function addPoint(at) {
  const n = now();
  const list = scheduled(attempt.orders, n);
  at ??= Math.min((list.at(-1)?.t ?? n) + H, n + HORIZON_MS);
  at = n + Math.max(1, Math.round((at - n) / RAIL_STEP)) * RAIL_STEP;
  const r = give(plan(), { t: at, hdg: stateAt(planSim(), at).hdg }, n);
  if (r.error) return toast(r.error === "full" ? t("error.full", { n: MAX_SCHEDULED }) : t("error.horizon", { h: HORIZON_MS / H }));
  edit(r.orders);
}

/** A tap on the projected route adds a point there. */
function onRouteTap(ev) {
  if (!attempt || pendingHdg != null || moving) return;
  const { x, y } = ev.point;
  if (!cmap.map.queryRenderedFeatures([[x - 10, y - 10], [x + 10, y + 10]], { layers: ["route"] }).length) return;
  const n = now();
  const place = { lon: ev.lngLat.lng, lat: ev.lngLat.lat };
  let best = null;
  for (let at = n + RAIL_STEP; at <= Math.min(n + HORIZON_MS, planSim().end.t); at += RAIL_STEP) {
    const d = nm2(stateAt(planSim(), at), place);
    if (!best || d < best.d) best = { d, at };
  }
  if (best) addPoint(best.at);
}

const pointLabels = {
  point: (p) => t("point.label", { hdg: p.hdg, when: p.label }),
  remove: (p) => t("point.remove", { hdg: p.hdg, when: p.label }),
};

/** Time marks on the projected route: +1, +2, +4, +6, +12 h… and the finish
 * if in reach. */
function ticksOf(result, n) {
  const { end } = result;
  const hours = [...TICKS_FIRST_H];
  for (let h = TICK_EVERY_H; n + h * H < end.t; h += TICK_EVERY_H) hours.push(h);
  const ticks = [];
  for (const h of hours) {
    if (n + h * H >= end.t) continue;
    const s = stateAt(result, n + h * H);
    // None while aground: they would pile up on one spot.
    if (s.status === "sailing") ticks.push({ ...s, label: `+${h} h`, major: h % TICK_EVERY_H === 0 });
  }
  if (end.status === "finished" && end.finishedAt > n)
    ticks.push({ ...end, label: t("route.eta", { in: duration(end.finishedAt - n) }), major: true });
  return ticks;
}

function tick() {
  if (!attempt) return;
  const n = now();
  ensureWind().then((added) => added && tick(), () => {});
  sim = replay();
  cur = stateAt(sim, n);
  if (cur.status === "finished" && attempt.finishedAt == null) {
    attempt.finishedAt = cur.finishedAt;
    saveAttempt(race.id, attempt);
    const record = saveRecord(race.id, cur.finishedAt);
    const fresh = award(race.id, boat.id, reached(race.milestones, boat.id, cur.finishedAt));
    toast(
      fresh.length
        ? t("toast.milestones", { levels: fresh.map((id) => t(`milestone.${id}`)).join(", "), n: tokens(loadProgress()) })
        : record
          ? t("toast.record")
          : t("status.finished", { time: duration(cur.finishedAt) }),
    );
  }

  cmap.placeBoat(cur);
  if (draft) draftSim = run(draft, n + previewMs());
  if (pendingHdg == null && !moving) draw(planSim(), plan());
  compass.update(cur);
  showStats();
  showClock(n);
  showStatus(n);
  showWind(n);
  $("programBtn").textContent = t("tool.program", { n: scheduled(plan(), n).length, max: MAX_SCHEDULED });
  // Editing the schedule: its bar instead of the tools, until validated.
  $("programBar").hidden = !draft;
  $("tools").hidden = Boolean(draft) || pendingHdg != null;
  if (draft) $("programBarInfo").textContent = t("program.editing", { n: scheduled(draft, n).length, max: MAX_SCHEDULED });
  if ($("overview").open) renderOverview($("overviewBody"), { boat, race, state: cur, now: n });
}

// --- the console ---------------------------------------------------------------

function showStats() {
  const ok = cur.tws != null;
  $("sHdg").textContent = deg(cur.hdg);
  $("sTwa").textContent = ok ? `${num(Math.abs(cur.twa))}°${cur.twa >= 0 ? "▸" : "◂"}` : "–";
  $("sTwa").title = ok ? (cur.twa >= 0 ? t("side.stbd") : t("side.port")) : "";
  $("sBsp").textContent = `${num(cur.bsp, 1)}`;
  $("sTws").textContent = ok ? `${num(cur.tws)}` : "–";
}

function showClock(n) {
  $("clock").hidden = false;
  $("headTools").classList.remove("ml-auto");
  const elapsed = cur.status === "finished" ? cur.finishedAt : Math.min(n, wind.end - wind.from);
  $("elapsed").textContent = duration(elapsed);
  $("toGo").textContent = t("clock.toGo", { nm: num(Math.max(0, distNm(cur, race.finish) - race.finish.radius_nm)) });
}

function showStatus() {
  const el = $("status");
  const msg = {
    aground: t("status.aground"),
    zone: t("status.zone", { zone: race.zones?.find((z) => z.id === cur.zone)?.name[getLang()] ?? "" }),
    finished: t("status.finished", { time: duration(cur.finishedAt) }),
    closed: t("status.closed"),
    nodata: t("status.nodata"),
  }[cur.status];
  el.hidden = !msg;
  if (msg) el.textContent = msg;
}

// The field in colour: the wind, or the waves (metres × WAVE_K on the
// wind's scale: 10 m reads as the top of it).
const WAVE_K = 5;
let showWaves = false;
const drawField = (scenario) => cmap.drawWind(wind, scenario, race.wind, showWaves ? { field: waves, k: WAVE_K } : undefined);

function setField(waved) {
  showWaves = waved;
  $("fieldWind").setAttribute("aria-pressed", String(!waved));
  $("fieldWaves").setAttribute("aria-pressed", String(waved));
  $("legendTitle").textContent = t(waved ? "weather.legendWaves" : "weather.legend");
  const ticks = waved ? [0, 2, 4, 6, 8, 10] : [0, 10, 20, 30, 40, 50];
  $("legendTicks").replaceChildren(...ticks.map((v) => Object.assign(document.createElement("span"), { textContent: v })));
  windShownAt = null;
  if (attempt) tick();
  else drawField(wind.from);
}

function showWind(n) {
  const at = n + previewH * H;
  const scenario = wind.from + at;
  if (windShownAt == null || Math.abs(at - windShownAt) >= WIND_REDRAW_MS) {
    if (wind.at(scenario, race.start.lon, race.start.lat)) {
      drawField(scenario);
      windShownAt = at;
    }
  }
  $("previewLabel").textContent = previewH
    ? t("weather.at", { h: `+${previewH} h`, time: utc(scenario) })
    : t("weather.now", { time: utc(scenario) });
  cmap.placeGhost(previewH > 0 && !$("preview").hidden ? stateAt(sim, at) : null);
}

// --- giving orders ---------------------------------------------------------------

function onTarget(hdg) {
  // One thing at a time: the schedule being edited first.
  if (draft) {
    compass.clear();
    return toast(t("program.finishFirst"));
  }
  pendingHdg = hdg;
  $("pending").hidden = false;
  $("tools").hidden = true;
  if (cur.tws != null) {
    const twa = twaOf(hdg, cur.twd);
    // The sea counts too: into the waves costs more than running before them.
    const sea = cur.hs == null ? 1 : seaFactor(cur.hs, signed(cur.hwd - hdg));
    const bsp = speed(boat, cur.sail, twa, cur.tws) * sea;
    const best = bestSail(boat, twa, cur.tws);
    const side = twa >= 0 ? t("side.stbd") : t("side.port");
    $("pendingInfo").textContent =
      `${deg(hdg)} · TWA ${num(Math.abs(twa))}° ${side} · ${num(bsp, 1)} ${t("unit.kn")}` +
      (best.id !== cur.sail ? ` (${sailName(best.id)} ${num(best.bsp * sea, 1)})` : "");
  }
  // The route as it would be: the whole point of turning the compass.
  cancelAnimationFrame(onTarget.raf);
  onTarget.raf = requestAnimationFrame(() => draw(replay({ t: now(), hdg })));
}

/** The large compass on a phone (app.css .dock-open); from md it always is. */
const wide = () => matchMedia("(min-width: 48rem)").matches;
const setDockOpen = (open) => $("dock").classList.toggle("dock-open", open);
/** Folded to its figures on a phone (app.css .dock-min). */
function setDockMin(min) {
  if (min) setDockOpen(false);
  $("dock").classList.toggle("dock-min", min);
  $("dockToggle").setAttribute("aria-expanded", String(!min));
}

function endPending() {
  setDockOpen(false);
  pendingHdg = null;
  compass.clear();
  $("pending").hidden = true;
  $("tools").hidden = false;
  tick();
}

function order(o, message) {
  const r = give(attempt.orders, o, now());
  if (r.error) {
    toast(r.error === "full" ? t("error.full", { n: MAX_SCHEDULED }) : t("error.horizon", { h: HORIZON_MS / H }));
    return false;
  }
  attempt.orders = r.orders;
  saveAttempt(race.id, attempt);
  toast(message);
  return true;
}

function commitNow(hdg) {
  order({ t: now(), hdg }, t("toast.ordered", { hdg }));
  endPending();
}

// --- dialogs -----------------------------------------------------------------------

function openSails() {
  const list = $("sailList");
  list.innerHTML = "";
  const best = cur.tws != null ? bestSail(boat, cur.twa, cur.tws).id : null;
  for (const s of boat.sails) {
    const v = cur.tws != null ? speed(boat, s.id, cur.twa, cur.tws) : null;
    const li = document.createElement("li");
    const b = document.createElement("button");
    b.className = "btn w-full justify-between";
    b.setAttribute("aria-pressed", String(s.id === cur.sail));
    const tags = [s.id === cur.sail && t("sail.current"), s.id === best && t("sail.best")].filter(Boolean).join(" · ");
    b.innerHTML = `<span>${sailName(s.id)}${tags ? ` <span class="text-xs font-normal text-soft">${tags}</span>` : ""}</span><span class="tnum">${v == null ? "–" : `${num(v, 1)} ${t("unit.kn")}`}</span>`;
    b.addEventListener("click", () => {
      if (s.id !== cur.sail) order({ t: now(), sail: s.id }, t("toast.sail", { sail: sailName(s.id) }));
      $("sails").close();
      tick();
    });
    li.append(b);
    list.append(li);
  }
  $("sailPenalty").textContent = t("sail.penalty", { min: boat.penalties.sail_min });
  $("sails").showModal();
}

function renderProgram() {
  const n = now();
  const list = $("programList");
  list.innerHTML = "";
  const items = scheduled(plan(), n);
  if (!items.length) list.innerHTML = `<li class="text-sm text-soft">${t("program.empty")}</li>`;
  items.forEach((o, i) => {
    const li = document.createElement("li");
    li.className = "flex items-center gap-3 rounded-lg bg-raised px-3 py-2 text-sm";
    li.innerHTML = `<span class="grid size-6 shrink-0 place-items-center rounded-full bg-primary text-xs font-bold text-on-primary">${i + 1}</span>
      <span class="flex-1 tnum">${t("program.item", { in: duration(o.t - n), time: utc(wind.from + o.t), hdg: o.hdg })}</span>`;
    const del = document.createElement("button");
    del.className = "lang-btn";
    del.textContent = "✕";
    del.setAttribute("aria-label", `${t("program.remove")} ${i + 1}`);
    del.addEventListener("click", () => {
      edit(cancel(plan(), o, now()));
      renderProgram();
    });
    li.append(del);
    list.append(li);
  });
  $("programRule").textContent = `${t("program.rule", { n: MAX_SCHEDULED, h: HORIZON_MS / H })} ${t("program.howto")}`;
  $("programAdd").disabled = items.length >= MAX_SCHEDULED;
}

// --- start ---------------------------------------------------------------------------

function showStart() {
  $("dock").hidden = true;
  $("startCard").hidden = false;
  $("raceName").textContent = race.name[getLang()];
  $("startWindow").textContent = t("start.window", {
    date: new Date(wind.from).toLocaleDateString(t("locale"), { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }),
  });
  $("startPreview").textContent = t("start.preview", { h: race.preview_hours, n: MAX_SCHEDULED, hmax: HORIZON_MS / H });
  showBoatChoice();
  // A locked race can be watched (friends, the course), not sailed.
  const toGo = finishesToGo(loadProgress(), race);
  $("startBtn").disabled = toGo > 0;
  $("startBtn").innerHTML = toGo ? `${LOCK} ${t("home.locked", { n: toGo })}` : t("start.go");
  cmap.placeBoat({ lon: race.start.lon, lat: race.start.lat, hdg: initialHdg() });
}

/** The gear aboard the boat sailing (equip() marks it with a kind). */
const aboard = () => [...boat.sails, ...boat.boosts].filter((g) => g.kind);

/** The open boats to choose from, and the gear aboard the one chosen. */
async function showBoatChoice() {
  const p = loadProgress();
  const open = await Promise.all(catalog.boats.filter((id) => isOpen(p, id, freeBoats())).map(fetchBoat));
  $("boatSel").replaceChildren(...open.map((b) => new Option(b.name[getLang()], b.id, false, b.id === boat.id)));
  $("boatChoice").hidden = open.length < 2;
  const gear = aboard();
  $("startGear").textContent = gear.length ? t("start.gear", { gear: gear.map((g) => g.name[getLang()]).join(", ") }) : "";
}

async function chooseBoat(id) {
  await setBoat(id, openGear(loadProgress(), await fetchBoat(id)));
  showStart();
}

async function begin() {
  // Boat and gear are frozen with the attempt: the replay never changes.
  attempt = attempt ?? {
    startedAt: Date.now(),
    id: newId(),
    boat: boat.id,
    gear: aboard().map((g) => g.id),
    orders: [{ t: 0, hdg: initialHdg(), sail: boat.sails[0].id }],
  };
  saveAttempt(race.id, attempt);
  $("startCard").hidden = true;
  $("dock").hidden = false;
  await ensureWind();
  tick();
  cmap.focus(cur, { top: 70, bottom: innerWidth < 768 ? $("dock").offsetHeight : 0, left: innerWidth < 768 ? 0 : 400 });
  setInterval(tick, TICK_MS);
}

const labelMap = () =>
  cmap.label({
    area: t("map.area"),
    start: t("map.start", { name: race.start.name }),
    finish: t("map.finish", { name: race.finish.name }),
    lang: getLang(),
  });

// --- boot ----------------------------------------------------------------------------

function bindStatic() {
  applyStatic();
  $("legendBar").style.background = gradient();
  $("langBtn").addEventListener("click", () => {
    setLang(getLang() === "fr" ? "en" : "fr");
    if (!cmap) return catalog && !race && home();
    labelMap();
    setField(showWaves);
    compass.setHint(t("compass.hint"));
    if (attempt) tick();
    else showStart();
  });
  document.querySelectorAll("dialog").forEach((d) => {
    d.querySelector("[data-close]")?.addEventListener("click", () => d.close());
    // A tap on the backdrop closes the sheet.
    d.addEventListener("click", (ev) => ev.target === d && d.close());
  });
  $("infosBtn").addEventListener("click", () => $("infos").showModal());
}

const hashId = () => decodeURIComponent(location.hash.slice(1));

/** The home page: the races of the catalog, or the workshop. */
async function home() {
  const list = await Promise.all(catalog.boats.map(fetchBoat));
  const boats = Object.fromEntries(list.map((b) => [b.id, b]));
  $("loading").hidden = true;
  $("legend").hidden = true;
  $("home").hidden = false;
  renderHome($("home"), { catalog, boats, free: freeBoats(), view: hashId(), onChange: home });
}

async function main() {
  bindStatic();
  // Home tabs redraw in place; opening or leaving a race starts afresh.
  addEventListener("hashchange", () => {
    const id = hashId();
    if (!race && catalog && (id === "" || id === WORKSHOP)) home();
    else location.reload();
  });
  let received = null;
  try {
    received = await receive();
    catalog = await fetchJson("catalog.json");
    const id = hashId();
    const entry = catalog.races.find((r) => r.id === id);
    if (!entry) {
      if (received) toast(received);
      await home();
      return keepOffline();
    }
    await load(entry);
  } catch (err) {
    console.error(err);
    $("loading").textContent = t("loadFailed");
    return;
  }
  $("loading").hidden = true;

  cmap = createMap($("map"), race, land);
  points = createRoutePoints(cmap.map, pointHandlers, pointLabels);
  labelMap();
  compass = createCompass($("compass"), {
    boat: () => boat,
    onTarget,
    onCommit: commitNow,
    onCancel: endPending,
    onTap: () => {
      if (!wide() && !$("dock").classList.contains("dock-open")) return setDockOpen(true);
      renderOverview($("overviewBody"), { boat, race, state: cur, now: now() });
      $("overview").showModal();
    },
  });
  compass.setHint(t("compass.hint"));

  $("pGo").addEventListener("click", () => pendingHdg != null && commitNow(pendingHdg));
  $("pCancel").addEventListener("click", endPending);
  $("dockToggle").addEventListener("click", () => setDockMin(!$("dock").classList.contains("dock-min")));
  // Folded, a tap on the figures unfolds it too.
  $("stats").addEventListener("click", () => $("dock").classList.contains("dock-min") && setDockMin(false));
  $("reduceBtn").addEventListener("click", () => (pendingHdg == null ? setDockOpen(false) : endPending()));
  $("programAdd").addEventListener("click", () => {
    $("program").close();
    addPoint();
  });
  cmap.map.on("click", onRouteTap);
  $("progCancel").addEventListener("click", cancelProgram);
  $("progValidate").addEventListener("click", validateProgram);
  $("sailBtn").addEventListener("click", openSails);
  $("programBtn").addEventListener("click", () => {
    renderProgram();
    $("program").showModal();
  });
  $("previewBtn").addEventListener("click", () => {
    const open = $("preview").hidden;
    $("preview").hidden = !open;
    $("previewBtn").setAttribute("aria-pressed", String(open));
    if (!open) previewH = 0;
    $("previewRange").value = String(previewH);
    windShownAt = null;
    tick();
  });
  $("previewRange").max = String(race.preview_hours);
  $("previewLimit").textContent = t("weather.limit", { h: race.preview_hours });
  $("previewRange").addEventListener("input", (ev) => {
    previewH = Number(ev.target.value);
    windShownAt = null;
    tick();
  });
  $("restartBtn").addEventListener("click", () => {
    if (!confirm(t("infos.restartConfirm"))) return;
    dropAttempt(race.id);
    location.reload();
  });
  $("startBtn").addEventListener("click", begin);
  $("fieldTabs").hidden = !waves;
  $("fieldWind").addEventListener("click", () => setField(false));
  $("fieldWaves").addEventListener("click", () => setField(true));
  $("friendsBtn").addEventListener("click", () => {
    renderFriends();
    $("friends").showModal();
  });
  $("shareBtn").addEventListener("click", share);
  $("boatSel").addEventListener("change", (ev) => chooseBoat(ev.target.value));

  await cmap.ready;
  attempt = loadAttempt(race.id);
  const id = attempt?.boat ?? race.boat;
  await setBoat(id, attempt ? attempt.gear : openGear(loadProgress(), await fetchBoat(id)));
  await loadFriendBoats();
  $("friendsBtn").hidden = false;
  if (received) toast(received);
  // Friends move on their own, started or not: replayed every so often.
  const friendsTick = () => ensureWind().then(showFriends, () => {});
  friendsTick();
  setInterval(friendsTick, FRIENDS_MS);
  if (attempt) await begin();
  else {
    await ensureWind().catch(() => {});
    showStart();
    drawField(wind.from);
  }
  keepOffline([...race.wind.files, ...(race.waves?.files ?? [])]);
}

main();

if (import.meta.env.PROD && "serviceWorker" in navigator) {
  navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`).catch(() => {});
}
