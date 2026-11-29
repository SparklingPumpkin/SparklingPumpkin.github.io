// Section pages: after a dive from a home planet, the section colour covers
// the first frame (set by the inline head script) and shrinks to the centre.
const root = document.documentElement;
if (root.classList.contains("arriving")) {
  try { sessionStorage.removeItem("distill:dive"); } catch { /* private mode */ }
  requestAnimationFrame(() => requestAnimationFrame(() => root.classList.add("is-revealing")));
  setTimeout(() => root.classList.remove("arriving", "is-revealing"), 900);
}
