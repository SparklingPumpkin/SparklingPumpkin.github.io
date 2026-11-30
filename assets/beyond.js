// Beyond Research page effects. The text is readable before any of this runs.
import { motion, idle } from "./section.js?v=3";

idle(async () => {
  try {
    const { createGoBoard } = await import("./beyond-go.js?v=4");
    const board = document.querySelector(".go-board");
    if (board) createGoBoard(board, document.querySelector(".go-log"), motion);
  } catch (error) {
    console.warn("Go board unavailable.", error);
  }
  try {
    const { createEnso, createInk } = await import("./beyond-ink.js?v=2");
    const area = document.querySelector(".pastime-drawing");
    if (!area) return;
    const demo = createEnso(area.querySelector(".enso"), motion);
    area.ink = createInk(area, area.querySelector(".ink"), motion, demo);
    area.demo = demo;
  } catch (error) {
    console.warn("Drawing effects unavailable.", error);
  }
});
