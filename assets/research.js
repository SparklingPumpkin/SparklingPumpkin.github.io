// Research page effects. The text is readable before any of this runs.
import { motion, idle } from "./section.js?v=1";

idle(async () => {
  try {
    const { createResearchScene } = await import("./research-scene.js?v=1");
    const stage = document.querySelector(".scene-stage");
    if (stage) createResearchScene(stage, motion);
  } catch (error) {
    console.warn("Research scene unavailable.", error);
  }
  try {
    const { createAmbientScene } = await import("./ambient-scenes.js?v=1");
    for (const canvas of document.querySelectorAll(".paper-ambient")) createAmbientScene(canvas, canvas.dataset.scene, motion);
  } catch (error) {
    console.warn("Ambient scenes unavailable.", error);
  }
});
