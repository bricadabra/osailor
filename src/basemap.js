/**
 * A quiet ocean chart with nothing from elsewhere, so it works offline: the
 * race area is the sea, the race's own land (land.geojson, Natural Earth) is
 * drawn on it by src/map.js, and outside the area — not part of the playing
 * field, land for the boat — a neutral grey. No place names: the start, the
 * finish, the wind and the boat on top are the application's.
 *
 * Labels need glyphs: Noto Sans Bold (SIL OFL), Latin ranges, served with
 * the application (public/fonts).
 */

// A MapLibre style is JSON and cannot read a CSS custom property: values here.
const C = {
  land: "#e9e7e1",
  // Slate, not sky: light airs on the wind scale are pale sky blues, and the
  // sea under a missing field must not pass for a calm.
  water: "#9fb3c2",
  outside: "#c9ccd1",
};

export const LAND_COLOR = C.land;

/** `bbox`: the race area [w, s, e, n]. */
export function basemapStyle([w, s, e, n]) {
  return {
    version: 8,
    glyphs: `${location.origin}${import.meta.env.BASE_URL}fonts/{fontstack}/{range}.pbf`,
    sources: {
      sea: {
        type: "geojson",
        data: { type: "Polygon", coordinates: [[[w, s], [e, s], [e, n], [w, n], [w, s]]] },
        attribution: '<a href="https://www.naturalearthdata.com/">Natural Earth</a>',
      },
    },
    layers: [
      { id: "outside", type: "background", paint: { "background-color": C.outside } },
      { id: "sea", type: "fill", source: "sea", paint: { "fill-color": C.water } },
    ],
  };
}
