import { createModels } from "./geometry.js";

const TAU = 2 * Math.PI;
const ramp = (a, b, t) => a + (b - a) * t;
const clamp = (x, a, b) => Math.min(b, Math.max(x, a));
const ease = t => t * t * (3 - 2 * t);
const paint = ["#51e9ff", "#9d80ff", "#ff52c9", "#c9fbff"];
const shadeCount = 12;
const camera = {
  earth: [0, .01],
  eurasia: [0, .03],
  shanghai: [.11, .13],
  forest: [-.16, .32],
  chair: [-.54, .21],
  grain: [.03, -.05],
  joinery: [-.32, .19],
  structure: [-.43, .17],
  design: [-.40, .61],
};
const studyLinks = {
  grain: [
    [[-.97, -.20, .07], [1.02, -.20, .07]],
    [[-.97, .06, .07], [1.02, .06, .07]],
    [[-.97, .30, .07], [1.02, .30, .07]],
  ],
  joinery: [
    [[.16, -.12, .07], [.47, -.12, .07]],
    [[.16, .06, .07], [.47, .06, .07]],
  ],
  structure: [
    [[0, .10, .33], [-.38, .10, .33], [-.38, -.73, .33]],
    [[0, .10, .33], [.37, .10, .33], [.37, -.73, .33]],
    [[0, .10, -.33], [.37, .10, -.33], [.37, -.73, -.33]],
  ],
  design: [
    [[-.70, .07, -.36], [0, -.14, -.36], [.70, .07, -.36]],
    [[-.70, .27, -.54], [0, .06, -.54], [.70, .27, -.54]],
  ],
};

export function createRenderer(canvas, ambient) {
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;

  const count = matchMedia("(max-width: 650px)").matches ? 5550 : 9650;
  const models = createModels(count);
  const points = models.earth.map(point => [...point]);
  const bins = Array.from({ length: paint.length * shadeCount }, () => []);
  const stars = Array.from({ length: 114 }, (_, index) => [
    (index * .61803399 + .17) % 1,
    (index * .75487767 + .13) % 1,
    .20 + (index * .29996) % .73,
  ]);
  let scene = "earth";
  let from = points;
  let target = models.earth;
  let startedAt = 0;
  let frame = 0;
  let last = 0;
  let phase = .55;
  let yaw = camera.earth[0];
  let pitch = camera.earth[1];
  let baseYaw = yaw;
  let basePitch = pitch;
  let panYaw = 0;
  let panPitch = 0;
  let earth = 1;
  let fromEarth = earth;
  let latitude = 0;
  let fromLatitude = 0;
  let study = 0;
  let fromStudy = 0;
  let width = 0;
  let height = 0;
  let visible = true;
  let dragging = null;
  let hover = null;
  let pointerFade = 0;
  let pointerX = 0;
  let pointerY = 0;

  function fillDisc(x, y, radius) {
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, TAU);
    ctx.fill();
  }

  function background(cx, cy, scale, lightX, lightY) {
    ctx.clearRect(0, 0, width, height);
    const glow = ctx.createRadialGradient(cx + lightX * scale * .42, cy + lightY * scale * .42, 2,
      cx, cy, scale * 1.84);
    glow.addColorStop(0, "rgba(59,35,163,.25)");
    glow.addColorStop(.68, "rgba(50,33,120,.13)");
    glow.addColorStop(1, "rgba(22,13,61,0)");
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, width, height);

    ctx.fillStyle = "#a5aaf8";
    for (const [x, y, size] of stars) {
      ctx.globalAlpha = size * (.37 + Math.cos(phase * .8 + x * 13) * .15);
      ctx.fillRect(x * width, y * height, size + .12, size + .12);
    }
    ctx.globalAlpha = 1;
  }

  function orbit(cx, cy, scale, front) {
    for (let lane = 0; lane < 4; lane++) {
      const radius = 1.16 + lane * .11;
      const flatten = .39 + lane * .013;
      const tilt = -.35 + lane * .019;
      const begin = front ? .0 : Math.PI;
      const end = front ? Math.PI : TAU;
      const x = a => Math.cos(a) * radius;
      const y = a => Math.sin(a) * radius * flatten;
      const projectX = a => cx + (x(a) * Math.cos(tilt) - y(a) * Math.sin(tilt)) * scale;
      const projectY = a => cy + (x(a) * Math.sin(tilt) + y(a) * Math.cos(tilt)) * scale;
      ctx.beginPath();
      for (let step = 0; step <= 60; step++) {
        const a = ramp(begin, end, step / 60);
        if (step === 0) ctx.moveTo(projectX(a), projectY(a));
        else ctx.lineTo(projectX(a), projectY(a));
      }
      ctx.strokeStyle = lane === 1 ? "#8d79f8" : "#637ce9";
      const emphasis = 1 - study * .70;
      ctx.globalAlpha = (front ? .30 - lane * .023 : .29 - lane * .035) * emphasis;
      ctx.lineWidth = lane === 1 ? 1.03 : .64;
      ctx.stroke();
      for (let i = 0; i < (lane === 1 ? 48 : 22); i++) {
        const a = (i * .024 + phase * (.73 + lane * .2) + lane * 1.6) % TAU;
        if (a < begin || a > end) continue;
        const proximity = Math.max(0, 1 - Math.hypot(pointerX - projectX(a), pointerY - projectY(a)) / 105);
        ctx.globalAlpha = Math.min(1, .34 + i * .014 + proximity * pointerFade * .45) * (front ? 1 : .69) * emphasis;
        ctx.fillStyle = lane === 1 ? paint[2] : paint[lane % 2];
        fillDisc(projectX(a), projectY(a), i === 16 ? 2.2 : .75 + i * .011);
      }
    }
    ctx.globalAlpha = 1;
  }

  function connections(project) {
    const links = studyLinks[scene];
    if (!links || study < .06) return;
    ctx.setLineDash([3, 5]);
    ctx.lineDashOffset = -phase * 19;
    for (const path of links) {
      const pixels = path.map(project);
      let proximity = 0;
      ctx.beginPath();
      for (let i = 0; i < pixels.length; i++) {
        const [x, y] = pixels[i];
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
        const distance = Math.hypot(x - pointerX, y - pointerY);
        proximity = Math.max(proximity, 1 - distance / 120);
      }
      ctx.strokeStyle = paint[2];
      ctx.globalAlpha = (.35 + proximity * pointerFade * .65) * study;
      ctx.lineWidth = 1 + proximity * pointerFade * 1.6;
      ctx.stroke();
      const [x, y] = pixels.at(-1);
      ctx.fillStyle = paint[2];
      fillDisc(x, y, 2 + proximity * pointerFade * 2.8);
    }
    ctx.setLineDash([]);
    ctx.globalAlpha = 1;
  }

  function globe(cx, cy, scale, lightX, lightY) {
    const radius = scale * earth;
    if (radius < 1) return;
    const haze = ctx.createRadialGradient(cx, cy, radius * .85, cx, cy, radius * 1.22);
    haze.addColorStop(0, "rgba(61,140,255,0)");
    haze.addColorStop(.36, "rgba(72,115,255,.40)");
    haze.addColorStop(.53, "rgba(61,92,255,.10)");
    haze.addColorStop(1, "rgba(62,45,204,0)");
    ctx.fillStyle = haze;
    ctx.globalAlpha = earth;
    fillDisc(cx, cy, radius * 1.22);

    const surface = ctx.createRadialGradient(cx + lightX * radius * .61, cy + lightY * radius * .61, 0,
      cx + lightX * radius * .25, cy + lightY * radius * .25, radius * 1.19);
    surface.addColorStop(0, "#183855");
    surface.addColorStop(.65, "#121931");
    surface.addColorStop(1, "#080919");
    ctx.fillStyle = surface;
    fillDisc(cx, cy, radius);

    const rim = ctx.createLinearGradient(cx - radius, cy - radius, cx + radius, cy + radius);
    rim.addColorStop(0, "#77f1ff");
    rim.addColorStop(.53, "#655cfe");
    rim.addColorStop(1, "#a850cf");
    ctx.strokeStyle = rim;
    ctx.globalAlpha = .83 * earth;
    ctx.lineWidth = 1.1;
    ctx.stroke();
    const haloAngle = Math.atan2(lightY, lightX);
    ctx.beginPath();
    ctx.arc(cx, cy, radius + .4, haloAngle - .71, haloAngle + .71);
    ctx.lineWidth = 1.7;
    ctx.strokeStyle = "#8deaff";
    ctx.globalAlpha = earth * .62;
    ctx.stroke();
    ctx.globalAlpha = 1;
  }

  function render(time) {
    frame = 0;
    if (!visible || !width) {
      last = 0;
      return;
    }
    const delta = last ? clamp(time - last, 0, 35) : 16;
    last = time;
    const flowing = ambient();
    if (flowing) phase += delta * .00029;
    const motion = startedAt ? clamp((time - startedAt) / 1100, 0, 1) : 1;
    const progress = ease(motion);
    earth = ramp(fromEarth, scene === "earth" ? 1 : 0, progress);
    latitude = ramp(fromLatitude, scene === "eurasia" ? 1 : 0, progress);
    study = ramp(fromStudy, studyLinks[scene] ? 1 : 0, progress);
    yaw = ramp(baseYaw, camera[scene][0], progress) + panYaw;
    pitch = ramp(basePitch, camera[scene][1], progress) + panPitch;
    const cyaw = Math.cos(yaw);
    const syaw = Math.sin(yaw);
    const cpitch = Math.cos(pitch);
    const spitch = Math.sin(pitch);
    const cx = width * .50;
    const cy = height * .49;
    const scale = Math.min(width * .343, height * .44);
    const lightX = -.49 + Math.sin(phase) * .71;
    const lightY = -.54 + Math.cos(phase * 1.13) * .27;
    const lightZ = .59;
    function projectLink([x, y, z]) {
      const rx = x * cyaw + z * syaw;
      const rz = z * cyaw - x * syaw;
      const ry = y * cpitch - rz * spitch;
      const depth = y * spitch + rz * cpitch;
      const projection = 1 + depth * .078;
      return [cx + rx * scale * projection, cy - ry * scale * projection];
    }
    if (hover) {
      pointerX = hover.x;
      pointerY = hover.y;
    }
    const nextPointer = hover ? 1 : 0;
    pointerFade = Math.abs(nextPointer - pointerFade) < .015 || !flowing
      ? nextPointer : ramp(pointerFade, nextPointer, .23);

    background(cx, cy, scale, lightX, lightY);
    orbit(cx, cy, scale, false);
    globe(cx, cy, scale, lightX, lightY);
    const turbulence = Math.sin(progress * Math.PI);
    const reach = scale * .42;
    for (let i = 0; i < points.length; i++) {
      const point = points[i];
      if (startedAt) {
        const source = from[i];
        const end = target[i];
        const local = ease(clamp((motion - (i % 23) * .004) / .912, 0, 1));
        const angle = i * .014;
        const width = .10 + i % 7 * .024;
        point[0] = ramp(source[0], end[0], local) + Math.cos(angle + progress * 2.45) * turbulence * width;
        point[1] = ramp(source[1], end[1], local) + Math.sin(angle + progress * 2.45) * turbulence * width;
        point[2] = ramp(source[2], end[2], local) + Math.sin(angle * 2.3) * turbulence * .20;
        point[3] = local < .43 ? source[3] : end[3];
        point[4] = ramp(source[4], end[4], local);
      }
      const [x, y, z, color, strength] = point;
      const rx = x * cyaw + z * syaw;
      const rz = z * cyaw - x * syaw;
      const ry = y * cpitch - rz * spitch;
      const depth = y * spitch + rz * cpitch;
      if (depth < -.04 && earth > .86) continue;
      const projection = 1 + depth * .078 * (1 - earth);
      let px = cx + rx * scale * projection;
      let py = cy - ry * scale * projection;
      const dx = pointerX - px;
      const dy = pointerY - py;
      const impact = pointerFade && Math.max(0, 1 - (dx * dx + dy * dy) / (reach * reach));
      if (impact) {
        const pull = impact * impact * pointerFade * .37;
        px += dx * pull;
        py += dy * pull;
      }
      const illumination = clamp(rx * lightX - ry * lightY + depth * lightZ + .24, 0, 1);
      const cloud = .42 + .68 * illumination;
      const diffuse = ramp(.78 + depth * .11, cloud, Math.max(earth, latitude * .57));
      const shaded = strength * diffuse + impact * .48 * pointerFade + turbulence * .19;
      const shade = clamp(Math.round(shaded * (shadeCount - 1)), 0, shadeCount - 1);
      const bin = bins[color * shadeCount + shade];
      const size = .74 + (i % 11) * .059 + shade * .073 + impact * 1.12;
      bin.push(px, py, size);
    }
    for (let color = 0; color < paint.length; color++) {
      ctx.fillStyle = paint[color];
      for (let shade = 0; shade < shadeCount; shade++) {
        const bin = bins[color * shadeCount + shade];
        ctx.globalAlpha = .064 + shade * .079;
        ctx.beginPath();
        for (let i = 0; i < bin.length; i += 3) ctx.rect(bin[i], bin[i + 1], bin[i + 2], bin[i + 2]);
        ctx.fill();
        bin.length = 0;
      }
    }
    ctx.globalAlpha = 1;
    orbit(cx, cy, scale, true);
    connections(projectLink);

    if (motion === 1) startedAt = 0;
    if (flowing || startedAt || pointerFade !== nextPointer) requestFrame();
    else last = 0;
  }

  function requestFrame() {
    if (!frame && visible) frame = requestAnimationFrame(render);
  }

  function select(name) {
    if (scene === name) return;
    from = points.map(point => [...point]);
    target = models[name];
    scene = name;
    fromEarth = earth;
    fromLatitude = latitude;
    fromStudy = study;
    baseYaw = yaw;
    basePitch = pitch;
    panYaw = 0;
    panPitch = 0;
    if (ambient()) {
      startedAt = performance.now();
    } else {
      for (let i = 0; i < count; i++) points[i] = [...target[i]];
      startedAt = 0;
    }
    requestFrame();
  }

  function toLocal(event) {
    const bounds = canvas.getBoundingClientRect();
    return { x: event.clientX - bounds.left, y: event.clientY - bounds.top };
  }

  canvas.addEventListener("pointerdown", event => {
    if (!event.isPrimary || event.button !== 0) return;
    dragging = { id: event.pointerId, ...toLocal(event) };
    canvas.setPointerCapture(event.pointerId);
    canvas.classList.add("is-grabbing");
  });
  canvas.addEventListener("pointermove", event => {
    if (!event.isPrimary) return;
    const current = toLocal(event);
    hover = current;
    if (dragging?.id === event.pointerId) {
      panYaw += (current.x - dragging.x) * .0075;
      panPitch = clamp(panPitch + (current.y - dragging.y) * .006, -1.35, 1.35);
      dragging = { id: event.pointerId, ...current };
    }
    requestFrame();
  });
  canvas.addEventListener("pointerleave", () => {
    hover = null;
    requestFrame();
  });
  canvas.addEventListener("lostpointercapture", event => {
    dragging = null;
    canvas.classList.remove("is-grabbing");
    const { x, y } = toLocal(event);
    if (event.pointerType === "touch" || x < 0 || x > width || y < 0 || y > height) hover = null;
    requestFrame();
  });

  function nudge(x, y) {
    panYaw += x;
    panPitch = clamp(panPitch + y, -1.35, 1.35);
    requestFrame();
  }

  function resize() {
    const bounds = canvas.getBoundingClientRect();
    width = bounds.width;
    height = bounds.height;
    const dpr = Math.min(window.devicePixelRatio || 1, 1.6);
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    requestFrame();
  }

  function syncMotion() {
    if (!ambient() && startedAt) {
      for (let i = 0; i < count; i++) points[i] = [...target[i]];
      startedAt = 0;
    }
    requestFrame();
  }

  if ("ResizeObserver" in window) new ResizeObserver(resize).observe(canvas);
  else window.addEventListener("resize", resize);
  if ("IntersectionObserver" in window) {
    new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      if (!visible) last = 0;
      requestFrame();
    }).observe(canvas);
  }
  resize();
  return { select, nudge, syncMotion };
}
