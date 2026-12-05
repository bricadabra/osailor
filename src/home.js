/**
 * The home page, before any race, over a boat's plan, in two tabs:
 * - Races (`#`): how the historical races work, then each one — the attempt,
 *   the personal record, the milestones (src/progress.js) — and the
 *   real-time races to come;
 * - Workshop (`#atelier`): the fleet (src/fleet.js), each boat as a plan
 *   (src/blueprint.js), its dimensions and equipment; the tokens earned and
 *   what they unlock; for a boat with a polar, its sails, penalties and
 *   polar at any wind; the rest marked as coming.
 *
 * A race is opened at `#<race id>` (main.js). Everything here is read from
 * the catalog, the boats it uses and this browser's storage: no race data is
 * loaded until a race is opened.
 */

import { loadAttempt, loadRecord } from "./store.js";
import { loadProgress, tokens, isOpen, unlock, target, cost, earnedWith, finishesToGo } from "./progress.js";
import { distNm } from "./geo.js";
import { polarFigure } from "./overview.js";
import { blueprint } from "./blueprint.js";
import { FLEET } from "./fleet.js";
import { LOCK } from "./icons.js";
import { t, num, duration, getLang } from "./i18n.js";

export const WORKSHOP = "atelier";
const DAY = 86400e3;
const TWS0 = 16; // knots, the workshop's polar at first

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
const date = (iso) =>
  new Date(iso).toLocaleDateString(t("locale"), { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
const name = (o) => esc(o.name[getLang()]);

// A token, drawn: a coin with a sail. `price(n)`: n of them, read as text.
const TOKEN = `<svg class="tok" viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="7"/><path d="M8.6 3.6v8h3.6zM7.4 5.2 4.2 11.6h3.2z"/></svg>`;
const unit = (n) => t(n > 1 ? "shop.tokenMany" : "shop.tokenOne");
const priceText = (n) => `${n} ${unit(n)}`;
const price = (n) => `<span class="tok-row" role="img" aria-label="${priceText(n)}">${TOKEN.repeat(n)}</span>`;
// Texts that show prices: {t1}, {t2} become tokens.
const TOKENS = { t1: price(1), t2: price(2) };

// --- races ---------------------------------------------------------------------

/** Where an attempt stands, from what this browser keeps (no replay here). */
function status(race) {
  const a = loadAttempt(race.id);
  if (!a) return null;
  if (a.finishedAt != null) return { text: t("home.finished", { time: duration(a.finishedAt) }), done: true };
  const elapsed = Date.now() - a.startedAt;
  if (elapsed >= race.days * DAY) return { text: t("home.closed"), done: true };
  return { text: t("home.sailing", { time: duration(elapsed) }), done: false };
}

function raceCard(race, boats, free) {
  const st = status(race);
  const record = loadRecord(race.id);
  const boat = boats[race.boat];
  const facts = [
    t("home.weather", { date: date(race.from), days: race.days }),
    t("home.distance", { nm: num(distNm(race.start, race.finish)) }),
    boat && boat.name[getLang()],
  ].filter(Boolean);
  const live = st && !st.done;
  const toGo = st ? 0 : finishesToGo(loadProgress(), race);
  return `<li class="rounded-xl border border-line bg-panel p-4">
    <div class="flex items-start justify-between gap-3">
      <h3 class="text-lg font-semibold">${name(race)}</h3>${toGo ? muted(`${LOCK} ${t("home.locked", { n: toGo })}`) : ""}
    </div>
    <p class="mt-1 text-sm text-soft">${facts.map(esc).join(" · ")}</p>
    <dl class="mt-3 grid grid-cols-2 gap-2 text-sm">
      <div class="rounded-lg bg-raised px-3 py-2"><dt class="text-xs text-soft">${t("home.attempt")}</dt>
        <dd class="font-semibold tnum">${st ? st.text : t("home.none")}</dd></div>
      <div class="rounded-lg bg-raised px-3 py-2"><dt class="text-xs text-soft">${t("home.record")}</dt>
        <dd class="font-semibold tnum">${record ? duration(record) : t("home.none")}</dd></div>
    </dl>
    ${milestones(race, boats, free)}
    <a class="btn ${live ? "btn-primary" : ""} mt-3 w-full" href="#${encodeURIComponent(race.id)}">${live ? t("home.resume") : t("home.open")}</a>
  </li>`;
}

/** The race's levels for each open boat: ✓ when earned with it, else the
 * time to beat with it. */
function milestones(race, boats, free) {
  const ms = race.milestones;
  if (!ms?.levels?.length) return "";
  const p = loadProgress();
  const open = Object.values(boats).filter((b) => isOpen(p, b.id, free) && ms.reference_h?.[b.id] != null);
  const head = ms.levels.map((l) => `<th scope="col" class="px-1 py-1 text-right font-normal">${t(`milestone.${l.id}`)}</th>`).join("");
  const rows = open.map((b) => {
    const got = earnedWith(p, race.id, b.id);
    const cells = ms.levels.map((l) => {
      const time = target(ms, l, b.id);
      const cell = got.includes(l.id) ? `<span class="text-primary" aria-label="${t("home.earned")}">✓</span>` : time ? `&lt; ${duration(time)}` : "○";
      return `<td class="px-1 py-1.5 text-right tnum">${cell}</td>`;
    });
    return `<tr class="border-t border-line"><th scope="row" class="py-1.5 pr-1 text-left font-normal">${name(b)}</th>${cells.join("")}</tr>`;
  });
  return `<table class="mt-3 w-full text-xs text-soft">
    <caption class="pb-1 text-left">${t("home.milestones")}</caption>
    <thead><tr><td></td>${head}</tr></thead><tbody>${rows.join("")}</tbody></table>`;
}

/** The races open (or already sailed) first, in catalog order, then the
 * locked ones, the closest to open first. */
function openFirst(list) {
  const p = loadProgress();
  const toGo = (r) => (loadAttempt(r.id) ? 0 : finishesToGo(p, r));
  return [...list].sort((a, b) => toGo(a) - toGo(b));
}

const races = (catalog, boats, free) => `
  <section aria-labelledby="hist">
    <div class="mb-4 rounded-xl border border-line bg-panel/70 p-4 backdrop-blur-[2px]">
      <h3 id="hist" class="text-sm font-semibold tracking-wide text-primary uppercase">${t("home.historical")}</h3>
      <ul class="mt-2 space-y-1.5 text-sm text-soft">
        <li>${t("home.how1")}</li>
        <li>${t("home.how2", TOKENS)}</li>
      </ul>
    </div>
    <ul class="space-y-3">${openFirst(catalog.races).map((r) => raceCard(r, boats, free)).join("")}</ul>
  </section>
  <section class="mt-6 rounded-xl border border-dashed border-line-strong bg-panel/70 p-4" aria-labelledby="live">
    <div class="flex items-center justify-between gap-3">
      <h3 id="live" class="text-sm font-semibold tracking-wide uppercase">${t("home.live")}</h3>${muted(t("shop.coming"))}
    </div>
    <p class="mt-1 text-sm text-soft">${t("home.liveHelp")}</p>
  </section>`;

// --- workshop ----------------------------------------------------------------------

// An item's state: open (default boat, or unlocked), locked (tokens open
// it), or coming (no polar yet).
const muted = (text) => `<span class="shrink-0 rounded-full border border-line-strong px-2 py-0.5 text-xs font-semibold whitespace-nowrap text-soft">${text}</span>`;
const CHIP = {
  open: () => `<span class="badge">${t("shop.available")}</span>`,
  locked: () => muted(t("shop.locked")),
  coming: () => muted(t("shop.coming")),
};
const affordable = (item, ctx) => ctx.left >= cost(item);

/** A locked boat: the button to unlock it, greyed while tokens are short. */
const unlockBoat = (item, ctx) =>
  `<button type="button" class="btn btn-primary mt-3 w-full" data-unlock="${esc(item)}"${affordable(item, ctx) ? "" : " disabled"}>${t("shop.unlock")} ${price(cost(item))}</button>`;

function boatCard(spec, boat, ctx) {
  const state = !boat ? "coming" : isOpen(ctx.progress, spec.id, ctx.free) ? "open" : "locked";
  const plan = blueprint(spec, {
    title: name(spec),
    profile: t("shop.profile"),
    plan: t("shop.plan"),
    loa: t("shop.loa"),
    beam: t("shop.beam"),
    mast: t("shop.mast"),
    sheet: t("shop.sheet", { id: spec.id }),
  });
  const gear = [
    ...(boat?.sails ?? []).map((s) => ({ name: s.name, state: "base" })),
    ...(boat?.gear ?? []).map((g) => {
      const item = `${spec.id}/${g.id}`;
      return { name: g.name, item, state: ctx.progress.unlocked.includes(item) ? "open" : "locked" };
    }),
  ];
  // A locked piece of gear within reach is a row to tap, the price on it.
  const gearRow = (g) => {
    const row = "flex w-full items-center justify-between gap-2 rounded-lg bg-raised px-3 py-1.5 text-left";
    const label = (mark) => `<span class="min-w-0">${mark} ${name(g)}</span>`;
    const right = (text, cls = "") => `<span class="shrink-0 text-xs whitespace-nowrap ${cls}">${text}</span>`;
    if (g.state !== "locked") return `<li class="${row}">${label("✓")}${right(t(g.state === "base" ? "shop.base" : "shop.available"))}</li>`;
    if (!affordable(g.item, ctx)) return `<li class="${row} text-soft">${label("○")}${right(price(cost(g.item)))}</li>`;
    return `<li><button type="button" class="${row} unlock-row" data-unlock="${esc(g.item)}" aria-label="${esc(t("shop.unlockItem", { item: g.name[getLang()], price: priceText(cost(g.item)) }))}">
      ${label("○")}${right(`${t("shop.unlock")} ${price(cost(g.item))}`, "font-semibold text-primary")}</button></li>`;
  };
  const gearList = gear.length
    ? `<h4 class="mt-4 text-sm font-semibold">${t("shop.gear")}</h4>
       <ul class="mt-2 grid grid-cols-1 gap-1.5 text-sm sm:grid-cols-2">${gear.map(gearRow).join("")}</ul>`
    : "";
  const sailing = boat
    ? `<p class="mt-3 text-sm text-soft">${t("home.penalties", { tack: boat.penalties.tack_min, sail: boat.penalties.sail_min, pct: Math.round((1 - boat.penalties.factor) * 100) })}</p>
       <div class="mt-4 flex flex-col items-center gap-3">
         <div data-figure="${esc(spec.id)}">${polarFigure(boat, { tws: TWS0, sail: null, twa: null })}</div>
         <label class="flex w-full max-w-60 flex-col gap-1 text-xs text-soft">${t("home.tws")}
           <input type="range" min="4" max="40" step="2" value="${TWS0}" data-boat="${esc(spec.id)}" class="w-full accent-primary">
         </label>
       </div>`
    : `<p class="mt-3 text-sm text-soft">${t("shop.comingHelp")}</p>`;

  return `<li class="rounded-xl border border-line bg-panel p-3 ${state === "open" ? "" : "opacity-80"}">
    <div class="${state === "open" ? "" : "bp-off"}">${plan}</div>
    <div class="px-1 pt-3">
      <div class="flex items-center justify-between gap-3">
        <h3 class="text-lg font-semibold">${name(spec)}</h3>${CHIP[state]()}
      </div>
      <p class="mt-1 text-sm text-soft tnum">${t("shop.dims", { loa: num(spec.loa, 2), beam: num(spec.beam, 2), mast: num(spec.mast), draft: num(spec.draft, 1) })}</p>
      ${state === "locked" ? unlockBoat(spec.id, ctx) : ""}
      ${gearList}
      ${sailing}
    </div>
  </li>`;
}

function workshop(boats, free) {
  const progress = loadProgress();
  const left = tokens(progress);
  const ctx = { progress, free, left };
  return `
  <div class="mb-4 flex items-center gap-3 rounded-xl border border-line bg-panel p-3">
    <p class="flex shrink-0 items-center gap-1.5 text-3xl font-bold text-primary tnum" aria-label="${priceText(left)}">${left}${TOKEN}</p>
    <p class="text-sm text-soft">${t("shop.tokensHelp", TOKENS)}</p>
  </div>
  <ul class="grid gap-4 sm:grid-cols-2">${fleetOrder(boats, ctx).map((spec) => boatCard(spec, boats[spec.id], ctx)).join("")}</ul>`;
}

/** The fleet, open boats first, then those to unlock, then those coming;
 * fleet order within each. */
function fleetOrder(boats, { progress, free }) {
  const rank = (spec) => (!boats[spec.id] ? 2 : isOpen(progress, spec.id, free) ? 0 : 1);
  return [...FLEET].sort((a, b) => rank(a) - rank(b));
}

// --- the page ------------------------------------------------------------------------

/** The backdrop: the biggest boat's plan, large and faint. */
function backdrop() {
  const spec = FLEET.at(-1);
  return blueprint(spec, { title: name(spec), profile: t("shop.profile"), plan: t("shop.plan"), loa: t("shop.loa"), beam: t("shop.beam"), mast: t("shop.mast"), sheet: t("shop.sheet", { id: spec.id }) });
}

/** Renders the tab `view` (WORKSHOP or anything else: races) into `root`;
 * `boats` by id: the polars on the CDN; `free`: the boats open from the
 * start; `onChange()` after an unlock. */
export function renderHome(root, { catalog, boats, free, view, onChange }) {
  const shop = view === WORKSHOP;
  const tab = (href, on, label) => `<a class="tab" href="${href}"${on ? ' aria-current="page"' : ""}>${label}</a>`;
  root.innerHTML = `
    ${shop ? "" : `<div class="home-bg" aria-hidden="true">${backdrop()}</div>`}
    <div class="relative mx-auto max-w-3xl px-3 pb-[max(1.5rem,env(safe-area-inset-bottom))]">
      <nav class="mb-5 flex gap-1 rounded-xl border border-line bg-panel p-1" aria-label="${t("home.tabs")}">
        ${tab("#", !shop, t("home.races"))}${tab(`#${WORKSHOP}`, shop, t("home.workshop"))}
      </nav>
      <h2 class="sr-only">${shop ? t("home.workshop") : t("home.races")}</h2>
      ${shop ? workshop(boats, free) : races(catalog, boats, free)}
    </div>`;
  root.querySelectorAll("[data-unlock]").forEach((b) =>
    b.addEventListener("click", () => unlock(b.dataset.unlock) && onChange()),
  );
  // The wind slider redraws its boat's polar only: the slider keeps the drag.
  root.querySelectorAll("input[data-boat]").forEach((input) =>
    input.addEventListener("input", () => {
      root.querySelector(`[data-figure="${input.dataset.boat}"]`).innerHTML = polarFigure(boats[input.dataset.boat], {
        tws: Number(input.value),
        sail: null,
        twa: null,
      });
    }),
  );
}
