import * as T from "./vendor/three.module.min.js";
import { createGlobePass } from "./globe-gl.js?v=4";
import { sectors } from "./atlas-content.mjs?v=4";
import { atmosphereFragment, cloudFragment, cloudSurface, cloudVertex, light, ringVertex, ringsFragment, surfaceVertex } from "./atlas-shaders.js?v=5";

const tau = Math.PI * 2;
const v = (x, y, z) => new T.Vector3(x, y, z);
const localY = v(0, 1, 0), discNormal = v(0, 0, 1);
const lightVector = v(...light).normalize();
const uniform = value => ({ value });
const { clamp, lerp, degToRad, smoothstep } = T.MathUtils;
const tint = hex => v((hex >> 16) / 255, ((hex >> 8) & 255) / 255, (hex & 255) / 255);
const randomFrom = seed => () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);
const layouts = [
  { speed: -.18, color: 0x80f5dd, incline: 57, azimuth: -9, hue: 0, bodies: [
    [.95, 1, 0x61d8b5], [.76, 2, 0xa57ae7], [.88, 0, 0xe7a374],
  ] },
  { speed: .17, color: 0xa4c4ff, incline: 63, azimuth: 18, hue: 15, bodies: [
    [.85, 0, 0x899eff, true], [.91, 1, 0x73c1ec], [.73, 2, 0xf6b583],
  ] },
  { speed: -.16, color: 0xe2acf5, incline: 59, azimuth: -22, hue: 72, bodies: [
    [.84, 0, 0xee95d5], [.95, 1, 0xa48af5], [.71, 2, 0x80d3cf, true],
  ] },
];
const formation = [[3.48, Math.PI + .20, .165], [2.28, 1.38, .102], [4.42, -.28, .136]];
const galaxyRadius = 4.65;
const homeFov = 42;
const introDuration = 1120;
const decayTime = .245;
const resetDuration = 1;
const rest = new T.Quaternion();
const emptyTitle = [-1e4, -1e4, 1, 1];

function shader(vertexShader, fragmentShader, uniforms, options) {
  return new T.ShaderMaterial({ vertexShader, fragmentShader, uniforms, ...options });
}

function orbit(color, radius, opacity, fade = false) {
  const points = [], colors = [];
  for (let i = 0; i < 128; i++) {
    const angle = tau * i / 128;
    points.push(v(Math.cos(angle) * radius, Math.sin(angle) * radius, 0));
    if (fade) colors.push(1, 1, 1, .1 + .9 * Math.max(0, Math.sin(angle + .48)) ** 2);
  }
  const geometry = new T.BufferGeometry().setFromPoints(points);
  if (fade) geometry.setAttribute("color", new T.Float32BufferAttribute(colors, 4));
  return new T.LineLoop(geometry, new T.LineBasicMaterial({
    color, opacity, vertexColors: fade, transparent: true, depthWrite: false,
  }));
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
    gl_FragColor = vec4(clamp(rgb * 1.30, 0., 1.), texel.a * uOpacity);
  }
`;
const coreFragment = `
  varying vec2 vUV;
  uniform vec3 uTint;
  uniform float uOpacity;
  void main() {
    float d = dot(vUV * 2. - 1., vUV * 2. - 1.);
    float glow = (exp(-d * 14.) * .16 + exp(-d * 95.) * .38) * (1.-smoothstep(.5, 1., d));
    gl_FragColor = vec4(mix(uTint, vec3(1.), exp(-d * 90.) * .7), glow * uOpacity);
  }
`;

function turnState() {
  return { rotation: new T.Quaternion(), resetFrom: new T.Quaternion(), resetElapsed: undefined,
    vx: 0, vy: 0, held: false, blend: 1, phase: 0 };
}

function pointCloud(style, seed, count, uniforms) {
  const random = randomFrom(seed), positions = [], grains = [];
  while (grains.length < count * 3) {
    const y = random() * 2 - 1, angle = random() * tau, radius = Math.sqrt(1 - y * y);
    const x = radius * Math.cos(angle), z = radius * Math.sin(angle);
    const ripple = Math.sin(angle * 3 + y * 5 + seed);
    let pattern;
    if (style === 0) pattern = (.5 + .5 * Math.sin(y * 27 + ripple * .72)) ** 2;
    else if (style === 1) pattern = (.5 + .5 * Math.sin(x * 7 + z * 4 + ripple * 1.7)
      * Math.cos(z * 8 - y * 6 + seed)) ** 1.5;
    else pattern = (1 - Math.abs(Math.sin((y + z * .37) * 17 + ripple * 1.65))) ** 3;
    if (random() > .15 + .85 * pattern) continue;
    positions.push(x, y, z);
    grains.push(.21 + .52 * pattern + .38 * random(), random() ** 2, positions.length / 3);
  }
  const geometry = new T.InstancedBufferGeometry();
  geometry.setIndex([0, 1, 2, 0, 2, 3]);
  geometry.setAttribute("position", new T.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3));
  geometry.setAttribute("center", new T.InstancedBufferAttribute(new Float32Array(positions), 3));
  geometry.setAttribute("grain", new T.InstancedBufferAttribute(new Float32Array(grains), 3));
  return new T.Mesh(geometry, shader(cloudVertex, cloudFragment, uniforms, {
    depthWrite: false, transparent: true, blending: T.AdditiveBlending,
  }));
}

function addGalaxy(scene, sphere, corePlane, whorlPlane, layout, sector, index, state) {
  const anchor = new T.Group(), plane = new T.Group(), pivot = new T.Group(), disk = new T.Group();
  scene.add(anchor);
  anchor.add(plane);
  plane.add(pivot);
  pivot.add(disk);
  const previewFade = uniform(1);
  const whorl = new T.Mesh(whorlPlane, shader(artVertex, whorlFragment, {
    uMap: state.texture, uHue: uniform(degToRad(layout.hue)), uOpacity: previewFade,
  }, { transparent: true, depthWrite: false, side: T.DoubleSide }));
  whorl.position.z = -.04;
  whorl.renderOrder = -3;
  const track = orbit(layout.color, galaxyRadius * 1.05, .29, true);
  track.renderOrder = -2;
  const coreOpacity = uniform(0);
  const core = new T.Mesh(corePlane, shader(artVertex, coreFragment, {
    uTint: uniform(tint(layout.color)), uOpacity: coreOpacity,
  }, { transparent: true, depthWrite: false, side: T.DoubleSide, blending: T.AdditiveBlending }));
  core.renderOrder = 3;
  const orbits = formation.map(([radius]) => orbit(layout.color, radius, 0, true));
  disk.add(whorl, track, core, ...orbits);
  const bodies = sector.bodies.map((body, i) => {
    const [radius, style, color, rings] = layout.bodies[i];
    const anchor = new T.Group(), grab = new T.Group(), spin = new T.Group();
    const spinBase = new T.Quaternion().setFromEuler(new T.Euler(rings ? .64 : .14 + i * .22,
      (i + 1) * .64, -.29 + i * .19, "ZXY"));
    pivot.add(anchor);
    anchor.add(grab);
    grab.add(spin);
    const opacity = uniform(1);
    const uniforms = {
      uTint: uniform(tint(color)), uLight: uniform(lightVector), uPointer: uniform(v(-1e4, -1e4, 0)),
      uViewport: state.viewport, uOpacity: opacity, uRadius: uniform(20), uBudget: uniform(32),
    };
    const count = state.compact ? 4100 : 7300;
    const cloud = pointCloud(style, 723 + index * 3529 + i * 143, count, uniforms);
    cloud.renderOrder = 2;
    const surfaceUniforms = { uTint: uniforms.uTint, uLight: uniform(lightVector), uEmphasis: opacity };
    // Blend the fill in the opaque pass so the same draw writes depth for the rings and cloud.
    const surface = new T.Mesh(sphere, shader(surfaceVertex, cloudSurface, surfaceUniforms, {
      blending: T.CustomBlending, blendSrc: T.SrcAlphaFactor, blendDst: T.OneMinusSrcAlphaFactor, depthWrite: true,
    }));
    const aura = new T.Mesh(sphere, shader(surfaceVertex, atmosphereFragment, {
      ...surfaceUniforms, uStrength: uniform(.29),
    }, { side: T.BackSide, transparent: true, blending: T.AdditiveBlending, depthWrite: false }));
    aura.scale.setScalar(1.055);
    let ring;
    if (rings) {
      ring = new T.Mesh(new T.RingGeometry(1.16, 1.75, 96, 7), shader(ringVertex, ringsFragment, {
        uTint: uniforms.uTint, uOpacity: opacity,
      }, { side: T.DoubleSide, transparent: true, depthWrite: false }));
      ring.rotation.x = -Math.PI / 2;
      ring.renderOrder = 4;
      spin.add(ring);
    }
    spin.add(surface, aura, cloud);
    return { kind: "body", id: body.id, sector, anchor, grab, spin, spinBase, ring, cloud, uniforms, count, opacity,
      radius, size: radius, i, turn: turnState(), screen: {}, hover: 0 };
  });
  return { kind: "galaxy", id: sector.id, sector, index, anchor, plane, pivot, disk,
    radius: galaxyRadius, size: galaxyRadius, bodies, layout, core, coreOpacity, whorl, track, previewFade, orbits,
    turn: turnState(), detail: 0, visibility: 1, screen: {} };
}

const flightDuration = (from, to) => from.body || to.body ? 560 : 500;
const easing = t => 1 - (1 - t) ** 3 * (1 + 1.4 * t);
const blendOver = (dt, seconds) => 1 - Math.exp(-dt / seconds);

export function createUniverse(canvas, gl, options) {
  const { compact, measureHome, onFrame, onFlightStart, onFlightEnd, onIntroEnd } = options;
  const renderer = new T.WebGLRenderer({ canvas, context: gl, antialias: false, alpha: false, powerPreference: "high-performance" });
  renderer.autoClear = false;
  const scene = new T.Scene();
  scene.matrixWorldAutoUpdate = false;
  const camera = new T.PerspectiveCamera(homeFov, 1, .10, 450);
  const sphere = new T.SphereGeometry(1, 32, 24);
  const corePlane = new T.PlaneGeometry(5.1, 5.1);
  const whorlPlane = new T.PlaneGeometry(galaxyRadius * 3.04, galaxyRadius * 3.04);
  const state = { compact, dpr: uniform(1), texture: uniform(null), viewport: uniform(new T.Vector2()) };
  const globe = createGlobePass(gl, compact);
  const earth = { kind: "earth", id: "earth", anchor: new T.Group(), size: 1, turn: turnState(), screen: {} };
  scene.add(earth.anchor);
  const galaxies = sectors.map((sector, i) => addGalaxy(scene, sphere, corePlane, whorlPlane, layouts[i], sector, i, state));
  const bodies = galaxies.flatMap(galaxy => galaxy.bodies);
  const objects = [earth, ...galaxies, ...bodies];
  const anchors = new Map(objects.map(item => [item.id, item]));
  const homePosition = v(0, 0, 34);
  const homeMeasure = { earth: v(), earthSize: 1, title: emptyTitle };
  const world = v(), local = v(), projection = v(), focus = v(), position = homePosition.clone();
  const axis = v(), inverse = new T.Quaternion(), deltaRotation = new T.Quaternion();
  const discCenter = v(), direction = v(), startPoint = v(), endPoint = v();
  const discPlane = new T.Plane(), pointerRay = new T.Ray();
  const spinRotation = new T.Quaternion(), earthOrientation = new T.Quaternion();
  const earthBase = new T.Quaternion().setFromEuler(new T.Euler(degToRad(21), -degToRad(106), 0, "XYZ"));
  const curve = new T.CubicBezierCurve3();
  const pose = { position: v(), focus: v(), fov: homeFov };
  let width, height, portrait, headerBottom, footerTop;
  let route, flight, frame, lastTime;
  let globeAwake, moving = true, reduced = false, disposed = false, fov = homeFov;
  let introStart, activeGalaxy, selectedBody, halo = 1, density = 1, pointer, hot, inertia;
  let hasFirstFrame = false;

  new T.TextureLoader().load(new URL("./celestial/whorl.webp", import.meta.url).href, texture => {
    if (disposed) { texture.dispose(); return; }
    state.texture.value = texture;
    request();
  }, undefined, error => console.warn("The decorative galaxy spiral did not load.", error));

  function resize() {
    const nextWidth = Math.max(1, canvas.clientWidth || innerWidth);
    const nextHeight = Math.max(1, canvas.clientHeight || innerHeight);
    if (nextWidth !== width || nextHeight !== height) {
      width = nextWidth;
      height = nextHeight;
      portrait = width < 720 || width / height < .94;
      state.dpr.value = Math.min(devicePixelRatio || 1, portrait || compact ? 1.4 : 1.55);
      state.viewport.value.set(width, height);
      renderer.setPixelRatio(state.dpr.value);
      renderer.setSize(width, height, false);
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
      for (const { plane, layout } of galaxies) {
        plane.rotation.set(degToRad(layout.incline), 0, degToRad(layout.azimuth - (portrait ? 78 : 0)), "ZXY");
      }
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
    headerBottom = home.headerBottom;
    footerTop = home.footerTop;
    homeMeasure.earthSize = home.earth.r * alignHome(home.earth, 0, homeMeasure.earth);
    homeMeasure.title = home.title;
    for (const galaxy of galaxies) {
      const box = home.galaxies[galaxy.index];
      const scale = alignHome(box, [-23, -29, -26][galaxy.index], galaxy.anchor.position);
      galaxy.anchor.scale.setScalar(Math.max(.01, box.r * scale / galaxyRadius));
      galaxy.size = box.r * scale;
    }
  }

  function rotate(object, horizontal, vertical) {
    const { turn } = object;
    if (object.kind === "galaxy") {
      turn.rotation.multiply(deltaRotation.setFromAxisAngle(discNormal, horizontal)).normalize();
      return;
    }
    const angle = Math.hypot(horizontal, vertical);
    if (!angle) return;
    axis.set(vertical / angle, horizontal / angle, 0);
    if (object !== earth) {
      // Earth is rendered in screen space; Three.js planets need the same axes in parent space.
      object.grab.parent.getWorldQuaternion(inverse).invert();
      axis.applyQuaternion(camera.quaternion).applyQuaternion(inverse);
    }
    turn.rotation.premultiply(deltaRotation.setFromAxisAngle(axis, angle)).normalize();
  }

  function restorePole(object) {
    // Galaxy yaw is restricted to the local disc normal, so its tilt never needs restoring.
    if (object.kind === "galaxy") return;
    const { turn } = object;
    if (reduced || turn.rotation.angleTo(rest) < .001) {
      turn.rotation.identity();
      turn.resetElapsed = undefined;
    } else {
      turn.resetFrom.copy(turn.rotation);
      turn.resetElapsed = 0;
    }
  }

  function advanceTurn(object, dt, speed = 1) {
    const { turn } = object;
    const coasting = turn.vx !== 0 || turn.vy !== 0;
    if (!turn.held && coasting && dt) {
      const time = object.kind === "galaxy" ? .19 : decayTime;
      const decay = Math.exp(-dt / time);
      rotate(object, turn.vx * time * (1 - decay), turn.vy * time * (1 - decay));
      turn.vx *= decay;
      turn.vy *= decay;
      if (Math.hypot(turn.vx, turn.vy) < .035) {
        turn.vx = turn.vy = 0;
        restorePole(object);
      } else inertia = true;
    }
    if (turn.resetElapsed !== undefined) {
      turn.resetElapsed += dt;
      const reset = smoothstep(turn.resetElapsed, 0, resetDuration);
      turn.rotation.slerpQuaternions(turn.resetFrom, rest, reset);
      if (reset === 1) turn.resetElapsed = undefined;
      else inertia = true;
    }
    if (turn.held || (coasting && (object.kind !== "galaxy" || Math.abs(turn.vx) > .20))) turn.blend = 0;
    else if (moving) {
      turn.blend += (1 - turn.blend) * blendOver(dt, .28);
      turn.phase += dt * turn.blend * speed;
    }
  }

  function layoutObjects(t, p, dt, reveal) {
    inertia = false;
    advanceTurn(earth, dt);
    earthOrientation.copy(earth.turn.rotation).multiply(earthBase)
      .multiply(spinRotation.setFromAxisAngle(localY, -earth.turn.phase * tau / 100));
    for (const galaxy of galaxies) {
      const { turn, layout } = galaxy;
      const active = activeGalaxy === galaxy;
      const home = !activeGalaxy;
      const detail = flight ? lerp(flight.detail[galaxy.index], Number(active), p) : Number(active);
      const visibility = flight ? lerp(flight.visibility[galaxy.index], Number(home || active), p) : Number(home || active);
      galaxy.detail = detail;
      galaxy.visibility = visibility;
      galaxy.anchor.visible = visibility > .002;
      if (!galaxy.anchor.visible) {
        for (const body of galaxy.bodies) if (body.turn.vx || body.turn.vy || body.turn.resetElapsed !== undefined) {
          advanceTurn(body, dt, 0);
        }
        continue;
      }
      const over = hot?.sector === galaxy.sector || pointer?.label === galaxy.id;
      advanceTurn(galaxy, dt, over ? .10 : home ? 1 : .22);
      const phase = turn.phase * layout.speed;
      galaxy.pivot.quaternion.copy(turn.rotation);
      inverse.copy(galaxy.plane.quaternion).multiply(turn.rotation).invert();
      galaxy.disk.rotation.z = phase * (portrait ? .38 : .51) + detail * .09;
      galaxy.previewFade.value = (1 - detail) * visibility * reveal;
      galaxy.whorl.visible = !!state.texture.value && galaxy.previewFade.value > .005;
      galaxy.track.visible = galaxy.previewFade.value > .005;
      galaxy.track.material.opacity = galaxy.previewFade.value * .29;
      const showFormation = 1 - (selectedBody && active ? (flight ? smoothstep(t, 0, .35) : 1) : 0);
      galaxy.coreOpacity.value = visibility * lerp(.28, portrait ? .44 : .80, detail) * reveal * showFormation;
      galaxy.core.visible = galaxy.coreOpacity.value > .005;
      for (const [i, orbit] of galaxy.orbits.entries()) {
        orbit.material.opacity = visibility * detail * (i === 2 ? .28 : .18) * showFormation;
        orbit.visible = orbit.material.opacity > .004;
      }
      for (const body of galaxy.bodies) {
        const [radius, angle, previewRadius] = formation[body.i];
        const orbitRadius = radius * lerp(.45, 1, detail);
        const theta = angle + phase;
        body.anchor.position.set(orbitRadius * Math.cos(theta), orbitRadius * Math.sin(theta), 0);
        // Orbit the disc without precessing a planet's own spin axis.
        body.anchor.quaternion.copy(inverse);
        if (flight && body === selectedBody && flight.fromBody) {
          body.anchor.position.lerp(flight.startingBody, 1 - p);
        }
        const isSelected = selectedBody === body;
        const restingRadius = lerp(previewRadius * galaxyRadius, body.radius * (portrait && !isSelected ? .74 : 1), detail);
        const radiusNow = isSelected && flight?.fromBody ? lerp(flight.startingSize, restingRadius, p) : restingRadius;
        body.size = radiusNow * galaxy.anchor.scale.x;
        body.grab.scale.setScalar(radiusNow);
        advanceTurn(body, dt, home && over ? .13 : 1);
        body.grab.quaternion.copy(body.turn.rotation);
        body.spin.quaternion.copy(body.spinBase)
          .multiply(spinRotation.setFromAxisAngle(localY, body.turn.phase * (.30 + body.i * .10)));
        body.opacity.value = visibility * lerp(.98 * reveal, 1, detail);
        if (flight?.fromBody && !selectedBody && active && body !== flight.fromBody) body.opacity.value *= smoothstep(t, .35, .84);
        if (selectedBody && active && !isSelected) {
          const out = flight ? (flight.fromBody ? 1 - smoothstep(t, 0, .24) : 1 - smoothstep(t, .01, .37)) : 0;
          const arrive = flight ? smoothstep(t, .79, 1) : 1;
          body.opacity.value *= t > .72 ? arrive * .72 : out;
        }
        if (isSelected && flight?.fromBody) body.opacity.value *= lerp(.72, 1, p);
        body.anchor.visible = body.opacity.value > .008;
      }
    }
    scene.updateMatrixWorld(true);
  }

  function targetPose() {
    if (!activeGalaxy) {
      pose.position.copy(homePosition);
      pose.focus.set(0, 0, 0);
      pose.fov = homeFov;
    } else if (!selectedBody) {
      const center = activeGalaxy.anchor.position;
      const scale = activeGalaxy.anchor.scale.x;
      const usable = Math.max(180, footerTop - headerBottom);
      const pixelsPerUnit = portrait ? Math.min(usable / 11.6, width / 7.1) : Math.min(height / 12.6, width / 13.4);
      const centerY = portrait ? headerBottom + usable * .46 : height * .465;
      const y = (centerY - height * .5) * scale / pixelsPerUnit;
      pose.focus.copy(center).add(local.set(portrait ? 0 : .04 * scale, y, 0));
      pose.fov = 46;
      pose.position.copy(pose.focus).z += height * scale / (2 * Math.tan(degToRad(pose.fov) / 2) * pixelsPerUnit);
    } else {
      const pixels = bodyViewRadius();
      const centerY = headerBottom + (footerTop - headerBottom) * (portrait ? .32 : .40);
      selectedBody.anchor.getWorldPosition(pose.focus);
      pose.focus.y += (centerY - height * .5) * selectedBody.size / pixels;
      pose.fov = 44;
      pose.position.copy(pose.focus).z += height * selectedBody.size / (2 * Math.tan(degToRad(pose.fov) / 2) * pixels);
    }
    return pose;
  }

  function bodyViewRadius() {
    const usable = Math.max(150, footerTop - headerBottom);
    return portrait ? Math.min(usable * .158, width * .235, 113) : Math.min(usable * .16, width * .15, 145);
  }

  function atScreen(x, y, depth, out) {
    const perPixel = 2 * Math.tan(degToRad(camera.fov) / 2) * depth / height;
    return out.set((x - width / 2) * perPixel, (height / 2 - y) * perPixel, -depth)
      .applyQuaternion(camera.quaternion).add(camera.position);
  }

  function updateLandmarks(t, p, dt) {
    const earthOpacity = activeGalaxy ? (selectedBody ? .36 : .42) : 1;
    const earthDensity = activeGalaxy ? .10 : 1;
    density = flight ? lerp(flight.density, earthDensity, p) : earthDensity;
    halo = flight ? lerp(flight.halo, earthOpacity, p) : earthOpacity;
    const r = portrait ? clamp(width * .059, 18, 27) : clamp(width * .030, 25, 43);
    const depth = 72;
    const x = portrait ? width - r - 25 : width - Math.max(r + 42, width * .115);
    const y = headerBottom + r + (portrait ? 29 : 38);
    const wantedSize = activeGalaxy ? r * 2 * Math.tan(degToRad(camera.fov) / 2) * depth / height : homeMeasure.earthSize;
    const target = activeGalaxy ? atScreen(x, y, depth, world) : homeMeasure.earth;
    earth.anchor.position.copy(flight ? local.copy(flight.earth).lerp(target, p) : target);
    earth.anchor.updateMatrixWorld(true);
    earth.size = flight ? lerp(flight.earthSize, wantedSize, p) : wantedSize;
    cacheProjection(earth);

    if (selectedBody && t > .72) {
      const siblings = activeGalaxy.bodies;
      const i = selectedBody.i;
      const neighborY = headerBottom + (footerTop - headerBottom) * (portrait ? .22 : .53);
      for (const step of [-1, 1]) {
        const neighbor = siblings[(i + step + siblings.length) % siblings.length];
        const r = portrait ? clamp(width * .055, 15, 23) : clamp(width * .034, 30, 49);
        const x = width * .5 + step * (portrait ? width * .365 : Math.min(width * .31, 430));
        const depth = 22;
        atScreen(x, neighborY, depth, world);
        neighbor.anchor.position.copy(neighbor.anchor.parent.worldToLocal(world));
        neighbor.size = r * 2 * Math.tan(degToRad(camera.fov) / 2) * depth / height;
        neighbor.grab.scale.setScalar(neighbor.size / activeGalaxy.anchor.scale.x);
        neighbor.anchor.updateMatrixWorld(true);
      }
    }
    for (const galaxy of galaxies) {
      cacheProjection(galaxy);
      for (const body of galaxy.bodies) {
        const point = cacheProjection(body);
        body.uniforms.uRadius.value = Math.max(1, point.r);
        const budget = clamp(point.r * point.r * .36, 32, body.count * 1.22);
        body.uniforms.uBudget.value = budget;
        body.cloud.geometry.instanceCount = Math.min(body.count, Math.ceil(budget * 1.15));
      }
    }
    hot = pointer && !flight && !pointer.label ? pick(pointer.x, pointer.y) : pointer?.label ? anchors.get(pointer.label) : undefined;
    for (const body of bodies) {
      const strength = hot === body && !pointer?.dragging && !reduced && !flight ? 1 : 0;
      body.hover = reduced ? 0 : lerp(body.hover, strength, blendOver(dt || .016, .07));
      if (strength) body.uniforms.uPointer.value.set(pointer.x, pointer.y, body.hover);
      else body.uniforms.uPointer.value.z = body.hover;
      globeAwake ||= Math.abs(strength - body.hover) > .005;
    }
  }

  function cacheProjection(item) {
    const out = item.screen;
    world.setFromMatrixPosition(item.anchor.matrixWorld);
    local.copy(world).applyMatrix4(camera.matrixWorldInverse);
    projection.copy(world).project(camera);
    out.x = (projection.x * .5 + .5) * width;
    out.y = (.5 - projection.y * .5) * height;
    const depth = Math.max(.1, -local.z);
    item.viewDepth = depth;
    out.r = height * item.size / (2 * Math.tan(degToRad(camera.fov) / 2) * depth);
    // At the front surface, the same turn travels farther than at the center plane.
    item.grabRadius = out.r / (item === earth ? 1 : Math.max(.5, 1 - item.size / depth));
    out.visible = local.z < -.1 && out.x > -out.r && out.x < width + out.r && out.y > -out.r && out.y < height + out.r &&
      item.anchor.visible && (item.kind !== "body" || galaxies[sectors.indexOf(item.sector)].anchor.visible);
    return out;
  }

  function project(id, out) {
    return Object.assign(out, anchors.get(id).screen);
  }

  function draw(now) {
    frame = undefined;
    const dt = lastTime === undefined ? 0 : Math.min(.05, (now - lastTime) * .001);
    lastTime = now;
    if (introStart === null) introStart = now;
    const intro = introStart === undefined ? 1 : clamp((now - introStart) / introDuration, 0, 1);
    if (intro === 1 && introStart !== undefined) skipIntro();
    const t = flight ? clamp((now - flight.start) / flight.duration, 0, 1) : 1;
    const p = easing(t);
    layoutObjects(t, p, dt, smoothstep(intro, .11, .77));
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
      fov = lerp(flight.fov, target.fov, p) + arc * 2;
      roll = Math.sin(t * tau) * flight.bank * .035;
    } else {
      position.copy(target.position);
      focus.copy(target.focus);
      fov = target.fov;
      flight = undefined;
    }
    camera.position.copy(position);
    camera.lookAt(focus);
    if (roll) camera.rotateZ(roll);
    if (camera.fov !== fov) {
      camera.fov = fov;
      camera.updateProjectionMatrix();
    }
    camera.updateMatrixWorld(true);
    globeAwake = false;
    updateLandmarks(t, p, dt);
    renderer.resetState();
    globeAwake = globe.render({
      dt: dt ? dt * 1000 : 16, ...earth.screen, orientation: earthOrientation,
      fade: earth.screen.visible ? halo : 0, density, intro, playing: moving,
      reduced, pointer: flight || pointer?.label ? undefined : pointer,
      title: (flight || activeGalaxy) ? emptyTitle : homeMeasure.title,
      quality: !flight && !activeGalaxy,
    }) || globeAwake;
    renderer.resetState();
    renderer.render(scene, camera);
    onFrame(project, width, height, Boolean(flight), t > .72, hot?.id, hasFirstFrame);
    hasFirstFrame = true;
    if (landed) onFlightEnd();
    if (moving || flight || inertia || globeAwake || intro < 1) request();
    else lastTime = undefined;
  }

  function request() {
    if (!disposed && !document.hidden && route && frame === undefined) frame = requestAnimationFrame(draw);
  }

  function setRoute(next, animate = true) {
    const previous = route, fromBody = selectedBody;
    route = next;
    activeGalaxy = galaxies.find(galaxy => galaxy.sector === next.sector);
    selectedBody = next.body && anchors.get(next.body.id);
    if (!previous || !next.sector) layoutHome();
    if (previous && animate && !reduced) {
      skipIntro();
      const { position: end } = targetPose();
      const distance = position.distanceTo(end);
      const side = Math.sign(end.x - position.x || end.y - position.y || 1);
      const localFlight = previous.sector && previous.sector === next.sector;
      const lift = Math.min(localFlight ? 1.65 : 5.4, distance * .12);
      flight = {
        position: position.clone(), focus: focus.clone(), fov, halo, density,
        earth: earth.anchor.position.clone(), earthSize: earth.size,
        detail: galaxies.map(galaxy => galaxy.detail),
        visibility: galaxies.map(galaxy => galaxy.visibility),
        fromBody: localFlight ? fromBody : undefined, startingBody: selectedBody?.anchor.position.clone(),
        startingSize: selectedBody?.grab.scale.x,
        departure: v(-side * lift * .40, lift * .35, lift * .45),
        approach: v(side * lift * .20, lift, lift * .35),
        bank: side, start: performance.now(), duration: flightDuration(previous, next),
      };
      onFlightStart(flight.duration);
    } else {
      flight = undefined;
      onFlightEnd();
    }
    request();
  }

  function startIntro() {
    if (!reduced) {
      introStart = null;
      request();
    }
  }

  function skipIntro() {
    if (introStart === undefined) return;
    introStart = undefined;
    onIntroEnd();
    request();
  }

  function setMotion(paused, preferReduced) {
    moving = !paused && !preferReduced;
    reduced = preferReduced;
    if (!moving) skipIntro();
    if (reduced) {
      for (const object of objects) {
        object.turn.vx = object.turn.vy = 0;
        if (!object.turn.held) restorePole(object);
      }
      if (flight) { flight = undefined; onFlightEnd(); }
    }
    lastTime = undefined;
    request();
  }

  function pick(x, y) {
    const contains = (item, scale = 1) => item?.screen.visible &&
      Math.hypot(x - item.screen.x, y - item.screen.y) <= item.screen.r * scale;
    if (activeGalaxy && contains(earth, 1.20)) return earth;
    const candidates = activeGalaxy ? activeGalaxy.bodies : bodies;
    let nearest;
    for (const body of candidates) {
      if (body.opacity.value > .15 && contains(body, 1.12) && (!nearest || body.viewDepth < nearest.viewDepth)) nearest = body;
    }
    if (nearest) return nearest;
    const onDisc = galaxy => {
      if (!contains(galaxy, 1.23)) return false;
      setDiscPlane(galaxy);
      const point = pointerOnDisc(x, y, endPoint);
      return point && point.length() <= galaxy.size * 1.10;
    };
    if (!activeGalaxy) {
      for (const galaxy of galaxies) if (onDisc(galaxy)) return galaxy;
      if (contains(earth)) return earth;
    } else if (!selectedBody && onDisc(activeGalaxy)) return activeGalaxy;
  }

  function setDiscPlane(galaxy) {
    discCenter.setFromMatrixPosition(galaxy.plane.matrixWorld);
    direction.copy(discNormal).transformDirection(galaxy.plane.matrixWorld);
    discPlane.setFromNormalAndCoplanarPoint(direction, discCenter);
  }

  function pointerOnDisc(x, y, out) {
    direction.set(x / width * 2 - 1, 1 - y / height * 2, .5)
      .unproject(camera).sub(camera.position).normalize();
    if (Math.abs(direction.dot(discPlane.normal)) < .035) return null;
    pointerRay.set(camera.position, direction);
    return pointerRay.intersectPlane(discPlane, out)?.sub(discCenter);
  }

  function grabObject(target) {
    const object = anchors.get(target.id);
    return object.kind === "body" && !selectedBody ? galaxies[sectors.indexOf(object.sector)] : object;
  }

  function hold(target) {
    const { turn, grabRadius } = grabObject(target);
    turn.held = true;
    turn.resetElapsed = undefined;
    turn.vx = turn.vy = 0;
    turn.blend = 0;
    turn.radius = Math.max(4, grabRadius);
  }

  function drag(target, dx, dy, start) {
    const object = grabObject(target);
    const { turn } = object;
    if (object.kind === "galaxy") {
      const { x, y, r } = object.screen;
      const ax = start.x - x, ay = start.y - y, motion = dx * dx + dy * dy;
      if (!motion) return 0;
      const closest = clamp(-(ax * dx + ay * dy) / motion, 0, 1);
      if (Math.hypot(ax + closest * dx, ay + closest * dy) < Math.max(4, r * .045)) return 0;
      setDiscPlane(object);
      if (!pointerOnDisc(start.x, start.y, startPoint) || !pointerOnDisc(start.x + dx, start.y + dy, endPoint)) return 0;
      const dot = startPoint.dot(endPoint);
      const angle = Math.atan2(startPoint.cross(endPoint).dot(discPlane.normal), dot);
      rotate(object, angle, 0);
      request();
      return angle;
    }
    const radius = turn.held ? turn.radius : Math.max(4, object.grabRadius);
    rotate(object, dx / radius, dy / radius);
    request();
    return 0;
  }

  function release(target, dx, dy, seconds, angle = 0) {
    const object = grabObject(target);
    const { turn, kind } = object;
    turn.held = false;
    if (!reduced && seconds > .009) {
      if (kind === "galaxy") turn.vx = clamp(angle / seconds, -4.6, 4.6);
      else {
        const magnitude = Math.hypot(dx, dy);
        const scale = magnitude && Math.min(3.6 / magnitude, 1 / (turn.radius * seconds));
        turn.vx = dx * scale;
        turn.vy = dy * scale;
      }
    }
    if (!turn.vx && !turn.vy) restorePole(object);
    request();
  }

  function hover(next) {
    pointer = next;
    request();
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
    setRoute, setMotion, startIntro, skipIntro, pick, hold, drag, release, hover, project, relayout: resize,
    dispose() {
      disposed = true;
      if (frame !== undefined) cancelAnimationFrame(frame);
      removeEventListener("resize", resize);
      removeEventListener("scroll", resize);
      document.removeEventListener("visibilitychange", visibility);
      globe.dispose();
      const resources = new Set([sphere, corePlane, whorlPlane, state.texture.value]);
      scene.traverse(({ geometry, material }) => { if (geometry) resources.add(geometry); if (material) resources.add(material); });
      for (const resource of resources) resource?.dispose();
      renderer.dispose();
    },
  };
}
