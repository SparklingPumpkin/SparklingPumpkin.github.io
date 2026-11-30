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
  uniform vec3 uLow, uHigh, uCloud, uLight;
  uniform float uSeed, uStyle, uTime, uDetail;
  varying vec3 vLocal, vNormal, vSight;
  ${noise}
  void main() {
    vec3 n = normalize(vNormal), view = normalize(vSight), p = normalize(vLocal);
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
    gl_FragColor = vec4(color, 1.);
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

export const earthFragment = `
  uniform vec3 uLight;
  uniform float uEmphasis;
  varying vec3 vNormal, vSight;
  void main() {
    vec3 normal = normalize(vNormal);
    float sun = dot(normal,uLight);
    float rim = pow(1. - max(dot(normal,normalize(vSight)),0.), 3.25);
    vec3 sea = mix(vec3(.016,.023,.052), vec3(.027,.065,.092), smoothstep(-.3,1.,sun));
    vec3 glow = mix(vec3(.39,.35,.86),vec3(.23,.88,.79),smoothstep(-.48,.5,sun));
    gl_FragColor = vec4(sea * (.75 + .25 * uEmphasis) + glow * (.38 + smoothstep(-.6,.8,sun)*.27) * rim * uEmphasis, 1.);
  }
`;

export const earthPointsVertex = `
  uniform vec3 uLight;
  uniform float uDpr, uTime, uEmphasis;
  attribute vec4 info;
  varying vec3 vColor;
  varying float vSpike;
  void main() {
    vec3 n = normalize(mat3(modelMatrix) * normalize(position));
    vec4 world = modelMatrix * vec4(position, 1.);
    vec4 mv = viewMatrix * world;
    float facing = dot(n, normalize(cameraPosition - world.xyz));
    float sun = clamp(dot(n, uLight) + .16, 0., 1.);
    float dark = 1. - smoothstep(.04, .30, sun);
    float seed = info.y, kind = info.w;
    float bright;
    float size;
    vec3 cyan = vec3(.40,.93,.84), ice = vec3(.54,.70,1.), violet = vec3(.7,.54,1.);
    float visibility = smoothstep(-.075,.20,facing);
    vec3 color;
    vSpike = 0.;
    if (kind > 2.5) {
      color = mix(ice,violet,dark*.48);
      bright = .22 + dark * .08;
      size = 1.4;
    } else if (kind > .5 && kind < 1.5) {
      color = ice;
      bright = info.x * (.14 + sun * .15);
      size = 1.38;
    } else {
      float shimmer = .94 + .06 * sin(uTime*.72 + seed*61.);
      bright = info.x * (.44 + .91 * sun) * (.60 + .69*pow(fract(seed*17.13),1.6)) * shimmer;
      bright *= .45 + .55 * smoothstep(0.,.66,facing);
      color = mix(mix(cyan,vec3(.93,1.,.98),smoothstep(.59,1.22,bright) * .62),ice,dark*.68);
      vSpike = step(.989,seed) * smoothstep(.68,1.14,bright);
      size = 1.58 + seed * .48 + bright * .7 + vSpike * 6.;
    }
    vColor = color * bright * visibility * uEmphasis;
    gl_PointSize = size * uDpr * clamp(43. / -mv.z,.36,1.27);
    gl_Position = projectionMatrix * mv;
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
  uniform float uTime, uDpr, uScale, uType;
  attribute vec4 info;
  attribute vec3 tint;
  varying vec3 vColor;
  varying float vSpike;
  void main() {
    vec3 p = position;
    if (uType == 2.) p += vec3(.14,.08,.19) * sin(p.z * .16 + uTime * .19);
    vec4 mv = modelViewMatrix * vec4(p,1.);
    vSpike = info.z;
    float fade = uType == 0. ? 1. : smoothstep(1.4,6.,-mv.z);
    float pulse = .9 + .1 * sin(uTime * (.42 + info.w) + info.w * 96.);
    vColor = tint * info.x * pulse * fade;
    float size = uType == 0. ? 1. : clamp(uScale / -mv.z, .5, 2.3);
    gl_PointSize = max(1., info.y * uDpr * size);
    gl_Position = projectionMatrix * mv;
  }
`;

export const bakeVertex = `
  varying vec2 vUV;
  void main() { vUV = uv; gl_Position = vec4(position.xy,0.,1.); }
`;

export const nebulaFragment = `
  varying vec2 vUV;
  ${noise}
  void main() {
    float lon = vUV.x * 6.2831853;
    float lat = vUV.y * 3.14159265;
    vec3 p = vec3(cos(lon)*sin(lat),cos(lat),sin(lon)*sin(lat));
    vec3 axis = normalize(vec3(.48,.86,-.11));
    float dustLane = dot(p,axis);
    float twist = fbm(p*3.1 + 6.);
    float region = fbm(p*9.5 + twist*1.45);
    float vein = fbm(p*24. + region*2.8);
    float silk = fbm(p*47. + vein*2.5);
    float lane = dustLane + (twist-.49)*.31;
    float halo = exp(-abs(lane)*4.0);
    float cloud = exp(-abs(lane + (region-.51)*.17)*8.6);
    float dust = exp(-abs(lane + (vein-.50)*.29)*14.);
    float density = smoothstep(.27,.75,region*.71+vein*.29);
    float threads = smoothstep(.29,.79,vein*.64+silk*.36);
    float rift = exp(-abs(lane - .025 + (vein-.5)*.11) * 54.) * (.24 + region*.53);
    vec3 tint = mix(vec3(.24,.079,.35),vec3(.047,.23,.33),smoothstep(.28,.65,twist+.26*p.x));
    float veil = exp(-abs(dot(p,normalize(vec3(-.2,.89,.41))) + .15 + (twist-.5)*.24)*5.);
    vec3 scatter = vec3(.013,.018,.036) + vec3(.037,.042,.084) * halo * (.36+region*.64);
    scatter += tint * (cloud*.42*density + dust*.41*threads) * (1.-rift);
    scatter += vec3(.10,.061,.14) * exp(-abs(lane-.13)*5.) * smoothstep(.46,.79,region) * .37;
    scatter += vec3(.026,.068,.107) * veil * (.32+threads*.68);
    gl_FragColor = vec4(scatter,1.);
  }
`;

export const skyVertex = `
  varying vec2 vUV;
  void main() {
    vUV = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.);
  }
`;

export const skyFragment = `
  varying vec2 vUV;
  uniform sampler2D uMap;
  void main() {
    vec3 baked = texture2D(uMap,vUV).rgb;
    gl_FragColor = vec4(baked,1.);
  }
`;

export const ringsFragment = `
  varying vec3 vLocal, vNormal, vSight;
  uniform vec3 uTint, uLight;
  void main() {
    vec3 normal = normalize(vNormal);
    float r = length(vLocal.xy);
    float angle = atan(vLocal.y,vLocal.x);
    float phase = angle*3. + .36;
    float structure = .40 + .22 * sin(r*54.) + .19 * sin(r*121.) + .13 * sin(r*280.+phase);
    float division = smoothstep(.012,.036,abs(r-1.82)) * smoothstep(.007,.028,abs(r-2.06));
    float edge = smoothstep(1.30,1.53,r) * (1.-smoothstep(2.13,2.38,r));
    float light = .31 + .54 * smoothstep(-.78,.74,sin(angle+.44)) + abs(dot(normal,normalize(vSight))) * .15;
    gl_FragColor = vec4(uTint, structure * light * division * edge);
  }
`;

export const ringVertex = surfaceVertex.replace("vLocal = normalize(position);", "vLocal = position;");
