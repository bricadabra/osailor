/**
 * A boat as an architect's plan, drawn from its dimensions (src/fleet.js):
 * the profile above — hull, keel or board, rudder, rig and sails, waterline —
 * the deck plan below, both dimensioned, on a faint grid, with a title block.
 * Line work in the console's light ink, the spark on what makes the boat go
 * (sails, foils). Generic shapes, parametric: no boat is copied.
 *
 * Returns an SVG string; colours come from the .bp-* classes (app.css).
 */

import { num } from "./i18n.js";

const W = 360;
const H = 470;
const f2 = (v) => +v.toFixed(1);

/** A dimension line from (x1, y1) to (x2, y2), ticks at both ends, its label
 * at the middle, offset by `dx`, `dy`. */
function dim(x1, y1, x2, y2, label, dx = 0, dy = 0, vertical = false) {
  const tick = (x, y) =>
    vertical ? `M${f2(x - 4)} ${f2(y)}h8` : `M${f2(x)} ${f2(y - 4)}v8`;
  const mx = (x1 + x2) / 2 + dx;
  const my = (y1 + y2) / 2 + dy;
  const text = vertical
    ? `<text x="${f2(mx)}" y="${f2(my)}" class="bp-dimtext" text-anchor="middle" transform="rotate(-90 ${f2(mx)} ${f2(my)})">${label}</text>`
    : `<text x="${f2(mx)}" y="${f2(my)}" class="bp-dimtext" text-anchor="middle">${label}</text>`;
  return `<path d="M${f2(x1)} ${f2(y1)}L${f2(x2)} ${f2(y2)}${tick(x1, y1)}${tick(x2, y2)}" class="bp-dim"/>${text}`;
}

const m = (v) => `${num(v, v < 10 ? 2 : 1)} m`;

/** The profile, in metres: x forward from the transom, y up from the
 * waterline; `P(x, y)` maps to "x y" in the drawing, `px`, `py` to one
 * coordinate. */
function profile(b, P, s, px, py) {
  const L = b.loa;
  const multi = b.kind === "tri";
  const fb = L * (multi ? 0.07 : 0.085); // freeboard at the transom
  const deep = multi ? 0.45 : 0.65; // canoe body below the waterline
  const mastX = L * (multi ? 0.5 : 0.56);
  const deck = (x) => fb + (fb * 0.15 * x) / L;
  const mastTop = deck(mastX) + b.mast;
  let g = "";

  // Waterline, beyond the hull.
  g += `<path d="M${px(-L * 0.06)} ${py(0)}H${px(L * 1.06)}" class="bp-water"/>`;

  // Sails first, under the line work: main with roach, jib to the bow.
  const boomY = deck(mastX) + b.mast * 0.06;
  const clew = [L * 0.04, boomY + 0.3];
  const head = [mastX - b.mast * 0.01, mastTop - b.mast * 0.03];
  const roach = [mastX - L * 0.32, boomY + b.mast * 0.55];
  g += `<path d="M${P(mastX, boomY)}L${P(...head)}Q${P(...roach)} ${P(...clew)}Z" class="bp-sail"/>`;
  // The sail number, big, like a poster.
  const nx = px(mastX - (mastX - clew[0]) * 0.4);
  const ny = py(boomY + b.mast * 0.3);
  g += `<text x="${nx}" y="${ny}" class="bp-num" text-anchor="middle" font-size="${f2(b.mast * s * 0.14)}">${b.number}</text>`;
  const stay = [mastX, deck(mastX) + b.mast * 0.86];
  const tack = [L * 0.985, deck(L) + 0.2];
  g += `<path d="M${P(...stay)}L${P(...tack)}L${P(mastX - L * 0.04, deck(mastX) + 0.8)}Z" class="bp-sail"/>`;

  // Hull: sheer, raked stem, rocker, transom.
  g += `<path d="M${P(0, fb)}L${P(L, deck(L))}L${P(L * 0.985, 0)}Q${P(L * 0.72, -deep * 1.15)} ${P(L * 0.35, -deep)}Q${P(L * 0.08, -deep * 0.8)} ${P(0, -deep * 0.25)}Z" class="bp-hull"/>`;
  // The boot stripe, in the spark.
  g += `<path d="M${P(L * 0.005, fb * 0.32)}L${P(L * 0.98, fb * 0.32 + (deck(L) - fb) * 0.3)}" class="bp-stripe"/>`;
  // Deckhouse.
  g += `<path d="M${P(L * 0.3, deck(L * 0.3))}L${P(L * 0.34, deck(L * 0.34) + fb * 0.45)}H${px(L * 0.55)}L${P(L * 0.58, deck(L * 0.58))}" class="bp-line"/>`;

  if (multi) {
    // The float behind, dashed; the board; the rudder.
    g += `<path d="M${P(L * 0.08, fb * 0.8)}L${P(L * 0.92, deck(L) * 0.85)}L${P(L * 0.9, 0)}Q${P(L * 0.5, -deep * 0.9)} ${P(L * 0.1, -deep * 0.2)}Z" class="bp-hidden"/>`;
    g += `<path d="M${P(L * 0.52, -deep)}L${P(L * 0.5, -b.draft)}H${px(L * 0.47)}L${P(L * 0.49, -deep)}" class="bp-line"/>`;
    if (b.foils) {
      g += `<path d="M${P(L * 0.55, -deep * 0.4)}Q${P(L * 0.57, -b.draft * 0.9)} ${P(L * 0.68, -b.draft * 0.75)}" class="bp-accent"/>`;
    }
  } else {
    // Fin keel with its bulb.
    const kx = L * 0.5;
    g += `<path d="M${P(kx + L * 0.03, -deep)}L${P(kx - L * 0.01, -b.draft + 0.35)}H${px(kx - L * 0.05)}L${P(kx - L * 0.015, -deep)}" class="bp-line"/>`;
    const bx = px(kx - L * 0.06);
    const by = py(-b.draft + 0.2);
    g += `<ellipse cx="${f2(bx)}" cy="${f2(by)}" rx="${f2(L * 0.12 * s)}" ry="${f2(Math.max(2.5, 0.35 * s))}" class="bp-hull"/>`;
    if (b.foils) {
      g += `<path d="M${P(L * 0.6, -deep * 0.3)}Q${P(L * 0.62, -b.draft * 0.55)} ${P(L * 0.72, -b.draft * 0.45)}" class="bp-accent"/>`;
    }
  }
  // Rudder.
  g += `<path d="M${P(L * 0.05, -deep * 0.3)}L${P(L * 0.04, -b.draft * 0.45)}H${px(L * 0.0)}L${P(L * 0.01, -deep * 0.2)}" class="bp-line"/>`;
  // Mast and boom.
  g += `<path d="M${P(mastX, deck(mastX))}L${P(mastX - b.mast * 0.01, mastTop)}" class="bp-mast"/>`;
  g += `<path d="M${P(mastX, boomY)}L${P(...clew)}" class="bp-line"/>`;
  return { g, mastX, mastTop, deck };
}

/** The deck plan, in metres: x forward, y to starboard. `Q(x, y)` maps to
 * "x y" in the drawing, `qx`, `qy` to one coordinate. */
function plan(b, Q, qx, qy) {
  const L = b.loa;
  const multi = b.kind === "tri";
  // A hull seen from above: transom at x0, bow at x0 + len, centred on y.
  const hull = (x0, len, half, y = 0) =>
    `M${Q(x0, y - half * 0.85)}C${Q(x0 + len * 0.55, y - half * 1.08)} ${Q(x0 + len * 0.85, y - half * 0.55)} ${Q(x0 + len, y)}` +
    `C${Q(x0 + len * 0.85, y + half * 0.55)} ${Q(x0 + len * 0.55, y + half * 1.08)} ${Q(x0, y + half * 0.85)}Z`;
  const box = (xa, xb, half) => `M${Q(xa, -half)}H${qx(xb)}V${qy(half)}H${qx(xa)}Z`;
  let g = "";

  if (multi) {
    const off = b.beam / 2 - L * 0.035; // the floats' centre lines
    g += `<path d="M${Q(L * 0.3, -off)}H${qx(L * 0.62)}V${qy(off)}H${qx(L * 0.3)}Z" class="bp-net"/>`;
    for (const x of [L * 0.3, L * 0.62]) g += `<path d="M${Q(x, -off)}Q${Q(x + L * 0.04, 0)} ${Q(x, off)}" class="bp-line"/>`;
    for (const side of [-1, 1]) g += `<path d="${hull(L * 0.1, L * 0.82, L * 0.035, side * off)}" class="bp-hull"/>`;
    g += `<path d="${hull(0, L, L * 0.075)}" class="bp-hull"/>`;
    g += `<path d="${box(L * 0.06, L * 0.24, L * 0.04)}" class="bp-line"/>`;
    if (b.foils)
      for (const side of [-1, 1])
        g += `<path d="M${Q(L * 0.56, side * (off - L * 0.03))}Q${Q(L * 0.58, side * (off - L * 0.09))} ${Q(L * 0.66, side * (off - L * 0.11))}" class="bp-accent"/>`;
  } else {
    g += `<path d="${hull(0, L, b.beam / 2)}" class="bp-hull"/>`;
    g += `<path d="${box(L * 0.04, L * 0.28, b.beam * 0.3)}" class="bp-line"/>`;
    g += `<path d="M${Q(L * 0.32, -b.beam * 0.26)}H${qx(L * 0.56)}L${Q(L * 0.6, 0)}L${Q(L * 0.56, b.beam * 0.26)}H${qx(L * 0.32)}Z" class="bp-line"/>`;
    if (b.foils)
      for (const side of [-1, 1])
        g += `<path d="M${Q(L * 0.6, side * b.beam * 0.48)}Q${Q(L * 0.62, side * b.beam * 0.75)} ${Q(L * 0.7, side * b.beam * 0.8)}" class="bp-accent"/>`;
  }
  g += `<circle cx="${qx(L * (multi ? 0.5 : 0.56))}" cy="${qy(0)}" r="2.5" class="bp-mastdot"/>`;
  return g;
}

/**
 * @param b       a FLEET entry
 * @param labels  `{ profile, plan, loa, beam, mast, title, sheet }` texts
 */
export function blueprint(b, labels) {
  const L = b.loa;
  const multi = b.kind === "tri";
  const fb = L * (multi ? 0.07 : 0.085);

  // Profile: fit the rig's height and the hull's length.
  const top = 26;
  const bottom = 268;
  const sP = Math.min(270 / (L * 1.12), (bottom - top - 36) / (b.mast + fb * 1.2 + b.draft));
  const wl = top + (b.mast + fb * 1.2) * sP;
  const x0 = (W - L * sP) / 2 + 12;
  const px = (x) => f2(x0 + x * sP);
  const py = (y) => f2(wl - y * sP);
  const P = (x, y) => `${px(x)} ${py(y)}`;
  const pr = profile(b, P, sP, px, py);

  // Plan: fit the length and the beam.
  const sQ = Math.min(270 / L, 104 / b.beam);
  const cy = 352;
  const q0 = (W - L * sQ) / 2 + 12;
  const qx = (x) => f2(q0 + x * sQ);
  const qy = (y) => f2(cy + y * sQ);
  const Q = (x, y) => `${qx(x)} ${qy(y)}`;

  const xAt = (x) => x0 + x * sP;
  const yAt = (y) => wl - y * sP;
  const beamX = q0 + L * sQ + 14;

  let grid = "";
  for (let x = 0; x <= W; x += 15) grid += `M${x} 0V${H}`;
  for (let y = 0; y <= H; y += 15) grid += `M0 ${y}H${W}`;

  return `<svg viewBox="0 0 ${W} ${H}" class="bp" role="img" aria-label="${labels.title}">
    <rect width="${W}" height="${H}" class="bp-paper"/>
    <path d="${grid}" class="bp-grid"/>
    <rect x="6" y="6" width="${W - 12}" height="${H - 12}" class="bp-frame"/>
    <text x="14" y="21" class="bp-label">${labels.profile}</text>
    ${pr.g}
    ${dim(xAt(0), yAt(-b.draft) + 14, xAt(L), yAt(-b.draft) + 14, `${labels.loa} ${m(L)}`, 0, 12)}
    ${dim(28, yAt(pr.deck(pr.mastX)), 28, yAt(pr.mastTop), `${labels.mast} ${m(b.mast)}`, -8, 0, true)}
    ${dim(xAt(L) + 18, wl, xAt(L) + 18, yAt(-b.draft), `${m(b.draft)}`, 10, 0, true)}
    <path d="M6 ${bottom + 12}H${W - 6}" class="bp-frame"/>
    <text x="14" y="${bottom + 27}" class="bp-label">${labels.plan}</text>
    ${plan(b, Q, qx, qy)}
    ${dim(beamX, cy - (b.beam / 2) * sQ, beamX, cy + (b.beam / 2) * sQ, `${labels.beam} ${m(b.beam)}`, 10, 0, true)}
    <path d="M6 ${H - 40}H${W - 6}M${W - 120} ${H - 40}V${H - 6}" class="bp-frame"/>
    <text x="14" y="${H - 18}" class="bp-title">${labels.title}</text>
    <text x="${W - 112}" y="${H - 25}" class="bp-label">osailor · bricadabra</text>
    <text x="${W - 112}" y="${H - 13}" class="bp-label">${labels.sheet}</text>
  </svg>`;
}
