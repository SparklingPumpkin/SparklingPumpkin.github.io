import { LAND } from "./land.js";

const TAU = Math.PI * 2;
const DEG = Math.PI / 180;
const themes = { cyan: 0, violet: 1, pink: 2, pale: 3 };

function seededRandom(seed) {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}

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
    maxX = Math.max(maxX, x);
    minY = Math.min(minY, y);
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

function sphere(lon, lat, centerLon, centerLat, radius) {
  const phi = lat * DEG;
  const lambda = (lon - centerLon) * DEG;
  const tilt = centerLat * DEG;
  const x = Math.cos(phi) * Math.sin(lambda);
  const y = Math.sin(phi);
  const z = Math.cos(phi) * Math.cos(lambda);
  return [x * radius, (y * Math.cos(tilt) - z * Math.sin(tilt)) * radius,
    (y * Math.sin(tilt) + z * Math.cos(tilt)) * radius];
}

function planet(count, regional) {
  const add = [];
  const random = seededRandom(1843);
  const extent = regional ? [40, 161, -1, 74] : [-180, 180, -90, 90];
  const [west, east, south, north] = extent;
  const center = regional ? [102, 34, 1.28] : [29, 18, 1];
  const [sinSouth, sinNorth] = [Math.sin(south * DEG), Math.sin(north * DEG)];
  for (let i = 0; i < count; i++) {
    const longitude = west + (i * .61803398875 % 1) * (east - west);
    const latitude = Math.asin(sinSouth + (sinNorth - sinSouth) * (i + .5) / count) / DEG;
    const land = onLand(longitude, latitude);
    const eastCoast = regional && Math.hypot((longitude - 121.47) * .84, latitude - 31.23) < 3.2;
    const color = eastCoast ? themes.pink : land ? (random() < .09 ? themes.pale : themes.cyan) : themes.violet;
    add.push([...sphere(longitude, latitude, ...center), color, land ? .68 + random() * .30 : .12 + random() * .28]);
  }
  for (const { vertices } of boundaries) {
    if (vertices.length < 45) continue;
    for (let i = 1; i < vertices.length; i += 3) {
      const [lon, lat] = vertices[i];
      if (lon < west || lon > east || lat < south || lat > north) continue;
      add.push([...sphere(lon, lat, ...center), themes.cyan, .80 + random() * .18]);
    }
  }
  return add;
}

function sampler(seed) {
  const random = seededRandom(seed);
  const points = [];
  function sprinkle(x, y, z, color, light = .75) {
    points.push([x, y, z, color, light * (.56 + random() * .44)]);
  }
  function trace(a, b, color, count) {
    for (let i = 0; i < count; i++) {
      const t = (i + random() * .4) / count;
      sprinkle(...a.map((v, axis) => v + (b[axis] - v) * t), color, .76);
    }
  }
  function sheet(start, u, v, color, count) {
    for (let i = 0; i < count; i++) {
      const s = random();
      const t = random();
      sprinkle(...start.map((a, axis) => a + u[axis] * s + v[axis] * t + (random() - .5) * .012), color);
    }
  }
  function box([x, y, z, w, h, d], color, count) {
    const surface = Math.max(6, Math.round(count / 6));
    for (const offset of [0, 1]) {
      sheet([x + offset * w, y, z], [0, h, 0], [0, 0, d], color, surface);
      sheet([x, y + offset * h, z], [w, 0, 0], [0, 0, d], color, surface);
      sheet([x, y, z + offset * d], [w, 0, 0], [0, h, 0], color, surface);
    }
    const edge = Math.max(3, Math.round(surface * .16));
    for (const sx of [0, w]) {
      for (const sz of [0, d]) trace([x + sx, y, z + sz], [x + sx, y + h, z + sz], themes.pale, edge);
    }
  }
  function tube(x, y, z, radius, height, color, count, twist = 0) {
    for (let i = 0; i < count; i++) {
      const t = random();
      const angle = (i % 13) / 13 * TAU + t * twist;
      const r = radius * (1 - t * .55);
      sprinkle(x + Math.cos(angle) * r, y + t * height, z + Math.sin(angle) * r, color);
    }
  }
  function orb(x, y, z, radius, color, count) {
    for (let i = 0; i < count; i++) {
      const t = random() * 2 - 1;
      const angle = random() * TAU;
      const ring = Math.sqrt(1 - t * t) * radius;
      sprinkle(x + Math.cos(angle) * ring, y + t * radius, z + Math.sin(angle) * ring, color);
    }
  }
  return { points, random, sprinkle, trace, sheet, box, tube, orb };
}

function city() {
  const s = sampler(284);
  s.tube(-.52, -.59, .12, .047, 1.16, themes.cyan, 360);
  s.orb(-.52, -.12, .12, .13, themes.pink, 245);
  s.orb(-.52, .35, .12, .085, themes.pink, 185);
  s.trace([-.52, .47, .12], [-.52, .79, .12], themes.pale, 58);
  for (const x of [-.68, -.38]) s.trace([x, -.62, .12], [-.52, -.12, .12], themes.cyan, 47);
  s.tube(.37, -.62, -.02, .175, 1.50, themes.cyan, 940, 2.7);
  for (let i = 0; i < 15; i++) {
    const width = .19 - i * .008;
    s.box([.04 - width / 2, -.65 + i * .077, -.11, width, .08, width], themes.violet, 23);
  }
  s.box([.63, -.64, -.17, .19, 1.10, .14], themes.violet, 540);
  s.trace([.64, .46, -.10], [.65, .68, -.10], themes.pale, 32);
  s.trace([.80, .46, -.10], [.81, .68, -.10], themes.pale, 32);
  s.trace([.65, .68, -.10], [.81, .68, -.10], themes.cyan, 38);
  for (let i = 0; i < 20; i++) {
    const x = -1 + i * .105;
    const z = -.32 + s.random() * .27;
    s.box([x, -.66, z, .07, .11 + s.random() * .27, .08], i % 4 ? themes.violet : themes.cyan, 47);
  }
  for (let row = 0; row < 8; row++) {
    for (let i = 0; i < 144; i++) {
      const x = i / 68 - 1.06;
      const z = .22 + row * .075 + Math.sin(x * 3) * .12;
      s.sprinkle(x, -.66, z, row === 0 ? themes.cyan : themes.violet, row === 0 ? .67 : .17);
    }
  }
  return s.points;
}

function forest() {
  const s = sampler(616);
  for (let i = 0; i < 30; i++) {
    const x = (s.random() - .5) * 1.95;
    const z = (s.random() - .5) * 1.45;
    const h = .37 + s.random() * .9;
    const y = -.59 + Math.sin(x * 5 + z) * .055;
    s.tube(x, y, z, .026, h * .86, themes.violet, 96);
    for (let branch = 0; branch < 4; branch++) {
      const a = branch * TAU / 4 + i;
      const r = h * .19;
      s.trace([x, y + h * .59, z], [x + Math.cos(a) * r, y + h * .81, z + Math.sin(a) * r], themes.cyan, 13);
      s.orb(x + Math.cos(a) * r, y + h * .87, z + Math.sin(a) * r, r * .8, themes.cyan, 50);
    }
    s.orb(x, y + h, z, h * .15, i % 9 === 0 ? themes.pink : themes.cyan, 70);
  }
  for (let i = 0; i < 910; i++) {
    const x = (s.random() - .5) * 2.2;
    const z = (s.random() - .5) * 1.7;
    s.sprinkle(x, -.62 + Math.sin(x * 5 + z) * .04, z, themes.violet, .43);
  }
  return s.points;
}

function chair(s, highlight = "") {
  s.box([-.49, -.01, -.38, .98, .105, .80], highlight === "seat" ? themes.pink : themes.cyan, 710);
  s.box([-.48, .69, -.41, .96, .16, .087], themes.cyan, 370);
  for (const x of [-.415, .325]) {
    s.box([x, -.74, -.38, .09, 1.42, .09], themes.violet, 490);
    s.box([x, -.74, .30, .09, .74, .09], themes.violet, 390);
    s.box([x, -.15, -.32, .09, .12, .64], themes.cyan, 205);
  }
  for (const x of [-.275, -.035, .205]) s.box([x, .11, -.38, .07, .59, .055], themes.cyan, 215);
  s.box([-.42, -.15, .32, .84, .12, .06], themes.cyan, 230);
  return s;
}

function furnishedChair() {
  const s = chair(sampler(105));
  s.sheet([-.85, -.76, -.71], [1.7, 0, 0], [0, 0, 1.55], themes.violet, 510);
  return s.points;
}

function study(name) {
  const s = sampler(207);
  if (name === "grain") {
    for (let i = 0; i < 38; i++) {
      const y = i / 38 * .74 - .35;
      for (let j = 0; j < 104; j++) {
        const x = j / 50 - 1.03;
        const knot = Math.exp(-((x - .22) ** 2) * 35);
        const fiber = y + Math.sin(x * 4 + i) * .015 + knot * (y < .03 ? -.16 : .13);
        s.sprinkle(x, fiber, Math.sin(i * .17) * .07, i % 7 === 0 ? themes.pink : themes.cyan);
      }
    }
    s.trace([-.88, .61, .01], [.81, .61, .01], themes.pale, 140);
    s.trace([.69, .69, .01], [.84, .61, .01], themes.pale, 25);
    s.trace([.69, .53, .01], [.84, .61, .01], themes.pale, 25);
  } else if (name === "joinery") {
    s.box([-.99, -.22, -.11, .84, .37, .28], themes.violet, 1050);
    s.box([-.15, -.14, -.042, .34, .20, .14], themes.pink, 480);
    // Four solids leave the socket open through the front face of the leg.
    s.box([.47, -.85, -.17, .35, .68, .34], themes.cyan, 715);
    s.box([.47, .07, -.17, .35, .77, .34], themes.cyan, 765);
    s.box([.47, -.17, -.17, .35, .24, .092], themes.cyan, 220);
    s.box([.47, -.17, .086, .35, .24, .084], themes.cyan, 190);
    for (const y of [-.12, .052]) s.trace([.19, y, .055], [.47, y, .055], themes.pink, 32);
  } else if (name === "structure") {
    chair(s, "seat");
    for (const x of [-.31, 0, .31]) {
      s.trace([x, .73, .26], [x, .15, .26], themes.pink, 75);
      s.trace([x - .08, .28, .26], [x, .15, .26], themes.pink, 26);
      s.trace([x + .08, .28, .26], [x, .15, .26], themes.pink, 26);
    }
    for (const x of [-.375, .37]) {
      for (const z of [-.34, .34]) {
        s.trace([x, -.96, z], [x, -.56, z], themes.pink, 60);
        s.orb(x, -.73, z, .063, themes.pink, 75);
      }
    }
  } else {
    for (let i = 0; i < 16; i++) {
      for (let j = 0; j < 230; j++) {
        const x = (s.random() - .5) * 1.5;
        const z = (s.random() - .5) * .93;
        const y = x * x * .48 + z * z * .53 + i * .029 - .38;
        s.sprinkle(x, y + z * .34, z - i * .028, i % 4 === 0 ? themes.pink : themes.cyan);
      }
    }
  }
  return s.points;
}

export function createModels(count) {
  const random = seededRandom(924);
  // The same particles survive each transition. Angular ordering keeps neighboring
  // samples traveling together, even when their underlying shape changes.
  function arrange(points) {
    const ordered = [...points].sort((a, b) => Math.atan2(a[1], a[0]) - Math.atan2(b[1], b[0]));
    return Array.from({ length: count }, (_, i) => {
      const sample = ordered[Math.floor(i * ordered.length / count)];
      const epsilon = ordered.length < count ? .007 : .001;
      return [...sample.slice(0, 3).map(v => v + (random() - .5) * epsilon), sample[3], sample[4]];
    });
  }
  return {
    earth: arrange(planet(count, false)),
    eurasia: arrange(planet(count, true)),
    shanghai: arrange(city()),
    forest: arrange(forest()),
    chair: arrange(furnishedChair()),
    grain: arrange(study("grain")),
    joinery: arrange(study("joinery")),
    structure: arrange(study("structure")),
    design: arrange(study("design")),
  };
}
