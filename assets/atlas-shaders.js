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

export const cloudVertex = `
  attribute vec3 center;
  attribute vec3 grain;
  uniform vec3 uTint, uLight, uPointer;
  uniform vec2 uViewport;
  uniform float uOpacity, uRadius, uBudget, uTitle;
  varying vec3 vColor;
  varying float vAlpha;
  varying vec2 vPoint;
  void main() {
    vec4 mv = modelViewMatrix * vec4(center, 1.);
    vec3 normal = normalize(mat3(modelViewMatrix) * center);
    float depth = dot(normal, normalize(-mv.xyz));
    if (depth <= .02 || grain.z >= 1.15 * uBudget) {
      gl_Position = vec4(2., 2., 2., 1.);
      return;
    }
    float day = smoothstep(-.38, .82, dot(normal, uLight));
    vec4 clip = projectionMatrix * mv;
    vec2 screen = (clip.xy / clip.w * vec2(.5, -.5) + .5) * uViewport;
    vec2 away = screen - uPointer.xy;
    float distance = length(away);
    float brush = pow(max(0., 1. - distance / min(60., uRadius * 1.4)), 2.) * uPointer.z * .55;
    clip.xy += vec2(1., -1.) * away / max(distance, 1.) * brush * min(11., uRadius * .31) * 2. / uViewport * clip.w;
    vec3 color = mix(uTint * .63, mix(uTint, vec3(1.), .34), day);
    float titleShade = 1. - .43 * uTitle * (1. - smoothstep(.03, .39, abs(normal.y)));
    float limb = smoothstep(.02, .34, depth);
    float lod = 1. - smoothstep(.82, 1.15, grain.z / uBudget);
    vColor = color;
    float close = smoothstep(13., 105., uRadius);
    vAlpha = (grain.x * (.34 + .65 * day) + brush * .60) * titleShade * limb * lod * uOpacity
      * mix(.52, .78, close);
    float size = mix(4.05, 3.55, close) + grain.y * .75;
    vPoint = position.xy;
    // Keep the soft edges clear of their own curved depth surface.
    mv.z += clip.w * size / (uViewport.y * projectionMatrix[1][1]);
    vec4 padded = projectionMatrix * mv;
    clip.z = padded.z * clip.w / padded.w;
    clip.xy += vPoint * size / uViewport * clip.w;
    gl_Position = clip;
  }
`;

export const cloudSurface = `
  uniform vec3 uTint, uLight;
  uniform float uEmphasis;
  varying vec3 vNormal, vSight;
  void main() {
    float day = smoothstep(-.42, .83, dot(normalize(vNormal), uLight));
    float rim = pow(1. - max(0., dot(normalize(vNormal), normalize(vSight))), 2.8);
    vec3 fill = vec3(.023, .034, .065) + uTint * (.031 * day + rim * (.050 + .047 * day));
    gl_FragColor = vec4(fill, uEmphasis * .80);
  }
`;

export const cloudFragment = `
  varying vec3 vColor;
  varying float vAlpha;
  varying vec2 vPoint;
  void main() {
    float d = dot(vPoint, vPoint);
    float falloff = exp(-d * 1.65) * (1. - smoothstep(.35, 1., d));
    gl_FragColor = vec4(vColor, vAlpha * falloff);
  }
`;

export const atmosphereFragment = `
  uniform vec3 uTint, uLight;
  uniform float uStrength, uEmphasis;
  varying vec3 vNormal, vSight;
  void main() {
    vec3 n = normalize(vNormal);
    float edge = abs(dot(n, normalize(vSight)));
    float day = smoothstep(-.45, .73, dot(n,uLight));
    float glow = (exp(-edge * 16.) * .7 + exp(-edge * 5.) * .3) * (.28 + day * .72);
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
