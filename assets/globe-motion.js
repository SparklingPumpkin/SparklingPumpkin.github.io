// Drag, inertia and ambient rotation for the home globe. Both renderers share
// this module so the approved hand feel stays identical: ~100 s per turn,
// slow drags settle, fast flicks coast for one to two seconds, pitch is
// limited and the globe rejoins its ambient spin after a gesture.
const TAU = Math.PI * 2;
export const rotation = TAU / 100000;
const velocityWindow = 100;
const maxVelocity = .0028;
const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

export const initialYaw = 106 * Math.PI / 180;
export const initialPitch = 21 * Math.PI / 180;

export function globeRadius(width, height) {
  return Math.min(width * .60, height * .741, 480) / 2;
}

export function createGlobeMotion(surface, { ambient, onGesture, request, signal }) {
  const listen = (type, handler) => surface.addEventListener(type, handler, { signal });
  const state = { yaw: initialYaw, pitch: initialPitch, yawSpeed: rotation, pitchSpeed: 0 };
  let resumeAt = 0;
  let last = 0;
  let gesture;
  let width = 0;
  let height = 0;
  let radius = 0;

  const wrapYaw = angle => angle % TAU;
  const tilt = angle => clamp(angle, -.92, .92);

  function measure() {
    const bounds = surface.getBoundingClientRect();
    width = bounds.width;
    height = bounds.height;
    radius = globeRadius(width, height);
    return bounds;
  }

  // Advances ambient rotation and inertia. Mirrors the original render loop:
  // the clock restarts whenever the globe stops animating on its own.
  function step(time) {
    const delta = last ? clamp(time - last, 0, 45) : 0;
    if (!gesture && ambient() && time >= resumeAt) {
      const decay = Math.exp(-delta / 325);
      const travel = 325 * (1 - decay);
      const drift = state.yawSpeed - rotation;
      state.yaw = wrapYaw(state.yaw + rotation * delta + drift * travel);
      state.yawSpeed = rotation + drift * decay;
      const nextPitch = tilt(state.pitch + state.pitchSpeed * travel);
      state.pitchSpeed = Math.abs(state.pitchSpeed) < .000025 || nextPitch === state.pitch ? 0 : state.pitchSpeed * decay;
      state.pitch = nextPitch;
    }
    last = !gesture && ambient() ? time : 0;
  }

  function onGlobe(event) {
    const { left, top } = surface.getBoundingClientRect();
    return Math.hypot(event.clientX - left - width / 2, event.clientY - top - height / 2) <= radius;
  }

  function beginDrag(id) {
    surface.setPointerCapture(id);
    surface.classList.add("is-grabbing");
    onGesture();
  }

  listen("pointerdown", event => {
    if (!event.isPrimary || event.button !== 0 || !onGlobe(event)) return;
    const touch = event.pointerType === "touch";
    state.yawSpeed = state.pitchSpeed = 0;
    const point = { x: event.clientX, y: event.clientY, time: event.timeStamp };
    gesture = { id: event.pointerId, touch, dragging: !touch, samples: [point] };
    if (!touch) beginDrag(event.pointerId);
    request();
  });

  listen("pointermove", event => {
    if (!event.isPrimary) return;
    if (event.pointerType !== "touch") surface.classList.toggle("is-over-globe", onGlobe(event));
    if (gesture?.id !== event.pointerId) return;
    const point = { x: event.clientX, y: event.clientY, time: event.timeStamp };
    const previous = gesture.samples.at(-1);
    if (!gesture.dragging) {
      const dx = Math.abs(point.x - previous.x);
      const dy = Math.abs(point.y - previous.y);
      if (dy > 7 && dy > dx) {
        gesture = undefined;
        request();
        return;
      }
      if (dx < 7 || dx < 1.2 * dy) return;
      gesture.dragging = true;
      beginDrag(event.pointerId);
    }
    state.yaw = wrapYaw(state.yaw - (point.x - previous.x) / radius);
    if (!gesture.touch) state.pitch = tilt(state.pitch + (point.y - previous.y) / radius);
    gesture.samples.push(point);
    gesture.samples = gesture.samples.filter(sample => point.time - sample.time <= velocityWindow);
    request();
  });

  function finishGesture(event) {
    if (gesture?.id !== event.pointerId) return;
    const previous = gesture.samples.at(-1);
    const start = gesture.samples.find(sample => event.timeStamp - sample.time <= velocityWindow);
    const duration = start && event.timeStamp - start.time;
    if (event.type === "pointerup" && gesture.dragging && ambient() && duration > 10) {
      state.yawSpeed = clamp((start.x - previous.x) / radius / duration, -maxVelocity, maxVelocity);
      state.pitchSpeed = gesture.touch ? 0 : clamp((previous.y - start.y) / radius / duration, -maxVelocity, maxVelocity);
    }
    resumeAt = performance.now();
    if (Math.hypot(state.yawSpeed, state.pitchSpeed) < .00028) {
      state.yawSpeed = state.pitchSpeed = 0;
      resumeAt += 450;
    }
    gesture = undefined;
    surface.classList.remove("is-grabbing");
    request();
  }

  listen("pointerup", finishGesture);
  listen("pointercancel", finishGesture);
  listen("lostpointercapture", finishGesture);
  listen("pointerleave", () => surface.classList.remove("is-over-globe"));
  listen("keydown", event => {
    const nudge = { ArrowLeft: [.17, 0], ArrowRight: [-.17, 0], ArrowUp: [0, -.14], ArrowDown: [0, .14] }[event.key];
    if (!nudge) return;
    event.preventDefault();
    state.yaw = wrapYaw(state.yaw + nudge[0]);
    state.pitch = tilt(state.pitch + nudge[1]);
    state.yawSpeed = state.pitchSpeed = 0;
    resumeAt = performance.now() + 700;
    onGesture();
    request();
  });

  function sync() {
    if (!ambient()) {
      state.yawSpeed = state.pitchSpeed = 0;
      resumeAt = 0;
    }
    last = 0;
    request();
  }

  function restore(yaw, pitch) {
    if (Number.isFinite(yaw)) state.yaw = wrapYaw(yaw);
    if (Number.isFinite(pitch)) state.pitch = tilt(pitch);
  }

  function pause() { last = 0; }

  // Read-only view for tests and the page-transition code.
  Object.defineProperty(surface, "globeState", {
    configurable: true,
    get: () => ({ ...state, dragging: !!gesture?.dragging }),
  });

  return {
    state, step, measure, sync, restore, pause,
    get radius() { return radius; },
    get width() { return width; },
    get height() { return height; },
    get active() { return !!gesture; },
  };
}
