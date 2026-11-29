// Experience page effects. The text is readable before any of this runs.
import { motion, idle } from "./section.js?v=1";

idle(async () => {
  const stage = document.querySelector(".lidar-stage");
  try {
    const { createLidarScene } = await import("./lidar-scene.js?v=2");
    if (stage && !createLidarScene(stage, motion)) throw new Error("WebGL2 unavailable");
  } catch (error) {
    stage?.classList.add("no-scene");
    console.warn("Lidar scene unavailable.", error.message);
  }
});
