# osailor

Offshore sailing races in the browser, in real time, on real past weather.
Each race replays the weather of a past date, the same for everyone; you
steer one boat with a compass and its sails, and a day at sea lasts a day.
Free, no account, no server: everything stays in your browser.

**→ <https://bricadabra.github.io/osailor/>** · a [Bricadabra](https://github.com/bricadabra) project

## The game

- **Historical races** on the weather of a past date; real-time races on
  today's weather: coming.
- **Sailing**: heading at the compass, sail to choose, up to 3 turns
  scheduled on the chart (12 h ahead at most), 48 h of forecast. Wind and
  waves count, land and traffic schemes stop the boat.
- **Milestones**: finishing, then finishing within 20 % and 8 % of a
  reference time (a router that knows all the weather). Each earns a token
  once per race and per boat.
- **Workshop**: four boats drawn as plans, with their polars; tokens unlock
  boats (2) and gear (1). Other races open with the number of finishes.
- **Friends**: share your race as a link; their boat, wake and ghost show
  on your chart. No server: the link carries the race.

## Run it

```bash
pnpm install
pnpm dev          # http://localhost:3001 — ?speed=600 speeds the clock up (dev only)
pnpm test         # unit tests
pnpm test:smoke   # in Chrome, against pnpm dev
pnpm build
```

`pnpm dev` reads the data from `.cdn-local` when present (a link to
`osailor-data/cdn`); a build reads [osailor-cdn](https://github.com/bricadabra/osailor-cdn).
Push to `main` deploys to GitHub Pages. Installable (PWA) and playable
offline: once a race is opened, the service worker keeps the application and
every day of its weather (~2 MB), and answers from its cache when the
network is down or slow. The chart needs nothing from elsewhere.

## Code

| Module | Role |
| --- | --- |
| `src/sim.js` | deterministic simulation: position = f(start, orders, weather) |
| `src/polar.js` | boat speed from polar tables, gear, sea state |
| `src/progress.js` | milestones, tokens, unlocks |
| `src/share.js` | race links and friends |
| `src/map.js`, `src/compass.js`, `src/routepoints.js`, `src/home.js` | the interface |
| `tools/reference.mjs` | reference times of a race (isochrone router) |

Data: ERA5 and ERA5-Ocean reanalyses (Copernicus Climate Change Service,
ECMWF) via Open-Meteo (CC BY 4.0); land: Natural Earth; map labels: Noto
Sans (SIL OFL 1.1). MIT licence.
