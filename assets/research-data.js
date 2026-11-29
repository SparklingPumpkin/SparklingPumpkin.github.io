// A procedural tabletop scene as a point cloud: floor, wall, table, a mug,
// books, a bowl and a small cat figurine. Abstract on purpose: it illustrates
// finding an object by a text query, as in MSR-3D, not any dataset.
import { seeded } from "./mat4.js?v=1";

export const POINT_FLOATS = 7; // x, y, z, reveal, kind (0 scene, 1 cat, 2 floor), brightness, seed

export function createTableScene(total) {
  const random = seeded(2024);
  const range = (a, b) => a + (b - a) * random();
  const ring = (cx, cz, radius, angle) => [cx + Math.cos(angle) * radius, cz + Math.sin(angle) * radius];
  const ellipsoid = (c, r) => {
    const u = range(-1, 1), t = range(0, Math.PI * 2), s = Math.sqrt(1 - u * u);
    return [c[0] + r[0] * s * Math.cos(t), c[1] + r[1] * u, c[2] + r[2] * s * Math.sin(t)];
  };
  const box = (c, size, turn = 0) => {
    const [w, h, d] = size;
    const areas = [w * d, w * d, w * h, w * h, h * d, h * d];
    let pick = random() * areas.reduce((a, b) => a + b, 0);
    let face = 0;
    while ((pick -= areas[face]) > 0) face++;
    let p = [range(-w, w) / 2, range(-h, h) / 2, range(-d, d) / 2];
    if (face < 2) p[1] = face ? h / 2 : -h / 2; else if (face < 4) p[2] = face === 3 ? d / 2 : -d / 2; else p[0] = face === 5 ? w / 2 : -w / 2;
    const cos = Math.cos(turn), sin = Math.sin(turn);
    return [c[0] + p[0] * cos - p[2] * sin, c[1] + p[1], c[2] + p[0] * sin + p[2] * cos];
  };
  const cylinder = (cx, cz, radius, y0, y1) => {
    const [x, z] = ring(cx, cz, radius, range(0, Math.PI * 2));
    return [x, range(y0, y1), z];
  };

  const cat = [
    [.42, () => ellipsoid([.2, .15, .2], [.19, .1, .095])],
    [.17, () => ellipsoid([.4, .27, .2], [.085, .08, .08])],
    [.05, () => { const side = random() < .5 ? -1 : 1; const h = random(); return [.42 - h * .01, .33 + h * .07, .2 + side * (.05 - h * .03)]; }],
    [.12, () => { const t = random(); const a = t * 2.6; return [.02 - Math.sin(a) * .08 + range(-.018, .018), .16 + t * .2 + range(-.018, .018), .2 + Math.cos(a) * .05]; }],
    [.24, () => { const leg = Math.floor(random() * 4); return cylinder(leg < 2 ? .08 : .32, leg % 2 ? .26 : .14, .025, 0, .09); }],
  ];
  const scene = [
    [.08, () => { const x = range(-2.3, 2.3), y = range(-.92, 1.05); return random() < Math.exp(-(x * x) / 3.5) * (1 - (y + .92) / 2.2) ? [x, y, -1.45] : null; }],
    [.38, () => box([0, -.04, 0], [2.3, .08, 1.4])],
    [.05, () => { const leg = Math.floor(random() * 4); return cylinder(leg < 2 ? -1.02 : 1.02, leg % 2 ? .58 : -.58, .045, -.92, -.08); }],
    [.12, () => random() < .85 ? cylinder(-.62, .12, .13, 0, .24) : [-.62 + range(-.13, .13), .24, .12 + range(-.13, .13)]],
    [.02, () => { const a = range(-1.3, 1.3); return [-.77 - Math.cos(a) * .07, .12 + Math.sin(a) * .07, .12 + range(-.012, .012)]; }],
    [.15, () => random() < .55 ? box([.62, .04, -.28], [.46, .08, .32], .26) : box([.6, .11, -.27], [.38, .06, .27], .1)],
    [.025, () => [range(-1.6, 1.6), range(-.8, .9), range(-1.2, 1.2)]],
  ];

  const pickFrom = parts => {
    let r = random();
    for (const [weight, sample] of parts) if ((r -= weight) <= 0) return sample();
    return parts[0][1]();
  };
  const data = new Float32Array(total * POINT_FLOATS);
  const min = [Infinity, Infinity, Infinity];
  const max = [-Infinity, -Infinity, -Infinity];
  const catShare = .17;
  for (let index = 0; index < total; index++) {
    const isCat = random() < catShare;
    let point = null;
    while (!point) point = pickFrom(isCat ? cat : scene);
    if (isCat) point.forEach((v, axis) => { min[axis] = Math.min(min[axis], v); max[axis] = Math.max(max[axis], v); });
    const keypoint = random() < .08;
    const reveal = keypoint ? random() * .12 : .12 + .88 * Math.pow(random(), .85);
    data.set([...point, reveal, isCat ? 1 : 0, keypoint ? 1 : .45 + random() * .5, random()], index * POINT_FLOATS);
  }
  // A faint perspective lattice for the floor, fading with distance.
  const floor = [];
  for (let x = -3.2; x <= 3.2; x += .075) {
    for (let z = -1.4; z <= 2.6; z += .075) {
      if (random() < Math.exp(-(x * x / 6 + (z - .4) * (z - .4) / 3.5))) floor.push(x, -.92, z, .1 + random() * .9, 2, .6, random());
    }
  }
  const all = new Float32Array(data.length + floor.length);
  all.set(data);
  all.set(floor, data.length);
  const pad = .035;
  return { data: all, count: total + floor.length / POINT_FLOATS, catBox: { min: min.map(v => v - pad), max: max.map(v => v + pad) } };
}
