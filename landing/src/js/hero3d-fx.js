/* ==========================================================================
   hero3d-fx.js — Efectos de realismo del hero 3D
   Piso mojado que refleja, conos de luz en el aire, neblina baja, lluvia y
   rocío, corrección de color de cine y desenfoque de movimiento.
   Cada efecto es independiente y se puede apagar según el equipo.
   ========================================================================== */

/**
 * Reflejo planar del asfalto: una cámara espejada bajo el piso dibuja la escena y esa imagen
 * se mezcla sobre la calle. Fuerte en los charcos, débil en lo seco (máscara de la textura),
 * estirada hacia abajo y deformada con el relieve del asfalto.
 */
export const makeWetRoad = (THREE, Reflector, { width, length, maskTex, normalTex, repeat, scale }) => {
  const shader = {
    name: 'WetRoadReflection',
    uniforms: {
      color: { value: null }, tDiffuse: { value: null }, textureMatrix: { value: null },
      tMask: { value: maskTex }, tNormal: { value: normalTex },
      uRepeat: { value: new THREE.Vector2(...repeat) }, uOffset: { value: 0 },
      uStrength: { value: 1 },
    },
    vertexShader: /* glsl */`
      uniform mat4 textureMatrix;
      varying vec4 vRefl;
      varying vec2 vUv;
      varying float vDist;
      void main() {
        vUv = uv;
        vRefl = textureMatrix * vec4(position, 1.0);
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vDist = -mv.z;
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */`
      uniform sampler2D tDiffuse, tMask, tNormal;
      uniform vec2 uRepeat;
      uniform float uOffset, uStrength;
      varying vec4 vRefl;
      varying vec2 vUv;
      varying float vDist;
      void main() {
        vec2 tuv = vUv * uRepeat + vec2(0.0, uOffset);
        float puddle = smoothstep(0.15, 0.85, texture2D(tMask, tuv).r);
        vec3 n = texture2D(tNormal, tuv).xyz * 2.0 - 1.0;
        vec4 coord = vRefl;
        coord.xy += n.xy * mix(0.035, 0.008, puddle) * coord.w;      // el relieve deforma el reflejo
        vec3 col = vec3(0.0);
        for (int i = 0; i < 6; i++) {                                    // estirado hacia abajo
          col += texture2DProj(tDiffuse, coord + vec4(0.0, -float(i) * 0.012 * coord.w, 0.0, 0.0)).rgb;
        }
        col /= 6.0;
        float far = smoothstep(140.0, 30.0, vDist);
        float amount = mix(0.28, 0.95, puddle) * far * uStrength;
        gl_FragColor = vec4(col, amount);
      }`,
  };
  const reflector = new Reflector(new THREE.PlaneGeometry(width, length), {
    clipBias: 0.003, textureWidth: Math.round(innerWidth * scale), textureHeight: Math.round(innerHeight * scale),
    shader, multisample: 0,
  });
  reflector.material.transparent = true;
  reflector.material.depthWrite = false;
  reflector.rotation.x = -Math.PI / 2;
  return reflector;
};

const CONE_VERTEX = /* glsl */`
  uniform float uTime;
  varying float vH;
  varying float vEdge;
  varying float vDist;
  varying vec3 vLocal;
  void main() {
    vH = uv.y;                                         // 1 en la ampolleta, 0 en el piso
    vLocal = position;
    vec4 world = modelMatrix * instanceMatrix * vec4(position, 1.0);
    vec3 nW = normalize(mat3(modelMatrix * instanceMatrix) * normal);
    vec3 toCam = normalize(cameraPosition - world.xyz);
    vEdge = abs(dot(nW, toCam));                       // bordes del cono más suaves
    vec4 mv = viewMatrix * world;
    vDist = -mv.z;
    gl_Position = projectionMatrix * mv;
  }`;

const CONE_FRAGMENT = /* glsl */`
  uniform vec3 uColor;
  uniform float uTime, uOpacity;
  varying float vH;
  varying float vEdge;
  varying float vDist;
  varying vec3 vLocal;
  float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float noise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
  }
  void main() {
    float core = pow(vEdge, 1.6);                      // más denso al centro del haz
    float fall = pow(vH, 1.3) * 0.85 + 0.15;           // se apaga hacia el suelo, sin cortar en seco
    float ground = smoothstep(0.0, 0.18, vH);
    float n = noise(vLocal.xz * 1.6 + vec2(0.0, uTime * 0.35)) * 0.5 + noise(vLocal.xy * 3.1 - uTime * 0.2) * 0.5;
    float dist = smoothstep(90.0, 12.0, vDist) * smoothstep(1.5, 5.0, vDist);
    float a = core * fall * ground * (0.65 + 0.35 * n) * dist * uOpacity;
    gl_FragColor = vec4(uColor * a, a);
  }`;

/** Conos de luz visibles bajo los faroles (aditivos, con ruido que se mueve). */
export const makeLightCones = (THREE, { lamps, PERIOD, copies = 2, color = 0xffc98a, opacity = 0.32 }) => {
  const geo = new THREE.ConeGeometry(2.7, 6.6, 24, 1, true);
  geo.translate(0, -3.3, 0);                           // el vértice queda en el origen (la ampolleta)
  // uv.y de ConeGeometry ya va de 0 (base) a 1 (punta)
  const material = new THREE.ShaderMaterial({
    uniforms: { uColor: { value: new THREE.Color(color) }, uTime: { value: 0 }, uOpacity: { value: opacity } },
    vertexShader: CONE_VERTEX, fragmentShader: CONE_FRAGMENT,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
  });
  const mesh = new THREE.InstancedMesh(geo, material, lamps.length * copies);
  const dummy = new THREE.Object3D();
  let n = 0;
  for (let c = 0; c < copies; c++) {
    lamps.forEach((l) => {
      dummy.position.set(l.x + l.dir * 1.8, 6.7, -l.z - c * PERIOD);
      dummy.updateMatrix();
      mesh.setMatrixAt(n++, dummy.matrix);
    });
  }
  mesh.frustumCulled = false;
  mesh.renderOrder = 2;
  return { mesh, material };
};

/** Haz de los focos de un auto (cono horizontal hacia adelante). */
export const makeHeadlightBeam = (THREE, material) => {
  const geo = new THREE.ConeGeometry(1.6, 9, 20, 1, true);
  geo.translate(0, -4.5, 0);
  const mesh = new THREE.InstancedMesh(geo, material, 2);
  const dummy = new THREE.Object3D();
  [-0.6, 0.6].forEach((z, i) => {
    dummy.position.set(2.5, 0.66, z);
    dummy.rotation.set(0, 0, Math.PI / 2 - 0.06);      // apunta a +x (el frente del sedán), un poco al piso
    dummy.updateMatrix();
    mesh.setMatrixAt(i, dummy.matrix);
  });
  mesh.frustumCulled = false;
  mesh.renderOrder = 2;
  return mesh;
};

/** Neblina baja: un manto ruidoso a ras de suelo que se lee lejos pero no tapa el fondo. */
export const makeGroundMist = (THREE, { width, length, opacity = 0.18 }) => {
  const material = new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uOpacity: { value: opacity }, uColor: { value: new THREE.Color(0x6a7aa8) } },
    vertexShader: /* glsl */`
      varying vec2 vUv; varying float vDist;
      void main() { vUv = uv; vec4 mv = modelViewMatrix * vec4(position, 1.0); vDist = -mv.z; gl_Position = projectionMatrix * mv; }`,
    fragmentShader: /* glsl */`
      uniform float uTime, uOpacity; uniform vec3 uColor;
      varying vec2 vUv; varying float vDist;
      float hash(vec2 p) { return fract(sin(dot(p, vec2(41.3, 289.1))) * 15731.743); }
      float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
        return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }
      void main() {
        vec2 p = vUv * vec2(6.0, 140.0) + vec2(uTime * 0.05, uTime * 2.2);
        float n = noise(p) * 0.6 + noise(p * 2.3) * 0.4;
        float a = smoothstep(0.35, 0.9, n) * smoothstep(8.0, 30.0, vDist) * smoothstep(220.0, 60.0, vDist) * uOpacity;
        gl_FragColor = vec4(uColor, a);
      }`,
    transparent: true, depthWrite: false,
  });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(width, length), material);
  mesh.rotation.x = -Math.PI / 2;
  mesh.renderOrder = 3;
  return { mesh, material };
};

/**
 * Corrección de color de cine, después del bloom y antes de la salida:
 * curva fílmica suave, sombras hacia azul petróleo y altas hacia ámbar,
 * contraste, viñeta y grano fino animado. Trabaja en lineal (el OutputPass aplica ACES y sRGB).
 */
export const ColorGradeShader = {
  name: 'ColorGradeShader',
  uniforms: {
    tDiffuse: { value: null },
    uTime: { value: 0 },
    uEnabled: { value: 1 },
    uContrast: { value: 1.08 },
    uSaturation: { value: 0.95 },
    uShadowTint: { value: [0.0, 0.035, 0.05] },     // azul petróleo
    uHighlightTint: { value: [0.05, 0.02, -0.03] }, // ámbar
    uVignette: { value: 0.42 },
    uGrain: { value: 0.035 },
  },
  vertexShader: /* glsl */`
    varying vec2 vUv;
    void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: /* glsl */`
    uniform sampler2D tDiffuse;
    uniform float uTime, uEnabled, uContrast, uSaturation, uVignette, uGrain;
    uniform vec3 uShadowTint, uHighlightTint;
    varying vec2 vUv;
    float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
    void main() {
      vec4 src = texture2D(tDiffuse, vUv);
      if (uEnabled < 0.5) { gl_FragColor = src; return; }
      vec3 c = src.rgb;
      float luma = dot(c, vec3(0.2126, 0.7152, 0.0722));
      // Tinte partido: oscuro → petróleo, claro → ámbar (pesos suaves para no ensuciar)
      float shadowW = 1.0 - smoothstep(0.0, 0.35, luma);
      float highW = smoothstep(0.25, 1.2, luma);
      c += uShadowTint * shadowW * 0.6 + uHighlightTint * highW * luma;
      // Saturación y contraste alrededor de un gris medio lineal
      c = mix(vec3(luma), c, uSaturation);
      c = max(vec3(0.0), (c - 0.18) * uContrast + 0.18);
      // Viñeta
      vec2 d = vUv - 0.5;
      c *= 1.0 - uVignette * smoothstep(0.25, 0.85, dot(d, d) * 2.2);
      // Grano animado, más visible en las sombras
      float g = hash(vUv * 1024.0 + fract(uTime * 7.31) * 91.0) - 0.5;
      c += g * uGrain * (0.35 + shadowW * 0.65) * 0.25;
      gl_FragColor = vec4(c, src.a);
    }`,
};

/**
 * Panel de ajuste de color, solo con ?debug: deslizadores para cada parámetro
 * y un interruptor para comparar con y sin la corrección.
 */
export const mountGradePanel = (uniforms) => {
  const panel = document.createElement('div');
  panel.className = 'hero-debug';
  const rows = [
    ['uContrast', 'Contraste', 0.8, 1.4, 0.01],
    ['uSaturation', 'Saturación', 0.5, 1.4, 0.01],
    ['uVignette', 'Viñeta', 0, 1, 0.01],
    ['uGrain', 'Grano', 0, 0.15, 0.005],
  ];
  const toggle = document.createElement('label');
  const check = document.createElement('input');
  check.type = 'checkbox'; check.checked = true;
  check.addEventListener('change', () => { uniforms.uEnabled.value = check.checked ? 1 : 0; });
  toggle.append(check, ' Corrección de color');
  panel.append(toggle);
  rows.forEach(([key, text, min, max, step]) => {
    const label = document.createElement('label');
    const input = Object.assign(document.createElement('input'), { type: 'range', min, max, step, value: uniforms[key].value });
    const out = document.createElement('output');
    out.value = uniforms[key].value;
    input.addEventListener('input', () => { uniforms[key].value = +input.value; out.value = input.value; });
    label.append(text, input, out);
    panel.append(label);
  });
  document.body.append(panel);
};

/** Sombra de contacto: mancha oscura suave bajo un auto (barata, sirve en todos los equipos). */
export const makeContactShadow = (THREE, { length = 5.2, width = 2.3, opacity = 0.65 } = {}) => {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 128;
  const ctx = canvas.getContext('2d');
  const g = ctx.createRadialGradient(64, 64, 8, 64, 64, 64);
  g.addColorStop(0, 'rgba(0,0,0,1)'); g.addColorStop(0.55, 'rgba(0,0,0,.7)'); g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g; ctx.fillRect(0, 0, 128, 128);
  const material = new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(canvas), transparent: true, opacity, depthWrite: false });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(length, width), material);
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.y = 0.012;
  mesh.renderOrder = 1;
  return mesh;
};

/**
 * Lluvia: miles de gotas como trazos finos, animadas por completo en la GPU.
 * Se inclinan hacia la cámara según la velocidad del auto y brillan más cerca
 * de los faroles y frente a nuestros focos (donde de verdad se ven las gotas).
 */
export const makeRain = (THREE, { count, lampGap, speed }) => {
  const geo = new THREE.PlaneGeometry(0.022, 1);
  const seeds = new Float32Array(count * 3);
  for (let i = 0; i < seeds.length; i++) seeds[i] = Math.random();
  geo.setAttribute('aSeed', new THREE.InstancedBufferAttribute(seeds, 3));
  const material = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 }, uCity: { value: 0 }, uGap: { value: lampGap }, uSpeed: { value: speed },
      uWarm: { value: new THREE.Color(0xffd39a) }, uCool: { value: new THREE.Color(0x8fa3c8) },
    },
    vertexShader: /* glsl */`
      attribute vec3 aSeed;
      uniform float uTime, uCity, uGap, uSpeed;
      varying float vBright;
      varying float vAlong;
      varying float vFade;
      float lampGlow(vec3 p, float x, float phase) {
        float dz = abs(mod(p.z - uCity + phase + uGap * 0.5, uGap) - uGap * 0.5);
        float dx = p.x - x, dy = (p.y - 6.6) * 0.45;
        return exp(-(dx * dx + dz * dz + dy * dy) / 5.0);
      }
      void main() {
        const float H = 11.0, DEPTH = 44.0, FALL = 9.0;
        vec3 p = vec3(mix(-10.0, 8.0, aSeed.x), 0.0, 0.0);
        p.y = H - mod(aSeed.y * H + uTime * FALL, H);
        p.z = -46.0 + mod(aSeed.z * DEPTH + uTime * uSpeed, DEPTH);   // vienen hacia nosotros
        vec3 vel = normalize(vec3(0.0, -FALL, uSpeed * 0.45));
        float len = 0.35 + aSeed.x * 0.3;
        p += vec3(position.x, 0.0, 0.0) + vel * position.y * len;
        vAlong = uv.y;
        float headlights = smoothstep(2.6, 0.0, abs(p.x)) * smoothstep(-24.0, -4.0, p.z) * step(p.z, -2.5) * smoothstep(2.2, 0.4, p.y);
        vBright = clamp(lampGlow(p, 4.4, 0.0) + lampGlow(p, -0.1, uGap * 0.5) + headlights * 0.8, 0.0, 1.5);
        vec4 mv = viewMatrix * vec4(p, 1.0);
        vFade = smoothstep(46.0, 28.0, -mv.z) * smoothstep(2.0, 4.0, -mv.z);
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */`
      uniform vec3 uWarm, uCool;
      varying float vBright;
      varying float vAlong;
      varying float vFade;
      void main() {
        float tail = smoothstep(0.0, 0.35, vAlong) * smoothstep(1.0, 0.7, vAlong);
        float a = (0.14 + vBright * 0.75) * tail * vFade;
        vec3 col = mix(uCool * 0.6, uWarm * 1.6, clamp(vBright, 0.0, 1.0));
        gl_FragColor = vec4(col * a, a);
      }`,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  });
  const mesh = new THREE.InstancedMesh(geo, material, count);
  mesh.frustumCulled = false;
  mesh.renderOrder = 4;
  return { mesh, material };
};

/** Rocío que levantan las ruedas traseras de un auto (partículas en la GPU, ciclo continuo). */
export const makeWheelSpray = (THREE, { count = 160, pixelRatio = 1 } = {}) => {
  const geo = new THREE.BufferGeometry();
  const seeds = new Float32Array(count * 3);
  for (let i = 0; i < seeds.length; i++) seeds[i] = Math.random();
  geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(count * 3), 3));
  geo.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 3));
  const material = new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uScale: { value: 260 * pixelRatio } },
    vertexShader: /* glsl */`
      attribute vec3 aSeed;
      uniform float uTime, uScale;
      varying float vLife;
      varying float vRed;
      void main() {
        float age = fract(uTime * (1.4 + aSeed.x * 0.6) + aSeed.y);
        float side = aSeed.z < 0.5 ? -0.86 : 0.86;
        vec3 p = vec3(-1.42 - age * (2.4 + aSeed.y * 1.4),           // hacia atrás del auto
                      0.08 + age * (0.9 + aSeed.x * 0.5) - age * age * 1.1,
                      side + (aSeed.x - 0.5) * 0.5 * (0.3 + age));
        vLife = age;
        vRed = smoothstep(-1.8, -3.4, p.x);                           // lo tiñen los pilotos
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        gl_PointSize = uScale * (0.08 + age * 0.22) / -mv.z;
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */`
      varying float vLife;
      varying float vRed;
      void main() {
        float d = length(gl_PointCoord - 0.5);
        float a = smoothstep(0.5, 0.0, d) * (1.0 - vLife) * 0.22;
        vec3 col = mix(vec3(0.55, 0.6, 0.72), vec3(1.0, 0.25, 0.18), vRed * 0.7);
        gl_FragColor = vec4(col * a, a);
      }`,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  });
  const points = new THREE.Points(geo, material);
  points.frustumCulled = false;
  points.renderOrder = 4;
  return { points, material };
};

/**
 * Desenfoque de movimiento radial desde el punto de fuga, según la profundidad:
 * el interior del auto (a menos de ~4 m) queda nítido y la calle se estira hacia los bordes.
 */
export const MotionBlurShader = {
  name: 'MotionBlurShader',
  uniforms: {
    tDiffuse: { value: null }, tDepth: { value: null },
    uCenter: { value: [0.5, 0.5] }, uStrength: { value: 0.028 },
    uNear: { value: 0.05 }, uFar: { value: 400 },
  },
  vertexShader: /* glsl */`
    varying vec2 vUv;
    void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: /* glsl */`
    uniform sampler2D tDiffuse, tDepth;
    uniform vec2 uCenter;
    uniform float uStrength, uNear, uFar;
    varying vec2 vUv;
    float linearDepth(vec2 uv) {
      float z = texture2D(tDepth, uv).x * 2.0 - 1.0;
      return 2.0 * uNear * uFar / (uFar + uNear - z * (uFar - uNear));
    }
    void main() {
      vec4 base = texture2D(tDiffuse, vUv);
      float amount = smoothstep(4.0, 14.0, linearDepth(vUv)) * uStrength;
      if (amount < 0.0005) { gl_FragColor = base; return; }
      vec2 dir = (vUv - uCenter) * amount;
      vec3 sum = base.rgb;
      float weight = 1.0;
      for (int i = 1; i < 8; i++) {
        vec2 uv = vUv - dir * float(i) / 7.0;
        float k = step(4.0, linearDepth(uv));            // no arrastra el interior sobre la calle
        sum += texture2D(tDiffuse, uv).rgb * k;
        weight += k;
      }
      gl_FragColor = vec4(sum / weight, base.a);
    }`,
};
