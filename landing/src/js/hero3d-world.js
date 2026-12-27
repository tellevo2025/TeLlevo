/* ==========================================================================
   hero3d-world.js — La avenida del hero 3D: piezas repetidas por instancias
   (InstancedMesh) y materiales PBR generados por código.

   Todo se arma con una semilla fija, así la ciudad es siempre la misma, y se
   repite cada PERIOD metros: el grupo se mueve hacia la cámara y al dar la
   vuelta el tramo que aparece es idéntico, sin cortes.
   ========================================================================== */

/** Generador pseudoaleatorio con semilla (mulberry32): misma ciudad en cada visita. */
export const seeded = (seed) => () => {
  let t = (seed += 0x6d2b79f5);
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

const makeCanvas = (size) => {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  return [canvas, canvas.getContext('2d')];
};

/** Mapa normal a partir de un mapa de alturas en escala de grises (operador de Sobel). */
const heightToNormal = (ctx, size, strength) => {
  const src = ctx.getImageData(0, 0, size, size).data;
  const [canvas, out] = makeCanvas(size);
  const img = out.createImageData(size, size);
  const h = (x, y) => src[(((y + size) % size) * size + ((x + size) % size)) * 4] / 255;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dx = (h(x + 1, y - 1) + 2 * h(x + 1, y) + h(x + 1, y + 1)) - (h(x - 1, y - 1) + 2 * h(x - 1, y) + h(x - 1, y + 1));
      const dy = (h(x - 1, y + 1) + 2 * h(x, y + 1) + h(x + 1, y + 1)) - (h(x - 1, y - 1) + 2 * h(x, y - 1) + h(x + 1, y - 1));
      const nx = -dx * strength, ny = -dy * strength, nz = 1;
      const len = Math.hypot(nx, ny, nz);
      const i = (y * size + x) * 4;
      img.data[i] = (nx / len * 0.5 + 0.5) * 255;
      img.data[i + 1] = (ny / len * 0.5 + 0.5) * 255;
      img.data[i + 2] = (nz / len * 0.5 + 0.5) * 255;
      img.data[i + 3] = 255;
    }
  }
  out.putImageData(img, 0, 0);
  return canvas;
};

const toTexture = (THREE, canvas, { color = false, repeat = [1, 1] } = {}) => {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(...repeat);
  tex.anisotropy = 8;
  if (color) tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
};

/**
 * Asfalto de 4 × 4 m: árido fino, grietas, parches y charcos.
 * La rugosidad es alta en lo seco y casi cero en los charcos (ahí se ve el reflejo).
 */
export const asphaltMaps = (THREE, rand, size = 512) => {
  const [albedo, a] = makeCanvas(size);
  const [height, h] = makeCanvas(size);
  const [rough, r] = makeCanvas(size);
  const [puddle, p] = makeCanvas(size);
  a.fillStyle = '#2a2d36'; a.fillRect(0, 0, size, size);
  h.fillStyle = '#808080'; h.fillRect(0, 0, size, size);
  r.fillStyle = '#c8c8c8'; r.fillRect(0, 0, size, size);
  p.fillStyle = '#000'; p.fillRect(0, 0, size, size);
  // Parches de reparación, un poco más oscuros y lisos
  for (let i = 0; i < 5; i++) {
    const w = 40 + rand() * 120, hh = 30 + rand() * 90, x = rand() * size, y = rand() * size;
    a.fillStyle = `rgba(18,20,26,${0.35 + rand() * 0.3})`; a.fillRect(x, y, w, hh);
    r.fillStyle = 'rgba(150,150,150,.6)'; r.fillRect(x, y, w, hh);
    h.fillStyle = 'rgba(140,140,140,.5)'; h.fillRect(x, y, w, hh);
  }
  // Árido: miles de piedrecitas claras y oscuras
  for (let i = 0; i < 14000; i++) {
    const x = rand() * size, y = rand() * size, s = 0.6 + rand() * 1.4, v = rand();
    a.fillStyle = v > 0.5 ? `rgba(120,124,136,${0.15 + rand() * 0.25})` : `rgba(8,9,12,${0.2 + rand() * 0.3})`;
    a.fillRect(x, y, s, s);
    h.fillStyle = v > 0.5 ? 'rgba(200,200,200,.5)' : 'rgba(40,40,40,.5)'; h.fillRect(x, y, s, s);
  }
  // Grietas: caminatas aleatorias que se ramifican
  const crack = (x, y, ang, len, w) => {
    a.strokeStyle = 'rgba(6,7,10,.85)'; h.strokeStyle = 'rgba(10,10,10,.9)'; r.strokeStyle = 'rgba(230,230,230,1)';
    [a, h, r].forEach((c) => { c.lineWidth = w; c.beginPath(); c.moveTo(x, y); });
    for (let i = 0; i < len; i++) {
      ang += (rand() - 0.5) * 0.8; x += Math.cos(ang) * 4; y += Math.sin(ang) * 4;
      [a, h, r].forEach((c) => c.lineTo(x, y));
      if (rand() < 0.04 && w > 0.8) crack(x, y, ang + (rand() - 0.5) * 2, len * 0.4, w * 0.6);
    }
    [a, h, r].forEach((c) => c.stroke());
  };
  for (let i = 0; i < 6; i++) crack(rand() * size, rand() * size, rand() * Math.PI * 2, 30 + rand() * 60, 1.6);
  // Charcos: manchas suaves (máscara blanca = agua)
  for (let i = 0; i < 9; i++) {
    const x = rand() * size, y = rand() * size, rad = 25 + rand() * 70;
    const g = p.createRadialGradient(x, y, rad * 0.2, x, y, rad);
    g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.7, 'rgba(255,255,255,.6)'); g.addColorStop(1, 'rgba(255,255,255,0)');
    p.fillStyle = g; p.beginPath(); p.ellipse(x, y, rad, rad * (0.5 + rand() * 0.5), rand() * 3, 0, Math.PI * 2); p.fill();
    const gr = r.createRadialGradient(x, y, rad * 0.2, x, y, rad);
    gr.addColorStop(0, 'rgba(20,20,20,1)'); gr.addColorStop(1, 'rgba(20,20,20,0)');
    r.fillStyle = gr; r.beginPath(); r.ellipse(x, y, rad, rad * 0.7, 0, 0, Math.PI * 2); r.fill();
    a.fillStyle = 'rgba(6,8,14,.35)'; a.beginPath(); a.ellipse(x, y, rad * 0.8, rad * 0.55, 0, 0, Math.PI * 2); a.fill();
  }
  return { albedo, normal: heightToNormal(h, size, 2.2), rough, puddle };
};

/** Ladrillo real: 21,5 × 6,5 cm con junta de 1 cm. La textura cubre 1 × 1 m. */
export const brickMaps = (rand, size = 512) => {
  const [albedo, a] = makeCanvas(size);
  const [rough, r] = makeCanvas(size);
  const px = size / 1;                         // píxeles por metro
  const bw = 0.215 * px, bh = 0.065 * px, joint = 0.01 * px;
  a.fillStyle = '#4a4744'; a.fillRect(0, 0, size, size);          // mortero
  r.fillStyle = '#f0f0f0'; r.fillRect(0, 0, size, size);
  const rows = Math.ceil(size / (bh + joint));
  for (let row = 0; row < rows; row++) {
    const y = row * (bh + joint);
    const off = row % 2 ? (bw + joint) / 2 : 0;
    for (let x = -off; x < size; x += bw + joint) {
      const tone = 0.75 + rand() * 0.35;
      const red = 120 * tone, green = 62 * tone, blue = 48 * tone;
      a.fillStyle = `rgb(${red | 0},${green | 0},${blue | 0})`;
      a.fillRect(x, y, bw, bh);
      r.fillStyle = `rgb(${(190 + rand() * 40) | 0},0,0)`;
      r.fillRect(x, y, bw, bh);
      // Desgaste en las aristas
      a.fillStyle = 'rgba(0,0,0,.12)'; a.fillRect(x, y + bh - 2, bw, 2);
    }
  }
  for (let i = 0; i < 4000; i++) {
    a.fillStyle = `rgba(${rand() > 0.5 ? '255,240,220' : '0,0,0'},${rand() * 0.08})`;
    a.fillRect(rand() * size, rand() * size, 2, 2);
  }
  return { albedo, rough };
};

/** Metal pintado de los postes: azul noche, con óxido que sube desde la base y en los bordes. */
export const poleMaps = (rand, size = 256) => {
  const [albedo, a] = makeCanvas(size);
  const [rough, r] = makeCanvas(size);
  a.fillStyle = '#2b3a5c'; a.fillRect(0, 0, size, size);
  r.fillStyle = '#707070'; r.fillRect(0, 0, size, size);
  const g = a.createLinearGradient(0, size, 0, size * 0.65);           // v = 0 es la base
  g.addColorStop(0, 'rgba(110,62,30,.85)'); g.addColorStop(1, 'rgba(110,62,30,0)');
  a.fillStyle = g; a.fillRect(0, 0, size, size);
  for (let i = 0; i < 900; i++) {
    const y = size - Math.pow(rand(), 2.4) * size, x = rand() * size, s = 1 + rand() * 4;
    a.fillStyle = `rgba(${120 + rand() * 40},${60 + rand() * 20},${25},${0.3 + rand() * 0.5})`;
    a.fillRect(x, y, s, s);
    r.fillStyle = 'rgba(230,230,230,.8)'; r.fillRect(x, y, s, s);
  }
  return { albedo, rough };
};

/** Rayones finos en el barniz de los autos (rugosidad del clearcoat). */
export const scratchMap = (rand, size = 512) => {
  const [canvas, c] = makeCanvas(size);
  c.fillStyle = '#141414'; c.fillRect(0, 0, size, size);
  c.lineCap = 'round';
  for (let i = 0; i < 260; i++) {
    const x = rand() * size, y = rand() * size, len = 8 + rand() * 60, ang = rand() * Math.PI;
    c.strokeStyle = `rgba(255,255,255,${0.15 + rand() * 0.35})`; c.lineWidth = 0.4 + rand() * 0.8;
    c.beginPath(); c.moveTo(x, y); c.quadraticCurveTo(x + Math.cos(ang) * len * 0.5 + rand() * 6, y + Math.sin(ang) * len * 0.5, x + Math.cos(ang) * len, y + Math.sin(ang) * len); c.stroke();
  }
  return canvas;
};

/**
 * Muestra la textura de una cara según su posición en el mundo (no según el UV del cubo):
 * así el ladrillo mide lo mismo en un edificio angosto que en uno alto.
 */
const worldUvMaterial = (THREE, params, metersPerTile = 1) => {
  const material = new THREE.MeshStandardMaterial(params);
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uTile = { value: 1 / metersPerTile };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWPos;\nvarying vec3 vWNrm;')
      .replace('#include <worldpos_vertex>', `#include <worldpos_vertex>
        vec4 wp = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          wp = instanceMatrix * wp;
        #endif
        wp = modelMatrix * wp;
        vWPos = wp.xyz;
        vWNrm = normalize(mat3(modelMatrix) * objectNormal);`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float uTile;\nvarying vec3 vWPos;\nvarying vec3 vWNrm;')
      .replace('#include <map_fragment>', `
        vec2 wuv = (abs(vWNrm.x) > 0.5 ? vWPos.zy : (abs(vWNrm.z) > 0.5 ? vWPos.xy : vWPos.xz)) * uTile;
        diffuseColor *= texture2D(map, wuv);`)
      .replace('#include <roughnessmap_fragment>', `
        float roughnessFactor = roughness * texture2D(roughnessMap, wuv).r;`);
  };
  return material;
};

/**
 * Arma la avenida completa. Devuelve el grupo que se desplaza, los materiales que otros
 * efectos necesitan (asfalto, ventanas) y el conteo de piezas por tipo.
 */
export const buildStreet = (THREE, { RoundedBoxGeometry, PERIOD, LAMP_GAP, M }) => {
  const rand = seeded(1071);
  const counts = {};
  const group = new THREE.Group();
  const dummy = new THREE.Object3D();
  const color = new THREE.Color();
  const copies = 2;                              // el tramo se repite dos veces: siempre hay calle adelante

  /** Crea un InstancedMesh con `place(i, copy)` que deja dummy (y opcionalmente color) listo. */
  const instanced = (name, geometry, material, perCopy, place) => {
    const mesh = new THREE.InstancedMesh(geometry, material, perCopy * copies);
    let n = 0;
    for (let c = 0; c < copies; c++) {
      for (let i = 0; i < perCopy; i++) {
        dummy.position.set(0, 0, 0); dummy.rotation.set(0, 0, 0); dummy.scale.set(1, 1, 1);
        const col = place(i, c);
        dummy.position.z -= c * PERIOD;
        dummy.updateMatrix();
        mesh.setMatrixAt(n, dummy.matrix);
        if (col) mesh.setColorAt(n, col);
        n++;
      }
    }
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.frustumCulled = false;                  // las instancias cubren toda la avenida
    counts[name] = (counts[name] || 0) + perCopy * copies;
    group.add(mesh);
    return mesh;
  };

  // ── Materiales PBR ─────────────────────────────────────────────────────────
  const brick = brickMaps(rand);
  const brickMat = worldUvMaterial(THREE, {
    map: toTexture(THREE, brick.albedo, { color: true }), roughnessMap: toTexture(THREE, brick.rough),
    roughness: 1, metalness: 0, color: 0xffffff,
  }, 1);
  const plasterMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9 });
  const pole = poleMaps(rand);
  const poleMat = new THREE.MeshStandardMaterial({
    map: toTexture(THREE, pole.albedo, { color: true }), roughnessMap: toTexture(THREE, pole.rough),
    roughness: 1, metalness: 0.7,
  });
  const cableMat = new THREE.MeshStandardMaterial({ color: 0x0b0d12, roughness: 0.6 });
  const glassDark = new THREE.MeshStandardMaterial({ color: 0x0a1020, roughness: 0.15, metalness: 0.6 });
  // Ventanas encendidas: emisivas sobre 1 para que solo ellas pasen el umbral del bloom
  // (MeshBasic: el color por instancia tiñe la luz; sobre 1 en lineal para que florezca con el bloom)
  const windowLit = new THREE.MeshBasicMaterial({ color: new THREE.Color(1, 1, 1).multiplyScalar(1.5) });
  const balconyMat = new THREE.MeshStandardMaterial({ color: 0x1b2232, roughness: 0.55, metalness: 0.5 });

  // ── Edificios: bloques de ladrillo o estuco a ambos lados, fachada hacia la calle ──
  const blocks = [];
  [-1, 1].forEach((side) => {
    for (let z = 0; z < PERIOD;) {
      const width = 9 + rand() * 9, floors = 3 + Math.floor(rand() * 5), depth = 10 + rand() * 6;
      blocks.push({ side, z: z + width / 2, width, floors, depth, brick: rand() < 0.6, tone: rand(), setback: rand() * 2.5 });
      z += width + 0.6 + rand() * 3;
    }
  });
  const FLOOR = 3.1;
  const facadeX = (b) => b.side * (13.5 + b.setback);         // cara que mira a la calle
  const boxGeo = new THREE.BoxGeometry(1, 1, 1);
  const placeBlock = (list) => (i) => {
    const b = list[i];
    const height = b.floors * FLOOR + 0.6;
    dummy.scale.set(b.depth, height, b.width);
    dummy.position.set(facadeX(b) + b.side * b.depth / 2, height / 2, -b.z);
    return color.setHSL(0.03 + b.tone * 0.05, 0.25 + b.tone * 0.2, 0.42 + b.tone * 0.18);
  };
  const brickBlocks = blocks.filter((b) => b.brick), plasterBlocks = blocks.filter((b) => !b.brick);
  instanced('edificios de ladrillo', boxGeo, brickMat, brickBlocks.length, placeBlock(brickBlocks));
  instanced('edificios de estuco', boxGeo, plasterMat, plasterBlocks.length, (i) => {
    placeBlock(plasterBlocks)(i);
    const b = plasterBlocks[i];
    return color.setHSL(0.58 + b.tone * 0.08, 0.12, 0.2 + b.tone * 0.12);
  });

  // Ventanas por piso y por vano; cerca de la mitad encendidas, con tonos cálidos y fríos
  const windows = [], balconies = [];
  blocks.forEach((b) => {
    const bays = Math.max(2, Math.floor(b.width / 2.6));
    for (let f = 0; f < b.floors; f++) {
      for (let k = 0; k < bays; k++) {
        const z = b.z - b.width / 2 + (k + 0.5) * (b.width / bays);
        const y = f * FLOOR + (f === 0 ? 1.6 : 1.8);
        windows.push({ x: facadeX(b) - b.side * 0.02, y, z, side: b.side, lit: rand() < 0.5, warm: rand(), h: f === 0 ? 2.2 : 1.5 });
        if (f > 0 && rand() < 0.3) balconies.push({ x: facadeX(b) - b.side * 0.45, y: f * FLOOR + 0.9, z, side: b.side });
      }
    }
  });
  const winGeo = new THREE.PlaneGeometry(1.4, 1);
  const litList = windows.filter((w) => w.lit), darkList = windows.filter((w) => !w.lit);
  const placeWindow = (list) => (i) => {
    const w = list[i];
    dummy.position.set(w.x, w.y, -w.z);
    dummy.rotation.y = w.side > 0 ? -Math.PI / 2 : Math.PI / 2;
    dummy.scale.set(0.85 + (w.warm % 0.2), w.h, 1);
  };
  const windowsLit = instanced('ventanas encendidas', winGeo, windowLit, litList.length, (i) => {
    placeWindow(litList)(i);
    const w = litList[i].warm;
    return w < 0.6 ? color.setHSL(0.08 + w * 0.04, 0.9, 0.42) : w < 0.85 ? color.setHSL(0.12, 0.5, 0.55) : color.setHSL(0.58, 0.55, 0.5);
  });
  instanced('ventanas apagadas', winGeo, glassDark, darkList.length, placeWindow(darkList));
  instanced('balcones', new THREE.BoxGeometry(0.9, 0.12, 2.1), balconyMat, balconies.length, (i) => {
    const b = balconies[i];
    dummy.position.set(b.x, b.y, -b.z);
  });
  instanced('barandas', new THREE.BoxGeometry(0.04, 0.9, 2.1), balconyMat, balconies.length, (i) => {
    const b = balconies[i];
    dummy.position.set(b.x - b.side * 0.43, b.y + 0.5, -b.z);
  });

  // ── Faroles (vereda derecha y bandejón), con cables entre los de la vereda ──
  const lamps = [];
  for (let z = 0; z < PERIOD; z += LAMP_GAP) {
    lamps.push({ x: 6.2, dir: -1, z });
    lamps.push({ x: -1.9, dir: 1, z: z + LAMP_GAP / 2 });
  }
  const poleGeo = new THREE.CylinderGeometry(0.07, 0.11, 7, 12);
  instanced('postes', poleGeo, poleMat, lamps.length, (i) => {
    const l = lamps[i];
    dummy.position.set(l.x, 3.5, -l.z);
    dummy.rotation.y = rand() * 6.28;
  });
  instanced('brazos de farol', new THREE.CylinderGeometry(0.05, 0.05, 1.8, 8), poleMat, lamps.length, (i) => {
    const l = lamps[i];
    dummy.position.set(l.x + l.dir * 0.9, 6.95, -l.z);
    dummy.rotation.z = Math.PI / 2;
  });
  instanced('cabezas de farol', new RoundedBoxGeometry(1.1, 0.22, 0.5, 3, 0.1), poleMat, lamps.length, (i) => {
    const l = lamps[i];
    dummy.position.set(l.x + l.dir * 1.8, 6.9, -l.z);
  });
  instanced('ampolletas', new THREE.SphereGeometry(0.22, 16, 8), M.lampBulb, lamps.length, (i) => {
    const l = lamps[i];
    dummy.position.set(l.x + l.dir * 1.8, 6.76, -l.z);
    dummy.scale.set(1.6, 0.5, 1);
  });
  // Cable con caída entre dos postes de la vereda (catenaria aproximada)
  const sag = new THREE.CatmullRomCurve3([0, 0.25, 0.5, 0.75, 1].map((u) => new THREE.Vector3(0, -Math.sin(u * Math.PI) * 0.6, -u * LAMP_GAP)));
  const cableGeo = new THREE.TubeGeometry(sag, 16, 0.012, 4, false);
  const cablePoles = lamps.filter((l) => l.x > 0);
  [6.4, 6.05].forEach((y, k) => instanced(`cables ${k + 1}`, cableGeo, cableMat, cablePoles.length, (i) => {
    dummy.position.set(6.25, y, -cablePoles[i].z);
  }));

  // ── Árboles ───────────────────────────────────────────────────────────────
  const trees = [];
  for (let z = LAMP_GAP / 2; z < PERIOD; z += LAMP_GAP) {
    trees.push({ x: 7.6, z: z + (rand() - 0.5) * 2, s: 0.85 + rand() * 0.4 });
    trees.push({ x: -9.4, z: z - LAMP_GAP / 2 + (rand() - 0.5) * 2, s: 0.85 + rand() * 0.4 });
  }
  instanced('troncos', new THREE.CylinderGeometry(0.12, 0.18, 2.4, 8), M.trunk, trees.length, (i) => {
    const t = trees[i];
    dummy.position.set(t.x, 1.2 * t.s, -t.z); dummy.scale.setScalar(t.s);
  });
  const leafBlobs = [[0, 3.3, 0, 1.5], [-0.8, 2.8, 0.3, 1.1], [0.8, 2.9, -0.2, 1.15], [0.1, 2.5, 0.7, 1.0]];
  instanced('copas', new THREE.IcosahedronGeometry(1, 2), M.leaf, trees.length * leafBlobs.length, (i) => {
    const t = trees[Math.floor(i / leafBlobs.length)], [lx, ly, lz, s] = leafBlobs[i % leafBlobs.length];
    dummy.position.set(t.x + lx * t.s, ly * t.s, -t.z + lz * t.s);
    dummy.scale.setScalar(s * t.s * (0.9 + (i % 3) * 0.08));
    return color.setHSL(0.42 + ((i * 37) % 10) / 200, 0.45, 0.28 + ((i * 13) % 10) / 120);
  });

  // ── Autos estacionados en la vereda derecha ─────────────────────────────────
  const parked = [];
  for (let z = 6; z < PERIOD - 6;) {
    if (rand() < 0.72) parked.push({ z, tone: rand(), flip: rand() < 0.15 });
    z += 6 + rand() * 3;
  }
  return {
    group, counts, brickMat, poleMat, windowsLit, lamps,
    /** Los autos estacionados usan la geometría del sedán, que se crea en hero3d.js. */
    addParkedCars: (bodyGeo, glassGeo, paintMat, glassMat) => {
      const paints = [0x1a1d24, 0x5c6470, 0x9aa0a8, 0x6b1a1a, 0x1d3466, 0xd8d8d2, 0x2a3a2a];
      instanced('autos estacionados', bodyGeo, paintMat, parked.length, (i) => {
        const p = parked[i];
        dummy.position.set(4.05, 0, -p.z);
        dummy.rotation.y = p.flip ? -Math.PI / 2 : Math.PI / 2;
        return color.set(paints[Math.floor(p.tone * paints.length)]);
      });
      instanced('vidrios de autos estacionados', glassGeo, glassMat, parked.length, (i) => {
        const p = parked[i];
        dummy.position.set(4.05, 0, -p.z);
        dummy.rotation.y = p.flip ? -Math.PI / 2 : Math.PI / 2;
      });
    },
    pieces: () => Object.values(counts).reduce((a, b) => a + b, 0),
  };
};
