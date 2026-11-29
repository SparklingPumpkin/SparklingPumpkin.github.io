// Research page effects. The text is readable before any of this runs.
import { motion, idle } from "./section.js?v=1";

idle(async () => {
  try {
    const { createResearchScene } = await import("./research-scene.js?v=1");
    const stage = document.querySelector(".scene-stage");
    if (stage && !createResearchScene(stage, motion)) throw new Error("WebGL2 unavailable");
  } catch (error) {
    // Without the scene the copy and figure take the whole card.
    document.querySelector(".paper-feature")?.classList.add("no-scene");
    console.warn("Research scene unavailable.", error.message);
  }
  try {
    const { createAmbientScene } = await import("./ambient-scenes.js?v=1");
    for (const canvas of document.querySelectorAll(".paper-ambient")) createAmbientScene(canvas, canvas.dataset.scene, motion);
  } catch (error) {
    console.warn("Ambient scenes unavailable.", error);
  }
});
