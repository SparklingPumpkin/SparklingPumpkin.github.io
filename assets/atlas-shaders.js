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

const noise = `
  float hash(vec3 p) {
    p = fract(p * .3183099 + vec3(.11,.37,.73));
    p *= 17.;
    return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
  }
  float noise(vec3 p) {
    vec3 i = floor(p), f = fract(p);
    f = f*f*(3.-2.*f);
    return mix(mix(mix(hash(i),hash(i+vec3(1,0,0)),f.x),
                   mix(hash(i+vec3(0,1,0)),hash(i+vec3(1,1,0)),f.x),f.y),
               mix(mix(hash(i+vec3(0,0,1)),hash(i+vec3(1,0,1)),f.x),
                   mix(hash(i+vec3(0,1,1)),hash(i+vec3(1,1,1)),f.x),f.y),f.z);
  }
  float fbm(vec3 p) {
    return noise(p)*.54 + noise(p*2.08+3.1)*.28 + noise(p*4.29+7.7)*.13 + noise(p*8.74+1.9)*.05;
  }
`;

export const light = [-.61, .46, .65];

export const planetFragment = `
  uniform vec3 uLow, uHigh, uCloud, uLight, uPreviewLight;
  uniform float uSeed, uStyle, uTime, uDetail, uFocus;
  uniform sampler2D uPreview;
  varying vec3 vLocal, vNormal, vSight;
  ${noise}
  void main() {
    vec3 n = normalize(vNormal), view = normalize(vSight), p = normalize(vLocal);
    vec3 preview = texture2D(uPreview, p.xy * .5 + .5).rgb;
    float rim = pow(1. - max(dot(n,view), 0.), 4.);
    preview += uPreviewLight * rim * max(0., dot(n,uLight)) * .34;
    if (uFocus <= 0.) { gl_FragColor = vec4(preview, 1.); return; }
    vec3 k = p * 3.8 + uSeed;
    float ridge = noise(k * 1.65 + 9.0);
    float storm = fbm(k + ridge * .67);
    float detail = uDetail > .5 ? noise(k * 24.0 + 1.2) : .5;
    float broad = sin(p.y * 22. + (storm - .5) * 7. + noise(p * 4.2 + uSeed) * 2.2);
    float bands = sin(p.y * 72. + broad * 1.7 + storm * 8.);
    vec3 vein = k * vec3(1.22, 2.5, 1.2) + vec3(uTime * .018, 0., 0.) + storm * 1.9;
    float wisps = fbm(vein);
    float cloud = smoothstep(.49, .72, wisps);
    vec3 pigment;
    if (uStyle < .5) {
      float jet = broad * .34 + bands * .085 + storm * .86;
      pigment = mix(uLow, uHigh, smoothstep(.01, .79, jet));
      pigment = mix(pigment, uCloud, cloud * (.24 + .22 * broad));
      pigment *= .91 + detail * .22;
    } else if (uStyle < 1.5) {
      float land = smoothstep(.46, .56, storm + (detail-.5) * .045);
      float trenches = smoothstep(.015, .07, abs(storm - .51));
      pigment = mix(mix(uLow, uCloud * .66, (1.-trenches) * .55), uHigh * (.64 + ridge * .56), land);
      pigment = mix(pigment, uCloud, cloud * .56);
      float wave = sin(wisps * 136. + p.y * 11. + ridge * 2.8);
      pigment += uCloud * pow(1. - abs(wave), 5.) * smoothstep(.34,.7,wisps) * (.13 + detail * .17);
      pigment += uCloud * pow(abs(p.y), 13.) * .28;
    } else {
      float strata = sin((storm + p.y * .12) * 95. + ridge * 1.9);
      float crags = pow(1. - abs(ridge*2.-1.), 4.);
      pigment = mix(uLow, uHigh, smoothstep(.24, .64, storm + strata * .018));
      pigment *= .69 + crags * .24 + detail * .36;
      pigment += uCloud * pow(1.-abs(strata), 11.) * smoothstep(.4,.69,ridge) * .13;
    }
    float sun = dot(n, uLight);
    float facing = max(dot(n, view), 0.);
    float terminator = smoothstep(-.19, .29, sun);
    float diffuse = .10 + terminator * (.38 + max(sun, 0.) * .66);
    float glint = pow(max(dot(n, normalize(view + uLight)), 0.), 18.) * (.045 + cloud * .073);
    float limb = pow(1.-facing, 3.2);
    vec3 atmosphere = mix(uHigh, uCloud, .62);
    vec3 color = pigment * diffuse + vec3(glint) * terminator;
    color += atmosphere * limb * (.18 + .73 * smoothstep(-.38,.68,sun));
    gl_FragColor = vec4(mix(preview, color, uFocus), 1.);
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

export const sparkFragment = `
  varying vec3 vColor;
  varying float vSpike;
  void main() {
    vec2 p = gl_PointCoord * 2. - 1.;
    float d = dot(p,p);
    float core = exp(-d * mix(2.65, 17., vSpike));
    vec2 rays = exp(-abs(p) * vec2(16.)) * max(vec2(0.), 1. - abs(p.yx));
    float crosslight = (rays.x + rays.y) * vSpike * .55;
    gl_FragColor = vec4(vColor * (core + crosslight) * (1.-smoothstep(.74,1.,d)), 1.);
  }
`;

export const starsVertex = `
  uniform float uTime, uDpr, uScale, uOpacity;
  attribute vec4 info;
  attribute vec3 tint;
  varying vec3 vColor;
  varying float vSpike;
  void main() {
    vec4 mv = modelViewMatrix * vec4(position,1.);
    vSpike = info.z;
    float fade = smoothstep(1.4,6.,-mv.z);
    float pulse = .9 + .1 * sin(uTime * (.42 + info.w) + info.w * 96.);
    vColor = tint * info.x * pulse * fade * uOpacity;
    float size = clamp(uScale / -mv.z, .5, 2.3);
    gl_PointSize = max(1., info.y * uDpr * size);
    gl_Position = projectionMatrix * mv;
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
    float division = smoothstep(.012,.036,abs(r-1.82)) * smoothstep(.007,.028,abs(r-2.06));
    float edge = smoothstep(1.30,1.53,r) * (1.-smoothstep(2.13,2.38,r));
    float light = .31 + .54 * smoothstep(-.78,.74,sin(angle+.44)) + abs(dot(normal,normalize(vSight))) * .15;
    gl_FragColor = vec4(uTint, structure * light * division * edge * uOpacity);
  }
`;

export const ringVertex = surfaceVertex.replace("vLocal = normalize(position);", "vLocal = position;");
