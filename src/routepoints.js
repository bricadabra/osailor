/**
 * The scheduled headings on the projected route, numbered: points the player
 * drags anywhere on the chart — the caller says where each one lands — or
 * moves with the arrow keys once focused. A tap on a point shows a small ✕
 * beside it to drop it.
 *
 * Handlers, by point key:
 *   move(key, { lngLat } | { step }) → `{ lon, lat, label }` where it lands, or null
 *   end(key)                          the drag is over
 *   remove(key)                       the ✕ was pressed
 */

import maplibregl from "maplibre-gl";

export function createRoutePoints(map, handlers, labels) {
  const markers = new Map(); // key → { marker, el, dot, time, del }
  let dragging = null;

  const hideDeletes = (except) => markers.forEach((m, k) => k !== except && (m.del.hidden = true));
  map.on("click", () => hideDeletes());

  function place(m, at) {
    if (!at) return;
    m.marker.setLngLat([at.lon, at.lat]);
    m.time.textContent = at.label;
  }

  function create(key) {
    const el = document.createElement("div");
    el.className = "wp";
    el.innerHTML = `<button type="button" class="wp-dot"></button><span class="wp-time"></span><button type="button" class="wp-del" hidden>✕</button>`;
    const m = { el, dot: el.querySelector(".wp-dot"), time: el.querySelector(".wp-time"), del: el.querySelector(".wp-del") };
    m.marker = new maplibregl.Marker({ element: el, anchor: "center" });

    // The drag is ours, with pointer capture: the same for mouse, finger and
    // pen, in every browser (Firefox keeps a pressed mouse on a <button>, so
    // the map never hears it move), and the map does not pan meanwhile.
    const toggle = () => {
      hideDeletes(key);
      m.del.hidden = !m.del.hidden;
    };
    // The whole marker is the handle — the dot (with a wider invisible ring,
    // app.css) and its time label — but not the ✕; nothing reaches the map.
    let press = null;
    for (const type of ["mousedown", "touchstart", "click"]) el.addEventListener(type, (ev) => ev.stopPropagation());
    el.addEventListener("pointerdown", (ev) => {
      if (m.del.contains(ev.target) || press) return;
      ev.stopPropagation();
      ev.preventDefault();
      el.setPointerCapture(ev.pointerId);
      press = { id: ev.pointerId, x: ev.clientX, y: ev.clientY, moved: false };
    });
    el.addEventListener("pointermove", (ev) => {
      if (!press || ev.pointerId !== press.id) return;
      if (!press.moved && Math.hypot(ev.clientX - press.x, ev.clientY - press.y) < 5) return;
      if (!press.moved) {
        press.moved = true;
        dragging = key;
        m.del.hidden = true;
      }
      const r = map.getCanvasContainer().getBoundingClientRect();
      place(m, handlers.move(key, { lngLat: map.unproject([ev.clientX - r.left, ev.clientY - r.top]) }));
    });
    const release = (ev) => {
      if (!press || ev.pointerId !== press.id) return;
      const { moved } = press;
      press = null;
      if (el.hasPointerCapture(ev.pointerId)) el.releasePointerCapture(ev.pointerId);
      if (moved) {
        dragging = null;
        handlers.end(key);
      } else if (ev.type === "pointerup") toggle();
    };
    el.addEventListener("pointerup", release);
    el.addEventListener("pointercancel", release);
    el.addEventListener("lostpointercapture", release);
    // Keyboard activation (Enter, Space) arrives as a click with no pointer.
    m.dot.addEventListener("click", (ev) => {
      ev.stopPropagation();
      if (ev.detail === 0) toggle();
    });
    m.dot.addEventListener("keydown", (ev) => {
      const dir = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1 }[ev.key];
      if (dir) {
        ev.preventDefault();
        place(m, handlers.move(key, { step: dir * (ev.shiftKey ? 12 : 2) }));
        handlers.end(key);
      } else if (ev.key === "Delete" || ev.key === "Backspace") handlers.remove(key);
    });
    m.del.addEventListener("click", (ev) => {
      ev.stopPropagation();
      handlers.remove(key);
    });
    markers.set(key, m);
    return m;
  }

  /** The points to show: `[{ key, lon, lat, n, label }]`. */
  function set(list) {
    const keep = new Set(list.map((p) => p.key));
    for (const [k, m] of markers) if (!keep.has(k)) (m.marker.remove(), markers.delete(k));
    for (const p of list) {
      const m = markers.get(p.key) ?? create(p.key);
      m.dot.textContent = String(p.n);
      m.dot.setAttribute("aria-label", labels.point(p));
      m.del.setAttribute("aria-label", labels.remove(p));
      if (p.key !== dragging) place(m, p);
      // Once: addTo() detaches the element first, which loses a drag's capture.
      if (!m.shown) m.shown = Boolean(m.marker.addTo(map));
    }
  }

  return { set };
}
