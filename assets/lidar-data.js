// A procedural street as a lidar sweep would see it, in metres: a four-lane
// road with an intersection ahead, sidewalks, building walls, trees, other
// vehicles as point clusters, and the sensor car at the origin. Decorative.
import { seeded } from "./mat4.js?v=1";

export const FLOATS = 6; // x, y, z, kind, seed, speed (m/s along z)
export const KIND = { ground: 0, marking: 1, curb: 2, building: 3, tree: 4, vehicle: 5, ego: 6 };

export function createStreet(scale = 1) {
  const random = seeded(51);
  const range = (a, b) => a + (b - a) * random();
  const points = [];
  const lines = [];
  const point = (x, y, z, kind, speed = 0) => points.push(x, y, z, kind, random(), speed);
  const line = (a, b, kind, speed = 0) => lines.push(...a, kind, 0, speed, ...b, kind, 0, speed);
  const n = count => Math.round(count * scale);
  const inCrossing = z => z > -27 && z < -13;

  // Ground and road surface returns.
  for (let i = 0; i < n(5200); i++) {
    const x = range(-40, 40), z = range(-46, 40);
    if (random() < Math.exp(-(x * x + (z + 4) * (z + 4)) / 1300)) point(x, 0, z, KIND.ground);
  }
  for (let i = 0; i < n(3800); i++) point(range(-7, 7), 0, range(-46, 40), KIND.ground);

  // Lane markings: dashed lanes, double centre line, solid edges.
  const dashed = (fixed, from, to, alongZ) => {
    for (let s = from; s < to; s += 9) {
      const a = Math.min(s + 3, to);
      if (alongZ && inCrossing((s + a) / 2)) continue;
      line(alongZ ? [fixed, 0, s] : [s, 0, fixed], alongZ ? [fixed, 0, a] : [a, 0, fixed], KIND.marking);
      for (let k = 0; k < n(26); k++) { const t = range(s, a); point(alongZ ? fixed : t, 0, alongZ ? t : fixed, KIND.marking); }
    }
  };
  const solid = (fixed, from, to, alongZ, kind = KIND.marking) => {
    line(alongZ ? [fixed, 0, from] : [from, 0, fixed], alongZ ? [fixed, 0, to] : [to, 0, fixed], kind);
    for (let k = 0; k < n((to - from) * 5); k++) { const t = range(from, to); point(alongZ ? fixed : t, kind === KIND.curb ? .15 : 0, alongZ ? t : fixed, kind); }
  };
  for (const x of [-3.5, 3.5]) dashed(x, -46, 40, true);
  for (const [from, to] of [[-46, -27], [-13, 40]]) {
    for (const x of [-.15, .15]) solid(x, from, to, true);
    for (const x of [-7, 7, -10, 10]) solid(x, from, to, true, KIND.curb);
  }
  for (const z of [-23.5, -16.5]) { dashed(z, -40, -7, false); dashed(z, 7, 40, false); }
  for (const z of [-20.15, -19.85]) { solid(z, -40, -7, false); solid(z, 7, 40, false); }
  for (const z of [-27, -13, -30, -10]) { solid(z, -40, -10, false, KIND.curb); solid(z, 10, 40, false, KIND.curb); }
  // Crosswalk stripes on the near side of the intersection.
  for (let x = -6.5; x <= 6.5; x += 1) {
    for (let k = 0; k < n(40); k++) point(x + range(-.25, .25), 0, range(-12.6, -10.4), KIND.marking);
  }

  // Building walls on the four corners (only the lower floors are in range).
  for (const [x0, x1, z0, z1] of [[13, 30, -8, 12], [-30, -13, -6, 9], [13, 28, -46, -33], [-28, -14, -45, -34], [-30, -13, 14, 36]]) {
    const corners = [[x0, z0], [x1, z0], [x1, z1], [x0, z1]];
    corners.forEach((c, i) => {
      const d = corners[(i + 1) % 4];
      line([c[0], 0, c[1]], [d[0], 0, d[1]], KIND.building);
      line([c[0], 0, c[1]], [c[0], 7, c[1]], KIND.building);
      for (let k = 0; k < n(260); k++) {
        const t = random();
        point(c[0] + (d[0] - c[0]) * t, range(0, 7) * Math.sqrt(random()), c[1] + (d[1] - c[1]) * t, KIND.building);
      }
    });
  }

  // Street trees along both sidewalks.
  for (let z = -42; z < 38; z += 9) {
    if (inCrossing(z) || (z > -31 && z < -9)) continue;
    for (const x of [-8.6, 8.6]) {
      for (let k = 0; k < n(110); k++) {
        const u = range(-1, 1), a = range(0, Math.PI * 2), r = 1.7 * Math.cbrt(random());
        point(x + r * Math.sqrt(1 - u * u) * Math.cos(a), 3.6 + r * u * .8, z + r * Math.sqrt(1 - u * u) * Math.sin(a), KIND.tree);
      }
      for (let k = 0; k < n(10); k++) point(x, range(0, 2.4), z, KIND.tree);
    }
  }

  // Vehicles: point clusters on the sides and roofs, plus box edges.
  const vehicle = (cx, cz, speed, kind = KIND.vehicle, [w, h, l] = [1.9, 1.5, 4.5], alongX = false) => {
    const [sx, sz] = alongX ? [l, w] : [w, l];
    for (let k = 0; k < n(kind === KIND.ego ? 900 : 340); k++) {
      const face = random();
      let p = [range(-sx, sx) / 2, range(.3, h), range(-sz, sz) / 2];
      if (face < .34) p[1] = h; else if (face < .67) p[0] = (random() < .5 ? -sx : sx) / 2; else p[2] = (random() < .5 ? -sz : sz) / 2;
      point(cx + p[0], p[1], cz + p[2], kind, speed);
    }
    const c = (i, y) => [cx + (i & 1 ? sx : -sx) / 2, y, cz + (i & 2 ? sz : -sz) / 2];
    for (const y of [.3, h]) [[0, 1], [1, 3], [3, 2], [2, 0]].forEach(([a, b]) => line(c(a, y), c(b, y), kind, speed));
    for (const i of [0, 1, 2, 3]) line(c(i, .3), c(i, h), kind, speed);
  };
  vehicle(1.75, 0, 0, KIND.ego);
  for (const k of [0, .9, 1.8]) point(1.75, 1.75 + k * .1, 0, KIND.ego);
  vehicle(1.75, -9, 0);
  vehicle(5.25, -2, -7.5);
  vehicle(5.25, 22, -7.5);
  vehicle(-1.75, 6, 6.5, KIND.vehicle, [2, 2.6, 9]);
  vehicle(-5.25, -36, 8);
  vehicle(-14, -18.25, 0, KIND.vehicle, undefined, true);
  vehicle(15, -21.75, 0, KIND.vehicle, undefined, true);
  return { points: new Float32Array(points), lines: new Float32Array(lines) };
}
