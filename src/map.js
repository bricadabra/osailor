/**
 * The chart: basemap, wind field over the sea and streaks moving with it
 * (src/particles.js; still arrows instead when motion is reduced) at one
 * moment, the race area (a dashed frame: the weather stops there), the
 * course (start and finish flags, finish circle, exclusion zones hatched), the wake behind the boat, the projected route ahead with
 * the time to each mark along it (+6 h, +12 h…,
 * the finish), the boat, a ghost of it at the forecast time, and the
 * friends' boats with their wakes (src/share.js).
 */

import maplibregl from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import { basemapStyle, LAND_COLOR } from "./basemap.js";
import { createParticles } from "./particles.js";
import { color } from "./windscale.js";
import { fromUV, move } from "./geo.js";

const INK = "#1c2029";
const SPARK = "#e0961a";
const NO_GO = "#d64545"; // exclusion zones
const FRIEND = "#6d4bd8";
const FIELD = 256; // wind field canvas size, pixels

const mercY = (lat) => Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360));
const latOf = (y) => (360 / Math.PI) * Math.atan(Math.exp(y)) - 90;
const empty = { type: "FeatureCollection", features: [] };
const line = (coords) => ({ type: "Feature", geometry: { type: "LineString", coordinates: coords }, properties: {} });

/** A circle of radius nm as a polygon (the finish). */
function circle(c, nm) {
  const ring = [];
  for (let a = 0; a <= 360; a += 10) {
    const p = move(c, a, nm);
    ring.push([p.lon, p.lat]);
  }
  return { type: "Feature", geometry: { type: "Polygon", coordinates: [ring] }, properties: {} };
}

/** A flag on its pole, the pole's foot on the point, and its name. */
function flagEl(kind) {
  const el = document.createElement("div");
  el.className = "flag";
  const cloth =
    kind === "finish"
      ? `<path d="M3 2h14v10H3z" fill="#fff"/><path d="M3 2h3.5v3.3H3zM10 2h3.5v3.3H10zM6.5 5.3H10v3.4H6.5zM13.5 5.3H17v3.4h-3.5zM3 8.7h3.5V12H3zM10 8.7h3.5V12H10z" fill="${INK}"/><path d="M3 2h14v10H3z" fill="none" stroke="${INK}"/>`
      : `<path d="M3 2h14l-3.5 5 3.5 5H3z" fill="${SPARK}" stroke="${INK}"/>`;
  el.innerHTML = `<svg viewBox="0 0 18 28" width="18" height="28" aria-hidden="true"><path d="M2 28V1" stroke="${INK}" stroke-width="2"/>${cloth}</svg><span></span>`;
  return el;
}

/** The boat: a hull seen from above, pointing up, rotated by the map. */
function boatEl(ghost) {
  const el = document.createElement("div");
  el.className = ghost ? "boat boat-ghost" : "boat";
  el.innerHTML = `<svg viewBox="-12 -16 24 32" width="22" height="30" aria-hidden="true">
    <path d="M0 -14 C7 -6 7 6 5 13 L-5 13 C-7 6 -7 -6 0 -14Z" /></svg>`;
  return el;
}

/** `land`: the race's land, `isLand` (mask) and `shape` (GeoJSON polygons). */
export function createMap(container, race, land) {
  const [w, s, e, n] = race.bbox;
  const map = new maplibregl.Map({
    container,
    style: basemapStyle(),
    bounds: [
      [Math.min(race.start.lon, race.finish.lon) - 3, Math.min(race.start.lat, race.finish.lat) - 3],
      [Math.max(race.start.lon, race.finish.lon) + 3, Math.max(race.start.lat, race.finish.lat) + 3],
    ],
    maxBounds: [
      [w - 25, s - 12],
      [e + 25, n + 12],
    ],
    attributionControl: { compact: true },
    dragRotate: false,
    pitchWithRotate: false,
  });
  map.touchZoomRotate.disableRotation();

  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = FIELD;
  const ctx = canvas.getContext("2d");
  const image = ctx.createImageData(FIELD, FIELD);

  const boat = new maplibregl.Marker({ element: boatEl(false), rotationAlignment: "map" });
  const ghost = new maplibregl.Marker({ element: boatEl(true), rotationAlignment: "map" });
  let areaLabel = "";
  let zoneLang = "fr";
  const flags = {
    start: new maplibregl.Marker({ element: flagEl("start"), anchor: "bottom-left", offset: [-2, 0] }).setLngLat([race.start.lon, race.start.lat]).addTo(map),
    finish: new maplibregl.Marker({ element: flagEl("finish"), anchor: "bottom-left", offset: [-2, 0] }).setLngLat([race.finish.lon, race.finish.lat]).addTo(map),
  };
  const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const streaks = still ? null : createParticles(map, land.isLand);

  const ready = new Promise((resolve) =>
    map.on("load", () => {
      // An arrow pointing up, drawn once; SDF so the style colours it.
      const a = document.createElement("canvas");
      a.width = a.height = 32;
      const g = a.getContext("2d");
      g.fillStyle = "#000";
      g.beginPath();
      g.moveTo(16, 2);
      g.lineTo(23, 14);
      g.lineTo(18, 13);
      g.lineTo(18, 30);
      g.lineTo(14, 30);
      g.lineTo(14, 13);
      g.lineTo(9, 14);
      g.closePath();
      g.fill();
      map.addImage("arrow", g.getImageData(0, 0, 32, 32), { sdf: true });

      map.addSource("field", {
        type: "image",
        url: canvas.toDataURL(),
        coordinates: [[w, n], [e, n], [e, s], [w, s]],
      });
      // Under the race's land, drawn again on top in the land's colour: the
      // wind shows over the sea only, along the coast the boat meets.
      map.addLayer({ id: "field", type: "raster", source: "field", paint: { "raster-opacity": 0.75, "raster-fade-duration": 0 } }, "boundary");
      map.addSource("land", { type: "geojson", data: land.shape });
      map.addLayer({ id: "land-shape", type: "fill", source: "land", paint: { "fill-color": LAND_COLOR } }, "boundary");
      map.addSource("arrows", { type: "geojson", data: empty });
      map.addLayer({
        id: "arrows",
        type: "symbol",
        source: "arrows",
        layout: {
          "icon-image": "arrow",
          "icon-rotate": ["get", "rot"],
          "icon-rotation-alignment": "map",
          "icon-size": ["interpolate", ["linear"], ["get", "tws"], 0, 0.35, 40, 0.8],
          "icon-padding": 6,
          visibility: still ? "visible" : "none",
        },
        paint: { "icon-color": INK, "icon-opacity": 0.55 },
      });

      // The race area: the weather, the playing field, stops at this frame.
      map.addSource("area", {
        type: "geojson",
        data: line([[w, n], [e, n], [e, s], [w, s], [w, n]]),
      });
      map.addLayer({ id: "area", type: "line", source: "area", paint: { "line-color": INK, "line-width": 1.5, "line-dasharray": [4, 3] } });
      map.addLayer({
        id: "area-label",
        type: "symbol",
        source: "area",
        layout: {
          "symbol-placement": "line",
          "symbol-spacing": 400,
          "text-field": areaLabel,
          "text-font": ["Noto Sans Bold"],
          "text-size": 11,
          "text-offset": [0, -0.9],
          "text-keep-upright": true,
        },
        paint: { "text-color": INK, "text-halo-color": "#ffffff", "text-halo-width": 1.5 },
      });

      // Exclusion zones: hatched red, named.
      const h = document.createElement("canvas");
      h.width = h.height = 12;
      const hg = h.getContext("2d");
      hg.strokeStyle = NO_GO;
      hg.lineWidth = 2;
      hg.beginPath();
      hg.moveTo(-3, 15);
      hg.lineTo(15, -3);
      hg.moveTo(-3, 3);
      hg.lineTo(3, -3);
      hg.moveTo(9, 15);
      hg.lineTo(15, 9);
      hg.stroke();
      map.addImage("hatch", hg.getImageData(0, 0, 12, 12));
      map.addSource("zones", {
        type: "geojson",
        data: {
          type: "FeatureCollection",
          features: (race.zones ?? []).map((z) => ({
            type: "Feature",
            geometry: { type: "Polygon", coordinates: [z.polygon] },
            properties: { ...z.name },
          })),
        },
      });
      map.addLayer({ id: "zones-fill", type: "fill", source: "zones", paint: { "fill-pattern": "hatch", "fill-opacity": 0.8 } });
      map.addLayer({ id: "zones-line", type: "line", source: "zones", paint: { "line-color": NO_GO, "line-width": 2 } });
      map.addLayer({
        id: "zones-label",
        type: "symbol",
        source: "zones",
        layout: { "text-field": ["get", zoneLang], "text-font": ["Noto Sans Bold"], "text-size": 11, "text-max-width": 8 },
        paint: { "text-color": "#8f1d1d", "text-halo-color": "#ffffff", "text-halo-width": 1.5 },
      });

      map.addSource("course", {
        type: "geojson",
        data: {
          type: "FeatureCollection",
          features: [circle(race.finish, race.finish.radius_nm)],
        },
      });
      map.addLayer({ id: "finish-fill", type: "fill", source: "course", paint: { "fill-color": SPARK, "fill-opacity": 0.25 } });
      map.addLayer({ id: "finish-line", type: "line", source: "course", paint: { "line-color": SPARK, "line-width": 2 } });

      map.addSource("friends", { type: "geojson", data: empty });
      map.addLayer({
        id: "friends-wake",
        type: "line",
        source: "friends",
        filter: ["==", ["geometry-type"], "LineString"],
        paint: { "line-color": FRIEND, "line-width": 2, "line-opacity": 0.7 },
      });
      map.addLayer({
        id: "friends-boat",
        type: "circle",
        source: "friends",
        filter: ["==", ["geometry-type"], "Point"],
        // A ghost (where a friend was at my race time) is hollow.
        paint: {
          "circle-radius": 6,
          "circle-color": ["case", ["get", "ghost"], "#ffffff", FRIEND],
          "circle-stroke-color": ["case", ["get", "ghost"], FRIEND, "#ffffff"],
          "circle-stroke-width": 2,
        },
      });
      map.addLayer({
        id: "friends-name",
        type: "symbol",
        source: "friends",
        filter: ["==", ["geometry-type"], "Point"],
        layout: {
          "text-field": ["get", "name"],
          "text-font": ["Noto Sans Bold"],
          "text-size": 12,
          "text-anchor": "left",
          "text-offset": [0.9, 0],
          // Two friends side by side both keep their name.
          "text-allow-overlap": true,
        },
        paint: { "text-color": FRIEND, "text-halo-color": "#ffffff", "text-halo-width": 1.5 },
      });

      map.addSource("wake", { type: "geojson", data: empty });
      map.addLayer({ id: "wake", type: "line", source: "wake", paint: { "line-color": INK, "line-width": 2.5 } });
      map.addSource("route", { type: "geojson", data: empty });
      map.addLayer({
        id: "route",
        type: "line",
        source: "route",
        paint: { "line-color": INK, "line-width": 2, "line-dasharray": [1.5, 1.5], "line-opacity": 0.8 },
      });
      map.addSource("ticks", { type: "geojson", data: empty });
      map.addLayer({
        id: "ticks",
        type: "circle",
        source: "ticks",
        paint: { "circle-radius": 3.5, "circle-color": "#ffffff", "circle-stroke-color": INK, "circle-stroke-width": 1.5 },
      });
      map.addLayer({
        id: "ticks-label",
        type: "symbol",
        source: "ticks",
        layout: {
          "text-field": ["get", "label"],
          "text-font": ["Noto Sans Bold"],
          "text-size": 11,
          "text-anchor": "left",
          "text-offset": [0.7, 0],
          "text-allow-overlap": false,
          // On a crowded route the 6-hourly marks win over +1, +2, +4 h.
          "symbol-sort-key": ["case", ["get", "major"], 0, 1],
        },
        paint: { "text-color": INK, "text-halo-color": "#ffffff", "text-halo-width": 1.5 },
      });
      resolve();
    }),
  );

  /** Streaks or arrows of the wind at scenario time t, over a field in
   * colour: the wind's strength, or `shade.field` (the waves) with its value
   * × `shade.k` read on the wind's scale. */
  function drawWind(wind, t, spec, shade = { field: wind, k: 1 }) {
    streaks?.set(wind, t);
    const yN = mercY(n);
    const yS = mercY(s);
    const px = image.data;
    for (let j = 0; j < FIELD; j++) {
      const lat = latOf(yN + ((yS - yN) * (j + 0.5)) / FIELD);
      for (let i = 0; i < FIELD; i++) {
        const lon = w + ((e - w) * (i + 0.5)) / FIELD;
        const v = shade.field.at(t, lon, lat);
        const k = (j * FIELD + i) * 4;
        if (!v) {
          px[k + 3] = 0;
          continue;
        }
        const c = color(Math.hypot(v.u, v.v) * shade.k);
        px[k] = c[0];
        px[k + 1] = c[1];
        px[k + 2] = c[2];
        px[k + 3] = 255;
      }
    }
    ctx.putImageData(image, 0, 0);
    map.getSource("field").updateImage({ url: canvas.toDataURL(), coordinates: [[w, n], [e, n], [e, s], [w, s]] });
    if (still) drawArrows(wind, t, spec);
  }

  function drawArrows(wind, t, spec) {
    const features = [];
    for (let lat = n; lat >= s; lat -= spec.d)
      for (let lon = w; lon <= e; lon += spec.d) {
        const v = wind.at(t, lon, lat);
        if (!v) continue;
        const { tws, twd } = fromUV(v.u, v.v);
        features.push({
          type: "Feature",
          geometry: { type: "Point", coordinates: [lon, lat] },
          properties: { rot: (twd + 180) % 360, tws },
        });
      }
    map.getSource("arrows").setData({ type: "FeatureCollection", features });
  }

  /** Wake (past), route (projected) and time marks (`{ lon, lat, label }`)
   * on the route; the scheduled orders are src/routepoints.js. */
  function drawRoute(past, ahead, ticks) {
    map.getSource("wake").setData(line(past.map((p) => [p.lon, p.lat])));
    map.getSource("route").setData(line(ahead.map((p) => [p.lon, p.lat])));
    map.getSource("ticks").setData({
      type: "FeatureCollection",
      features: ticks.map((k) => ({
        type: "Feature",
        geometry: { type: "Point", coordinates: [k.lon, k.lat] },
        properties: { label: k.label, major: k.major },
      })),
    });
  }

  /** Friends: `[{ name, wake: [[lon, lat]…], lon, lat, ghost? }]`; a ghost
   * `{ lon, lat, name }` is where they were at my race time. */
  function drawFriends(list) {
    const point = (p, ghost) => ({ type: "Feature", geometry: { type: "Point", coordinates: [p.lon, p.lat] }, properties: { name: p.name, ghost } });
    map.getSource("friends")?.setData({
      type: "FeatureCollection",
      features: list.flatMap((f) => [line(f.wake), point(f, false), ...(f.ghost ? [point(f.ghost, true)] : [])]),
    });
  }

  const placeBoat = (state) => boat.setLngLat([state.lon, state.lat]).setRotation(state.hdg).addTo(map);

  function placeGhost(state) {
    if (!state) return ghost.remove();
    ghost.setLngLat([state.lon, state.lat]).setRotation(state.hdg).addTo(map);
  }

  // padding: the part of the map the console covers.
  const focus = (state, padding) => map.easeTo({ center: [state.lon, state.lat], zoom: Math.max(map.getZoom(), 6), padding });

  /** Names on the chart, in the current language: `{ area, start, finish,
   * lang }` (the zones carry their names in every language). */
  function label(names) {
    zoneLang = names.lang;
    if (map.getLayer("zones-label")) map.setLayoutProperty("zones-label", "text-field", ["get", zoneLang]);
    flags.start.getElement().querySelector("span").textContent = names.start;
    flags.finish.getElement().querySelector("span").textContent = names.finish;
    areaLabel = names.area;
    if (map.getLayer("area-label")) map.setLayoutProperty("area-label", "text-field", areaLabel);
  }

  return { map, ready, label, drawWind, drawRoute, drawFriends, placeBoat, placeGhost, focus };
}
