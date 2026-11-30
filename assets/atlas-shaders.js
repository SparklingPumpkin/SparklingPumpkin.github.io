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
  attribute vec2 grain;
  uniform vec3 uTint, uLight, uPointer;
  uniform vec2 uViewport;
  uniform float uOpacity, uRadius, uDpr, uTitle;
  varying vec3 vColor;
  void main() {
    vec4 mv = modelViewMatrix * vec4(position, 1.);
    vec3 normal = normalize(mat3(modelViewMatrix) * position);
    float depth = dot(normal, normalize(-mv.xyz));
    float day = smoothstep(-.38, .82, dot(normal, uLight));
    vec4 clip = projectionMatrix * mv;
    vec2 screen = (clip.xy / clip.w * vec2(.5, -.5) + .5) * uViewport;
    vec2 away = screen - uPointer.xy;
    float distance = length(away);
    float brush = pow(max(0., 1. - distance / min(60., uRadius * 1.4)), 2.) * uPointer.z;
    clip.xy += vec2(1., -1.) * away / max(distance, 1.) * brush * min(11., uRadius * .31) * 2. / uViewport * clip.w;
    vec3 color = mix(uTint * .63, mix(uTint, vec3(1.), .34), day);
    float titleShade = 1. - .43 * uTitle * (1. - smoothstep(.03, .39, abs(normal.y)));
    vColor = color * (grain.x * (.44 + .90 * day) + brush * .75)
      * titleShade * smoothstep(-.05, .13, depth) * uOpacity;
    gl_PointSize = (1.65 + grain.y * 1.55) * clamp(uRadius / 74., .78, 1.30) * uDpr;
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
    vec3 fill = vec3(.022, .032, .062) + uTint * (.023 * day + rim * (.050 + .047 * day));
    gl_FragColor = vec4(fill, uEmphasis * .80);
  }
`;

export const cloudFragment = `
  varying vec3 vColor;
  void main() {
    float d = dot(gl_PointCoord * 2. - 1., gl_PointCoord * 2. - 1.);
    gl_FragColor = vec4(vColor * exp(-d * 3.5) * (1. - smoothstep(.71, 1., d)), 1.);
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
  uniform vec3 uTint, uLight;
  uniform float uOpacity;
  void main() {
    vec3 normal = normalize(vNormal);
    float r = length(vLocal.xy);
    float angle = atan(vLocal.y,vLocal.x);
    float phase = angle*3. + .36;
    float structure = .40 + .22 * sin(r*54.) + .19 * sin(r*121.) + .13 * sin(r*280.+phase);
    float division = smoothstep(.012,.036,abs(r-1.47)) * smoothstep(.007,.028,abs(r-1.60));
    float edge = smoothstep(1.16,1.31,r) * (1.-smoothstep(1.63,1.75,r));
    float light = .31 + .54 * smoothstep(-.78,.74,sin(angle+.44)) + abs(dot(normal,normalize(vSight))) * .15;
    gl_FragColor = vec4(uTint, structure * light * division * edge * uOpacity);
  }
`;

export const ringVertex = surfaceVertex.replace("vLocal = normalize(position);", "vLocal = position;");
