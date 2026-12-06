import { GATHER } from "./gather-shader.js?v=1";
import { DOT_LIGHTING, DOT_PROFILE, GLOBE_COLORS, GLOBE_SURFACE } from "./dotted-globe.js?v=2";
import { LOD_RADII } from "./body-patterns.js?v=2";

const palette = `
  uniform vec3 uTint;
  uniform float uWarm;
  ${GLOBE_COLORS}
  // uWarm moves a body from the cool ice/violet scheme to the darkroom amber one.
  #undef HOT_COLOR
  #undef OCEAN_DEEP
  #undef OCEAN_LIT
  #define HOT_COLOR mix(vec3(.92, 1., .99), vec3(1., .88, .62), uWarm)
  #define OCEAN_DEEP mix(vec3(.012, .018, .04), vec3(.034, .016, .006), uWarm)
  #define OCEAN_LIT mix(vec3(.03, .07, .11), vec3(.11, .052, .018), uWarm)
  vec3 ice() { return mix(mix(ICE, uTint, .54), vec3(1., .78, .46), uWarm); }
  vec3 violet() { return mix(mix(VIOLET, uTint, .57), vec3(.88, .40, .17), uWarm); }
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
    float lean = 1.08 + .26 * sin(th * 3. + uTime * .7 + uPhase) + .09 * sin(th * 5. - uTime * .5 + uPhase * 2.);
    vec3 radial = vec3(cos(th), 0., sin(th));
    vec3 across = vec3(0., cos(lean), 0.) + radial * sin(lean);
    float ripple = .035 * sin(th * 7. + uTime * 1.3 + uPhase) + .018 * sin(th * 13. - uTime * 1.9);
    vec3 p = radial * (uRadius + ripple * .6) + across * w + vec3(0., ripple, 0.);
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
  uniform sampler2D uMap;
  uniform float uHasMap, uOpacity, uScroll, uCount, uOffset, uGlint, uLength, uWidth;
  const vec3 AMBER = vec3(1., .70, .34);
  const vec3 DEEP = vec3(.20, .095, .035);
  float box(vec2 p, vec2 h, float r) {
    vec2 d = abs(p) - h + r;
    return length(max(d, 0.)) + min(max(d.x, d.y), 0.) - r;
  }
  void main() {
    float f = vUv.x * uCount + uScroll;
    float cell = floor(f), fx = fract(f);
    float y = vUv.y, edge = min(y, 1. - y);
    float front = smoothstep(-.15, .85, vFront);
    // Sprocket holes: three per frame along both edges, see-through.
    vec2 hole = vec2((fract(f * 3.) - .5) * uLength / (uCount * 3.), (edge - .085) * uWidth);
    float holeEdge = box(hole, vec2(.034, .0105), .007);
    float aa = fwidth(holeEdge) + .0015;
    float open = 1. - smoothstep(-aa, aa, holeEdge);
    // Frame window.
    vec2 fp = vec2((fx - .5) * uLength / uCount, (y - .5) * uWidth);
    float window = box(fp, vec2(.5 * .88 * uLength / uCount, .3 * uWidth), .008);
    float inside = 1. - smoothstep(-aa, aa, window);
    float idx = mod(cell + uOffset, 8.);
    vec2 tile = vec2(mod(idx, 4.), floor(idx / 4.));
    vec2 t = vec2(1. - (fx - .06) / .88, (y - .2) / .6);
    vec2 uv = vec2((tile.x + clamp(t.x, 0., 1.)) / 4., 1. - (tile.y + 1.) / 2. + clamp(t.y, 0., 1.) / 2.);
    float lum = uHasMap > .5 ? dot(texture2D(uMap, uv).rgb, vec3(.30, .59, .11))
      : .22 + .22 * fract(sin(cell * 12.9898) * 43758.5);
    vec3 picture = mix(DEEP * .9, AMBER * .86, smoothstep(.02, .85, lum)) + vec3(.22, .16, .08) * pow(lum, 3.);
    vec3 base = DEEP * (.3 + .4 * smoothstep(.0, .2, edge)) + AMBER * .035 * smoothstep(.12, .0, abs(edge - .17));
    vec3 color = mix(base, picture, inside);
    // Rim light along the edges where the film crosses in front of the planet, plus a travelling glint.
    float rim = (1. - smoothstep(0., .09, edge)) * front * front;
    float g = abs(fract(vUv.x - uGlint + .5) - .5);
    float glint = exp(-g * g * 2600.) * front * front;
    color += AMBER * rim * .42 + vec3(1., .86, .56) * glint * (.3 + .5 * (1. - inside * .5));
    color *= mix(.5, 1., smoothstep(-.85, .4, vFront));
    float alpha = (1. - open) * mix(.40, .96, smoothstep(-.8, .35, vFront)) * uOpacity;
    gl_FragColor = vec4(color, alpha);
  }
`;
