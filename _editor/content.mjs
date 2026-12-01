const sides = ["en", "zh"];
const quote = value => JSON.stringify(value);
const pair = ({ en, zh }) => `{ en: ${quote(en)}, zh: ${quote(zh)} }`;
const emptyPair = () => ({ en: "", zh: "" });

export function validLink(value) {
  if (/^\/(?![/\\])/.test(value) && !/[\u0000-\u0020\\]/.test(value)) return true;
  if (!/^https?:\/\//i.test(value)) return false;
  return URL.canParse(value);
}

export function withCardSources(data) {
  const result = structuredClone(data);
  result.ui.pageTitle ??= emptyPair();
  for (const sector of result.sectors) {
    sector.pageTitle ??= emptyPair();
    sector.listLabel ??= emptyPair();
    for (const body of sector.bodies) {
      body.pageTitle ??= emptyPair();
      body.description ??= emptyPair();
      body.cards.forEach((card, index) => {
        card.source = index;
        card.linkLabel ??= emptyPair();
      });
    }
  }
  return result;
}

export function applyEdits(before, input, history, timestamp = new Date().toISOString()) {
  const changes = [];
  const pending = { en: new Set(history.pendingEnglish), zh: new Set(history.pendingChinese) };
  const fail = path => { throw new Error(`Invalid value for ${path}.`); };
  const record = (fieldPath, side, old, next, needsEnglishUpdate = false, needsChineseUpdate = false) => {
    if (old !== next) changes.push({ fieldPath, side, old, new: next, timestamp, needsEnglishUpdate,
      ...(needsChineseUpdate ? { needsChineseUpdate } : {}) });
  };
  const string = (path, old, next, property) => {
    if (typeof next !== "string" || next.length > 20000) fail(path);
    if (property === "link" && next && !validLink(next)) fail(path);
    if ((property === "start" || property === "end") && !/^\d{4}-(0[1-9]|1[0-2])$/.test(next)) fail(path);
    record(path, "shared", old, next);
    return next;
  };
  const bilingual = (path, old, next, previousPending = pending, oldPath = path) => {
    if (!next || sides.some(side => typeof next[side] !== "string" || next[side].length > 20000)) fail(path);
    const zhChanged = (old.zh ?? "") !== next.zh;
    const enChanged = (old.en ?? "") !== next.en;
    const needsEnglish = !enChanged && (previousPending.en.has(oldPath) || (zhChanged && !previousPending.zh.has(oldPath)));
    const needsChinese = !zhChanged && (previousPending.zh.has(oldPath) || (enChanged && !previousPending.en.has(oldPath)));
    for (const [side, needed] of [["en", needsEnglish], ["zh", needsChinese]]) {
      if (needed) pending[side].add(path);
      else pending[side].delete(path);
    }
    for (const side of sides) {
      record(path, side, old[side] ?? null, next[side], side === "zh" && needsEnglish, side === "en" && needsChinese);
    }
    return Object.fromEntries(sides.map(side => [side, next[side]]));
  };
  const overrides = (path, old, next, fields) => {
    const result = {};
    for (const field of fields) {
      const fieldPath = `${path}.${field}`;
      const value = bilingual(fieldPath, old[field] ?? emptyPair(), next[field] ?? emptyPair());
      if (value.en || value.zh) result[field] = value;
      else for (const side of sides) pending[side].delete(fieldPath);
    }
    return result;
  };
  const walk = (path, old, next, key) => {
    if (typeof old === "string") return string(path, old, next, key);
    if (old.en !== undefined && old.zh !== undefined) return bilingual(path, old, next);
    if (!next || typeof next !== "object") fail(path);
    return Object.fromEntries(Object.entries(old).map(([field, value]) => [
      field, walk(`${path}.${field}`, value, next[field], field),
    ]));
  };
  const cards = (path, old, next) => {
    if (!Array.isArray(next) || next.length > 50) fail(path);
    const original = new Set(old.map((_, i) => i));
    const previousPending = Object.fromEntries(sides.map(side => {
      const kept = new Set([...pending[side]].filter(key => key.startsWith(`${path}.`)));
      for (const key of kept) pending[side].delete(key);
      return [side, kept];
    }));
    const result = next.map((card, i) => {
      if (!card || !(card.source === null || (Number.isInteger(card.source) && original.delete(card.source)))) fail(path);
      const previous = old[card.source] ?? {};
      const position = `${path}.${i}`;
      const previousPosition = `${path}.${card.source}`;
      record(`${position}.position`, "shared", card.source, i);
      const link = string(`${position}.link`, previous.link ?? "", card.link ?? "", "link");
      const field = (key, fallback = {}) => bilingual(`${position}.${key}`, previous[key] ?? fallback,
        card[key] ?? fallback, previousPending, `${previousPosition}.${key}`);
      const linkLabel = field("linkLabel", emptyPair());
      if (!linkLabel.en && !linkLabel.zh) for (const side of sides) pending[side].delete(`${position}.linkLabel`);
      return {
        title: field("title"),
        text: field("text"),
        ...(link ? { link } : {}),
        ...(linkLabel.en || linkLabel.zh ? { linkLabel } : {}),
      };
    });
    for (const i of original) {
      // The removal uses the old index; a separate position record disambiguates a shift.
      record(`${path}.${i}.position`, "shared", i, null);
      for (const key of ["title", "text"]) for (const side of sides) {
        record(`${path}.${i}.${key}`, side, old[i][key][side], null);
      }
      if (old[i].link) record(`${path}.${i}.link`, "shared", old[i].link, null);
      if (old[i].linkLabel) for (const side of sides) {
        record(`${path}.${i}.linkLabel`, side, old[i].linkLabel[side], null);
      }
    }
    return result;
  };
  const object = (path, old, next, children, optional) => {
    if (!next || typeof next !== "object" || old.id !== next.id) fail(path);
    return {
      ...Object.fromEntries(Object.entries(old).filter(([key]) => !optional.includes(key)).map(([key, value]) =>
        [key, children[key] ? children[key](value, next[key]) : walk(`${path}.${key}`, value, next[key], key)])),
      ...overrides(path, old, next, optional),
    };
  };
  if (!input || input.sectors?.length !== before.sectors.length || input.profiles?.length !== before.profiles.length) fail("content");
  const data = {
    name: bilingual("name", before.name, input.name),
    profiles: before.profiles.map(([label, url], i) => [
      string(`profiles.${i}.label`, label, input.profiles[i]?.[0]),
      string(`profiles.${i}.link`, url, input.profiles[i]?.[1], "link"),
    ]),
    ui: object("ui", before.ui, input.ui, {}, ["pageTitle"]),
    sectors: before.sectors.map((sector, i) => {
      const sectorPath = `sectors.${sector.id}`;
      if (input.sectors[i]?.bodies?.length !== sector.bodies.length ||
          input.sectors[i]?.number !== sector.number) fail(sectorPath);
      return object(sectorPath, sector, input.sectors[i], {
        bodies: (old, next) => old.map((body, j) => {
          const path = `${sectorPath}.bodies.${body.id}`;
          return object(path, body, next[j], { cards: (old, next) => cards(`${path}.cards`, old, next) },
            ["pageTitle", "description"]);
        }),
      }, ["pageTitle", "listLabel"]);
    }),
  };
  return { data, changes, pendingEnglish: [...pending.en].sort(), pendingChinese: [...pending.zh].sort() };
}

function formatSectors(sectors) {
  return `export const sectors = [\n${sectors.map(({ id, number, bodies, ...copy }) => `  {
    id: ${quote(id)}, number: ${quote(number)},
${Object.entries(copy).map(([key, value]) => `    ${key}: ${pair(value)},`).join("\n")}
    bodies: [
${bodies.map(({ id, cards, ...copy }) => {
    const compact = !copy.period && !copy.meta && !copy.short;
    const fields = Object.entries(copy).map(([key, value]) => `${key}: ${key === "period"
      ? `{ ${Object.entries(value).map(([key, item]) => `${key}: ${typeof item === "string" ? quote(item) : pair(item)}`).join(", ")} }`
      : pair(value)},`);
    const header = compact ? `        id: ${quote(id)}, ${fields.join(" ")}` :
      [`        id: ${quote(id)},`, ...fields.map(line => `        ${line}`)].join("\n");
    const entries = cards.map(({ title, text, link, linkLabel }) => [
      `            title: ${pair(title)},`, `            text: ${pair(text)},`,
      ...(link ? [`            link: ${quote(link)},`] : []),
      ...(linkLabel ? [`            linkLabel: ${pair(linkLabel)},`] : []),
    ].join("\n"));
    const list = entries.length === 0 ? "        cards: []," : compact && entries.length === 1 ?
      `        cards: [{\n${entries[0].replace(/^  /gm, "")}\n        }],` :
      `        cards: [\n${entries.map(entry => `          {\n${entry}\n          },`).join("\n")}\n        ],`;
    return `      {\n${header}\n${list}\n      },`;
  }).join("\n")}
    ],
  },`).join("\n")}\n];`;
}

export function writeModule(source, data) {
  const seam = "\nexport function destination(";
  const end = source.indexOf(seam);
  if (end < 0) throw new Error("Cannot locate the content module's helper functions.");
  return `export const name = ${pair(data.name)};
export const profiles = [
${data.profiles.map(([label, url]) => `  [${quote(label)}, ${quote(url)}],`).join("\n")}
];

export const ui = {
${Object.entries(data.ui).map(([key, value]) => `  ${key}: ${pair(value)},`).join("\n")}
};

${formatSectors(data.sectors)}
${source.slice(end)}`;
}
