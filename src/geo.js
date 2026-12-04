/**
 * Angles, distances and moves on the sphere, in degrees and nautical miles.
 * Headings are clockwise from north; wind directions are where the wind comes
 * FROM, as sailors and forecasts give them.
 */

const RAD = Math.PI / 180;

/** 0 ≤ a < 360 */
export const norm360 = (a) => ((a % 360) + 360) % 360;

/** -180 < a ≤ 180 */
export const signed = (a) => {
  const x = norm360(a);
  return x > 180 ? x - 360 : x;
};

/** Wind vector (u east, v north, where it blows to) → speed and direction it comes from. */
export const fromUV = (u, v) => ({ tws: Math.hypot(u, v), twd: norm360(Math.atan2(-u, -v) / RAD) });

/** True wind angle, signed: positive with the wind on the starboard side. */
export const twaOf = (hdg, twd) => signed(twd - hdg);

/** Great-circle distance, nautical miles. */
export function distNm(a, b) {
  const dlat = (b.lat - a.lat) * RAD;
  const dlon = (b.lon - a.lon) * RAD;
  const h = Math.sin(dlat / 2) ** 2 + Math.cos(a.lat * RAD) * Math.cos(b.lat * RAD) * Math.sin(dlon / 2) ** 2;
  return 2 * 3440.065 * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** Initial great-circle bearing from a to b. */
export function bearing(a, b) {
  const y = Math.sin((b.lon - a.lon) * RAD) * Math.cos(b.lat * RAD);
  const x =
    Math.cos(a.lat * RAD) * Math.sin(b.lat * RAD) -
    Math.sin(a.lat * RAD) * Math.cos(b.lat * RAD) * Math.cos((b.lon - a.lon) * RAD);
  return norm360(Math.atan2(y, x) / RAD);
}

/** A short straight run (rhumb line, fine over a few miles) on a heading. */
export function move(p, hdg, nm) {
  const lat = p.lat + (nm * Math.cos(hdg * RAD)) / 60;
  const lon = p.lon + (nm * Math.sin(hdg * RAD)) / (60 * Math.cos(((p.lat + lat) / 2) * RAD));
  return { lon, lat };
}
