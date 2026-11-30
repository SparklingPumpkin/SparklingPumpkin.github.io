// The original globe and sky shaders, drawn on the shared universe canvas.
import { createProgram, use, createTarget, dropTarget, bindTarget } from "./gl-core.js?v=3";
import { PARTICLES, BODY, SPRITES, STARS, NEBULA } from "./globe-shaders.js?v=7";
import { BRIGHT, BLUR, COMPOSITE } from "./post-shaders.js?v=3";
import { createGlobeData, FLOATS_PER_POINT, CITIES, ARC_TARGETS, SHANGHAI, toVector } from "./globe-data.js?v=3";
import { Matrix3, Matrix4, Quaternion, Vector3 } from "./vendor/three.module.min.js";

const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const easeOutCubic = t => 1 - Math.pow(1 - clamp(t, 0, 1), 3);
const MAX_SPRITES = 1400;
const SPRITE_FLOATS = 7;
const rotation = Math.PI * 2 / 100000;
export function createGlobePass(gl, compact) {
  const floatTargets = !!gl.getExtension("EXT_color_buffer_float");
  const [, maxPoint] = gl.getParameter(gl.ALIASED_POINT_SIZE_RANGE);

  const programs = {
    particles: createProgram(gl, ...PARTICLES),
    body: createProgram(gl, ...BODY),
    sprites: createProgram(gl, ...SPRITES),
    stars: createProgram(gl, ...STARS),
    nebula: createProgram(gl, ...NEBULA),
    bright: createProgram(gl, ...BRIGHT),
    blur: createProgram(gl, ...BLUR),
    composite: createProgram(gl, ...COMPOSITE),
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
  const particleBuffer = gl.createBuffer();
  gl.bindVertexArray(particleVao);
  gl.bindBuffer(gl.ARRAY_BUFFER, particleBuffer);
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
  const starBuffer = gl.createBuffer();
  gl.bindVertexArray(starVao);
  gl.bindBuffer(gl.ARRAY_BUFFER, starBuffer);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(starData), gl.STATIC_DRAW);
  attribute(programs.stars, "aStar", 4, 4, 0);
  const starCount = starData.length / 4;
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

  let cssWidth = 0;
  let cssHeight = 0;
  let dpr = 1;
  let targets = {};
  function resize(cssW, cssH, pixelWidth, pixelHeight) {
    cssWidth = cssW;
    cssHeight = cssH;
    dpr = pixelWidth / cssWidth;
    Object.values(targets).forEach(target => dropTarget(gl, target));
    const width = pixelWidth, height = pixelHeight;
    const half = [Math.max(1, width >> 1), Math.max(1, height >> 1)];
    targets = {
      scene: createTarget(gl, width, height, floatTargets) || createTarget(gl, width, height, false),
      bloomA: createTarget(gl, ...half, floatTargets) || createTarget(gl, ...half, false),
      bloomB: createTarget(gl, ...half, floatTargets) || createTarget(gl, ...half, false),
      nebula: createTarget(gl, Math.max(1, Math.min(384, width >> 3)), Math.max(1, Math.min(256, height >> 3)), false),
    };
    if (Object.values(targets).some(target => !target)) throw new Error("Unable to allocate globe render targets");
    nebulaFresh = false;
  }
  // State ---------------------------------------------------------------
  let nebulaFresh = false;
  let clock = 0;
  const previous = new Quaternion(), delta = new Quaternion(), ghostOrientation = new Quaternion();
  const angular = new Vector3(), trailAxis = new Vector3();
  const matrix = new Matrix4(), orientation3 = new Matrix3();
  const rotationOf = q => orientation3.setFromMatrix4(matrix.makeRotationFromQuaternion(q)).elements;
  let hasOrientation = false;
  const push = { x: -1e4, y: -1e4, value: 0, velocity: 0 };
  const parallax = { x: 0, y: 0 };
  const arcs = [];
  let nextBurst = 2.2;
  let firstBurst = true;
  let meteor;
  let nextMeteor = 9 + random() * 8;
  const shanghai = toVector(...SHANGHAI);
  const cities = CITIES.map(([lon, lat]) => ({ vector: toVector(lon, lat), phase: random() * 6.28, rate: .6 + random() * .9 }));
  const targetsOfArcs = ARC_TARGETS.map(([lon, lat]) => toVector(lon, lat));
  // Same rotation as the shaders: returns screen offset in radii and depth.
  function project(vector, m, lift = 1) {
    const [x, y, z] = vector;
    return { east: (x * m[0] + y * m[3] + z * m[6]) * lift,
      north: (x * m[1] + y * m[4] + z * m[7]) * lift, depth: (x * m[2] + y * m[5] + z * m[8]) * lift };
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
  function buildSprites(cx, cy, r, rotation, fade, animated) {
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
      const p = project(city.vector, rotation);
      if (p.depth < .04) continue;
      const light = clamp(-.69 * p.east + .45 * p.north + .54 * p.depth + .16, 0, 1);
      const night = 1 - smooth(.05, .32, light);
      const breathe = animated || clock ? .55 + .45 * Math.sin(clock * city.rate + city.phase) : .8;
      add(cx + p.east * r, cy - p.north * r, 4.5 + 3 * night, CITY,
        (.3 + .7 * night) * breathe * smooth(.04, .22, p.depth) * fade, 0);
    }

    const s = project(shanghai, rotation);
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
      const facing = targetsOfArcs.filter(target => project(target, rotation).depth > .15);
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
        const p = project(slerp(shanghai, arc.target, t), rotation, 1 + arc.height * Math.sin(Math.PI * t));
        if (p.depth < 0 && Math.hypot(p.east, p.north) < 1) continue;
        const phase = t * 5 - age * 1.4;
        const flow = smooth(.8, 1, phase - Math.floor(phase));
        const tail = smooth(head - .16, head, t);
        add(cx + p.east * r, cy - p.north * r, 4.6 + flow * 3 + tail * 3.5, CYAN, (.5 + 1.2 * flow + 1.6 * tail) * life, .25);
      }
      if (head < 1) {
        const p = project(slerp(shanghai, arc.target, head), rotation, 1 + arc.height * Math.sin(Math.PI * head));
        if (p.depth > 0 || Math.hypot(p.east, p.north) > 1) add(cx + p.east * r, cy - p.north * r, 18, [.85, 1, .98], 2.8 * life, 0);
      }
      if (age > 1.25) {
        const p = project(arc.target, rotation);
        const phase = (age - 1.25) / 1.25;
        if (p.depth > 0) add(cx + p.east * r, cy - p.north * r, 8 + 26 * phase, CYAN, (1 - phase) * 1.2 * life, 1);
      }
    }
    return { back, total: n };
  }
  function springs(dt, cx, cy, r, playing, reduced, pointer) {
    const near = !reduced && pointer && !pointer.dragging && Math.hypot(pointer.x - cx, pointer.y - cy) < r * 1.12;
    const target = near ? 1 : 0;
    if (near) {
      push.x = pointer.x;
      push.y = pointer.y;
    }
    if (reduced) {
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
      const x = pointer ? clamp(1 - 2 * pointer.x / cssWidth, -1, 1) * 19 : 0;
      const y = pointer ? clamp(1 - 2 * pointer.y / cssHeight, -1, 1) * 19 : 0;
      const ease = 1 - Math.exp(-dt / 145);
      parallax.x += (x - parallax.x) * ease;
      parallax.y += (y - parallax.y) * ease;
    } else if (reduced) {
      parallax.x = parallax.y = 0;
    }
    return Math.abs(push.value - target) > .003 || Math.abs(push.velocity) > .003;
  }

  function render({ dt, x: cx, y: cy, r, orientation, fade, density = 1, intro = 1, playing, reduced, pointer, trails, title, quality }) {
    if (playing) clock += dt / 1000;
    if (hasOrientation && !reduced && trails) {
      delta.copy(previous).invert().premultiply(orientation);
      trailAxis.set(delta.x, delta.y, delta.z);
      const length = trailAxis.length();
      const angle = 2 * Math.atan2(length, Math.abs(delta.w)) * (delta.w < 0 ? -1 : 1);
      angular.lerp(trailAxis.multiplyScalar(length ? angle / (length * Math.max(dt, 1)) : 0), .35);
    } else angular.set(0, 0, 0);
    previous.copy(orientation);
    hasOrientation = true;
    const omega = angular.length();

    const settling = springs(dt, cx, cy, r, playing, reduced, pointer);
    const viewport = [cssWidth, cssHeight];
    const center = [cx, cy];
    const orientationMatrix = rotationOf(orientation);

    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.CULL_FACE);
    gl.disable(gl.SCISSOR_TEST);
    bindTarget(gl, targets.scene);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE);
    use(gl, programs.stars, { uViewport: viewport, uParallax: [parallax.x, parallax.y], uTime: clock,
      uDpr: dpr, uFade: 1 });
    gl.bindVertexArray(starVao);
    gl.drawArrays(gl.POINTS, 0, starCount);

    const batch = buildSprites(cx, cy, r, orientationMatrix, fade * smooth(.40, .9, intro) * smooth(.18, .75, density),
      playing && density > .8 && intro === 1);
    gl.bindBuffer(gl.ARRAY_BUFFER, spriteBuffer);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, sprites, 0, batch.total * SPRITE_FLOATS);
    const drawSprites = (first, count) => {
      if (count <= 0) return;
      use(gl, programs.sprites, { uViewport: viewport, uDpr: dpr });
      gl.bindVertexArray(spriteVao);
      gl.drawArrays(gl.POINTS, first, count);
    };
    drawSprites(0, batch.back);

    if (fade > 0) {
      gl.blendFuncSeparate(gl.ONE, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      const sphere = fade * smooth(.18, .87, intro);
      use(gl, programs.body, { uCenter: center, uHalf: r * 2.3, uViewport: viewport, uBody: sphere, uAtmo: sphere });
      gl.bindVertexArray(emptyVao);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

      gl.blendFunc(gl.ONE, gl.ONE);
      const land = Math.round(globe.land * density * (r >= 80 || quality ? 1 : .55));
      use(gl, programs.particles, { uTitle: title, uRot: orientationMatrix, uCenter: center, uRadius: r, uViewport: viewport, uDpr: dpr,
        uIntro: intro, uPointer: [push.x, push.y, Math.max(0, push.value)], uAlpha: fade,
        uScale: clamp(r / 240, .62, 1) * (compact ? 1.12 : 1), uTime: clock });
      gl.bindVertexArray(particleVao);
      gl.drawArrays(gl.POINTS, 0, Math.round(globe.ocean * density));
      gl.drawArrays(gl.POINTS, globe.ocean, land);
      // Drag trails: ghost copies trail behind in proportion to angular speed.
      const trail = smooth(rotation * 3, rotation * 14, omega);
      if (trail > .01 && !reduced && quality && intro === 1) {
        trailAxis.copy(angular).divideScalar(omega);
        for (let ghost = 1; ghost <= 4; ghost++) {
          ghostOrientation.setFromAxisAngle(trailAxis, -omega * ghost * 15).multiply(orientation);
          use(gl, programs.particles, { uRot: rotationOf(ghostOrientation), uAlpha: fade * trail * .34 * (1 - ghost / 5) });
          gl.drawArrays(gl.POINTS, globe.ocean, Math.round(land * .6));
        }
      }
      drawSprites(batch.back, batch.total - batch.back);
    }
    gl.disable(gl.BLEND);
    gl.bindVertexArray(emptyVao);
    if (!nebulaFresh) {
      bindTarget(gl, targets.nebula);
      use(gl, programs.nebula, { uViewport: viewport });
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      nebulaFresh = true;
    }
    const bloom = quality;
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
    bindTarget(gl, null, gl.drawingBufferWidth, gl.drawingBufferHeight);
    gl.depthMask(true);
    gl.clear(gl.DEPTH_BUFFER_BIT);
    use(gl, programs.composite, {
      uScene: { texture: targets.scene.texture, unit: 0 },
      uBloom: { texture: targets.bloomA.texture, unit: 1 },
      uNebula: { texture: targets.nebula.texture, unit: 2 },
      uViewport: viewport, uFocus: title[0] > -1 ? [cx / cssWidth, 1 - cy / cssHeight] : [.5, .5], uParallax: [parallax.x, parallax.y],
      uBloomStrength: bloom ? .52 : 0, uNebulaStrength: 1, uBlur: 0, uFade: 1,
    });
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    return settling || (!reduced && omega > rotation * .3);
  }

  function dispose() {
    Object.values(targets).forEach(target => dropTarget(gl, target));
    Object.values(programs).forEach(({ program }) => gl.deleteProgram(program));
    [particleVao, starVao, spriteVao, emptyVao].forEach(vao => gl.deleteVertexArray(vao));
    [particleBuffer, starBuffer, spriteBuffer].forEach(buffer => gl.deleteBuffer(buffer));
  }
  return { resize, render, dispose };
}
