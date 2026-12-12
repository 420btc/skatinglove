// @ts-nocheck
// ——— Mundo Plaza ———
// Pista de hielo cuadrada de estilo profesional, rodeada de casas, con isla
// central de árboles, bandas publicitarias y focos. Es un mundo estático: no
// usa chunks ni el río, y siempre se juega en una sala online automática.
import * as T from 'three';
import { scene, mat, mesh, canvas, rnd } from './core';
import { iceMat, iceLayers } from './ice';
import { islandCabin, lampPost, plazaHouse, xmasTree } from './props';
import { pine } from './world';
import { registerLamp, clearLamps } from './light';
import { clearObstacles } from './obstacles';

export const PLAZA_HALF = 56; // mitad del lado de la pista (112 × 112 m)
export const PLAZA_ISLAND_R = 8; // radio de la isla central con árboles
export const PLAZA_LIMIT = PLAZA_HALF - 1.25; // tope de patinaje contra la banda
const PLAZA_CHUNK = 9001; // id propio para las farolas de este mundo
const SIZE = PLAZA_HALF * 2;
const TAU = Math.PI * 2;
const GROUND_Y = 0.12;

const BOX = new T.BoxGeometry(1, 1, 1);
const CYL = new T.CylinderGeometry(1, 1, 1, 12);
const PLANE = new T.PlaneGeometry(SIZE, SIZE);

const snowM = mat(0xe9effc);
const boardM = mat(0xf5f0ff);
const trimM = mat(0x2f4463);
const stoneM = mat(0x5c6270, { flatShading: true });
const benchM = mat(0x6d4a37, { flatShading: true });
const hillM = mat(0xdfe8f7, { flatShading: true });
const adMats = [0x3f6c8f, 0xa23a56, 0x5d7a45, 0xe7d7a6, 0x7f609c].map((c) => mat(c));

let group = null;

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

// ——— marcas profesionales sobre el hielo ———
function markingsTexture() {
  const [c, g] = canvas(1024);
  g.clearRect(0, 0, 1024, 1024);
  const S = 1024,
    m = 54;
  // borde
  g.strokeStyle = 'rgba(255,255,255,0.5)';
  g.lineWidth = 5;
  g.strokeRect(m, m, S - m * 2, S - m * 2);
  // círculo central
  g.strokeStyle = 'rgba(159,227,255,0.6)';
  g.lineWidth = 7;
  g.beginPath();
  g.arc(512, 512, 150, 0, 7);
  g.stroke();
  g.fillStyle = 'rgba(255,255,255,0.7)';
  g.beginPath();
  g.arc(512, 512, 12, 0, 7);
  g.fill();
  // cuatro círculos de saque
  for (const [x, z] of [
    [264, 264],
    [760, 264],
    [264, 760],
    [760, 760],
  ]) {
    g.strokeStyle = 'rgba(255,255,255,0.42)';
    g.lineWidth = 4;
    g.beginPath();
    g.arc(x, z, 82, 0, 7);
    g.stroke();
    g.fillStyle = 'rgba(255,255,255,0.55)';
    g.beginPath();
    g.arc(x, z, 8, 0, 7);
    g.fill();
  }
  // líneas de fondo y puntos de penalti
  g.strokeStyle = 'rgba(255,255,255,0.35)';
  g.lineWidth = 4;
  for (const z of [196, 828]) {
    g.beginPath();
    g.moveTo(330, z);
    g.lineTo(694, z);
    g.stroke();
    g.fillStyle = 'rgba(255,255,255,0.55)';
    g.beginPath();
    g.arc(512, z, 9, 0, 7);
    g.fill();
  }
  const t = new T.CanvasTexture(c);
  t.anisotropy = 8;
  return t;
}

// ——— cartel luminoso de la entrada ———
function signTexture() {
  const c = document.createElement('canvas');
  c.width = 1024;
  c.height = 256;
  const g = c.getContext('2d');
  const gr = g.createLinearGradient(0, 0, 0, 256);
  gr.addColorStop(0, '#14233c');
  gr.addColorStop(1, '#0a1424');
  g.fillStyle = gr;
  g.fillRect(0, 0, 1024, 256);
  g.strokeStyle = 'rgba(159,227,255,0.85)';
  g.lineWidth = 8;
  g.strokeRect(10, 10, 1004, 236);
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillStyle = '#eaf6ff';
  g.font = 'bold 96px Georgia, serif';
  g.fillText('PLAZA DE HIELO', 512, 112);
  g.fillStyle = 'rgba(159,227,255,0.9)';
  g.font = '600 36px Arial, sans-serif';
  g.fillText('PISTA CENTRAL · SIEMPRE ONLINE', 512, 198);
  const t = new T.CanvasTexture(c);
  t.anisotropy = 8;
  return t;
}

function bench(parent, x, z, ry) {
  const g = new T.Group();
  g.position.set(x, 0.24, z);
  g.rotation.y = ry;
  parent.add(g);
  part(g, BOX, benchM, 0, 0.5, 0, 2.4, 0.12, 0.62);
  part(g, BOX, benchM, 0, 0.95, -0.32, 2.4, 0.5, 0.1);
  for (const s of [-1, 1]) part(g, BOX, stoneM, s * 1, 0.25, 0, 0.14, 0.5, 0.5);
  soft(part(g, BOX, snowM, 0, 0.58, 0, 2.4, 0.05, 0.62));
}

function boards(parent) {
  // suelo de nieve alrededor, dejando libre el cuadrado de hielo
  const outer = 150;
  soft(mesh(BOX, snowM, parent, 0, GROUND_Y / 2, -(PLAZA_HALF + (outer - PLAZA_HALF) / 2), outer * 2, GROUND_Y, outer - PLAZA_HALF));
  soft(mesh(BOX, snowM, parent, 0, GROUND_Y / 2, PLAZA_HALF + (outer - PLAZA_HALF) / 2, outer * 2, GROUND_Y, outer - PLAZA_HALF));
  soft(mesh(BOX, snowM, parent, -(PLAZA_HALF + (outer - PLAZA_HALF) / 2), GROUND_Y / 2, 0, outer - PLAZA_HALF, GROUND_Y, SIZE));
  soft(mesh(BOX, snowM, parent, PLAZA_HALF + (outer - PLAZA_HALF) / 2, GROUND_Y / 2, 0, outer - PLAZA_HALF, GROUND_Y, SIZE));

  const wallH = 1.2,
    wallY = GROUND_Y + wallH / 2,
    railY = GROUND_Y + wallH + 0.05;
  for (const s of [-1, 1]) {
    // bandas norte/sur y este/oeste
    part(parent, BOX, boardM, 0, wallY, s * (PLAZA_HALF + 0.2), SIZE + 0.8, wallH, 0.4);
    part(parent, BOX, boardM, s * (PLAZA_HALF + 0.2), wallY, 0, 0.4, wallH, SIZE + 0.8);
    part(parent, BOX, trimM, 0, railY, s * (PLAZA_HALF + 0.2), SIZE + 1, 0.1, 0.54);
    part(parent, BOX, trimM, s * (PLAZA_HALF + 0.2), railY, 0, 0.54, 0.1, SIZE + 1);
  }
  // postes y paneles publicitarios
  const slots = [-42, -28, -14, 0, 14, 28, 42];
  slots.forEach((u, i) => {
    for (const s of [-1, 1]) {
      part(parent, BOX, trimM, u, wallY, s * (PLAZA_HALF + 0.2), 0.24, wallH + 0.14, 0.48);
      part(parent, BOX, trimM, s * (PLAZA_HALF + 0.2), wallY, u, 0.48, wallH + 0.14, 0.24);
      // cara interior: el anuncio que ve quien patina
      soft(part(parent, BOX, adMats[i % adMats.length], u, GROUND_Y + 0.52, s * (PLAZA_HALF - 0.015), 12.6, 0.72, 0.07));
      soft(part(parent, BOX, adMats[(i + 2) % adMats.length], s * (PLAZA_HALF - 0.015), GROUND_Y + 0.52, u, 0.07, 0.72, 12.6));
    }
  });
  // esquinas
  for (const sx of [-1, 1])
    for (const sz of [-1, 1]) part(parent, BOX, trimM, sx * (PLAZA_HALF + 0.2), wallY, sz * (PLAZA_HALF + 0.2), 0.7, wallH + 0.2, 0.7);

  // cartel sobre la banda norte, de cara a la cámara de juego
  for (const sx of [-10, 10])
    part(parent, CYL, trimM, sx, GROUND_Y + 6.8, -(PLAZA_HALF + 2.6), 0.16, 13.6, 0.16);
  const sign = new T.Mesh(
    new T.PlaneGeometry(26, 4.4),
    new T.MeshBasicMaterial({ map: signTexture(), side: T.DoubleSide }),
  );
  sign.position.set(0, GROUND_Y + 10.2, -(PLAZA_HALF + 2.6));
  parent.add(sign);
  soft(part(parent, BOX, trimM, 0, GROUND_Y + 10.2, -(PLAZA_HALF + 2.75), 26.6, 4.8, 0.18));
}

function centerIsland(parent) {
  const disc = new T.CylinderGeometry(PLAZA_ISLAND_R, PLAZA_ISLAND_R + 0.6, 0.24, 48);
  mesh(disc, snowM, parent, 0, GROUND_Y, 0);
  const rim = mesh(new T.TorusGeometry(PLAZA_ISLAND_R - 0.1, 0.16, 6, 48), stoneM, parent, 0, GROUND_Y + 0.13, 0);
  rim.rotation.x = Math.PI / 2;
  const top = GROUND_Y + 0.12;
  xmasTree(parent, 0, 0, 2.2, top);
  xmasTree(parent, -3.2, 1.4, 1.05, top);
  xmasTree(parent, 3.1, -1.3, 1.15, top);
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * TAU + Math.PI / 4,
      x = Math.cos(a) * 6,
      z = Math.sin(a) * 6,
      ry = Math.atan2(-x, -z);
    bench(parent, x, z, ry);
  }
}

function town(parent) {
  // anillo de casas de ciudad mirando al centro
  const ring = [
    [-42, -74],
    [-21, -74],
    [0, -74],
    [21, -74],
    [42, -74],
    [-42, 74],
    [-21, 74],
    [0, 74],
    [21, 74],
    [42, 74],
    [-74, -24],
    [-74, 24],
    [74, -24],
    [74, 24],
  ];
  for (const [x, z] of ring) {
    const ry = Math.atan2(-x, -z);
    plazaHouse(parent, x, z, ry, x * 131 + z * 17 + 11, GROUND_Y, PLAZA_CHUNK);
    registerLamp(PLAZA_CHUNK, x, 1.75, z);
  }
  // esquinas con cabañas de madera para dar calidez
  for (const sx of [-1, 1])
    for (const sz of [-1, 1]) {
      const x = sx * 63,
        z = sz * 63,
        ry = Math.atan2(-x, -z);
      islandCabin(parent, x, GROUND_Y, z, ry);
      registerLamp(PLAZA_CHUNK, x, 2.4, z);
    }
  // farolas alrededor de la pista
  for (const [x, z] of [
    [-61, -61],
    [61, -61],
    [-61, 61],
    [61, 61],
    [0, -61],
    [0, 61],
    [-61, 0],
    [61, 0],
  ]) {
    lampPost(parent, x, z, Math.atan2(-x, -z), GROUND_Y);
    registerLamp(PLAZA_CHUNK, x, 3.02, z);
  }
  // pinos detrás de las casas y colinas al fondo
  for (const [x, z] of [
    [-52, -90],
    [52, -90],
    [-52, 90],
    [52, 90],
    [-90, -52],
    [90, -52],
    [-90, 52],
    [90, 52],
    [-94, 0],
    [94, 0],
    [0, -94],
    [0, 94],
  ])
    pine(parent, x, z, GROUND_Y);
  const hillGeo = new T.SphereGeometry(1, 12, 8);
  for (let i = 0; i < 14; i++) {
    const a = (i / 14) * TAU,
      r = 138 + rnd(-8, 18),
      h = rnd(16, 34),
      o = mesh(hillGeo, hillM, parent, Math.cos(a) * r, -h * 0.42, Math.sin(a) * r, h * 1.6, h, h * 1.2);
    soft(o);
    o.receiveShadow = false;
  }
}

export function buildPlazaWorld() {
  dropPlazaWorld();
  const G = new T.Group();
  group = G;
  scene.add(G);

  // la textura del hielo se repite en cuadrado (el río usa 5×1)
  if (iceMat.map) {
    iceMat.map.repeat.set(3, 3);
    iceMat.map.needsUpdate = true;
  }
  for (const l of iceLayers)
    if (l.mat.map) {
      l.mat.map.repeat.set(2, 2);
      l.mat.map.needsUpdate = true;
    }

  // hielo y capas de profundidad
  const ice = new T.Mesh(PLANE, iceMat);
  ice.rotation.x = -Math.PI / 2;
  ice.position.y = 0;
  ice.receiveShadow = true;
  ice.renderOrder = 1;
  G.add(ice);
  for (const l of iceLayers) {
    const lm = new T.Mesh(PLANE, l.mat);
    lm.rotation.x = -Math.PI / 2;
    lm.position.y = l.y;
    lm.renderOrder = 0;
    G.add(lm);
  }
  const marks = new T.Mesh(
    PLANE,
    new T.MeshBasicMaterial({
      map: markingsTexture(),
      transparent: true,
      depthWrite: false,
    }),
  );
  marks.rotation.x = -Math.PI / 2;
  marks.position.y = 0.008;
  marks.renderOrder = 2;
  G.add(marks);

  boards(G);
  centerIsland(G);
  town(G);
}

export function dropPlazaWorld() {
  if (!group) return;
  scene.remove(group);
  group = null;
  clearLamps(PLAZA_CHUNK);
  clearObstacles(PLAZA_CHUNK);
  // devuelve el hielo a su repetición de río por si se vuelve sin recargar
  if (iceMat.map) {
    iceMat.map.repeat.set(5, 1);
    iceMat.map.needsUpdate = true;
  }
  for (const l of iceLayers)
    if (l.mat.map) {
      l.mat.map.repeat.set(2, 1);
      l.mat.map.needsUpdate = true;
    }
}
