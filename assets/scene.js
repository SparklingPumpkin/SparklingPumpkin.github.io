(() => {
  const canvas = document.querySelector(".scene-canvas");
  const stage = canvas.parentElement;
  const poster = stage.querySelector(".scene-poster");
  const figure = stage.closest("figure");
  const controls = figure.querySelector(".scene-controls");
  const buttons = [...controls.querySelectorAll("button")];
  const context = canvas.getContext("2d");
  if (!context) return;

  const sceneDescription = poster.alt;
  const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
  const finePointer = matchMedia("(any-hover: hover) and (any-pointer: fine)");
  const colors = [
    "#9d80cd", // Wall
    "#be9de1", // Structure
    "#c48fc6", // Floor
    "#e6b69f", // Wood and book covers
    "#ff9570", // Query match
    "#ffd498", // Highlights
    "#a4c4ba", // Foliage
  ];
  const points = [];
  let seed = 83;

  function random() {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  }

  function jitter(amount) {
    return (random() - .5) * amount;
  }

  function point(x, y, z, color, strength) {
    const angle = random() * Math.PI * 2;
    const distance = (.22 + random() ** .85 * .86) * (color === 4 ? .72 : 1);
    points.push({
      x, y, z, color, strength,
      radius: .69 + random() ** 2 * 1.42,
      dx: Math.cos(angle) * distance + jitter(.34),
      dy: jitter(2.05) + .33,
      dz: Math.sin(angle) * distance + jitter(.44),
    });
  }

  function line(start, end, color, density = 31, strength = .74) {
    const delta = end.map((coordinate, index) => coordinate - start[index]);
    const count = Math.max(2, Math.ceil(Math.hypot(...delta) * density));
    for (let index = 0; index <= count; index++) {
      const t = index / count;
      const [x, y, z] = start.map((coordinate, axis) => coordinate + delta[axis] * t + jitter(.022));
      point(x, y, z, color, strength * (.6 + random() * .4));
    }
  }

  function plane(start, u, v, color, count, strength = .62) {
    for (let index = 0; index < count; index++) {
      const s = random();
      const t = random();
      const [x, y, z] = start.map((coordinate, axis) => coordinate + u[axis] * s + v[axis] * t + jitter(.045));
      point(x, y, z, color, strength * (.25 + random() * .75));
    }
  }

  function box(x, y, z, width, height, depth, color, density) {
    const left = x - width / 2;
    const rear = z - depth / 2;
    const top = y + height;
    const front = z + depth / 2;
    const right = x + width / 2;
    plane([left, top, rear], [width, 0, 0], [0, 0, depth], color, Math.ceil(width * depth * density));
    plane([left, y, front], [width, 0, 0], [0, height, 0], color, Math.ceil(width * height * density));
    plane([right, y, rear], [0, 0, depth], [0, height, 0], color, Math.ceil(depth * height * density));
    line([left, top, front], [right, top, front], color);
    line([right, top, front], [right, top, rear], color);
    line([right, y, front], [right, top, front], color);
  }

  function drawRoom() {
    plane([-2.5, 0, -2.1], [5, 0, 0], [0, 0, 4.2], 2, 980, .62);
    plane([-2.5, -.13, 2.1], [5, 0, 0], [0, .13, 0], 0, 145, .52);
    plane([2.5, -.13, -2.1], [0, 0, 4.2], [0, .13, 0], 0, 135, .52);
    plane([-2.5, 0, -2.1], [0, 2.8, 0], [0, 0, 4.2], 0, 850, .48);
    plane([-2.5, 0, -2.1], [5, 0, 0], [0, 2.8, 0], 0, 1050, .49);

    line([-2.5, 2.8, 2.1], [-2.5, 2.8, -2.1], 1);
    line([-2.5, 2.8, -2.1], [2.5, 2.8, -2.1], 1);
    line([-2.5, 0, 2.1], [-2.5, 2.8, 2.1], 1);
    line([-2.5, 0, -2.1], [-2.5, 2.8, -2.1], 0);
    line([2.5, 0, -2.1], [2.5, 2.8, -2.1], 1);
    line([-2.5, 0, 2.1], [2.5, 0, 2.1], 1);
    line([2.5, 0, 2.1], [2.5, 0, -2.1], 1);

    for (let row = 0; row < 11; row++) {
      const z = -1.93 + row * .36;
      line([-2.48, .006, z], [2.5, .006, z], 2, 22, .38);
    }

    // Window and framed print.
    const wall = -2.47;
    const windowFront = 1.29;
    const windowRear = -.71;
    for (const y of [1.05, 1.72, 2.39]) {
      line([wall, y, windowRear], [wall, y, windowFront], 1, 40, .85);
    }
    for (const z of [windowRear, .29, windowFront]) {
      line([wall, 1.05, z], [wall, 2.39, z], 1, 40, .85);
    }
    plane([wall, 1.05, windowRear], [0, 1.34, 0], [0, 0, 2], 1, 140, .36);
    box(.30, 1.57, -2.03, 1.13, .81, .08, 2, 130);
    line([-.09, 1.78, -1.965], [.22, 2.12, -1.965], 5, 39);
    line([.22, 2.12, -1.965], [.63, 1.78, -1.965], 5, 39);

    // Bookshelf.
    for (const y of [.14, .76, 1.37, 1.98]) {
      box(-1.37, y, -1.74, 1.39, .08, .54, 3, 74);
    }
    for (const x of [-2.06, -.67]) {
      box(x, 0, -1.74, .085, 2.08, .54, 3, 64);
    }
    for (let shelf = 0; shelf < 3; shelf++) {
      for (let book = 0; book < 7; book++) {
        const x = -1.94 + book * .16 + jitter(.041);
        const height = .23 + random() * .26;
        box(x, .23 + shelf * .61, -1.69, .095 + random() * .046, height, .25, book % 3 === 0 ? 5 : 1, 35);
      }
    }

    // Reading chair and rug.
    plane([-.97, .025, -.88], [2.35, 0, 0], [0, 0, 2.37], 1, 405, .58);
    for (const z of [-.88, -.81, 1.42, 1.49]) {
      line([-.97, .028, z], [1.38, .028, z], 1, 38, .66);
    }
    box(.05, .34, .22, 1.25, .27, 1.14, 4, 230);
    box(.05, .53, -.31, 1.23, .76, .23, 4, 250);
    box(-.56, .53, .22, .18, .34, 1.14, 4, 200);
    box(.66, .53, .22, .18, .34, 1.14, 4, 200);
    for (const x of [-.46, .56]) {
      for (const z of [-.23, .65]) box(x, .035, z, .087, .32, .10, 3, 56);
    }
    line([-.40, .66, .78], [.50, .66, .78], 5, 38, .9);
    line([-.49, 1.29, -.18], [.59, 1.29, -.18], 5, 41, .92);

    // Side table, lamp, and plant.
    box(1.43, .53, .05, .68, .08, .62, 3, 170);
    box(1.43, .035, .05, .16, .5, .16, 3, 74);
    box(1.44, .61, .03, .27, .035, .22, 5, 95);
    line([1.52, .65, -.01], [1.52, 1.30, -.01], 5, 51);
    for (let index = 0; index < 240; index++) {
      const angle = random() * Math.PI * 2;
      const y = 1.24 + random() * .32;
      const radius = .24 - (y - 1.24) * .34;
      point(1.52 + Math.cos(angle) * radius, y, -.01 + Math.sin(angle) * radius, 5, .52 + random() * .37);
    }
    box(1.72, .02, -1.49, .45, .31, .45, 3, 96);
    for (let leaf = 0; leaf < 9; leaf++) {
      const angle = leaf * 2.4;
      const x = Math.cos(angle) * (.20 + random() * .46);
      const z = Math.sin(angle) * (.20 + random() * .46);
      const h = .48 + random() * .68;
      line([1.72, .30, -1.49], [1.72 + x, h, -1.49 + z], 6, 35, .90);
      for (let index = 0; index < 18; index++) {
        const t = .58 + random() * .42;
        point(1.72 + x * t + jitter(.18), .30 + (h - .30) * t + jitter(.14), -1.49 + z * t + jitter(.17), 6, .55 + random() * .34);
      }
    }

    // Sparse samples around the captured volume.
    for (let index = 0; index < 165; index++) {
      const angle = random() * Math.PI * 2;
      const radius = 2.55 + random() * .7;
      point(Math.cos(angle) * radius, random() ** 2 * 1.30 - .14, Math.sin(angle) * radius, random() < .86 ? 1 : 5, .17 + random() * .49);
    }
  }

  drawRoom();
  const projected = points.map((p, index) => ({ p, index, x: 0, y: 0, depth: 0 }));
  let width = 0;
  let height = 0;
  let scale = 1;
  let view = "scene";
  let scattered = reducedMotion.matches ? 0 : .31;
  let offsetX = 0;
  let offsetY = 0;
  let pointerX = 0;
  let pointerY = 0;
  let frame = 0;
  let previousTime = 0;

  function render() {
    const yaw = .67 + offsetX * .25;
    const tilt = .44 + offsetY * .14;
    const cosYaw = Math.cos(yaw);
    const sinYaw = Math.sin(yaw);
    const cosTilt = Math.cos(tilt);
    const sinTilt = Math.sin(tilt);
    const unit = width * .126;
    context.clearRect(0, 0, width, height);

    for (const item of projected) {
      const { p } = item;
      const x = p.x + p.dx * scattered;
      const y = p.y + p.dy * scattered;
      const z = p.z + p.dz * scattered;
      const rotatedX = x * cosYaw - z * sinYaw;
      const rotatedZ = x * sinYaw + z * cosYaw;
      item.depth = rotatedZ * cosTilt + (y - 1.12) * sinTilt;
      const perspective = 1 + item.depth * .036;
      item.x = width * .51 + rotatedX * unit * perspective;
      item.y = height * .51 + (rotatedZ * sinTilt - (y - 1.12) * cosTilt) * unit * perspective;
    }

    projected.sort((a, b) => a.depth - b.depth || a.index - b.index);
    for (const item of projected) {
      const { p } = item;
      const color = colors[p.color];
      const isMatch = p.color === 4;
      const size = p.radius * Math.max(.56, width / 655) * (1 + item.depth * .07) * (isMatch ? 1.18 : 1);
      const opacity = p.strength * (1 - scattered * (isMatch ? .53 : .22));
      if (isMatch && scattered < .95) {
        context.fillStyle = "#f55f62";
        context.globalAlpha = opacity * .11 * (1 - scattered);
        context.beginPath();
        context.arc(item.x, item.y, size * 3.2, 0, 2 * Math.PI);
        context.fill();
      }
      context.fillStyle = color;
      context.globalAlpha = opacity;
      context.beginPath();
      context.arc(item.x, item.y, size, 0, 2 * Math.PI);
      context.fill();
    }
  }

  function animate(time) {
    frame = 0;
    const elapsed = previousTime ? time - previousTime : 16;
    const target = view === "observations" ? 1 : 0;
    const easing = 1 - Math.exp(-elapsed / 119);
    const moving = Math.abs(target - scattered) + Math.abs(pointerX - offsetX) + Math.abs(pointerY - offsetY) > .002;
    if (reducedMotion.matches || !moving) {
      scattered = target;
      offsetX = 0;
      offsetY = 0;
      if (!reducedMotion.matches) {
        offsetX = pointerX;
        offsetY = pointerY;
      }
      previousTime = 0;
    } else {
      scattered += (target - scattered) * easing;
      offsetX += (pointerX - offsetX) * easing;
      offsetY += (pointerY - offsetY) * easing;
      previousTime = time;
      requestFrame();
    }
    render();
  }

  function requestFrame() {
    if (!frame) frame = requestAnimationFrame(animate);
  }

  function resize() {
    const bounds = stage.getBoundingClientRect();
    scale = Math.min(devicePixelRatio || 1, 2);
    width = bounds.width;
    height = bounds.height;
    canvas.width = Math.round(width * scale);
    canvas.height = Math.round(height * scale);
    context.setTransform(scale, 0, 0, scale, 0, 0);
    render();
  }

  canvas.hidden = false;
  resize();
  stage.classList.add("is-live");
  controls.hidden = false;
  if ("ResizeObserver" in window) new ResizeObserver(resize).observe(stage);
  else window.addEventListener("resize", resize);
  requestFrame();

  for (const button of buttons) {
    button.addEventListener("click", () => {
      view = button.dataset.view;
      figure.dataset.view = view;
      poster.alt = view === "observations"
        ? "Scattered point samples from multiple observations of a room."
        : sceneDescription;
      for (const toggle of buttons) toggle.setAttribute("aria-pressed", toggle === button);
      requestFrame();
    });
  }

  stage.addEventListener("pointermove", event => {
    if (reducedMotion.matches || !finePointer.matches || event.pointerType === "touch") return;
    const bounds = stage.getBoundingClientRect();
    pointerX = ((event.clientX - bounds.left) / bounds.width - .5) * 2;
    pointerY = ((event.clientY - bounds.top) / bounds.height - .5) * 2;
    requestFrame();
  });

  function resetPointer() {
    pointerX = 0;
    pointerY = 0;
    requestFrame();
  }

  stage.addEventListener("pointerleave", resetPointer);
  reducedMotion.addEventListener("change", resetPointer);
})();
