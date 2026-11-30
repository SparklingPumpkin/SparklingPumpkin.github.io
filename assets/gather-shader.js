// The same viewport-space gather for Earth and the nine small bodies.
export const GATHER = `
vec3 dustSeed(float seed) {
  vec3 p = fract(seed * vec3(789.19,213.91,461.17));
  return fract(p + p.yzx * (17.37 + p.zxy * 11.31));
}

vec2 gatherPosition(vec2 destination, vec2 viewport, vec3 grain, float time, out float age) {
  float delay = .085 * grain.z;
  float duration = .72 + .19 * fract(grain.x * 11.7 + grain.y);
  age = clamp((time - delay) / duration, 0., 1.);
  float inv = 1. - age;
  float remaining = inv * inv * inv * inv;
  vec2 origin = viewport * mix(vec2(-.015), vec2(1.015), grain.xy);
  vec2 phase = grain.xy * 6.2831853;
  vec2 wave = sin(phase + age * (vec2(4.5, 6.) + 2. * grain.z)) - sin(phase);
  vec2 drift = wave * min(viewport.x, viewport.y) * .068 * remaining * (1. - remaining);
  return mix(destination, origin, remaining) + drift;
}
`;
