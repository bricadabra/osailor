/**
 * The wind, moving: streaks carried by the wind over the sea, on a canvas
 * laid over the chart. Each streak lives a short while at a random place,
 * moves every frame by the wind there (in screen pixels, so the same speed at
 * any zoom) and drags a tail of its last positions, fainter towards the end.
 * Over land or outside the weather it starts again elsewhere.
 *
 * The canvas is redrawn whole every frame from the tails: no fading of the
 * previous frame, whose 8-bit alpha never quite reaches zero and leaves ghosts.
 *
 * The chart is never rotated nor tilted (src/map.js): screen x is linear in
 * longitude and screen y in Mercator y, so no projection call per streak.
 */

const SPEED = 0.1; // pixels per frame per knot
const LIFE = 90; // frames
const TAIL = 16; // positions kept
const DENSITY = 1 / 700; // streaks per square pixel
const MAX = 3000;
const INK = "28, 32, 41"; // the ink of the chart
const ALPHA = 0.6;

const mercY = (lat) => Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360));
const latOf = (y) => (360 / Math.PI) * Math.atan(Math.exp(y)) - 90;

export function createParticles(map, isLand) {
  const canvas = document.createElement("canvas");
  canvas.className = "particles";
  canvas.setAttribute("aria-hidden", "true");
  map.getCanvas().after(canvas);
  const ctx = canvas.getContext("2d");

  let wind = null;
  let t = 0;
  let w = 0;
  let h = 0;
  let streaks = [];

  // A tail is a ring of TAIL x, y pairs; `head` the newest, `n` how many.
  const spawn = (p, age = 0) => {
    p.xs ??= new Float32Array(TAIL);
    p.ys ??= new Float32Array(TAIL);
    p.xs[0] = Math.random() * w;
    p.ys[0] = Math.random() * h;
    p.head = 0;
    p.n = 1;
    p.age = age;
    return p;
  };

  function resize() {
    const dpr = devicePixelRatio || 1;
    w = map.getContainer().clientWidth;
    h = map.getContainer().clientHeight;
    canvas.width = w * dpr;
    canvas.height = h * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.lineWidth = 1.1;
    ctx.lineCap = "round";
    streaks = Array.from({ length: Math.min(MAX, Math.round(w * h * DENSITY)) }, () =>
      spawn({}, Math.floor(Math.random() * LIFE)),
    );
  }

  function step() {
    const b = map.getBounds();
    const west = b.getWest();
    const dLon = b.getEast() - west;
    const yN = mercY(b.getNorth());
    const dY = mercY(b.getSouth()) - yN;
    for (const p of streaks) {
      const x = p.xs[p.head];
      const y = p.ys[p.head];
      const lon = west + (dLon * x) / w;
      const lat = latOf(yN + (dY * y) / h);
      const v = ++p.age < LIFE && !isLand(lon, lat) && wind.at(t, lon, lat);
      if (!v) {
        spawn(p);
        continue;
      }
      p.head = (p.head + 1) % TAIL;
      p.xs[p.head] = x + v.u * SPEED;
      p.ys[p.head] = y - v.v * SPEED;
      p.n = Math.min(TAIL, p.n + 1);
    }
  }

  // Segment k of every tail (0 = the newest) in one path, one alpha.
  function draw() {
    ctx.clearRect(0, 0, w, h);
    for (let k = 0; k < TAIL - 1; k++) {
      ctx.beginPath();
      for (const p of streaks) {
        if (k + 1 >= p.n) continue;
        const a = (p.head - k + TAIL) % TAIL;
        const b = (a - 1 + TAIL) % TAIL;
        ctx.moveTo(p.xs[a], p.ys[a]);
        ctx.lineTo(p.xs[b], p.ys[b]);
      }
      ctx.strokeStyle = `rgba(${INK}, ${(ALPHA * (1 - k / (TAIL - 1))).toFixed(3)})`;
      ctx.stroke();
    }
  }

  function frame() {
    requestAnimationFrame(frame);
    if (!wind) return;
    step();
    draw();
  }

  // Tails drawn for the old view would slide: cut them when the view moves.
  map.on("move", () => streaks.forEach((p) => spawn(p, p.age)));
  map.on("resize", resize);
  resize();
  requestAnimationFrame(frame);

  return {
    /** The wind to show: `wind.at` at scenario time `at`. */
    set(windField, at) {
      wind = windField;
      t = at;
    },
  };
}
