/**
 * Boat speed from a polar table (osailor-cdn boats/<id>.json): per sail,
 * bsp[i][j] knots at twa[i], tws[j], read by bilinear interpolation. A boat
 * can be equipped (`equip`) with gear from its `gear` list: more sails, or
 * boosts (foils) that multiply every sail by their own table.
 */

/** Index and fraction of x in a sorted axis, clamped to its ends. */
function locate(axis, x) {
  const last = axis.length - 1;
  if (x <= axis[0]) return [0, 0];
  if (x >= axis[last]) return [last - 1, 1];
  let i = 0;
  while (axis[i + 1] < x) i++;
  return [i, (x - axis[i]) / (axis[i + 1] - axis[i])];
}

/** A [twa][tws] table of the boat at |twa| and tws. */
function read(boat, tab, twa, tws) {
  const [i, fa] = locate(boat.twa, Math.abs(twa));
  const [j, fw] = locate(boat.tws, tws);
  const lo = tab[i][j] + (tab[i][j + 1] - tab[i][j]) * fw;
  const hi = tab[i + 1][j] + (tab[i + 1][j + 1] - tab[i + 1][j]) * fw;
  return lo + (hi - lo) * fa;
}

/** Speed in knots of a sail at |twa| and tws, boosts included. */
export function speed(boat, sailId, twa, tws) {
  const sail = boat.sails.find((s) => s.id === sailId) ?? boat.sails[0];
  let v = read(boat, sail.bsp, twa, tws);
  for (const g of boat.boosts ?? []) v *= read(boat, g.gain, twa, tws);
  return v;
}

/** The boat with the gear `ids` aboard: its sails join the others, its
 * boosts act on every sail. Unknown ids are ignored. */
export function equip(boat, ids = []) {
  const gear = (boat.gear ?? []).filter((g) => ids.includes(g.id));
  return {
    ...boat,
    sails: [...boat.sails, ...gear.filter((g) => g.kind === "sail")],
    boosts: gear.filter((g) => g.kind === "boost"),
  };
}

/** The fastest sail there: `{ id, bsp }`. */
export function bestSail(boat, twa, tws) {
  return boat.sails
    .map((s) => ({ id: s.id, bsp: speed(boat, s.id, twa, tws) }))
    .reduce((a, b) => (b.bsp > a.bsp ? b : a));
}

/**
 * What the sea leaves of the speed: 1 in flat water, less in big waves,
 * mostly when the boat sails into them. No loss under SEA_CALM metres of
 * significant height; above, SEA_LOSS per metre into head seas, about half
 * of it on the beam, little running before them; never more than SEA_MAX.
 *
 * @param hs     significant wave height, metres
 * @param angle  degrees between the heading and where the waves come from
 *               (0 = head seas, 180 = following seas)
 */
export const SEA_CALM = 1.5;
export const SEA_LOSS = 0.05;
export const SEA_MAX = 0.3;

export function seaFactor(hs, angle) {
  const into = 0.15 + 0.85 * ((1 + Math.cos((angle * Math.PI) / 180)) / 2);
  return 1 - Math.min(SEA_MAX, SEA_LOSS * Math.max(0, hs - SEA_CALM) * into);
}
