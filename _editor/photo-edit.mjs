// Edit mode for the photo wall. Only the local editor server (`npm run edit`, /photography/?edit) serves this file.
// Photos are processed in the browser (EXIF orientation applied, metadata dropped by re-encoding, derivatives + LQIP)
// and written to assets/photos/<album>/ by the loopback server; Save writes photos/albums.json.
const EDGES = [480, 960, 1600, 2400];
const JPEG_EDGES = [480, 960, 1600];
const MAX_BYTES = 40 * 1024 * 1024;
const FIELDS = [["title", "Title"], ["subtitle", "Subtitle"], ["date", "Date"], ["location", "Location"]];
const side = () => document.documentElement.lang.startsWith("zh") ? "zh" : "en";
const other = lang => lang === "zh" ? "en" : "zh";
const hasAlt = photo => typeof photo.alt === "string" ? Boolean(photo.alt) : Boolean(photo.alt?.en || photo.alt?.zh);

const h = (tag, attrs = {}, ...children) => {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(attrs)) {
    if (value === false || value == null) continue;
    if (key === "text") node.textContent = value;
    else node.setAttribute(key, value === true ? "" : value);
  }
  node.append(...children);
  return node;
};
const icon = d => `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
const ICONS = {
  star: icon('<path d="M12 3l2.7 5.6 6.1.8-4.5 4.3 1.1 6.1L12 17l-5.4 2.8 1.1-6.1-4.5-4.3 6.1-.8z"/>'),
  left: icon('<path d="M15 5l-7 7 7 7"/>'),
  right: icon('<path d="M9 5l7 7-7 7"/>'),
  alt: icon('<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M7 15l3-4 2.5 3 2-2L18 15"/>'),
  trash: icon('<path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/>'),
};
const button = (text, label = text, attrs = {}) => h("button", { type: "button", "aria-label": label, ...attrs }, text);
const tool = (text, label, onClick, attrs = {}) => {
  const node = h("span", { class: "pe-tool", role: "button", tabindex: "0", "aria-label": label, title: label, ...attrs }, text.startsWith("<svg") ? "" : text);
  if (text.startsWith("<svg")) node.innerHTML = text;
  const run = event => { event.preventDefault(); event.stopPropagation(); onClick(event); };
  node.addEventListener("click", run);
  node.addEventListener("keydown", event => { if (event.key === "Enter" || event.key === " ") run(event); else event.stopPropagation(); });
  node.addEventListener("pointerdown", event => event.stopPropagation());
  return node;
};

let draft = [];
let revision = "";
let pending = new Set();
let dirty = false;
let busy = 0;
let wall = null;

// ---------- Chrome ----------

document.documentElement.setAttribute("data-inline-editor", "");
const toolbar = h("aside", { class: "edit-toolbar edit-glass pe-toolbar", "aria-label": "Photo wall edit mode" });
const status = h("p", { class: "edit-status", role: "status" });
const addAlbum = button("+ Add album");
const addPhotos = button("+ Add photos", "Add photos to this album", { hidden: true });
const editText = button("Album text", "Edit album text", { hidden: true });
const removeAlbum = button("Delete album", "Delete this album", { hidden: true });
const save = button("Save");
const discard = button("Discard");
const picker = h("input", { type: "file", accept: "image/*", multiple: true, hidden: true, "aria-label": "Choose photos" });
const uploads = h("section", { class: "pe-uploads edit-glass", "aria-label": "Upload progress", hidden: true });
toolbar.append(h("strong", {}, "Photo wall edit mode"), addAlbum, addPhotos, editText, removeAlbum, save, discard, status);
document.body.append(toolbar, uploads, picker);

function notify(text, error = false) {
  status.textContent = text;
  if (error) status.setAttribute("data-error", ""); else status.removeAttribute("data-error");
}

function refreshButtons() {
  save.disabled = !dirty || busy > 0;
  discard.disabled = !dirty && !busy;
  const inView = Boolean(window.photoWall?.current);
  for (const node of [addPhotos, editText, removeAlbum]) node.hidden = !inView;
  addAlbum.hidden = inView;
}
function touch() { dirty = true; refreshButtons(); }

// ---------- Dialogs ----------

function dialog(title, body, { ok = "Apply", cancel = "Cancel" } = {}) {
  return new Promise(resolve => {
    const form = h("form", { method: "dialog", class: "pe-form" });
    const box = h("dialog", { class: "pe-dialog edit-glass", "aria-label": title }, form);
    form.append(h("h2", {}, title), body, h("div", { class: "pe-actions" }, button(cancel, cancel, { "data-cancel": "" }), h("button", { type: "submit", class: "pe-ok" }, ok)));
    const finish = value => { box.close(); box.remove(); resolve(value); };
    form.addEventListener("submit", event => { event.preventDefault(); finish(true); });
    form.querySelector("[data-cancel]").addEventListener("click", () => finish(false));
    box.addEventListener("cancel", event => { event.preventDefault(); finish(false); });
    box.addEventListener("keydown", event => { if (event.key === "Escape") event.stopPropagation(); });
    document.body.append(box);
    box.showModal();
    (box.querySelector("input, textarea") || box.querySelector(".pe-ok")).focus();
  });
}

const confirmAction = (message, ok) => dialog("Please confirm", h("p", {}, message), { ok });

const idOf = (text, taken) => {
  const base = text.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40) || "album";
  let id = base;
  for (let n = 2; taken.has(id); n++) id = `${base}-${n}`;
  return id;
};

const hasText = (album, field, lang) => Boolean(album[field]?.[lang]);
function missing(album) {
  const langs = new Set();
  for (const [field] of FIELDS) {
    for (const lang of ["en", "zh"]) {
      if (pending.has(`${album.id}.${field}.${lang}`) || (!hasText(album, field, lang) && hasText(album, field, other(lang)))) langs.add(lang);
    }
  }
  return [...langs];
}

async function editAlbumText(album) {
  const inputs = {};
  const grid = h("div", { class: "pe-text" });
  grid.append(h("span"), h("strong", {}, "EN"), h("strong", {}, "中文"));
  for (const [field, label] of FIELDS) {
    grid.append(h("span", {}, label));
    for (const lang of ["en", "zh"]) {
      const input = h("input", { type: "text", maxlength: "200", value: album[field]?.[lang] ?? "", "aria-label": `${label} (${lang === "en" ? "English" : "中文"})`, lang: lang === "zh" ? "zh-CN" : "en" });
      inputs[`${field}.${lang}`] = input;
      grid.append(input);
    }
  }
  const note = h("p", { class: "pe-note" }, "Edit one language and the other is flagged for translation, like the rest of the site. An empty side falls back to the other language.");
  const first = inputs[`title.${side()}`];
  const wrap = h("div", {}, grid, note);
  const done = dialog(album.isNew ? "New album" : "Album text", wrap);
  first.focus();
  if (!await done) return false;
  let changed = false;
  for (const [field] of FIELDS) {
    const before = { en: album[field]?.en ?? "", zh: album[field]?.zh ?? "" };
    const after = { en: inputs[`${field}.en`].value.trim(), zh: inputs[`${field}.zh`].value.trim() };
    const edited = lang => before[lang] !== after[lang];
    album[field] = after;
    for (const lang of ["en", "zh"]) {
      const key = `${album.id}.${field}.${lang}`;
      if (edited(lang)) { pending.delete(key); changed = true; }
      if (edited(lang) && !edited(other(lang)) && after[other(lang)]) pending.add(`${album.id}.${field}.${other(lang)}`);
    }
  }
  if (album.isNew && !album.photos.length) {
    const taken = new Set(draft.filter(item => item !== album).map(item => item.id));
    const next = idOf(album.title.en, taken);
    for (const key of [...pending]) if (key.startsWith(`${album.id}.`)) { pending.delete(key); pending.add(`${next}.${key.slice(album.id.length + 1)}`); }
    album.id = next;
  }
  if (changed) touch();
  return changed;
}

// ---------- Wall ----------

function rerender() {
  window.photoWall.render(draft);
  if (window.photoWall.current) window.photoWall.rerenderView();
  refreshButtons();
}

function moveAlbum(from, to) {
  if (from === to || to < 0 || to >= draft.length) return;
  draft.splice(to, 0, draft.splice(from, 1)[0]);
  touch();
  rerender();
  notify("Album order changed. Save to keep it.");
}

async function leaveAlbum() {
  if (!window.photoWall.current) return;
  history.replaceState(null, "", location.pathname + location.search);
  dispatchEvent(new HashChangeEvent("hashchange"));
  for (let i = 0; i < 80 && window.photoWall.current; i++) await new Promise(resolve => setTimeout(resolve, 50));
}

async function deleteAlbum(album) {
  const frames = album.photos.length;
  const label = album.title.en || album.title.zh || album.id;
  if (!await confirmAction(`Delete “${label}”${frames ? ` and its ${frames} photo${frames === 1 ? "" : "s"}` : ""}? The files are removed from disk when you Save.`, "Delete album")) return;
  await leaveAlbum();
  draft.splice(draft.indexOf(album), 1);
  for (const key of [...pending]) if (key.startsWith(`${album.id}.`)) pending.delete(key);
  touch();
  rerender();
  notify(`Deleted “${label}”. Save to keep it.`);
}

const dragKind = event => [...(event.dataTransfer?.types ?? [])].includes("Files") ? "files" : event.dataTransfer?.types.includes("application/x-album") ? "album" : event.dataTransfer?.types.includes("application/x-photo") ? "photo" : "";

function decorateWall({ hang }) {
  wall = hang;
  hang.querySelectorAll(".album").forEach((item, index) => {
    const album = draft.find(entry => entry.id === item.dataset.album);
    if (!album) return;
    item.dataset.edit = "";
    item.draggable = true;
    item.querySelector(".album-link").draggable = false;
    item.querySelectorAll("img").forEach(img => { img.draggable = false; });
    const langs = missing(album);
    const tools = h("div", { class: "pe-album-tools", "data-nodrag": "" },
      tool("‹", "Move album earlier", () => moveAlbum(index, index - 1), { "aria-disabled": index === 0 ? "true" : null }),
      tool("›", "Move album later", () => moveAlbum(index, index + 1), { "aria-disabled": index === draft.length - 1 ? "true" : null }),
      tool("Text", "Edit album text", async () => { if (await editAlbumText(album)) rerender(); }),
      tool("Delete", "Delete album", () => deleteAlbum(album), { class: "pe-tool pe-danger" }));
    if (langs.length) tools.append(h("span", { class: "pe-badge", title: "Translation pending" }, `${langs.map(l => l.toUpperCase()).join("/")} pending`));
    if (!album.photos.length) tools.append(h("span", { class: "pe-badge" }, "Empty · hidden from visitors"));
    item.append(tools);
    item.addEventListener("dragstart", event => {
      if (event.target.closest("[data-nodrag]")) return event.preventDefault();
      event.dataTransfer.setData("application/x-album", album.id);
      event.dataTransfer.effectAllowed = "move";
      item.classList.add("pe-dragging");
    });
    item.addEventListener("dragend", () => hang.querySelectorAll(".pe-dragging, .pe-over").forEach(node => node.classList.remove("pe-dragging", "pe-over")));
    item.addEventListener("dragover", event => {
      const kind = dragKind(event);
      if (!kind || kind === "photo") return;
      event.preventDefault();
      event.dataTransfer.dropEffect = kind === "files" ? "copy" : "move";
      item.classList.add("pe-over");
    });
    item.addEventListener("dragleave", event => { if (!item.contains(event.relatedTarget)) item.classList.remove("pe-over"); });
    item.addEventListener("drop", event => {
      const kind = dragKind(event);
      item.classList.remove("pe-over");
      if (kind === "files") { event.preventDefault(); addFiles(album, [...event.dataTransfer.files]); }
      else if (kind === "album") {
        event.preventDefault();
        moveAlbum(draft.findIndex(entry => entry.id === event.dataTransfer.getData("application/x-album")), index);
      }
    });
  });
  refreshButtons();
}

// ---------- Album view ----------

function movePhoto(album, from, to) {
  if (from === to || to < 0 || to >= album.photos.length) return;
  album.photos.splice(to, 0, album.photos.splice(from, 1)[0]);
  touch();
  window.photoWall.render(draft);
  window.photoWall.rerenderView();
}

async function editAlt(album, photo) {
  const alt = typeof photo.alt === "string" ? { en: photo.alt, zh: "" } : photo.alt ?? {};
  const fields = {};
  const body = h("div", {}, h("p", {}, "Describe the photo for people who can’t see it, in both languages."));
  for (const lang of ["en", "zh"]) {
    fields[lang] = h("textarea", { rows: "3", maxlength: "300", "aria-label": `Alt text (${lang === "en" ? "English" : "中文"})`, lang: lang === "zh" ? "zh-CN" : "en" });
    fields[lang].value = alt[lang] ?? "";
    body.append(h("label", { class: "pe-field" }, h("span", {}, lang === "en" ? "English" : "中文"), fields[lang]));
  }
  const done = dialog("Alt text", body);
  fields.en.focus();
  if (!await done) return;
  photo.alt = { en: fields.en.value.trim(), zh: fields.zh.value.trim() };
  touch();
  window.photoWall.rerenderView();
}

function decorateView(state) {
  const album = draft.find(entry => entry.id === state.album.id);
  if (!album) return;
  state.album = album;
  const view = state.grid.closest("#album-view");
  [...state.grid.children].forEach((slot, index) => {
    const photo = album.photos[index];
    slot.draggable = true;
    slot.querySelectorAll("img").forEach(img => { img.draggable = false; });
    const isCover = album.cover === photo.file;
    slot.classList.toggle("pe-cover", isCover);
    const tools = h("span", { class: "pe-slot-tools", "data-nodrag": "" },
      tool(ICONS.star, isCover ? "This is the cover" : "Set as cover", () => {
        if (album.cover === photo.file) return;
        album.cover = photo.file; touch(); window.photoWall.render(draft); window.photoWall.rerenderView();
        const item = wall?.querySelector(`[data-album="${album.id}"]`);
        if (item && !window.photoWall.reduced()) { item.classList.add("pe-swap"); setTimeout(() => item.classList.remove("pe-swap"), 900); }
        notify("Cover changed. Save to keep it.");
      }, { "aria-pressed": isCover ? "true" : "false" }),
      tool(ICONS.left, "Move earlier", () => movePhoto(album, index, index - 1)),
      tool(ICONS.right, "Move later", () => movePhoto(album, index, index + 1)),
      tool(ICONS.alt, "Edit alt text", () => editAlt(album, photo)),
      tool(ICONS.trash, "Delete photo", () => {
        album.photos.splice(index, 1);
        if (album.cover === photo.file) album.cover = album.photos[0]?.file ?? "";
        touch();
        window.photoWall.render(draft);
        window.photoWall.rerenderView();
        notify("Photo removed. Save to delete its files.");
      }, { class: "pe-tool pe-danger" }));
    slot.append(tools);
    if (isCover) slot.append(h("span", { class: "pe-flag" }, "Cover"));
    if (!hasAlt(photo)) slot.append(h("span", { class: "pe-flag pe-warn" }, "No alt"));
    slot.addEventListener("dragstart", event => {
      if (event.target.closest("[data-nodrag]")) return event.preventDefault();
      event.dataTransfer.setData("application/x-photo", String(index));
      event.dataTransfer.effectAllowed = "move";
      slot.classList.add("pe-dragging");
    });
    slot.addEventListener("dragend", () => state.grid.querySelectorAll(".pe-dragging, .pe-over").forEach(node => node.classList.remove("pe-dragging", "pe-over")));
    slot.addEventListener("dragover", event => {
      if (dragKind(event) !== "photo") return;
      event.preventDefault();
      slot.classList.add("pe-over");
    });
    slot.addEventListener("dragleave", () => slot.classList.remove("pe-over"));
    slot.addEventListener("drop", event => {
      if (dragKind(event) !== "photo") return;
      event.preventDefault();
      event.stopPropagation();
      movePhoto(album, Number(event.dataTransfer.getData("application/x-photo")), index);
    });
  });
  if (!album.photos.length) {
    state.scroller.append(h("p", { class: "pe-empty shell" }, "No photos yet. Drop images here or use “+ Add photos”."));
  }
  if (!view.dataset.peDrop) {
    view.dataset.peDrop = "1";
    view.addEventListener("dragover", event => { if (dragKind(event) === "files") { event.preventDefault(); view.classList.add("pe-dropping"); } });
    view.addEventListener("dragleave", event => { if (!view.contains(event.relatedTarget)) view.classList.remove("pe-dropping"); });
    view.addEventListener("drop", event => {
      view.classList.remove("pe-dropping");
      if (dragKind(event) !== "files") return;
      event.preventDefault();
      const open = window.photoWall.current?.album;
      if (open) addFiles(draft.find(entry => entry.id === open.id), [...event.dataTransfer.files]);
    });
  }
  refreshButtons();
}

// ---------- Photo processing ----------

const canvasOf = (w, h) => typeof OffscreenCanvas === "function" ? new OffscreenCanvas(w, h) : Object.assign(document.createElement("canvas"), { width: w, height: h });
const encode = (canvas, type, quality) => canvas.convertToBlob
  ? canvas.convertToBlob({ type, quality })
  : new Promise(resolve => canvas.toBlob(resolve, type, quality));
let avifSupport;
async function canAvif() {
  if (avifSupport === undefined) {
    const blob = await encode(canvasOf(2, 2), "image/avif", .7).catch(() => null);
    avifSupport = blob?.type === "image/avif";
  }
  return avifSupport;
}
const toDataUrl = blob => new Promise((resolve, reject) => {
  const reader = new FileReader();
  reader.onload = () => resolve(reader.result);
  reader.onerror = reject;
  reader.readAsDataURL(blob);
});

// Decoding through createImageBitmap applies EXIF orientation; re-encoding from pixels drops every metadata block.
async function derive(file, onStep) {
  let bitmap;
  try { bitmap = await createImageBitmap(file, { imageOrientation: "from-image" }); }
  catch { throw new Error("This browser cannot decode that image."); }
  const { width: w, height: hgt } = bitmap;
  const long = Math.max(w, hgt);
  const sizes = EDGES.filter(edge => edge <= long);
  if (!sizes.length) { bitmap.close(); throw new Error(`Too small: the long edge is ${long}px (minimum ${EDGES[0]}px).`); }
  const avif = await canAvif();
  const formats = ["webp", "jpg", ...(avif ? ["avif"] : [])];
  const variants = [];
  for (const edge of sizes) {
    const scale = edge / long;
    const canvas = canvasOf(Math.round(w * scale), Math.round(hgt * scale));
    const context = canvas.getContext("2d");
    context.imageSmoothingQuality = "high";
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    for (const ext of formats) {
      if (ext === "jpg" && !JPEG_EDGES.includes(edge)) continue;
      let source = canvas;
      if (ext === "jpg") {
        source = canvasOf(canvas.width, canvas.height);
        const flat = source.getContext("2d");
        flat.fillStyle = "#fff";
        flat.fillRect(0, 0, source.width, source.height);
        flat.drawImage(canvas, 0, 0);
      }
      const type = ext === "jpg" ? "image/jpeg" : `image/${ext}`;
      const blob = await encode(source, type, ext === "jpg" ? .8 : ext === "avif" ? .65 : .78);
      if (!blob || blob.type !== type) throw new Error(`The browser could not encode ${ext.toUpperCase()}.`);
      variants.push({ edge, ext, blob });
      onStep();
    }
  }
  const tinyScale = 16 / long;
  const tiny = canvasOf(Math.max(1, Math.round(w * tinyScale)), Math.max(1, Math.round(hgt * tinyScale)));
  tiny.getContext("2d").drawImage(bitmap, 0, 0, tiny.width, tiny.height);
  const lqip = await toDataUrl(await encode(tiny, "image/webp", .4));
  const pixels = tiny.getContext("2d").getImageData(0, 0, tiny.width, tiny.height).data;
  const sum = [0, 0, 0];
  for (let i = 0; i < pixels.length; i += 4) for (let c = 0; c < 3; c++) sum[c] += pixels[i + c];
  const count = pixels.length / 4;
  const color = `#${sum.map(v => Math.round(v / count).toString(16).padStart(2, "0")).join("")}`;
  bitmap.close();
  return { w, h: hgt, sizes, formats, variants, lqip, color };
}

const rowFor = name => {
  const bar = h("progress", { max: "100", value: "0", "aria-label": `Progress for ${name}` });
  const note = h("span", { class: "pe-row-note" }, "Waiting…");
  const row = h("li", {}, h("span", { class: "pe-row-name", title: name }, name), bar, note);
  uploads.querySelector("ul").append(row);
  uploads.hidden = false;
  return {
    set(value, text) { bar.value = value; note.textContent = text; },
    fail(text) { row.dataset.error = ""; bar.value = 0; note.textContent = text; },
    done(text) { row.dataset.done = ""; bar.value = 100; note.textContent = text; },
  };
};
uploads.append(h("div", { class: "pe-uploads-head" }, h("strong", {}, "Uploads"), button("Clear", "Clear finished uploads", { "data-clear": "" })), h("ul"));
uploads.querySelector("[data-clear]").addEventListener("click", () => {
  uploads.querySelectorAll("li[data-done], li[data-error]").forEach(row => row.remove());
  uploads.hidden = !uploads.querySelector("li");
});

async function post(path, body, type = "application/json") {
  const response = await fetch(path, { method: "POST", headers: { "Content-Type": type }, body });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || `Request failed (${response.status}).`);
  return data;
}

async function addFiles(album, files) {
  if (!album || !files.length) return;
  busy++;
  refreshButtons();
  const added = [];
  let rejected = 0;
  for (const file of files) {
    const row = rowFor(file.name);
    if (!file.type.startsWith("image/")) { row.fail("Rejected: not an image."); rejected++; continue; }
    if (file.size > MAX_BYTES) { row.fail(`Rejected: ${(file.size / 1048576).toFixed(0)} MB is over the 40 MB limit.`); rejected++; continue; }
    try {
      row.set(2, "Decoding…");
      let steps = 0;
      const total = EDGES.length * 2 + 4;
      const result = await derive(file, () => row.set(Math.min(60, 5 + (++steps / total) * 60), "Processing…"));
      const slug = file.name.replace(/\.[^.]+$/, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40) || "photo";
      let name = slug;
      const taken = new Set(album.photos.map(photo => photo.file));
      while (taken.has(name)) name = `${slug}-${Math.random().toString(16).slice(2, 6)}`;
      let sent = 0;
      for (const { edge, ext, blob } of result.variants) {
        await post(`/_editor/photo-file?album=${encodeURIComponent(album.id)}&name=${encodeURIComponent(`${name}-${edge}.${ext}`)}`, blob, "application/octet-stream");
        row.set(60 + (++sent / result.variants.length) * 40, `Uploading ${sent} / ${result.variants.length}`);
      }
      const photo = { file: name, w: result.w, h: result.h, alt: { en: "", zh: "" }, sizes: result.sizes, color: result.color, lqip: result.lqip, formats: result.formats };
      album.photos.push(photo);
      if (!album.cover) album.cover = photo.file;
      added.push(photo);
      row.done(`Added · ${result.w}×${result.h}`);
      touch();
      window.photoWall.render(draft);
      if (window.photoWall.current) window.photoWall.rerenderView();
    } catch (error) {
      row.fail(error.message);
      rejected++;
    }
  }
  busy--;
  refreshButtons();
  notify(`${added.length} photo${added.length === 1 ? "" : "s"} added${rejected ? `, ${rejected} rejected` : ""}. Save to publish them to albums.json.`, !added.length && rejected > 0);
}

// ---------- Save / discard ----------

async function load() {
  const response = await fetch("/_editor/photos");
  if (!response.ok) throw new Error("Cannot load the photo list.");
  const data = await response.json();
  revision = data.revision;
  draft = data.albums;
  pending = new Set(data.pending);
}

async function doSave() {
  const noAlt = draft.reduce((n, album) => n + album.photos.filter(photo => !hasAlt(photo)).length, 0);
  save.disabled = true;
  notify("Saving…");
  try {
    const clean = draft.map(({ isNew: _, ...album }) => album);
    const data = await post("/_editor/photos", JSON.stringify({ revision, albums: clean, pending: [...pending] }));
    revision = data.revision;
    draft = data.albums;
    pending = new Set(data.pending);
    dirty = false;
    rerender();
    notify(`Saved to photos/albums.json${data.removed ? ` · ${data.removed} unused file${data.removed === 1 ? "" : "s"} removed` : ""}.${noAlt ? ` ${noAlt} photo${noAlt === 1 ? " has" : "s have"} no alt text.` : ""}`);
  } catch (error) {
    notify(error.message, true);
    refreshButtons();
  }
}

async function doDiscard() {
  if (dirty && !await confirmAction("Discard all unsaved photo and text changes? Files uploaded since the last save are deleted.", "Discard")) return;
  try {
    await leaveAlbum();
    await post("/_editor/photos/cleanup", "{}");
    await load();
    dirty = false;
    window.photoWall.render(draft);
    uploads.querySelector("ul").replaceChildren();
    uploads.hidden = true;
    notify("Changes discarded.");
  } catch (error) { notify(error.message, true); }
  refreshButtons();
}

addAlbum.addEventListener("click", async () => {
  const album = { id: idOf("untitled", new Set(draft.map(item => item.id))), title: { en: "Untitled album", zh: "" }, subtitle: { en: "", zh: "" }, date: { en: "", zh: "" }, location: { en: "", zh: "" }, cover: "", photos: [], isNew: true };
  draft.push(album);
  touch();
  window.photoWall.render(draft);
  hangScroll(album.id);
  const changed = await editAlbumText(album);
  album.isNew = false;
  if (!changed && !album.title.en) { album.title.en = "Untitled album"; }
  window.photoWall.render(draft);
  hangScroll(album.id);
  notify("Album added. Drop photos on its stack, or open it and add photos. Save to keep it.");
});
addPhotos.addEventListener("click", () => picker.click());
editText.addEventListener("click", async () => {
  const open = window.photoWall.current?.album;
  if (open && await editAlbumText(draft.find(entry => entry.id === open.id))) rerender();
});
removeAlbum.addEventListener("click", () => {
  const open = window.photoWall.current?.album;
  if (open) deleteAlbum(draft.find(entry => entry.id === open.id));
});
picker.addEventListener("change", () => {
  const open = window.photoWall.current?.album;
  const files = [...picker.files];
  picker.value = "";
  if (open) addFiles(draft.find(entry => entry.id === open.id), files);
});
save.addEventListener("click", doSave);
discard.addEventListener("click", doDiscard);
addEventListener("beforeunload", event => { if (dirty || busy) { event.preventDefault(); event.returnValue = ""; } });
addEventListener("hashchange", refreshButtons);
const hangScroll = id => wall?.querySelector(`[data-album="${id}"]`)?.scrollIntoView({ block: "center", behavior: window.photoWall.reduced() ? "auto" : "smooth" });

// Files dropped anywhere else must not navigate the tab away.
for (const type of ["dragover", "drop"]) addEventListener(type, event => { if (dragKind(event) === "files") event.preventDefault(); });

// ---------- Boot ----------

async function start() {
  await load();
  document.addEventListener("photowall:wall", event => { decorateWall(event.detail); });
  document.addEventListener("photowall:view", event => { decorateView(event.detail); });
  document.addEventListener("photowall:close", refreshButtons);
  // The wall booted with the on-disk list; swap to the draft so edits and the server agree.
  window.photoWall.render(draft);
  if (window.photoWall.current) window.photoWall.rerenderView();
  refreshButtons();
  notify("Drag stacks to reorder, drop photos onto a stack, or open an album to edit it.");
}

const ready = () => start().catch(error => notify(error.message, true));
if (window.photoWall) ready(); else document.addEventListener("photowall:wall", ready, { once: true });
