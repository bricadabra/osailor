/**
 * What no unit test sees: does the application run in a real browser, at
 * phone size? Starts a race, turns the compass (pointer drag), confirms,
 * schedules a heading, opens the overview, the sails, the program and the
 * forecast. Saves a screenshot per stage to SHOTS (default: no screenshots).
 *
 * Against the dev server (its fast clock, ?speed=, exists only there) on the
 * local data:
 *
 *   pnpm dev &
 *   pnpm test:smoke
 *
 * Skips itself when puppeteer-core or Chrome is absent.
 */

const URL = process.env.SMOKE_URL || "http://localhost:3001/osailor/?speed=60";
const SHOTS = process.env.SHOTS;
const CHROME = process.env.CHROME || "/usr/bin/google-chrome";

let puppeteer;
try {
  puppeteer = (await import("puppeteer-core")).default;
} catch {
  console.log("smoke: puppeteer-core absent, skipped");
  process.exit(0);
}

const browser = await puppeteer.launch({ executablePath: CHROME, headless: true, args: ["--no-sandbox", "--enable-unsafe-swiftshader"] });
const errors = [];
const fail = (msg) => {
  console.error(`✗ ${msg}`);
  process.exitCode = 1;
};
const ok = (msg) => console.log(`✓ ${msg}`);

try {
  const page = await browser.newPage();
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  const shot = async (name) => SHOTS && page.screenshot({ path: `${SHOTS}/${name}.png` });

  await page.goto(URL, { waitUntil: "networkidle2" });
  await page.evaluate(() => localStorage.clear());
  await page.reload({ waitUntil: "networkidle2" });
  await page.waitForSelector("#home:not([hidden]) a.btn", { timeout: 15000 });
  ok(`home: ${await page.$$eval("#home a.btn", (a) => a.length)} race(s)`);
  await shot("0-home");

  // The workshop tab: every boat as a plan, the sailing ones with a polar.
  // Three milestones earned: a boat (2 tokens) and a piece of gear (1).
  await page.evaluate(() => localStorage.setItem("osailor.progress", JSON.stringify({ earned: { smoke: ["finish", "sailor", "top"] }, unlocked: [] })));
  await page.click('#home a[href="#atelier"]');
  await page.waitForSelector("#home svg.bp");
  ok(`workshop: ${await page.$$eval("#home svg.bp", (s) => s.length)} plan(s), ${await page.$$eval("#home figure", (f) => f.length)} polar(s)`);
  await shot("0b-workshop");
  // Only the 40-foot monohull is open from the start: the 60-foot is won.
  await page.click('[data-unlock="monohull60"]');
  await page.waitForFunction(() => !document.querySelector('[data-unlock="monohull60"]'));
  await page.click('[data-unlock="monohull60/foils"]');
  const left = await page.evaluate(() => JSON.parse(localStorage.getItem("osailor.progress")).unlocked);
  left.length === 2 ? ok(`unlocked: ${left.join(", ")}`) : fail(`unlocked: ${left}`);
  if (SHOTS) for (const [i, card] of (await page.$$("#home li:has(svg.bp)")).entries()) await card.screenshot({ path: `${SHOTS}/0c-boat-${i}.png` });
  await page.click('#home a[href="#"]');
  await page.waitForSelector("#home a.btn");

  // The race these steps were written for: open from the start, open sea ahead.
  await page.click('#home a.btn[href="#saint-malo-pointe-a-pitre"]');
  await page.waitForSelector("#startCard:not([hidden])", { timeout: 15000 });
  ok("start card");
  await shot("1-start");

  const choice = await page.$$eval("#boatSel option", (o) => o.map((x) => x.value).join(","));
  choice === "monohull40,monohull60" ? ok(`boats open: ${choice}`) : fail(`boats open: ${choice}`);
  await page.select("#boatSel", "monohull40");
  await page.waitForFunction(() => document.querySelector("#boatSel").value === "monohull40");
  await page.select("#boatSel", "monohull60");
  await page.waitForFunction(() => document.querySelector("#startGear").textContent.includes("Foils"));
  ok(`boat choice: ${await page.$eval("#startGear", (e) => e.textContent)}`);
  await shot("1b-boat");
  await page.click("#startBtn");
  await page.waitForSelector("#dock:not([hidden])");
  await page.waitForFunction(() => document.querySelector("#sTws").textContent !== "–", { timeout: 15000 });
  ok(`sailing: hdg ${await page.$eval("#sHdg", (e) => e.textContent)}, bsp ${await page.$eval("#sBsp", (e) => e.textContent)}`);
  await shot("2-sailing");

  // The console folds down to its figures, and back.
  const full = await page.$eval("#dock", (e) => e.offsetHeight);
  await page.click("#dockToggle");
  await page.waitForSelector("#dock.dock-min");
  const folded = await page.$eval("#dock", (e) => e.offsetHeight);
  folded < full / 2 ? ok(`console folded: ${full} → ${folded} px`) : fail(`console folded: ${full} → ${folded} px`);
  await shot("2a-folded");
  await page.click("#stats");
  await page.waitForSelector("#dock:not(.dock-min)");

  // On a phone the compass is small: a tap opens it large to steer.
  const small = await (await page.$("#compass")).boundingBox();
  await page.mouse.click(small.x + small.width / 2, small.y + small.height / 2);
  await page.waitForSelector("#dock.dock-open");
  const box = await (await page.$("#compass")).boundingBox();
  box.width > small.width * 1.5 ? ok(`compass opened: ${Math.round(small.width)} → ${Math.round(box.width)} px`) : fail("compass not opened");
  await shot("2b-open");

  // Drag on the compass from north to east.
  const cx = box.x + box.width / 2;
  const cy = box.y + box.height / 2;
  await page.mouse.move(cx, cy - box.height * 0.4);
  await page.mouse.down();
  for (let k = 1; k <= 10; k++) {
    const a = (k / 10) * (Math.PI / 2);
    await page.mouse.move(cx + Math.sin(a) * box.width * 0.4, cy - Math.cos(a) * box.height * 0.4);
  }
  await page.mouse.up();
  await page.waitForSelector("#pending:not([hidden])");
  ok(`pending: ${await page.$eval("#pendingInfo", (e) => e.textContent)}`);
  await shot("3-pending");

  // The heading is not changed: cancel (the compass small again), then
  // schedule by points.
  await page.click("#pCancel");
  await page.waitForSelector("#dock:not(.dock-open)");

  // A point added from the schedule, moved by keys (time), then dragged off
  // the route: the leg before it — the heading now — aims at it.
  await page.click("#programBtn");
  await page.waitForSelector("#program[open]");
  await page.click("#programAdd");
  await page.waitForSelector(".wp .wp-dot");
  const prog = await page.$eval("#programBtn", (e) => e.textContent);
  prog.includes("1/3") ? ok(`point added: ${prog}`) : fail(`point added: ${prog}`);
  const before = await page.$eval(".wp .wp-time", (e) => e.textContent);
  await page.focus(".wp .wp-dot");
  await page.keyboard.press("ArrowRight");
  await page.waitForFunction((b) => document.querySelector(".wp .wp-time").textContent !== b, {}, before);
  ok(`point later: ${before} → ${await page.$eval(".wp .wp-time", (e) => e.textContent)}`);
  const hdg0 = await page.$eval("#sHdg", (e) => e.textContent);
  const dot = await (await page.$(".wp .wp-dot")).boundingBox();
  await page.mouse.move(dot.x + dot.width / 2, dot.y + dot.height / 2);
  await page.mouse.down();
  for (let k = 1; k <= 8; k++) await page.mouse.move(dot.x + dot.width / 2 - k * 10, dot.y + dot.height / 2 + k * 4);
  await page.mouse.up();
  // Nothing is given before the schedule is validated.
  await page.waitForSelector("#programBar:not([hidden])");
  (await page.$eval("#sHdg", (e) => e.textContent)) === hdg0 ? ok("edited, not given yet") : fail("given before validation");
  await shot("3-aimed");
  await page.click("#progValidate");
  await page.waitForFunction((h) => document.querySelector("#sHdg").textContent !== h, { timeout: 5000 }, hdg0);
  ok(`validated: heading ${hdg0} → ${await page.$eval("#sHdg", (e) => e.textContent)}`);

  // Activate the point (Enter, as a tap): its ✕ drops it.
  await page.focus(".wp .wp-dot");
  await page.keyboard.press("Enter");
  await page.waitForSelector(".wp-del:not([hidden])");
  await shot("3c-drop");
  await page.$eval(".wp-del:not([hidden])", (e) => e.click());
  await page.waitForFunction(() => document.querySelector("#programBtn").textContent.includes("0/3"));
  await page.click("#progValidate");
  await page.waitForSelector("#programBar[hidden]");
  ok("dropped: 0/3");

  // Tap the open compass: the overview.
  await page.mouse.click(small.x + small.width / 2, small.y + small.height / 2);
  await page.waitForSelector("#dock.dock-open");
  const open = await (await page.$("#compass")).boundingBox();
  await page.mouse.click(open.x + open.width / 2, open.y + open.height / 2);
  await page.waitForSelector("#overview[open] svg");
  ok("overview with polar");
  await shot("4-overview");
  await page.click("#overview [data-close]");
  await page.click("#reduceBtn");
  await page.waitForSelector("#dock:not(.dock-open)");

  await page.click("#sailBtn");
  await page.waitForSelector("#sails[open]");
  ok(`sails: ${await page.$$eval("#sailList button", (b) => b.length)}`);
  await shot("5-sails");
  await page.click("#sails [data-close]");

  await page.click("#previewBtn");
  await page.$eval("#previewRange", (r) => {
    r.value = "24";
    r.dispatchEvent(new Event("input"));
  });
  ok(`forecast: ${await page.$eval("#previewLabel", (e) => e.textContent)}`);
  await new Promise((r) => setTimeout(r, 800));
  await shot("6-forecast");

  // Desktop layout too.
  await page.setViewport({ width: 1280, height: 800 });
  await new Promise((r) => setTimeout(r, 800));
  await shot("7-desktop");

  // Desktop, mouse only: add a point and drag it.
  await page.click("#programBtn");
  await page.waitForSelector("#program[open]");
  await page.click("#programAdd");
  await page.waitForSelector(".wp .wp-dot");
  const from = await page.$eval(".wp .wp-time", (e) => e.textContent);
  const wp = await (await page.$(".wp .wp-dot")).boundingBox();
  await page.mouse.move(wp.x + wp.width / 2, wp.y + wp.height / 2);
  await page.mouse.down();
  for (let k = 1; k <= 10; k++) await page.mouse.move(wp.x + wp.width / 2 + k * 12, wp.y + wp.height / 2 - k * 3);
  await page.mouse.up();
  await page.waitForFunction((f) => document.querySelector(".wp .wp-time")?.textContent !== f, { timeout: 5000 }, from);
  ok(`mouse drag: ${from} → ${await page.$eval(".wp .wp-time", (e) => e.textContent)}`);
  await shot("7b-desktop-point");
  // Grabbed by its time label this time.
  const lb = await (await page.$(".wp .wp-time")).boundingBox();
  const before2 = await page.$eval(".wp .wp-time", (e) => e.textContent);
  await page.mouse.move(lb.x + 10, lb.y + lb.height / 2);
  await page.mouse.down();
  for (let k = 1; k <= 10; k++) await page.mouse.move(lb.x + 10 + k * 8, lb.y + lb.height / 2 + k * 6);
  await page.mouse.up();
  await page.waitForFunction((f) => document.querySelector(".wp .wp-time")?.textContent !== f, { timeout: 5000 }, before2);
  ok("dragged by its label");
  await page.click("#progValidate");
  await page.waitForSelector("#programBar[hidden]");
  ok("mouse schedule validated");

  // The waves in colour.
  await page.click("#fieldWaves");
  await new Promise((r) => setTimeout(r, 800));
  (await page.$eval("#legendTitle", (e) => e.textContent)).includes("Houle") ? ok("waves field") : fail("waves field");
  await shot("7c-waves");

  // Share: the link, opened in another browser, adds the friend there, who
  // has not started (visitor) and sees them on the chart.
  await page.evaluate(() => {
    navigator.share = undefined;
    navigator.clipboard.writeText = () => Promise.reject(new Error("no clipboard"));
  });
  await page.click("#friendsBtn");
  await page.waitForSelector("#friends[open]");
  await page.type("#shareName", "Smoke");
  await page.click("#shareBtn");
  await page.waitForSelector("#shareLink:not([hidden])");
  const link = await page.$eval("#shareLink", (e) => e.value);
  ok(`share link: ${link.length} chars`);
  await page.click("#friends [data-close]");
  const other = await (await browser.createBrowserContext()).newPage();
  other.on("pageerror", (e) => errors.push(e.message));
  await other.setViewport({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  await other.goto(link, { waitUntil: "networkidle2" });
  await other.waitForSelector("#startCard:not([hidden])", { timeout: 15000 });
  await other.waitForFunction(() => JSON.parse(localStorage.getItem("osailor.friends.saint-malo-pointe-a-pitre") ?? "{}") && !location.search.includes("join"));
  await other.click("#friendsBtn");
  await other.waitForSelector("#friends[open] #friendList li button");
  ok(`friend received: ${await other.$eval("#friendList li", (e) => e.textContent.trim().replace(/\s+/g, " "))}`);
  if (SHOTS) await other.screenshot({ path: `${SHOTS}/8-friends.png` });
  await other.click('#friendList button[aria-label^="Retirer"]');
  await other.waitForFunction(() => !document.querySelector("#friendList li button"));
  ok("friend removed");

  errors.length ? fail(`page errors: ${errors.join(" | ")}`) : ok("no page error");
} finally {
  await browser.close();
}
