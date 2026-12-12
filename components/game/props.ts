// @ts-nocheck
import * as T from 'three';
import { cx, hw, L, mat } from './core';
import { addObstacle } from './obstacles';
import { lampGlassMat, registerLamp } from './light';

// ——— decorado low-poly del mundo de historia ———
// cabañas de madera, troncos, faroles, muñecos de nieve, abetos y luces de navidad

const TAU = Math.PI * 2;

// materiales compartidos (el pack de vegetación ya usa verdes y cortezas oscuras)
const woodD = mat(0x4a3329, { flatShading: true }),
  woodM = mat(0x6d4a37, { flatShading: true }),
  woodL = mat(0x8b6247, { flatShading: true }),
  roofM = mat(0x5b3036, { flatShading: true }),
  trimM = mat(0x352420, { flatShading: true }),
  metalM = mat(0x33303a, { flatShading: true }),
  snowM = mat(0xe9e2fa),
  greenM = mat(0x2f5741, { flatShading: true }),
  leafM = mat(0x2b4c3a, { flatShading: true }),
  coalM = mat(0x24202a),
  carrotM = mat(0xd97b32),
  scarfM = mat(0xa23a56),
  giftM = [mat(0xa23a56), mat(0x3f6c8f), mat(0x5d7a45)],
  ribbonM = mat(0xe7d7a6);
// ventanas y faroles: emisivo cálido para que se vean encendidos de noche
const glassM = new T.MeshLambertMaterial({
  color: 0x4a3a2c,
  emissive: 0xffb257,
  emissiveIntensity: 0.9,
});
const LIGHT_COLORS = [0xfff0c2, 0xff6a58, 0x8fe08c, 0xffc65a, 0x93d6ff];

// geometrías reutilizadas por todos los chunks
const BOX = new T.BoxGeometry(1, 1, 1),
  CYL = new T.CylinderGeometry(1, 1, 1, 7),
  CYL_S = new T.CylinderGeometry(1, 1, 1, 12),
  SPH = new T.SphereGeometry(1, 8, 6),
  CONE = new T.ConeGeometry(1, 1, 7),
  TORUS = new T.TorusGeometry(1, 0.16, 6, 14),
  STAR = new T.OctahedronGeometry(1, 0),
  ROOF = (() => {
    // prisma triangular unitario: base 1×1, alto 1, cumbrera en Y
    const g = new T.BufferGeometry();
    g.setAttribute(
      'position',
      new T.Float32BufferAttribute(
        [-0.5, 0, 0.5, 0.5, 0, 0.5, 0, 1, 0.5, -0.5, 0, -0.5, 0.5, 0, -0.5, 0, 1, -0.5],
        3,
      ),
    );
    g.setIndex([0, 1, 2, 3, 5, 4, 0, 2, 5, 0, 5, 3, 1, 4, 5, 1, 5, 2, 0, 3, 4, 0, 4, 1]);
    g.computeVertexNormals();
    return g;
  })();

function part(p, geo, m, x, y, z, sx = 1, sy = sx, sz = sx) {
  const o = new T.Mesh(geo, m);
  o.position.set(x, y, z);
  o.scale.set(sx, sy, sz);
  o.castShadow = o.receiveShadow = true;
  p.add(o);
  return o;
}
const soft = (o) => {
  o.castShadow = false;
  return o;
};

// ——— rng determinista: el decorado no cambia si el chunk se regenera ———
function rngFor(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const rr = (r, a, b) => a + r() * (b - a);

// ——— guirnalda de luces: una sola malla instanciada por cuerda ———
function stringLights(p, ax, ay, az, bx, by, bz, sag, count, radius = 0.06) {
  const geo = new T.SphereGeometry(radius, 5, 4);
  const im = new T.InstancedMesh(geo, new T.MeshBasicMaterial(), count);
  const d = new T.Object3D(),
    col = new T.Color();
  for (let i = 0; i < count; i++) {
    const t = (i + 0.5) / count;
    d.position.set(
      ax + (bx - ax) * t,
      ay + (by - ay) * t - sag * 4 * t * (1 - t),
      az + (bz - az) * t,
    );
    d.scale.setScalar(i % 3 === 0 ? 1.3 : 1);
    d.updateMatrix();
    im.setMatrixAt(i, d.matrix);
    im.setColorAt(i, col.setHex(LIGHT_COLORS[i % LIGHT_COLORS.length]));
  }
  im.instanceMatrix.needsUpdate = true;
  if (im.instanceColor) im.instanceColor.needsUpdate = true;
  im.castShadow = false;
  p.add(im);
}

function gift(p, x, z, size, ci, y0 = 0) {
  const y = y0 + size / 2;
  part(p, BOX, giftM[ci % giftM.length], x, y, z, size, size, size);
  soft(part(p, BOX, ribbonM, x, y, z, size * 1.04, size * 1.04, size * 0.2));
  soft(part(p, BOX, ribbonM, x, y, z, size * 0.2, size * 1.04, size * 1.04));
  const bow = soft(part(p, TORUS, ribbonM, x, y + size / 2 + 0.03, z, size * 0.22, size * 0.22, size * 0.22));
  bow.rotation.x = Math.PI / 2;
}

function logPile(p, x, z) {
  const L = 2,
    r = 0.19;
  const rows = [
    [-0.42, 0.2],
    [0, 0.2],
    [0.42, 0.2],
    [-0.21, 0.53],
    [0.21, 0.53],
    [0, 0.86],
  ];
  for (const [dz, dy] of rows) {
    part(p, CYL, woodD, x, dy, z + dz, r, L, r).rotation.z = Math.PI / 2;
    for (const e of [-1, 1]) {
      part(p, CYL, woodL, x + e * (L / 2 + 0.015), dy, z + dz, r * 0.86, 0.03, r * 0.86)
        .rotation.z = Math.PI / 2;
    }
  }
}

function snowman(p, x, z, ry, y0 = 0) {
  const g = new T.Group();
  g.position.set(x, y0, z);
  g.rotation.y = ry;
  p.add(g);
  part(g, SPH, snowM, 0, 0.52, 0, 0.56);
  part(g, SPH, snowM, 0, 1.26, 0, 0.42);
  part(g, SPH, snowM, 0, 1.84, 0, 0.3);
  for (const ex of [-0.1, 0.1]) soft(part(g, SPH, coalM, ex, 1.91, 0.235, 0.045));
  const nose = soft(part(g, CONE, carrotM, 0, 1.85, 0.38, 0.06, 0.3, 0.06));
  nose.rotation.x = Math.PI / 2;
  for (let k = 0; k < 3; k++) soft(part(g, SPH, coalM, 0, 1.14 + k * 0.13, 0.38, 0.035));
  soft(part(g, TORUS, scarfM, 0, 1.6, 0, 0.3, 0.3, 0.3)).rotation.x = Math.PI / 2;
  for (const s of [-1, 1]) {
    part(g, CYL, woodD, s * 0.5, 1.34, 0, 0.03, 0.72, 0.03).rotation.z = s * 1;
  }
  soft(part(g, CYL_S, coalM, 0, 2.11, 0, 0.34, 0.05, 0.34));
  soft(part(g, CYL_S, coalM, 0, 2.28, 0, 0.22, 0.3, 0.22));
}

export function xmasTree(p, x, z, h, y0 = 0) {
  const g = new T.Group();
  g.position.set(x, y0, z);
  g.scale.setScalar(h);
  p.add(g);
  part(g, CYL, woodD, 0, 0.25, 0, 0.16, 0.5, 0.16);
  for (let k = 0; k < 3; k++) {
    const r = 0.9 - k * 0.2;
    part(g, CONE, leafM, 0, 0.55 + k * 0.5 + 0.55, 0, r, 1.1, r);
  }
  // espiral de luces alrededor del abeto
  const n = 26,
    geo = new T.SphereGeometry(0.052, 5, 4),
    im = new T.InstancedMesh(geo, new T.MeshBasicMaterial(), n),
    d = new T.Object3D(),
    col = new T.Color();
  for (let i = 0; i < n; i++) {
    const t = i / (n - 1),
      yy = 0.7 + t * 1.5,
      rad = Math.max(0.08, 0.95 * (1 - (yy - 0.5) / 2.2)),
      ang = t * TAU * 2.4;
    d.position.set(Math.cos(ang) * rad, yy, Math.sin(ang) * rad);
    d.updateMatrix();
    im.setMatrixAt(i, d.matrix);
    im.setColorAt(i, col.setHex(LIGHT_COLORS[i % LIGHT_COLORS.length]));
  }
  im.instanceMatrix.needsUpdate = true;
  if (im.instanceColor) im.instanceColor.needsUpdate = true;
  im.castShadow = false;
  g.add(im);
  soft(part(g, STAR, new T.MeshBasicMaterial({ color: 0xffe08a }), 0, 2.68, 0, 0.14)).rotation.y = 0.6;
}

function fence(p, x, z, ry) {
  const g = new T.Group();
  g.position.set(x, 0, z);
  g.rotation.y = ry;
  p.add(g);
  for (let k = 0; k < 4; k++) part(g, BOX, woodD, -1.5 + k, 0.45, 0, 0.12, 0.9, 0.12);
  soft(part(g, BOX, woodM, 0, 0.68, 0, 3.2, 0.1, 0.08));
  soft(part(g, BOX, woodM, 0, 0.38, 0, 3.2, 0.1, 0.08));
  soft(part(g, BOX, snowM, 0, 0.76, 0, 3.24, 0.05, 0.12));
}

// ——— cabaña ———
function cabin(parent, x, z, s, rand, ry = (-s * Math.PI) / 2, baseY = 0.7) {
  const g = new T.Group();
  g.position.set(x, baseY, z);
  // por defecto la fachada (+Z local) mira hacia el río
  g.rotation.y = ry;
  parent.add(g);

  const W = 4.6,
    D = 3.6,
    H = 2.5;

  part(g, BOX, trimM, 0, 0.16, 0, W + 0.2, 0.32, D + 0.2); // zócalo
  part(g, BOX, woodM, 0, H / 2 + 0.3, 0, W, H, D); // cuerpo
  for (let k = 1; k <= 4; k++) {
    // tablones horizontales de la fachada
    soft(part(g, BOX, trimM, 0, 0.3 + k * 0.5, D / 2 + 0.01, W - 0.24, 0.035, 0.04));
  }
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      part(g, BOX, woodD, sx * (W / 2 - 0.09), H / 2 + 0.3, sz * (D / 2 - 0.09), 0.24, H, 0.24);
    }
  }

  // tejado a dos aguas con nieve
  const RW = W + 0.9,
    RH = 1.4,
    RD = D + 1;
  part(g, ROOF, roofM, 0, H + 0.3, 0, RW, RH, RD);
  const slope = Math.hypot(RW / 2, RH),
    ang = Math.atan2(RH, RW / 2);
  for (const m of [-1, 1]) {
    const slab = part(g, BOX, snowM, (m * -RW) / 4, H + 0.3 + RH / 2 + 0.05, 0, slope * 0.99, 0.12, RD + 0.06);
    slab.rotation.z = m * -ang;
  }
  part(g, BOX, snowM, 0, H + 0.3 + RH + 0.02, 0, 0.34, 0.12, RD + 0.08);
  // chimenea
  part(g, BOX, woodD, 1.15, H + 1.05, -1, 0.6, 2, 0.6);
  soft(part(g, BOX, snowM, 1.15, H + 2.09, -1, 0.72, 0.1, 0.72));

  // puerta y ventana
  part(g, BOX, trimM, 0.95, 1.25, D / 2 + 0.03, 1.08, 1.9, 0.1);
  part(g, BOX, woodL, 0.95, 1.23, D / 2 + 0.08, 0.92, 1.74, 0.1);
  soft(part(g, SPH, metalM, 0.56, 1.2, D / 2 + 0.15, 0.05));
  part(g, BOX, trimM, -1.35, 1.65, D / 2 + 0.03, 1.02, 0.94, 0.08);
  part(g, BOX, glassM, -1.35, 1.65, D / 2 + 0.075, 0.84, 0.76, 0.08);
  soft(part(g, BOX, trimM, -1.35, 1.65, D / 2 + 0.12, 0.06, 0.8, 0.04));
  soft(part(g, BOX, trimM, -1.35, 1.65, D / 2 + 0.12, 0.88, 0.06, 0.04));
  soft(part(g, BOX, snowM, -1.35, 1.16, D / 2 + 0.1, 1.06, 0.06, 0.16));
  // ventanas laterales
  for (const sx of [-1, 1]) {
    part(g, BOX, trimM, sx * (W / 2 + 0.03), 1.65, -0.4, 0.08, 0.94, 1.02);
    part(g, BOX, glassM, sx * (W / 2 + 0.075), 1.65, -0.4, 0.08, 0.76, 0.84);
    soft(part(g, BOX, snowM, sx * (W / 2 + 0.1), 1.16, -0.4, 0.16, 0.06, 1.06));
  }

  // porche
  part(g, BOX, woodM, 0.95, 0.12, 2.35, 2.3, 0.2, 1.1);
  soft(part(g, BOX, woodL, 0.95, 0.03, 2.95, 1.7, 0.12, 0.5));
  for (const px of [-0.18, 2.08]) part(g, BOX, woodD, px, 1.3, 2.78, 0.16, 2.4, 0.16);
  soft(part(g, BOX, woodM, 0.95, 2.52, 2.45, 2.6, 0.14, 1.3));
  soft(part(g, BOX, snowM, 0.95, 2.62, 2.45, 2.66, 0.12, 1.36));
  soft(part(g, BOX, glassM, 2.08, 2.12, 2.95, 0.18, 0.24, 0.14));

  // corona navideña en la puerta
  soft(part(g, TORUS, greenM, 0.95, 1.78, D / 2 + 0.16, 0.22, 0.22, 0.22));
  for (let k = 0; k < 4; k++) {
    const a = (k / 4) * TAU;
    soft(part(g, SPH, giftM[0], 0.95 + Math.cos(a) * 0.22, 1.78 + Math.sin(a) * 0.22, D / 2 + 0.2, 0.04));
  }

  // luces de navidad en la fachada y en el porche
  stringLights(g, -2.25, 2.78, 1.95, 2.25, 2.78, 1.95, 0.14, 15);
  stringLights(g, -0.4, 2.76, 3.12, 2.3, 2.76, 3.12, 0.12, 9, 0.045);

  // regalos sobre la tarima del porche
  gift(g, 1.62, 2.28, 0.42, 0, 0.22);
  gift(g, 1.28, 2.58, 0.3, 1, 0.22);
  gift(g, 1.88, 2.62, 0.26, 2, 0.22);

  // patio: troncos, muñeco de nieve, abeto y valla
  if (rand() < 0.6) logPile(g, -3.5, 0.2);
  if (rand() < 0.5) snowman(g, 3, 1.9, rr(rand, 0, TAU));
  if (rand() < 0.55) xmasTree(g, -3.1, 2.7, rr(rand, 0.72, 1.05));
  if (rand() < 0.45) fence(g, 0.3, 3.55, 0);
}

// ——— farol de pie ———
export function lampPost(parent, x, z, ry, baseY = 0.7) {
  const g = new T.Group();
  g.position.set(x, baseY, z);
  g.rotation.y = ry;
  parent.add(g);
  part(g, CYL_S, metalM, 0, 0.09, 0, 0.17, 0.18, 0.17);
  part(g, CYL_S, metalM, 0, 1.35, 0, 0.075, 2.5, 0.075);
  part(g, BOX, trimM, 0, 2.68, 0, 0.34, 0.12, 0.34);
  soft(part(g, BOX, lampGlassMat, 0, 2.88, 0, 0.26, 0.34, 0.26));
  part(g, BOX, trimM, 0, 3.08, 0, 0.38, 0.08, 0.38);
  soft(part(g, BOX, snowM, 0, 3.16, 0, 0.42, 0.08, 0.42));
}

// ——— arco de luces sobre el río ———
function lightArch(parent, z) {
  const xl = cx(z) - (hw(z) + 2.7),
    xr = cx(z) + (hw(z) + 2.7);
  for (const x of [xl, xr]) {
    part(parent, CYL_S, metalM, x, 3.7, z, 0.11, 6, 0.11);
    // farolillo en lo alto de cada poste
    part(parent, BOX, trimM, x, 6.55, z, 0.36, 0.12, 0.36);
    soft(part(parent, BOX, glassM, x, 6.75, z, 0.28, 0.3, 0.28));
    part(parent, BOX, trimM, x, 6.94, z, 0.42, 0.08, 0.42);
    soft(part(parent, BOX, snowM, x, 7, z, 0.46, 0.08, 0.46));
  }
  stringLights(parent, xl, 6.45, z, xr, 6.45, z, 1.15, 27, 0.07);
}

export type StoryPlan = {
  cabins: { s: number; z: number }[];
  lamps: { s: number; z: number }[];
  logs: { s: number; z: number }[];
  snowmen: { s: number; z: number }[];
  trees: { s: number; z: number }[];
  houses: { s: number; z: number; row: number }[];
  arch: number | null;
};

const ARCHES = [-60, -150, -225, -330, -420, -510, -580, -660, -740];
// cabañas fijas que no dependen del azar: el jugador las ve siempre en el mismo punto
const FIXED_CABINS = [
  // arranque del recorrido: más casas entre los metros 0 y 120
  { s: 1, z: -18 },
  { s: -1, z: -52 },
  { s: 1, z: -88 },
  { s: -1, z: -118 },
  { s: 1, z: -425 },
  { s: -1, z: -519 },
];

// decide el decorado de un tramo antes de plantar los pinos (para dejar hueco)
export function planStory(z0: number): StoryPlan {
  const rand = rngFor(Math.abs(z0) * 977 + 13);
  const cabins: { s: number; z: number }[] = FIXED_CABINS.filter(
    (c) => c.z >= z0 && c.z < z0 + L,
  );
  if (!cabins.length && rand() < 0.66) {
    const s = rand() < 0.5 ? -1 : 1;
    cabins.push({ s, z: z0 + rr(rand, 9, 31) });
    if (rand() < 0.25) cabins.push({ s: -s, z: z0 + rr(rand, 9, 31) });
  }
  const lamps: { s: number; z: number }[] = [];
  if (rand() < 0.9) lamps.push({ s: rand() < 0.5 ? -1 : 1, z: z0 + rr(rand, 4, 36) });
  if (rand() < 0.6) lamps.push({ s: rand() < 0.5 ? -1 : 1, z: z0 + rr(rand, 4, 36) });
  const logs: { s: number; z: number }[] = [];
  if (!cabins.length && rand() < 0.55) {
    logs.push({ s: rand() < 0.5 ? -1 : 1, z: z0 + rr(rand, 6, 34) });
  }
  const arch = ARCHES.find((z) => z >= z0 && z < z0 + 40) ?? null;
  return { cabins, lamps, logs, snowmen: [], trees: [], houses: [], arch };
}

// decorado del mundo infinito: menos casas que en la historia y sin arcos,
// pero con más troncos y muñecos de nieve sueltos por las orillas. El bioma
// decide cuántas casas de ciudad aparecen en cada tramo.
export function planEndless(z0: number, biome?: any): StoryPlan {
  const rand = rngFor(Math.abs(z0) * 613 + 7);
  const town = biome && Number.isFinite(biome.houses) ? biome.houses : 0;
  const cabins: { s: number; z: number }[] = [];
  // en la ciudad las casas del bioma sustituyen a las cabañas sueltas
  if (town === 0 && rand() < 0.42) cabins.push({ s: rand() < 0.5 ? -1 : 1, z: z0 + rr(rand, 8, 32) });
  const lamps: { s: number; z: number }[] = [];
  // una farola en cada orilla en todos los tramos: la noche del río infinito
  // queda alumbrada de forma continua de principio a fin
  lamps.push({ s: -1, z: z0 + rr(rand, 5, 15) });
  lamps.push({ s: 1, z: z0 + rr(rand, 22, 36) });
  if (rand() < 0.45) lamps.push({ s: rand() < 0.5 ? -1 : 1, z: z0 + rr(rand, 16, 24) });
  // ciudad: hileras de casas en las dos orillas, repartidas a lo largo del
  // tramo; la primera fila mira al río y la segunda queda detrás
  const houses: { s: number; z: number; row: number }[] = [];
  if (town > 0) {
    const perSide = Math.ceil(town / 2);
    for (const s of [-1, 1]) {
      for (let k = 0; k < perSide; k++) {
        const z = Math.min(
          z0 + L - 2.5,
          Math.max(z0 + 2.5, z0 + ((k + 0.5) / perSide) * L + rr(rand, -2.2, 2.2)),
        );
        houses.push({ s, z, row: k % 2 });
      }
    }
  }
  const logs: { s: number; z: number }[] = [];
  for (let k = 1 + ((rand() * 2) | 0); k--; ) {
    logs.push({ s: rand() < 0.5 ? -1 : 1, z: z0 + rr(rand, 4, 36) });
  }
  const snowmen: { s: number; z: number }[] = [];
  if (rand() < 0.75) {
    snowmen.push({ s: rand() < 0.5 ? -1 : 1, z: z0 + rr(rand, 4, 36) });
    if (rand() < 0.35) snowmen.push({ s: rand() < 0.5 ? -1 : 1, z: z0 + rr(rand, 4, 36) });
  }
  const trees: { s: number; z: number }[] = [];
  if (rand() < 0.4) trees.push({ s: rand() < 0.5 ? -1 : 1, z: z0 + rr(rand, 6, 34) });
  return { cabins, lamps, logs, snowmen, trees, houses, arch: null };
}

// cabaña suelta para islotes: sin patio aleatorio y con orientación libre
const NO_YARD = () => 1;
export function islandCabin(parent, x, y, z, ry = 0) {
  cabin(parent, x, z, 1, NO_YARD, ry, y);
}

// ——— casa compacta de ciudad ———
// Versión ligera de la cabaña (unas 10 mallas) para poder poblar una ciudad
// sin cargar la escena: cuerpo, tejado, nieve, ventanas, puerta y farolillo.
function townHouse(parent, x, z, s, rand, chunk = -1, ry = (-s * Math.PI) / 2, baseY = 0.7) {
  const g = new T.Group();
  g.position.set(x, baseY, z);
  // la fachada (+Z local) mira siempre al río
  g.rotation.y = ry;
  parent.add(g);
  const W = rr(rand, 3, 4.3),
    D = rr(rand, 2.5, 3.3),
    H = rr(rand, 2.1, 3.5),
    RH = rr(rand, 0.9, 1.25),
    wall = rand() < 0.5 ? woodM : woodL;
  part(g, BOX, trimM, 0, 0.14, 0, W + 0.18, 0.28, D + 0.18);
  part(g, BOX, wall, 0, H / 2 + 0.25, 0, W, H, D);
  part(g, ROOF, roofM, 0, H + 0.25, 0, W + 0.55, RH, D + 0.55);
  soft(part(g, BOX, snowM, 0, H + 0.25 + RH, 0, W + 0.16, 0.09, D + 0.16));
  // ventanas cálidas: una o dos plantas según la altura
  const wy = H > 2.8 ? 1.35 : 1.5;
  part(g, BOX, trimM, -W * 0.24, wy, D / 2 + 0.03, 1.02, 0.9, 0.08);
  part(g, BOX, glassM, -W * 0.24, wy, D / 2 + 0.075, 0.84, 0.72, 0.08);
  if (H > 2.8) {
    part(g, BOX, trimM, -W * 0.24, H - 0.35, D / 2 + 0.03, 1.02, 0.8, 0.08);
    part(g, BOX, glassM, -W * 0.24, H - 0.35, D / 2 + 0.075, 0.84, 0.62, 0.08);
  }
  // puerta y farolillo de la entrada
  part(g, BOX, trimM, W * 0.28, 1.15, D / 2 + 0.03, 0.84, 1.9, 0.08);
  part(g, BOX, woodD, W * 0.28, 1.13, D / 2 + 0.075, 0.7, 1.74, 0.08);
  soft(part(g, BOX, glassM, W * 0.28, 2.16, D / 2 + 0.14, 0.18, 0.24, 0.14));
  // chimenea con su capa de nieve
  part(g, BOX, woodD, W * 0.22, H + 0.6, -D * 0.22, 0.46, 1.4, 0.46);
  soft(part(g, BOX, snowM, W * 0.22, H + 1.32, -D * 0.22, 0.56, 0.08, 0.56));
  // guirnalda corta en la fachada (una sola malla instanciada; no en todas)
  if (rand() < 0.5)
    stringLights(g, -W / 2 + 0.1, H + 0.18, D / 2 + 0.05, W / 2 - 0.1, H + 0.18, D / 2 + 0.05, 0.1, 6, 0.045);
  // la ventana de la casa alimenta el pool de luces cálidas de la noche
  registerLamp(chunk, x - s * 2, 2.2, z);
  addObstacle(chunk, x, z, 2.1);
}

// casa de ciudad con orientación libre, para rodear la pista de la Plaza
export function plazaHouse(parent, x, z, ry, seed, baseY = 0.12, chunk = -1) {
  const rand = rngFor((Math.abs(seed) >>> 0) || 1);
  townHouse(parent, x, z, 1, rand, chunk, ry, baseY);
}

// construye las casas de un tramo de ciudad en su propio grupo (para poder
// ocultarlas por distancia sin tocar el resto del tramo)
export function buildTown(parent, houses, chunk = -1) {
  for (const h of houses) {
    const rand = rngFor(Math.abs(h.z * 563 + h.s * 97 + h.row * 31) | 0);
    const off = h.row ? rr(rand, 11, 15.5) : rr(rand, 5, 7.6);
    const x = cx(h.z) + h.s * (hw(h.z) + off);
    townHouse(parent, x, h.z, h.s, rand, chunk);
  }
}

export function buildStory(parent, plan: StoryPlan, chunk = -1) {
  for (const c of plan.cabins) {
    const rand = rngFor(Math.abs(c.z * 733 + c.s * 91) | 0);
    const x = cx(c.z) + c.s * (hw(c.z) + rr(rand, 6.2, 8.2));
    cabin(parent, x, c.z, c.s, rand);
    addObstacle(chunk, x, c.z, 2.6);
    // la ventana del porche también aporta luz cálida de noche
    registerLamp(chunk, x - c.s * 2, 2.3, c.z);
  }
  for (const l of plan.lamps) {
    const rand = rngFor(Math.abs(l.z * 311 + 29) | 0);
    const x = cx(l.z) + l.s * (hw(l.z) + rr(rand, 3, 4));
    lampPost(parent, x, l.z, rr(rand, 0, TAU));
    addObstacle(chunk, x, l.z, 0.35);
    // el farol se enciende solo de noche: guarda dónde está su luz
    registerLamp(chunk, x, 3.35, l.z);
  }
  for (const l of plan.logs) {
    const rand = rngFor(Math.abs(l.z * 419 + 71) | 0);
    const x = cx(l.z) + l.s * (hw(l.z) + rr(rand, 2.6, 4));
    const g = new T.Group();
    g.position.set(x, 0.7, l.z);
    g.rotation.y = rr(rand, 0, TAU);
    parent.add(g);
    logPile(g, 0, 0);
    addObstacle(chunk, x, l.z, 0.9);
  }
  for (const m of plan.snowmen) {
    const rand = rngFor(Math.abs(m.z * 503 + 17) | 0);
    const x = cx(m.z) + m.s * (hw(m.z) + rr(rand, 2.8, 4.4));
    snowman(parent, x, m.z, rr(rand, 0, TAU), 0.7);
    addObstacle(chunk, x, m.z, 0.55);
  }
  for (const t of plan.trees) {
    const rand = rngFor(Math.abs(t.z * 349 + 43) | 0);
    const x = cx(t.z) + t.s * (hw(t.z) + rr(rand, 3.4, 5.2));
    xmasTree(parent, x, t.z, rr(rand, 0.7, 1), 0.7);
    addObstacle(chunk, x, t.z, 0.8);
  }
  if (plan.arch != null) lightArch(parent, plan.arch);
}
