/**
 * The overview behind the compass: the physical model at the boat's position.
 * A polar diagram — boat speed by angle to the wind, one curve per sail, at
 * the wind blowing now — with the boat on it, then the figures that matter:
 * wind, waves and what they cost, heading, angle, speed, sail against the
 * best sail, progress towards the finish, manoeuvre penalty.
 */

import { speed, bestSail } from "./polar.js";
import { bearing } from "./geo.js";
import { t, num, getLang } from "./i18n.js";

// One mark per sail; colour is never the only cue (dash patterns too).
export const SAIL_STYLE = {
  jib: { color: "#eef0f4", dash: "" },
  code0: { color: "#5eead4", dash: "6 4" },
  spi: { color: "#ff9e64", dash: "2 4" },
  light: { color: "#c4b5fd", dash: "8 3 2 3" },
  heavySpi: { color: "#f87171", dash: "2 4" },
  staysail: { color: "#93c5fd", dash: "" },
};

const sailName = (boat, id) => boat.sails.find((s) => s.id === id)?.name[getLang()] ?? id;

/** Polar diagram, starboard half: 0° up, 180° down, speed outwards; the
 * sail `s.sail` stressed and the boat at `s.twa`, `s.bsp` when given. */
function polarSvg(boat, s) {
  const W = 220;
  const H = 300;
  const cx = 30;
  const cy = H / 2;
  const R = 130;
  const angles = [];
  for (let a = 0; a <= 180; a += 2) angles.push(a);
  const top = Math.max(5, ...boat.sails.flatMap((sl) => angles.map((a) => speed(boat, sl.id, a, s.tws))));
  const scale = Math.ceil(top / 5) * 5;
  const xy = (a, v) => {
    const r = (v / scale) * R;
    const rad = (a * Math.PI) / 180;
    return [cx + r * Math.sin(rad), cy - r * Math.cos(rad)];
  };

  let g = "";
  for (let v = 5; v <= scale; v += 5) {
    const r = (v / scale) * R;
    g += `<path d="M${cx} ${cy - r}A${r} ${r} 0 0 1 ${cx} ${cy + r}" class="p-grid"/>`;
    g += `<text x="${cx - 4}" y="${cy - r}" class="p-label" text-anchor="end" dominant-baseline="central">${v}</text>`;
  }
  for (let a = 30; a < 180; a += 30) {
    const [x, y] = xy(a, scale);
    const [lx, ly] = xy(a, scale * 1.09);
    g += `<line x1="${cx}" y1="${cy}" x2="${x}" y2="${y}" class="p-grid"/>`;
    g += `<text x="${lx}" y="${ly}" class="p-label" text-anchor="middle" dominant-baseline="central">${a}°</text>`;
  }
  for (const sl of boat.sails) {
    const st = SAIL_STYLE[sl.id] ?? SAIL_STYLE.jib;
    const d = angles.map((a, i) => `${i ? "L" : "M"}${xy(a, speed(boat, sl.id, a, s.tws)).map((v) => v.toFixed(1)).join(" ")}`).join("");
    const width = sl.id === s.sail ? 2.5 : 1.5;
    g += `<path d="${d}" fill="none" stroke="${st.color}" stroke-width="${width}" stroke-dasharray="${st.dash}"/>`;
  }
  if (s.twa != null) {
    const [bx, by] = xy(Math.abs(s.twa), s.bsp);
    g += `<line x1="${cx}" y1="${cy}" x2="${bx}" y2="${by}" class="p-boatline"/>`;
    g += `<circle cx="${bx}" cy="${by}" r="5.5" class="p-boat"/>`;
  }
  return `<svg viewBox="0 0 ${W} ${H}" class="w-full max-w-60" role="img" aria-label="${t("overview.polar", { tws: num(s.tws) })}">${g}</svg>`;
}

/** The polar diagram with its caption and the sails' legend. */
export function polarFigure(boat, s) {
  const legend = boat.sails
    .map((sl) => {
      const st = SAIL_STYLE[sl.id] ?? SAIL_STYLE.jib;
      return `<li class="flex items-center gap-2"><svg width="26" height="8" aria-hidden="true"><line x1="0" y1="4" x2="26" y2="4" stroke="${st.color}" stroke-width="2.5" stroke-dasharray="${st.dash}"/></svg>${sailName(boat, sl.id)}</li>`;
    })
    .join("");
  return `<figure class="flex flex-col items-center gap-2">
      <figcaption class="text-sm font-semibold">${t("overview.polar", { tws: num(s.tws) })}</figcaption>
      ${polarSvg(boat, s)}
      <ul class="flex flex-wrap justify-center gap-x-4 gap-y-1 text-xs text-soft">${legend}</ul>
    </figure>`;
}

export function renderOverview(root, { boat, race, state: s, now }) {
  if (s.tws == null) {
    root.innerHTML = `<p class="text-soft">${t("status.nodata")}</p>`;
    return;
  }
  const best = bestSail(boat, s.twa, s.tws);
  const side = s.twa >= 0 ? t("side.stbd") : t("side.port");
  const toFinish = bearing(s, race.finish);
  const vmg = s.bsp * Math.cos(((s.hdg - toFinish) * Math.PI) / 180);
  const left = Math.ceil((s.penaltyUntil - now) / 60e3);
  const kn = t("unit.kn");
  const row = (k, v) => `<div class="flex justify-between gap-3 border-b border-line py-1.5"><dt class="text-soft">${k}</dt><dd class="font-semibold tnum">${v}</dd></div>`;
  root.innerHTML = `
    <div class="grid gap-5 sm:grid-cols-[auto_1fr]">
      ${polarFigure(boat, s)}
      <dl class="text-sm">
        ${row(t("overview.twd"), `${num(s.twd)}°`)}
        ${row(t("overview.tws"), `${num(s.tws, 1)} ${kn}`)}
        ${s.hs == null ? "" : row(t("overview.waves"), `${num(s.hs, 1)} m · ${num(s.hwd)}°`)}
        ${s.hs == null ? "" : row(t("overview.sea"), s.sea < 1 ? `−${num((1 - s.sea) * 100)} %` : t("overview.none"))}
        ${row(t("overview.hdg"), `${num(s.hdg)}°`)}
        ${row(t("overview.twa"), `${num(Math.abs(s.twa))}° ${side}`)}
        ${row(t("overview.bsp"), `${num(s.bsp, 1)} ${kn}`)}
        ${row(t("overview.sail"), sailName(boat, s.sail))}
        ${row(t("overview.best"), `${sailName(boat, best.id)} · ${num(best.bsp, 1)} ${kn}`)}
        ${row(t("overview.vmg"), `${num(vmg, 1)} ${kn}`)}
        ${row(t("overview.penalty"), left > 0 ? t("overview.penaltyLeft", { min: left }) : t("overview.none"))}
      </dl>
    </div>
    <p class="mt-4 text-xs leading-relaxed text-soft">${t("overview.angleHelp")}</p>`;
}
