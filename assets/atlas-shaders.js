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

export const lineSurface = `
  uniform vec3 uTint, uLight;
  uniform float uEmphasis;
  uniform int uPattern;
  varying vec3 vLocal, vNormal, vSight;

  vec2 footprintLine(float phase, float footprint) {
    float d = abs(fract(phase + .5) - .5);
    float aa = max(.001, footprint * .52);
    float core = 1. - smoothstep(max(0., .043 - aa), .043 + aa, d);
    float halo = 1. - smoothstep(.034, .185 + aa, d);
    return vec2(core, halo) * (1. - smoothstep(.26, .72, footprint));
  }

  vec2 trace(float phase, float footprint) {
    float lod = smoothstep(.18, .42, footprint);
    if (lod == 0.) return footprintLine(phase, footprint);
    return mix(footprintLine(phase, footprint), footprintLine(phase*.5, footprint*.5), lod);
  }

  vec2 trace(float phase) {
    return trace(phase, fwidth(phase));
  }

  void main() {
    vec3 p = normalize(vLocal);
    vec2 lines;
    if (uPattern == 0) {
      // Topographic contours.
      float terrain = sin(p.x*3.1 + p.z*1.6) * cos(p.y*3.3 - p.z*2.7);
      lines = trace(4.6*p.y + 1.35*terrain + .31*sin(dot(p,vec3(7.,5.,4.))));
    } else if (uPattern == 1) {
      // Flow field.
      lines = trace(5.8*p.y + 1.12*sin(3.8*p.z + p.x) + .62*p.x*p.z);
    } else if (uPattern == 2) {
      // Interlocking circuitry.
      vec3 q = vec3(p.x*.8 + p.z*.6, p.y, p.z*.8 - p.x*.6);
      vec2 a = trace(4.7*q.x + .21*sin(10.*q.y));
      vec2 b = trace(4.9*q.y) * smoothstep(.18,.64,abs(sin(14.*q.x)));
      lines = max(a, b*.62);
    } else if (uPattern == 3) {
      // Meridians and parallels; derive the angular footprint without its branch cut.
      float longitude = atan(p.z,p.x);
      float angularFootprint = 2.55 * length(fwidth(p.xz)) / max(.05, length(p.xz));
      lines = max(trace(longitude * (8. / 3.14159265), angularFootprint)*.66, trace(5.2*p.y));
    } else if (uPattern == 4) {
      // Inclined interference fringes.
      lines = trace(4.5*(p.y+p.x*.47) + 1.2*cos(p.z*4.4-p.y*1.7)
                    + .43*sin(p.x*5.2+p.y*4.));
    } else if (uPattern == 5) {
      // Curved ridges.
      lines = trace(6.6 * (p.x*.22+p.y*.63-p.z*.74) + .88*sin(5.*p.x*p.y+2.6*p.z));
    } else if (uPattern == 6) {
      // Paired, gently displaced sound waves.
      float wave = 4.65*p.y + .91*sin(2.9*p.x-3.8*p.z) + .29*sin(7.*p.x+3.*p.z);
      lines = max(trace(wave), trace(wave + .18)*.43);
    } else if (uPattern == 7) {
      // Organic brush contours.
      lines = trace(3.9*p.z + .94*sin(3.4*p.x+3.*p.y)
                    + .44*cos(6.3*p.y-2.1*p.z) + .23*sin(dot(p,vec3(9.,3.,5.))));
    } else {
      // Lens-like concentric rings, crossed by faint diagonal guides.
      vec3 center = normalize(vec3(.4,.58,.68));
      float radial = acos(clamp(dot(p,center),-.999,.999));
      lines = max(trace(3.8*radial + .23*p.y), trace(3.2*(p.x+p.y))*.38);
    }

    vec3 n = normalize(vNormal);
    float day = smoothstep(-.48, .85, dot(n,uLight));
    float edge = max(0., dot(n, normalize(vSight)));
    float rim = pow(1. - edge, 3.);
    vec3 fill = vec3(.015,.021,.045) + uTint * (.044*day + .145*rim);
    vec3 core = mix(uTint, vec3(.88,.96,1.), .35 * day);
    vec3 emission = core * .90 * lines.x + uTint * .25 * lines.y;
    gl_FragColor = vec4(fill + emission * (.47+.53*day) * smoothstep(.03,.25,edge), uEmphasis);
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
    float glow = smoothstep(.01,.43,edge) * (.23 + day * .66);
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
