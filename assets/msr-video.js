// Loads the overview video only when asked. The player swallows keys and clicks so the atlas never steps bodies or navigates.
for (const player of document.querySelectorAll("[data-msr-video]")) {
  for (const type of ["keydown", "click"]) {
    player.addEventListener(type, event => { if (event.key !== "Escape") event.stopPropagation(); });
  }
  player.querySelector(".mv-play").addEventListener("click", () => {
    const video = document.createElement("video");
    video.controls = true;
    video.playsInline = true;
    video.preload = "none";
    video.poster = player.dataset.poster;
    video.src = player.dataset.src;
    video.setAttribute("aria-label", player.querySelector(".mv-play").getAttribute("aria-label"));
    player.replaceChildren(video);
    video.play().catch(() => {});
    video.focus({ preventScroll: true });
  });
}
