import * as T from "./vendor/three.module.min.js";
import { createGlobePass } from "./globe-gl.js";
import { sectors } from "./atlas-content.mjs";
import { atmosphereFragment, light, planetFragment, ringVertex, ringsFragment, sparkFragment, starsVertex, surfaceVertex } from "./atlas-shaders.js?v=2";

const tau = Math.PI * 2;
const v = (x, y, z) => new T.Vector3(x, y, z);
const lightVector = v(...light).normalize();
const uniform = value => ({ value });
const { clamp, lerp, degToRad } = T.MathUtils;
const tint = hex => v((hex >> 16) / 255, ((hex >> 8) & 255) / 255, (hex & 255) / 255);
const randomFrom = seed => () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);
const layouts = [
  { spin: -.037, inclination: -.20, color: 0x80f5dd, roll: 0, hue: 0, planets: [
    [.95, 1, 0x0b5066, 0x61d8b5, 0xbafcf0, "msr"], [.76, 2, 0x311a4b, 0xa57ae7, 0xe9bbfb, "surface"],
    [.88, 0, 0x4a2d24, 0xe29d6c, 0xffe6bc, "simulation"],
  ] },
  { spin: .032, inclination: .31, color: 0xa4c4ff, roll: 28, hue: 15, planets: [
    [.85, 0, 0x182b67, 0x768be1, 0xc3ceff, "zjut", true], [.91, 1, 0x173e58, 0x62a6d7, 0xa4e3e7, "shu"],
    [.73, 2, 0x442d30, 0xe9aa76, 0xfcd3a0, "51world"],
  ] },
  { spin: -.042, inclination: -.37, color: 0xe2acf5, roll: -39, hue: 72, planets: [
    [.84, 0, 0x442449, 0xd780bf, 0xffc7eb, "music"], [.95, 1, 0x381e5d, 0x8c6bdb, 0xeacaff, "painting"],
    [.71, 2, 0x1e4355, 0x80bec9, 0xbff7f0, "photography", true],
  ] },
];
const preview = [[-.28, -.12 / 1.32, .17], [.18, .24 / 1.32, .10], [.38, -.26 / 1.32, .13]];
const previewLight = [[0x75ffe1, 0xa5baff, 0xf9bf8b], [0x8be4f3, 0xa7bfff, 0xe2afff], [0xefa2e1, 0xfac2a2, 0xa4c7fe]];
const galaxyRadius = 4.65;
const globeSpin = tau / 100;
const homeFov = 42;
const emptyTitle = [-1e4, -1e4, 1, 1];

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

function orbit(color, radius, aspect, opacity, fade = false) {
  const points = [], colors = [];
  for (let i = 0; i < 144; i++) {
    const angle = tau * i / 144;
    points.push(v(Math.cos(angle) * radius, Math.sin(angle) * radius * aspect, 0));
    if (fade) {
      const distance = Math.hypot(.5 * Math.cos(angle) - .2, -.5 * Math.sin(angle) - .2) / Math.hypot(.7, .7);
      colors.push(1, 1, 1, clamp((.7 - distance) / .56, 0, 1));
    }
  }
  const geometry = new T.BufferGeometry().setFromPoints(points);
  if (fade) geometry.setAttribute("color", new T.Float32BufferAttribute(colors, 4));
  return new T.LineLoop(geometry, new T.LineBasicMaterial({
    color, opacity, vertexColors: fade, transparent: true, depthWrite: false,
  }));
}

function atmosphere(sphere, color, strength) {
  return new T.Mesh(sphere, shader(surfaceVertex, atmosphereFragment, {
    uTint: uniform(tint(color)), uLight: uniform(lightVector), uStrength: uniform(strength), uEmphasis: uniform(1),
  }, { side: T.BackSide, transparent: true, blending: T.AdditiveBlending, depthWrite: false }));
}

const artVertex = `
  varying vec2 vUV;
  void main() {
    vUV = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.);
  }
`;
const whorlFragment = `
  varying vec2 vUV;
  uniform sampler2D uMap;
  uniform float uHue, uOpacity;
  void main() {
    vec4 texel = texture2D(uMap, vUV);
    float c = cos(uHue), s = sin(uHue);
    vec3 rgb = texel.rgb;
    rgb = vec3(
      dot(rgb, vec3(.213 + .787*c - .213*s, .715 - .715*c - .715*s, .072 - .072*c + .928*s)),
      dot(rgb, vec3(.213 - .213*c + .143*s, .715 + .285*c + .140*s, .072 - .072*c - .283*s)),
      dot(rgb, vec3(.213 - .213*c - .787*s, .715 - .715*c + .715*s, .072 + .928*c + .072*s))
    );
    gl_FragColor = vec4(clamp(rgb * 1.35, 0., 1.), texel.a * uOpacity);
  }
`;
const previewGlowFragment = `
  varying vec2 vUV;
  uniform vec3 uTint;
  uniform float uOpacity;
  void main() {
    float r = length(vUV - vec2(.45,.55)) / .45;
    float alpha = r < .5 ? mix(.30,.13,r*2.) : .26 * max(0.,1.-r);
    gl_FragColor = vec4(uTint, alpha * uOpacity);
  }
`;

function dragState() {
  return { yaw: 0, pitch: 0, vx: 0, vy: 0, held: false };
}

function addGalaxy(scene, sphere, previewPlane, layout, sector, index, compact, time, dpr, textures) {
  const root = new T.Group(), pivot = new T.Group(), disk = new T.Group();
  scene.add(root);
  root.add(pivot);
  pivot.add(disk);
  const previewFade = uniform(1);
  const diameter = galaxyRadius * 2 * 1.52;
  const whorl = new T.Mesh(new T.PlaneGeometry(diameter, diameter), shader(artVertex, whorlFragment, {
    uMap: uniform(textures.get("whorl")), uHue: uniform(degToRad(layout.hue)), uOpacity: previewFade,
  }, { transparent: true, depthWrite: false, side: T.DoubleSide }));
  whorl.rotation.z = degToRad(layout.roll);
  whorl.position.z = -.03;
  whorl.renderOrder = -2;
  const previewOrbit = orbit(layout.color, galaxyRadius * 1.16, .4 / 1.32, .28, true);
  previewOrbit.rotation.z = degToRad(layout.roll + 25);
  previewOrbit.renderOrder = -1;
  disk.add(whorl, previewOrbit);
  const random = randomFrom(3103 + index * 71013), color = tint(layout.color);
  const records = [];
  for (let i = 0; i < (compact ? 460 : 1140); i++) {
    const r = random() ** 1.30 * 4.8;
    const theta = i % 3 * tau / 3 + r * 1.29 + (random() - .5) * (.5 + r * .27);
    const s = random(), spike = i % 113 === 0 ? .62 : 0;
    const shine = (.13 + s ** 3 * .51 + spike) * (1.0 - r * .072);
    records.push([Math.cos(theta) * r, Math.sin(theta) * r * .84, (random() - .5) * (.28 + r * .19),
      shine, 1.10 + s * 1.55 + spike * 8., spike, random(),
      color.x * (.70 + s * .30), color.y * (.62 + s * .35), color.z * (.70 + s * .30)]);
  }
  for (let i = 0; i < 10; i++) {
    const radius = random() * .52, theta = random() * tau;
    records.push([Math.cos(theta) * radius, Math.sin(theta) * radius, (random() - .5) * .21,
      i === 0 ? .87 : .22, i === 0 ? 23 : 8 + random() * 6, i === 0 ? .85 : 0, random(), ...color]);
  }
  const detail = uniform(0);
  const dust = pointsFrom(records, shader(starsVertex, sparkFragment, {
    uTime: time, uDpr: dpr, uScale: uniform(23), uOpacity: detail,
  }, { transparent: true, blending: T.AdditiveBlending, depthWrite: false }));
  disk.add(dust);
  const orbits = [2.05, 2.82, 3.79, 4.66].map(radius => orbit(layout.color, radius, .84, 0));
  disk.add(...orbits);

  const bodies = sector.bodies.map((body, i) => {
    const [radius, style, low, high, cloud, texture, rings] = layout.planets[i];
    const anchor = new T.Group(), spin = new T.Group();
    disk.add(anchor);
    anchor.add(spin);
    const planet = new T.Mesh(sphere, shader(surfaceVertex, planetFragment, {
      uTime: time, uLight: uniform(lightVector), uLow: uniform(tint(low)), uHigh: uniform(tint(high)),
      uCloud: uniform(tint(cloud)), uSeed: uniform(7.7 + index * 8.91 + i * 13.4),
      uStyle: uniform(style), uDetail: uniform(compact ? 0 : 1), uPreview: uniform(textures.get(texture)), uFocus: detail,
      uPreviewLight: uniform(tint(previewLight[index][i])),
    }));
    const glow = new T.Mesh(previewPlane, shader(artVertex, previewGlowFragment, {
      uTint: uniform(tint(previewLight[index][i])), uOpacity: previewFade,
    }, { transparent: true, depthWrite: false, side: T.DoubleSide }));
    glow.renderOrder = 1;
    anchor.add(glow);
    const aura = atmosphere(sphere, cloud, .48);
    aura.scale.setScalar(1.09);
    spin.add(planet, aura);
    aura.material.uniforms.uEmphasis = detail;
    let ring;
    if (rings) {
      ring = new T.Mesh(new T.RingGeometry(1.29, 2.39, compact ? 64 : 96, 7), shader(ringVertex, ringsFragment, {
        uTint: uniform(tint(high)), uLight: uniform(lightVector), uOpacity: detail,
      }, { side: T.DoubleSide, transparent: true, depthWrite: false }));
      ring.rotation.set(1.00, -.35, -.20);
      spin.add(ring);
    }
    return { kind: "body", id: body.id, sector, anchor, spin, ring, aura, glow, radius, size: radius,
      theta: [2.41, .40, -1.32][i] + index * .11, i, turn: dragState(), homeFacing: new T.Quaternion() };
  });
  return { kind: "galaxy", id: sector.id, sector, index, anchor: root, pivot, disk, radius: galaxyRadius,
    size: galaxyRadius, bodies, layout, detail, dust, whorl, previewFade, previewOrbit, orbits, turn: dragState() };
}

const flightDuration = (from, to) => !from.sector || !to.sector ? 1000 : from.sector === to.sector ? 850 : 950;
const easing = t => t * t * (2 - t * t) + t * (1 - t) ** 3;

export async function createUniverse(canvas, gl, options) {
  const { compact, measureHome, onFrame, onFlightStart, onFlightEnd } = options;
  const renderer = new T.WebGLRenderer({ canvas, context: gl, antialias: false, alpha: false, powerPreference: "high-performance" });
  renderer.autoClear = false;
  const scene = new T.Scene();
  scene.matrixWorldAutoUpdate = false;
  const camera = new T.PerspectiveCamera(homeFov, 1, .10, 450);
  const sphere = new T.SphereGeometry(1, compact ? 32 : 48, compact ? 20 : 32);
  const previewPlane = new T.PlaneGeometry(3.68, 3.68);
  const time = uniform(0), dpr = uniform(1);
  const loader = new T.TextureLoader();
  const textures = new Map(await Promise.all(["whorl", ...layouts.flatMap(layout => layout.planets.map(planet => planet[5]))].map(async name => {
    const texture = await loader.loadAsync(new URL(`./celestial/${name}.webp`, import.meta.url).href);
    texture.anisotropy = 2;
    return [name, texture];
  })));
  const globe = createGlobePass(gl, compact);
  const earth = { kind: "earth", id: "earth", anchor: new T.Group(), size: 1, turn: dragState() };
  scene.add(earth.anchor);
  const galaxies = sectors.map((sector, i) => addGalaxy(scene, sphere, previewPlane, layouts[i], sector, i, compact, time, dpr, textures));
  const bodies = galaxies.flatMap(galaxy => galaxy.bodies);
  const objects = [earth, ...galaxies, ...bodies];
  const anchors = new Map(objects.map(item => [item.id, item]));
  renderer.resetState();
  for (const texture of textures.values()) renderer.initTexture(texture);
  await renderer.compileAsync(scene, camera);
  const homePosition = v(0, 0, 34);
  const homeMeasure = { earth: v(), earthSize: 1, globePx: 1, title: emptyTitle };
  const world = v(), local = v(), projection = v(), focus = v(), position = homePosition.clone(), earthTarget = v();
  const forward = v(0, 0, 1), baseFacing = new T.Quaternion(), spinRotation = new T.Quaternion(), spinAngles = new T.Euler();
  const curve = new T.CubicBezierCurve3();
  const up = v(0, 1, 0), pointerNDC = new T.Vector2(), raycaster = new T.Raycaster(), hitSphere = new T.Sphere();
  const hit = v(), earthPoint = {};
  const pose = { position: v(), focus: v(), fov: homeFov };
  let width, height, portrait;
  let route, flight, frame, lastTime, ambient = 0, globeYaw = degToRad(106);
  let moving = true, reduced = false, disposed = false, fov = homeFov;
  let activeGalaxy, halo = 1, pointer, inertia, globeAwake;

  function resize() {
    const nextWidth = Math.max(1, canvas.clientWidth || innerWidth);
    const nextHeight = Math.max(1, canvas.clientHeight || innerHeight);
    if (nextWidth !== width || nextHeight !== height) {
      width = nextWidth;
      height = nextHeight;
      portrait = width / height < .95;
      dpr.value = Math.min(devicePixelRatio || 1, portrait || compact ? 1.5 : 2);
      renderer.setPixelRatio(dpr.value);
      renderer.setSize(width, height, false);
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
      globe.resize(width, height, canvas.width, canvas.height);
    }
    layoutHome();
    request();
  }

  function alignHome(rect, z, out) {
    const scale = 2 * Math.tan(degToRad(homeFov) / 2) * (homePosition.z - z) / height;
    out.set((rect.x - width / 2) * scale, (height / 2 - rect.y) * scale, z);
    return scale;
  }

  function layoutHome() {
    const home = measureHome();
    const earthScale = alignHome(home.earth, 0, homeMeasure.earth);
    homeMeasure.earthSize = home.earth.r * earthScale;
    homeMeasure.globePx = home.earth.r;
    homeMeasure.title = home.title;
    for (const galaxy of galaxies) {
      const box = home.galaxies[galaxy.index];
      const scale = alignHome(box, [-23, -29, -26][galaxy.index], galaxy.anchor.position);
      galaxy.anchor.scale.setScalar(box.r * scale / galaxyRadius);
      galaxy.size = box.r * scale;
      for (const body of galaxy.bodies) {
        const [x, y] = preview[body.i];
        world.copy(homePosition).sub(galaxy.anchor.position).add(local.set(-x * galaxy.size, -y * galaxy.size, 0)).normalize();
        body.homeFacing.setFromUnitVectors(forward, world);
      }
    }
  }

  function progressTurns(seconds) {
    inertia = false;
    for (const object of objects) {
      const turn = object.turn;
      if (turn.held || (!turn.vx && !turn.vy)) continue;
      const decay = Math.exp(-seconds / .325);
      const travel = .325 * (1 - decay);
      turn.yaw = (turn.yaw + turn.vx * travel) % tau;
      turn.pitch = clamp(turn.pitch + turn.vy * travel, -1.4, 1.4);
      turn.vx = Math.abs(turn.vx * decay) > .025 ? turn.vx * decay : 0;
      turn.vy = Math.abs(turn.vy * decay) > .025 ? turn.vy * decay : 0;
      inertia ||= Boolean(turn.vx || turn.vy);
    }
  }

  function updateObjects(progress) {
    time.value = ambient;
    for (const galaxy of galaxies) {
      const { turn, layout } = galaxy;
      const end = activeGalaxy === galaxy ? 1 : 0;
      const detail = flight ? lerp(flight.details[galaxy.index], end, progress) : end;
      const phase = ambient * layout.spin;
      galaxy.detail.value = detail;
      galaxy.previewFade.value = 1 - detail;
      galaxy.whorl.visible = galaxy.previewOrbit.visible = detail < 1;
      galaxy.dust.visible = detail > 0;
      galaxy.previewOrbit.material.opacity = .28 * (1 - detail);
      galaxy.pivot.rotation.set(turn.pitch, turn.yaw, 0, "YXZ");
      galaxy.disk.rotation.set(-.31 * detail, layout.inclination * detail, (galaxy.index * .42 - .18 + phase * .31) * detail);
      for (const [i, orbit] of galaxy.orbits.entries()) {
        orbit.visible = detail > 0;
        orbit.material.opacity = (i === 2 ? .27 : .11) * detail;
      }
      for (const body of galaxy.bodies) {
        const [x, y, radius] = preview[body.i];
        const angle = body.theta + phase * (1 + body.i * .15);
        const distance = [3.51, 3.9, 3.66][body.i];
        body.anchor.position.set(lerp(x * galaxyRadius, Math.cos(angle) * distance, detail),
          lerp(y * galaxyRadius, Math.sin(angle) * distance * .84, detail),
          detail * Math.sin(angle + layout.inclination) * .4);
        const radiusNow = lerp(radius * galaxyRadius, body.radius, detail);
        body.size = radiusNow * galaxy.anchor.scale.x;
        body.spin.scale.setScalar(radiusNow);
        spinAngles.set(body.turn.pitch, body.turn.yaw + detail * ((body.i + 1) * .64 + ambient * (.17 + body.i * .047)),
          detail * (.13 + (body.i - 1) * .16), "YXZ");
        body.spin.quaternion.copy(body.homeFacing).slerp(baseFacing, detail).multiply(spinRotation.setFromEuler(spinAngles));
        body.glow.scale.setScalar(radiusNow);
        body.glow.visible = detail < 1;
        body.aura.visible = detail > 0;
        if (body.ring) body.ring.visible = detail > 0;
      }
    }
    if (activeGalaxy) {
      const center = activeGalaxy.anchor.position;
      const side = center.x < 0 ? 1 : -1;
      earthTarget.copy(center).add(local.set(side * (portrait ? 11 : 26), portrait ? 9.5 : 10, -63));
    } else earthTarget.copy(homeMeasure.earth);
    const earthSize = homeMeasure.earthSize * (activeGalaxy ? .49 : 1);
    const emphasis = route?.body ? 0 : activeGalaxy ? .70 : 1;
    if (flight) {
      earth.anchor.position.copy(flight.earth).lerp(earthTarget, progress);
      earth.size = lerp(flight.earthSize, earthSize, progress);
      halo = lerp(flight.halo, emphasis, progress);
    } else {
      earth.anchor.position.copy(earthTarget);
      earth.size = earthSize;
      halo = emphasis;
    }
    scene.updateMatrixWorld(true);
  }

  function targetPose() {
    if (!activeGalaxy) {
      pose.position.copy(homePosition);
      pose.focus.set(0, 0, 0);
      pose.fov = homeFov;
    } else if (!route.body) {
      const center = activeGalaxy.anchor.position;
      const scale = activeGalaxy.anchor.scale.x;
      const distance = Math.max(12, scale * (portrait ? 27 : 21.6));
      pose.position.copy(center).add(local.set(0, .55 * scale, distance));
      pose.focus.copy(center).add(local.set(portrait ? 0 : -1.48 * scale, portrait ? -1.16 * scale : .18 * scale, 0));
      pose.fov = 47;
    } else {
      const body = anchors.get(route.body.id);
      const close = body.radius * activeGalaxy.anchor.scale.x * (portrait ? 6.8 : 5.2);
      body.anchor.getWorldPosition(pose.focus);
      pose.position.copy(pose.focus).add(local.set(.07 * close, .17 * close, close));
      if (portrait) pose.focus.y -= body.size * .66;
      else pose.focus.x += body.size * 1.35;
      pose.fov = portrait ? 49 : 44;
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
    out.r = height * item.size / (2 * Math.tan(degToRad(camera.fov) / 2) * Math.max(.1, -local.z));
    out.visible = local.z < -.1 && out.x > -out.r && out.x < width + out.r && out.y > -out.r && out.y < height + out.r;
    return out;
  }

  function draw(now) {
    frame = undefined;
    const delta = lastTime === undefined ? 0 : Math.min(.045, (now - lastTime) * .001);
    lastTime = now;
    if (moving) {
      ambient += delta;
      if (!earth.turn.held) globeYaw = (globeYaw + delta * globeSpin) % tau;
    }
    progressTurns(delta);
    const t = flight ? clamp((now - flight.start) / flight.duration, 0, 1) : 1;
    const p = easing(t);
    updateObjects(p);
    const target = targetPose();
    let roll = 0;
    const landed = flight && t === 1;
    if (flight && !landed) {
      const arc = 4 * p * (1 - p);
      curve.v0.copy(flight.position);
      curve.v1.copy(flight.position).lerp(target.position, .29).add(flight.departure);
      curve.v2.copy(flight.position).lerp(target.position, .69).add(flight.approach);
      curve.v3.copy(target.position);
      curve.getPoint(p, position);
      focus.copy(flight.focus).lerp(target.focus, p);
      fov = lerp(flight.fov, target.fov, p) + arc * 3;
      roll = Math.sin(t * tau) * flight.bank * .06;
    } else {
      position.copy(target.position);
      focus.copy(target.focus);
      fov = target.fov;
      flight = undefined;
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
    project("earth", earthPoint);
    // Both passes use this camera's landmarks and the same framebuffer. The
    // original screen-space point cloud is the distant layer behind the orbits.
    renderer.resetState();
    globeAwake = globe.render({
      dt: delta ? delta * 1000 : 16, ...earthPoint, yaw: globeYaw + earth.turn.yaw,
      pitch: clamp(degToRad(21) + earth.turn.pitch, -.92, .92),
      fade: earthPoint.visible ? halo : 0, playing: moving,
      reduced, pointer: flight ? undefined : pointer,
      title: (flight || activeGalaxy) ? emptyTitle : homeMeasure.title,
      quality: !flight && !activeGalaxy,
    });
    renderer.resetState();
    renderer.render(scene, camera);
    onFrame(project, width, height, Boolean(flight), t > .82);
    if (landed) onFlightEnd();
    if (moving || flight || inertia || globeAwake) request();
    else lastTime = undefined;
  }

  function request() {
    if (!disposed && !document.hidden && route && frame === undefined) frame = requestAnimationFrame(draw);
  }

  function setRoute(next, animate = true) {
    const previous = route;
    route = next;
    activeGalaxy = galaxies.find(galaxy => galaxy.sector === next.sector);
    if (!previous || !next.sector) layoutHome();
    if (previous && animate && !reduced) {
      const { position: end } = targetPose();
      const distance = position.distanceTo(end);
      const side = Math.sign(end.x - position.x || end.y - position.y || 1);
      const lift = Math.min(5.4, distance * .16);
      flight = {
        position: position.clone(), focus: focus.clone(), fov, halo,
        earth: earth.anchor.position.clone(), earthSize: earth.size,
        details: galaxies.map(galaxy => galaxy.detail.value),
        departure: v(-side * lift * .55, lift * .44, lift * .45),
        approach: v(side * lift * .23, lift, lift * .35),
        bank: side, start: performance.now(), duration: flightDuration(previous, next),
      };
      onFlightStart(flight.duration);
    } else {
      flight = undefined;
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
    if (reduced) {
      for (const { turn } of objects) turn.vx = turn.vy = 0;
      if (flight) { flight = undefined; onFlightEnd(); }
    }
    lastTime = undefined;
    request();
  }

  function pick(x, y) {
    pointerNDC.set(x / width * 2 - 1, 1 - y / height * 2);
    raycaster.setFromCamera(pointerNDC, camera);
    function nearest(items) {
      let closest, distance = Infinity;
      for (const item of items) {
        item.anchor.getWorldPosition(hitSphere.center);
        hitSphere.radius = item.size * (item.kind === "body" && !activeGalaxy ? 1.08 : 1);
        if (raycaster.ray.intersectSphere(hitSphere, hit)) {
          const next = hit.distanceToSquared(raycaster.ray.origin);
          if (next < distance) { distance = next; closest = item; }
        }
      }
      return closest;
    }
    const target = nearest(bodies) ?? nearest(galaxies.filter(galaxy => !route.body || galaxy !== activeGalaxy)) ??
      (halo > .05 ? nearest([earth]) : undefined);
    return target && { id: target.id, kind: target.kind, sector: target.sector };
  }

  function hold(target) {
    const turn = anchors.get(target.id).turn;
    turn.held = true;
    turn.vx = turn.vy = 0;
  }

  function drag(target, dx, dy) {
    const object = anchors.get(target.id);
    const scale = object.kind === "earth" ? 1 / homeMeasure.globePx : .012;
    const { turn } = object;
    turn.yaw = (turn.yaw - dx * scale) % tau;
    turn.pitch = clamp(turn.pitch + dy * scale, object.kind === "earth" ? -1.28 : -1.4, object.kind === "earth" ? .55 : 1.4);
    request();
  }

  function release(target, dx, dy, seconds) {
    const object = anchors.get(target.id);
    const { turn } = object;
    turn.held = false;
    if (!reduced && seconds > .01) {
      const scale = object.kind === "earth" ? 1 / homeMeasure.globePx : .012;
      turn.vx = clamp(-dx * scale / seconds, -2.8, 2.8);
      turn.vy = clamp(dy * scale / seconds, -2.8, 2.8);
    }
    request();
  }

  function hover(next) {
    pointer = next;
    if (!reduced || globeAwake) request();
  }

  function visibility() {
    lastTime = undefined;
    if (document.hidden && frame !== undefined) {
      cancelAnimationFrame(frame);
      frame = undefined;
    } else request();
  }

  addEventListener("resize", resize);
  addEventListener("scroll", resize, { passive: true });
  document.addEventListener("visibilitychange", visibility);

  return {
    setRoute, setMotion, pick, hold, drag, release, hover, project, relayout: resize,
    dispose() {
      disposed = true;
      if (frame !== undefined) cancelAnimationFrame(frame);
      removeEventListener("resize", resize);
      removeEventListener("scroll", resize);
      document.removeEventListener("visibilitychange", visibility);
      globe.dispose();
      const resources = new Set(textures.values());
      scene.traverse(({ geometry, material }) => { if (geometry) resources.add(geometry); if (material) resources.add(material); });
      for (const resource of resources) resource.dispose();
      renderer.dispose();
    },
  };
}
