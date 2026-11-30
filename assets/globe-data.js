// Builds the particle sets for the WebGL globe from the Natural Earth land
// rings. The rings are rasterised once into an equirectangular mask, which
// makes it cheap to sample tens of thousands of points and to estimate how
// close each point lies to a coast.
import { LAND } from "./land.js?v=2";

const DEG = Math.PI / 180;
const TAU = Math.PI * 2;
const golden = .61803398875;
const MASK_W = 1440;
const MASK_H = 720;
const NEAR_W = 360;
const NEAR_H = 180;

export const FLOATS_PER_POINT = 7; // x, y, z, strength, seed, coast, kind

export const SHANGHAI = [121.47, 31.23];

// Bright city lights. Longitude, latitude.
export const CITIES = [
  [116.4, 39.9], [139.69, 35.69], [126.98, 37.57], [114.17, 22.32], [113.26, 23.13],
  [103.82, 1.35], [100.5, 13.76], [72.88, 19.08], [77.21, 28.61], [55.27, 25.2],
  [28.98, 41.01], [37.62, 55.76], [-.13, 51.51], [2.35, 48.86], [13.4, 52.52],
  [-3.7, 40.42], [12.5, 41.9], [31.24, 30.04], [3.38, 6.52], [28.05, -26.2],
  [36.82, -1.29], [-74.0, 40.71], [-118.24, 34.05], [-122.42, 37.77], [-122.33, 47.61],
  [-123.12, 49.28], [-87.63, 41.88], [-79.38, 43.65], [-99.13, 19.43], [-46.63, -23.55],
  [-58.38, -34.6], [-77.04, -12.05], [151.21, -33.87], [144.96, -37.81], [106.85, -6.21],
  [120.98, 14.6], [121.56, 25.03], [120.16, 30.27], [104.07, 30.67], [135.5, 34.69],
  [8.54, 47.37], [-43.2, -22.9],
];

// Arc destinations from Shanghai.
export const ARC_TARGETS = [
  [120.16, 30.27], [116.4, 39.9], [139.69, 35.69], [126.98, 37.57], [103.82, 1.35],
  [-123.12, 49.28], [-122.33, 47.61], [-122.42, 37.77], [8.54, 47.37], [-.13, 51.51],
  [2.35, 48.86], [151.21, -33.87], [114.17, 22.32],
];

export function toVector(longitude, latitude) {
  const lon = longitude * DEG;
  const lat = latitude * DEG;
  const circle = Math.cos(lat);
  return [circle * Math.sin(lon), Math.sin(lat), circle * Math.cos(lon)];
}

function rasterise() {
  const canvas = document.createElement("canvas");
  canvas.width = MASK_W;
  canvas.height = MASK_H;
  const context = canvas.getContext("2d", { willReadFrequently: true });
  context.fillStyle = "#fff";
  for (const ring of LAND) {
    context.beginPath();
    for (let index = 0; index < ring.length; index += 2) {
      const x = (ring[index] / 10 + 180) / 360 * MASK_W;
      const y = (90 - ring[index + 1] / 10) / 180 * MASK_H;
      if (index) context.lineTo(x, y); else context.moveTo(x, y);
    }
    context.closePath();
    context.fill();
  }
  const pixels = context.getImageData(0, 0, MASK_W, MASK_H).data;
  const mask = new Uint8Array(MASK_W * MASK_H);
  for (let index = 0; index < mask.length; index++) mask[index] = pixels[index * 4 + 3] > 127 ? 1 : 0;

  // Coarse land fraction, blurred twice, approximates distance to the coast.
  let near = new Float32Array(NEAR_W * NEAR_H);
  const scale = MASK_W / NEAR_W;
  for (let y = 0; y < NEAR_H; y++) {
    for (let x = 0; x < NEAR_W; x++) {
      let sum = 0;
      for (let dy = 0; dy < scale; dy++) {
        const row = (y * scale + dy) * MASK_W + x * scale;
        for (let dx = 0; dx < scale; dx++) sum += mask[row + dx];
      }
      near[y * NEAR_W + x] = sum / (scale * scale);
    }
  }
  const blur = (source, horizontal) => {
    const result = new Float32Array(source.length);
    const radius = 3;
    for (let y = 0; y < NEAR_H; y++) {
      for (let x = 0; x < NEAR_W; x++) {
        let sum = 0;
        for (let offset = -radius; offset <= radius; offset++) {
          const sx = horizontal ? (x + offset + NEAR_W) % NEAR_W : x;
          const sy = horizontal ? y : Math.min(NEAR_H - 1, Math.max(0, y + offset));
          sum += source[sy * NEAR_W + sx];
        }
        result[y * NEAR_W + x] = sum / (radius * 2 + 1);
      }
    }
    return result;
  };
  for (let pass = 0; pass < 2; pass++) near = blur(blur(near, true), false);
  return { mask, near };
}

export function createGlobeData({ land: targetLand, coastSpacing, gridStep }) {
  let seed = 1843;
  const random = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  const { mask, near } = rasterise();
  const sample = (lon, lat) => {
    const x = Math.min(MASK_W - 1, Math.max(0, Math.floor((lon + 180) / 360 * MASK_W)));
    const y = Math.min(MASK_H - 1, Math.max(0, Math.floor((90 - lat) / 180 * MASK_H)));
    return mask[y * MASK_W + x];
  };
  const coastOf = (lon, lat) => {
    const x = Math.min(NEAR_W - 1, Math.max(0, Math.floor((lon + 180) / 360 * NEAR_W)));
    const y = Math.min(NEAR_H - 1, Math.max(0, Math.floor((90 - lat) / 180 * NEAR_H)));
    const value = near[y * NEAR_W + x];
    return Math.max(0, 1 - Math.abs(value * 2 - 1) * 1.4);
  };
  // Slow continental-scale variation so the cloud reads as a terrain, not a stencil.
  const relief = (lon, lat) => Math.sin(lon * DEG * 7.5 - lat * DEG * 9.4) * .5 +
    Math.sin(lon * DEG * 3.1 + lat * DEG * 5.3 + 1.7) * .35 + Math.sin(lat * DEG * 17 + lon * DEG * 2) * .15;

  let landFraction = 0;
  for (let index = 0; index < mask.length; index += 7) landFraction += mask[index];
  landFraction /= mask.length / 7;

  const land = [];
  const push = (list, lon, lat, strength, coast, kind) => {
    list.push(...toVector(lon, lat), strength, random(), coast, kind);
  };

  // Equal-area Fibonacci sampling keeps the fine rows of the approved cloud.
  const total = Math.round(targetLand / landFraction);
  for (let index = 0; index < total; index++) {
    const lon = (index * golden % 1 - .5) * 360;
    const lat = Math.asin(2 * (index + .5) / total - 1) / DEG;
    if (!sample(lon, lat)) continue;
    const coast = coastOf(lon, lat);
    push(land, lon, lat, .6 + random() * .26 + relief(lon, lat) * .1 + coast * .12, coast, 0);
  }

  // Broken rows along the coastlines keep islands and bays legible.
  for (const ring of LAND) {
    let remaining = coastSpacing * random();
    for (let index = 2; index < ring.length; index += 2) {
      const startLon = ring[index - 2] / 10;
      const startLat = ring[index - 1] / 10;
      const dx = ring[index] / 10 - startLon;
      const dy = ring[index + 1] / 10 - startLat;
      if (Math.abs(dx) > 180) continue;
      const length = Math.hypot(dx * Math.cos((startLat + dy / 2) * DEG), dy);
      while (remaining < length) {
        const fraction = remaining / length;
        push(land, startLon + dx * fraction, startLat + dy * fraction, .82 + random() * .18, 1, 2);
        remaining += coastSpacing * (.75 + random() * .5);
      }
      remaining -= length;
    }
  }

  function shuffle(points) {
    for (let index = points.length / FLOATS_PER_POINT - 1; index > 0; index--) {
      const other = Math.floor(random() * (index + 1));
      for (let field = 0; field < FLOATS_PER_POINT; field++) {
        const a = index * FLOATS_PER_POINT + field;
        const b = other * FLOATS_PER_POINT + field;
        [points[a], points[b]] = [points[b], points[a]];
      }
    }
  }

  // Shuffle so any prefix is an even subset; lower tiers draw fewer points.
  shuffle(land);
  // A very sparse latitude/longitude lattice for the oceans.
  const ocean = [];
  for (let lat = -84 + gridStep / 2; lat < 84; lat += gridStep) {
    const steps = Math.max(1, Math.round(360 * Math.cos(lat * DEG) / gridStep));
    for (let step = 0; step < steps; step++) {
      const lon = -180 + (step + .5) * 360 / steps;
      if (sample(lon, lat) || coastOf(lon, lat) > .25) continue;
      push(ocean, lon, lat, .5 + random() * .5, 0, 1);
    }
  }

  // 15° graticule as fine dotted lines, drawn with the ocean set.
  const dot = gridStep / 6;
  for (let lat = -75; lat <= 75; lat += 15) {
    const steps = Math.round(360 * Math.cos(lat * DEG) / dot);
    for (let step = 0; step < steps; step++) push(ocean, -180 + step * 360 / steps, lat, 1, 0, 3);
  }
  for (let lon = -180; lon < 180; lon += 15) {
    for (let lat = -84; lat <= 84; lat += dot) if (Math.abs(lat % 15) > dot * .6) push(ocean, lon, lat, 1, 0, 3);
  }

  shuffle(ocean);
  const data = new Float32Array(ocean.length + land.length);
  data.set(ocean);
  data.set(land, ocean.length);
  return { data, ocean: ocean.length / FLOATS_PER_POINT, land: land.length / FLOATS_PER_POINT };
}

export { TAU };
