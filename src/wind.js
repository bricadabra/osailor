/**
 * The frozen weather of a race (osailor-cdn races/<id>/wind/NN.bin): one file
 * per day, per step the u then v grid, int8 × scale knots, rows north to
 * south. Read at any time and place by bilinear interpolation in space and
 * linear interpolation in time.
 *
 * Days are loaded on demand; `at` answers null where the day is not loaded or
 * outside the grid and window, and the caller decides what that means.
 */

export function createWind(spec) {
  const { lon0, lat0, d, nx, ny, step_h, per_day, steps, scale } = spec;
  const from = Date.parse(spec.from);
  const stepMs = step_h * 3600e3;
  const n = nx * ny;
  const days = new Map();

  /** Scenario time of the last step: the race closes there. */
  const end = from + (steps - 1) * stepMs;

  /** Day index holding scenario time t. */
  const dayOf = (t) => Math.max(0, Math.min(spec.days - 1, Math.floor((t - from) / (per_day * stepMs))));

  function grid(k) {
    const day = days.get(Math.floor(k / per_day));
    if (!day) return null;
    return day.subarray((k % per_day) * 2 * n, ((k % per_day) * 2 + 2) * n);
  }

  function sample(g, fi, fj) {
    const i = Math.min(Math.floor(fi), nx - 2);
    const j = Math.min(Math.floor(fj), ny - 2);
    const x = fi - i;
    const y = fj - j;
    const at = (c, ii, jj) => g[c * n + jj * nx + ii];
    const bil = (c) =>
      (at(c, i, j) * (1 - x) + at(c, i + 1, j) * x) * (1 - y) + (at(c, i, j + 1) * (1 - x) + at(c, i + 1, j + 1) * x) * y;
    return [bil(0) * scale, bil(1) * scale];
  }

  /** `{ u, v }` in knots, or null. */
  function at(t, lon, lat) {
    if (t < from || t > end) return null;
    const fi = (lon - lon0) / d;
    const fj = (lat0 - lat) / d;
    if (fi < 0 || fj < 0 || fi > nx - 1 || fj > ny - 1) return null;
    const fk = (t - from) / stepMs;
    const k = Math.min(Math.floor(fk), steps - 2);
    const g0 = grid(k);
    const g1 = grid(k + 1);
    if (!g0 || !g1) return null;
    const a = sample(g0, fi, fj);
    const b = sample(g1, fi, fj);
    const w = fk - k;
    return { u: a[0] + (b[0] - a[0]) * w, v: a[1] + (b[1] - a[1]) * w };
  }

  return {
    from,
    end,
    dayOf,
    at,
    has: (day) => days.has(day),
    /** Hand over a day's bytes (any typed array or ArrayBuffer), read as int8. */
    add: (day, b) => days.set(day, ArrayBuffer.isView(b) ? new Int8Array(b.buffer, b.byteOffset, b.byteLength) : new Int8Array(b)),
  };
}
