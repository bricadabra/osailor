/**
 * A quiet ocean chart, written by hand from the OpenMapTiles schema
 * OpenFreeMap serves (no key, no quota): blue water, pale land, borders. No
 * place names: the start, the finish, the wind and the boat on top are the
 * application's, and nothing else on the chart matters to the race.
 */

const OFM = "https://tiles.openfreemap.org";

// A MapLibre style is JSON and cannot read a CSS custom property: values here.
const C = {
  land: "#e9e7e1",
  // Slate, not sky: light airs on the wind scale are pale sky blues, and the
  // sea outside the race area (no weather) must not pass for a calm.
  water: "#9fb3c2",
  boundary: "#c4c0b6",
};

export const LAND_COLOR = C.land;

export function basemapStyle() {
  return {
    version: 8,
    glyphs: `${OFM}/fonts/{fontstack}/{range}.pbf`,
    sources: {
      basemap: {
        type: "vector",
        url: `${OFM}/planet`,
        attribution:
          '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> · ' +
          '<a href="https://openfreemap.org/">OpenFreeMap</a> · ' +
          '<a href="https://openmaptiles.org/">OpenMapTiles</a> · ' +
          '<a href="https://www.naturalearthdata.com/">Natural Earth</a>',
      },
    },
    layers: [
      { id: "land", type: "background", paint: { "background-color": C.land } },
      { id: "water", type: "fill", source: "basemap", "source-layer": "water", paint: { "fill-color": C.water } },
      {
        id: "boundary",
        type: "line",
        source: "basemap",
        "source-layer": "boundary",
        filter: ["all", ["==", ["get", "admin_level"], 2], ["!=", ["get", "maritime"], 1]],
        paint: { "line-color": C.boundary, "line-width": 0.8 },
      },
    ],
  };
}
