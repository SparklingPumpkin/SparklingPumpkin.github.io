import { applyEdits, validLink } from "./content.mjs";

const root = document.documentElement;
const sides = ["zh", "en"];
const cardPattern = /^(.+\.cards)\.(\d+)\.(.+)$/;
const datePattern = /\.period\.(start|end)$/;
const side = () => root.lang.startsWith("zh") ? "zh" : "en";
const localized = (value, language) => typeof value === "string" ? value : value[language];
const emptyPair = () => ({ en: "", zh: "" });
const node = (tag, text = "", attributes = {}) => {
  const element = document.createElement(tag);
  element.textContent = text;
  for (const [key, value] of Object.entries(attributes)) element.setAttribute(key, value);
  return element;
};
const button = (text, label = text, attributes = {}) => node("button", text, { type: "button", "aria-label": label, ...attributes });
const bound = (tag, path, text = "") => node(tag, text, { "data-field": path });

const toolbar = node("aside", "", { class: "edit-toolbar edit-glass", "aria-label": "Edit mode" });
const count = node("strong", "Edit mode");
const save = button("Save");
const discard = button("Discard");
const toggleHidden = button("Open hidden text", "Open hidden text", { "aria-controls": "edit-hidden", "aria-expanded": "false" });
const status = node("p", "", { class: "edit-status", role: "status" });
const hiddenPanel = node("section", "", { id: "edit-hidden", class: "edit-hidden edit-glass", "aria-label": "Hidden text", hidden: "" });
const tooltip = node("div", "", { class: "edit-tooltip", "aria-hidden": "true", hidden: "" });
const linkDialog = node("dialog", "", { class: "edit-link edit-glass", "aria-label": "Edit link" });
toolbar.append(count, save, discard, toggleHidden, status);
document.body.append(toolbar, hiddenPanel, tooltip, linkDialog);
save.disabled = discard.disabled = toggleHidden.disabled = true;

let revision, original, draft, history, fields, baseline, cardLists, active, dragging, linkForm;
let changes = [], saving = false;
let pending = { en: new Set(), zh: new Set() };

function notify(text, error = false) {
  status.textContent = text;
  status.toggleAttribute("data-error", error);
}

function index(data) {
  const fields = new Map(), cards = new Map();
  const add = (path, owner, key) => fields.set(path, {
    value: owner[key] ?? "",
    set(language, value) {
      if (language === "shared") owner[key] = value;
      else owner[key][language] = value;
    },
  });
  const walk = (path, owner, omit = []) => {
    for (const [key, value] of Object.entries(owner)) {
      if (omit.includes(key)) continue;
      const field = `${path}.${key}`;
      if (typeof value === "string" || Object.hasOwn(value, "en")) add(field, owner, key);
      else walk(field, value);
    }
  };
  add("name", data, "name");
  walk("ui", data.ui);
  data.profiles.forEach((profile, i) => {
    add(`profiles.${i}.label`, profile, 0);
    add(`profiles.${i}.link`, profile, 1);
  });
  for (const sector of data.sectors) {
    const sectorPath = `sectors.${sector.id}`;
    walk(sectorPath, sector, ["id", "number", "bodies"]);
    for (const body of sector.bodies) {
      const bodyPath = `${sectorPath}.bodies.${body.id}`;
      walk(bodyPath, body, ["id", "cards"]);
      cards.set(`${bodyPath}.cards`, body.cards);
      body.cards.forEach((card, i) => {
        const path = `${bodyPath}.cards.${i}`;
        for (const key of ["title", "text", "linkLabel", "link"]) add(`${path}.${key}`, card, key);
      });
    }
  }
  return { fields, cards };
}

function originalField(path) {
  const card = path.match(cardPattern);
  if (!card) return baseline.get(path)?.value;
  const [, list, i, key] = card;
  const source = cardLists.get(list)[i].source;
  return baseline.get(`${list}.${source}.${key}`)?.value;
}

function fieldMark(path) {
  const value = fields.get(path)?.value, before = originalField(path);
  const changed = typeof value === "string" ? value !== (before ?? "") :
    sides.some(language => value?.[language] !== (before?.[language] ?? ""));
  return pending.en.has(path) ? "EN pending" : pending.zh.has(path) ? "中文 pending" : changed ? "•" : "";
}

function paint() {
  const language = side();
  for (const element of document.body.querySelectorAll("[data-field]")) {
    const { field: path } = element.dataset;
    const entry = fields.get(path);
    if (!entry || element === active?.element) continue;
    let text = localized(entry.value, language);
    if (path.endsWith(".linkLabel") && !text) text = draft.ui.project[language];
    if (datePattern.test(path)) text = new Intl.DateTimeFormat(language === "zh" ? "zh-CN" : "en",
      { month: "short", year: "numeric", timeZone: "UTC" }).format(new Date(`${text}-01T00:00:00Z`));
    if (element.textContent !== text) element.textContent = text;
    const mark = fieldMark(path);
    if (mark && element.dataset.editMark !== mark) element.dataset.editMark = mark;
    else if (!mark) element.removeAttribute("data-edit-mark");
  }
  for (const badge of hiddenPanel.querySelectorAll("[data-edit-badge]")) {
    const mark = fieldMark(badge.dataset.editBadge);
    if (badge.textContent !== mark) badge.textContent = mark;
  }
}

function refresh() {
  ({ fields, cards: cardLists } = index(draft));
  const result = applyEdits(original, draft, history);
  changes = result.changes;
  pending = { en: new Set(result.pendingEnglish), zh: new Set(result.pendingChinese) };
  count.textContent = `${changes.length} unsaved ${changes.length === 1 ? "change" : "changes"}`;
  save.disabled = discard.disabled = saving || !changes.length;
  paint();
}

function write(path, language, value) {
  const field = fields.get(path);
  if (localized(field.value, language) === value) return;
  field.set(language, value);
  refresh();
  notify("");
}

function finish(commit) {
  if (!active) return;
  const { element, path, language, multiline } = active;
  const value = multiline ? element.innerText : element.innerText.replaceAll(/\r?\n/g, " ");
  active = undefined;
  element.removeAttribute("contenteditable");
  element.removeAttribute("role");
  element.removeAttribute("aria-multiline");
  if (commit && (value.length > 20000 || (datePattern.test(path) && !/^\d{4}-(0[1-9]|1[0-2])$/.test(value)))) {
    notify(datePattern.test(path) ? "Use a date in YYYY-MM format." : "Use at most 20,000 characters.", true);
  } else if (commit) write(path, language, value);
  paint();
}

function edit(element) {
  finish(true);
  tooltip.hidden = true;
  const path = element.dataset.field;
  const entry = fields.get(path);
  const language = typeof entry.value === "string" ? "shared" : side();
  const multiline = element.matches(".body-card > p");
  active = { element, path, language, multiline };
  element.textContent = localized(entry.value, language);
  element.contentEditable = "plaintext-only";
  element.setAttribute("role", "textbox");
  element.setAttribute("aria-multiline", String(multiline));
  element.focus({ preventScroll: true });
  const selection = getSelection();
  selection.selectAllChildren(element);
  if (!datePattern.test(path)) selection.collapseToEnd();
  element.addEventListener("blur", () => { if (active?.element === element) finish(true); }, { once: true });
}

function closeLink() {
  linkDialog.close();
  linkForm = undefined;
}

function openLink(anchor, path) {
  if (saving) return;
  const card = !path.startsWith("profiles.");
  const labelKey = `${path}.${card ? "linkLabel" : "label"}`;
  const linkKey = `${path}.link`;
  const language = card ? side() : "shared";
  const currentLabel = localized(fields.get(labelKey).value, language);
  const currentURL = fields.get(linkKey).value;
  const form = node("form");
  const label = node("input", "", { maxlength: "20000", "aria-label": card ? `Link label (${language.toUpperCase()})` : "Link label" });
  const url = node("input", "", { maxlength: "20000", "aria-label": "Link URL" });
  const labelField = node("label", card ? `Link label (${language.toUpperCase()})` : "Link label");
  const urlField = node("label", "Link URL");
  const apply = node("button", "Apply link", { type: "submit" });
  const cancel = button("Cancel");
  label.value = currentLabel;
  label.placeholder = card ? draft.ui.project[language] : "";
  url.value = currentURL;
  url.placeholder = "https://… or /path/";
  url.addEventListener("input", () => url.setCustomValidity(""));
  cancel.addEventListener("click", closeLink);
  labelField.append(label);
  urlField.append(url);
  form.append(labelField, urlField, apply, cancel);
  linkDialog.replaceChildren(form);
  const rect = anchor.getBoundingClientRect();
  linkDialog.style.left = `${Math.max(8, Math.min(rect.left, innerWidth - 296))}px`;
  linkDialog.style.top = `${Math.max(8, Math.min(rect.bottom + 5, innerHeight - 160))}px`;
  linkForm = { changed: () => label.value !== currentLabel || url.value !== currentURL };
  linkDialog.show();
  label.focus();
  form.addEventListener("submit", event => {
    event.preventDefault();
    const next = url.value.trim();
    if (next && !validLink(next)) {
      url.setCustomValidity("Use an http(s) URL or a path beginning with a single /.");
      url.reportValidity();
      return;
    }
    write(labelKey, language, label.value);
    write(linkKey, "shared", next);
    if (card) renderCards(path.replace(/\.\d+$/, ""));
    else {
      const link = document.querySelector(`[data-field="${labelKey}"]`).closest("a");
      if (next) link.href = next;
      else link.removeAttribute("href");
    }
    closeLink();
  });
}

function renderCards(path) {
  const id = path.split(".").at(-2);
  const list = document.getElementById(id)?.querySelector(".body-cards");
  if (!list) return;
  const cards = cardLists.get(path);
  const move = (from, to) => {
    if (saving || from === to || to < 0 || to >= cards.length) return;
    const [card] = cards.splice(from, 1);
    cards.splice(to, 0, card);
    refresh();
    renderCards(path);
    list.children[to].querySelector(".edit-grip").focus({ preventScroll: true });
  };
  const elements = cards.map((card, i) => {
    const cardPath = `${path}.${i}`;
    const section = node("section", "", { class: "body-card" });
    const tools = node("div", "", { class: "edit-card-tools" });
    const grip = button("⠿", `Reorder card ${i + 1}`, { class: "edit-grip", draggable: "true",
      title: "Drag or use ↑ and ↓ to reorder" });
    const link = button(card.link ? "Link" : "+ Link", `Edit link for card ${i + 1}`);
    const remove = button("×", `Delete card ${i + 1}`);
    const title = bound("h4", `${cardPath}.title`);
    const text = bound("p", `${cardPath}.text`);
    tools.append(grip, link, remove);
    section.append(tools, title, text);
    if (card.link) {
      const anchor = node("a", "", { class: "project-link", href: card.link });
      anchor.append(bound("span", `${cardPath}.linkLabel`), " ", node("span", "↗", { "aria-hidden": "true" }));
      section.append(anchor);
    }
    link.addEventListener("click", () => openLink(link, cardPath));
    remove.addEventListener("click", () => {
      if (saving) return;
      cards.splice(i, 1);
      refresh();
      renderCards(path);
      (list.children[Math.min(i, cards.length - 1)]?.querySelector(".edit-grip") ?? list.lastElementChild).focus();
    });
    grip.addEventListener("keydown", event => {
      if (event.key !== "ArrowUp" && event.key !== "ArrowDown") return;
      event.preventDefault();
      move(i, i + (event.key === "ArrowUp" ? -1 : 1));
    });
    grip.addEventListener("dragstart", event => {
      dragging = { path, i };
      event.dataTransfer.effectAllowed = "move";
      event.dataTransfer.setData("text/plain", String(i));
    });
    grip.addEventListener("dragend", () => {
      dragging = undefined;
      list.querySelector("[data-drop-target]")?.removeAttribute("data-drop-target");
    });
    section.addEventListener("dragover", event => {
      if (dragging?.path !== path || dragging.i === i) return;
      event.preventDefault();
      event.dataTransfer.dropEffect = "move";
      section.setAttribute("data-drop-target", "");
    });
    section.addEventListener("dragleave", event => {
      if (!section.contains(event.relatedTarget)) section.removeAttribute("data-drop-target");
    });
    section.addEventListener("drop", event => {
      if (dragging?.path !== path) return;
      event.preventDefault();
      move(dragging.i, i);
      dragging = undefined;
    });
    return section;
  });
  const add = button("+ Add card", "Add card", { class: "edit-add-card" });
  add.disabled = cards.length >= 50;
  add.addEventListener("click", () => {
    if (saving) return;
    cards.push({ source: null, title: emptyPair(), text: emptyPair(), linkLabel: emptyPair() });
    refresh();
    renderCards(path);
    const title = list.children[cards.length - 1].querySelector("h4");
    title.scrollIntoView({ block: "nearest" });
    edit(title);
  });
  list.replaceChildren(...elements, add);
  paint();
}

const hiddenNames = {
  pageTitle: "Page title (override)", description: "Meta description", homeDescription: "Home meta description",
  listLabel: "Bodies navigation aria-label (override)", profiles: "Profiles navigation aria-label",
  language: "Language navigation aria-label", toEnglish: "EN toggle aria-label", toChinese: "中 toggle aria-label",
  rotateEarth: "Earth rotation instructions", sectors: "Galaxies navigation aria-label",
  universe: "Universe marker aria-label", overview: "Universe navigation announcement",
  returnEarth: "Earth landmark aria-label", pause: "Pause rotation title and aria-label",
  resume: "Resume rotation title and aria-label", motionOff: "Reduced motion title and aria-label",
  galaxy: "Galaxy navigation announcement", contents: "Card list aria-label",
  project: "Default project link label", portfolio: "Portfolio eyebrow", homeSummary: "Home summary",
  bodies: "Galaxy summary prefix", skip: "Skip link",
};

function renderHidden() {
  const expanded = new Set([...hiddenPanel.querySelectorAll("details[open]")].map(group => group.dataset.group));
  const previousScroll = hiddenPanel.querySelector(".edit-hidden-scroll")?.scrollTop ?? 0;
  const scroll = node("div", "", { class: "edit-hidden-scroll" });
  const group = (name, title) => {
    const details = node("details", "", { "data-group": name });
    details.open = expanded.has(name) || (expanded.size === 0 && name === "site");
    details.append(node("summary", title));
    scroll.append(details);
    return details;
  };
  const field = (parent, path, title = hiddenNames[path.split(".").at(-1)]) => {
    const row = node("div", "", { class: "edit-hidden-field" });
    row.append(node("strong", title), node("span", "", { class: "edit-badge", "data-edit-badge": path }));
    for (const language of sides) {
      const label = node("label", language.toUpperCase());
      const input = node("textarea", "", { rows: "1", maxlength: "20000",
        "aria-label": `${title} (${language.toUpperCase()})`, "data-hidden-field": `${path}.${language}` });
      input.value = fields.get(path).value[language];
      input.placeholder = path.endsWith(".pageTitle") || path.endsWith(".listLabel") || /\.bodies\..+\.description$/.test(path)
        ? "Use generated copy" : "";
      input.addEventListener("input", () => write(path, language, input.value));
      label.append(input);
      row.append(label);
    }
    parent.append(row);
  };
  hiddenPanel.replaceChildren(node("h2", "Hidden text"),
    node("p", "Blank overrides use the generated title, description or accessibility label."), scroll);
  const site = group("site", "Site metadata & accessibility");
  for (const key of Object.keys(hiddenNames)) {
    if (fields.has(`ui.${key}`)) field(site, `ui.${key}`);
  }
  for (const sector of draft.sectors) {
    const path = `sectors.${sector.id}`;
    const section = group(sector.id, sector.name[side()]);
    for (const key of ["pageTitle", "description", "listLabel", "summary", "coordinates"]) {
      field(section, `${path}.${key}`, hiddenNames[key] ?? (key === "summary" ? "Galaxy summary" : "Sky coordinates"));
    }
    for (const body of sector.bodies) {
      const bodyPath = `${path}.bodies.${body.id}`;
      field(section, `${bodyPath}.pageTitle`, `${body.name[side()]}: Page title (override)`);
      field(section, `${bodyPath}.description`, `${body.name[side()]}: Meta description (override)`);
    }
  }
  scroll.scrollTop = previousScroll;
  paint();
}

function togglePanel(open) {
  hiddenPanel.hidden = !open;
  toggleHidden.textContent = open ? "Close hidden text" : "Open hidden text";
  toggleHidden.setAttribute("aria-label", toggleHidden.textContent);
  toggleHidden.setAttribute("aria-expanded", String(open));
  if (open) renderHidden();
}

async function request(options) {
  const response = await fetch("/_editor/content", options);
  const result = await response.json();
  if (!response.ok) throw new Error(result.error);
  return result;
}

function reset() {
  draft = structuredClone(original);
  refresh();
  for (const path of cardLists.keys()) renderCards(path);
  for (const [i, [, url]] of draft.profiles.entries()) {
    const anchor = document.querySelector(`[data-field="profiles.${i}.label"]`)?.closest("a");
    if (anchor && url) anchor.href = url;
    else anchor?.removeAttribute("href");
  }
  if (!hiddenPanel.hidden) renderHidden();
}

save.addEventListener("click", async () => {
  finish(true);
  if (linkDialog.open) {
    notify("Apply or cancel the open link before saving.", true);
    return;
  }
  if (saving || !changes.length) return;
  saving = true;
  save.disabled = discard.disabled = true;
  hiddenPanel.inert = true;
  notify("Saving and regenerating…");
  try {
    const result = await request({ method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ revision, data: draft }) });
    changes = [];
    try { sessionStorage.setItem("atlas-edit-saved", JSON.stringify({ changed: result.changed, hidden: !hiddenPanel.hidden })); }
    catch (error) { console.warn("Could not remember the editor's last save.", error); }
    location.reload();
  } catch (error) {
    notify(error.message, true);
    saving = false;
    hiddenPanel.inert = false;
    refresh();
  }
});
discard.addEventListener("click", () => {
  closeLink();
  reset();
  notify("Changes discarded.");
});
toggleHidden.addEventListener("click", () => togglePanel(hiddenPanel.hidden));

document.addEventListener("click", event => {
  if (!fields || event.defaultPrevented || event.button || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
  const element = event.target.closest("[data-field]");
  const path = element?.dataset.field;
  if (!fields.has(path)) return;
  if (active?.element === element) {
    event.stopPropagation();
    return;
  }
  event.preventDefault();
  event.stopPropagation();
  if (saving) return;
  if (linkDialog.open) closeLink();
  if (/^profiles\.\d+\.label$/.test(path)) openLink(element, path.replace(/\.label$/, ""));
  else if (path.endsWith(".linkLabel")) openLink(element, path.replace(/\.linkLabel$/, ""));
  else edit(element);
}, true);

document.addEventListener("keydown", event => {
  if (active && event.target === active.element) {
    event.stopPropagation();
    if (event.isComposing) return;
    if (event.key === "Escape" || (event.key === "Enter" && !(event.shiftKey && active.multiline))) {
      event.preventDefault();
      const element = active.element;
      finish(event.key === "Enter");
      element.blur();
    }
  } else if (linkDialog.contains(event.target) || hiddenPanel.contains(event.target)) {
    event.stopPropagation();
    if (event.key === "Escape") {
      event.preventDefault();
      if (linkDialog.open) closeLink();
      else {
        togglePanel(false);
        toggleHidden.focus();
      }
    }
  }
}, true);

document.addEventListener("pointermove", event => {
  const element = event.target.closest("[data-field]");
  tooltip.hidden = !fields?.has(element?.dataset.field) || Boolean(active);
  if (!tooltip.hidden) {
    tooltip.textContent = `${element.dataset.field} · ${side().toUpperCase()}`;
    const width = tooltip.getBoundingClientRect().width;
    tooltip.style.left = `${Math.max(8, Math.min(event.clientX + 13, innerWidth - width - 8))}px`;
    tooltip.style.top = `${Math.max(8, event.clientY - 30)}px`;
  }
}, { passive: true });
root.addEventListener("pointerleave", () => { tooltip.hidden = true; });
addEventListener("beforeunload", event => {
  if (changes.length || linkForm?.changed() || (active && active.element.innerText !== localized(fields.get(active.path).value, active.language))) {
    event.preventDefault();
    event.returnValue = "";
  }
});

try {
  const result = await request();
  ({ revision, data: original } = result);
  history = result;
  baseline = index(original).fields;
  root.dataset.inlineEditor = "";
  reset();
  toggleHidden.disabled = false;
  const saved = JSON.parse(sessionStorage.getItem("atlas-edit-saved") ?? "null");
  sessionStorage.removeItem("atlas-edit-saved");
  if (saved?.hidden) togglePanel(true);
  notify(saved ? "Saved and regenerated." : "Local only. Save does not commit or push.");
  const observer = new MutationObserver(records => {
    if (records.some(record => record.target === root && record.attributeName === "lang")) {
      if (linkDialog.open) closeLink();
      if (!hiddenPanel.hidden) renderHidden();
    }
    paint();
  });
  observer.observe(root, { attributes: true, attributeFilter: ["lang", "data-route", "data-focus"] });
  observer.observe(document.querySelector("#view-instructions") ?? root, {
    subtree: true, attributes: true, attributeFilter: ["data-field"],
  });
  // The atlas handles its own routes; keep edit mode on ordinary local links too (e.g. credits).
  if (!document.querySelector(".universe-canvas")) {
    for (const anchor of document.querySelectorAll('a[href^="/"]')) {
      const url = new URL(anchor.href);
      url.search = location.search;
      anchor.href = url;
    }
  }
} catch (error) {
  console.error("Could not initialize edit mode.", error);
  notify(error.message, true);
}
