// Beyond Research page effects. The text is readable before any of this runs.
import { motion, idle } from "./section.js?v=1";

idle(async () => {
  try {
    const { createGoBoard, createInk } = await import("./beyond-scenes.js?v=1");
    const board = document.querySelector(".go-board");
    if (board) createGoBoard(board, motion);
    const area = document.querySelector(".pastime-drawing");
    const ink = area?.querySelector(".ink");
    if (area && ink) area.ink = createInk(area, ink, motion);
  } catch (error) {
    console.warn("Beyond Research effects unavailable.", error);
  }
});
