import { GATHER } from "./gather-shader.js?v=1";
import { DOT_LIGHTING, DOT_PROFILE, GLOBE_COLORS, GLOBE_SURFACE } from "./dotted-globe.js?v=2";
import { LOD_RADII } from "./body-patterns.js?v=2";

const palette = `
  uniform vec3 uTint;
  ${GLOBE_COLORS}
  vec3 ice() { return mix(ICE, uTint, .54); }
  vec3 violet() { return mix(VIOLET, uTint, .57); }
`;

export const surfaceVertex = `
  varying vec3 vLocal;
  varying vec3 vNormal;
  varying vec3 vSight;
  void main() {
    vLocal = normalize(position);
    vec4 world = modelMatrix * vec4(position, 1.);
    vNormal = normalize(mat3(modelMatrix) * normal);
    vSight = cameraPosition - world.xyz;
    gl_Position = projectionMatrix * viewMatrix * world;
  }
`;

const viewSurface = `
  varying vec3 vNormal, vSight;
  uniform float uEmphasis;
  ${palette}
  ${GLOBE_SURFACE}
  vec3 viewDirection(vec3 direction) { return normalize(mat3(viewMatrix) * direction); }
`;

export const cloudSurface = `
  ${viewSurface}
  void main() {
    vec3 n = viewDirection(vNormal);
    n.z = max(0., dot(n, viewDirection(vSight)));
    gl_FragColor = vec4(globeSurface(n, uTint, ice(), violet(), uEmphasis, uEmphasis), uEmphasis);
  }
`;

export const cloudVertex = `
  attribute vec3 center;
  attribute vec4 info;
  attribute float tier;
  uniform vec2 uViewport;
  uniform vec3 uPointer;
  uniform float uEmphasis, uRadius, uIntro, uSeed;
  varying vec3 vColor;
  varying float vFlare;
  varying vec2 vPoint;
  ${palette}
  ${DOT_LIGHTING}
  ${GATHER}
  void main() {
    vec4 mv = modelViewMatrix * vec4(center, 1.);
    vec3 n = normalize(mat3(modelViewMatrix) * center);
    float depth = dot(n, normalize(-mv.xyz));
    if (uIntro >= 1. && depth <= -.02) {
      gl_Position = vec4(2.,2.,2.,1.);
      return;
    }
    float lod = 1.0;
    ${LOD_RADII.slice(1).map(([start, end], i) =>
    `if (tier > ${i}.5) lod = smoothstep(${start}., ${end}., uRadius);`).join("\n    ")}
    vec4 clip = projectionMatrix * mv;
    vec2 screen = (clip.xy / clip.w * vec2(.5, -.5) + .5) * uViewport;
    float age = 1.;
    vec3 dust = vec3(0.);
    if (uIntro < 1.) {
      vec3 grain = dustSeed(fract(dot(center, vec3(.77, .39, .87)) * 27.1 + uSeed));
      screen = gatherPosition(screen, uViewport, grain, uIntro, age);
      dust = mix(ice(), uTint, grain.y) * (.38 + .47 * info.x);
    }
    float push = dustBrush(screen, uPointer);
    float visible = smoothstep(-.02, .10, depth);
    float gathered = smoothstep(.22, .78, age);
    vec3 color;
    float size = globePoint(n, depth, info, push, 1., uTint, ice(), violet(), visible, color, vFlare);
    vFlare *= gathered;
    float scale = clamp(uRadius / 154., .62, 1.);
    float projected = globePointSize(size, scale, vFlare, age);
    // Sample at floating-point centers; the padded quad and coverage keep small dots from flashing.
    float coreSize = max(projected, 2.2);
    float footprint = max(4.6, coreSize * 2.);
    float energy = smoothstep(.25, 2.55, projected);
    vColor = mix(dust * .56, color * visible * uEmphasis, gathered) * lod * mix(1., energy, gathered);
    vPoint = position.xy * footprint / coreSize;
    mv.z += clip.w * footprint / (uViewport.y * projectionMatrix[1][1]);
    vec4 padded = projectionMatrix * mv;
    clip.z = padded.z * clip.w / padded.w;
    clip.xy = ((screen / uViewport - .5) * vec2(2., -2.) + position.xy * footprint / uViewport) * clip.w;
    gl_Position = clip;
  }
`;

export const cloudFragment = `
  varying vec3 vColor;
  varying float vFlare;
  varying vec2 vPoint;
  ${DOT_PROFILE}
  void main() {
    float core = globeDot(vPoint, vFlare);
    float bloom = globeDot(vPoint * .5, 0.) * .07;
    gl_FragColor = vec4(vColor * (core + bloom), 1.);
  }
`;

export const atmosphereFragment = `
  ${viewSurface}
  uniform float uShellScale;
  void main() {
    vec3 n = viewDirection(vNormal), sight = viewDirection(vSight);
    vec3 limb = n - dot(n, sight) * sight;
    float d = length(limb) * uShellScale;
    float edge = max(fwidth(d), .002);
    float outside = smoothstep(1. - edge, 1. + edge, d);
    float cutoff = 1. - smoothstep(1.045, uShellScale, d);
    gl_FragColor = vec4(globeHalo(limb.xy * uShellScale, d, uTint, ice(), violet()) * uEmphasis * outside * cutoff, 1.);
  }
`;

export const ringsFragment = `
  varying vec3 vLocal, vNormal, vSight;
  uniform vec3 uTint;
  uniform float uOpacity;
  float band(float phase) {
    return sin(phase) * (1. - smoothstep(.65, 3.14, fwidth(phase)));
  }
  void main() {
    vec3 normal = normalize(vNormal);
    float r = length(vLocal.xy);
    float angle = atan(vLocal.y,vLocal.x);
    float phase = angle*3. + .36;
    float structure = .40 + .22 * band(r*54.) + .19 * band(r*121.) + .13 * band(r*280.+phase);
    float division = smoothstep(.012,.036,abs(r-1.47)) * smoothstep(.007,.028,abs(r-1.60));
    float edge = smoothstep(1.16,1.31,r) * (1.-smoothstep(1.63,1.75,r));
    float light = .31 + .54 * smoothstep(-.78,.74,sin(angle+.44)) + abs(dot(normal,normalize(vSight))) * .15;
    gl_FragColor = vec4(uTint, structure * light * division * edge * uOpacity);
  }
`;

export const ringVertex = surfaceVertex.replace("vLocal = normalize(position);", "vLocal = position;");

// Film ribbons orbiting the Photography planet. Geometry is a grid: uv.x runs around the orbit, uv.y across the film.
export const filmVertex = `
  uniform float uTime, uRadius, uWidth, uPhase;
  varying vec2 vUv;
  varying float vFront;
  void main() {
    float th = uv.x * 6.2831853;
    float w = (uv.y - .5) * uWidth;
    // Belt: the film surface stays parallel to the planet, its normal pointing radially outward.
    vec3 radial = vec3(cos(th), 0., sin(th));
    float ripple = .004 * sin(th * 6. + uTime * .6 + uPhase);
    vec3 p = radial * (uRadius + ripple) + vec3(0., w, 0.);
    vec4 world = modelMatrix * vec4(p, 1.);
    vec3 center = modelMatrix[3].xyz;
    vFront = dot(world.xyz - center, normalize(cameraPosition - center)) / (uRadius * length(modelMatrix[0].xyz));
    vUv = uv;
    gl_Position = projectionMatrix * viewMatrix * world;
  }
`;

export const filmFragment = `
  varying vec2 vUv;
  varying float vFront;
  uniform float uOpacity, uScroll, uCount, uGlint, uLength, uWidth;
  uniform vec3 uTint;
  float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float box(vec2 p, vec2 h, float r) {
    vec2 d = abs(p) - h + r;
    return length(max(d, 0.)) + min(max(d.x, d.y), 0.) - r;
  }
  // A photograph reduced to its bones: a light source, a horizon, a dark foreground.
  // Nothing is copied from the albums — this only has to read as "frames of pictures".
  vec3 exposure(float seed, vec2 uv) {
    float sky = smoothstep(0., 1., uv.y);
    float horizon = .42 + .16 * hash(vec2(seed, 3.1));
    float ground = smoothstep(horizon + .05, horizon - .02, uv.y);
    vec3 air = mix(vec3(.030, .036, .048), uTint * .34, sky);
    vec3 earth = mix(vec3(.008, .010, .014), vec3(.055, .066, .084), ground);
    vec3 color = mix(earth, air, ground * .35 + sky * .65) * 1.5;
    // One soft source, placed differently in each frame.
    vec2 sun = vec2(.20 + .60 * hash(vec2(seed, 7.7)), horizon + .06 + .30 * hash(vec2(seed, 11.3)));
    float glow = exp(-dot(uv - sun, uv - sun) * (10. + 26. * hash(vec2(seed, 5.5))));
    color += mix(uTint, vec3(1.), .45) * glow * .85;
    // A faint vignette so each frame feels composed rather than cropped.
    float edge = smoothstep(.0, .10, min(min(uv.x, 1. - uv.x), min(uv.y, 1. - uv.y)));
    return color * (.5 + .5 * edge);
  }
  void main() {
    float f = vUv.x * uCount + uScroll;
    float cell = floor(f), fx = fract(f);
    float pitch = uLength / uCount;
    float y = vUv.y, edge = min(y, 1. - y);
    float front = smoothstep(-.25, .8, vFront);
    // The orbit line, in the sector's own light rather than neutral grey.
    float spine = 1. - smoothstep(.0, .008, edge);
    // Most cells carry a print, with a few gaps so the ring still reads as hung, not extruded.
    float pick = step(.32, hash(vec2(cell, 9.1)));
    vec2 fp = vec2((fx - .5) * pitch, (y - .5) * uWidth);
    float wob = hash(vec2(cell, 2.3));
    vec2 fp2 = fp + vec2(0., (wob - .5) * .10 * uWidth);
    float field = box(fp2, vec2((.26 + .08 * wob) * pitch, (.20 + .05 * wob) * uWidth), .010 * uWidth);
    float aa = fwidth(field) + .0008;
    float inside = 1. - smoothstep(-aa, aa, field);
    // A mounted print: the paper edge picks up the sector tint, the image sits inside it.
    float rim = (1. - smoothstep(.0, .026 * uWidth + aa, abs(field))) * pick;
    vec3 paper = mix(uTint, vec3(.96), .42);
    vec3 picture = exposure(cell * 1.37 + 4.2, vec2((fx - .22) / .56, (y - .28) / .44));
    // A soft halo so each print sits in its own light instead of on a metal rail.
    float halo = exp(-dot(fp, fp) / (pitch * pitch * .17)) * .12 * pick;
    vec3 color = mix(picture, paper, rim * .9);
    color = mix(color, mix(uTint, vec3(1.), .3), spine * .75);
    color += uTint * halo;
    float g = abs(fract(vUv.x - uGlint + .5) - .5);
    float glint = exp(-g * g * 42.) * front;
    color += vec3(1.) * glint * .04;
    float alpha = (inside * pick * mix(.70, 1., front) + rim * .70 + spine * .34 * front + halo) * uOpacity;
    gl_FragColor = vec4(color, alpha);
  }
`;

