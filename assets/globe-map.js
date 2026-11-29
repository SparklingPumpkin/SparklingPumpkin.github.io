import { LAND } from "./land.js?v=2";

// The map is painted once in equirectangular coordinates. Its channels hold
// land coverage, point intensity, and coastline coverage.
export function createGlobeMap() {
  const canvas = document.createElement("canvas");
  const width = canvas.width = matchMedia("(max-width: 700px)").matches ? 2048 : 4096;
  const height = canvas.height = width / 2;
  const context = canvas.getContext("2d", { willReadFrequently: true });
  const coast = new Path2D();

  for (const ring of LAND) {
    coast.moveTo((ring[0] + 1800) * width / 3600, (900 - ring[1]) * height / 1800);
    for (let index = 2; index < ring.length; index += 2) {
      coast.lineTo((ring[index] + 1800) * width / 3600, (900 - ring[index + 1]) * height / 1800);
    }
    coast.closePath();
  }

  context.fillStyle = "#000";
  context.fillRect(0, 0, width, height);
  context.fillStyle = "#f00";
  context.fill(coast);
  const land = context.getImageData(0, 0, width, height);

  let seed = 4051;
  function random() {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  }

  const count = 62000;
  const goldenRatio = .618033988749895;
  context.globalCompositeOperation = "lighter";
  for (let index = 0; index < count; index++) {
    const latitude = Math.asin(2 * (index + .5) / count - 1);
    const longitude = (index * goldenRatio % 1) * 2 * Math.PI;
    const x = Math.floor(longitude * width / (2 * Math.PI));
    const y = Math.floor((.5 - latitude / Math.PI) * height);
    if (land.data[(y * width + x) * 4] < 240) continue;

    const density = .56 + .19 * Math.sin(longitude * 9 + latitude * 13)
      + .13 * Math.sin(longitude * 23 - latitude * 19);
    if (random() > density) continue;
    const size = (1.4 + random() * 1.4) * width / 4096;
    const mapWidth = size / Math.max(.24, Math.cos(latitude));
    context.fillStyle = "#0f0";
    context.globalAlpha = .23 + random() * .59;
    context.fillRect(x - mapWidth / 2, y - size / 2, mapWidth, size);
  }

  context.globalAlpha = 1;
  context.strokeStyle = "#00f";
  context.lineJoin = "round";
  context.lineWidth = 1.7 * width / 4096;
  context.stroke(coast);
  const pixels = context.getImageData(0, 0, width, height).data;
  return { width, height, pixels };
}
