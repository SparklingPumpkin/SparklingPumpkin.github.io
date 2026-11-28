(() => {
  const motion = matchMedia("(prefers-reduced-motion: reduce)");

  const selector = document.querySelector(".scale-selector");
  const fallback = document.querySelector(".scale-fallback");
  const scaleButtons = [...selector.querySelectorAll("button")];
  const world = document.querySelector(".world");
  const stage = world.querySelector(".world-stage");
  const coordinate = world.querySelector(".world-coordinate");
  const title = world.querySelector(".world-title");
  const note = world.querySelector(".world-note");
  let frame = stage.querySelector("img");
  const earthTemplate = frame.cloneNode();
  let request = 0;

  async function showScale(button) {
    const sequence = ++request;
    const scale = button.dataset.scale;
    const previous = scaleButtons.findIndex(item => item.getAttribute("aria-pressed") === "true");
    if (world.dataset.state === scale) return;

    const detail = fallback.querySelector(`[data-detail="${scale}"]`);
    const next = scale === "earth" ? earthTemplate.cloneNode() : new Image();
    if (scale !== "earth") {
      next.className = "world-frame";
      next.dataset.scale = scale;
      next.alt = detail.dataset.alt;
      next.src = detail.querySelector("a").href;
      if (scale !== "chair") next.classList.add("is-detail");
    }

    try {
      await next.decode();
    } catch {
      if (sequence === request) {
        fallback.hidden = false;
        fallback.open = true;
      }
      return;
    }
    if (sequence !== request) return;

    const direction = Math.sign(scaleButtons.indexOf(button) - previous);
    const outgoing = frame;
    stage.replaceChildren(outgoing, next);
    outgoing.alt = "";
    outgoing.setAttribute("aria-hidden", "true");
    frame = next;
    world.dataset.state = scale;
    coordinate.textContent = detail.dataset.coordinate;
    title.textContent = detail.querySelector("strong").textContent;
    note.textContent = detail.querySelector("span").textContent;
    for (const control of scaleButtons) control.setAttribute("aria-pressed", control === button);

    if (motion.matches || !next.animate) {
      outgoing.remove();
      return;
    }

    outgoing.getAnimations().forEach(animation => animation.cancel());
    outgoing.animate([
      { opacity: 1, transform: "scale(1)" },
      { opacity: 0, transform: `scale(${1 + direction * .32})` },
    ], { duration: 440, easing: "cubic-bezier(.32, .01, .34, 1)", fill: "forwards" })
      .finished.then(() => outgoing.remove(), () => outgoing.remove());
    next.animate([
      { opacity: 0, transform: `scale(${1 - direction * .24})`, filter: "blur(6px)" },
      { opacity: 1, transform: "scale(1)", filter: "blur(0)" },
    ], { duration: 670, easing: "cubic-bezier(.17, .72, .25, 1)" });
  }

  function navigateKeys(event, controls, activate) {
    const index = controls.indexOf(event.target);
    if (index < 0) return;
    const destinations = {
      ArrowLeft: (index + controls.length - 1) % controls.length,
      ArrowRight: (index + 1) % controls.length,
      Home: 0,
      End: controls.length - 1,
    };
    const destination = destinations[event.key];
    if (typeof destination !== "number") return;
    event.preventDefault();
    controls[destination].focus();
    activate(controls[destination]);
  }

  for (const button of scaleButtons) button.addEventListener("click", () => showScale(button));
  selector.addEventListener("keydown", event => navigateKeys(event, scaleButtons, showScale));
  fallback.hidden = true;
  selector.hidden = false;

  const tabList = document.querySelector(".knowledge-tabs");
  const plates = [...document.querySelectorAll(".knowledge-plates .plate")];
  const tabs = plates.map((plate, index) => {
    const tab = document.createElement("button");
    tab.type = "button";
    tab.id = `tab-${plate.id}`;
    tab.textContent = plate.dataset.tab;
    tab.setAttribute("role", "tab");
    tab.setAttribute("aria-controls", plate.id);
    tab.setAttribute("aria-selected", index === 0);
    tab.tabIndex = index === 0 ? 0 : -1;
    plate.setAttribute("role", "tabpanel");
    plate.setAttribute("aria-labelledby", tab.id);
    plate.tabIndex = 0;
    plate.hidden = index !== 0;
    tabList.append(tab);
    return tab;
  });

  function showPlate(tab) {
    if (tab.getAttribute("aria-selected") === "true") return;
    for (const [index, control] of tabs.entries()) {
      const selected = control === tab;
      control.setAttribute("aria-selected", selected);
      control.tabIndex = selected ? 0 : -1;
      plates[index].hidden = !selected;
    }
    const picture = document.getElementById(tab.getAttribute("aria-controls")).querySelector("img");
    if (!motion.matches && picture.animate) {
      picture.getAnimations().forEach(animation => animation.cancel());
      picture.animate([{ opacity: .5, transform: "scale(1.04)" }, { opacity: 1, transform: "scale(1)" }],
        { duration: 330, easing: "ease-out" });
    }
  }

  for (const tab of tabs) tab.addEventListener("click", () => showPlate(tab));
  tabList.addEventListener("keydown", event => navigateKeys(event, tabs, showPlate));
  tabList.setAttribute("role", "tablist");
  tabList.hidden = false;
})();
