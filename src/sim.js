/**
 * The boat, simulated. Deterministic: the position at any moment is a
 * function of the race, the boat, the frozen weather and the list of orders,
 * nothing else — so it is recomputed from the start whenever needed, and can
 * be replayed anywhere (a server checking a time, later).
 *
 * Time is in milliseconds since the start of the attempt; the weather is read
 * at the scenario time `wind.from + t` (real time 1:1).
 *
 * An order is `{ t, hdg?, sail? }`. Steps of STEP_MIN minutes, cut at every
 * order and end of penalty: the steps depend on the orders only, so the same
 * orders give the same result to the last bit.
 * The waves, when the race has them, take their share of the speed
 * (polar.js seaFactor), read like the wind.
 * Along a step the boat is checked every half mile for land and exclusion
 * zones (it stops there: aground or in a zone until the next heading order)
 * and for the finish circle.
 */

import { fromUV, twaOf, move, distNm, bearing, signed } from "./geo.js";
import { speed, seaFactor } from "./polar.js";

export const STEP_MIN = 10;
const PROBE_NM = 0.5;

/**
 * @param o.race     race.json (start, finish)
 * @param o.boat     boats/<id>.json
 * @param o.wind     createWind(...)
 * @param o.isLand   createLand(...)
 * @param o.waves    createWind(...) of the waves (metres), optional
 * @param o.zoneAt   createZones(...), optional
 * @param o.orders   [{ t, hdg?, sail? }]
 * @param o.until    simulate up to this time
 * @param o.from     a state to go on from (a router's branch), optional
 * @returns `{ track: State[], end: State }`, track = the state at the start of
 *   every step, then the end. State: t, lon, lat, hdg, sail, tws, twd, twa,
 *   hs, hwd (waves: height, from), sea (the speed left by them), bsp,
 *   penaltyUntil, status (sailing | aground | zone | finished | closed |
 *   nodata), zone (its id), finishedAt. `stateAt` reads it at any time.
 */
export function simulate({ race, boat, wind, isLand, waves, zoneAt, orders, until, from }) {
  const { factor, tack_min, gybe_min, sail_min } = boat.penalties;
  const finish = race.finish;
  const queue = [...orders].sort((a, b) => a.t - b.t);
  const s = from ? { ...from } : {
    t: 0,
    lon: race.start.lon,
    lat: race.start.lat,
    hdg: race.start.hdg ?? Math.round(bearing(race.start, finish)),
    sail: boat.sails[0].id,
    tws: null,
    twd: null,
    twa: null,
    hs: null,
    hwd: null,
    sea: 1,
    bsp: 0,
    penaltyUntil: 0,
    status: "sailing",
    zone: null,
    finishedAt: null,
  };
  const track = [];

  // Wind and speed where the boat is, now.
  const observe = () => {
    const w = wind.at(wind.from + s.t, s.lon, s.lat);
    if (!w) return false;
    Object.assign(s, fromUV(w.u, w.v));
    s.twa = twaOf(s.hdg, s.twd);
    const wv = waves?.at(wind.from + s.t, s.lon, s.lat);
    const sea = wv && fromUV(wv.u, wv.v);
    s.hs = sea ? sea.tws : null;
    s.hwd = sea ? sea.twd : null;
    s.sea = s.hs == null ? 1 : seaFactor(s.hs, signed(s.hwd - s.hdg));
    const slow = s.t < s.penaltyUntil ? factor : 1;
    s.bsp = s.status === "sailing" ? speed(boat, s.sail, s.twa, s.tws) * slow * s.sea : 0;
    return true;
  };

  const penalize = (min) => (s.penaltyUntil = Math.max(s.penaltyUntil, s.t + min * 60e3));

  function apply(o) {
    if (o.sail && o.sail !== s.sail && boat.sails.some((x) => x.id === o.sail)) {
      s.sail = o.sail;
      penalize(sail_min);
    }
    if (o.hdg != null && Number.isFinite(o.hdg)) {
      const before = s.twa;
      s.hdg = ((Math.round(o.hdg) % 360) + 360) % 360;
      if (s.status === "aground" || s.status === "zone") {
        s.status = "sailing";
        s.zone = null;
      }
      if (s.twd != null && before != null) {
        const after = twaOf(s.hdg, s.twd);
        // The wind changes side: through the bow is a tack, through the stern a gybe.
        if (Math.sign(after) !== Math.sign(before) && after !== 0 && before !== 0)
          penalize(Math.abs(before) + Math.abs(after) < 180 ? tack_min : gybe_min);
      }
    }
  }

  const done = () => s.status === "finished" || s.status === "closed" || s.status === "nodata";

  while (s.t < until && !done()) {
    while (queue.length && queue[0].t <= s.t) {
      observe();
      apply(queue.shift());
    }
    if (!observe()) {
      s.status = wind.from + s.t >= wind.end ? "closed" : "nodata";
      break;
    }
    let next = Math.min(s.t + STEP_MIN * 60e3, until);
    if (queue.length) next = Math.min(next, queue[0].t);
    if (s.penaltyUntil > s.t) next = Math.min(next, s.penaltyUntil);
    const dt = next - s.t;
    track.push({ ...s });

    if (s.status === "sailing" && s.bsp > 0) {
      const nm = (s.bsp * dt) / 3600e3;
      const probes = Math.max(1, Math.ceil(nm / PROBE_NM));
      const origin = { lon: s.lon, lat: s.lat };
      for (let k = 1; k <= probes; k++) {
        const p = move(origin, s.hdg, (nm * k) / probes);
        if (isLand(p.lon, p.lat)) {
          s.status = "aground";
          break;
        }
        const z = zoneAt?.(p.lon, p.lat);
        if (z) {
          s.status = "zone";
          s.zone = z.id;
          break;
        }
        s.lon = p.lon;
        s.lat = p.lat;
        if (distNm(p, finish) <= finish.radius_nm) {
          s.status = "finished";
          s.finishedAt = s.t + Math.round((dt * k) / probes);
          break;
        }
      }
      s.t = s.finishedAt ?? next;
    } else s.t = next;
  }

  observe();
  track.push({ ...s });
  return { track, end: track[track.length - 1] };
}

/**
 * The state at time t, from a simulation that went at least that far: the
 * step's state, the position interpolated along the step.
 */
export function stateAt({ track, end }, t) {
  if (t >= end.t) return end;
  let i = 0;
  let j = track.length - 1;
  while (j - i > 1) {
    const m = (i + j) >> 1;
    if (track[m].t <= t) i = m;
    else j = m;
  }
  const a = track[i];
  const b = track[j];
  const f = b.t > a.t ? (t - a.t) / (b.t - a.t) : 0;
  return { ...a, t, lon: a.lon + (b.lon - a.lon) * f, lat: a.lat + (b.lat - a.lat) * f };
}
