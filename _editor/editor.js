const fields = document.querySelector("#fields");
const status = document.querySelector("#status");
const save = document.querySelector("#save");
const page = document.querySelector("#page");
const lang = document.querySelector("#lang");
const preview = document.querySelector("#preview");
const openPreview = document.querySelector("#open-preview");
let data, revision, pending = new Set(), expanded, dirty = false, saving = false;

function element(tag, { className, text, ...attributes } = {}) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text) node.textContent = text;
  for (const [name, value] of Object.entries(attributes)) node.setAttribute(name, value);
  return node;
}

function setStatus(message, error = false) {
  status.textContent = message;
  status.toggleAttribute("data-error", error);
}

function changed() {
  dirty = true;
  save.disabled = false;
  setStatus("有未保存的更改 / Unsaved changes");
}

function group(parent, title, key, initiallyOpen = false) {
  const details = element("details");
  details.dataset.group = key;
  details.open = expanded?.has(key) ?? initiallyOpen;
  const panel = element("div", { className: "group-contents" });
  details.append(element("summary", { text: title }), panel);
  parent.append(details);
  return panel;
}

function field(parent, label, path, read, write, bilingual = false) {
  const wrapper = element("div", { className: "field", "data-field": path });
  wrapper.toggleAttribute("data-pending", pending.has(path));
  wrapper.append(element("span", { className: "field-name", text: label }));
  const inputs = element("div", { className: bilingual ? "pair" : "shared" });
  for (const side of bilingual ? ["zh", "en"] : ["shared"]) {
    const area = element("textarea", { rows: "1", "aria-label": `${label} (${side})`, spellcheck: "false" });
    area.value = read(side) ?? "";
    area.addEventListener("input", () => { write(side, area.value); changed(); });
    inputs.append(area);
  }
  wrapper.append(inputs);
  parent.append(wrapper);
}

function copyFields(parent, path, source, skip = []) {
  for (const [key, value] of Object.entries(source)) {
    if (skip.includes(key)) continue;
    const fieldPath = path ? `${path}.${key}` : key;
    if (typeof value === "string") {
      field(parent, key, fieldPath, () => source[key], (_, next) => { source[key] = next; });
    } else if (Object.hasOwn(value, "zh") && Object.hasOwn(value, "en")) {
      field(parent, key, fieldPath, side => value[side], (side, next) => { value[side] = next; }, true);
    } else {
      copyFields(group(parent, key, fieldPath, true), fieldPath, value);
    }
  }
}

function cardFields(panel, body, path) {
  const list = element("div");
  panel.append(list);
  const render = () => {
    list.replaceChildren();
    body.cards.forEach((card, i) => {
      const cardPath = `${path}.${i}`;
      const box = element("section", { className: "card" });
      const bar = element("div", { className: "card-bar" });
      bar.append(element("h4", { text: `CARD ${String(i + 1).padStart(2, "0")}` }));
      const button = (text, label, action, disabled = false) => {
        const node = element("button", { text, type: "button", "aria-label": `${label} ${i + 1}` });
        node.disabled = disabled;
        node.addEventListener("click", () => {
          const next = action();
          changed();
          render();
          (list.children[next]?.querySelector("textarea") ?? add).focus();
        });
        bar.append(node);
      };
      const move = next => {
        [body.cards[i], body.cards[next]] = [body.cards[next], body.cards[i]];
        return next;
      };
      button("↑", "Move card up", () => move(i - 1), i === 0);
      button("↓", "Move card down", () => move(i + 1), i === body.cards.length - 1);
      button("移除", "Remove card", () => {
        body.cards.splice(i, 1);
        return Math.min(i, body.cards.length - 1);
      });
      box.append(bar);
      copyFields(box, cardPath, card, ["source", "link"]);
      field(box, "link / 链接", `${cardPath}.link`, () => card.link, (_, next) => { card.link = next.trim(); });
      list.append(box);
    });
  };
  const add = element("button", { type: "button", text: "+ 添加卡片 / Add card" });
  add.addEventListener("click", () => {
    body.cards.push({ source: null, title: { zh: "", en: "" }, text: { zh: "", en: "" } });
    changed();
    render();
    list.lastElementChild.querySelector("textarea").focus();
  });
  panel.append(add);
  render();
}

function render() {
  const firstRender = !fields.firstElementChild;
  if (!firstRender) expanded = new Set([...fields.querySelectorAll("details[open]")].map(node => node.dataset.group));
  fields.replaceChildren();
  const selected = page.value;
  while (page.options.length > 1) page.remove(1);
  const general = group(fields, "站点和界面文字 / Site & interface copy", "site");
  copyFields(general, "", { name: data.name });
  for (const [i, profile] of data.profiles.entries()) {
    const profilePanel = group(general, profile[0] || `Profile ${i + 1}`, `profiles.${i}`);
    field(profilePanel, "label", `profiles.${i}.label`, () => profile[0], (_, next) => { profile[0] = next; });
    field(profilePanel, "link", `profiles.${i}.link`, () => profile[1], (_, next) => { profile[1] = next; });
  }
  const ui = group(general, "界面字符串 / UI strings", "ui");
  copyFields(ui, "ui", data.ui);
  data.sectors.forEach((sector, i) => {
    const route = `/${sector.id}/`;
    const sectorLabel = `${sector.number} / ${sector.name.zh} · ${sector.name.en}`;
    page.append(new Option(sectorLabel, route));
    const sectorPath = `sectors.${sector.id}`;
    const sectorPanel = group(fields, sectorLabel, sectorPath, i === 0);
    copyFields(group(sectorPanel, "星系文字 / Galaxy copy", `${sectorPath}.copy`), sectorPath, sector, ["id", "number", "bodies"]);
    sector.bodies.forEach((body, j) => {
      const bodyLabel = `${body.name.zh} / ${body.name.en}`;
      page.append(new Option(`↳ ${bodyLabel}`, `${route}?focus=${body.id}`));
      const path = `${sectorPath}.bodies.${body.id}`;
      const bodyPanel = group(sectorPanel, bodyLabel, path, i === 0 && j === 0);
      copyFields(group(bodyPanel, "天体文字 / Body copy", `${path}.copy`), path, body, ["id", "cards"]);
      bodyPanel.append(element("p", { className: "group-caption", text: "卡片 / FIELD NOTES" }));
      cardFields(bodyPanel, body, `${path}.cards`);
    });
  });
  page.value = firstRender ? "/research/?focus=msr-3d" : selected;
}

function reloadPreview() {
  const url = new URL(page.value, location.origin);
  url.searchParams.set("lang", lang.value);
  openPreview.href = url.href;
  preview.src = url.href;
}

function receive(result) {
  ({ revision, data } = result);
  pending = new Set(result.pendingEnglish);
  render();
  reloadPreview();
}

async function request(options) {
  const response = await fetch("/_editor/content", options);
  const result = await response.json();
  if (!response.ok) throw new Error(result.error);
  return result;
}

save.addEventListener("click", async () => {
  if (saving || !dirty) return;
  saving = true;
  save.disabled = true;
  fields.inert = true;
  setStatus("正在保存和生成… / Saving and regenerating…");
  try {
    const result = await request({
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ revision, data }),
    });
    receive(result);
    dirty = false;
    setStatus(`已保存并生成 / Saved and regenerated · ${result.changed} changes · ${pending.size} pending EN`);
  } catch (error) {
    setStatus(error.message, true);
  } finally {
    saving = false;
    save.disabled = !dirty;
    fields.inert = false;
  }
});
page.addEventListener("change", reloadPreview);
lang.addEventListener("change", reloadPreview);
addEventListener("beforeunload", event => { if (dirty) event.preventDefault(); });
try {
  receive(await request());
  setStatus("本机编辑器 · 改动不会自动提交 / Local editor · Changes are not committed");
} catch (error) {
  setStatus(error.message, true);
}
