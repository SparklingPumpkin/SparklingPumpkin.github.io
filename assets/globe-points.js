import { LAND } from "./land.js?v=2";

const DEG = Math.PI / 180;
const TAU = 2 * Math.PI;
const goldenRatio = .61803398875;

const boundaries = LAND.map(ring => {
  const vertices = [];
  let west = Infinity;
  let east = -Infinity;
  let south = Infinity;
  let north = -Infinity;
  for (let index = 0; index < ring.length; index += 2) {
    const longitude = ring[index] / 10;
    const latitude = ring[index + 1] / 10;
    vertices.push([longitude, latitude]);
    west = Math.min(west, longitude);
    east = Math.max(east, longitude);
    south = Math.min(south, latitude);
    north = Math.max(north, latitude);
  }
  return { vertices, west, east, south, north };
});

function onLand(longitude, latitude) {
  for (const { vertices, west, east, south, north } of boundaries) {
    if (longitude < west || longitude > east || latitude < south || latitude > north) continue;
    let inside = false;
    for (let index = 0, previous = vertices.length - 1; index < vertices.length; previous = index++) {
      const [ax, ay] = vertices[index];
      const [bx, by] = vertices[previous];
      if ((ay > latitude) !== (by > latitude) &&
          longitude < (bx - ax) * (latitude - ay) / (by - ay) + ax) inside = !inside;
    }
    if (inside) return true;
  }
  return false;
}

export function createGlobePoints(count) {
  let seed = 1843;
  function random() {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  }

  const points = [];
  function add(longitude, latitude, color, brightness) {
    const circle = Math.cos(latitude);
    points.push([circle * Math.sin(longitude), Math.sin(latitude),
      circle * Math.cos(longitude), color, brightness, random()]);
  }

  // Equal-area Fibonacci sampling keeps the original fine rows of particles.
  for (let index = 0; index < count; index++) {
    const longitude = (index * goldenRatio % 1 - .5) * TAU;
    const latitude = Math.asin(2 * (index + .5) / count - 1);
    if (onLand(longitude / DEG, latitude / DEG)) {
      const variation = Math.sin(longitude * 7.5 - latitude * 9.4) * .067;
      add(longitude, latitude, random() < .085 ? 2 : 0, .68 + random() * .28 + variation);
    } else {
      add(longitude, latitude, 1, .10 + random() * .24);
    }
  }

  // Coastlines get their own broken rows so small islands and bays still read
  // as they rotate from the lit side towards the terminator.
  const spacing = count > 6000 ? 1.12 : 1.48;
  for (const { vertices } of boundaries) {
    let remaining = spacing * random();
    for (let index = 1; index < vertices.length; index++) {
      const [startLon, startLat] = vertices[index - 1];
      const [endLon, endLat] = vertices[index];
      const dx = endLon - startLon;
      if (Math.abs(dx) > 180) continue;
      const dy = endLat - startLat;
      const length = Math.hypot(dx * Math.cos((startLat + endLat) * DEG / 2), dy);
      while (remaining < length) {
        const fraction = remaining / length;
        add((startLon + dx * fraction) * DEG, (startLat + dy * fraction) * DEG, 0, .74 + random() * .24);
        remaining += spacing * (.75 + random() * .5);
      }
      remaining -= length;
    }
  }
  return points;
}
