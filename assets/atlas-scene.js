import * as T from "./vendor/three.module.min.js";
import { createGlobeData, FLOATS_PER_POINT, ARC_TARGETS, SHANGHAI, toVector } from "./globe-data.js?v=2";
import { sectors } from "./atlas-content.mjs";
import {
  atmosphereFragment, bakeVertex, earthFragment, earthPointsVertex, light, nebulaFragment,
  planetFragment, ringVertex, ringsFragment, skyFragment, skyVertex, sparkFragment, starsVertex, surfaceVertex,
} from "./atlas-shaders.js";

const tau = Math.PI * 2;
const v = (x, y, z) => new T.Vector3(x, y, z);
const lightVector = v(...light).normalize();
const uniform = value => ({ value });
const clamp = T.MathUtils.clamp;
const tint = hex => v((hex >> 16) / 255, ((hex >> 8) & 255) / 255, (hex & 255) / 255);
const randomFrom = seed => () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);

const layouts = [
  { center: [-9.0, -4.9, -7.3], spin: -.037, inclination: -.20, color: 0x79f6dc, planets: [
    [.95, 1, 0x0b5066, 0x61d8b5, 0xbafcf0],
    [.76, 2, 0x311a4b, 0xa57ae7, 0xe9bbfb],
    [.88, 0, 0x4a2d24, 0xe29d6c, 0xffe6bc],
  ] },
  { center: [8.0, 5.1, -13.1], spin: .032, inclination: .31, color: 0x9cadff, planets: [
    [.85, 0, 0x182b67, 0x768be1, 0xc3ceff, true],
    [.91, 1, 0x173e58, 0x62a6d7, 0xa4e3e7],
    [.73, 2, 0x442d30, 0xe9aa76, 0xfcd3a0],
  ] },
  { center: [8.9, -5.3, -9.0], spin: -.042, inclination: -.37, color: 0xf1a9dd, planets: [
    [.84, 0, 0x442449, 0xd780bf, 0xffc7eb],
    [.95, 1, 0x381e5d, 0x8c6bdb, 0xeacaff],
    [.71, 2, 0x1e4355, 0x80bec9, 0xbff7f0, true],
  ] },
];

function shader(vertexShader, fragmentShader, uniforms = {}, options) {
  return new T.ShaderMaterial({ vertexShader, fragmentShader, uniforms, ...options });
}

function pointsFrom(records, material) {
  const positions = [], information = [], colors = [];
  for (const [x, y, z, intensity, size, spike, phase, r, g, b] of records) {
    positions.push(x, y, z);
    information.push(intensity, size, spike, phase);
    colors.push(r, g, b);
  }
  const geometry = new T.BufferGeometry();
  geometry.setAttribute("position", new T.Float32BufferAttribute(positions, 3));
  geometry.setAttribute("info", new T.Float32BufferAttribute(information, 4));
  geometry.setAttribute("tint", new T.Float32BufferAttribute(colors, 3));
  return new T.Points(geometry, material);
}

function sparkMaterial(uTime, uDpr, type, scale) {
  return shader(starsVertex, sparkFragment, {
    uTime, uDpr, uType: uniform(type), uScale: uniform(scale),
  }, { transparent: true, blending: T.AdditiveBlending, depthWrite: false });
}

function makeSky(scene, renderer, compact, uTime, uDpr) {
  const target = new T.WebGLRenderTarget(compact ? 768 : 1280, compact ? 384 : 640, { depthBuffer: false });
  const bake = new T.Mesh(new T.PlaneGeometry(2, 2), shader(bakeVertex, nebulaFragment));
  const bakingScene = new T.Scene();
  const bakingCamera = new T.Camera();
  bakingScene.add(bake);
  const nebula = new T.Mesh(new T.SphereGeometry(290, 40, 24), shader(skyVertex, skyFragment, { uMap: uniform(target.texture) }, {
    side: T.BackSide, depthTest: false, depthWrite: false,
  }));
  nebula.rotation.y = Math.PI * .5;
  nebula.renderOrder = -100;
  nebula.frustumCulled = false;
  scene.add(nebula);

  const random = randomFrom(714203);
  const records = [];
  for (let i = 0; i < (compact ? 5300 : 11200); i++) {
    const lat = random() * 2 - 1, lon = random() * tau, radius = 480;
    const slice = Math.sqrt(1 - lat * lat) * radius;
    const magnitude = random() ** 3;
    const spike = random() > .993 ? .8 : 0;
    const temp = random();
    records.push([Math.cos(lon) * slice, lat * radius, Math.sin(lon) * slice,
      .22 + magnitude * .65 + spike * .49, 1.10 + magnitude * 1.42 + spike * 7.6, spike, random(),
      .62 + temp * .36, .72 + temp * .19, 1. - temp * .17]);
  }
  const far = pointsFrom(records, sparkMaterial(uTime, uDpr, 0, 0));
  far.frustumCulled = false;
  scene.add(far);

  records.length = 0;
  for (let i = 0; i < (compact ? 520 : 1370); i++) {
    const spike = random() > .982 ? .51 : 0;
    const temp = random();
    records.push([(random() - .5) * 146, (random() - .5) * 104, (random() - .65) * 145,
      .07 + random() ** 2 * .33 + spike * .56, .89 + random() * 1.42 + spike * 8.7, spike, random(),
      .35 + temp * .42, .69 + temp * .21, 1.]);
  }
  const nearby = pointsFrom(records, sparkMaterial(uTime, uDpr, 2, 23));
  nearby.frustumCulled = false;
  scene.add(nearby);
  return {
    far, nebula,
    async bake() {
      await renderer.compileAsync(bakingScene, bakingCamera);
      renderer.setRenderTarget(target);
      renderer.render(bakingScene, bakingCamera);
      renderer.setRenderTarget(null);
      bake.geometry.dispose();
      bake.material.dispose();
    },
  };
}

function line(points, color, opacity, loop = false) {
  const geometry = new T.BufferGeometry().setFromPoints(points);
  const material = new T.LineBasicMaterial({ color, transparent: true, opacity, depthWrite: false });
  return loop ? new T.LineLoop(geometry, material) : new T.Line(geometry, material);
}

function atmosphere(sphere, radius, color, strength) {
  const glow = new T.Mesh(sphere, shader(surfaceVertex, atmosphereFragment, {
    uTint: uniform(tint(color)), uLight: uniform(lightVector), uStrength: uniform(strength), uEmphasis: uniform(1),
  }, { side: T.BackSide, transparent: true, blending: T.AdditiveBlending, depthWrite: false }));
  glow.scale.setScalar(radius);
  return glow;
}

function addEarth(scene, sphere, compact, time, dpr, earthEmphasis) {
  const root = new T.Group();
  const radius = 9.4;
  root.position.set(.9, .8, -29);
  scene.add(root);
  const earth = new T.Group();
  root.add(earth);
  const ocean = new T.Mesh(sphere, shader(surfaceVertex, earthFragment, { uLight: uniform(lightVector), uEmphasis: earthEmphasis }));
  ocean.scale.setScalar(radius);
  const glow = atmosphere(sphere, radius * 1.036, 0x60bfea, .48);
  glow.material.uniforms.uEmphasis = earthEmphasis;
  root.add(ocean, glow);
  const { data } = createGlobeData(compact ? { land: 5500, coastSpacing: 1.4, gridStep: 4 } :
    { land: 10300, coastSpacing: .94, gridStep: 3.2 });
  const buffer = new T.InterleavedBuffer(data, FLOATS_PER_POINT);
  const geometry = new T.BufferGeometry();
  geometry.setAttribute("position", new T.InterleavedBufferAttribute(buffer, 3, 0));
  geometry.setAttribute("info", new T.InterleavedBufferAttribute(buffer, 4, 3));
  const points = new T.Points(geometry, shader(earthPointsVertex, sparkFragment, {
    uTime: time, uDpr: dpr, uLight: uniform(lightVector), uEmphasis: earthEmphasis,
  }, { transparent: true, blending: T.AdditiveBlending, depthWrite: false }));
  points.scale.setScalar(radius * 1.008);
  earth.add(points);

  const shanghai = v(...toVector(...SHANGHAI));
  const city = pointsFrom([[...shanghai.clone().multiplyScalar(radius * 1.025), .95, 10.4, .9, .2, .75, .99, .98]],
    sparkMaterial(time, dpr, 1, 43));
  earth.add(city);
  for (const [index, coords] of ARC_TARGETS.entries()) {
    const destination = v(...toVector(...coords));
    const height = shanghai.angleTo(destination) * .10;
    const nodes = Array.from({ length: 44 }, (_, i) => {
      const step = i / 43;
      return shanghai.clone().lerp(destination, step).normalize().multiplyScalar(radius * (1.016 + Math.sin(step * Math.PI) * height));
    });
    earth.add(line(nodes, index % 3 ? 0x69e1d4 : 0xb2b1ff, index % 3 ? .22 : .32));
  }
  return { root, earth, radius, city };
}

function addGalaxy(scene, sphere, layout, sector, index, compact, time, dpr) {
  const root = new T.Group();
  root.position.set(...layout.center);
  scene.add(root);
  const disk = new T.Group();
  disk.rotation.set(-.31, layout.inclination, index * .42 - .18);
  root.add(disk);
  const random = randomFrom(3103 + index * 71013);
  const color = tint(layout.color);
  const records = [];
  for (let i = 0; i < (compact ? 460 : 1140); i++) {
    const r = random() ** 1.30 * 4.8;
    const band = i % 3;
    const theta = band * tau / 3 + r * 1.29 + (random() - .5) * (.5 + r * .27);
    const s = random(), spike = i % 113 === 0 ? .62 : 0;
    const shine = (.13 + s ** 3 * .51 + spike) * (1.0 - r * .072);
    records.push([Math.cos(theta) * r, Math.sin(theta) * r * .84, (random() - .5) * (.28 + r * .19),
      shine, 1.10 + s * 1.55 + spike * 8., spike, random(),
      color.x * (.70 + s * .30), color.y * (.62 + s * .35), color.z * (.70 + s * .30)]);
  }
  for (let i = 0; i < 10; i++) {
    const radius = random() * .52;
    const theta = random() * tau;
    records.push([Math.cos(theta) * radius, Math.sin(theta) * radius, (random() - .5) * .21,
      i === 0 ? .87 : .22, i === 0 ? 23 : 8 + random() * 6, i === 0 ? .85 : 0, random(), ...color]);
  }
  disk.add(pointsFrom(records, sparkMaterial(time, dpr, 1, 23)));

  for (const [idx, radius] of [2.05, 2.82, 3.79, 4.66].entries()) {
    const samples = Array.from({ length: 144 }, (_, i) => {
      const angle = tau * i / 144;
      return v(Math.cos(angle) * radius, Math.sin(angle) * radius * .84, .03);
    });
    disk.add(line(samples, layout.color, idx === 2 ? .27 : .11, true));
  }
  const bodies = sector.bodies.map((body, i) => {
    const [radius, style, low, high, cloud, rings] = layout.planets[i];
    const anchor = new T.Group();
    disk.add(anchor);
    const planet = new T.Mesh(sphere, shader(surfaceVertex, planetFragment, {
      uTime: time, uLight: uniform(lightVector),
      uLow: uniform(tint(low)), uHigh: uniform(tint(high)), uCloud: uniform(tint(cloud)),
      uSeed: uniform(7.7 + index * 8.91 + i * 13.4), uStyle: uniform(style), uDetail: uniform(compact ? 0 : 1),
    }));
    planet.scale.setScalar(radius);
    planet.rotation.z = .13 + (i - 1) * .16;
    anchor.add(planet, atmosphere(sphere, radius * 1.09, cloud, .48));
    if (rings) {
      const ring = new T.Mesh(new T.RingGeometry(1.29, 2.39, compact ? 64 : 96, 7), shader(ringVertex, ringsFragment, {
        uTint: uniform(tint(high)), uLight: uniform(lightVector),
      }, { side: T.DoubleSide, transparent: true, depthWrite: false }));
      ring.rotation.set(1.00, -.35, -.20);
      ring.scale.setScalar(radius);
      anchor.add(ring);
    }
    return { id: body.id, anchor, planet, radius, theta: [2.41, .40, -1.32][i] + index * .11, i };
  });
  return { id: sector.id, root, disk, radius: 4.65, bodies, layout };
}

const easing = t => t * t * t * (10 + t * (-15 + t * 6));

export async function createUniverse(canvas, gl, options) {
  const { compact, onFrame, onFlightStart, onFlightEnd } = options;
  const renderer = new T.WebGLRenderer({ canvas, context: gl, antialias: false, alpha: false, powerPreference: "high-performance" });
  const scene = new T.Scene();
  scene.matrixWorldAutoUpdate = false;
  const camera = new T.PerspectiveCamera(42, 1, .10, 1050);
  const sphere = new T.SphereGeometry(1, compact ? 42 : 64, compact ? 27 : 42);
  const time = uniform(0), dpr = uniform(1), earthEmphasis = uniform(1);
  const sky = makeSky(scene, renderer, compact, time, dpr);
  const earth = addEarth(scene, sphere, compact, time, dpr, earthEmphasis);
  const galaxies = sectors.map((sector, i) => addGalaxy(scene, sphere, layouts[i], sector, i, compact, time, dpr));
  const anchors = new Map([
    ["earth", { anchor: earth.root, radius: earth.radius }],
    ...galaxies.flatMap(galaxy => [[galaxy.id, { anchor: galaxy.root, radius: galaxy.radius }],
      ...galaxy.bodies.map(body => [body.id, body])]),
  ]);
  const world = v(), local = v(), projection = v(), focus = v(), position = v(), direction = v(), right = v();
  const curve = new T.CubicBezierCurve3();
  const up = v(0, 1, 0);
  let width, height, portrait;
  let route, flight, frame, lastTime, ambient = 0;
  let moving = true, reduced = false, disposed = false, yaw = 0, pitch = 0, globeYaw = 0, globePitch = 0;
  let fov = 42;
  const pose = { position: v(), focus: v(), fov: 42 };

  function resize() {
    width = Math.max(1, canvas.clientWidth || innerWidth);
    height = Math.max(1, canvas.clientHeight || innerHeight);
    const narrow = width / height < .95;
    if (portrait !== narrow) {
      portrait = narrow;
      for (const galaxy of galaxies) {
        const [x, y, z] = galaxy.layout.center;
        galaxy.root.position.set(portrait ? x * .63 : x, portrait ? y * 1.13 : y, z);
      }
    }
    dpr.value = Math.min(devicePixelRatio || 1, portrait || compact ? 1.15 : 1.45);
    renderer.setPixelRatio(dpr.value);
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    request();
  }

  function updateObjects() {
    time.value = ambient;
    earth.earth.rotation.set(.16 + globePitch, -2.07 + ambient * .049 + globeYaw, -.12);
    for (const galaxy of galaxies) {
      const phase = ambient * galaxy.layout.spin;
      galaxy.disk.rotation.z = (galaxies.indexOf(galaxy) * .42 - .18) + phase * .31;
      galaxy.disk.rotation.y = galaxy.layout.inclination + Math.sin(phase * .44) * .24;
      for (const body of galaxy.bodies) {
        const angle = body.theta + phase * (1 + body.i * .15);
        const radius = [3.51, 3.9, 3.66][body.i];
        body.anchor.position.set(Math.cos(angle) * radius, Math.sin(angle) * radius * .84, Math.sin(angle + galaxy.layout.inclination) * .4);
        body.planet.rotation.y = (body.i + 1) * .64 + ambient * (.17 + body.i * .047);
      }
    }
    scene.updateMatrixWorld(true);
  }

  function targetPose() {
    if (!route.sector) {
      pose.position.set(0, .35, portrait ? 49 : 22);
      pose.focus.set(portrait ? .40 : -2.2, portrait ? -.25 : .38, -13);
      pose.fov = portrait ? 48 : 40;
    } else {
      const galaxy = galaxies.find(item => item.id === route.sector.id);
      if (!route.body) {
        const center = galaxy.root.position;
        direction.copy(center).sub(earth.root.position).normalize();
        direction.y *= .72;
        direction.x *= .84;
        direction.normalize();
        right.crossVectors(up, direction).normalize();
        pose.position.copy(center).addScaledVector(direction, portrait ? 26.0 : 21.6);
        pose.focus.copy(center).addScaledVector(right, portrait ? -.08 : -1.65);
        pose.focus.y -= portrait ? 1.4 : -.22;
        pose.fov = 48;
      } else {
        const body = anchors.get(route.body.id);
        const close = body.radius * (portrait ? 6.8 : 4.95);
        const azimuth = .08 + Math.sin(ambient * .115) * .68 + yaw;
        const elevation = .17 + pitch;
        body.anchor.getWorldPosition(pose.focus);
        pose.position.copy(pose.focus).add(local.set(
          Math.sin(azimuth) * close * Math.cos(elevation),
          Math.sin(elevation) * close,
          Math.cos(azimuth) * close * Math.cos(elevation),
        ));
        const rightX = Math.cos(azimuth), rightZ = -Math.sin(azimuth);
        if (portrait) pose.focus.y -= body.radius * .66;
        else {
          pose.focus.x += rightX * body.radius * 1.35;
          pose.focus.z += rightZ * body.radius * 1.35;
        }
        pose.fov = portrait ? 49 : 44;
      }
    }
    return pose;
  }

  function project(id, out) {
    const item = anchors.get(id);
    item.anchor.getWorldPosition(world);
    local.copy(world).applyMatrix4(camera.matrixWorldInverse);
    projection.copy(world).project(camera);
    out.x = (projection.x * .5 + .5) * width;
    out.y = (.5 - projection.y * .5) * height;
    out.r = height * item.radius / (2 * Math.tan(T.MathUtils.degToRad(camera.fov) / 2) * Math.max(.1, -local.z));
    out.visible = local.z < -.1;
    return out;
  }

  function draw(now) {
    frame = undefined;
    const delta = lastTime === undefined ? 0 : Math.min(.035, (now - lastTime) * .001);
    lastTime = now;
    if (moving) ambient += delta;
    updateObjects();
    const target = targetPose();
    let roll = 0;
    let landed = false;
    const emphasis = route.body ? .23 : route.sector ? .32 : 1;
    if (flight) {
      const t = clamp((now - flight.start) / flight.duration, 0, 1);
      const p = easing(t), q = 1 - p;
      const arc = 4 * p * q;
      curve.v0.copy(flight.position);
      curve.v1.copy(flight.position).lerp(target.position, .29).add(flight.departure);
      curve.v2.copy(flight.position).lerp(target.position, .69).add(flight.approach);
      curve.v3.copy(target.position);
      curve.getPoint(p, position);
      focus.copy(flight.focus).lerp(target.focus, p);
      fov = T.MathUtils.lerp(flight.fov, target.fov, p) + arc * 4.4;
      roll = Math.sin(t * tau) * flight.bank * .08;
      earthEmphasis.value = T.MathUtils.lerp(flight.emphasis, emphasis, p);
      if (t === 1) { flight = undefined; landed = true; }
    } else {
      position.copy(target.position);
      focus.copy(target.focus);
      fov = target.fov;
      earthEmphasis.value = emphasis;
    }
    camera.position.copy(position);
    camera.up.copy(up);
    camera.lookAt(focus);
    if (roll) camera.rotateZ(roll);
    if (camera.fov !== fov) {
      camera.fov = fov;
      camera.updateProjectionMatrix();
    }
    camera.updateMatrixWorld(true);
    sky.far.position.copy(camera.position).multiplyScalar(.96);
    sky.nebula.position.copy(camera.position).multiplyScalar(.31);
    sky.far.updateMatrixWorld();
    sky.nebula.updateMatrixWorld();
    earth.city.visible = earthEmphasis.value > .6;
    renderer.render(scene, camera);
    onFrame(project, width, height, Boolean(flight));
    if (landed) onFlightEnd();
    if (moving || flight) request();
  }

  function request() {
    if (!disposed && !document.hidden && route && frame === undefined) frame = requestAnimationFrame(draw);
  }

  function setRoute(next, animate = true) {
    if (route && animate && !reduced) {
      const original = route;
      route = next;
      yaw = pitch = 0;
      const { position: end } = targetPose();
      const distance = position.distanceTo(end);
      const dx = end.x - position.x;
      const dy = end.y - position.y;
      const side = Math.sign(dx || dy || 1);
      const height = Math.min(7.3, distance * .25);
      flight = {
        position: position.clone(), focus: focus.clone(), fov, emphasis: earthEmphasis.value,
        departure: v(-side * height * 1.02, height * .38, height * (Math.abs(dx) > 13 ? 1.44 : .72)),
        approach: v(side * height * .26, height * 1.32, height * .64),
        bank: side, start: performance.now(), duration: original.sector === next.sector ? 1370 : 1920,
      };
      onFlightStart(flight.duration);
    } else {
      route = next;
      flight = undefined;
      yaw = pitch = 0;
      if (!document.hidden) {
        if (frame !== undefined) cancelAnimationFrame(frame);
        draw(performance.now());
      }
      onFlightEnd();
    }
    request();
  }

  function setMotion(paused, preferReduced) {
    moving = !paused && !preferReduced;
    reduced = preferReduced;
    if (reduced && flight) { flight = undefined; onFlightEnd(); }
    lastTime = undefined;
    request();
  }

  function drag(dx, dy) {
    if (route?.body) {
      yaw += dx * .009;
      pitch = clamp(pitch + dy * .006, -.71, .58);
    } else if (!route?.sector) {
      globeYaw += dx * .009;
      globePitch = clamp(globePitch + dy * .006, -.70, .70);
    }
    request();
  }

  function visibility() {
    lastTime = undefined;
    if (document.hidden && frame !== undefined) {
      cancelAnimationFrame(frame);
      frame = undefined;
    } else request();
  }

  resize();
  updateObjects();
  await sky.bake();
  await renderer.compileAsync(scene, camera);
  addEventListener("resize", resize);
  document.addEventListener("visibilitychange", visibility);

  return {
    setRoute, setMotion, drag, project, refresh: request,
    dispose() {
      disposed = true;
      if (frame !== undefined) cancelAnimationFrame(frame);
      removeEventListener("resize", resize);
      document.removeEventListener("visibilitychange", visibility);
      renderer.dispose();
    },
  };
}
