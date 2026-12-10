import { mkdir, writeFile } from "node:fs/promises";
import { profiles, sectors, ui, bodyNumber, destination, pageCopy, pageMetadata } from "../assets/content.mjs";

const escape = text => text.replaceAll("&", "&amp;").replaceAll('"', "&quot;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
const staticDestination = (sector, body, lang) => `${lang === "zh" ? "/zh" : ""}${destination(sector)}${body ? `#${body.id}` : ""}`;
const creditsPath = lang => lang === "zh" ? "/zh/credits/" : "/assets/world/credits.html";
const site = "https://sparklingpumpkin.github.io";
const fields = { name: "name", ...Object.fromEntries(Object.keys(ui).map(key => [key, `ui.${key}`])) };
for (const sector of sectors) {
  const path = `sectors.${sector.id}`;
  for (const key of ["name", "summary", "field"]) fields[`${sector.id}.${key}`] = `${path}.${key}`;
  fields[`${sector.id}.list`] = `${path}.listLabel`;
  for (const body of sector.bodies) {
    const bodyPath = `${path}.bodies.${body.id}`;
    for (const key of ["name", "type", "meta"]) fields[`${body.id}.${key}`] = `${bodyPath}.${key}`;
    fields[`${body.id}.short`] = `${bodyPath}.${body.short ? "short" : "name"}`;
    for (const key of ["start", "end", "status"]) fields[`${body.id}.${key}`] = `${bodyPath}.period.${key}`;
    for (const key of ["name", "year"]) fields[`${body.id}.venue.${key}`] = `${bodyPath}.venue.${key}`;
    body.cards.forEach((_, i) => {
      for (const key of ["title", "text"]) fields[`${body.id}.${i}.${key}`] = `${bodyPath}.cards.${i}.${key}`;
    });
    body.links?.forEach((_, i) => { fields[`${body.id}.links.${i}`] = `${bodyPath}.links.${i}.label`; });
  }
}
const field = key => `data-field="${fields[key]}"`;

function documentFor(sector, lang) {
  const copy = pageCopy(lang);
  const { title, description } = pageMetadata(lang, sector);
  const value = key => escape(copy[key]);
  const text = key => `data-l10n="${key}" ${field(key)}`;
  const label = key => `aria-label="${value(key)}" data-l10n-label="${key}" data-field-aria-label="${fields[key]}"`;
  const span = key => `<span ${text(key)}>${value(key)}</span>`;
  const routeLink = (target, body) => `href="${staticDestination(target, body, lang)}" data-destination="${target?.id ?? "home"}${body ? `/${body.id}` : ""}"`;
  const headingKey = sector ? `${sector.id}.name` : "world";
  const summaryKey = sector ? `${sector.id}.summary` : "homeSummary";
  const month = (date, key) => `<time datetime="${date}" ${text(key)}>${value(key)}</time>`;
  const periodLabel = (id, { start, end, status }) => `${month(start, `${id}.start`)} – ${month(end, `${id}.end`)}${status ? ` · ${span(`${id}.status`)}` : ""}`;
  const sectorLinks = sectors.map(item => `        <div class="galaxy-slot" data-system="${item.id}">
          <span class="galaxy-size" aria-hidden="true"></span>
          <a class="galaxy-label" data-marker="${item.id}" ${routeLink(item)}>
            <span class="label-text" ${text(`${item.id}.name`)}>${value(`${item.id}.name`)}</span>
            <span class="galaxy-index">${item.number} / ${span(`${item.id}.field`)}</span>
          </a>
        </div>`).join("\n");
  const sections = sectors.map(item => `      <section class="atlas-sector" id="${item.id}" aria-labelledby="heading-${item.id}">
        <h2 class="fallback-heading" id="heading-${item.id}" ${text(`${item.id}.name`)}>${value(`${item.id}.name`)}</h2>
        <ol class="body-list" ${label(`${item.id}.list`)}>
${item.bodies.map((body, index) => {
    const { id, cards, period, meta, links, venue } = body;
    const code = `${bodyNumber(item, index)} / ${span(`${id}.type`)}`;
    const venueText = venue ? `${span(`${id}.venue.name`)} ${span(`${id}.venue.year`)}` : "";
    const accepted = venue?.status === "accepted";
    const namesVenue = Boolean(meta && `${meta.en} ${meta.zh}`.includes(venue?.name ?? "\u0000"));
    const notes = period ? periodLabel(id, period) :
      [meta && span(`${id}.meta`), venue && !namesVenue && `<span lang="en">${venueText}</span>`].filter(Boolean).join(" · ");
    return `          <li data-object="${id}">
            <a class="marker body-marker" data-marker="${id}" ${routeLink(item, body)} ${label(`${id}.name`)}${venue ? ` aria-describedby="venue-${id}"` : ""}>
              <span class="marker-name" ${text(`${id}.short`)}>${value(`${id}.short`)}</span>
              <span class="marker-code" aria-hidden="true">${code}</span>
${venue ? `              <span class="marker-venue venue-tag" id="venue-${id}" lang="en" data-venue-status="${venue.status}"><span class="venue-mark" aria-hidden="true"></span>${venueText} <span class="venue-status${accepted ? " visually-hidden" : ""}" data-l10n="${id}.venue.status">${escape(copy[`${id}.venue.status`])}</span></span>\n` : ""}            </a>
            <article class="body-detail" id="${id}" tabindex="-1" aria-labelledby="title-${id}">
              <div class="planet-title">
                <h3 class="hero-title" id="title-${id}" ${text(`${id}.name`)}>${value(`${id}.name`)}</h3>
${venue ? `                <p class="planet-venue venue-tag" lang="en" aria-hidden="true" data-venue-status="${venue.status}"><span class="venue-mark" aria-hidden="true"></span>${venueText} <span class="venue-status${accepted ? " visually-hidden" : ""}" data-l10n="${id}.venue.status">${escape(copy[`${id}.venue.status`])}</span></p>\n` : ""}${id === "photography" ? `                <a class="planet-cta" href="${lang === "zh" ? "/zh" : ""}/photography/"><span class="cta-ring" aria-hidden="true"></span><span class="cta-face"><span class="cta-text" ${text(`${id}.links.0`)}>${value(`${id}.links.0`)}</span><span class="cta-arrow" aria-hidden="true">→</span></span></a>\n` : ""}              </div>
              <div class="body-panel">
                <header class="body-notes">
                  <p class="detail-id">${code}</p>
${notes ? `                  <p class="body-meta">${notes}</p>\n` : ""}                </header>
${links?.length && id !== "photography" ? `                <div class="body-links">
${links.map(({ url }, i) => url.startsWith("/")
    ? `                  <a class="body-link" href="${lang === "zh" ? "/zh" : ""}${escape(url)}">${span(`${id}.links.${i}`)}<span aria-hidden="true">→</span></a>`
    : `                  <a class="body-link" href="${escape(url)}" target="_blank" rel="noopener noreferrer">${span(`${id}.links.${i}`)}<span aria-hidden="true">↗</span></a>`).join("\n")}
                </div>\n` : ""}${id === "photography" ? photoPreview(lang) : ""}${id === "msr-3d" ? msrVideo(lang) : ""}${id === "photography" ? "" : `                <div class="body-cards" role="region" ${label("contents")}>
${cards.map((_, i) => `                  <section class="body-card">
                    <h4 ${text(`${id}.${i}.title`)}>${value(`${id}.${i}.title`)}</h4>
                    <p ${text(`${id}.${i}.text`)}>${value(`${id}.${i}.text`)}</p>
                  </section>`).join("\n")}
                </div>`}
              </div>
            </article>
          </li>`;
  }).join("\n")}
        </ol>
      </section>`).join("\n");

  return `<!doctype html>
<!-- Generated by npm run generate from assets/content.mjs. -->
<html lang="${lang === "zh" ? "zh-CN" : "en"}" data-entry="${sector?.id ?? "home"}">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="theme-color" content="#05070d">
  <meta name="description" content="${escape(description)}" data-field="${sector ? `sectors.${sector.id}.description` : "ui.homeDescription"}">
  <meta property="og:title" content="${escape(title)}">
  <meta property="og:description" content="${escape(description)}">
  <meta property="og:type" content="website">
  <meta property="og:url" content="${site}${staticDestination(sector, null, lang)}">
  <meta property="og:locale" content="${lang === "zh" ? "zh_CN" : "en_US"}">
  <link rel="canonical" href="${site}${staticDestination(sector, null, lang)}">
  <link rel="alternate" hreflang="en" href="${staticDestination(sector, null, "en")}">
  <link rel="alternate" hreflang="zh-CN" href="${staticDestination(sector, null, "zh")}">
  <link rel="icon" href="data:,">
  <link rel="preload" href="/assets/fonts/instrument-serif.woff2" as="font" type="font/woff2" crossorigin>
  <link rel="preload" href="/assets/fonts/jetbrains-mono.woff2" as="font" type="font/woff2" crossorigin>
  <link rel="stylesheet" href="/assets/site.css?v=19">
  <link rel="stylesheet" href="/assets/atlas.css?v=22">
  <link rel="stylesheet" href="/assets/atlas-home.css?v=9">
  <link rel="stylesheet" href="/assets/photo-preview.css?v=16">
${sector ? "" : '  <script>document.documentElement.classList.add("scene-loading");</script>\n'}  <script type="module" src="/assets/atlas.js?v=27" onerror="document.documentElement.classList.remove('scene-loading')"></script>
  <script type="module" src="/assets/photo-preview.js?v=20"></script>
  <link rel="stylesheet" href="/assets/msr-video.css?v=2">
  <script type="module" src="/assets/msr-video.js?v=1"></script>
  <title data-field="${sector ? `sectors.${sector.id}.pageTitle` : "ui.pageTitle"}">${escape(title)}</title>
</head>
<body>
  <a class="skip" href="#main" ${text("skip")}>${value("skip")}</a>
  <div class="loading-dust" aria-hidden="true"></div>
  <canvas class="universe-canvas" hidden aria-hidden="true"></canvas>
  <header class="shell site-header">
    <div class="identity">
      <a class="brand" ${routeLink(null)} ${text("name")}>${value("name")}</a>
      <p class="intro" ${text("tagline")}>${value("tagline")}</p>
    </div>
    <div class="header-links">
      <nav class="profiles" ${label("profiles")}>
${profiles.map(([label, url], i) => `        <a class="draw-link" href="${escape(url)}"><span class="link-text" data-field="profiles.${i}.label">${escape(label)}</span> <span aria-hidden="true">↗</span></a>`).join("\n")}
      </nav>
      <nav class="language-switch" ${label("language")}>
        <a href="${staticDestination(sector, null, "en")}" hreflang="en" data-language="en" ${label("toEnglish")}${lang === "en" ? ' aria-current="true"' : ""}>EN</a>
        <a href="${staticDestination(sector, null, "zh")}" hreflang="zh-CN" data-language="zh" ${label("toChinese")}${lang === "zh" ? ' aria-current="true"' : ""}>中</a>
      </nav>
    </div>
  </header>
  <main id="main" class="atlas-main" tabindex="-1">
    <div class="home-scene">
      <div class="home-artwork">
        <div class="home-globe" aria-hidden="true"></div>
        <h1 class="hero-title" id="home-title" tabindex="-1" ${text("world")}>${value("world")}</h1>
        <button class="earth-control visually-hidden" hidden type="button" ${text("rotateEarth")}>${value("rotateEarth")}</button>
        <p class="globe-hint" aria-hidden="true"><span class="hint-long" ${text("homeHint")}>${value("homeHint")}</span><span class="hint-short" ${text("shortHint")}>${value("shortHint")}</span></p>
      </div>
      <nav id="sector-markers" ${label("sectors")}>
${sectorLinks}
      </nav>
    </div>
    <div class="atlas-heading">
      <p class="eyebrow"><span aria-hidden="true"></span>${span("portfolio")}</p>
      <h1${sector ? "" : ' class="hero-title"'} id="view-title" tabindex="-1" ${text(headingKey)}>${value(headingKey)}</h1>
      <p class="view-description" id="view-description">${sector ? `${span("bodies")} · ` : ""}${span(summaryKey)}</p>
    </div>
    <p id="navigation-status" class="visually-hidden" role="status"></p>
    <a class="landmark" data-marker="earth" hidden ${routeLink(null)} ${label("returnEarth")} ${text("earth")}>${value("earth")}</a>
    <nav class="compass" id="star-map" hidden ${label("starMap")}>
      <div class="compass-chart">
        <svg viewBox="0 0 160 160" fill="none" aria-hidden="true">
          <g class="chart-rings"><circle cx="80" cy="75" r="24"/><circle cx="80" cy="75" r="44"/><circle cx="80" cy="75" r="64"/></g>
          <path class="chart-axis" d="M80 5v140M10 75h140"/>
          <path class="chart-arcs" d="M40 57Q59 52 80 75Q88 50 112 37M80 75Q99 82 126 95M25 84Q53 96 80 75"/>
          <path class="chart-arcs chart-body-orbit" d="M40 111Q50 142 98 137"/>
        </svg>
        <a ${routeLink(null)} data-compass="home" ${label("universe")}><span class="chart-dot" aria-hidden="true"></span><span class="compass-name" ${text("earth")}>${value("earth")}</span></a>
${sectors.map(item => `        <a ${routeLink(item)} data-compass="${item.id}" ${label(`${item.id}.name`)}><span class="chart-dot" aria-hidden="true"></span><span class="compass-name" ${text(`${item.id}.name`)}>${value(`${item.id}.name`)}</span></a>`).join("\n")}
      </div>
${sectors.map(item => `      <ul class="compass-bodies" hidden data-compass-sector="${item.id}" ${label(`${item.id}.list`)}>
${item.bodies.map(body => `        <li><a ${routeLink(item, body)} data-compass-body="${body.id}" ${label(`${body.id}.name`)}><span class="chart-dot" aria-hidden="true"></span><span class="compass-name" ${text(`${body.id}.short`)}>${value(`${body.id}.short`)}</span></a></li>`).join("\n")}
      </ul>`).join("\n")}
      <p class="compass-title" aria-hidden="true">${span("starMap")} <span id="compass-position">00</span></p>
    </nav>
${sections}
  </main>
  <footer class="shell site-footer">
    <a class="draw-link" href="${creditsPath(lang)}" data-credits><span class="link-text" ${text("credits")}>${value("credits")}</span></a>
    <button class="star-map-toggle" type="button" aria-controls="star-map" aria-expanded="false" hidden>
      <span class="map-icon" aria-hidden="true"></span><span class="map-label" ${text("starMap")}>${value("starMap")}</span>
    </button>
    <p id="view-instructions" hidden aria-hidden="true"><span></span><span hidden> · </span><span hidden></span></p>
    <button type="button" class="intro-skip" hidden>${span("introSkip")} <span aria-hidden="true">↗</span></button>
    <button type="button" class="motion-toggle" ${label("pause")} title="${value("pause")}" hidden>
      <span class="motion-icon" aria-hidden="true"></span>
    </button>
  </footer>
</body>
</html>
`;
}

function creditsFor(lang) {
  const copy = pageCopy(lang);
  const span = key => `<span ${field(key)}>${escape(copy[key])}</span>`;
  return `<!doctype html>
<!-- Generated by npm run generate from assets/content.mjs. -->
<html lang="${lang === "zh" ? "zh-CN" : "en"}">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <link rel="icon" href="data:,">
  <link rel="stylesheet" href="/assets/site.css?v=19">
  <title>${escape(copy.credits)} — ${escape(copy.name)}</title>
</head>
<body>
  <main class="shell credits">
    <h1 ${field("credits")}>${escape(copy.credits)}</h1>
    <p>${span("creditsBefore")}<a href="https://www.naturalearthdata.com/downloads/110m-physical-vectors/110m-land/">${span("creditsLink")}</a>${span("creditsAfter")}</p>
    <p><a href="${staticDestination(null, null, lang)}">${span("creditsReturn")}</a></p>
  </main>
</body>
</html>
`;
}

// The video lives in the MSR-3D project repo and is served from the same origin.
const msrVideoFiles = { src: "/MSR-3D/assets/video/msr3d-overview.mp4", poster: "/MSR-3D/assets/video/msr3d-overview.jpg", duration: "4:33" };
const msrVideo = lang => `                <div class="msr-video" data-msr-video data-src="${msrVideoFiles.src}" data-poster="${msrVideoFiles.poster}">
                  <button type="button" class="mv-play" data-l10n-label="playOverview" data-field-aria-label="ui.playOverview" aria-label="${escape(pageCopy(lang).playOverview)}">
                    <img class="mv-poster" src="${msrVideoFiles.poster}" alt="" width="1280" height="720" loading="lazy" decoding="async">
                    <span class="mv-icon" aria-hidden="true"></span>
                    <span class="mv-label"><span data-l10n="watchOverview" data-field="ui.watchOverview">${escape(pageCopy(lang).watchOverview)}</span> · <time class="mv-time">${msrVideoFiles.duration}</time></span>
                  </button>
                </div>\n`;

const photoPreviewText = {
  en: { cta: "Photography — enter the darkroom", fmt: "{a} albums · {f} frames", one: "{a} album · {f} frames", frames: "{f} frames", prev: "Previous photo", next: "Next photo", all: "View full album" },
  zh: { cta: "摄影：走进暗房", fmt: "{a} 本相册 · {f} 张", one: "{a} 本相册 · {f} 张", frames: "{f} 张", prev: "上一张", next: "下一张", all: "查看完整相册" },
};
const photoPreview = lang => {
  const t = photoPreviewText[lang];
  const prefix = lang === "zh" ? "/zh" : "";
  return `                <div class="photo-preview" data-photo-preview data-prefix="${prefix}" data-fmt="${escape(t.fmt)}" data-fmt-one="${escape(t.one)}" data-fmt-frames="${escape(t.frames)}" data-prev-label="${escape(t.prev)}" data-next-label="${escape(t.next)}" data-all-label="${escape(t.all)}">
                  <a class="pp-meta" href="${prefix}/photography/" aria-label="${escape(t.cta)}"><span class="pp-count">&nbsp;</span></a>
                  <div class="pp-stage"></div>
                </div>\n`;
};

const photographyText = {
  en: { title: "Photography — Jianan Fu", description: "Albums of prints hung on a darkroom wall.", eyebrow: "03.03 / Light", heading: "Photography", lede: "Albums hang as stacks of prints under their own light. Open one to lay it out on the wall.", back: "Beyond Research", all: "All albums", wall: "Photography albums", open: "Open", close: "Close", prev: "Previous photo", next: "Next photo", frames: "frames", of: "/", album: "Album", viewer: "Photo viewer", noscript: "The photography wall needs JavaScript." },
  zh: { title: "摄影 — 傅迦南", description: "挂在暗房墙上的摄影相册。", eyebrow: "03.03 / 光影", heading: "摄影", lede: "相册是一叠叠挂在聚光灯下的照片。打开一本，让照片铺满墙面。", back: "科研之外", all: "全部相册", wall: "摄影相册", open: "打开", close: "关闭", prev: "上一张", next: "下一张", frames: "张", of: "/", album: "相册", viewer: "照片查看器", noscript: "摄影墙需要启用 JavaScript。" },
};

function photographyFor(lang) {
  const t = photographyText[lang];
  const copy = pageCopy(lang);
  const prefix = lang === "zh" ? "/zh" : "";
  return `<!doctype html>
<!-- Generated by npm run generate from scripts/generate-atlas.mjs. -->
<html lang="${lang === "zh" ? "zh-CN" : "en"}" class="darkroom-page">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="theme-color" content="#0d0a08">
  <meta name="description" content="${escape(t.description)}">
  <meta property="og:title" content="${escape(t.title)}">
  <meta property="og:description" content="${escape(t.description)}">
  <meta property="og:type" content="website">
  <meta property="og:url" content="${site}${prefix}/photography/">
  <link rel="canonical" href="${site}${prefix}/photography/">
  <link rel="alternate" hreflang="en" href="/photography/">
  <link rel="alternate" hreflang="zh-CN" href="/zh/photography/">
  <link rel="icon" href="data:,">
  <link rel="preload" href="/assets/fonts/instrument-serif.woff2" as="font" type="font/woff2" crossorigin>
  <link rel="preload" href="/assets/fonts/jetbrains-mono.woff2" as="font" type="font/woff2" crossorigin>
  <link rel="preload" href="/photos/albums.json?v=4" as="fetch" crossorigin>
  <link rel="stylesheet" href="/assets/site.css?v=19">
  <link rel="stylesheet" href="/assets/photography.css?v=6">
  <script type="module" src="/assets/photography.js?v=4"></script>
  <title>${escape(t.title)}</title>
</head>
<body class="darkroom">
  <a class="skip" href="#main">${escape(copy.skip)}</a>
  <header class="shell site-header">
    <div class="identity">
      <a class="brand" href="${prefix}/">${escape(copy.name)}</a>
      <p class="intro">${escape(copy.tagline)}</p>
    </div>
    <div class="header-links">
      <nav class="profiles" aria-label="${escape(copy.profiles)}">
        <a class="draw-link" href="${prefix}/beyond-research/#photography"><span aria-hidden="true">←</span> <span class="link-text">${escape(t.back)}</span></a>
      </nav>
      <nav class="language-switch" aria-label="${escape(copy.language)}">
        <a href="/photography/" hreflang="en" data-language="en"${lang === "en" ? ' aria-current="true"' : ""} aria-label="${escape(copy.toEnglish)}">EN</a>
        <a href="/zh/photography/" hreflang="zh-CN" data-language="zh"${lang === "zh" ? ' aria-current="true"' : ""} aria-label="${escape(copy.toChinese)}">中</a>
      </nav>
    </div>
  </header>
  <main id="main" tabindex="-1" data-i18n='${escape(JSON.stringify(t)).replaceAll("'", "&#39;")}'>
    <section class="wall" id="wall" aria-labelledby="wall-title">
      <div class="wall-head shell">
        <p class="eyebrow">${escape(t.eyebrow)}</p>
        <h1 id="wall-title">${escape(t.heading)}</h1>
        <p class="lede">${escape(t.lede)}</p>
      </div>
      <ol class="hang" aria-label="${escape(t.wall)}"></ol>
      <noscript><p class="shell lede">${escape(t.noscript)}</p></noscript>
      <canvas class="dust" aria-hidden="true"></canvas>
    </section>
    <section class="album-view" id="album-view" hidden></section>
  </main>
</body>
</html>
`;
}

const languages = ["en", "zh"];
const pages = [null, ...sectors];
for (const lang of languages) {
  for (const sector of pages) {
    const directory = new URL(`..${staticDestination(sector, null, lang)}`, import.meta.url);
    await mkdir(directory, { recursive: true });
    await writeFile(new URL("index.html", directory), documentFor(sector, lang));
  }
  const credits = new URL(`..${creditsPath(lang)}${lang === "zh" ? "index.html" : ""}`, import.meta.url);
  await mkdir(new URL("./", credits), { recursive: true });
  await writeFile(credits, creditsFor(lang));
  const photography = new URL(`..${lang === "zh" ? "/zh" : ""}/photography/`, import.meta.url);
  await mkdir(photography, { recursive: true });
  await writeFile(new URL("index.html", photography), photographyFor(lang));
}

await writeFile(new URL("../sitemap.xml", import.meta.url), `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${languages.flatMap(lang => [...pages.map(sector => staticDestination(sector, null, lang)), `${lang === "zh" ? "/zh" : ""}/photography/`].map(path => `  <url><loc>${site}${path}</loc></url>`)).join("\n")}
</urlset>
`);
