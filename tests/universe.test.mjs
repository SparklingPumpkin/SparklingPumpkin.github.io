import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { chromium, devices } from "playwright";
import { startServer } from "./serve.mjs";
import { sectors, destination } from "../assets/content.mjs";
import { bodyLattice, BODY_POINT_FIELDS } from "../assets/body-patterns.js";
import { DOT_LIGHTING, DOT_PROFILE, GLOBE_SURFACE, fibonacciAngles } from "../assets/dotted-globe.js";
import { BODY, PARTICLES } from "../assets/globe-shaders.js";
import { masks } from "../assets/spherical-masks.js";

let server, browser, base;
const allBodies = sectors.flatMap(sector => sector.bodies);
const agentLab = sectors.find(sector => sector.id === "agent-lab");

before(async () => {
  if (process.env.TEST_BASE) base = process.env.TEST_BASE.replace(/\/$/, "");
  else {
    server = await startServer(0);
    base = `http://127.0.0.1:${server.address().port}`;
  }
  if (process.env.TEST_CHANNEL) browser = await chromium.launch({ channel: process.env.TEST_CHANNEL });
  else {
    browser = await chromium.launch({ channel: "chrome" }).catch(() =>
      chromium.launch({ channel: "msedge" })).catch(() => chromium.launch());
  }
});

after(async () => {
  await browser?.close();
  server?.close();
});

async function open(t, options = {}) {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, ...options });
  t.after(() => context.close());
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  page.on("console", message => {
    if (message.type() === "error") errors.push(`${message.text()} (${message.location().url})`);
  });
  t.after(() => assert.deepEqual(errors, []));
  return { context, page };
}

async function load(page, path, level, sector = "home", body = "") {
  const response = await page.goto(base + path);
  assert.equal(response.status(), 200);
  await page.waitForSelector('html[data-renderer="webgl2"]', { state: "attached" });
  await expectRoute(page, path, level, sector, body);
}

async function expectRoute(page, path, level, sector = "home", body = "") {
  await page.waitForURL(base + path);
  await page.waitForSelector(`html[data-level="${level}"][data-route="${sector}"][data-focus="${body}"]`, { state: "attached" });
}

const compass = (page, name) => page.getByRole("navigation", { name: "Star map" }).locator(".compass-chart").getByRole("link", { name, exact: true });
const inFlight = page => page.locator("html").getAttribute("data-flight");
const settled = page => page.waitForSelector("html:not([data-flight])", { state: "attached" });
const axisGap = (a, b) => Math.hypot(...a.map((value, i) => value - b[i]));
const hasOutline = locator => locator.evaluate(element => {
  const { outlineStyle, outlineWidth } = getComputedStyle(element);
  return outlineStyle !== "none" && parseFloat(outlineWidth) > 0;
});

async function checkFocus(page, selector, visible = false) {
  const target = page.locator(selector);
  assert.equal(await target.evaluate(element => element === document.activeElement), true, `Expected focus on ${selector}`);
  assert.equal(await hasOutline(target), visible, `Unexpected outline on ${selector}`);
}

async function checkCards(page, body, lang = "en") {
  const { id, cards, period } = body;
  const article = page.locator(`article[id="${id}"]`);
  const notes = article.getByRole("region", { name: lang === "en" ? "Field notes" : "详情" });
  assert.equal(await notes.isVisible(), true);
  assert.deepEqual(await notes.getByRole("heading", { level: 4 }).allTextContents(), cards.map(card => card.title[lang]));
  assert.deepEqual(await notes.locator(".body-card p").allTextContents(), cards.map(card => card.text[lang]));
  if (period) assert.deepEqual(await article.locator("time").evaluateAll(items => items.map(item => item.dateTime)),
    [period.start, period.end]);
  return notes;
}

test("the Earth and body titles are centered on their planets in uppercase mono with dark scrims", async t => {
  const { page } = await open(t, { reducedMotion: "reduce" });
  await exposeScene(page);
  for (const [path, level, sector, body, selector, text] of [
    ["/", "universe", "home", "", "#home-title", "Distill the World"],
    ["/research/?focus=msr-3d", "body", "research", "msr-3d", "#title-msr-3d", "MSR-3D"],
  ]) {
    await load(page, path, level, sector, body);
    const title = page.locator(selector);
    assert.equal(await title.textContent(), text);
    const { casing, family, spacing, style, scrim } = await title.evaluate(element => {
      const { textTransform, fontFamily, letterSpacing, fontStyle } = getComputedStyle(element);
      return { casing: textTransform, family: fontFamily, spacing: parseFloat(letterSpacing), style: fontStyle,
        scrim: getComputedStyle(element, "::before").backgroundImage };
    });
    assert.equal(casing, "uppercase");
    assert.match(family, /^"JetBrains Mono"/);
    assert.equal(style, "normal");
    assert.ok(spacing > 2);
    assert.match(scrim, /^radial-gradient\(/);
    const point = await projected(page, body || "earth");
    const box = await title.boundingBox();
    assert.ok(Math.hypot(box.x + box.width / 2 - point.x, box.y + box.height / 2 - point.y) < 1);
    if (body) assert.equal(await title.locator("xpath=ancestor::div[contains(@class,'body-panel')]").count(), 0);
    assert.equal(await title.locator("em").count(), 0);
  }
});

test("venue tags float above their planets, weighted for accepted and submitted papers", async t => {
  const { page } = await open(t, { reducedMotion: "reduce" });
  await exposeScene(page);
  const venues = [
    ["msr-3d", "NeurIPS 2026", "accepted", { en: "Accepted", zh: "已录用" }],
    ["surface", "AAAI 2027", "accepted", { en: "Accepted", zh: "已录用" }],
    ["simulation", "CVPR 2027", "submitted", { en: "Under review", zh: "投递中" }],
  ];
  const flat = async locator => (await locator.textContent()).replace(/\s+/g, " ").trim();
  const measure = (locator, id) => locator.evaluate((tag, id) => {
    const { x, y, r } = testAtlas.project(id);
    const box = tag.getBoundingClientRect();
    const style = getComputedStyle(tag);
    const rect = element => element.getBoundingClientRect();
    const hits = other => {
      const other_box = rect(other);
      return other_box.width > 0 && other_box.height > 0 && box.left < other_box.right - .5 &&
        box.right > other_box.left + .5 && box.top < other_box.bottom - .5 && box.bottom > other_box.top + .5;
    };
    const neighbours = [...document.querySelectorAll(".body-marker")].filter(marker => !marker.closest(`#${id}`) &&
      rect(marker).height && getComputedStyle(marker).visibility !== "hidden");
    const status = tag.querySelector(".venue-status");
    return {
      center: box.left + box.width / 2, x, limb: y - r, gap: y - r - box.bottom,
      top: box.top, headerBottom: rect(document.querySelector(".site-header")).bottom,
      collides: [document.querySelector(".site-header"), document.querySelector(`#${id} .hero-title`),
        document.querySelector(`#${id} .body-panel`), document.querySelector(".site-footer"), ...neighbours].some(hits),
      font: style.fontFamily, transform: style.textTransform, fontStyle: style.fontStyle,
      animation: style.animationName, statusWidth: status ? rect(status).width : 0,
    };
  }, id);

  for (const [width, height] of [[1440, 900], [1024, 768], [393, 852], [320, 568]]) {
    await page.setViewportSize({ width, height });
    for (const [id, venue, status, labels] of venues) {
      await load(page, `/research/?focus=${id}&lang=en`, "body", "research", id);
      for (const [lang, label] of Object.entries(labels)) {
        if (lang === "zh") await page.getByRole("link", { name: "Switch to Chinese" }).click();
        assert.equal(await page.locator("html").getAttribute("lang"), lang === "zh" ? "zh-CN" : "en");
        await page.evaluate(() => document.fonts.ready);
        await rendered(page);
        const tag = page.locator(`#${id} .planet-venue`);
        const where = `${width}x${height} ${lang} ${venue}`;
        assert.equal(await flat(tag), `${venue} ${label}`);
        assert.equal(await tag.getAttribute("data-venue-status"), status);
        const box = await measure(tag, id);
        assert.ok(Math.abs(box.center - box.x) < 2, `${where}: tag is centred on the planet`);
        assert.ok(box.gap > (width >= 1024 ? 10 : 2), `${where}: tag floats ${box.gap.toFixed(1)}px above the planet limb`);
        assert.ok(box.top >= box.headerBottom - .5, `${where}: tag clears the header`);
        assert.equal(box.collides, false, `${where}: tag does not collide with the title, cards, header or neighbours`);
        assert.match(box.font, /^"JetBrains Mono"/);
        assert.doesNotMatch(box.font, /Instrument Serif/);
        assert.equal(box.transform, "uppercase");
        assert.equal(box.fontStyle, "normal");
        assert.equal(box.animation, "none", `${where}: reduced motion keeps the tag still`);
        assert.equal(box.statusWidth > 2, status === "submitted", `${where}: only submitted papers show a visible status label`);
        const meta = await page.locator(`#${id} .body-meta`).textContent();
        if (status === "submitted") assert.equal(meta, lang === "zh" ? "已投稿 CVPR 2027" : "Submitted to CVPR 2027");
        else assert.match(meta, /· \S+ 20\d\d$/);
      }
    }
  }

  await page.emulateMedia({ reducedMotion: "no-preference" });
  await load(page, "/research/?focus=surface&lang=en", "body", "research", "surface");
  await rendered(page);
  assert.equal(await page.locator("#surface .planet-venue").evaluate(tag => getComputedStyle(tag).animationName), "venue-float");
  await page.emulateMedia({ reducedMotion: "reduce" });

  for (const lang of ["en", "zh"]) {
    await load(page, `/research/?lang=${lang}`, "galaxy", "research");
    for (const [id, venue, status, labels] of venues) {
      const marker = page.locator(`[data-marker="${id}"]`);
      const badge = marker.locator(".marker-venue");
      assert.ok(await badge.isVisible());
      assert.equal(await flat(badge), `${venue} ${labels[lang]}`);
      assert.equal(await marker.getAttribute("aria-describedby"), await badge.getAttribute("id"));
      const box = await badge.evaluate((element, id) => {
        const { x, y, r } = testAtlas.project(id);
        const { left, width, bottom } = element.getBoundingClientRect();
        return { center: left + width / 2, x, gap: y - r - bottom, font: getComputedStyle(element).fontFamily };
      }, id);
      assert.ok(box.gap > 2, `${lang} ${venue}: the galaxy tag floats above the planet`);
      assert.ok(Math.abs(box.center - box.x) < 2, `${lang} ${venue}: the galaxy tag is centred on the planet`);
      assert.match(box.font, /^"JetBrains Mono"/);
    }
  }

  const { page: fallback } = await open(t, { javaScriptEnabled: false });
  for (const path of ["/research/", "/zh/research/"]) {
    await fallback.goto(base + path);
    for (const [id, venue] of venues) {
      const tag = fallback.locator(`#${id} .planet-venue`);
      assert.ok(await tag.isVisible());
      assert.ok((await flat(tag)).startsWith(venue));
    }
    assert.match(await fallback.locator("#simulation .body-meta").textContent(), /CVPR 2027$/);
    assert.match(await fallback.locator("#msr-3d .body-meta").textContent(), /NeurIPS 2026$/);
  }
});

test("hero bodies sit left of vertical glass cards; phones can scroll below the scene", async t => {
  const { page } = await open(t, { reducedMotion: "reduce" });
  await exposeScene(page);
  for (const sector of sectors) for (const body of sector.bodies) {
    await load(page, destination(sector, body), "body", sector.id, body.id);
    const notes = await checkCards(page, body);
    const first = notes.locator(".body-card").first();
    const boxes = await notes.locator(".body-card").evaluateAll(cards => cards.map(card => card.getBoundingClientRect()));
    assert.ok(boxes.every((box, i) => box.x > 720 && box.x === boxes[0].x && (!i || box.top > boxes[i - 1].bottom)));
    assert.equal(await first.evaluate(element => getComputedStyle(element).backdropFilter), "blur(30px) saturate(1.7)");
    const hero = await projected(page, body.id);
    assert.ok(hero.visible && hero.x < 720 && hero.x + hero.haloR < boxes[0].x);
    for (const neighbor of sector.bodies.filter(item => item !== body)) {
      const point = await projected(page, neighbor.id);
      assert.ok(point.visible && point.x < hero.x - hero.r && point.r < hero.r * .4);
    }
  }
  const { page: phone } = await open(t, { ...devices["iPhone 13"], viewport: { width: 393, height: 660 }, reducedMotion: "reduce" });
  await exposeScene(phone);
  await load(phone, "/trajectory/?focus=51world", "body", "trajectory", "51world");
  await checkCards(phone, sectors[1].bodies[2]);
  const panel = phone.locator('[id="51world"] .body-panel');
  const hero = await projected(phone, "51world");
  assert.ok((await panel.boundingBox()).y > hero.y + hero.haloR);
  assert.ok(await panel.evaluate(element => element.scrollHeight > element.clientHeight));
  await panel.focus();
  await phone.keyboard.press("End");
  await phone.waitForFunction(() => document.querySelector("#trajectory article:not([hidden]) .body-panel").scrollTop > 0);
});

test("cards never intersect the projected hero and halo at desktop, ultrawide, tablet or phone sizes", async t => {
  const { page } = await open(t, { reducedMotion: "reduce" });
  await exposeScene(page);
  await load(page, "/trajectory/?focus=zjut", "body", "trajectory", "zjut");
  for (const [width, height] of [
    [1280, 720], [1440, 900], [1920, 1080], [2560, 1440], [3440, 1440],
    [820, 1180], [768, 1024], [393, 852], [320, 568],
  ]) {
    await page.setViewportSize({ width, height });
    await rendered(page);
    const hero = await projected(page, "zjut");
    const { x, y, width: w, height: h } = await page.locator("#zjut .body-cards").boundingBox();
    const distance = Math.hypot(hero.x - Math.max(x, Math.min(hero.x, x + w)),
      hero.y - Math.max(y, Math.min(hero.y, y + h)));
    assert.ok(hero.visible && Number.isFinite(hero.haloR) && distance > hero.haloR,
      `${width}x${height}: projected halo ${hero.haloR.toFixed(1)}px vs ${distance.toFixed(1)}px clearance`);
    const stacked = width <= 719 || width / height <= .94;
    assert.ok(stacked ? y > hero.y + hero.haloR : x > hero.x + hero.haloR);
  }
});

test("the project page is a standalone bilingual action in the scene and static fallback", async t => {
  const { page } = await open(t, { reducedMotion: "reduce" });
  await exposeScene(page);
  await load(page, "/research/?focus=msr-3d", "body", "research", "msr-3d");
  const article = page.locator("#msr-3d");
  const action = article.getByRole("link", { name: /^Project page$/i });
  const url = "https://sparklingpumpkin.github.io/MSR-3D/";
  assert.equal(await article.locator(".body-cards a").count(), 0);
  assert.equal(await action.getAttribute("href"), url);
  assert.equal(await action.getAttribute("target"), "_blank");
  assert.equal(await action.getAttribute("rel"), "noopener noreferrer");
  for (const [width, height] of [[1440, 900], [1280, 720], [820, 1180], [393, 852], [320, 568]]) {
    await page.setViewportSize({ width, height });
    await rendered(page);
    const hero = await projected(page, "msr-3d");
    const panel = await article.locator(".body-panel").boundingBox();
    const { x, y, width: w, height: h } = await action.boundingBox();
    assert.ok(x >= panel.x && x + w <= panel.x + panel.width && y >= panel.y && y + h <= panel.y + panel.height && h >= 44,
      `${width}x${height}: the entire action fits within the panel without scrolling`);
    const stacked = width <= 719 || width / height <= .94;
    assert.ok(stacked ? y > hero.y + hero.haloR : x > hero.x + hero.haloR,
      `${width}x${height}: the action stays outside the planet's halo`);
  }
  await article.locator(".body-panel").focus();
  await page.keyboard.press("Tab");
  await checkFocus(page, "#msr-3d .body-link", true);
  await action.evaluate(element => element.addEventListener("click", event => event.preventDefault(), { once: true }));
  await action.blur();
  await action.click();
  await checkFocus(page, "#msr-3d .body-link", false);
  await page.getByRole("link", { name: "Switch to Chinese" }).click();
  assert.equal(await article.getByRole("link", { name: "项目主页", exact: true }).getAttribute("href"), url);

  const { page: fallback } = await open(t, { javaScriptEnabled: false });
  for (const [path, name] of [["/research/#msr-3d", /^Project page$/i], ["/zh/research/#msr-3d", "项目主页"]]) {
    await fallback.goto(base + path);
    const link = fallback.locator("#msr-3d > .body-panel > .body-links").getByRole("link", { name });
    assert.ok(await link.isVisible(), path);
    assert.equal(await link.getAttribute("href"), url);
  }
});

test("the full simulation label fits on at most two lines without touching its neighbors or planets", async t => {
  const { page } = await open(t, { reducedMotion: "reduce" });
  await exposeScene(page);
  const id = "simulation";
  const simulation = sectors[0].bodies.find(body => body.id === id);
  const title = page.locator(`[data-marker="${id}"] .marker-name`);
  for (const [width, height] of [[1440, 900], [720, 600], [844, 390], [820, 1180], [393, 852], [320, 568]]) {
    await page.setViewportSize({ width, height });
    for (const [body, lang] of [["", "en"], ["msr-3d", "en"], ["surface", "en"], ["surface", "zh"]]) {
      const path = `/research/?${body ? `focus=${body}&` : ""}lang=${lang}`;
      await load(page, path, body ? "body" : "galaxy", "research", body);
      await page.evaluate(() => document.fonts.ready);
      await rendered(page);
      assert.equal(await title.textContent(), simulation.short[lang]);
      const { lines, fits } = await title.evaluate(element => {
        const rects = node => {
          const range = document.createRange();
          range.selectNodeContents(node);
          return [...range.getClientRects()];
        };
        const lines = rects(element);
        const planets = ["earth", "msr-3d", "surface", "simulation"].map(id => testAtlas.project(id)).filter(point => point.visible);
        const neighbors = [...document.querySelectorAll(".body-marker:not([hidden]) > span")]
          .filter(span => span !== element).flatMap(rects);
        return { lines: lines.length, fits: lines.every(line =>
          line.left >= 0 && line.right <= innerWidth && line.top >= 0 && line.bottom <= innerHeight &&
          neighbors.every(other => line.right <= other.left || line.left >= other.right ||
            line.bottom <= other.top || line.top >= other.bottom) &&
          planets.every(({ x, y, r }) => Math.hypot(
            x - Math.max(line.left, Math.min(x, line.right)),
            y - Math.max(line.top, Math.min(y, line.bottom)),
          ) > r)) };
      });
      assert.ok(fits && lines > 0 && lines <= 2, `${width}x${height}, ${path}: ${lines} lines, fits: ${fits}`);
    }
  }
});

test("direct loads and refresh cover the universe, four galaxies and all twelve bodies", async t => {
  const { page } = await open(t, { reducedMotion: "reduce" });
  await exposeScene(page);
  await load(page, "/", "universe");
  assert.equal(await page.getByRole("heading", { level: 1 }).textContent(), "Distill the World");
  const homeEarth = await projected(page, "earth");
  for (const sector of sectors) {
    await load(page, destination(sector), "galaxy", sector.id);
    assert.equal(await page.getByRole("heading", { level: 1 }).textContent(), sector.name.en);
    assert.equal(await page.locator(".body-marker:visible").count(), 3);
    assert.equal(await page.locator("#leaders, #zoom-out").count(), 0);
    assert.equal(await compass(page, sector.name.en).getAttribute("aria-current"), "page");
    const earth = await projected(page, "earth");
    assert.ok(earth.visible && earth.r < homeEarth.r / 3, "Earth should recede to a distant landmark");
    for (const body of sector.bodies) {
      const { x, y, r } = await projected(page, body.id);
      assert.ok(Math.hypot(x - earth.x, y - earth.y) > r + earth.r, `Earth overlaps ${body.id} in ${sector.id}`);
    }
    for (const body of sector.bodies) {
      await load(page, destination(sector, body), "body", sector.id, body.id);
      assert.equal(await page.getByRole("heading", { level: 3 }).textContent(), body.name.en);
      assert.match(await page.title(), /Jianan Fu$/);
    }
  }
  await page.reload();
  await expectRoute(page, "/agent-lab/?focus=model-notes", "body", "agent-lab", "model-notes");
});

test("the Earth is framed by four small, labeled galaxies at wide, tablet, and phone sizes", async t => {
  const { page } = await open(t, { reducedMotion: "reduce" });
  await exposeScene(page);
  await load(page, "/", "universe");
  const labels = page.getByRole("navigation", { name: "Portfolio sectors" }).getByRole("link");
  assert.equal(await labels.count(), 4);
  for (const [width, height] of [
    [1280, 720], [1440, 900], [1920, 1080], [3440, 1440], [820, 1180], [768, 1024], [393, 852], [320, 568],
  ]) {
    await page.setViewportSize({ width, height });
    await rendered(page);
    const earth = await projected(page, "earth");
    const quadrants = new Set();
    assert.ok(Math.abs(earth.x - width / 2) < 1);
    for (const [i, sector] of sectors.entries()) {
      const { x, y, r, visible } = await projected(page, sector.id);
      quadrants.add(`${Math.sign(x - earth.x)},${Math.sign(y - earth.y)}`);
      const label = await labels.nth(i).boundingBox();
      const labelGap = Math.hypot(earth.x - Math.max(label.x, Math.min(earth.x, label.x + label.width)),
        earth.y - Math.max(label.y, Math.min(earth.y, label.y + label.height)));
      const location = `${sector.id} at ${width}×${height}`;
      assert.ok(visible && r < earth.r * .4 && Math.hypot(x - earth.x, y - earth.y) > earth.r + r, location);
      assert.ok(label.x >= 0 && label.x + label.width <= width && label.y >= 0 && label.y + label.height <= height &&
        labelGap > earth.r, `${location}: label must clear the globe and viewport edges`);
    }
    assert.equal(quadrants.size, 4);
  }
  await page.getByRole("button", { name: "Star map" }).click();
  const chart = page.getByRole("navigation", { name: "Star map" }).locator(".compass-chart");
  assert.deepEqual(await chart.getByRole("link").evaluateAll(links => links.map(link => link.getAttribute("aria-label"))),
    ["Universe", "Research", "Trajectory", "Beyond Research", "Agent Lab"]);
  await compass(page, "Agent Lab").click();
  await expectRoute(page, "/agent-lab/", "galaxy", "agent-lab");
});

test("Agent Lab supports galaxy arrows, body-disc switches, Chinese deep links and language changes", async t => {
  const { page } = await open(t);
  await load(page, "/beyond-research/", "galaxy", "beyond-research");
  await page.getByRole("button", { name: "Pause rotation" }).click();
  await page.keyboard.press("ArrowRight");
  await expectRoute(page, "/agent-lab/", "galaxy", "agent-lab");
  await settled(page);
  await page.keyboard.press("ArrowRight");
  await expectRoute(page, "/research/", "galaxy", "research");
  await settled(page);
  await page.keyboard.press("ArrowLeft");
  await expectRoute(page, "/agent-lab/", "galaxy", "agent-lab");
  await settled(page);
  await page.getByRole("link", { name: "Skill Hub", exact: true }).click();
  await settled(page);
  await expectRoute(page, "/agent-lab/?focus=skill-hub", "body", "agent-lab", "skill-hub");
  await page.keyboard.press("ArrowRight");
  assert.equal(await page.locator("html").getAttribute("data-body-switch"), "");
  await settled(page);
  await expectRoute(page, "/agent-lab/?focus=agent-workflows", "body", "agent-lab", "agent-workflows");
  await checkCards(page, agentLab.bodies[1]);
  await page.locator(".compass-bodies:visible").getByRole("link", { name: "Model Notes" }).click();
  await expectRoute(page, "/agent-lab/?focus=model-notes", "body", "agent-lab", "model-notes");
  await settled(page);
  await checkCards(page, agentLab.bodies[2]);

  await load(page, "/zh/agent-lab/?focus=skill-hub", "body", "agent-lab", "skill-hub");
  assert.equal(await page.title(), "技能库 — 傅迦南");
  await checkCards(page, agentLab.bodies[0], "zh");
  await page.getByRole("link", { name: "切换至英文" }).click();
  await expectRoute(page, "/zh/agent-lab/?focus=skill-hub&lang=en", "body", "agent-lab", "skill-hub");
  await checkCards(page, agentLab.bodies[0]);
});

test("legacy URL and hash links focus the equivalent Trajectory body", async t => {
  const { page } = await open(t, { reducedMotion: "reduce" });
  for (const [source, path, body] of [
    ["/education/", "/trajectory/#zjut", "zjut"],
    ["/education/#shu", "/trajectory/#shu", "shu"],
    ["/experience/", "/trajectory/#51world", "51world"],
    ["/#education", "/trajectory/#zjut", "zjut"],
    ["/#experience", "/trajectory/#51world", "51world"],
  ]) {
    await page.goto(base + source);
    await expectRoute(page, path, "body", "trajectory", body);
  }
  await page.goto(base + "/#work");
  await expectRoute(page, "/research/", "galaxy", "research");
});

test("click, cross-sector jump, Back and Forward retain the exact document and canvas", async t => {
  const { page } = await open(t);
  await load(page, "/", "universe");
  await page.evaluate(() => {
    window.atlasCanvas = document.querySelector("canvas");
    window.atlasContext = atlasCanvas.getContext("webgl2");
    window.flights = [];
    addEventListener("atlasflightstart", event => flights.push({ ...event.detail, start: performance.now() }));
    addEventListener("atlasflightend", () => { flights.at(-1).elapsed = performance.now() - flights.at(-1).start; });
  });
  await page.getByRole("button", { name: "Pause rotation" }).click();
  await page.getByRole("navigation", { name: "Portfolio sectors" }).getByRole("link", { name: /^Research/ }).click();
  await expectRoute(page, "/research/", "galaxy", "research");
  assert.equal(await inFlight(page), "true");
  await settled(page);
  await page.getByRole("link", { name: "MSR-3D", exact: true }).click();
  await expectRoute(page, "/research/?focus=msr-3d", "body", "research", "msr-3d");
  await settled(page);
  await compass(page, "Trajectory").click();
  await expectRoute(page, "/trajectory/", "galaxy", "trajectory");
  await settled(page);
  await page.goBack();
  await expectRoute(page, "/research/?focus=msr-3d", "body", "research", "msr-3d");
  await settled(page);
  await page.goForward();
  await expectRoute(page, "/trajectory/", "galaxy", "trajectory");
  await settled(page);
  const result = await page.evaluate(() => ({
    sameCanvas: atlasCanvas === document.querySelector("canvas") && atlasContext === atlasCanvas.getContext("webgl2"),
    navigationEntries: performance.getEntriesByType("navigation").length, flights,
  }));
  assert.equal(result.sameCanvas, true);
  assert.equal(result.navigationEntries, 1);
  assert.deepEqual(result.flights.map(({ level, duration }) => [level, duration]),
    [["galaxy", 500], ["body", 560], ["galaxy", 560], ["body", 560], ["galaxy", 560]]);
  for (const { duration, elapsed } of result.flights) {
    assert.ok(elapsed >= duration - 20 && elapsed <= duration + 180, `${duration} ms flight landed after ${elapsed.toFixed(1)} ms`);
  }
  await compass(page, "Universe").click();
  await settled(page);
  assert.equal(await page.evaluate(() => flights.at(-1).duration), 500);
  await page.getByRole("navigation", { name: "Portfolio sectors" }).getByRole("link", { name: /^Research/ }).click();
  await settled(page);
  await page.getByRole("link", { name: "MSR-3D", exact: true }).click();
  await settled(page);
  await page.keyboard.press("ArrowRight");
  await settled(page);
  await page.keyboard.press("ArrowLeft");
  await settled(page);
  await page.keyboard.press("Escape");
  await expectRoute(page, "/research/", "galaxy", "research");
  await settled(page);
  assert.deepEqual(await page.evaluate(() => flights.slice(-3).map(({ level, duration }) => [level, duration])),
    [["body", 600], ["body", 600], ["galaxy", 560]]);
});

test("keyboard and Earth landmark step out; links remain native", async t => {
  const { page } = await open(t, { reducedMotion: "reduce" });
  await load(page, "/", "universe");
  await page.keyboard.press("Tab");
  assert.equal(await page.evaluate(() => document.activeElement.textContent), "Skip to content");
  await checkFocus(page, ".skip", true);
  await page.keyboard.press("Enter");
  await checkFocus(page, "#main");
  const research = page.getByRole("link", { name: /Research 01 \/ Publications/i });
  const mapToggle = page.getByRole("button", { name: "Star map" });
  await mapToggle.focus();
  await page.keyboard.press("Enter");
  assert.equal(await compass(page, "Universe").isVisible(), true);
  await checkFocus(page, '[data-compass="home"]', true);
  await page.keyboard.press("Escape");
  assert.equal(await mapToggle.getAttribute("aria-expanded"), "false");
  await checkFocus(page, ".star-map-toggle", true);
  await research.focus();
  await page.keyboard.press("Enter");
  await expectRoute(page, "/research/", "galaxy", "research");
  assert.equal(await page.evaluate(() => document.activeElement.id), "view-title");
  const msr = page.getByRole("link", { name: "MSR-3D", exact: true });
  await msr.focus();
  await page.keyboard.press("Enter");
  await expectRoute(page, "/research/?focus=msr-3d", "body", "research", "msr-3d");
  await checkFocus(page, "#msr-3d");
  await page.keyboard.press("Tab");
  await checkFocus(page, "#msr-3d .body-panel", true);
  assert.equal(await page.getByRole("link", { name: "Project page" }).getAttribute("href"), "https://sparklingpumpkin.github.io/MSR-3D/");
  assert.equal(await page.getByRole("link", { name: "GitHub" }).getAttribute("href"), "https://github.com/SparklingPumpkin");
  assert.match(await page.getByRole("link", { name: "LinkedIn" }).getAttribute("href"), /^https:\/\/www.linkedin.com\/in\//);
  await page.keyboard.press("Escape");
  await expectRoute(page, "/research/", "galaxy", "research");
  await page.getByRole("link", { name: "Return to Earth" }).click();
  await expectRoute(page, "/", "universe");
  await page.getByRole("link", { name: "Globe credits" }).click();
  assert.equal(await page.getByRole("heading", { level: 1 }).textContent(), "Globe credits");
});

for (const pointer of ["mouse", "touch"]) {
  test(`${pointer} navigation keeps focus on scene destinations without drawing outlines`, async t => {
    const { page } = await open(t, {
      ...(pointer === "touch" ? devices["iPhone 13"] : {}),
      reducedMotion: "reduce",
    });
    const activate = selector => page.locator(selector)[pointer === "touch" ? "tap" : "click"]();
    const pick = async id => {
      await rendered(page);
      const { x, y } = await projected(page, id);
      if (pointer === "touch") await page.touchscreen.tap(x, y);
      else await page.mouse.click(x, y);
    };
    await exposeScene(page);
    await load(page, "/", "universe");
    await activate(".star-map-toggle");
    assert.equal(await hasOutline(page.locator(".star-map-toggle")), false);
    await activate('[data-compass="research"]');
    await expectRoute(page, "/research/", "galaxy", "research");
    await checkFocus(page, "#view-title");

    await pick("msr-3d");
    await expectRoute(page, "/research/?focus=msr-3d", "body", "research", "msr-3d");
    await checkFocus(page, "#msr-3d");
    assert.equal(await hasOutline(page.locator("#title-msr-3d")), false);
    await activate('[data-language="zh"]');
    await expectRoute(page, "/research/?focus=msr-3d&lang=zh", "body", "research", "msr-3d");
    assert.equal(await page.locator("html").getAttribute("lang"), "zh-CN");
    assert.equal(await hasOutline(page.locator('[data-language="zh"]')), false);

    await activate('.body-marker[data-marker="surface"]');
    const nextBody = "/research/?focus=surface&lang=zh";
    await expectRoute(page, nextBody, "body", "research", "surface");
    await checkFocus(page, "#surface");
    await pick("earth");
    await expectRoute(page, "/?lang=zh", "universe");
    await checkFocus(page, "#home-title");
    await page.goBack();
    await expectRoute(page, nextBody, "body", "research", "surface");
    await checkFocus(page, "#surface");
    await page.goForward();
    await expectRoute(page, "/?lang=zh", "universe");
    await checkFocus(page, "#home-title");

    await activate('.galaxy-label[data-marker="research"]');
    await expectRoute(page, "/research/?lang=zh", "galaxy", "research");
    await page.keyboard.press("Escape");
    await expectRoute(page, "/?lang=zh", "universe");
    await checkFocus(page, "#home-title");
  });
}

test("scene drags do not select titles or drag labels, but card copy stays selectable", async t => {
  const { page } = await open(t, { reducedMotion: "reduce" });
  const userSelect = selector => page.locator(selector).evaluate(element => getComputedStyle(element).userSelect);
  const drag = async (x, y, endX) => {
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(endX, y, { steps: 6 });
    await page.mouse.up();
  };
  await load(page, "/", "universe");
  for (const selector of [".universe-canvas", "#home-title", ".globe-hint", '.galaxy-label[data-marker="research"]']) {
    assert.equal(await userSelect(selector), "none");
  }
  const title = await page.locator("#home-title").boundingBox();
  await drag(title.x, title.y + title.height / 2, title.x + title.width);
  assert.equal(await page.evaluate(() => getSelection().toString()), "");
  const label = page.locator('.galaxy-label[data-marker="research"] .label-text');
  assert.equal(await label.evaluate(element => element.dispatchEvent(new DragEvent("dragstart", {
    bubbles: true, cancelable: true,
  }))), false);

  await load(page, "/research/?focus=msr-3d", "body", "research", "msr-3d");
  assert.equal(await userSelect("#title-msr-3d"), "none");
  const copy = await page.locator("#msr-3d .body-card p").first().boundingBox();
  await drag(copy.x + 2, copy.y + 7, copy.x + copy.width / 2);
  assert.ok((await page.evaluate(() => getSelection().toString())).includes("orange cat"));
});

test("reduced motion cuts immediately and the pause control stops ambient rendering", async t => {
  const { page } = await open(t, { reducedMotion: "reduce" });
  await load(page, "/research/", "galaxy", "research");
  assert.equal(await page.getByRole("button", { name: "Rotation disabled by reduced motion" }).isDisabled(), true);
  const label = page.locator('[data-marker="msr-3d"]');
  const markerPosition = () => label.evaluate(element => element.style.transform);
  const initial = await markerPosition();
  await page.waitForTimeout(300);
  assert.equal(await markerPosition(), initial);
  await compass(page, "Trajectory").click();
  await expectRoute(page, "/trajectory/", "galaxy", "trajectory");
  assert.equal(await inFlight(page), null);
  await compass(page, "Research").click();
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.waitForFunction(old => document.querySelector('[data-marker="msr-3d"]').style.transform !== old, initial);
  await page.getByRole("button", { name: "Pause rotation" }).click();
  const pause = page.getByRole("button", { name: "Resume rotation" });
  assert.equal(await pause.getAttribute("aria-pressed"), "true");
  await page.waitForTimeout(60);
  const paused = await markerPosition();
  await page.waitForTimeout(300);
  assert.equal(await markerPosition(), paused);
  await pause.click();
  await page.waitForFunction(old => document.querySelector('[data-marker="msr-3d"]').style.transform !== old, paused);
});

test("a hidden document suspends WebGL work and resumes without replacing the scene", async t => {
  const { page } = await open(t);
  await load(page, "/research/", "galaxy", "research");
  await page.evaluate(() => {
    const canvas = document.querySelector("canvas");
    const gl = canvas.getContext("webgl2");
    const clear = gl.clear.bind(gl);
    window.clearCount = 0;
    gl.clear = (...args) => { clearCount++; clear(...args); };
    window.setHidden = hidden => {
      Object.defineProperty(document, "hidden", { configurable: true, value: hidden });
      document.dispatchEvent(new Event("visibilitychange"));
    };
  });
  await page.waitForFunction(() => clearCount > 2);
  const count = await page.evaluate(() => { setHidden(true); return clearCount; });
  await page.waitForTimeout(300);
  assert.equal(await page.evaluate(() => clearCount), count);
  await page.evaluate(() => setHidden(false));
  await page.waitForFunction(old => clearCount > old + 2, count);
});

test("WebGL disabled and JavaScript disabled keep the full portfolio legible", async t => {
  const { context, page } = await open(t);
  await context.addInitScript(() => {
    const getContext = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (kind, ...args) {
      return kind.startsWith("webgl") ? null : getContext.call(this, kind, ...args);
    };
  });
  await page.goto(base + "/trajectory/?focus=51world");
  await page.waitForSelector('html[data-renderer="static"]', { state: "attached" });
  assert.equal(await page.locator("canvas").isVisible(), false);
  assert.equal(await page.locator("main article:visible").count(), allBodies.length);
  assert.match(await page.locator("main").textContent(), /dynamic scene reconstruction and vehicle relighting/);
  assert.equal(await page.locator('[id="51world"]').getAttribute("data-selected"), "true");
  for (const sector of sectors) for (const body of sector.bodies) await checkCards(page, body);
  await page.getByRole("navigation", { name: "Portfolio sectors" }).getByRole("link", { name: /Research 01 \/ Publications/ }).click();
  await page.waitForURL(base + "/research/");
  assert.equal(await page.getByRole("link", { name: "Project page" }).isVisible(), true);

  const { page: noScripts } = await open(t, { javaScriptEnabled: false });
  await noScripts.goto(base + "/trajectory/?focus=shu");
  for (const body of sectors[1].bodies) await checkCards(noScripts, body);
  await noScripts.goto(base + "/agent-lab/");
  assert.equal(await noScripts.locator("main article:visible").count(), allBodies.length);
  assert.equal(await noScripts.locator("#agent-lab").evaluate(section => getComputedStyle(section).order), "-1");
  for (const body of agentLab.bodies) await checkCards(noScripts, body);
  await noScripts.getByRole("link", { name: "Switch to Chinese" }).click();
  await noScripts.waitForURL(base + "/zh/agent-lab/");
  assert.equal(await noScripts.locator("html").getAttribute("lang"), "zh-CN");
  assert.equal(await noScripts.getByRole("heading", { name: "智能体实验室", level: 1 }).isVisible(), true);
  for (const body of agentLab.bodies) await checkCards(noScripts, body, "zh");
  await noScripts.goto(base + "/experience/");
  await noScripts.waitForURL(base + "/trajectory/#51world");
  assert.equal(await noScripts.locator('[id="51world"]').isVisible(), true);
});

test("canonical sitemap lists the English and Chinese Agent Lab routes", async () => {
  const sitemap = await fetch(base + "/sitemap.xml");
  assert.equal(sitemap.status, 200);
  assert.match(await sitemap.text(), /<loc>https:\/\/sparklingpumpkin\.github\.io\/agent-lab\/<\/loc>[\s\S]+<loc>https:\/\/sparklingpumpkin\.github\.io\/zh\/agent-lab\/<\/loc>/);
});

test("language switches in place, localizes the whole view, and persists with query overrides", async t => {
  const { page, context } = await open(t, { reducedMotion: "reduce" });
  await load(page, "/trajectory/?focus=zjut", "body", "trajectory", "zjut");
  await page.evaluate(() => { window.sameCanvas = document.querySelector("canvas"); });
  await page.getByRole("link", { name: "Switch to Chinese" }).click();
  await expectRoute(page, "/trajectory/?focus=zjut&lang=zh", "body", "trajectory", "zjut");
  assert.equal(await page.locator("html").getAttribute("lang"), "zh-CN");
  assert.equal(await page.title(), "浙江工业大学 — 傅迦南");
  assert.match(await page.locator('meta[name="description"]').getAttribute("content"), /数学与应用数学/);
  assert.equal(await page.locator('meta[property="og:title"]').getAttribute("content"), await page.title());
  assert.equal(await page.getByRole("link", { name: "傅迦南" }).isVisible(), true);
  assert.equal(await page.getByRole("navigation", { name: "星图" }).getByRole("link", { name: "上海大学" }).isVisible(), true);
  assert.match(await page.locator("#view-instructions").textContent(), /切换天体/);
  assert.equal(await page.getByRole("button", { name: /已按减少动态效果偏好/ }).isDisabled(), true);
  await checkCards(page, sectors[1].bodies[0], "zh");
  assert.equal(await page.evaluate(() => sameCanvas === document.querySelector("canvas") &&
    performance.getEntriesByType("navigation").length === 1), true);
  await page.getByRole("navigation", { name: "星图" }).getByRole("link", { name: "上海大学" }).click();
  await expectRoute(page, "/trajectory/?focus=shu&lang=zh", "body", "trajectory", "shu");
  const second = await context.newPage();
  await load(second, "/research/", "galaxy", "research");
  assert.equal(await second.title(), "科研 — 傅迦南");
  await load(second, "/research/?lang=en", "galaxy", "research");
  assert.equal(await second.title(), "Research — Jianan Fu");
  await load(second, "/beyond-research/?lang=zh", "galaxy", "beyond-research");
  assert.equal(await second.title(), "科研之外 — 傅迦南");
  await second.getByRole("link", { name: "切换至英文" }).click();
  await expectRoute(second, "/beyond-research/?lang=en", "galaxy", "beyond-research");
  assert.equal(await second.locator("html").getAttribute("lang"), "en");
});

test("language changes stagger the copy, glide the indicator and resize the cards without replacing the scene", async t => {
  const { page } = await open(t, { viewport: { width: 393, height: 852 } });
  await load(page, "/research/?focus=msr-3d&lang=en", "body", "research", "msr-3d");
  await page.evaluate(() => document.fonts.ready);
  await rendered(page);
  const { frames, sameCanvas, duration } = await page.evaluate(() => new Promise(resolve => {
    const control = document.querySelector(".language-switch");
    const card = document.querySelector("#msr-3d .body-card");
    const canvas = document.querySelector("canvas");
    const started = performance.now(), frames = [];
    const snapshot = () => ({
      lang: document.documentElement.lang,
      height: card.getBoundingClientRect().height,
      stripe: getComputedStyle(control, "::before").translate,
      motion: document.getAnimations().filter(animation => animation.id.startsWith("locale-"))
        .map(animation => ({ id: animation.id, delay: animation.effect.getTiming().delay,
          bodyLink: animation.effect.target.matches(".body-link"),
          venue: animation.effect.target.matches(".planet-venue") })),
    });
    const frame = () => {
      const sample = snapshot();
      frames.push(sample);
      if (sample.lang === "zh-CN" && !sample.motion.length) {
        resolve({ frames, duration: performance.now() - started, sameCanvas: document.querySelector("canvas") === canvas });
      } else if (performance.now() - started > 1500) throw new Error("The language transition did not finish");
      else requestAnimationFrame(frame);
    };
    frames.push(snapshot());
    control.querySelector('[data-language="zh"]').click();
    requestAnimationFrame(frame);
  }));
  assert.ok(sameCanvas && duration > 250 && duration < 440, `Language switch took ${duration.toFixed(1)} ms`);
  assert.ok(frames.some(frame => frame.lang === "en" && frame.motion.some(animation => animation.id === "locale-out")));
  for (const id of ["locale-out", "locale-in"]) {
    assert.ok(frames.some(frame => frame.motion.some(animation => animation.id === id && animation.bodyLink)));
    assert.ok(frames.some(frame => frame.motion.some(animation => animation.id === id && animation.venue)));
  }
  assert.ok(frames.some(frame => frame.lang === "zh-CN" && new Set(frame.motion.filter(animation =>
    animation.id === "locale-in").map(animation => animation.delay)).size > 2));
  const start = frames[0].height, end = frames.at(-1).height;
  assert.ok(Math.abs(start - end) > 5 && frames.some(frame => frame.motion.some(animation => animation.id === "locale-size") &&
    frame.height > Math.min(start, end) + 1 && frame.height < Math.max(start, end) - 1));
  assert.equal(frames.at(-1).stripe, "100%");
  assert.ok(frames.some(frame => frame.stripe !== "none" && frame.stripe !== "100%"));
  await expectRoute(page, "/research/?focus=msr-3d&lang=zh", "body", "research", "msr-3d");
  await page.emulateMedia({ reducedMotion: "reduce" });
  const instantaneous = await page.evaluate(() => {
    document.querySelector('[data-language="en"]').click();
    return document.documentElement.lang === "en" && !document.getAnimations().some(animation => animation.id.startsWith("locale-"));
  });
  assert.equal(instantaneous, true);
});

async function exposeScene(page) {
  await page.route("**/assets/atlas-scene.js?*", async request => {
    const response = await request.fetch();
    const hook = `testTurn(id, front) {
      const { turn, grab: group, spin, phase, screen } = anchors.get(id);
      if (!turn) return { phase };
      const velocity = Math.hypot(turn.vx, turn.vy);
      const orientation = group ? spin.getWorldQuaternion(new T.Quaternion()) : earthOrientation;
      const point = front ? new T.Vector3(...front) : group ? group.worldToLocal(camera.position.clone()).normalize() :
        new T.Vector3(0, 0, 1).applyQuaternion(earthOrientation.clone().invert());
      const projected = group ? group.localToWorld(point.clone()).project(camera) : point.clone().applyQuaternion(earthOrientation);
      return { front: point.toArray(), x: group ? (projected.x / 2 + .5) * width : screen.x + projected.x * screen.r,
        y: group ? (.5 - projected.y / 2) * height : screen.y - projected.y * screen.r,
        phase: turn.phase, velocity, quaternion: turn.rotation.toArray(), at: performance.now(),
        resetElapsed: turn.resetElapsed, held: turn.held,
        spinAxis: new T.Vector3(0, 1, 0).applyQuaternion(orientation).toArray() };
    },
    testDisc(id) {
      const { wheel, wheelTrack, whorl, plane, bodies } = anchors.get(id);
      return { camera: camera.matrixWorld.toArray(), fov: camera.fov, angle: wheel.rotation.z,
        visible: wheelTrack.visible && whorl.visible, coordinates: bodies.map(body =>
          plane.worldToLocal(body.anchor.getWorldPosition(new T.Vector3())).toArray()) };
    },
    testFormation(id) {
      const { wheel, wheelTrack, bodies } = anchors.get(id);
      return { wheel: wheel.matrixWorld.toArray(), track: wheelTrack.matrixWorld.toArray(),
        bodies: bodies.map(({ id, turn, anchor, spin, ring }) => ({
          id, phase: turn.phase, held: turn.held, velocity: Math.hypot(turn.vx, turn.vy), reset: turn.resetElapsed,
          grab: turn.rotation.toArray(), position: anchor.getWorldPosition(new T.Vector3()).toArray(),
          orientation: spin.getWorldQuaternion(new T.Quaternion()).toArray(),
          ring: ring?.getWorldQuaternion(new T.Quaternion()).toArray(),
        })) };
    },
    testMaterial(id) {
      const { surface, anchor, aura, cloud, spin } = anchors.get(id);
      const { material, geometry } = cloud;
      return { name: material.name, tint: material.uniforms.uTint.value.toArray(),
        budget: geometry.instanceCount, total: geometry.getAttribute("center").count,
        additive: material.blending === T.AdditiveBlending, depthWrite: surface.material.depthWrite,
        halo: aura.scale.x, sizeShader: material.vertexShader, glowShader: material.fragmentShader,
        haloShader: aura.material.fragmentShader, surfaceShader: surface.material.fragmentShader,
        lines: spin.children.some(child => "uPattern" in child.material.uniforms), visible: anchor.visible };
    },
    testLight(id, omitCloud) {
      const { cloud, screen } = anchors.get(id);
      cloud.visible = !omitCloud;
      return new Promise(resolve => {
        testRead = () => {
          const dpr = state.dpr.value, r = Math.floor(screen.r * dpr * .85), size = r * 2;
          const pixels = new Uint8Array(size * size * 4);
          gl.readPixels(Math.round(screen.x * dpr) - r, canvas.height - Math.round(screen.y * dpr) - r,
            size, size, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
          const light = [];
          for (let y = -r; y < r; y++) for (let x = -r; x < r; x++) {
            if (x*x + y*y < r*r) light.push(pixels[((y + r) * size + x + r) * 4 + 1]);
          }
          cloud.visible = true;
          testRead = undefined;
          resolve(light);
        };
        request();
      });
    },
    testIntroField(time) {
      testIntroTime = time;
      return new Promise(resolve => {
        testRead = () => {
          const w = canvas.width, h = canvas.height, pixels = new Uint8Array(w * h * 4);
          gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
          const corners = [];
          for (const [left, bottom] of [[0,0], [.82,0], [0,.82], [.82,.82]]) {
            let bright = 0;
            for (let y = Math.floor(h * bottom); y < h * (bottom + .18); y++) {
              for (let x = Math.floor(w * left); x < w * (left + .18); x++) {
                if (pixels[(y * w + x) * 4 + 1] > 65) bright++;
              }
            }
            corners.push(bright);
          }
          testIntroTime = testRead = undefined;
          resolve(corners);
        };
        request();
      });
    },
    testRing(id, ignoreDepth) {
      const { ring, viewDepth, screen } = anchors.get(id);
      ring.material.fragmentShader = "void main() { gl_FragColor = vec4(1., 0., 0., 1.); }";
      ring.material.needsUpdate = true;
      ring.material.depthTest = !ignoreDepth;
      const probes = {};
      for (let i = 0; i < 128; i++) {
        const theta = i * Math.PI / 64;
        const position = ring.localToWorld(new T.Vector3(1.26 * Math.cos(theta), 1.26 * Math.sin(theta), 0));
        const z = position.clone().applyMatrix4(camera.matrixWorldInverse).z;
        const point = position.project(camera);
        const x = (point.x / 2 + .5) * width, y = (.5 - point.y / 2) * height;
        if (Math.hypot(x - screen.x, y - screen.y) < screen.r * .93 && Math.abs(z + viewDepth) > .05) {
          probes[z > -viewDepth ? "front" : "back"] = [x, y];
        }
      }
      return new Promise(resolve => {
        testRead = () => {
          const result = {};
          const rgba = new Uint8Array(4);
          for (const [key, [x, y]] of Object.entries(probes)) {
            gl.readPixels(Math.floor(x * state.dpr.value), canvas.height - 1 - Math.floor(y * state.dpr.value),
              1, 1, gl.RGBA, gl.UNSIGNED_BYTE, rgba);
            result[key] = [...rgba];
          }
          testRead = undefined;
          resolve({ ...result, alignment: Math.abs(new T.Vector3(0, 0, 1).transformDirection(ring.matrixWorld)
            .dot(new T.Vector3(0, 1, 0).transformDirection(ring.parent.matrixWorld))) });
        };
        request();
      });
    },`;
    const source = await response.text();
    assert.ok(source.includes("setRoute, setMotion, startIntro"));
    await request.fulfill({ response, body: source
      .replace("let hasFirstFrame", "let testRead, testIntroTime; let hasFirstFrame")
      .replace("const intro = introStart === undefined ? 1 : introStart === null ? 0 : clamp((now - introStart) / introDuration, 0, 1);",
        "const intro = testIntroTime ?? (introStart === undefined ? 1 : introStart === null ? 0 : clamp((now - introStart) / introDuration, 0, 1));")
      .replace("renderer.render(scene, camera);", "renderer.render(scene, camera); testRead?.();")
      .replace("setRoute, setMotion, startIntro", `${hook} setRoute, setMotion, startIntro`) });
  });
  await page.route("**/assets/atlas.js?*", async request => {
    const response = await request.fetch();
    const hook = `\nwindow.testAtlas = {
      project: id => renderer.project(id, {}),
      pick: (x, y) => renderer.pick(x, y)?.id ?? null,
      turn: (id, front) => renderer.testTurn(id, front),
      disc: (...args) => renderer.testDisc(...args),
      formation: id => renderer.testFormation(id),
      material: id => renderer.testMaterial(id),
      light: (...args) => renderer.testLight(...args),
      introField: time => renderer.testIntroField(time),
      ring: (...args) => renderer.testRing(...args),
    };`;
    await request.fulfill({ response, body: await response.text() + hook });
  });
}

const projected = (page, id) => page.evaluate(id => testAtlas.project(id), id);
const picked = (page, x, y) => page.evaluate(({ x, y }) => testAtlas.pick(x, y), { x, y });
const turn = (page, id, front) => page.evaluate(({ id, front }) => testAtlas.turn(id, front), { id, front });
const rendered = page => page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));

async function pixelDifference(page, before, after) {
  if (before.equals(after)) return 0;
  return page.evaluate(async images => {
    const data = await Promise.all(images.map(async image => {
      const bitmap = await createImageBitmap(await (await fetch(`data:image/png;base64,${image}`)).blob());
      const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
      const context = canvas.getContext("2d");
      context.drawImage(bitmap, 0, 0);
      return context.getImageData(0, 0, bitmap.width, bitmap.height).data;
    }));
    return data[0].reduce((sum, channel, i) => sum + Math.abs(channel - data[1][i]), 0) / data[0].length;
  }, [before.toString("base64"), after.toString("base64")]);
}

test("dragging spins Earth and individual planets but never rotates their galaxy", async t => {
  const { page } = await open(t, { reducedMotion: "reduce" });
  await exposeScene(page);
  await load(page, "/", "universe");
  await page.addStyleTag({ content: ".cursor { display: none !important; }" });
  const stable = () => page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  const screenshot = clip => page.screenshot({ scale: "css", clip });
  const unchanged = async (before, clip) => {
    const difference = await pixelDifference(page, before, await screenshot(clip));
    assert.ok(difference < .09, `Unselected object pixels changed by ${difference.toFixed(3)}`);
  };
  const changed = async (before, clip) => {
    const difference = await pixelDifference(page, before, await screenshot(clip));
    assert.ok(difference > .5, `Selected object pixels only changed by ${difference.toFixed(3)}`);
  };
  const drag = async (x, y, dx, dy, whileHeld) => {
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + dx, y + dy, { steps: 4 });
    if (whileHeld) {
      await stable();
      await whileHeld();
    }
    await page.mouse.up();
    await stable();
  };
  const earth = await projected(page, "earth");
  const cluster = await projected(page, "research");
  const small = await projected(page, "msr-3d");
  assert.equal(await picked(page, earth.x, earth.y), "earth");
  assert.equal(await picked(page, cluster.x, cluster.y), "research");
  assert.equal(await picked(page, small.x, small.y), "msr-3d");
  const earthClip = { x: 650, y: 300, width: 140, height: 110 };
  const planetClip = { x: Math.floor(small.x) - 7, y: Math.floor(small.y) - 7, width: 14, height: 14 };
  const before = await screenshot(earthClip);
  const beforeSmall = await screenshot(planetClip);
  assert.equal(await picked(page, 600, 150), null);
  await drag(600, 150, 100, 25);
  await unchanged(before, earthClip);
  await drag(earth.x, earth.y - 20, 85, 10, () => changed(before, earthClip));
  await unchanged(before, earthClip);
  await unchanged(beforeSmall, planetClip);
  assert.deepEqual(await projected(page, "msr-3d"), small);

  const afterEarth = await screenshot(earthClip);
  await drag(small.x, small.y, 72, 26, async () => {
    assert.ok((await turn(page, "msr-3d")).quaternion[3] < .99, "Dragging the mini planet turns only its own axis");
    assert.deepEqual(await projected(page, "msr-3d"), small);
  });
  await unchanged(afterEarth, earthClip);
  assert.deepEqual(await projected(page, "msr-3d"), small);
  assert.equal(await page.locator("html").getAttribute("data-level"), "universe");

  await drag(cluster.x + cluster.r * .57, cluster.y, -cluster.r * .57, cluster.r * .64);
  assert.deepEqual(await projected(page, "research"), cluster);
  assert.deepEqual(await projected(page, "msr-3d"), small);
  await unchanged(afterEarth, earthClip);
  await page.mouse.click(cluster.x, cluster.y);
  await expectRoute(page, "/research/", "galaxy", "research");
  await stable();
  const focused = await projected(page, "msr-3d");
  await page.mouse.click(focused.x, focused.y);
  await expectRoute(page, "/research/?focus=msr-3d", "body", "research", "msr-3d");
  await stable();
  const body = await projected(page, "msr-3d");
  const bodyClip = { x: Math.floor(body.x) - 40, y: Math.floor(body.y) - 40, width: 80, height: 80 };
  const bodyBefore = await screenshot(bodyClip);
  await drag(body.x, body.y, 105, 25, () => changed(bodyBefore, bodyClip));
  assert.deepEqual(await projected(page, "msr-3d"), body);
  assert.equal(await page.locator("html").getAttribute("data-focus"), "msr-3d");
});

test("a body flick coasts on its own axis while ambient motion is paused", async t => {
  const { page } = await open(t);
  await exposeScene(page);
  await load(page, "/research/?focus=msr-3d", "body", "research", "msr-3d");
  await page.getByRole("button", { name: "Pause rotation" }).click();
  const body = await projected(page, "msr-3d");
  await page.mouse.move(body.x, body.y);
  await page.mouse.down();
  await page.mouse.move(body.x + 95, body.y + 20, { steps: 4 });
  await page.mouse.up();
  const released = await turn(page, "msr-3d");
  await page.waitForTimeout(140);
  const coasting = await turn(page, "msr-3d");
  assert.ok(released.velocity > coasting.velocity && coasting.velocity > 0,
    JSON.stringify({ released: released.velocity, coasting: coasting.velocity, body }));
  assert.ok(axisGap(released.quaternion, coasting.quaternion) > .025, "The released body should continue spinning");
  assert.deepEqual(await projected(page, "msr-3d"), body);
});

test("mobile swipes navigate only from empty sky; object swipes rotate and taps select", async t => {
  const { context, page } = await open(t, { ...devices["iPhone 13"], reducedMotion: "reduce" });
  await exposeScene(page);
  await load(page, "/", "universe");
  const cdp = await context.newCDPSession(page);
  const swipe = async (x1, x2, y) => {
    const point = x => [{ x, y }];
    await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: point(x1) });
    for (let i = 1; i <= 5; i++) {
      await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: point(x1 + (x2 - x1) * i / 5) });
    }
    await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  };
  const earth = await projected(page, "earth");
  await swipe(earth.x + 45, earth.x - 55, earth.y);
  await expectRoute(page, "/", "universe");
  async function emptySwipe(direction) {
    await rendered(page);
    const [x, y] = await page.evaluate(direction => {
      for (const y of [170, 212, 104, 430, 495, 540]) {
        for (const x of direction < 0 ? [190, 260, 135, 305] : [190, 125, 250, 85]) {
          if (document.elementFromPoint(x, y)?.matches(".universe-canvas") && !testAtlas.pick(x, y)) return [x, y];
        }
      }
      throw new Error("No empty sky touch target");
    }, direction);
    await swipe(x, x + direction * 105, y);
  }
  await emptySwipe(-1);
  await expectRoute(page, "/research/", "galaxy", "research");
  await rendered(page);
  const body = await projected(page, "msr-3d");
  const labels = await page.locator(".body-marker:visible").evaluateAll(links => links.map(link => ({
    id: link.dataset.marker, center: link.getBoundingClientRect().x + link.getBoundingClientRect().width / 2,
    top: link.getBoundingClientRect().top, bottom: link.getBoundingClientRect().bottom,
  })));
  assert.equal(labels.length, 3);
  for (const [i, label] of labels.entries()) {
    const point = await projected(page, label.id);
    assert.ok(Math.abs(label.center - point.x) < 1);
    assert.ok(label.top > point.y + point.r);
    if (i > 0) assert.ok(label.top > labels[i - 1].bottom);
  }
  const toggle = page.getByRole("button", { name: "Star map" });
  assert.equal(await compass(page, "Research").isVisible(), false);
  await toggle.tap();
  const menu = await page.getByRole("navigation", { name: "Star map" }).boundingBox();
  const header = await page.locator(".site-header").boundingBox();
  assert.ok(menu.y > header.y + header.height);
  assert.equal(await compass(page, "Research").getAttribute("aria-current"), "page");
  await toggle.tap();
  await swipe(body.x, body.x - 65, body.y);
  await expectRoute(page, "/research/", "galaxy", "research");
  await emptySwipe(-1);
  await expectRoute(page, "/trajectory/", "galaxy", "trajectory");
  await emptySwipe(1);
  await expectRoute(page, "/research/", "galaxy", "research");
  await emptySwipe(1);
  await expectRoute(page, "/agent-lab/", "galaxy", "agent-lab");
  await emptySwipe(-1);
  await expectRoute(page, "/research/", "galaxy", "research");
  const marker = page.locator('[data-marker="msr-3d"]');
  await marker.tap();
  await expectRoute(page, "/research/?focus=msr-3d", "body", "research", "msr-3d");
  assert.equal(await page.getByRole("link", { name: "Project page" }).isVisible(), true);
  await page.goBack();
  await expectRoute(page, "/research/", "galaxy", "research");
  await rendered(page);
  const point = await projected(page, "msr-3d");
  await page.touchscreen.tap(point.x, point.y);
  await expectRoute(page, "/research/?focus=msr-3d", "body", "research", "msr-3d");
  await rendered(page);
  await emptySwipe(-1);
  await expectRoute(page, "/research/?focus=surface", "body", "research", "surface");
  assert.ok(await page.evaluate(() => {
    const canvas = document.querySelector("canvas");
    return canvas.width / innerWidth <= 1.5 && document.documentElement.scrollWidth === innerWidth;
  }));
});

test("the intro can be skipped and is absent with reduced motion", async t => {
  const { page } = await open(t);
  await load(page, "/", "universe");
  const skip = page.getByRole("button", { name: "Skip intro" });
  assert.equal(await page.locator("#home-title").evaluate(title => getComputedStyle(title).opacity), "0");
  assert.equal(await skip.isVisible(), true);
  await skip.click();
  assert.equal(await page.locator("html").getAttribute("data-intro"), null);
  await checkFocus(page, "#home-title");
  await page.getByRole("link", { name: /Agent Lab 04/ }).click();
  await expectRoute(page, "/agent-lab/", "galaxy", "agent-lab");

  const { page: reduced } = await open(t, { reducedMotion: "reduce" });
  await load(reduced, "/", "universe");
  assert.equal(await reduced.locator("html").getAttribute("data-intro"), null);
  assert.equal(await reduced.getByRole("button", { name: "Skip intro" }).isVisible(), false);
});

test("the intro scatters luminous points into all four corners before gathering on wide and portrait screens", async t => {
  const { page } = await open(t, { reducedMotion: "reduce" });
  await exposeScene(page);
  await load(page, "/", "universe");
  for (const [width, height] of [[1680, 720], [393, 852]]) {
    await page.setViewportSize({ width, height });
    await rendered(page);
    const { initial, early, settled } = await page.evaluate(async () => ({
      initial: await testAtlas.introField(0),
      early: await testAtlas.introField(.24),
      settled: await testAtlas.introField(1),
    }));
    for (let i = 0; i < initial.length; i++) {
      assert.ok(initial[i] > settled[i] + 30 && early[i] - settled[i] < (initial[i] - settled[i]) * .35,
        `${width}x${height} corner ${i}: ${JSON.stringify({ initial, early, settled })}`);
    }
  }
});

test("narrow phones keep vertical Earth drags separate from empty-sky scrolling", async t => {
  const { context, page } = await open(t, {
    ...devices["iPhone 13"], viewport: { width: 320, height: 505 }, reducedMotion: "reduce",
  });
  await exposeScene(page);
  await load(page, "/", "universe");
  const cdp = await context.newCDPSession(page);
  async function drag(x, y, dy, whileHeld) {
    await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y }] });
    for (let i = 1; i <= 5; i++) {
      await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x, y: y + dy * i / 5 }] });
    }
    if (whileHeld) await whileHeld();
    await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  }
  const earth = await projected(page, "earth");
  await drag(earth.x, earth.y - 20, 44, async () => assert.ok((await turn(page, "earth")).quaternion[0] > .125));
  assert.deepEqual((await turn(page, "earth")).quaternion, [0, 0, 0, 1]);
  assert.equal(await page.evaluate(() => scrollY), 0);
  await drag(7, 420, -90);
  assert.ok(await page.evaluate(() => scrollY > 0));
  assert.equal(await page.locator("html").getAttribute("data-route"), "home");
});

test("body labels use the current frame projection without flipping", async t => {
  const { page } = await open(t);
  await exposeScene(page);
  await load(page, "/research/", "galaxy", "research");
  const result = await page.evaluate(async () => {
    const getSample = () => [...document.querySelectorAll("#research .body-marker")].map(link => {
      const { x, y, width } = link.getBoundingClientRect(), point = testAtlas.project(link.dataset.marker);
      return { x: point.x, dx: x + width / 2 - point.x, dy: y - point.y - point.r, transform: link.style.transform };
    });
    const collected = [];
    for (let i = 0; i < 12; i++) {
      await new Promise(resolve => requestAnimationFrame(resolve));
      collected.push(getSample());
    }
    return collected;
  });
  assert.notEqual(result[0][0].x, result.at(-1)[0].x);
  for (const frame of result) for (const point of frame) {
    assert.ok(Math.abs(point.dx) < .05 && Math.abs(point.dy - 12) < .05, JSON.stringify(point));
    assert.match(point.transform, /translate3d\(\d+\.\d+px,/);
  }
  await page.getByRole("button", { name: "Pause rotation" }).click();
  await page.getByRole("link", { name: "MSR-3D", exact: true }).click();
  await settled(page);
  const title = await page.locator("#title-msr-3d").boundingBox();
  const copy = await page.locator("#msr-3d .body-notes").boundingBox();
  const point = await projected(page, "msr-3d");
  assert.ok(Math.abs(title.x + title.width / 2 - point.x) < .1 && copy.x > point.x + point.haloR);
});

test("body navigation wraps with the arrows and neighboring planets; Earth returns home", async t => {
  const { page } = await open(t, { reducedMotion: "reduce" });
  await exposeScene(page);
  await load(page, "/research/?focus=msr-3d", "body", "research", "msr-3d");
  await page.keyboard.press("ArrowLeft");
  await expectRoute(page, "/research/?focus=simulation", "body", "research", "simulation");
  await page.keyboard.press("ArrowRight");
  await expectRoute(page, "/research/?focus=msr-3d", "body", "research", "msr-3d");
  await rendered(page);
  const next = await projected(page, "surface");
  await page.mouse.click(next.x, next.y);
  await expectRoute(page, "/research/?focus=surface", "body", "research", "surface");
  await rendered(page);
  const earth = await projected(page, "earth");
  await page.mouse.click(earth.x, earth.y);
  await expectRoute(page, "/", "universe");
  await page.goBack();
  await expectRoute(page, "/research/?focus=surface", "body", "research", "surface");
});

test("star map names appear on hover and keyboard focus; the current location stays marked", async t => {
  const { page } = await open(t, { reducedMotion: "reduce" });
  await load(page, "/research/?focus=msr-3d", "body", "research", "msr-3d");
  const trajectory = compass(page, "Trajectory");
  const name = trajectory.locator(".compass-name");
  assert.equal(await name.isVisible(), false);
  await trajectory.hover();
  assert.equal(await name.isVisible(), true);
  await page.mouse.move(700, 100);
  await compass(page, "Research").focus();
  await page.keyboard.press("Shift+Tab");
  await trajectory.focus();
  assert.equal(await name.isVisible(), true);
  assert.equal(await compass(page, "Research").getAttribute("aria-current"), "page");
  assert.equal(await trajectory.getAttribute("aria-current"), null);
  assert.equal(await page.locator("#compass-position").textContent(), "01.01");
  const currentBody = page.locator(".compass-bodies:visible a[aria-current]");
  assert.equal(await currentBody.getAttribute("data-compass-body"), "msr-3d");
  assert.ok(Number(await currentBody.locator(".chart-dot").evaluate(dot => getComputedStyle(dot, "::before").opacity)) > .7);
  const surface = page.getByRole("navigation", { name: "Star map" }).getByRole("link", { name: "Texture Enhancement for 3D Reconstruction" });
  await surface.focus();
  await page.keyboard.press("Enter");
  await expectRoute(page, "/research/?focus=surface", "body", "research", "surface");
});

test("overview previews orbit, slow on hover, and freeze with pause", async t => {
  const { page } = await open(t);
  await exposeScene(page);
  await load(page, "/", "universe");
  await page.getByRole("button", { name: "Skip intro" }).click();
  const target = await projected(page, "research");
  const bodyBefore = await projected(page, "msr-3d");
  const before = await turn(page, "research");
  await page.waitForTimeout(300);
  const normal = (await turn(page, "research")).phase - before.phase;
  const bodyAfter = await projected(page, "msr-3d");
  assert.ok(Math.hypot(bodyAfter.x - bodyBefore.x, bodyAfter.y - bodyBefore.y) > .5);
  await page.mouse.move(target.x, target.y);
  await rendered(page);
  const hoveredStart = await turn(page, "research");
  await page.waitForTimeout(300);
  const slow = (await turn(page, "research")).phase - hoveredStart.phase;
  assert.ok(slow > 0 && slow < normal * .4, `normal ${normal}, hovered ${slow}`);
  assert.ok(await page.locator('[data-system="research"]').evaluate(slot => slot.classList.contains("is-hovered")));
  await page.getByRole("button", { name: "Pause rotation" }).click();
  const frozen = await projected(page, "msr-3d");
  await page.waitForTimeout(220);
  assert.deepEqual(await projected(page, "msr-3d"), frozen);
});

test("grabs respect screen direction and radius without pointerdown jumps; release decays and spin blends in", async t => {
  const { page } = await open(t);
  await exposeScene(page);
  await load(page, "/research/?focus=msr-3d", "body", "research", "msr-3d");
  const id = "msr-3d";
  const body = await projected(page, id);
  await page.mouse.move(body.x, body.y);
  const initial = await turn(page, id);
  await page.mouse.down();
  await rendered(page);
  const held = await turn(page, id, initial.front);
  assert.deepEqual(held.quaternion, initial.quaternion);
  await page.mouse.move(body.x + 23, body.y + 13, { steps: 4 });
  await rendered(page);
  const dragged = await turn(page, id, initial.front);
  assert.equal(dragged.phase, held.phase);
  assert.ok(Math.abs(dragged.x - initial.x - 23) < 1, JSON.stringify(dragged));
  assert.ok(Math.abs(dragged.y - initial.y - 13) < 1, JSON.stringify(dragged));
  await page.mouse.move(body.x + 88, body.y + 17, { steps: 4 });
  await page.mouse.up();
  const release = await turn(page, id);
  assert.ok(release.velocity > .35 && release.velocity <= 3.6001);
  await page.waitForTimeout(180);
  const coast = await turn(page, id);
  assert.ok(coast.velocity < release.velocity && coast.velocity > 0);
  assert.notDeepEqual(coast.quaternion, release.quaternion);
  assert.equal(coast.phase, dragged.phase);
  const resumed = await page.waitForFunction(phase => {
    const state = testAtlas.turn("msr-3d");
    return state.phase > phase && state;
  }, coast.phase);
  assert.notEqual((await resumed.jsonValue()).resetElapsed, undefined, "Spin resumes before the axis finishes settling");
});

test("Earth and a small body ease out to their original poles in about 200 ms, without overshoot", async t => {
  const { page } = await open(t);
  await exposeScene(page);
  for (const [path, id, level, sector] of [
    ["/", "earth", "universe", "home"],
    ["/research/?focus=msr-3d", "msr-3d", "body", "research"],
  ]) {
    await load(page, path, level, sector, level === "body" ? id : "");
    if (id === "earth") await page.getByRole("button", { name: "Pause rotation" }).click();
    const initial = await turn(page, id);
    const { x, y, r } = await projected(page, id);
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + r * .24, y + r * .59, { steps: 6 });
    await rendered(page);
    assert.ok(axisGap((await turn(page, id)).spinAxis, initial.spinAxis) > .2);
    await page.waitForTimeout(115);
    await page.evaluate(id => {
      window.poleResetSamples = new Promise(resolve => {
        const samples = [];
        const frame = () => {
          const sample = testAtlas.turn(id);
          if (sample.held) { requestAnimationFrame(frame); return; }
          samples.push(sample);
          if (sample.resetElapsed === undefined) resolve(samples);
          else requestAnimationFrame(frame);
        };
        requestAnimationFrame(frame);
      });
    }, id);
    await page.mouse.up();
    const samples = await page.evaluate(() => window.poleResetSamples);
    const start = samples[0], end = samples.at(-1);
    const gaps = samples.map(sample => axisGap(sample.spinAxis, initial.spinAxis));
    assert.equal(start.velocity, 0, "A stationary release should not coast");
    assert.ok(gaps[0] > .2 && gaps.at(-1) < 1e-6, "The reset must reach the original axis without jumping");
    assert.ok(gaps.every((gap, i) => !i || gap <= gaps[i - 1] + 1e-6), "The pole must not overshoot");
    const middle = samples.findIndex(sample => sample.resetElapsed >= .075);
    assert.ok(middle > 1 && gaps[middle] > 1e-4 && gaps[middle] < gaps[0] * .46, "The return should move fastest at the start");
    if (id === "earth") assert.equal(end.phase, start.phase);
    else assert.ok(end.phase > start.phase, "Ambient spin runs while the pole eases back");
    const elapsed = end.at - start.at;
    assert.ok(elapsed > 160 && elapsed < 272, `The ${id} pole took ${elapsed.toFixed(1)} ms to settle`);
  }
});

test("a focused body flick and pole reset leave both siblings on their ambient spin", async t => {
  for (const [mode, profile] of [["mouse", {}], ["touch", devices["iPhone 13"]]]) await t.test(mode, async t => {
    const { context, page } = await open(t, profile);
    await exposeScene(page);
    await load(page, "/trajectory/?focus=zjut", "body", "trajectory", "zjut");
    const { x, y, r } = await projected(page, "zjut");
    await page.evaluate(() => {
      window.dragFrames = new Promise((resolve, reject) => {
        const frames = [];
        const start = performance.now();
        let held = false;
        const sample = now => {
          const frame = testAtlas.formation("trajectory");
          frames.push(frame);
          const [hero] = frame.bodies;
          held ||= hero.held;
          if (held && !hero.held && hero.velocity === 0 && hero.reset === undefined) resolve(frames);
          else if (now - start > 4500) reject(new Error("The focused body did not complete its flick and reset"));
          else requestAnimationFrame(sample);
        };
        requestAnimationFrame(sample);
      });
    });
    await rendered(page);

    if (mode === "mouse") {
      await page.mouse.move(x, y);
      await page.mouse.down();
      await rendered(page);
      await page.mouse.move(x + r * .46, y + r * .39, { steps: 6 });
      await page.mouse.up();
    } else {
      const cdp = await context.newCDPSession(page);
      const touch = (type, x, y) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints: type === "touchEnd" ? [] : [{ x, y }] });
      await touch("touchStart", x, y);
      await rendered(page);
      for (let i = 1; i <= 6; i++) await touch("touchMove", x + r * .46 * i / 6, y + r * .39 * i / 6);
      await touch("touchEnd");
    }

    const frames = await page.evaluate(() => window.dragFrames);
    const [first] = frames, last = frames.at(-1), hero = frame => frame.bodies[0];
    assert.ok(frames.some(frame => hero(frame).held && axisGap(hero(frame).grab, [0, 0, 0, 1]) > .15));
    assert.ok(frames.some(frame => !hero(frame).held && hero(frame).velocity > .1), "The gesture must exercise inertia");
    assert.ok(frames.some(frame => hero(frame).reset > .04), "The gesture must exercise the eased pole reset");
    assert.deepEqual(hero(last).grab, [0, 0, 0, 1]);
    assert.ok(axisGap(first.bodies[0].ring, frames.find(frame => hero(frame).held &&
      axisGap(hero(frame).grab, [0, 0, 0, 1]) > .15).bodies[0].ring) > .1, "The focused ring must follow the drag");

    for (const frame of frames) {
      assert.deepEqual(frame.wheel, first.wheel, "The wheel must stay fixed");
      assert.deepEqual(frame.track, first.track, "The visible track must stay fixed");
      for (const [i, speed] of [[1, .40], [2, .50]]) {
        const neighbor = frame.bodies[i], initial = first.bodies[i];
        assert.ok(axisGap(neighbor.position, initial.position) < 1e-9, `${neighbor.id} moved during the gesture`);
        const halfAngle = (neighbor.phase - initial.phase) * speed / 2;
        const [qx, qy, qz, qw] = initial.orientation;
        const s = Math.sin(halfAngle), c = Math.cos(halfAngle);
        const expected = [qx * c - qz * s, qy * c + qw * s, qz * c + qx * s, qw * c - qy * s];
        assert.ok(axisGap(neighbor.orientation, expected) < 1e-6, `${neighbor.id} jumped out of its ambient spin`);
      }
    }
    for (const i of [1, 2]) assert.ok(last.bodies[i].phase > first.bodies[i].phase + .3);
  });
});

test("the enlarged body spins at 35–50% speed and eases between rates during camera and wheel flights", async t => {
  const { page } = await open(t);
  await exposeScene(page);
  const collect = async action => {
    await page.evaluate(inFlight => {
      window.spinSamples = new Promise((resolve, reject) => {
        const samples = [];
        const start = performance.now();
        let landed = !inFlight, stable = 0;
        if (inFlight) addEventListener("atlasflightend", () => { landed = true; }, { once: true });
        const tick = now => {
          samples.push(testAtlas.formation("research").bodies.map(body => body.phase));
          if (landed && ++stable === 6) resolve(samples);
          else if (now - start > 2400) reject(new Error("Timed out collecting the ambient spin"));
          else requestAnimationFrame(tick);
        };
        requestAnimationFrame(tick);
      });
    }, Boolean(action));
    if (action) {
      await rendered(page);
      await action();
    }
    return page.evaluate(() => window.spinSamples);
  };
  const ratios = (frames, index) => frames.slice(1).flatMap((frame, i) => {
    const neighbor = frame[2] - frames[i][2];
    return neighbor > 0 ? [(frame[index] - frames[i][index]) / neighbor] : [];
  });
  const normal = rate => Math.abs(rate - 1) < .001;
  const slow = rate => rate >= .35 && rate <= .50;
  const transitioned = (rates, from, to) => {
    assert.ok(from(rates[0]) && to(rates.at(-1)), `Unexpected spin rates: ${rates[0]} → ${rates.at(-1)}`);
    assert.ok(rates.filter(rate => rate > .52 && rate < .92).length >= 3, "The speed should pass through intermediate rates");
    assert.ok(rates.every((rate, i) => !i || Math.abs(rate - rates[i - 1]) < .24), "The apparent speed must not jump");
  };

  await load(page, "/", "universe");
  await page.keyboard.press("Escape");
  const home = await collect();
  for (const i of [0, 1]) assert.ok(ratios(home, i).length >= 4 && ratios(home, i).every(normal));

  await load(page, "/research/", "galaxy", "research");
  const enter = await collect(() => page.locator('[data-marker="msr-3d"]').evaluate(link => link.click()));
  transitioned(ratios(enter, 0), normal, slow);
  assert.ok(ratios(enter, 1).every(normal), "The neighbor stays at normal speed during the camera flight");

  const wheel = await collect(() => page.keyboard.press("ArrowRight"));
  transitioned(ratios(wheel, 0), slow, normal);
  transitioned(ratios(wheel, 1), normal, slow);

  const exit = await collect(() => page.keyboard.press("Escape"));
  assert.ok(ratios(exit, 0).every(normal));
  transitioned(ratios(exit, 1), slow, normal);
});

test("all masks sample distinct, deterministic patterns on nested Fibonacci lattices", () => {
  const radians = Math.PI / 180;
  for (const [compact, count] of [[false, 20480], [true, 9600]]) {
    const masks = new Set();
    const tiers = new Map();
    for (const { id } of allBodies) {
      const { data, ends } = bodyLattice(id, compact);
      assert.deepEqual({ data, ends }, bodyLattice(id, compact));
      const marks = [];
      for (let point = 0, tier = 0; point < data.length / BODY_POINT_FIELDS; point++) {
        while (point >= ends[tier]) tier++;
        const [x, y, z, strength, , , kind, storedTier] = data.subarray(point * BODY_POINT_FIELDS, (point + 1) * BODY_POINT_FIELDS);
        const index = Math.round((y + 1) * count / 2 - .5);
        const [lon, lat] = fibonacciAngles(index, count).map(angle => angle * radians);
        assert.ok(Math.abs(x - Math.cos(lat) * Math.sin(lon)) < 1e-6);
        assert.ok(Math.abs(z - Math.cos(lat) * Math.cos(lon)) < 1e-6);
        assert.equal(storedTier, tier);
        assert.equal(tiers.get(index) ?? tier, tier, "The same lattice position must use the same tier on every planet");
        tiers.set(index, tier);
        if (tier === 0 && z > .15 && kind !== 1 && strength > .65) marks.push(index);
      }
      assert.ok(marks.length >= 8, `${id} must retain high-contrast marks in its home tier`);
      masks.add(marks.join(","));
    }
    assert.equal(masks.size, allBodies.length);
  }
});

test("the visible motifs cover both poles and every seam without mirrored hemispheres", () => {
  const capLimit = Math.sqrt(3) / 2;
  const directions = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];
  for (let i = 0; i < 76; i++) {
    const [lon, lat] = fibonacciAngles(i, 76).map(angle => angle * Math.PI / 180);
    directions.push([Math.cos(lat) * Math.sin(lon), Math.sin(lat), Math.cos(lat) * Math.cos(lon)]);
  }
  for (const { id } of allBodies) {
    const mask = masks[id];
    for (const fold of [
      ([x, y, z]) => [-x, y, -z], // old front/back mapping
      ([x, y, z]) => [x, y, -z],
      ([x, y, z]) => [-x, -y, -z],
    ]) {
      const difference = directions.reduce((sum, p) => sum + Math.abs(mask(p, .015) - mask(fold(p), .015)), 0);
      assert.ok(difference / directions.length > .15, `${id} must not repeat its motif on the other side`);
    }
    for (const compact of [false, true]) {
      const { data, ends } = bodyLattice(id, compact);
      for (const [x, y, z] of directions) {
        let previewCap = 0, previewBand = 0, heroCap = 0, heroBand = 0;
        for (let i = 0; i < ends.at(-1); i++) {
          const offset = i * BODY_POINT_FIELDS;
          if (data[offset + 6] === 1 || data[offset + 3] < .44) continue;
          const cosine = data[offset] * x + data[offset + 1] * y + data[offset + 2] * z;
          if (cosine > capLimit) {
            heroCap++;
            if (i < ends[0]) previewCap++;
          }
          if (Math.abs(cosine) < .1) {
            heroBand++;
            if (i < ends[0]) previewBand++;
          }
        }
        const label = `${id}, ${compact ? "compact" : "desktop"}, axis ${[x, y, z]}`;
        assert.ok(previewCap >= 2 && heroCap >= 65, `${label}: a 30-degree cap lacks motif dots`);
        assert.ok(previewBand >= 4 && heroBand >= 130, `${label}: an equatorial band lacks motif dots`);
      }
    }
  }
});

test("all bodies share Earth's dotted-globe shaders with soft, size-based LOD", async t => {
  const { page } = await open(t, { reducedMotion: "reduce" });
  await exposeScene(page);
  await load(page, "/", "universe");
  const ids = allBodies.map(body => body.id);
  const materials = await page.evaluate(ids => ids.map(id => testAtlas.material(id)), ids);
  const glowContrast = () => page.evaluate(async () => {
    const lit = await testAtlas.light("msr-3d", false);
    const dark = await testAtlas.light("msr-3d", true);
    const increase = lit.map((value, i) => value - dark[i]);
    return { peak: Math.max(...increase), soft: increase.filter(value => value >= 3 && value < 32).length };
  });
  assert.equal(new Set(materials.map(material => material.tint.join(","))).size, allBodies.length);
  assert.ok(PARTICLES[0].includes(DOT_LIGHTING) && PARTICLES[1].includes(DOT_PROFILE) && BODY[1].includes(GLOBE_SURFACE));
  for (const material of materials) {
    assert.equal(material.name, "Luminous point cloud");
    assert.ok(material.visible && material.additive && material.depthWrite && material.halo > 1 && !material.lines);
    assert.ok(material.budget > 20 && material.budget < material.total);
    assert.ok(material.sizeShader.includes(DOT_LIGHTING) && material.glowShader.includes(DOT_PROFILE));
    assert.ok(material.surfaceShader.includes(GLOBE_SURFACE) && material.haloShader.includes(GLOBE_SURFACE));
    assert.match(material.sizeShader, /float footprint = max\(4\.6, coreSize \* 2\.\)/);
    assert.match(material.sizeShader, /float energy = smoothstep\(.+projected\)/);
    assert.match(material.sizeShader, /lod = smoothstep\(.+uRadius\)/);
  }
  const previewLight = await glowContrast();
  assert.ok(previewLight.peak >= 40 && previewLight.soft >= 15, JSON.stringify(previewLight));
  await load(page, "/research/?focus=msr-3d", "body", "research", "msr-3d");
  const hero = await page.evaluate(() => testAtlas.material("msr-3d"));
  assert.ok(hero.budget > materials[0].budget * 4 && hero.budget === hero.total);
  assert.deepEqual({ ...hero, budget: materials[0].budget }, materials[0]);
  const heroLight = await glowContrast();
  assert.ok(heroLight.peak >= 120 && heroLight.soft >= 600, JSON.stringify(heroLight));
});

test("switches rotate the camera-locked disc and swap staggered cards", async t => {
  const { page } = await open(t);
  await exposeScene(page);
  await load(page, "/research/?focus=msr-3d", "body", "research", "msr-3d");
  await page.getByRole("button", { name: "Pause rotation" }).click();
  await page.waitForFunction(() => testAtlas.disc("research").visible);
  const first = await projected(page, "msr-3d");
  const frames = await page.evaluate(() => new Promise(resolve => {
    const samples = [];
    const frame = () => {
      const panels = [...document.querySelectorAll("#research article:not([hidden]) :is(.body-cards, .body-links)")];
      const opacity = id => Number(getComputedStyle(document.querySelector(`#${id} .planet-title`)).opacity);
      const clear = ["msr-3d", "surface", "simulation"].every(id => {
        const { x, y, haloR } = testAtlas.project(id);
        return panels.every(panel => {
          const { left, right, top, bottom } = panel.getBoundingClientRect();
          return Math.hypot(x - Math.max(left, Math.min(x, right)), y - Math.max(top, Math.min(y, bottom))) > haloR;
        });
      });
      samples.push({ ...testAtlas.disc("research"), clear, outgoing: opacity("msr-3d"), incoming: opacity("surface") });
      if (document.documentElement.hasAttribute("data-body-switch")) requestAnimationFrame(frame);
      else resolve(samples);
    };
    addEventListener("atlasflightstart", event => {
      if (event.detail.kind !== "body-switch") throw new Error("Body switch used a camera flight");
      requestAnimationFrame(frame);
    }, { once: true });
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight" }));
    const specs = [...document.querySelectorAll("#surface .body-card")].map(card =>
      Number.parseFloat(getComputedStyle(card).animationDelay));
    if (!(specs[1] > specs[0])) throw new Error("Incoming cards are not staggered");
    if (!document.querySelector("#msr-3d[data-leaving][inert]")) throw new Error("Missing outgoing card animation");
  }));
  assert.ok(frames.length > 12);
  assert.ok(frames.some(({ outgoing, incoming }) => outgoing > 0 && outgoing < 1 && incoming === 0));
  assert.ok(frames.some(({ outgoing, incoming }) => outgoing === 0 && incoming > 0 && incoming < 1));
  assert.ok(frames.every(frame => frame.visible && frame.fov === frames[0].fov));
  assert.ok(frames.every(frame => frame.clear), "The notes stay clear of all three planets as the wheel turns");
  assert.ok(frames.every(frame => axisGap(frame.camera, frames[0].camera) < 1e-9));
  assert.ok(frames.every(frame => frame.coordinates.every(([x, y, z]) => Math.abs(z) < 1e-8 &&
    Math.abs(Math.hypot(x, y) - 1.23) < 1e-8)));
  assert.ok(frames.some(frame => frame.angle < -.6 && frame.angle > -1.6));
  assert.ok(Math.abs(frames.at(-1).angle + 2 * Math.PI / 3) < 1e-8);
  assert.ok(Math.abs((await projected(page, "surface")).x - first.x) < .001);
  assert.ok(await page.locator("#msr-3d").isHidden());
  await expectRoute(page, "/research/?focus=surface", "body", "research", "surface");
  const bodyMap = page.locator(".compass-bodies:visible");
  await bodyMap.getByRole("link", { name: "Reconstructing Scenes for Driving Simulation" }).click();
  await expectRoute(page, "/research/?focus=simulation", "body", "research", "simulation");
  await settled(page);
  await page.keyboard.press("ArrowRight");
  await expectRoute(page, "/research/?focus=msr-3d", "body", "research", "msr-3d");
  assert.equal(await page.locator("#msr-3d .body-links").evaluate(element => getComputedStyle(element).animationName), "card-arrival");
  await settled(page);
});

test("a ring follows the planetary equator and only its near side overlays the planet", async t => {
  const { page } = await open(t, { reducedMotion: "reduce" });
  await exposeScene(page);
  await load(page, "/trajectory/?focus=zjut", "body", "trajectory", "zjut");
  const ring = ignoreDepth => page.evaluate(ignoreDepth => testAtlas.ring("zjut", ignoreDepth), ignoreDepth);
  const red = [255, 0, 0, 255];
  const unoccluded = await ring(true);
  assert.deepEqual(unoccluded.front, red);
  assert.deepEqual(unoccluded.back, red);
  const occluded = await ring(false);
  assert.deepEqual(occluded.front, red);
  assert.notDeepEqual(occluded.back, red);
  assert.ok(occluded.alignment > .99999);
  const body = await projected(page, "zjut");
  const initial = await turn(page, "zjut");
  await page.mouse.move(body.x, body.y + 25);
  await page.mouse.down();
  await page.mouse.move(body.x + 54, body.y + 7, { steps: 5 });
  await rendered(page);
  const dragged = await turn(page, "zjut");
  assert.ok(Math.hypot(...dragged.spinAxis.map((axis, i) => axis - initial.spinAxis[i])) > .1);
  assert.ok((await ring(false)).alignment > .99999);
  await page.mouse.up();
  await rendered(page);
  assert.ok(axisGap((await turn(page, "zjut")).spinAxis, initial.spinAxis) < 1e-6);
});

test("Earth and a small planet turn past 180 degrees vertically without clamping", async t => {
  const { page } = await open(t, { viewport: { width: 1440, height: 1500 }, reducedMotion: "reduce" });
  await exposeScene(page);
  for (const [url, id, sector] of [["/", "earth", "home"], ["/research/?focus=msr-3d", "msr-3d", "research"]]) {
    await load(page, url, sector === "home" ? "universe" : "body", sector, sector === "home" ? "" : id);
    const { x, y, r } = await projected(page, id);
    let previous = (await turn(page, id)).quaternion;
    let travel = 0;
    await page.mouse.move(x, y - r * .75);
    await page.mouse.down();
    for (let step = 0; step < 6; step++) {
      await page.mouse.move(x, y - r * .75 + r * .76 * (step + 1), { steps: 6 });
      await rendered(page);
      const next = (await turn(page, id)).quaternion;
      const dot = next.reduce((sum, component, i) => sum + component * previous[i], 0);
      const angle = 2 * Math.acos(Math.min(1, Math.abs(dot)));
      assert.ok(angle > .55, `${id} stopped rotating at step ${step + 1}`);
      travel += angle;
      previous = next;
    }
    assert.ok(travel > Math.PI + .8, `${id} only reached ${travel} radians`);
    await page.mouse.up();
    await rendered(page);
    assert.deepEqual((await turn(page, id)).quaternion, [0, 0, 0, 1]);
    if (id === "earth") {
      const beforeSpin = await turn(page, id);
      await page.emulateMedia({ reducedMotion: "no-preference" });
      await page.waitForFunction(phase => testAtlas.turn("earth").phase > phase + .10, beforeSpin.phase);
      const afterSpin = await turn(page, id);
      assert.ok(Math.hypot(...afterSpin.spinAxis.map((axis, i) => axis - beforeSpin.spinAxis[i])) < 1e-6);
      await page.emulateMedia({ reducedMotion: "reduce" });
    }
  }
});
