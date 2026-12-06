import * as T from "./vendor/three.module.min.js";
import { createGlobePass } from "./globe-gl.js?v=6";
import { sectors } from "./content.mjs?v=7";
import { atmosphereFragment, cloudFragment, cloudSurface, cloudVertex, filmFragment, filmVertex, ringVertex, ringsFragment, surfaceVertex } from "./atlas-shaders.js?v=12";
import { bodyLattice, BODY_POINT_FIELDS, LOD_RADII } from "./body-patterns.js?v=4";
import { advanceBrush, brushState } from "./dotted-globe.js?v=2";
import { coverOf, loadAlbums } from "./photo-data.js?v=4";

const tau = Math.PI * 2;
const v = (x, y, z) => new T.Vector3(x, y, z);
const localY = v(0, 1, 0), discNormal = v(0, 0, 1);
const uniform = value => ({ value });
const { clamp, lerp, degToRad, smoothstep } = T.MathUtils;
const tint = hex => v((hex >> 16) / 255, ((hex >> 8) & 255) / 255, (hex & 255) / 255);
const layouts = {
  research: { depth: -23, speed: -.18, color: 0x80f5dd, incline: 57, azimuth: -9, hue: 0, bodies: [
    [.95, 0x61d8b5], [.76, 0xa57ae7], [.88, 0xf3a175],
  ] },
  trajectory: { depth: -29, speed: .17, color: 0xa4c4ff, incline: 63, azimuth: 18, hue: 15, bodies: [
    [.85, 0x899eff, true], [.91, 0x73c1ec], [.73, 0xf6cc83],
  ] },
  "beyond-research": { depth: -26, speed: -.16, color: 0xe2acf5, incline: 59, azimuth: -22, hue: 72, bodies: [
    [.84, 0xee95d5], [.95, 0xa48af5], [.71, 0xf0a450, true],
  ] },
  "agent-lab": { depth: -27, speed: .16, color: 0xf6be7b, incline: 61, azimuth: 12, hue: 0, tintWhorl: .86, bodies: [
    [.94, 0xffc06c], [.83, 0xf98066], [.88, 0xffde9c, true],
  ] },
};
const formation = [[3.48, Math.PI + .20, .165], [2.28, 1.38, .102], [4.42, -.28, .136]];
const galaxyRadius = 4.65;
const wheelRadius = 1.23;
const wheelStep = tau / 3;
const wheelDuration = 600;
const heroSpinRate = .42;
const atmosphereScale = 1.14;
const homeFov = 42;
const introDuration = 1120;
const decayTime = .245;
const resetDuration = .20;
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
  uniform float uHue, uOpacity, uTintMix;
  uniform vec3 uTint;
  void main() {
    vec4 texel = texture2D(uMap, vUV);
    float c = cos(uHue), s = sin(uHue);
    vec3 rgb = texel.rgb;
    rgb = vec3(
      dot(rgb, vec3(.213 + .787*c - .213*s, .715 - .715*c - .715*s, .072 - .072*c + .928*s)),
      dot(rgb, vec3(.213 - .213*c + .143*s, .715 + .285*c + .140*s, .072 - .072*c - .283*s)),
      dot(rgb, vec3(.213 - .213*c - .787*s, .715 - .715*c + .715*s, .072 + .928*c + .072*s))
    );
    if (uTintMix > 0.) {
      vec3 warm = mix(uTint, vec3(1.), smoothstep(.18, .8, dot(rgb, vec3(.213, .715, .072)))) * max(max(rgb.r, rgb.g), rgb.b);
      rgb = mix(rgb, warm, uTintMix);
    }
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

function pointCloud(data, uniforms) {
  const geometry = new T.InstancedBufferGeometry();
  geometry.setIndex([0, 1, 2, 0, 2, 3]);
  geometry.setAttribute("position", new T.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3));
  const lattice = new T.InstancedInterleavedBuffer(data, BODY_POINT_FIELDS);
  geometry.setAttribute("center", new T.InterleavedBufferAttribute(lattice, 3, 0));
  geometry.setAttribute("info", new T.InterleavedBufferAttribute(lattice, 4, 3));
  geometry.setAttribute("tier", new T.InterleavedBufferAttribute(lattice, 1, 7));
  const material = shader(cloudVertex, cloudFragment, uniforms, {
    transparent: true, depthWrite: false, blending: T.AdditiveBlending,
  });
  material.name = "Luminous point cloud";
  return new T.Mesh(geometry, material);
}

const filmPlane = new T.PlaneGeometry(1, 1, 216, 6);
const filmWidth = .22;
// Two ribbons hugging the planet on tilted orbital planes, scrolling in opposite directions.
const filmRolls = [
  { radius: 1.22, tilt: 18, lean: .62, wobble: 10, phase: 0, speed: .22, dir: 1, offset: 0, seed: .4 },
  { radius: 1.32, tilt: -24, lean: .68, wobble: 12, phase: Math.PI, speed: .18, dir: -1, offset: 4, seed: 2.1 },
].map(roll => ({ ...roll, count: Math.round(tau * roll.radius / .27) }));

function addFilm(grab, opacity) {
  const holder = new T.Group();
  grab.add(holder);
  const map = uniform(null), hasMap = uniform(0);
  const rolls = filmRolls.map(roll => {
    const uniforms = {
      uTime: uniform(0), uRadius: uniform(roll.radius), uWidth: uniform(filmWidth), uPhase: uniform(roll.seed),
      uMap: map, uHasMap: hasMap, uOpacity: opacity, uScroll: uniform(roll.seed * 5), uCount: uniform(roll.count),
      uOffset: uniform(roll.offset), uGlint: uniform(0), uLength: uniform(tau * roll.radius),
    };
    const mesh = new T.Mesh(filmPlane, shader(filmVertex, filmFragment, uniforms,
      { side: T.DoubleSide, transparent: true, depthWrite: false }));
    mesh.frustumCulled = false;
    mesh.renderOrder = 4;
    holder.add(mesh);
    return { ...roll, mesh, uniforms, scroll: roll.seed * 5 };
  });
  return { holder, rolls, map, hasMap, time: 0, speed: 1 };
}

function addGalaxy(scene, sphere, corePlane, whorlPlane, layout, sector, index, state) {
  const anchor = new T.Group(), plane = new T.Group(), disk = new T.Group(), wheel = new T.Group();
  scene.add(anchor);
  anchor.add(plane);
  plane.add(disk, wheel);
  const previewFade = uniform(1);
  const whorl = new T.Mesh(whorlPlane, shader(artVertex, whorlFragment, {
    uMap: state.texture, uHue: uniform(degToRad(layout.hue)), uOpacity: previewFade,
    uTint: uniform(tint(layout.color)), uTintMix: uniform(layout.tintWhorl ?? 0),
  }, { transparent: true, depthWrite: false, side: T.DoubleSide }));
  whorl.position.z = -.04;
  whorl.renderOrder = -3;
  const track = orbit(layout.color, galaxyRadius * 1.05, .29, true);
  track.renderOrder = -2;
  const wheelTrack = orbit(layout.color, wheelRadius, .4, true);
  wheelTrack.renderOrder = -2;
  wheel.add(wheelTrack);
  const coreOpacity = uniform(0);
  const core = new T.Mesh(corePlane, shader(artVertex, coreFragment, {
    uTint: uniform(tint(layout.color)), uOpacity: coreOpacity,
  }, { transparent: true, depthWrite: false, side: T.DoubleSide, blending: T.AdditiveBlending }));
  core.renderOrder = 3;
  const orbits = formation.map(([radius]) => orbit(layout.color, radius, 0, true));
  disk.add(whorl, track, core, ...orbits);
  const bodies = sector.bodies.map((body, i) => {
    const [radius, color, rings] = layout.bodies[i];
    const anchor = new T.Group(), grab = new T.Group(), spin = new T.Group();
    const spinBase = new T.Quaternion().setFromEuler(new T.Euler(rings ? .64 : .14 + i * .22,
      (i + 1) * .64, -.29 + i * .19, "ZXY"));
    wheel.add(anchor);
    anchor.add(grab);
    grab.add(spin);
    const opacity = uniform(1);
    const surfaceUniforms = { uTint: uniform(tint(color)), uEmphasis: opacity, uWarm: uniform(body.id === "photography" ? 1 : 0) };
    const cloudUniforms = { ...surfaceUniforms, uViewport: state.viewport, uIntro: state.intro,
      uSeed: uniform((index * 3 + i + 1) * .1031), uRadius: uniform(1), uPointer: uniform(v(-1e4, -1e4, 0)) };
    const { data, ends } = bodyLattice(body.id, state.compact);
    const cloud = pointCloud(data, cloudUniforms);
    cloud.quaternion.copy(spinBase).invert();
    cloud.renderOrder = 2;
    // Keep the sphere in the depth-writing pass so the rear arc of each ring stays hidden.
    const surface = new T.Mesh(sphere, shader(surfaceVertex, cloudSurface, surfaceUniforms, {
      blending: T.CustomBlending, blendSrc: T.OneFactor, blendDst: T.OneMinusSrcAlphaFactor, depthWrite: true,
    }));
    const aura = new T.Mesh(sphere, shader(surfaceVertex, atmosphereFragment, {
      ...surfaceUniforms, uShellScale: uniform(atmosphereScale),
    }, { side: T.BackSide, transparent: true, blending: T.AdditiveBlending, depthWrite: false }));
    aura.scale.setScalar(atmosphereScale);
    let ring, film;
    if (body.id === "photography") film = addFilm(grab, opacity);
    else if (rings) {
      ring = new T.Mesh(new T.RingGeometry(1.16, 1.75, 96, 7), shader(ringVertex, ringsFragment, {
        uTint: surfaceUniforms.uTint, uOpacity: opacity,
      }, { side: T.DoubleSide, transparent: true, depthWrite: false }));
      ring.rotation.x = -Math.PI / 2;
      ring.renderOrder = 4;
      spin.add(ring);
    }
    spin.add(surface, aura, cloud);
    return { kind: "body", id: body.id, sector, anchor, grab, spin, spinBase, ring, film, surface, aura, cloud, cloudUniforms,
      ends, opacity, brush: brushState(),
      radius, size: radius, i, turn: turnState(), screen: {} };
  });
  return { kind: "galaxy", id: sector.id, sector, index, anchor, plane, disk, wheel, wheelTrack,
    size: galaxyRadius, bodies, layout, core, coreOpacity, whorl, track, previewFade, orbits,
    phase: 0, detail: 0, bodyView: 0, wheelAngle: 0, visibility: 1, screen: {} };
}

const flightDuration = (from, to) => from.body || to.body ? 560 : 500;
const easing = t => 1 - (1 - t) ** 3 * (1 + 1.4 * t);
const blendOver = (dt, seconds) => 1 - Math.exp(-dt / seconds);
const angleDelta = (from, to) => Math.atan2(Math.sin(to - from), Math.cos(to - from));

export function createUniverse(canvas, gl, options) {
  const { compact, measureHome, onFrame, onFlightStart, onFlightEnd, onIntroStart, onIntroEnd } = options;
  const renderer = new T.WebGLRenderer({ canvas, context: gl, antialias: false, alpha: false, powerPreference: "high-performance" });
  renderer.autoClear = false;
  const scene = new T.Scene();
  scene.matrixWorldAutoUpdate = false;
  const camera = new T.PerspectiveCamera(homeFov, 1, .10, 450);
  const sphere = new T.SphereGeometry(1, 48, 32);
  const corePlane = new T.PlaneGeometry(5.1, 5.1);
  const whorlPlane = new T.PlaneGeometry(galaxyRadius * 3.04, galaxyRadius * 3.04);
  const state = { dpr: uniform(1), viewport: uniform(new T.Vector2()), texture: uniform(null), intro: uniform(1), compact };
  const globe = createGlobePass(gl, compact);
  const earth = { kind: "earth", id: "earth", anchor: new T.Group(), size: 1, turn: turnState(), screen: {} };
  scene.add(earth.anchor);
  const galaxies = sectors.map((sector, i) => addGalaxy(scene, sphere, corePlane, whorlPlane, layouts[sector.id], sector, i, state));
  const bodies = galaxies.flatMap(galaxy => galaxy.bodies);
  const objects = [earth, ...galaxies, ...bodies];
  const turnable = [earth, ...bodies];
  const anchors = new Map(objects.map(item => [item.id, item]));
  const homePosition = v(0, 0, 34);
  const homeMeasure = { earth: v(), earthSize: 1, title: emptyTitle };
  const world = v(), local = v(), projection = v(), focus = v(), position = homePosition.clone();
  const axis = v(), inverseDragParent = new T.Quaternion(), deltaRotation = new T.Quaternion();
  const orbitCompensation = new T.Quaternion();
  const discCenter = v(), direction = v(), endPoint = v();
  const discPlane = new T.Plane(), pointerRay = new T.Ray();
  const spinRotation = new T.Quaternion(), earthOrientation = new T.Quaternion();
  const earthBase = new T.Quaternion().setFromEuler(new T.Euler(degToRad(21), -degToRad(106), 0, "XYZ"));
  const curve = new T.CubicBezierCurve3();
  const pose = { position: v(), focus: v(), fov: homeFov };
  let width, height, portrait, headerBottom, footerTop, bodyStageBottom, bodySplit;
  let route, flight, bodySwitch, frame, lastTime;
  let globeAwake, moving = true, reduced = false, disposed = false, fov = homeFov;
  let introStart, introPrimed, activeGalaxy, selectedBody, halo = 1, density = 1, pointer, hot, inertia;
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
      portrait = width <= 719 || width / height <= .94;
      state.viewport.value.set(width, height);
      state.dpr.value = Math.min(devicePixelRatio || 1, portrait || compact ? 1.4 : 1.55);
      renderer.setPixelRatio(state.dpr.value);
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
    headerBottom = home.headerBottom;
    footerTop = home.footerTop;
    bodyStageBottom = home.bodyStageBottom;
    bodySplit = home.bodySplit;
    homeMeasure.earthSize = home.earth.r * alignHome(home.earth, 0, homeMeasure.earth);
    homeMeasure.title = home.title;
    for (const galaxy of galaxies) {
      const box = home.galaxies[galaxy.index];
      const scale = alignHome(box, galaxy.layout.depth, galaxy.anchor.position);
      galaxy.anchor.scale.setScalar(Math.max(.01, box.r * scale / galaxyRadius));
      galaxy.size = box.r * scale;
    }
  }

  function rotate(object, horizontal, vertical) {
    const { turn } = object;
    const angle = Math.hypot(horizontal, vertical);
    if (!angle) return;
    axis.set(vertical / angle, horizontal / angle, 0);
    if (object !== earth) {
      // Earth is rendered in screen space; Three.js planets need the same axes in parent space.
      object.grab.parent.getWorldQuaternion(inverseDragParent).invert();
      axis.applyQuaternion(camera.quaternion).applyQuaternion(inverseDragParent);
    }
    turn.rotation.premultiply(deltaRotation.setFromAxisAngle(axis, angle)).normalize();
  }

  function restorePole(object) {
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
    if (!turn.held && coasting) {
      const time = decayTime;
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
      const progress = Math.min(1, turn.resetElapsed / resetDuration);
      if (progress === 1) {
        turn.rotation.identity();
        turn.resetElapsed = undefined;
      } else {
        turn.rotation.slerpQuaternions(turn.resetFrom, rest, 1 - (1 - progress) ** 3);
        inertia = true;
      }
    }
    if (turn.held || coasting) turn.blend = 0;
    else if (moving) {
      turn.blend += (1 - turn.blend) * blendOver(dt, .28);
      turn.phase += dt * turn.blend * speed;
    }
  }

  function advanceFilm(film, body, formed, dt) {
    // Keep the rolls on the screen-aligned orbit planes while the planet is dragged.
    film.holder.quaternion.copy(body.grab.quaternion).invert();
    film.holder.visible = formed;
    const live = moving && formed && body.screen.visible !== false;
    if (live) {
      film.speed += ((hot === body ? 2.4 : 1) - film.speed) * blendOver(dt, .6);
      film.time += dt;
    }
    for (const roll of film.rolls) {
      if (live) roll.scroll += roll.dir * roll.speed * film.speed * dt;
      const wobble = degToRad(1.5) * Math.sin(tau * film.time / roll.wobble + roll.phase);
      roll.mesh.rotation.set(roll.lean + wobble * .6, 0, degToRad(roll.tilt) + wobble);
      roll.uniforms.uTime.value = film.time;
      roll.uniforms.uScroll.value = roll.scroll;
      roll.uniforms.uGlint.value = film.time * .16 * roll.dir + roll.seed;
    }
  }

  let filmRequested = false;
  async function loadFilmTextures() {
    if (filmRequested) return;
    filmRequested = true;
    try {
      const albums = (await loadAlbums()).filter(album => album.photos.length);
      const picks = [];
      for (let round = 0; round < 8 && picks.length < 8; round++) {
        for (const album of albums) {
          const photo = round === 0 ? coverOf(album) : album.photos[round];
          if (photo && picks.length < 8) picks.push({ album, photo });
        }
      }
      if (!picks.length || disposed) return;
      const tileW = 384, tileH = 256;
      const sheet = document.createElement("canvas");
      sheet.width = tileW * 4;
      sheet.height = tileH * 2;
      const context = sheet.getContext("2d");
      context.fillStyle = "#2a1608";
      context.fillRect(0, 0, sheet.width, sheet.height);
      await Promise.all(Array.from({ length: 8 }, (_, i) => new Promise(resolve => {
        const { album, photo } = picks[i % picks.length];
        const image = new Image();
        image.onload = () => {
          const scale = Math.max(tileW / image.naturalWidth, tileH / image.naturalHeight);
          const w = image.naturalWidth * scale, h = image.naturalHeight * scale;
          const x = (i % 4) * tileW, y = Math.floor(i / 4) * tileH;
          context.save();
          context.beginPath();
          context.rect(x, y, tileW, tileH);
          context.clip();
          context.drawImage(image, x + (tileW - w) / 2, y + (tileH - h) / 2, w, h);
          context.restore();
          resolve();
        };
        image.onerror = resolve;
        image.src = `/assets/photos/${album.id}/${photo.file}-${photo.sizes[0]}.jpg`;
      })));
      if (disposed) return;
      const texture = new T.CanvasTexture(sheet);
      texture.anisotropy = renderer.capabilities.getMaxAnisotropy();
      texture.generateMipmaps = true;
      texture.minFilter = T.LinearMipmapLinearFilter;
      for (const body of bodies) if (body.film) {
        body.film.map.value = texture;
        body.film.hasMap.value = 1;
      }
      request();
    } catch (error) {
      console.warn("The film rolls will use plain frames.", error);
    }
  }

  function layoutObjects(p, dt, reveal) {
    inertia = false;
    advanceTurn(earth, dt);
    earthOrientation.copy(earth.turn.rotation).multiply(earthBase)
      .multiply(spinRotation.setFromAxisAngle(localY, -earth.turn.phase * tau / 100));
    for (const galaxy of galaxies) {
      const { layout, plane, wheel } = galaxy;
      const active = activeGalaxy === galaxy;
      const home = !activeGalaxy;
      const detail = flight ? lerp(flight.detail[galaxy.index], Number(active), p) : Number(active);
      const visibility = flight ? lerp(flight.visibility[galaxy.index], Number(home || active), p) : Number(home || active);
      const focusView = Number(active && Boolean(selectedBody));
      const bodyView = flight ? lerp(flight.bodyViews[galaxy.index], focusView, p) : focusView;
      galaxy.detail = detail;
      galaxy.visibility = visibility;
      galaxy.bodyView = bodyView;
      galaxy.anchor.visible = visibility > .002;
      if (!galaxy.anchor.visible) {
        for (const body of galaxy.bodies) if (body.turn.vx || body.turn.vy || body.turn.resetElapsed !== undefined) {
          advanceTurn(body, dt, 0);
        }
        continue;
      }
      const over = hot?.sector === galaxy.sector || pointer?.label === galaxy.id;
      if (moving) galaxy.phase += dt * (over ? .10 : home ? 1 : .22);
      const phase = galaxy.phase * layout.speed;
      const wheelScale = portrait ? 1.25 : 1;
      plane.rotation.set(degToRad(lerp(layout.incline, portrait ? 53 : 47, bodyView)), 0,
        degToRad(lerp(layout.azimuth - (portrait ? 78 : 0), (portrait ? -11 : -2) + layout.azimuth * .26, bodyView)), "ZXY");
      wheel.rotation.z = galaxy.wheelAngle * bodyView;
      orbitCompensation.copy(plane.quaternion).multiply(wheel.quaternion).invert();
      galaxy.disk.rotation.z = phase * (portrait ? .38 : .51) + detail * .09 + wheel.rotation.z;
      galaxy.previewFade.value = (1 - detail + .78 * bodyView) * visibility * reveal;
      galaxy.whorl.visible = !!state.texture.value && galaxy.previewFade.value > .005;
      galaxy.whorl.scale.setScalar(lerp(1, .39, bodyView));
      galaxy.track.material.opacity = (1 - detail) * visibility * reveal * .29;
      galaxy.track.visible = galaxy.track.material.opacity > .004;
      galaxy.wheelTrack.material.opacity = bodyView * visibility * .53;
      galaxy.wheelTrack.visible = galaxy.wheelTrack.material.opacity > .004;
      galaxy.wheelTrack.scale.setScalar(wheelScale);
      galaxy.coreOpacity.value = visibility * lerp(.28, portrait ? .44 : .80, detail) * reveal * (1 - bodyView * .46);
      galaxy.core.scale.setScalar(lerp(1, .64, bodyView));
      galaxy.core.visible = galaxy.coreOpacity.value > .005;
      for (const [i, orbit] of galaxy.orbits.entries()) {
        orbit.material.opacity = visibility * detail * (i === 2 ? .28 : .18) * (1 - bodyView);
        orbit.visible = orbit.material.opacity > .004;
      }
      for (const body of galaxy.bodies) {
        const [radius, angle, previewRadius] = formation[body.i];
        const orbitRadius = lerp(radius * lerp(.45, 1, detail), wheelRadius * wheelScale, bodyView);
        const from = angle + phase - wheel.rotation.z;
        const theta = bodyView === 1 ? body.i * wheelStep : bodyView === 0 ? from
          : from + angleDelta(from, body.i * wheelStep) * bodyView;
        body.anchor.position.set(orbitRadius * Math.cos(theta), orbitRadius * Math.sin(theta), 0);
        // Orbit the disc without precessing a planet's own spin axis.
        body.anchor.quaternion.copy(orbitCompensation);
        const hero = smoothstep(Math.cos(body.i * wheelStep + galaxy.wheelAngle), .12, 1);
        const radiusNow = lerp(lerp(previewRadius * galaxyRadius, body.radius, detail),
          lerp((portrait ? .42 : .38) * body.radius, 1.22, hero), bodyView);
        body.size = radiusNow * galaxy.anchor.scale.x;
        body.grab.scale.setScalar(radiusNow);
        const spinRate = home && over ? .13 : lerp(1, heroSpinRate, bodyView * hero);
        advanceTurn(body, dt, spinRate);
        body.grab.quaternion.copy(body.turn.rotation);
        body.spin.quaternion.copy(body.spinBase)
          .multiply(spinRotation.setFromAxisAngle(localY, body.turn.phase * (.30 + body.i * .10)));
        body.opacity.value = visibility * lerp(.98 * reveal, 1, detail);
        body.opacity.value *= lerp(1, .79 + .21 * hero, bodyView);
        const formed = body.opacity.value > .008;
        body.anchor.visible = formed || state.intro.value < 1;
        body.surface.visible = body.aura.visible = formed;
        if (body.ring) body.ring.visible = formed;
        if (body.film) advanceFilm(body.film, body, formed, dt);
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
      const { anchor } = activeGalaxy;
      const scale = anchor.scale.x;
      const stageHeight = bodyStageBottom - headerBottom;
      const pixelsPerUnit = portrait ? Math.min(width * .140, stageHeight * .214, 96)
        : Math.min(width * .105, (footerTop - headerBottom) * .191, 148);
      const centerX = portrait ? width * .37 : bodySplit - Math.max(63, (wheelRadius + 2.12) * pixelsPerUnit);
      const centerY = portrait ? lerp(headerBottom, bodyStageBottom, .48)
        : lerp(headerBottom, footerTop, .46);
      pose.focus.copy(anchor.position).add(local.set((width * .5 - centerX) * scale / pixelsPerUnit,
        (centerY - height * .5) * scale / pixelsPerUnit, 0));
      pose.fov = 44;
      pose.position.copy(pose.focus).z += height * scale / (2 * Math.tan(degToRad(pose.fov) / 2) * pixelsPerUnit);
    }
    return pose;
  }

  function atScreen(x, y, depth, out) {
    const perPixel = 2 * Math.tan(degToRad(camera.fov) / 2) * depth / height;
    return out.set((x - width / 2) * perPixel, (height / 2 - y) * perPixel, -depth)
      .applyQuaternion(camera.quaternion).add(camera.position);
  }

  function updateLandmarks(p, dt) {
    const earthOpacity = activeGalaxy ? (selectedBody ? .36 : .42) : 1;
    const earthDensity = activeGalaxy ? .10 : 1;
    density = flight ? lerp(flight.density, earthDensity, p) : earthDensity;
    halo = flight ? lerp(flight.halo, earthOpacity, p) : earthOpacity;
    const r = portrait ? clamp(width * .059, 18, 27) : clamp(width * (selectedBody ? .022 : .030), 22, 43);
    const depth = 72;
    const x = width - (portrait ? r + 25 : selectedBody ? r + 26 : Math.max(r + 42, width * .115));
    const y = headerBottom + r + (portrait ? 20 : 22);
    const wantedSize = activeGalaxy ? r * 2 * Math.tan(degToRad(camera.fov) / 2) * depth / height : homeMeasure.earthSize;
    const target = activeGalaxy ? atScreen(x, y, depth, world) : homeMeasure.earth;
    earth.anchor.position.copy(flight ? local.copy(flight.earth).lerp(target, p) : target);
    earth.anchor.updateMatrixWorld(true);
    earth.size = flight ? lerp(flight.earthSize, wantedSize, p) : wantedSize;
    cacheProjection(earth);

    for (const galaxy of galaxies) {
      cacheProjection(galaxy);
      for (const body of galaxy.bodies) {
        const point = cacheProjection(body);
        if (!point.visible) continue;
        const tier = LOD_RADII.findLastIndex(([start]) => point.r >= start);
        body.cloudUniforms.uRadius.value = point.r;
        body.cloud.geometry.instanceCount = body.ends[tier];
      }
    }
    hot = pointer && !flight && !bodySwitch
      ? pointer.label ? anchors.get(pointer.label) : pick(pointer.x, pointer.y)
      : undefined;
    for (const body of bodies) {
      if (!body.screen.visible) continue;
      const near = state.intro.value === 1 && !reduced && hot === body && !pointer.label && !pointer.dragging;
      globeAwake = advanceBrush(body.brush, near ? pointer : undefined, dt, reduced) || globeAwake;
      const { x, y, value } = body.brush;
      body.cloudUniforms.uPointer.value.set(x, y, Math.max(0, value));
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
    if (item.kind === "body") {
      const offAxis = Math.hypot(local.x, local.y) / depth;
      const ratio = Math.min(.95, item.size * atmosphereScale / depth);
      // Farthest tangent from the projected center, along the major axis of the off-axis silhouette.
      out.haloR = out.r * atmosphereScale * (Math.sqrt(1 + offAxis ** 2 - ratio ** 2) + offAxis * ratio) / (1 - ratio ** 2);
    }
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
    if (introStart === null && introPrimed) {
      introStart = now;
      onIntroStart();
    }
    // Draw the scattered pose once before starting its clock, so first-use GPU work cannot skip its opening frames.
    const intro = introStart === undefined ? 1 : introStart === null ? 0 : clamp((now - introStart) / introDuration, 0, 1);
    state.intro.value = intro;
    if (intro === 1 && introStart !== undefined) skipIntro();
    const t = flight ? clamp((now - flight.start) / flight.duration, 0, 1) : 1;
    const p = easing(t);
    let switchLanded = false;
    if (bodySwitch) {
      const progress = clamp((now - bodySwitch.start) / wheelDuration, 0, 1);
      activeGalaxy.wheelAngle = lerp(bodySwitch.from, bodySwitch.to, smoothstep(progress, 0, 1));
      switchLanded = progress === 1;
      if (switchLanded) bodySwitch = undefined;
    }
    layoutObjects(p, dt, smoothstep(intro, .11, .77));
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
    updateLandmarks(p, dt || .016);
    renderer.resetState();
    globeAwake = globe.render({
      dt: dt ? dt * 1000 : 16, ...earth.screen, orientation: earthOrientation,
      fade: earth.screen.visible ? halo : 0, density, intro, playing: moving,
      reduced, pointer: intro < 1 || flight || bodySwitch || pointer?.label ? undefined : pointer,
      trails: earth.turn.resetElapsed === undefined,
      title: (flight || activeGalaxy) ? emptyTitle : homeMeasure.title,
      quality: !flight && !activeGalaxy,
    }) || globeAwake;
    renderer.resetState();
    renderer.render(scene, camera);
    if (introStart === null) introPrimed = true;
    onFrame(project, width, height, Boolean(flight), t > .72, hot?.id, hasFirstFrame);
    hasFirstFrame = true;
    if (landed || switchLanded) onFlightEnd();
    if (moving || flight || bodySwitch || inertia || globeAwake || intro < 1) request();
    else lastTime = undefined;
  }

  function request() {
    if (!disposed && !document.hidden && route && frame === undefined) frame = requestAnimationFrame(draw);
  }

  function setRoute(next, animate = true) {
    const previous = route;
    route = next;
    activeGalaxy = galaxies.find(galaxy => galaxy.sector === next.sector);
    selectedBody = next.body && anchors.get(next.body.id);
    if (next.sector?.id === "beyond-research") loadFilmTextures();
    if (!previous || !next.sector) layoutHome();
    const animateRoute = previous && animate && !reduced;
    const sameWheel = previous?.body && selectedBody && previous.sector === next.sector && !flight;
    if (sameWheel && animateRoute) {
      const from = activeGalaxy.wheelAngle;
      bodySwitch = { from, to: from + angleDelta(from, -selectedBody.i * wheelStep), start: performance.now() };
      onFlightStart(wheelDuration, "body-switch");
    } else {
      bodySwitch = undefined;
      if (selectedBody) activeGalaxy.wheelAngle = -selectedBody.i * wheelStep;
    }
    if (!sameWheel && animateRoute) {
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
        bodyViews: galaxies.map(galaxy => galaxy.bodyView),
        visibility: galaxies.map(galaxy => galaxy.visibility),
        departure: v(-side * lift * .40, lift * .35, lift * .45),
        approach: v(side * lift * .20, lift, lift * .35),
        bank: side, start: performance.now(), duration: flightDuration(previous, next),
      };
      onFlightStart(flight.duration);
    } else if (!animateRoute) {
      flight = undefined;
      onFlightEnd();
    }
    request();
  }

  function startIntro() {
    if (!reduced) {
      introPrimed = false;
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
      for (const object of turnable) {
        object.turn.vx = object.turn.vy = 0;
        if (!object.turn.held) restorePole(object);
      }
      if (flight) { flight = undefined; onFlightEnd(); }
      if (bodySwitch) {
        activeGalaxy.wheelAngle = bodySwitch.to;
        bodySwitch = undefined;
        onFlightEnd();
      }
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

  function hold(target) {
    const { turn, grabRadius } = anchors.get(target.id);
    if (!turn) return;
    turn.held = true;
    turn.resetElapsed = undefined;
    turn.vx = turn.vy = 0;
    turn.blend = 0;
    turn.radius = Math.max(4, grabRadius);
  }

  function drag(target, dx, dy) {
    const object = anchors.get(target.id);
    const { turn } = object;
    if (!turn) return;
    const radius = turn.held ? turn.radius : Math.max(4, object.grabRadius);
    rotate(object, dx / radius, dy / radius);
    request();
  }

  function release(target, dx, dy, seconds) {
    const object = anchors.get(target.id);
    const { turn } = object;
    if (!turn) return;
    turn.held = false;
    if (!reduced && seconds > .009) {
      const magnitude = Math.hypot(dx, dy);
      const scale = magnitude && Math.min(3.6 / magnitude, 1 / (turn.radius * seconds));
      turn.vx = dx * scale;
      turn.vy = dy * scale;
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
