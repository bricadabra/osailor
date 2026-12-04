/**
 * Wind speed → colour, shared by the map field and its legend. Pale and cool
 * for light airs, warm for a breeze, dark red to purple for a gale: the eye
 * reads danger without a key.
 */

export const STOPS = [
  [0, [226, 238, 246]],
  [5, [176, 214, 236]],
  [10, [118, 192, 222]],
  [15, [86, 180, 150]],
  [20, [166, 207, 86]],
  [25, [240, 206, 76]],
  [30, [244, 160, 66]],
  [35, [230, 96, 60]],
  [45, [180, 48, 96]],
  [60, [104, 40, 120]],
];

export function color(kn) {
  if (kn <= STOPS[0][0]) return STOPS[0][1];
  for (let i = 1; i < STOPS.length; i++) {
    if (kn <= STOPS[i][0]) {
      const [a, ca] = STOPS[i - 1];
      const [b, cb] = STOPS[i];
      const f = (kn - a) / (b - a);
      return ca.map((c, k) => Math.round(c + (cb[k] - c) * f));
    }
  }
  return STOPS[STOPS.length - 1][1];
}

/** CSS gradient for the legend, over 0–LEGEND_MAX knots. */
export const LEGEND_MAX = 50;
export const gradient = () =>
  `linear-gradient(to right, ${STOPS.filter(([k]) => k <= LEGEND_MAX)
    .map(([k, c]) => `rgb(${c.join(" ")}) ${(100 * k) / LEGEND_MAX}%`)
    .join(", ")})`;
