// @ts-nocheck
import * as T from 'three';
import { R, rnd, scene, canvas, ren } from './core';

// ——— textura suave reutilizable para partículas ———
const [dc, dg] = canvas(32);
dg.fillStyle = '#fff';
dg.beginPath();
dg.arc(16, 16, 13, 0, 7);
dg.fill();
const dotTex = new T.CanvasTexture(dc);

// ——— nieve ambiental en tres capas (lejana, media y cercana) ———
const [sc, sx] = canvas(32);
const sgr = sx.createRadialGradient(16, 16, 0, 16, 16, 16);
sgr.addColorStop(0, 'rgba(255,255,255,1)');
sgr.addColorStop(0.45, 'rgba(255,255,255,0.9)');
sgr.addColorStop(1, 'rgba(255,255,255,0)');
sx.fillStyle = sgr;
sx.fillRect(0, 0, 32, 32);
const snowTex = new T.CanvasTexture(sc);

function snowLayer(count, size, opacity, spread, speed, drift, top) {
  const q = new T.BufferGeometry(),
    p = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    p[i * 3] = rnd(-spread, spread);
    p[i * 3 + 1] = rnd(0, top);
    p[i * 3 + 2] = rnd(-spread, spread);
  }
  q.setAttribute('position', new T.BufferAttribute(p, 3));
  const o = new T.Points(
    q,
    new T.PointsMaterial({
      map: snowTex,
      size,
      transparent: true,
      opacity,
      depthWrite: false,
    }),
  );
  o.frustumCulled = false;
  o.renderOrder = 3;
  scene.add(o);
  return { p, q, count, spread, speed, drift, top };
}
const snowLayers = [
  snowLayer(1700, 0.16, 0.6, 36, 1.1, 0.35, 22),
  snowLayer(1100, 0.23, 0.8, 28, 1.6, 0.5, 20),
  snowLayer(800, 0.32, 0.95, 20, 2.3, 0.7, 18),
];

function updateSnow(dt, x, z, t) {
  for (const L of snowLayers) {
    const p = L.p;
    for (let i = 0; i < L.count; i++) {
      const j = i * 3;
      p[j] += Math.sin(t * 0.8 + i * 1.7) * dt * L.drift;
      p[j + 1] -= L.speed * dt;
      if (p[j + 1] < 0) p[j + 1] = L.top;
      if (p[j] - x > L.spread) p[j] -= L.spread * 2;
      else if (p[j] - x < -L.spread) p[j] += L.spread * 2;
      if (p[j + 2] - z > L.spread) p[j + 2] -= L.spread * 2;
      else if (p[j + 2] - z < -L.spread) p[j + 2] += L.spread * 2;
    }
    L.q.attributes.position.needsUpdate = true;
  }
}

// ——— partículas con vida propia: física, caída al hielo y desvanecido ———
const POINT_VERT = `
  attribute float aLife;
  uniform float uSize;
  uniform float uScale;
  varying float vLife;
  void main() {
    vLife = aLife;
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    gl_Position = projectionMatrix * mv;
    gl_PointSize = uSize * (0.6 + 0.4 * aLife) * (uScale / max(1.0, -mv.z));
  }
`;
const POINT_FRAG = `
  uniform sampler2D uTex;
  uniform vec3 uColor;
  uniform float uOpacity;
  varying float vLife;
  void main() {
    vec4 t = texture2D(uTex, gl_PointCoord);
    gl_FragColor = vec4(uColor, t.a * uOpacity * vLife);
  }
`;
function lifePoints(n, size, color, opacity, order) {
  const a = new Float32Array(n * 3).fill(-9),
    al = new Float32Array(n),
    q = new T.BufferGeometry(),
    pos = new T.BufferAttribute(a, 3),
    lifeAttr = new T.BufferAttribute(al, 1);
  q.setAttribute('position', pos);
  q.setAttribute('aLife', lifeAttr);
  const mat = new T.ShaderMaterial({
    uniforms: {
      uTex: { value: dotTex },
      uColor: { value: new T.Color(color) },
      uOpacity: { value: opacity },
      uSize: { value: size },
      uScale: { value: ren.domElement.height / 2 || 450 },
    },
    vertexShader: POINT_VERT,
    fragmentShader: POINT_FRAG,
    transparent: true,
    depthWrite: false,
  });
  const o = new T.Points(q, mat);
  o.frustumCulled = false;
  o.renderOrder = order;
  scene.add(o);
  return { a, al, q, pos, lifeAttr, mat };
}

// la nieve que salta al patinar: gravedad, rebote, arrastre y vida corta
const SPRAY_N = 500;
const spraySys = lifePoints(SPRAY_N, 0.2, 0xf2f7ff, 0.95, 3);
const spray = { p: spraySys.a, q: spraySys.q };
const sprayVel = new Float32Array(SPRAY_N * 3);
const sprayLife = new Float32Array(SPRAY_N);
const sprayMax = new Float32Array(SPRAY_N);
const sprayLanded = new Uint8Array(SPRAY_N);
let si = 0;

function freeSlot() {
  for (let k = 0; k < SPRAY_N; k++) {
    const i = (si + k) % SPRAY_N;
    if (sprayLife[i] <= 0) {
      si = (i + 1) % SPRAY_N;
      return i;
    }
  }
  return -1;
}

function burst(x, z, vx, vz, n, s, y = 0.1) {
  while (n--) {
    const i = freeSlot();
    if (i < 0) break; // sin huecos libres: no se reciclan partículas vivas
    const j = i * 3;
    spray.p[j] = x + rnd(-0.15, 0.15);
    spray.p[j + 1] = y + rnd(0, 0.2);
    spray.p[j + 2] = z + rnd(-0.15, 0.15);
    sprayVel[j] = vx + rnd(-s, s);
    sprayVel[j + 1] = rnd(1, 2.8);
    sprayVel[j + 2] = vz + rnd(-s, s);
    const life = rnd(0.9, 1.7);
    sprayLife[i] = life;
    sprayMax[i] = life;
    spraySys.al[i] = 1;
    sprayLanded[i] = 0;
  }
  spraySys.pos.needsUpdate = true;
  spraySys.lifeAttr.needsUpdate = true;
}

function updateSpray(dt) {
  let alive = false;
  spraySys.mat.uniforms.uScale.value = ren.domElement.height / 2 || 450;
  for (let i = 0; i < SPRAY_N; i++) {
    if (sprayLife[i] <= 0) continue;
    alive = true;
    sprayLife[i] -= dt;
    const j = i * 3;
    if (sprayLife[i] <= 0) {
      spraySys.al[i] = 0;
      spray.p[j + 1] = -9;
      sprayLanded[i] = 0;
      continue;
    }
    sprayVel[j + 1] -= 9.8 * dt;
    spray.p[j] += sprayVel[j] * dt;
    spray.p[j + 1] += sprayVel[j + 1] * dt;
    spray.p[j + 2] += sprayVel[j + 2] * dt;
    if (spray.p[j + 1] <= 0.04) {
      spray.p[j + 1] = 0.04;
      if (!sprayLanded[i] && sprayVel[j + 1] < -1.2) {
        // primer contacto: rebote corto
        sprayVel[j + 1] *= -0.28;
        sprayVel[j] *= 0.55;
        sprayVel[j + 2] *= 0.55;
      } else {
        // se posa en el hielo, se arrastra y se detiene
        sprayLanded[i] = 1;
        sprayVel[j + 1] = 0;
        const damp = Math.exp(-8 * dt);
        sprayVel[j] *= damp;
        sprayVel[j + 2] *= damp;
      }
    }
    spraySys.al[i] = Math.min(1, sprayLife[i] / (sprayMax[i] * 0.5));
  }
  if (alive) {
    spraySys.pos.needsUpdate = true;
    spraySys.lifeAttr.needsUpdate = true;
  }
}

// ——— copos que quedan marcados en el hielo y se desvanecen poco a poco ———
const FLAKE_N = 9000;
const flakeSys = lifePoints(FLAKE_N, 0.15, 0xeef0ff, 0.85, 4);
const flakeLife = new Float32Array(FLAKE_N);
const flakeTotal = new Float32Array(FLAKE_N);
let fi = 0;
const flakes = {
  add(x, z) {
    const i = fi;
    fi = (fi + 1) % FLAKE_N;
    flakeSys.a[i * 3] = x;
    flakeSys.a[i * 3 + 1] = 0.04;
    flakeSys.a[i * 3 + 2] = z;
    const ttl = rnd(14, 20);
    flakeTotal[i] = ttl;
    flakeLife[i] = ttl;
    flakeSys.al[i] = 1;
    flakeSys.pos.needsUpdate = true;
    flakeSys.lifeAttr.needsUpdate = true;
  },
  update(dt) {
    flakeSys.mat.uniforms.uScale.value = ren.domElement.height / 2 || 450;
    let dirty = false;
    for (let i = 0; i < FLAKE_N; i++) {
      if (flakeLife[i] <= 0) continue;
      flakeLife[i] -= dt;
      const v = flakeLife[i] <= 0 ? 0 : Math.min(1, flakeLife[i] / (flakeTotal[i] * 0.45));
      if (v !== flakeSys.al[i]) {
        flakeSys.al[i] = v;
        dirty = true;
      }
    }
    if (dirty) flakeSys.lifeAttr.needsUpdate = true;
  },
};

// ——— estelas de las cuchillas: se desvanecen con la edad ———
const [gc, gx] = canvas(32),
  gr = gx.createLinearGradient(0, 0, 32, 0);
gr.addColorStop(0, 'rgba(255,255,255,0)');
gr.addColorStop(0.5, '#fff');
gr.addColorStop(1, 'rgba(255,255,255,0)');
gx.fillStyle = gr;
gx.fillRect(0, 0, 32, 32);

const MAX = 16000;
// las huellas de otros jugadores usan su propio anillo, más pequeño, para no
// tocar el fundido de entrada/salida del trazo propio
const REMOTE_MAX = 12000;
const RIB_VERT = `
  attribute vec4 aCol;
  attribute float aBorn;
  uniform float uTime;
  varying vec2 vUv;
  varying vec4 vCol;
  varying float vFade;
  void main() {
    vUv = uv;
    vCol = aCol;
    float age = uTime - aBorn;
    // intacta 14 s y después se desvanece durante 8 s
    vFade = age <= 14.0 ? 1.0 : max(0.0, 1.0 - (age - 14.0) / 8.0);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;
const RIB_FRAG = `
  uniform vec3 uColor;
  uniform float uOpacity;
  varying vec4 vCol;
  varying float vFade;
  void main() {
    gl_FragColor = vec4(uColor, uOpacity * vCol.a * vFade);
  }
`;
const RIB_FRAG_MAP = `
  uniform sampler2D uMap;
  uniform vec3 uColor;
  uniform float uOpacity;
  varying vec2 vUv;
  varying vec4 vCol;
  varying float vFade;
  void main() {
    vec4 tex = texture2D(uMap, vUv);
    gl_FragColor = vec4(uColor * tex.rgb, tex.a * uOpacity * vCol.a * vFade);
  }
`;
function ribbon(half, color, opacity, map, order, capacity = MAX) {
  const a = new T.BufferAttribute(new Float32Array(capacity * 18), 3),
    uv = new Float32Array(capacity * 12),
    col = new T.BufferAttribute(new Float32Array(capacity * 24).fill(1), 4),
    born = new T.BufferAttribute(new Float32Array(capacity * 6).fill(-1e9), 1),
    q = new T.BufferGeometry();
  for (let i = 0; i < capacity; i++) uv.set([0, 0, 1, 0, 0, 0, 0, 0, 1, 0, 1, 0], i * 12);
  q.setAttribute('position', a);
  q.setAttribute('uv', new T.BufferAttribute(uv, 2));
  q.setAttribute('aCol', col);
  q.setAttribute('aBorn', born);
  const m = new T.Mesh(
    q,
    new T.ShaderMaterial({
      uniforms: {
        uColor: { value: new T.Color(color) },
        uOpacity: { value: opacity },
        uTime: { value: 0 },
        ...(map ? { uMap: { value: map } } : {}),
      },
      vertexShader: RIB_VERT,
      fragmentShader: map ? RIB_FRAG_MAP : RIB_FRAG,
      transparent: true,
      depthWrite: false,
      side: T.DoubleSide,
    }),
  );
  m.frustumCulled = false;
  m.renderOrder = order;
  scene.add(m);
  return { a, half, col, born, mat: m.material };
}
const halo = ribbon(0.17, 0x9fc4ff, 0.42, new T.CanvasTexture(gc), 2),
  line = ribbon(0.018, 0xfbf8ff, 0.95, null, 3);
const RIBBONS = [halo, line];
// estelas de los demás patinadores: halo más tenue y anillo propio
const remoteHalo = ribbon(0.15, 0x9fc4ff, 0.3, new T.CanvasTexture(gc), 2, REMOTE_MAX),
  remoteLine = ribbon(0.018, 0xfbf8ff, 0.82, null, 3, REMOTE_MAX);
const REMOTE_RIBBONS = [remoteHalo, remoteLine];

// desvanecido suave del alfa en las puntas del trazo de cada pisada
const FADE = 24;
function alphaSeg(r, seg, a0, a1) {
  const c = r.col.array,
    s = seg * 24;
  c[s + 3] = c[s + 7] = c[s + 19] = a0;
  c[s + 11] = c[s + 15] = c[s + 23] = a1;
}
function ramp(r, start, count, a0, a1) {
  if (count <= 0) return;
  const sm = (v) => v * v * (3 - 2 * v);
  for (let m = 0; m < count; m++)
    alphaSeg(
      r,
      (((start + m) % MAX) + MAX) % MAX,
      a0 + (a1 - a0) * sm(m / count),
      a0 + (a1 - a0) * sm((m + 1) / count),
    );
  const lo = (((start % MAX) + MAX) % MAX) * 24,
    span = count * 24;
  r.col.updateRange = lo + span <= MAX * 24 ? { offset: lo, count: span } : { offset: 0, count: -1 };
  r.col.needsUpdate = true;
}

// ——— destellos sueltos sobre el hielo ———
// EXPERIMENTO (fácil de quitar): con GLINT_SPREAD en true cada destello nace
// con una pequeña velocidad aleatoria y se mueve esparciéndose por el hielo.
// Poniéndolo en false vuelve exactamente al comportamiento anterior (fijos).
const GLINT_SPREAD = true;
const GLINT_BURST = 5;
// vida algo más corta que la estela: 9 s intacto y 6 s de fundido
const GLINT_LIFE = 15;
const GLINT_FADE = 6;

function dots(n, size, color, opacity, blending = T.NormalBlending) {
  const a = new T.BufferAttribute(new Float32Array(n * 3).fill(-9), 3),
    ca = new T.BufferAttribute(new Float32Array(n * 4).fill(1), 4),
    q = new T.BufferGeometry();
  q.setAttribute('position', a);
  q.setAttribute('color', ca);
  const o = new T.Points(
    q,
    new T.PointsMaterial({
      map: dotTex,
      size,
      color,
      opacity,
      blending,
      transparent: true,
      depthWrite: false,
      vertexColors: true,
    }),
  );
  o.frustumCulled = false;
  o.renderOrder = 4;
  scene.add(o);
  let i = 0;

  // estado del experimento: vida, velocidad, punto de origen y fase
  const lf = new Float32Array(n),
    vx = new Float32Array(n),
    vz = new Float32Array(n),
    hx = new Float32Array(n),
    hz = new Float32Array(n),
    ph = new Float32Array(n);

  function spawn(k, x, z) {
    const j = k * 3,
      ang = R() * Math.PI * 2,
      spd = rnd(0.35, 1.4);
    a.array[j] = x;
    a.array[j + 1] = 0.04;
    a.array[j + 2] = z;
    vx[k] = Math.cos(ang) * spd;
    vz[k] = Math.sin(ang) * spd;
    hx[k] = x;
    hz[k] = z;
    ph[k] = R() * 6.283;
    lf[k] = GLINT_LIFE;
    ca.array[k * 4 + 3] = 1;
  }

  return {
    m: o.material,
    add(x, z) {
      if (GLINT_SPREAD) {
        for (let k = 0; k < GLINT_BURST; k++) {
          spawn(i, x + rnd(-0.18, 0.18), z + rnd(-0.18, 0.18));
          i = (i + 1) % n;
        }
      } else {
        a.array.set([x, 0.04, z], i * 3);
        i = (i + 1) % n;
      }
      a.needsUpdate = true;
      ca.needsUpdate = true;
    },
    update(dt, t) {
      if (!GLINT_SPREAD || dt <= 0) return;
      for (let k = 0; k < n; k++) {
        const j = k * 3;
        if (a.array[j + 1] < 0) continue;
        lf[k] -= dt;
        if (lf[k] <= 0) {
          // se apaga a la vez que el trazo del suelo
          a.array[j + 1] = -9;
          ca.array[k * 4 + 3] = 0;
          continue;
        }
        const px = a.array[j],
          pz = a.array[j + 2];
        // deriva aleatoria amortiguada + muelle suave hacia su origen
        vx[k] += (rnd(-1, 1) * 1.4 + (hx[k] - px) * 1.1 - vx[k] * 1.3) * dt;
        vz[k] += (rnd(-1, 1) * 1.4 + (hz[k] - pz) * 1.1 - vz[k] * 1.3) * dt;
        a.array[j] = px + vx[k] * dt;
        a.array[j + 2] = pz + vz[k] * dt;
        a.array[j + 1] = 0.05 + 0.035 * Math.sin(t * 2.6 + ph[k]);
        // el último tramo de vida se funde igual que la estela
        ca.array[k * 4 + 3] = Math.min(1, lf[k] / GLINT_FADE);
      }
      a.needsUpdate = true;
      ca.needsUpdate = true;
    },
  };
}
const glints = [
  dots(1000, 0.34, 0xbfe8ff, 1, T.AdditiveBlending),
  dots(1000, 0.34, 0xffc8ec, 1, T.AdditiveBlending),
];

let ti = 0,
  strokeOn = false,
  strokeStart = 0,
  strokeLen = 0,
  fxNow = 0,
  bornLo = Infinity,
  bornHi = -Infinity;
let rti = 0,
  rBornLo = Infinity,
  rBornHi = -Infinity;

function mark(a, b) {
  const dx = b[0] - a[0],
    dz = b[1] - a[1],
    len = Math.hypot(dx, dz) || 1,
    nx = -dz / len,
    nz = dx / len;
  const seg = ti;
  for (const [r, y] of [
    [halo, 0.01],
    [line, 0.018],
  ]) {
    const X = nx * r.half,
      Z = nz * r.half;
    r.a.array.set(
      [
        a[0] + X,
        y,
        a[1] + Z,
        a[0] - X,
        y,
        a[1] - Z,
        b[0] + X,
        y,
        b[1] + Z,
        b[0] + X,
        y,
        b[1] + Z,
        a[0] - X,
        y,
        a[1] - Z,
        b[0] - X,
        y,
        b[1] - Z,
      ],
      seg * 18,
    );
    alphaSeg(r, seg, 1, 1);
    r.col.updateRange = { offset: seg * 24, count: 24 };
    r.col.needsUpdate = true;
    r.born.array.fill(fxNow, seg * 6, seg * 6 + 6);
  }
  if (seg < bornLo) bornLo = seg;
  if (seg > bornHi) bornHi = seg;

  if (!strokeOn) {
    strokeOn = true;
    strokeStart = seg;
    strokeLen = 0;
  }
  ti = (ti + 1) % MAX;
  strokeLen++;
  // aparición gradual del primer tramo del trazo
  if (strokeLen < FADE) {
    ramp(halo, strokeStart, strokeLen, 0, 1);
    ramp(line, strokeStart, strokeLen, 0, 1);
  }
  for (let k = 0; k < 2; k++)
    if (R() < 0.6) {
      const o = (R() - 0.5) * (R() + 0.15),
        f = R();
      flakes.add(a[0] + dx * f + nx * o, a[1] + dz * f + nz * o);
    }
  if (R() < 0.1) glints[(R() * 2) | 0].add(b[0] + rnd(-0.35, 0.35), b[1] + rnd(-0.35, 0.35));
}
// cierra el trazo desvaneciendo su punta (evita el corte seco y la punta puntiaguda)
function endStroke() {
  if (!strokeOn) return;
  strokeOn = false;
  const k = Math.min(FADE, strokeLen);
  ramp(halo, ti - k, k, 1, 0);
  ramp(line, ti - k, k, 1, 0);
  strokeLen = 0;
}

// ——— huellas de otro patinador: anillo propio, sin interferir con el trazo local ———
function markRemote(a, b) {
  const dx = b[0] - a[0],
    dz = b[1] - a[1],
    len = Math.hypot(dx, dz) || 1,
    nx = -dz / len,
    nz = dx / len;
  const seg = rti;
  for (const [r, y] of [
    [remoteHalo, 0.01],
    [remoteLine, 0.018],
  ]) {
    const X = nx * r.half,
      Z = nz * r.half;
    r.a.array.set(
      [
        a[0] + X,
        y,
        a[1] + Z,
        a[0] - X,
        y,
        a[1] - Z,
        b[0] + X,
        y,
        b[1] + Z,
        b[0] + X,
        y,
        b[1] + Z,
        a[0] - X,
        y,
        a[1] - Z,
        b[0] - X,
        y,
        b[1] - Z,
      ],
      seg * 18,
    );
    alphaSeg(r, seg, 1, 1);
    r.col.updateRange = { offset: seg * 24, count: 24 };
    r.col.needsUpdate = true;
    r.born.array.fill(fxNow, seg * 6, seg * 6 + 6);
  }
  if (seg < rBornLo) rBornLo = seg;
  if (seg > rBornHi) rBornHi = seg;
  rti = (rti + 1) % REMOTE_MAX;
  // solo una parte de los copos del trazo propio, para no saturar el pool
  if (R() < 0.35) {
    const f = R(),
      o = (R() - 0.5) * 0.3;
    flakes.add(a[0] + dx * f + nx * o, a[1] + dz * f + nz * o);
  }
}

// avanza el reloj de las estelas y sube solo los tramos recién marcados
let shineWanted = false,
  shineStart = -1;

// al completar BESO, la estela se mantiene blanca con un pulso de brillo
export function celebrateTrail() {
  shineWanted = true;
}

let glintTPrev = -1;

function updateMarks(t) {
  fxNow = t;
  const gdt = glintTPrev < 0 ? 0 : Math.min(0.05, Math.max(0, t - glintTPrev));
  glintTPrev = t;
  for (const g of glints) g.update(gdt, t);
  if (shineWanted) {
    if (shineStart < 0) shineStart = t;
    const k = Math.min(1, (t - shineStart) / 1.4),
      e = k * k * (3 - 2 * k),
      pulse = 0.5 + 0.5 * Math.sin((t - shineStart) * 4),
      w = 0.9 + 0.1 * pulse;
    line.mat.uniforms.uColor.value.setRGB(
      0.984 + (w - 0.984) * e,
      0.973 + (w - 0.973) * e,
      1,
    );
  }
  for (const r of RIBBONS) r.mat.uniforms.uTime.value = t;
  for (const r of REMOTE_RIBBONS) r.mat.uniforms.uTime.value = t;
  if (bornLo <= bornHi) {
    const segs = bornHi - bornLo + 1;
    for (const r of RIBBONS) {
      r.a.updateRange = { offset: bornLo * 18, count: segs * 18 };
      r.a.needsUpdate = true;
      r.born.updateRange = { offset: bornLo * 6, count: segs * 6 };
      r.born.needsUpdate = true;
    }
  } else if (bornHi >= 0) {
    // el anillo dio la vuelta: se sube entero
    for (const r of RIBBONS) {
      r.a.updateRange = { offset: 0, count: -1 };
      r.a.needsUpdate = true;
      r.born.updateRange = { offset: 0, count: -1 };
      r.born.needsUpdate = true;
    }
  }
  bornLo = Infinity;
  bornHi = -Infinity;
  if (rBornLo <= rBornHi) {
    const segs = rBornHi - rBornLo + 1;
    for (const r of REMOTE_RIBBONS) {
      r.a.updateRange = { offset: rBornLo * 18, count: segs * 18 };
      r.a.needsUpdate = true;
      r.born.updateRange = { offset: rBornLo * 6, count: segs * 6 };
      r.born.needsUpdate = true;
    }
  } else if (rBornHi >= 0) {
    for (const r of REMOTE_RIBBONS) {
      r.a.updateRange = { offset: 0, count: -1 };
      r.a.needsUpdate = true;
      r.born.updateRange = { offset: 0, count: -1 };
      r.born.needsUpdate = true;
    }
  }
  rBornLo = Infinity;
  rBornHi = -Infinity;
}

export {
  spray,
  burst,
  halo,
  line,
  flakes,
  glints,
  mark,
  markRemote,
  endStroke,
  ti,
  updateSpray,
  updateMarks,
  updateSnow,
  celebrateTrail,
};
