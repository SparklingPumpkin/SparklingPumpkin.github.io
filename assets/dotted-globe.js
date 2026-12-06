export function fibonacciAngles(index, count) {
  return [(index * .61803398875 % 1 - .5) * 360, Math.asin(2 * (index + .5) / count - 1) / (Math.PI / 180)];
}

export const GLOBE_COLORS = `
const vec3 CYAN = vec3(0.435, 0.953, 0.902);
const vec3 ICE = vec3(0.541, 0.706, 1.0);
const vec3 VIOLET = vec3(0.706, 0.549, 1.0);
const vec3 LIGHT = vec3(-0.69, 0.45, 0.54);
#define HOT_COLOR vec3(0.92, 1.0, 0.99)
#define OCEAN_DEEP vec3(0.012, 0.018, 0.04)
#define OCEAN_LIT vec3(0.03, 0.07, 0.11)`;

export const DOT_LIGHTING = `
float dustBrush(inout vec2 screen, vec3 pointer) {
  vec2 away = screen - pointer.xy;
  float distance = length(away);
  float push = pointer.z * pow(max(0.0, 1.0 - distance / 60.0), 2.0);
  screen += away / max(distance, 1.0) * push * 9.0;
  return push;
}

float globePoint(vec3 n, float depth, vec4 info, float push, float shimmer,
                 vec3 tint, vec3 ice, vec3 violet, inout float visible, out vec3 color, out float flare) {
  float light = clamp(dot(LIGHT, n) + 0.16, 0.0, 1.0);
  float strength = info.x, seed = info.y, coast = info.z, kind = info.w;
  float fresnel = 1.0 - depth;
  float dark = 1.0 - smoothstep(0.03, 0.22, light);
  float brightness;
  flare = 0.0;
  if (kind > 2.5) {
    brightness = 0.16 * (0.3 + 0.7 * fresnel) * (1.0 + 1.1 * dark);
    color = mix(ice, violet, 0.3 * dark) * brightness;
    return 1.3;
  }
  if (kind > 0.5 && kind < 1.5) {
    brightness = strength * (0.26 + 0.16 * fresnel) * (0.85 + 0.3 * light);
    color = ice * brightness;
    return 1.8;
  }
  float keep = kind > 1.5 ? 0.72 : 0.36;
  visible *= mix(1.0, step(seed, keep), dark);
  float grain = 0.62 + 0.76 * pow(fract(seed * 17.13), 1.6);
  brightness = strength * (0.5 + 0.9 * light) * grain * shimmer * (0.34 + 0.66 * smoothstep(0.0, 0.6, depth)) + push * 0.9;
  float hot = smoothstep(0.55, 1.0, brightness) * (0.5 + 0.5 * coast);
  color = mix(tint * 0.86, HOT_COLOR, hot * 0.7);
  color = mix(color, ice * 0.85, dark * 0.7);
  color += violet * pow(fresnel, 3.0) * dark * 0.5;
  color *= brightness * 1.3;
  flare = step(0.955, seed) * smoothstep(0.75, 0.95, brightness);
  return 1.2 + seed * 0.55 + brightness * 0.8 + (kind > 1.5 ? 0.25 : 0.0);
}

float globePointSize(float size, float scale, float flare, float age) {
  size *= scale * (1.0 + flare * 2.2);
  return max(size, 2.8 * (1.0 - smoothstep(.42,.93,age)));
}`;

export const DOT_PROFILE = `
float globeDot(vec2 c, float flare) {
  float d = dot(c, c);
  float core = exp(-d * mix(2.2, 14.0, flare));
  float rays = (max(0.0, 1.0 - abs(c.x) * 14.0) * (1.0 - abs(c.y)) +
                max(0.0, 1.0 - abs(c.y) * 14.0) * (1.0 - abs(c.x))) * 0.55 * flare;
  return (core + rays) * (1.0 - smoothstep(.72, 1.0, d));
}`;

export const GLOBE_SURFACE = `
vec3 globeSurface(vec3 n, vec3 tint, vec3 ice, vec3 violet, float body, float atmosphere) {
  float diffuse = dot(n, normalize(LIGHT));
  vec3 ocean = mix(OCEAN_DEEP, OCEAN_LIT, smoothstep(-0.25, 1.0, diffuse));
  float fresnel = pow(1.0 - n.z, 2.6);
  vec3 rim = tint * fresnel * smoothstep(-0.35, 0.8, diffuse) * 0.38 +
             mix(ice, violet, 0.55) * fresnel * (1.0 - smoothstep(-0.6, 0.25, diffuse)) * 0.4;
  return ocean * body + rim * atmosphere;
}

vec3 globeHalo(vec2 q, float d, vec3 tint, vec3 ice, vec3 violet) {
  float h = max(0.0, d - 1.0);
  float side = dot(q / max(d, 1e-4), normalize(LIGHT.xy));
  vec3 color = mix(mix(ice, violet, 0.5), tint, smoothstep(-0.55, 0.7, side));
  float shell = exp(-h * 15.0) * (0.2 + 0.36 * smoothstep(-0.9, 0.6, side));
  float volume = exp(-h * 3.0) * 0.075 * (1.0 - smoothstep(0.6, 1.25, h));
  shell *= 1.0 - smoothstep(0.8, 1.25, h);
  return color * (shell + volume);
}`;

export function brushState() {
  return { x: -1e4, y: -1e4, value: 0, velocity: 0 };
}

export function advanceBrush(brush, pointer, dt, reduced) {
  const target = pointer ? 1 : 0;
  if (pointer) {
    brush.x = pointer.x;
    brush.y = pointer.y;
  }
  if (reduced) {
    brush.value = target;
    brush.velocity = 0;
  } else {
    for (let left = dt; left > 0; left -= .008) {
      const h = Math.min(.008, left);
      brush.velocity += (160 * (target - brush.value) - 11 * brush.velocity) * h;
      brush.value += brush.velocity * h;
    }
  }
  return Math.abs(brush.value - target) > .003 || Math.abs(brush.velocity) > .003;
}
