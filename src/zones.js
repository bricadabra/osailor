/**
 * Exclusion zones of a race (race.json `zones`): polygons the boat may not
 * enter — traffic separation schemes, ice limits. `createZones` answers the
 * zone at a point, or null: a box test first, then the even-odd rule.
 */

function inside(ring, lon, lat) {
  let hit = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i];
    const [xj, yj] = ring[j];
    if (yi > lat !== yj > lat && lon < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) hit = !hit;
  }
  return hit;
}

/** `zones`: `[{ id, name, polygon: [[lon, lat], …] }]` (may be absent). */
export function createZones(zones = []) {
  const boxed = zones.map((z) => {
    const xs = z.polygon.map((p) => p[0]);
    const ys = z.polygon.map((p) => p[1]);
    return { z, w: Math.min(...xs), e: Math.max(...xs), s: Math.min(...ys), n: Math.max(...ys) };
  });
  return (lon, lat) =>
    boxed.find((b) => lon >= b.w && lon <= b.e && lat >= b.s && lat <= b.n && inside(b.z.polygon, lon, lat))?.z ?? null;
}
