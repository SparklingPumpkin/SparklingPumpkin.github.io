const tau = Math.PI * 2;
const clamp = x => Math.max(0, Math.min(1, x));
const smooth = (a, b, x) => {
  const t = clamp((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const fract = x => x - Math.floor(x);
export const repeat = (x, period) => (fract(x / period + .5) - .5) * period;
const ink = (d, width, aa) => 1 - smooth(width - aa, width + aa, Math.abs(d));
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const sub = (a, b) => a.map((value, i) => value - b[i]);
const unit = a => {
  const length = Math.hypot(...a);
  return a.map(x => x / length);
};
const cap = (cosine, radius, aa) => smooth(Math.cos(radius + aa), Math.cos(Math.max(.001, radius - aa)), cosine);
const warp = ([x, y, z], strength) => unit([
  x + strength * Math.sin(y * 4.1 + z * 2.8 + .4),
  y + strength * Math.sin(z * 3.5 - x * 4.2 + 1.1),
  z + strength * Math.sin(x * 3.2 + y * 4.5 - .7),
]);

function sites(count, phase) {
  return Array.from({ length: count }, (_, i) => {
    const y = 2 * (i + .5) / count - 1;
    const angle = tau * (i * .61803398875 + phase);
    const r = Math.sqrt(1 - y * y);
    return warp([r * Math.sin(angle), y, r * Math.cos(angle)], .10);
  });
}

const segments = sites(25, .04);
const selection = unit([-.16, .08, 1]);
segments[segments.reduce((best, p, i) => dot(selection, p) > dot(selection, segments[best]) ? i : best, 0)] = selection;

const phi = (1 + Math.sqrt(5)) / 2;
const corners = [
  [-1, phi, 0], [1, phi, 0], [-1, -phi, 0], [1, -phi, 0], [0, -1, phi], [0, 1, phi],
  [0, -1, -phi], [0, 1, -phi], [phi, 0, -1], [phi, 0, 1], [-phi, 0, -1], [-phi, 0, 1],
].map(unit);
const faces = [
  [0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11],
  [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8],
  [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9],
  [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1],
].map(([a, b, c]) => ({
  normal: unit(cross(sub(corners[b], corners[a]), sub(corners[c], corners[a]))),
  edges: [cross(corners[b], corners[c]), cross(corners[c], corners[a]), cross(corners[a], corners[b])]
    .map((edge, i) => edge.map(x => x / dot(edge, corners[[a, b, c][i]]))),
}));
const faceDistance = dot(faces[0].normal, corners[0]);

function arc(a, b) {
  const normal = unit(cross(a, b));
  return [a, b, normal, cross(normal, a), cross(b, normal)];
}

function arcDistance(p, cosineA, cosineB, [, , normal, start, end]) {
  if (dot(p, start) >= 0 && dot(p, end) >= 0) return Math.abs(dot(p, normal));
  return Math.sqrt(Math.max(0, 2 - 2 * Math.max(cosineA, cosineB)));
}

const network = sites(33, .24);
const links = network.flatMap((p, i) => network.slice(i + 1).flatMap((q, offset) => {
  const j = i + offset + 1;
  const cosine = dot(p, q);
  if (cosine < .66 || (cosine < .83 && (i + 2 * j) % 4 === 1)) return [];
  return [arc(p, q)];
}));
const cities = sites(22, .61);
const highwayAxes = [unit([.43, .81, .38]), unit([-.36, .12, .92]), unit([.13, -.64, .77])];
const highwayOffsets = [.14, -.18, .32];
const gridNorth = unit([.20, .97, .12]);
const gridEast = unit(cross(gridNorth, [.1, -.2, 1]));
const gridZero = cross(gridEast, gridNorth);

function focus(direction, range, twist, phase) {
  const axis = unit(direction);
  const east = unit(cross(Math.abs(axis[1]) > .85 ? [0, 0, 1] : [0, 1, 0], axis));
  const north = cross(axis, east);
  return { axis, east, north, range, twist, phase, limit: Math.cos(range) };
}

// Each field is measured in a local geodesic frame; overlapping caps fade before their antipodes.
function currents(fn, definitions) {
  const regions = definitions.map(([direction, ...settings]) => focus(direction, ...settings));
  return (p, aa) => {
    let value = 0;
    for (const { axis, east, north, range, twist, phase, limit } of regions) {
      const cosine = dot(axis, p);
      if (cosine <= limit) continue;
      const radius = Math.acos(Math.min(1, cosine));
      const angle = Math.atan2(dot(north, p), dot(east, p)) + twist;
      const opacity = smooth(0, .058, radius) * (1 - smooth(range * .68, range, radius));
      value = Math.max(value, fn(radius, angle, phase, aa) * opacity);
    }
    return value;
  };
}

const spirals = currents((r, a, phase, aa) => {
  const spacing = .151 + .047 * phase;
  const arms = phase < 0 ? -1 : phase > 1 ? 3 : 2;
  const turns = r - a * arms * spacing / tau;
  return Math.max(ink(repeat(turns, spacing), .035, aa), ink(repeat(r + .056, spacing * 1.28), .013, aa) * .46);
}, [
  [[-.09, .11, 1], 1.45, 0, .6], [[.92, .16, -.29], 1.44, .9, 1.3],
  [[-.48, -.21, -.87], 1.46, 1.8, -.2], [[-.92, .14, .08], 1.40, -.6, 1.1],
  [[.16, .98, -.13], 1.40, 2.6, .35], [[.30, -.92, -.17], 1.44, -.4, -.35],
]);

const strokes = currents((r, a, phase, aa) => {
  const flow = a + r * (3.0 + phase) + .24 * Math.sin(a * 2 + r * 9 + phase);
  const broad = ink(repeat(flow, tau / 3) * Math.max(.19, r), .082 + .018 * phase, aa);
  const bristle = ink(repeat(flow + .30, tau / 9) * Math.max(.19, r), .024, aa);
  return Math.max(broad * (.82 + .16 * Math.cos(flow + r * 5)), bristle * .66);
}, [
  [[-.26, .12, .95], 1.48, .4, .48], [[.73, .39, .03], 1.41, 1.3, .92],
  [[.29, -.36, -.89], 1.57, -.8, -.9], [[-.87, -.38, -.10], 1.50, .6, .64],
  [[-.14, .93, -.34], 1.40, 2.4, .12], [[.28, -.96, .14], 1.40, 1.1, -.65],
]);

const irises = currents((r, a, phase, aa) => {
  const blades = Math.round(phase + 5);
  const blade = repeat(a + r * (1.22 + .1 * phase), tau / blades) * r;
  const iris = .24 + .03 * phase + .034 * Math.cos(a * blades + 1);
  const frame = ink(r - (.94 + .055 * phase), .025, aa) * .68;
  return Math.max(frame, ink(r - iris, .023, aa), smooth(iris, iris + .035 + aa, r)
    * smooth(.012, .075 + aa, blade) * (.64 + .28 * Math.cos((blade - .09) * 11)));
}, [
  [[-.03, .04, 1], 1.28, .2, 1], [[.98, .13, -.08], 1.36, .7, 2],
  [[-.24, -.10, -.97], 1.35, 1.8, .1], [[-.95, -.05, .06], 1.33, -.4, 2.6],
  [[.10, .99, -.17], 1.31, .9, .25], [[.15, -.96, -.22], 1.36, .4, 1.85],
]);

export const masks = {
  "msr-3d": (p, aa) => {
    const q = warp(p, .061);
    let first = -1, second = -1, cell = 0;
    for (let i = 0; i < segments.length; i++) {
      const d = dot(q, segments[i]);
      if (d > first) {
        second = first;
        first = d;
        cell = i;
      } else second = Math.max(second, d);
    }
    const border = first - second;
    const fill = smooth(.013, .040 + aa * .34, border);
    const weight = segments[cell] === selection ? 1 : .53 + .34 * fract(cell * .38197);
    const bracket = ink(first - .974, .0045, aa * .12) * fill * smooth(.57, .81, Math.abs(p[0] * 2.6 + p[1] * 2.8));
    return Math.max(fill * weight, segments[cell] === selection ? bracket : 0);
  },
  surface: (p, aa) => {
    const q = warp(p, .095);
    let face, cosine = -1;
    for (const candidate of faces) {
      const d = dot(q, candidate.normal);
      if (d > cosine) {
        cosine = d;
        face = candidate;
      }
    }
    const scale = faceDistance / cosine;
    const a = dot(q, face.edges[0]) * scale, b = dot(q, face.edges[1]) * scale, c = dot(q, face.edges[2]) * scale;
    const triangular = step => Math.min(Math.abs(repeat(a, step)), Math.abs(repeat(b, step)), Math.abs(repeat(c, step)));
    const detail = smooth(.23, .76, Math.sin(p[1] * 5 + p[2] * 3 - p[0] * 3.5));
    return Math.max(ink(triangular(1 / 3), .034, aa) * .88, ink(triangular(1 / 6), .016, aa) * detail * .65);
  },
  simulation: (p, aa) => {
    const [x, y, z] = warp(p, .15);
    const u = x + .21 * y - .20 * z, v = y + .21 * z, w = z + .18 * x - .26 * y;
    const streets = Math.min(Math.abs(repeat(u + .041, .27)), Math.abs(repeat(v - .033, .31)), Math.abs(repeat(w + .06, .38)));
    const blocks = .22 + .22 * Math.sin(u * 11 + 1) * Math.sin(v * 10) * Math.cos(w * 9);
    const road = highwayAxes.reduce((distance, axis, i) => Math.min(distance, Math.abs(dot(p, axis) - highwayOffsets[i])), 1);
    return Math.max(ink(road - .042, .021, aa), Math.max(ink(streets, .024, aa) * .65,
      blocks * smooth(.042, .09, streets)) * smooth(.067, .14, road));
  },
  zjut: spirals,
  shu: (p, aa) => {
    let node = 0, connection = 0;
    for (let i = 0; i < network.length; i++) {
      const cosine = dot(p, network[i]);
      const radius = .072 + (i % 5) * .014;
      node = Math.max(node, cap(cosine, radius, aa),
        (cap(cosine, radius + .048, aa) - cap(cosine, radius + .023, aa)) * .51);
    }
    if (node > .96) return node;
    for (const link of links) {
      const a = dot(p, link[0]), b = dot(p, link[1]);
      if (a < .57 || b < .57) continue;
      connection = Math.max(connection, ink(arcDistance(p, a, b, link), .020, aa) * .65);
    }
    return Math.max(node, connection);
  },
  "51world": (p, aa) => {
    const lat = Math.asin(dot(p, gridNorth));
    const lon = Math.atan2(dot(p, gridEast), dot(p, gridZero));
    const grid = Math.min(Math.abs(repeat(lat + .044, .24)), Math.abs(repeat(lon + .08 + .048 * Math.sin(lat * 5), tau / 19)) * Math.cos(lat));
    let built = 0;
    for (let i = 0; i < cities.length; i++) {
      const cosine = dot(p, cities[i]);
      const radius = .065 + (i % 5) * .020;
      built = Math.max(built, cap(cosine, radius, aa) * (.66 + .075 * (i % 5)) + cap(cosine, radius + .07, aa) * .27);
    }
    return Math.max(ink(grid, .017, aa) * .46, Math.min(1, built));
  },
  music: (p, aa) => {
    const [x, y, z] = p;
    const signal = y * .92 + x * .25 - z * .15;
    const envelope = .16 + .14 * Math.sin(z * 3.1 - y * 2.1 + .6) ** 2;
    const pulse = envelope * Math.sin(7.5 * x + 3.6 * z + 1.1) * Math.cos(2.6 * z - y)
      + .10 * Math.sin(z * 5.3 - x * 2.5);
    const carrier = signal - pulse;
    return Math.max(ink(repeat(carrier, .19), .035, aa) * (.70 + .14 * Math.sin(carrier * 8 + z)),
      ink(repeat(carrier + .19, .57), .040, aa) * .99);
  },
  painting: strokes,
  photography: irises,
};
