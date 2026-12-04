/**
 * The compass: how the boat is steered. North up, like the chart. The white
 * needle is the heading the boat holds, the blue mark where the wind comes
 * from, the red band the angles the boat cannot sail (too close to the wind).
 * Around the hub, the polar of the sail up at the wind blowing now: the
 * further out, the faster on that heading (scaled on the fastest sail, so a
 * better sail shows as a bigger curve); the dot is the speed on the heading
 * shown.
 *
 * Drag anywhere on it to choose a new heading (the spark needle): nothing is
 * given until the caller confirms. A tap without dragging opens the overview.
 * From the keyboard it is a slider: arrows turn 1° (10° with Shift), Enter
 * confirms, Escape cancels, Space opens the overview.
 */

import { speed } from "./polar.js";
import { SAIL_STYLE } from "./overview.js";

const NS = "http://www.w3.org/2000/svg";
const NO_GO = 35; // half-width of the red band, degrees either side of the wind
const R0 = 40; // polar curve: zero knots (the hub's edge)…
const R1 = 78; // …and the fastest sail at its best (inside the ticks)

const el = (name, attrs = {}, parent) => {
  const e = document.createElementNS(NS, name);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
  parent?.appendChild(e);
  return e;
};

const polar = (r, a) => [r * Math.sin((a * Math.PI) / 180), -r * Math.cos((a * Math.PI) / 180)];

function arc(r0, r1, a0, a1) {
  const [x0, y0] = polar(r1, a0);
  const [x1, y1] = polar(r1, a1);
  const [x2, y2] = polar(r0, a1);
  const [x3, y3] = polar(r0, a0);
  const large = (a1 - a0 + 360) % 360 > 180 ? 1 : 0;
  return `M${x0} ${y0}A${r1} ${r1} 0 ${large} 1 ${x1} ${y1}L${x2} ${y2}A${r0} ${r0} 0 ${large} 0 ${x3} ${y3}Z`;
}

export function createCompass(svg, { boat: boatOf, onTarget, onCommit, onCancel, onTap }) {
  svg.setAttribute("viewBox", "-100 -100 200 200");
  const rose = el("g", { class: "c-rose" }, svg);
  el("circle", { r: 92, class: "c-ring" }, rose);
  for (let a = 0; a < 360; a += 10) {
    const long = a % 30 === 0;
    const [x0, y0] = polar(long ? 80 : 85, a);
    const [x1, y1] = polar(91, a);
    el("line", { x1: x0, y1: y0, x2: x1, y2: y1, class: long ? "c-tick c-tick-long" : "c-tick" }, rose);
  }
  for (const [a, label] of [[0, "N"], [90, "E"], [180, "S"], [270, "W"]]) {
    const [x, y] = polar(69, a);
    el("text", { x, y, class: "c-cardinal", "dominant-baseline": "central", "text-anchor": "middle" }, rose).textContent = label;
  }

  const noGo = el("path", { d: arc(80, 92, -NO_GO, NO_GO), class: "c-nogo" }, svg);
  const curve = el("path", { class: "c-polar" }, svg);
  const wind = el("path", { d: "M0 -99 L7 -86 L-7 -86Z", class: "c-wind" }, svg);
  const needle = el("path", { d: "M0 -84 L6 -36 L-6 -36Z", class: "c-needle" }, svg);
  const target = el("path", { d: "M0 -88 L7 -36 L-7 -36Z", class: "c-target" }, svg);
  const dot = el("circle", { r: 4, class: "c-polar-dot" }, svg);
  el("circle", { r: 38, class: "c-hub" }, svg);
  const value = el("text", { y: -4, class: "c-value", "text-anchor": "middle", "dominant-baseline": "central" }, svg);
  const hint = el("text", { y: 19, class: "c-hint", "text-anchor": "middle", "dominant-baseline": "central" }, svg);

  let hdg = 0;
  let twd = null;
  let pending = null;
  let tws = null;
  let sail = null;
  let vmax = 1;
  let drawn = "";

  const radius = (twa) => R0 + ((R1 - R0) * speed(boatOf(), sail, twa, tws)) / vmax;

  /** The curve, in the wind's frame (0° = into the wind), redrawn on change. */
  function drawCurve() {
    const key = `${sail}|${tws.toFixed(1)}`;
    if (key === drawn) return;
    drawn = key;
    const boat = boatOf();
    vmax = Math.max(1, ...boat.sails.flatMap((sl) => boat.twa.map((a) => speed(boat, sl.id, a, tws))));
    let d = "";
    for (let a = 0; a < 360; a += 3) d += `${a ? "L" : "M"}${polar(radius(a > 180 ? a - 360 : a), a).map((v) => v.toFixed(1)).join(" ")}`;
    curve.setAttribute("d", `${d}Z`);
    const st = SAIL_STYLE[sail] ?? SAIL_STYLE.jib;
    curve.style.stroke = st.color;
    curve.style.fill = st.color;
    curve.setAttribute("stroke-dasharray", st.dash);
    dot.style.fill = st.color;
  }

  function render() {
    needle.setAttribute("transform", `rotate(${hdg})`);
    const showWind = twd != null;
    wind.style.display = noGo.style.display = showWind ? "" : "none";
    if (showWind) {
      wind.setAttribute("transform", `rotate(${twd})`);
      noGo.setAttribute("transform", `rotate(${twd})`);
    }
    target.style.display = pending == null ? "none" : "";
    if (pending != null) target.setAttribute("transform", `rotate(${pending})`);
    const shown = pending ?? hdg;
    const showPolar = showWind && tws != null;
    curve.style.display = dot.style.display = showPolar ? "" : "none";
    if (showPolar) {
      drawCurve();
      curve.setAttribute("transform", `rotate(${twd})`);
      const [x, y] = polar(radius(shown - twd), shown);
      dot.setAttribute("cx", x);
      dot.setAttribute("cy", y);
    }
    value.textContent = `${String(shown).padStart(3, "0")}°`;
    value.classList.toggle("c-value-pending", pending != null);
    svg.setAttribute("aria-valuenow", shown);
    svg.setAttribute("aria-valuetext", `${shown}°`);
  }

  function choose(a) {
    pending = ((Math.round(a) % 360) + 360) % 360;
    render();
    onTarget(pending);
  }

  // Pointer: a drag chooses, a tap opens the overview.
  let start = null;
  let dragging = false;
  const angleAt = (ev) => {
    const r = svg.getBoundingClientRect();
    const x = ev.clientX - (r.left + r.width / 2);
    const y = ev.clientY - (r.top + r.height / 2);
    return (Math.atan2(x, -y) * 180) / Math.PI;
  };
  svg.addEventListener("pointerdown", (ev) => {
    start = { x: ev.clientX, y: ev.clientY };
    dragging = false;
    svg.setPointerCapture(ev.pointerId);
  });
  svg.addEventListener("pointermove", (ev) => {
    if (!start) return;
    if (!dragging && Math.hypot(ev.clientX - start.x, ev.clientY - start.y) > 8) dragging = true;
    if (dragging) choose(angleAt(ev));
  });
  svg.addEventListener("pointerup", () => {
    if (start && !dragging) onTap();
    start = null;
  });
  svg.addEventListener("pointercancel", () => (start = null));

  svg.addEventListener("keydown", (ev) => {
    const step = ev.shiftKey ? 10 : 1;
    if (ev.key === "ArrowRight" || ev.key === "ArrowUp") choose((pending ?? hdg) + step);
    else if (ev.key === "ArrowLeft" || ev.key === "ArrowDown") choose((pending ?? hdg) - step);
    else if (ev.key === "Enter" && pending != null) onCommit(pending);
    else if (ev.key === "Escape" && pending != null) onCancel();
    else if (ev.key === " ") onTap();
    else return;
    ev.preventDefault();
  });

  return {
    /** The boat's heading, sail and wind (twd/tws null when unknown). */
    update(state) {
      hdg = state.hdg;
      sail = state.sail;
      tws = state.tws;
      twd = state.twd == null ? null : Math.round(state.twd);
      render();
    },
    setHint: (text) => (hint.textContent = text),
    clear() {
      pending = null;
      render();
    },
    get pending() {
      return pending;
    },
  };
}
