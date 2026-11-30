import { GATHER } from "./gather-shader.js?v=1";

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

export const light = [-.61, .46, .65];

export const cloudSurface = `
  uniform vec3 uTint, uLight;
  uniform float uEmphasis;
  varying vec3 vNormal, vSight;
  void main() {
    vec3 n = normalize(vNormal);
    float day = smoothstep(-.42, .83, dot(n, uLight));
    float rim = pow(1. - max(0., dot(n, normalize(vSight))), 2.8);
    vec3 fill = vec3(.016,.023,.047) + uTint * (.032 * day + rim * (.10 + day * .08));
    gl_FragColor = vec4(fill, uEmphasis * .92);
  }
`;

export const cloudVertex = `
  attribute vec3 center, grain;
  uniform vec3 uTint, uLight;
  uniform vec2 uViewport;
  uniform float uEmphasis, uRadius, uBudget, uIntro, uSeed;
  varying vec3 vColor;
  varying float vAlpha;
  varying vec2 vPoint;
  ${GATHER}
  void main() {
    vec4 world = modelMatrix * vec4(center, 1.);
    vec4 mv = viewMatrix * world;
    vec3 n = normalize(mat3(modelMatrix) * center);
    float facing = dot(n, normalize(cameraPosition - world.xyz));
    if ((uIntro >= 1. && facing <= .035) || grain.z >= 1.15 * uBudget) {
      gl_Position = vec4(2.,2.,2.,1.);
      return;
    }
    float day = smoothstep(-.54,.80,dot(n,uLight));
    vColor = mix(uTint * .64, mix(uTint, vec3(.91,.97,1.), .43), day);
    float lod = 1. - smoothstep(.77,1.15,grain.z / uBudget);
    float projected = uRadius * (.046 + .014 * grain.y);
    // Keep the entire footprint above four CSS pixels; fade instead of shrinking below it.
    float size = clamp(projected, 4.6, 6.7);
    float energy = mix(.57, 1., smoothstep(.6, 3., projected));
    vPoint = position.xy;
    vec4 clip = projectionMatrix * mv;
    float gathered = 1.;
    if (uIntro < 1.) {
      vec3 seed = dustSeed(fract(grain.z * .6180339 + uSeed));
      vec2 screen = (clip.xy / clip.w * vec2(.5, -.5) + .5) * uViewport;
      float age;
      screen = gatherPosition(screen, uViewport, seed, uIntro, age);
      clip.xy = (screen / uViewport - .5) * vec2(2., -2.) * clip.w;
      gathered = smoothstep(.27, .8, age);
    }
    float surface = (.47 + day * .84) * energy * uEmphasis * smoothstep(.035,.31,facing);
    vAlpha = grain.x * lod * mix(.52, surface, gathered);
    // Pad the sprite forward before expanding it so the solid sphere does not clip its soft edges.
    mv.z += clip.w * size / (uViewport.y * projectionMatrix[1][1]);
    vec4 padded = projectionMatrix * mv;
    clip.z = padded.z * clip.w / padded.w;
    clip.xy += vPoint * size / uViewport * clip.w;
    gl_Position = clip;
  }
`;

export const cloudFragment = `
  varying vec3 vColor;
  varying float vAlpha;
  varying vec2 vPoint;
  void main() {
    float d = dot(vPoint, vPoint);
    float core = exp(-d * 4.2);
    float glow = (core * .76 + exp(-d * 1.8) * .24) * (1. - smoothstep(.55, 1., d));
    gl_FragColor = vec4(mix(vColor, vec3(.91,.97,1.), core * .21), min(1., vAlpha * glow));
  }
`;

export const atmosphereFragment = `
  uniform vec3 uTint, uLight;
  uniform float uStrength, uEmphasis, uShellScale;
  varying vec3 vNormal, vSight;
  void main() {
    vec3 n = normalize(vNormal);
    float edge = abs(dot(n, normalize(vSight)));
    float day = smoothstep(-.45, .73, dot(n,uLight));
    float distanceFromLimb = abs(sqrt(max(0.,1. - edge*edge)) * uShellScale - 1.);
    float diffusion = exp(-distanceFromLimb * 23.) * .62 + exp(-distanceFromLimb * 11.) * .38;
    float glow = diffusion * smoothstep(0.,.25,edge) * (.44 + day * .56);
    gl_FragColor = vec4(uTint, glow * uStrength * uEmphasis);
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
