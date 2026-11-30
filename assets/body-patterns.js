import { fibonacciAngles } from "./dotted-globe.js";

const tau = Math.PI * 2;
const radians = Math.PI / 180;
const fract = x => x - Math.floor(x);
const clamp = x => Math.max(0, Math.min(1, x));
const smooth = (a, b, x) => {
  const t = clamp((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const ink = (d, width, aa) => 1 - smooth(width - aa, width + aa, Math.abs(d));
const repeat = (x, period) => (fract(x / period + .5) - .5) * period;

const instances = [
  [-.57, .41, .32, .25, .79], [-.12, .55, .25, .32, .53],
  [.38, .43, .30, .30, .69], [-.55, -.13, .32, .29, .55],
  [-.04, -.01, .31, .29, 1], [.55, -.12, .28, .23, .49],
  [-.34, -.56, .38, .22, .72], [.23, -.51, .28, .26, .62],
];

const network = [
  [-.68, -.42], [-.68, .01], [-.65, .43], [-.25, -.63], [-.25, -.21], [-.25, .24], [-.23, .62],
  [.23, -.40], [.23, .03], [.24, .45], [.63, -.21], [.63, .28],
];
const edges = [[0, 3], [0, 4], [1, 4], [1, 5], [2, 5], [2, 6], [3, 7], [4, 7], [4, 8],
  [5, 8], [5, 9], [6, 9], [7, 10], [8, 10], [8, 11], [9, 11]].map(([a, b]) => {
  const [x, y] = network[a], [px, py] = network[b];
  return [x, y, px - x, py - y, (px - x) ** 2 + (py - y) ** 2];
});
const cities = [[-.65, .31], [-.48, .22], [-.34, .41], [-.25, .02], [-.06, -.1], [.05, .26],
  [.32, .06], [.47, -.16], [.55, -.21], [.66, -.36], [.18, -.56], [-.39, -.54]];

const masks = {
  "msr-3d": (x, y, z, aa) => {
    let nearest = Infinity, next = Infinity, weight = 0;
    for (const [cx, cy, rx, ry, strength] of instances) {
      const a = (x - cx + .045 * Math.sin(y * 10)) / rx;
      const b = (y - cy + .04 * Math.sin(x * 13 + cy * 3)) / ry;
      const d = (Math.abs(a) ** 3 + Math.abs(b) ** 3) ** (1 / 3);
      if (d < nearest) {
        next = nearest;
        nearest = d;
        weight = strength;
      } else next = Math.min(next, d);
    }
    const value = (1 - smooth(.85, .99 + aa, nearest)) * smooth(.035, .20 + aa, next - nearest) * weight;
    const bracket = Math.max(Math.abs(x + .04), Math.abs(y + .01));
    const corner = smooth(.10, .18, Math.min(Math.abs(x + .04), Math.abs(y + .01)));
    return Math.max(value * .84, ink(bracket - .23, .016, aa) * corner);
  },
  surface: (x, y, z, aa) => {
    const u = x + .08 * Math.sin(y * 4 + z), v = y + .09 * Math.sin(x * 4);
    const a = u, b = .5 * u + .866 * v, c = .5 * u - .866 * v;
    const triangular = period => Math.min(Math.abs(repeat(a, period)), Math.abs(repeat(b, period)), Math.abs(repeat(c, period)));
    const line = triangular(.38), detail = triangular(.19);
    const band = ink(v + .25 * Math.sin(u * 3) + .08, .27, aa);
    return Math.max(ink(line, .035, aa) * .93, ink(detail, .016, aa) * band * .58)
      * (1 - smooth(.77, .98, Math.hypot(x, y)));
  },
  simulation: (x, y, z, aa) => {
    const u = x + .20 * Math.sin(y * 2.8 + .5), v = y - .20 * Math.sin(x * 3.2);
    const h = Math.abs(repeat(v + .09, .31)), w = Math.abs(repeat(u - .08, .29));
    const highway = v - .49 * u - .12;
    const roads = Math.max(ink(h, .024, aa), ink(w, .029, aa)) * .64;
    const lanes = Math.max(ink(highway - .056, .031, aa), ink(highway + .056, .031, aa));
    const blocks = (Math.floor((v + .09) / .31 + .5) + Math.floor((u - .08) / .29 + .5)) % 2 === 0;
    const fill = blocks ? smooth(.048, .11, Math.min(w, h)) * .46 : 0;
    return Math.max(lanes, Math.max(roads, fill) * smooth(.043, .115, Math.abs(highway)))
      * (1 - smooth(.80, .99, Math.hypot(x, y)));
  },
  zjut: (x, y, z, aa) => {
    const u = x + .06, v = y - .05, r = Math.hypot(u, v);
    const angle = Math.atan2(v, u);
    const spiral = repeat(r - angle * .35 / tau, .175);
    return Math.max(ink(spiral, .036, aa), ink(repeat(r, .175), .015, aa) * .48)
      * (1 - smooth(.81, .94, r));
  },
  shu: (x, y, z, aa) => {
    let links = 0, nodes = 0;
    for (const [ax, ay, dx, dy, length] of edges) {
      const u = x - ax, v = y - ay, t = clamp((u * dx + v * dy) / length);
      links = Math.max(links, ink(Math.hypot(u - t * dx, v - t * dy), .028, aa));
    }
    for (const [cx, cy] of network) {
      const d = Math.hypot(x - cx, y - cy);
      nodes = Math.max(nodes, ink(d, .082, aa), ink(d - .118, .013, aa) * .52);
    }
    return Math.max(nodes, links * .61);
  },
  "51world": (x, y, z, aa) => {
    const lat = Math.asin(y), lon = Math.atan2(x, Math.abs(z));
    const grid = Math.min(Math.abs(repeat(lat + .025, .26)), Math.abs(repeat(lon + .08, .31)) * Math.cos(lat));
    let built = 0;
    for (const [cx, cy] of cities) {
      const d = Math.hypot(x - cx, (y - cy) * 1.24);
      built = Math.max(built, ink(d, .080, aa) * .93 + ink(d, .133, aa) * .27);
    }
    return Math.max(ink(grid, .018, aa) * .42, Math.min(1, built));
  },
  music: (x, y, z, aa) => {
    const v = y - .11 * Math.sin(4 * x + .45);
    const envelope = .19 + .81 * Math.exp(-3.2 * (x + .12) ** 2);
    const pulse = .33 * envelope * Math.sin(x * 7.8) * Math.cos(x * 1.9);
    const contour = repeat(v - pulse, .182);
    const accent = ink(v - pulse, .050, aa);
    return Math.max(accent, ink(contour, .030, aa) * (.71 + .13 * Math.cos(v * 7)))
      * (1 - smooth(.72, .98, Math.hypot(x, y * 1.1)));
  },
  painting: (x, y, z, aa) => {
    const u = x + .17, v = y - .08, r = Math.hypot(u, v);
    const flow = Math.atan2(v, u) + 3.4 * r + .31 * Math.sin(v * 6 - u * 3);
    const broad = ink(repeat(flow, tau / 3) * Math.max(.18, r), .096, aa);
    const bristle = ink(repeat(flow + .22, tau / 9) * Math.max(.18, r), .024, aa);
    const streak = ink(y + .39 - .18 * Math.sin(3.4 * x), .046, aa);
    return Math.max(broad * .96, bristle * .66, streak * .72)
      * (1 - smooth(.77, .98, Math.hypot(x, y)));
  },
  photography: (x, y, z, aa) => {
    const r = Math.hypot(x, y), angle = Math.atan2(y, x);
    const blade = repeat(angle + 1.32 * r, tau / 6) * r;
    const iris = .27 + .030 * Math.cos(angle * 6 + 1);
    const frame = ink(r - .82, .033, aa) * .74;
    return Math.max(frame, ink(r - iris, .023, aa), smooth(iris, iris + .035 + aa, r)
      * (1 - smooth(.76, .82, r)) * smooth(.012, .075 + aa, blade) * (.68 + .27 * Math.cos((blade - .09) * 11)));
  },
};

export const LOD_RADII = [[0, 0], [13, 30], [31, 62], [65, 123]];
export const BODY_POINT_FIELDS = 8; // x, y, z, strength, seed, edge, kind, tier

function latticePoint(i, count) {
  const [lon, lat] = fibonacciAngles(i, count);
  const y = Math.sin(lat * radians), circle = Math.cos(lat * radians);
  return [circle * Math.sin(lon * radians), y, circle * Math.cos(lon * radians), lon, lat, circle];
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
    const [x, y, z, lon, lat, circle] = samples[i], tier = tiers[i];
    const strength = mask(z < 0 ? -x : x, y, z, [.039, .026, .016, .012][tier]);
    // The thin ocean grid uses the same lattice and sits below the bright mask.
    const grid = tier < 2 && (Math.abs(repeat(lat, 18)) < 1.4 || Math.abs(repeat(lon, 23)) * circle < 1.3);
    if (strength < .16 && !grid) continue;
    const seed = strength > .96 && i % 23 === 0 ? .982 : .266 + .006 * (i % 3);
    points[tier].push(x, y, z, strength < .16 ? .62 : .25 + .96 * strength, seed, strength,
      strength < .16 ? 1 : strength > .67 ? 2 : 0, tier);
  }
  const ends = [];
  for (const band of points) ends.push((ends.at(-1) || 0) + band.length / BODY_POINT_FIELDS);
  return { data: Float32Array.from(points.flat()), ends };
}
