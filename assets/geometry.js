import { LAND } from "./land.js";

const DEG = Math.PI / 180;

const boundaries = LAND.map(ring => {
  const vertices = [];
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (let i = 0; i < ring.length; i += 2) {
    const x = ring[i] / 10;
    const y = ring[i + 1] / 10;
    vertices.push([x, y]);
    minX = Math.min(minX, x);
    minY = Math.min(minY, y);
    maxX = Math.max(maxX, x);
    maxY = Math.max(maxY, y);
  }
  return { vertices, minX, minY, maxX, maxY };
});

function onLand(x, y) {
  for (const { vertices, minX, minY, maxX, maxY } of boundaries) {
    if (x < minX || x > maxX || y < minY || y > maxY) continue;
    let inside = false;
    for (let i = 0, j = vertices.length - 1; i < vertices.length; j = i++) {
      const [ax, ay] = vertices[i];
      const [bx, by] = vertices[j];
      if ((ay > y) !== (by > y) && x < (bx - ax) * (y - ay) / (by - ay) + ax) inside = !inside;
    }
    if (inside) return true;
  }
  return false;
}

function sphere(longitude, latitude) {
  const phi = latitude * DEG;
  const lambda = longitude * DEG;
  return [Math.cos(phi) * Math.sin(lambda), Math.sin(phi), Math.cos(phi) * Math.cos(lambda)];
}

export function createGlobePoints(count) {
  const points = [];
  let seed = 1843;
  const random = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };

  for (let i = 0; i < count; i++) {
    const longitude = (i * .61803398875 % 1) * 360 - 180;
    const latitude = Math.asin(2 * (i + .5) / count - 1) / DEG;
    const land = onLand(longitude, latitude);
    const color = land ? (random() < .1 ? 2 : 0) : 1;
    const brightness = land ? .66 + random() * .33 : .18 + random() * .27;
    points.push([...sphere(longitude, latitude), color, brightness]);
  }
  for (const { vertices } of boundaries) {
    if (vertices.length < 45) continue;
    for (let i = 1; i < vertices.length; i += 3) {
      points.push([...sphere(...vertices[i]), 0, .74 + random() * .24]);
    }
  }
  return points;
}
