import { fibonacciAngles } from "./dotted-globe.js";
import { masks } from "./spherical-masks.js?v=6";

const radians = Math.PI / 180;
export const LOD_RADII = [[0, 0], [13, 30], [31, 62], [65, 123]];
export const BODY_POINT_FIELDS = 8; // x, y, z, strength, seed, edge, kind, tier

function latticePoint(i, count) {
  const [lon, lat] = fibonacciAngles(i, count);
  const y = Math.sin(lat * radians), circle = Math.cos(lat * radians);
  return [circle * Math.sin(lon * radians), y, circle * Math.cos(lon * radians)];
}

const lattices = new Map();
function sphereLattice(compact) {
  if (lattices.has(compact)) return lattices.get(compact);
  const count = compact ? 9600 : 20480;
  const samples = Array.from({ length: count }, (_, i) => latticePoint(i, count));
  const tiers = new Uint8Array(count).fill(LOD_RADII.length - 1);
  const resolutions = compact ? [450, 1600, 4250] : [620, 2300, 8300];
  // Snap each coarser sphere to the fine sphere. Striding the fine indices leaves visible bands.
  resolutions.forEach((resolution, tier) => {
    for (let i = 0; i < resolution; i++) {
      const [x, y, z] = latticePoint(i, resolution);
      const start = Math.round((y + 1) * count * .5 - .5);
      let closest = start, distance = Infinity;
      for (const step of [1, -1]) {
        for (let j = step > 0 ? start : start - 1; j >= 0 && j < count; j += step) {
          const [sx, sy, sz] = samples[j];
          const dy2 = (sy - y) ** 2;
          if (dy2 > distance) break;
          const d = (sx - x) ** 2 + dy2 + (sz - z) ** 2;
          if (d < distance) {
            distance = d;
            closest = j;
          }
        }
      }
      tiers[closest] = Math.min(tiers[closest], tier);
    }
  });
  const lattice = { samples, tiers };
  lattices.set(compact, lattice);
  return lattice;
}

export function bodyLattice(id, compact) {
  if (!Object.hasOwn(masks, id)) throw new RangeError(`Unknown planetary mask: ${id}`);
  const mask = masks[id];
  const points = LOD_RADII.map(() => []);
  const { samples, tiers } = sphereLattice(compact);
  for (let i = 0; i < samples.length; i++) {
    const position = samples[i], tier = tiers[i];
    const strength = mask(position, [.040, .028, .018, .013][tier]);
    // Ocean-strength lattice dots bridge intentional gaps between motifs without flattening their contrast.
    const ground = strength < .16;
    if (ground && tier > 0) continue;
    const seed = strength > .96 && i % 23 === 0 ? .982 : .266 + .006 * (i % 3);
    points[tier].push(...position, ground ? .30 + strength : .25 + .96 * strength, seed, strength,
      ground ? 1 : strength > .67 ? 2 : 0, tier);
  }
  const ends = [];
  for (const band of points) ends.push((ends.at(-1) || 0) + band.length / BODY_POINT_FIELDS);
  return { data: Float32Array.from(points.flat()), ends };
}
