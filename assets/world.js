import { createRenderer } from "./renderer.js";

const descriptions = {
  earth: ["12,742 km across", "Earth", "Continents emerge where the light meets the planet."],
  eurasia: ["31° N · 121° E", "Eurasia", "Follow Asia’s eastern coast to the Yangtze delta."],
  shanghai: ["Yangtze River Delta", "Shanghai", "The Oriental Pearl Tower and Shanghai Tower rise above Pudong."],
  forest: ["Gongqing Forest Park", "Forest", "Farther along the Huangpu, the city gives way to trees."],
  chair: ["About 1 m tall", "Chair", "Wood grain and joinery turn raw material into a seat."],
  grain: ["Material science", "Grain", "Wood is stiffer along its fibers. Run the grain down the legs to carry the load."],
  joinery: ["Woodworking", "Joinery", "A tongue cut into the rail fits a socket in the leg."],
  structure: ["Structural mechanics", "Structure", "Follow the load from the seat, through the legs and into the floor."],
  design: ["Charles and Ray Eames · 1946", "Design", "The LCW chair used molded layers of plywood to curve the seat and back."],
};

const canvas = document.querySelector(".field");
const motion = matchMedia("(prefers-reduced-motion: reduce)");
let paused = motion.matches;
const renderer = createRenderer(canvas, () => !paused);
if (renderer) start();

function start() {
  const composition = document.querySelector(".composition");
  const explore = composition.querySelector(".explore");
  const playback = composition.querySelector(".playback");
  const motionButton = playback.querySelector(".motion-toggle");
  const fallback = composition.querySelector(".fallback-orbit");
  const notes = document.querySelector(".field-notes");
  const caption = [
    composition.querySelector(".scene-context"),
    composition.querySelector(".scene-name"),
    composition.querySelector(".scene-note"),
  ];
  const layers = [...explore.querySelectorAll("[data-layer]")];
  const chapters = [...explore.querySelectorAll("[data-chapters]")];
  const selection = { physical: "earth", knowledge: "grain" };
  let layer = "physical";

  function updateMotion() {
    document.body.dataset.motion = paused ? "paused" : "playing";
    motionButton.textContent = paused ? "Resume motion" : "Pause motion";
    renderer.syncMotion();
  }

  function select(scene) {
    selection[layer] = scene;
    for (const group of chapters) {
      for (const button of group.querySelectorAll("button")) {
        button.setAttribute("aria-pressed", button.dataset.scene === selection[group.dataset.chapters]);
      }
    }
    for (const [i, part] of caption.entries()) part.textContent = descriptions[scene][i];
    renderer.select(scene);
  }

  function showLayer(name) {
    layer = name;
    for (const button of layers) button.setAttribute("aria-pressed", button.dataset.layer === name);
    for (const group of chapters) group.hidden = group.dataset.chapters !== name;
    select(selection[name]);
  }

  function navigate(event, buttons, action) {
    const index = buttons.indexOf(event.target);
    if (index === -1) return;
    const keys = {
      ArrowLeft: (index + buttons.length - 1) % buttons.length,
      ArrowRight: (index + 1) % buttons.length,
      Home: 0,
      End: buttons.length - 1,
    };
    const next = keys[event.key];
    if (typeof next !== "number") return;
    event.preventDefault();
    const button = buttons[next];
    button.focus();
    action(button);
  }

  for (const button of layers) button.addEventListener("click", () => showLayer(button.dataset.layer));
  explore.querySelector(".layers").addEventListener("keydown", event =>
    navigate(event, layers, button => showLayer(button.dataset.layer)));
  for (const group of chapters) {
    const buttons = [...group.querySelectorAll("button")];
    for (const button of buttons) button.addEventListener("click", () => select(button.dataset.scene));
    group.addEventListener("keydown", event => navigate(event, buttons, button => select(button.dataset.scene)));
  }

  canvas.addEventListener("keydown", event => {
    const vector = {
      ArrowLeft: [-.21, 0], ArrowRight: [.21, 0], ArrowUp: [0, -.17], ArrowDown: [0, .17],
    }[event.key];
    if (!Array.isArray(vector)) return;
    event.preventDefault();
    renderer.nudge(...vector);
  });
  motionButton.addEventListener("click", () => {
    paused = !paused;
    updateMotion();
  });
  motion.addEventListener("change", event => {
    paused = event.matches;
    updateMotion();
  });

  function followHash() {
    if (location.hash === "#knowledge") {
      showLayer("knowledge");
      composition.parentElement.scrollIntoView();
    }
    if (chapters[1].querySelector(`[data-scene="${CSS.escape(location.hash.slice(1))}"]`)) notes.open = true;
  }

  canvas.hidden = false;
  fallback.hidden = true;
  playback.hidden = false;
  explore.hidden = false;
  notes.open = false;
  document.querySelector(".reference").removeAttribute("id");
  composition.parentElement.id = "knowledge";
  window.addEventListener("hashchange", followHash);
  followHash();
  updateMotion();
}
