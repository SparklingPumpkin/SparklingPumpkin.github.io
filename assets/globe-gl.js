// WebGL2 renderer for the home sky: point cloud Earth, atmosphere, bloom,
// star field, nebula, city lights, arcs and the four planets. Interaction
// physics live in globe-motion.js and are shared with the 2D fallback.
import { createProgram, use, createTarget, dropTarget, bindTarget } from "./gl-core.js?v=2";
import { PARTICLES, BODY, SPRITES, STARS, STREAKS, NEBULA } from "./globe-shaders.js?v=3";
import { BRIGHT, BLUR, COMPOSITE } from "./post-shaders.js?v=3";
import { PLANETS, SPAN } from "./planet-shaders.js?v=3";
import { createGlobeData, FLOATS_PER_POINT, CITIES, ARC_TARGETS, SHANGHAI, toVector } from "./globe-data.js?v=2";
import { createGlobeMotion, rotation } from "./globe-motion.js?v=1";

const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const easeOutCubic = t => 1 - Math.pow(1 - clamp(t, 0, 1), 3);
const easeInCubic = t => Math.pow(clamp(t, 0, 1), 3);
const MAX_SPRITES = 1400;
const SPRITE_FLOATS = 7;
const INTRO_SECONDS = 1.8;
// Lissajous float per planet: amplitude (px) and x/y periods (s).
const FLOATS = [[4.5, 7.1, 9.3], [3.5, 8.3, 6.1], [3, 6.7, 10.9], [4, 9.7, 7.7]];

export function createGlRenderer(canvas, surface, options) {
  const { ambient, onGesture, planets, intro = "none", onLost } = options;
  const gl = canvas.getContext("webgl2", { antialias: false, alpha: false, premultipliedAlpha: false,
    powerPreference: "high-performance", preserveDrawingBuffer: false });
  if (!gl) return null;

  const controller = new AbortController();
  const { signal } = controller;
  const compact = matchMedia("(max-width: 700px), (pointer: coarse)").matches;
  const floatTargets = !!gl.getExtension("EXT_color_buffer_float");
  const [, maxPoint] = gl.getParameter(gl.ALIASED_POINT_SIZE_RANGE);

  const programs = {
    particles: createProgram(gl, ...PARTICLES),
    body: createProgram(gl, ...BODY),
    sprites: createProgram(gl, ...SPRITES),
    stars: createProgram(gl, ...STARS),
    streaks: createProgram(gl, ...STREAKS),
    nebula: createProgram(gl, ...NEBULA),
    bright: createProgram(gl, ...BRIGHT),
    blur: createProgram(gl, ...BLUR),
    composite: createProgram(gl, ...COMPOSITE),
    planets: PLANETS.map(source => createProgram(gl, ...source)),
  };

  // Geometry ------------------------------------------------------------
  const globe = createGlobeData(compact
    ? { land: 15500, coastSpacing: .95, gridStep: 4.6 }
    : { land: 46000, coastSpacing: .5, gridStep: 3.6 });
  const attribute = (program, name, size, stride, offset) => {
    const location = gl.getAttribLocation(program.program, name);
    if (location < 0) return;
    gl.enableVertexAttribArray(location);
    gl.vertexAttribPointer(location, size, gl.FLOAT, false, stride * 4, offset * 4);
  };
  const particleVao = gl.createVertexArray();
  gl.bindVertexArray(particleVao);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, globe.data, gl.STATIC_DRAW);
  attribute(programs.particles, "aPos", 3, FLOATS_PER_POINT, 0);
  attribute(programs.particles, "aInfo", 4, FLOATS_PER_POINT, 3);

  let seed = 77;
  const random = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  const starLayers = compact ? [340, 180, 70] : [720, 380, 140];
  const starData = [];
  starLayers.forEach((count, layer) => {
    for (let index = 0; index < count; index++) starData.push(random(), random(), layer, random());
  });
  const starVao = gl.createVertexArray();
  gl.bindVertexArray(starVao);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(starData), gl.STATIC_DRAW);
  attribute(programs.stars, "aStar", 4, 4, 0);
  const starCount = starData.length / 4;
  const streakData = [];
  for (let index = 0; index < starData.length; index += 4) {
    for (const end of [0, 1]) streakData.push(starData[index], starData[index + 1], starData[index + 2], starData[index + 3], end);
  }
  const streakVao = gl.createVertexArray();
  gl.bindVertexArray(streakVao);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(streakData), gl.STATIC_DRAW);
  attribute(programs.streaks, "aStar", 4, 5, 0);
  attribute(programs.streaks, "aEnd", 1, 5, 4);

  const sprites = new Float32Array(MAX_SPRITES * SPRITE_FLOATS);
  const spriteVao = gl.createVertexArray();
  const spriteBuffer = gl.createBuffer();
  gl.bindVertexArray(spriteVao);
  gl.bindBuffer(gl.ARRAY_BUFFER, spriteBuffer);
  gl.bufferData(gl.ARRAY_BUFFER, sprites.byteLength, gl.DYNAMIC_DRAW);
  attribute(programs.sprites, "aPos", 2, SPRITE_FLOATS, 0);
  attribute(programs.sprites, "aSize", 1, SPRITE_FLOATS, 2);
  attribute(programs.sprites, "aColor", 4, SPRITE_FLOATS, 3);
  const emptyVao = gl.createVertexArray();
  gl.bindVertexArray(null);

  // Quality tiers: 0 full, 1 half the land points and no bloom, 2 minimal.
  let tier = Number(new URLSearchParams(location.search).get("tier")) || 0;
  const landDrawn = () => Math.round(globe.land * [1, .55, .32][tier]);

  let cssWidth = 0;
  let cssHeight = 0;
  let dpr = 1;
  let targets = {};
  function resize() {
    cssWidth = canvas.clientWidth;
    cssHeight = canvas.clientHeight;
    if (!cssWidth || !cssHeight) return;
    dpr = Math.min(devicePixelRatio || 1, compact ? 1.5 : 2) * (tier === 2 ? .75 : 1);
    const width = Math.max(1, Math.round(cssWidth * dpr));
    const height = Math.max(1, Math.round(cssHeight * dpr));
    motion.measure();
    if (canvas.width === width && canvas.height === height && targets.scene) return request();
    canvas.width = width;
    canvas.height = height;
    Object.values(targets).forEach(target => dropTarget(gl, target));
    const half = [Math.max(1, width >> 1), Math.max(1, height >> 1)];
    targets = {
      scene: createTarget(gl, width, height, floatTargets) || createTarget(gl, width, height, false),
      bloomA: createTarget(gl, ...half, floatTargets) || createTarget(gl, ...half, false),
      bloomB: createTarget(gl, ...half, floatTargets) || createTarget(gl, ...half, false),
      nebula: createTarget(gl, Math.max(1, Math.min(384, width >> 3)), Math.max(1, Math.min(256, height >> 3)), false),
    };
    nebulaFresh = false;
    request();
  }
  // State ---------------------------------------------------------------
  const motion = createGlobeMotion(surface, { ambient, onGesture, request: () => request(), signal });
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  let frame = 0;
  let running = true;
  let nebulaFresh = false;
  let clock = 0;           // effect time; advances only while motion is allowed
  let lastFrame = 0;
  let introAt = intro === "intro" && !reduced.matches ? performance.now() : -Infinity;
  let returnAt = intro === "return" && !reduced.matches ? performance.now() : -Infinity;
  let dive;                // { index, at, resolve }
  let omega = 0;
  let previousYaw = motion.state.yaw;
  const pointer = { x: -1e4, y: -1e4, fine: false, inside: false };
  const push = { x: -1e4, y: -1e4, value: 0, velocity: 0 };
  const parallax = { x: 0, y: 0 };
  const hover = planets.map(() => ({ target: 0, value: 0 }));
  const arcs = [];
  let nextBurst = 2.2;
  let firstBurst = true;
  let meteor;
  let nextMeteor = 9 + random() * 8;
  const shanghai = toVector(...SHANGHAI);
  const cities = CITIES.map(([lon, lat]) => ({ vector: toVector(lon, lat), phase: random() * 6.28, rate: .6 + random() * .9 }));
  const targetsOfArcs = ARC_TARGETS.map(([lon, lat]) => toVector(lon, lat));
  const frameTimes = [];
  const stats = { kind: "webgl", tier, particles: 0, fps: 0 };
  window.__globeStats = stats;

  addEventListener("pointermove", event => {
    pointer.x = event.clientX;
    pointer.y = event.clientY;
    pointer.fine = event.pointerType === "mouse" || event.pointerType === "pen";
    pointer.inside = true;
    if (!reduced.matches) request();
  }, { signal, passive: true });
  document.documentElement.addEventListener("pointerleave", () => {
    pointer.inside = false;
    if (!reduced.matches) request();
  }, { signal });
  addEventListener("scroll", request, { signal, passive: true });
  addEventListener("resize", resize, { signal });
  const observer = new ResizeObserver(resize);
  observer.observe(canvas);
  document.addEventListener("visibilitychange", () => {
    motion.pause();
    lastFrame = 0;
    if (document.hidden) {
      pointer.inside = false;
      cancelAnimationFrame(frame);
      frame = 0;
    } else request();
  }, { signal });
  canvas.addEventListener("webglcontextlost", event => {
    event.preventDefault();
    destroy();
    onLost?.();
  }, { signal });

  // Same rotation as the shaders: returns screen offset in radii and depth.
  function project(vector, yaw, pitch, lift = 1) {
    const [x, y, z] = vector;
    const cy = Math.cos(yaw), sy = Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch);
    const axis = z * cy + x * sy;
    return { east: (x * cy - z * sy) * lift, north: (y * cp - axis * sp) * lift, depth: (y * sp + axis * cp) * lift };
  }

  function slerp(a, b, t) {
    const dot = clamp(a[0] * b[0] + a[1] * b[1] + a[2] * b[2], -1, 1);
    const angle = Math.acos(dot);
    if (angle < 1e-4) return a;
    const s = Math.sin(angle);
    const wa = Math.sin((1 - t) * angle) / s;
    const wb = Math.sin(t * angle) / s;
    return [a[0] * wa + b[0] * wb, a[1] * wa + b[1] * wb, a[2] * wa + b[2] * wb];
  }
  // Dynamic sprites: meteor (behind the globe), then cities, Shanghai and arcs.
  function buildSprites(cx, cy, r, yaw, pitch, fade, animated) {
    let n = 0;
    const cap = maxPoint / dpr;
    const add = (x, y, size, color, intensity, shape) => {
      if (n >= MAX_SPRITES || intensity <= .002) return;
      sprites.set([x, y, Math.min(size, cap), color[0] * intensity, color[1] * intensity, color[2] * intensity, shape], n * SPRITE_FLOATS);
      n++;
    };
    const CYAN = [.435, .953, .902];
    const ICE = [.75, .86, 1];
    const CITY = [.82, .97, .96];

    if (animated && !meteor && clock >= nextMeteor) {
      const angle = (Math.PI * (.12 + random() * .1)) * (random() < .5 ? 1 : -1);
      const fromLeft = angle > 0;
      meteor = { at: clock, x: cssWidth * (fromLeft ? .08 + random() * .4 : .52 + random() * .4),
        y: cssHeight * (.04 + random() * .25), dx: Math.cos(angle) * (fromLeft ? 1 : -1), dy: Math.abs(Math.sin(angle)) };
      nextMeteor = clock + 20 + random() * 20;
    }
    if (meteor) {
      const age = clock - meteor.at;
      const duration = .95;
      if (age > duration) meteor = undefined;
      else {
        const travel = age * 560;
        const length = 150 * Math.min(1, age / .22);
        const out = 1 - smooth(duration - .3, duration, age);
        for (let index = 0; index < 28; index++) {
          const f = index / 27;
          add(meteor.x + meteor.dx * (travel - f * length), meteor.y + meteor.dy * (travel - f * length),
            index ? 2.6 - f * 1.2 : 7, ICE, (index ? Math.pow(1 - f, 2) * .9 : 1.5) * out, index ? .25 : 0);
        }
      }
    }
    const back = n;

    for (const city of cities) {
      const p = project(city.vector, yaw, pitch);
      if (p.depth < .04) continue;
      const light = clamp(-.69 * p.east + .45 * p.north + .54 * p.depth + .16, 0, 1);
      const night = 1 - smooth(.05, .32, light);
      const breathe = animated || clock ? .55 + .45 * Math.sin(clock * city.rate + city.phase) : .8;
      add(cx + p.east * r, cy - p.north * r, 4.5 + 3 * night, CITY,
        (.3 + .7 * night) * breathe * smooth(.04, .22, p.depth) * fade, 0);
    }

    const s = project(shanghai, yaw, pitch);
    if (s.depth > .02) {
      const x = cx + s.east * r, y = cy - s.north * r;
      const vis = smooth(.02, .2, s.depth) * fade;
      add(x, y, 40, CYAN, .42 * vis, .25);
      add(x, y, 14, CYAN, 2.4 * vis, 0);
      add(x, y, 16, CYAN, .9 * vis, 1);
      const phase = (clock % 4) / 4;
      add(x, y, 14 + 64 * phase, CYAN, Math.pow(1 - phase, 1.4) * 1.4 * vis, 1);
      const echo = ((clock + .35) % 4) / 4;
      add(x, y, 14 + 64 * echo, CYAN, Math.pow(1 - echo, 2.2) * .6 * vis, 1);
    }

    if (animated && clock >= nextBurst) {
      // The first burst flies to cities on the side facing the viewer.
      const facing = targetsOfArcs.filter(target => project(target, yaw, pitch).depth > .15);
      // Prefer the longer facing arcs so the first burst reads clearly.
      const distance = target => -(target[0] * shanghai[0] + target[1] * shanghai[1] + target[2] * shanghai[2]);
      const pool = (firstBurst && facing.length >= 3 ? facing.sort((x, y) => distance(y) - distance(x)).slice(0, 5) : targetsOfArcs).slice();
      firstBurst = false;
      const count = 3 + Math.floor(random() * 3);
      for (let index = 0; index < count && pool.length; index++) {
        const target = pool.splice(Math.floor(random() * pool.length), 1)[0];
        const angle = Math.acos(clamp(target[0] * shanghai[0] + target[1] * shanghai[1] + target[2] * shanghai[2], -1, 1));
        arcs.push({ target, at: clock + index * .32, height: .04 + .2 * angle / Math.PI });
      }
      nextBurst = clock + 7 + random() * 5;
    }
    for (let index = arcs.length - 1; index >= 0; index--) {
      const arc = arcs[index];
      const age = clock - arc.at;
      if (age > 2.5) { arcs.splice(index, 1); continue; }
      if (age < 0) continue;
      const head = easeOutCubic(age / 1.25);
      const life = smooth(0, .15, age) * (1 - smooth(1.4, 2.5, age)) * fade;
      for (let step = 0; step <= 110; step++) {
        const t = step / 110 * head;
        const p = project(slerp(shanghai, arc.target, t), yaw, pitch, 1 + arc.height * Math.sin(Math.PI * t));
        if (p.depth < 0 && Math.hypot(p.east, p.north) < 1) continue;
        const phase = t * 5 - age * 1.4;
        const flow = smooth(.8, 1, phase - Math.floor(phase));
        const tail = smooth(head - .16, head, t);
        add(cx + p.east * r, cy - p.north * r, 4.6 + flow * 3 + tail * 3.5, CYAN, (.5 + 1.2 * flow + 1.6 * tail) * life, .25);
      }
      if (head < 1) {
        const p = project(slerp(shanghai, arc.target, head), yaw, pitch, 1 + arc.height * Math.sin(Math.PI * head));
        if (p.depth > 0 || Math.hypot(p.east, p.north) > 1) add(cx + p.east * r, cy - p.north * r, 18, [.85, 1, .98], 2.8 * life, 0);
      }
      if (age > 1.25) {
        const p = project(arc.target, yaw, pitch);
        const phase = (age - 1.25) / 1.25;
        if (p.depth > 0) add(cx + p.east * r, cy - p.north * r, 8 + 26 * phase, CYAN, (1 - phase) * 1.2 * life, 1);
      }
    }
    return { back, total: n };
  }
  function springs(dt, cx, cy, r, playing) {
    const near = !reduced.matches && pointer.fine && pointer.inside && !motion.active &&
      Math.hypot(pointer.x - cx, pointer.y - cy) < r * 1.12;
    const target = near ? 1 : 0;
    if (near) {
      push.x = pointer.x;
      push.y = pointer.y;
    }
    if (reduced.matches) {
      push.value = target;
      push.velocity = 0;
    } else {
      // Under-damped spring: the dust overshoots slightly as it settles back.
      for (let left = dt / 1000; left > 0; left -= .008) {
        const h = Math.min(.008, left);
        push.velocity += (160 * (target - push.value) - 11 * push.velocity) * h;
        push.value += push.velocity * h;
      }
    }
    if (playing) {
      const active = pointer.fine && pointer.inside;
      const x = active ? clamp(1 - 2 * pointer.x / cssWidth, -1, 1) * 19 : 0;
      const y = active ? clamp(1 - 2 * pointer.y / cssHeight, -1, 1) * 19 : 0;
      const ease = 1 - Math.exp(-dt / 145);
      parallax.x += (x - parallax.x) * ease;
      parallax.y += (y - parallax.y) * ease;
    } else if (reduced.matches) {
      parallax.x = parallax.y = 0;
    }
    let settling = Math.abs(push.value - target) > .003 || Math.abs(push.velocity) > .003;
    for (const state of hover) {
      state.value += (state.target - state.value) * (reduced.matches ? 1 : 1 - Math.exp(-dt / 70));
      if (Math.abs(state.target - state.value) > .004) settling = true;
    }
    return settling;
  }

  function measureFrame(dt, playing) {
    if (!playing || dt <= 0) return;
    frameTimes.push(dt);
    if (frameTimes.length > 60) frameTimes.shift();
    stats.fps = Math.round(1000 / (frameTimes.reduce((a, b) => a + b, 0) / frameTimes.length));
    stats.samples = (stats.samples || 0) + 1;
    // After warm-up, fall back a tier when the median frame is too slow.
    if (stats.samples % 50 === 0 && stats.samples <= 400 && tier < 2 && !options.fixedTier) {
      const sorted = frameTimes.slice().sort((a, b) => a - b);
      if (sorted[sorted.length >> 1] > 21) {
        tier++;
        stats.tier = tier;
        frameTimes.length = 0;
        targets.scene && resize();
      }
    }
  }
  function render(now) {
    frame = 0;
    if (!running || document.hidden || !targets.scene || !cssWidth) return;
    const dt = lastFrame ? clamp(now - lastFrame, 0, 50) : 16;
    lastFrame = now;
    const playing = ambient();
    if (playing) clock += dt / 1000;
    measureFrame(dt, playing);
    motion.step(now);
    const { yaw, pitch } = motion.state;
    let turn = yaw - previousYaw;
    if (turn > Math.PI) turn -= Math.PI * 2;
    if (turn < -Math.PI) turn += Math.PI * 2;
    omega += (turn / Math.max(dt, 1) - omega) * .35;
    previousYaw = yaw;

    const introSeconds = Math.min(100, (now - introAt) / 1000);
    const returning = easeOutCubic((now - returnAt) / 900);
    const bounds = surface.getBoundingClientRect();
    let cx = bounds.left + bounds.width / 2;
    let cy = bounds.top + bounds.height / 2;
    let r = motion.radius;
    let blur = 10 * (1 - returning);
    let fade = .55 + .45 * returning;
    r *= .86 + .14 * returning;
    let diveProgress = 0;
    let diveCenter;
    if (dive) {
      const elapsed = now - dive.at;
      diveProgress = clamp(elapsed / 600, 0, 1);
      const rect = planets[dive.index].star.getBoundingClientRect();
      diveCenter = [rect.left + rect.width / 2, rect.top + rect.height / 2];
      const e = easeOutCubic(diveProgress);
      cx += (cx - diveCenter[0]) * .09 * e;
      cy += (cy - diveCenter[1]) * .09 * e;
      r *= 1 - .1 * e;
      blur = Math.max(blur, 9 * e);
      fade *= 1 - .4 * e;
      if (diveProgress >= 1 && dive.resolve) { dive.resolve(); dive.resolve = undefined; }
    }
    const settling = springs(dt, cx, cy, r, playing);

    const bodyFade = smooth(.15, .9, introSeconds);
    const atmosphere = smooth(.85, 1.6, introSeconds);
    const spriteFade = smooth(1.2, 1.8, introSeconds);
    const viewport = [cssWidth, cssHeight];
    const center = [cx, cy];
    const rotationOf = angle => [Math.cos(angle), Math.sin(angle), Math.cos(pitch), Math.sin(pitch)];

    bindTarget(gl, targets.scene);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE);
    const starFade = smooth(0, .9, introSeconds) * (dive ? 1 : fade);
    const warp = dive ? smooth(.33, .7, diveProgress) * .9 : 0;
    if (warp > .01) {
      use(gl, programs.streaks, { uViewport: viewport, uParallax: [parallax.x, parallax.y], uFocus: diveCenter,
        uWarp: warp, uFade: starFade });
      gl.bindVertexArray(streakVao);
      gl.drawArrays(gl.LINES, 0, starCount * 2);
    } else {
      use(gl, programs.stars, { uViewport: viewport, uParallax: [parallax.x, parallax.y], uTime: clock,
        uDpr: dpr, uFade: starFade });
      gl.bindVertexArray(starVao);
      gl.drawArrays(gl.POINTS, 0, starCount);
    }

    const batch = buildSprites(cx, cy, r, yaw, pitch, spriteFade * fade, playing);
    gl.bindBuffer(gl.ARRAY_BUFFER, spriteBuffer);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, sprites, 0, batch.total * SPRITE_FLOATS);
    const drawSprites = (first, count) => {
      if (count <= 0) return;
      use(gl, programs.sprites, { uViewport: viewport, uDpr: dpr });
      gl.bindVertexArray(spriteVao);
      gl.drawArrays(gl.POINTS, first, count);
    };
    drawSprites(0, batch.back);

    gl.blendFuncSeparate(gl.ONE, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    use(gl, programs.body, { uCenter: center, uHalf: r * 2.3, uViewport: viewport, uBody: bodyFade * fade, uAtmo: atmosphere * fade });
    gl.bindVertexArray(emptyVao);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

    gl.blendFunc(gl.ONE, gl.ONE);
    const land = landDrawn();
    stats.particles = globe.ocean + land;
    const titleBox = options.title?.getBoundingClientRect();
    const particleUniforms = { uTitle: titleBox ? [titleBox.left + titleBox.width / 2, titleBox.top + titleBox.height / 2,
      titleBox.width * .7, Math.max(titleBox.height * 1.5, 26)] : [-1e4, -1e4, 1, 1], uRot: rotationOf(yaw), uCenter: center, uRadius: r, uViewport: viewport, uDpr: dpr,
      uIntro: introSeconds, uPointer: [push.x, push.y, Math.max(0, push.value)], uAlpha: fade,
      uScale: clamp(r / 240, .62, 1) * (compact ? 1.12 : 1) * (tier ? 1.2 : 1), uTime: clock };
    use(gl, programs.particles, particleUniforms);
    gl.bindVertexArray(particleVao);
    gl.drawArrays(gl.POINTS, 0, globe.ocean + land);
    // Drag trails: ghost copies trail behind in proportion to angular speed.
    const speed = Math.abs(omega);
    const trail = smooth(rotation * 3, rotation * 14, speed);
    if (trail > .01 && !reduced.matches) {
      for (let ghost = 1; ghost <= 4; ghost++) {
        use(gl, programs.particles, { uRot: rotationOf(yaw - omega * ghost * 15), uAlpha: fade * trail * .34 * (1 - ghost / 5) });
        gl.drawArrays(gl.POINTS, globe.ocean, Math.round(land * .6));
      }
    }
    drawSprites(batch.back, batch.total - batch.back);
    gl.disable(gl.BLEND);
    gl.bindVertexArray(emptyVao);
    if (targets.nebula && !nebulaFresh) {
      bindTarget(gl, targets.nebula);
      use(gl, programs.nebula, { uViewport: viewport });
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      nebulaFresh = true;
    }
    const bloom = tier === 0 && targets.bloomA && targets.bloomB;
    if (bloom) {
      const { bloomA, bloomB } = targets;
      bindTarget(gl, bloomA);
      use(gl, programs.bright, { uScene: { texture: targets.scene.texture, unit: 0 },
        uTexel: [1 / targets.scene.width, 1 / targets.scene.height], uThreshold: floatTargets ? .95 : .72 });
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      for (const spread of [1, 2.2]) {
        bindTarget(gl, bloomB);
        use(gl, programs.blur, { uSource: { texture: bloomA.texture, unit: 0 }, uStep: [spread / bloomA.width, 0] });
        gl.drawArrays(gl.TRIANGLES, 0, 3);
        bindTarget(gl, bloomA);
        use(gl, programs.blur, { uSource: { texture: bloomB.texture, unit: 0 }, uStep: [0, spread / bloomA.height] });
        gl.drawArrays(gl.TRIANGLES, 0, 3);
      }
    }
    bindTarget(gl, null, canvas.width, canvas.height);
    use(gl, programs.composite, {
      uScene: { texture: targets.scene.texture, unit: 0 },
      uBloom: { texture: (targets.bloomA || targets.scene).texture, unit: 1 },
      uNebula: { texture: (targets.nebula || targets.scene).texture, unit: 2 },
      uViewport: viewport, uFocus: [cx / cssWidth, 1 - cy / cssHeight], uParallax: [parallax.x, parallax.y],
      uBloomStrength: bloom ? .52 : 0, uNebulaStrength: nebulaFresh ? 1 : 0, uBlur: blur * dpr, uFade: 1,
    });
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    gl.enable(gl.BLEND);
    gl.blendFuncSeparate(gl.ONE, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    const planetAlpha = smooth(1.05, 1.7, introSeconds) * (.4 + .6 * returning);
    planets.forEach((planet, index) => {
      const rect = planet.star.getBoundingClientRect();
      if (!rect.width || rect.bottom < -80 || rect.top > cssHeight + 80) return;
      const [amplitude, periodX, periodY] = FLOATS[index];
      const t = clock * Math.PI * 2;
      let x = rect.left + rect.width / 2 + amplitude * Math.sin(t / periodX + index);
      let y = rect.top + rect.height / 2 + amplitude * Math.sin(t / periodY + index * 1.7);
      let radius = rect.width / 2 * (1 + .08 * hover[index].value);
      let flash = 0;
      let alpha = planetAlpha;
      if (dive) {
        const elapsed = now - dive.at;
        if (index === dive.index) {
          // The camera closes in: the surface grows and its detail sharpens.
          radius *= 1 + 6 * Math.pow(clamp((now - dive.at) / 900, 0, 1), 2);
          flash = Math.max(0, 1 - Math.abs(elapsed - 70) / 90) * .45;
        } else alpha *= 1 - easeOutCubic(diveProgress * 1.6);
      }
      const toEarth = [cx - x, y - cy];
      const length = Math.hypot(...toEarth) || 1;
      use(gl, programs.planets[index], { uToEarth: [toEarth[0] / length, toEarth[1] / length],
        uCenter: [x, y], uHalf: radius * SPAN, uViewport: viewport, uR: radius,
        uTime: clock, uHover: hover[index].value, uFlash: flash, uAlpha: alpha });
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    });
    gl.disable(gl.BLEND);

    const busy = playing || introSeconds < INTRO_SECONDS + .4 || now - returnAt < 1000 || dive || settling ||
      motion.active || Math.abs(omega) > rotation * .3;
    if (busy) request();
    else lastFrame = 0;
  }

  function request() {
    if (!frame && running && !document.hidden) frame = requestAnimationFrame(render);
  }

  function destroy() {
    running = false;
    cancelAnimationFrame(frame);
    observer.disconnect();
    controller.abort();
  }

  canvas.dataset.renderer = "webgl";
  resize();
  request();
  return {
    kind: "webgl", motion, stats, resize, destroy,
    syncMotion() { lastFrame = 0; motion.sync(); },
    setHover(index, on) { hover[index].target = on ? 1 : 0; request(); },
    skipIntro() { introAt = -Infinity; request(); },
    replayReturn() { dive = undefined; returnAt = reduced.matches ? -Infinity : performance.now(); request(); },
    dive(index) {
      return new Promise(resolve => { dive = { index, at: performance.now(), resolve }; request(); });
    },
  };
}
