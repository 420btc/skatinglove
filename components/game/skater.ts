// @ts-nocheck
import * as T from 'three';
import { scene, mat, mesh } from './core';

// patinadora
const girl = new T.Group(),
  pivot = new T.Group(),
  body = new T.Group();
// giro primero y luego inclinación sobre los pies (para las rampas)
girl.rotation.order = 'YXZ';
girl.add(pivot);
pivot.add(body);
pivot.position.y = 1.2;
body.position.y = -1.2;
const teal = mat(0x7df9ff),
  skin = mat(0xf1b996),
  hair = mat(0x4a2b18),
  steel = mat(0xdfeaff);
// materiales de la versión nueva
const pantsBlk = mat(0x15161c),
  bootWhite = mat(0xf7f6ff),
  pink = mat(0xff8fc7),
  eye = mat(0x241a12),
  cordM = mat(0xdfe8ff);

const DEFAULT_COAT = '#2b59ff';
const DEFAULT_ACCENT = '#f2f7ff';

// sudadera propia de cada jugador: color base + distintivo en la espalda.
// en el cilindro, el centro del UV (u = 0.5) cae en la espalda (z negativa)
function hoodieTexture(base: string, accent: string, badge: string) {
  const c = document.createElement('canvas');
  c.width = c.height = 512;
  const x = c.getContext('2d');
  if (x) {
    x.fillStyle = base;
    x.fillRect(0, 0, 512, 512);
    // bajo ribeteado algo más oscuro
    x.fillStyle = 'rgba(0, 0, 0, 0.14)';
    x.fillRect(0, 480, 512, 32);
    x.textAlign = 'center';
    x.textBaseline = 'middle';
    x.font = '700 170px "Segoe UI", Arial, sans-serif';
    x.lineWidth = 10;
    x.strokeStyle = 'rgba(9, 18, 70, 0.55)';
    x.fillStyle = accent;
    x.strokeText(badge, 256, 225);
    x.fillText(badge, 256, 225);
  }
  const t = new T.CanvasTexture(c);
  t.anisotropy = 4;
  return t;
}

const cyl = (a, b, h) => new T.CylinderGeometry(a, b, h, 12),
  ball = new T.SphereGeometry(1, 16, 12),
  box = new T.BoxGeometry(1, 1, 1);

type HoodieOptions = {
  color?: string;
  accent?: string;
  badge?: string;
  beanie?: boolean;
};

// ——— la patinadora: chica lowpoly con codos, rodillas y manos ———
export function buildModern(options: HoodieOptions = {}) {
  const g = new T.Group();
  const knees = [],
    feet = [];
  const base = options.color || DEFAULT_COAT;
  const accent = options.accent || DEFAULT_ACCENT;
  const badge = String(options.badge || 'A').slice(0, 2);
  const hoodieMat = mat(base);
  const pocketMat = mat(new T.Color(base).multiplyScalar(0.72).getHex());
  const texture = hoodieTexture(base, accent, badge);
  const torsoMat = new T.MeshLambertMaterial({ map: texture });
  const ownMats = [hoodieMat, pocketMat, torsoMat];

  // cadera / pantalón negro
  mesh(cyl(0.19, 0.2, 0.2), pantsBlk, g, 0, 0.87, 0);
  // sudadera con el color y el distintivo del jugador (el número queda en la espalda)
  mesh(cyl(0.25, 0.21, 0.6, 24), torsoMat, g, 0, 1.2, 0);
  // bolsillo canguro y cordones delanteros
  mesh(box, pocketMat, g, 0, 1.02, 0.185, 0.24, 0.14, 0.06);
  mesh(cyl(0.012, 0.012, 0.16), cordM, g, -0.07, 1.31, 0.245);
  mesh(cyl(0.012, 0.012, 0.16), cordM, g, 0.07, 1.31, 0.245);
  // capucha caída detrás del cuello
  mesh(ball, hoodieMat, g, 0, 1.5, -0.13, 0.23, 0.14, 0.13);
  // cuello y cabeza de piel
  mesh(cyl(0.065, 0.07, 0.12), skin, g, 0, 1.55, 0);
  mesh(ball, skin, g, 0, 1.78, 0, 0.25);
  // ojos mínimos sobre la cara (mira hacia +Z)
  mesh(ball, eye, g, -0.085, 1.8, 0.228, 0.03, 0.035, 0.025);
  mesh(ball, eye, g, 0.085, 1.8, 0.228, 0.03, 0.035, 0.025);
  // pelo moreno castaño
  mesh(ball, hair, g, 0, 1.85, -0.07, 0.27, 0.26, 0.25);
  mesh(ball, hair, g, 0, 1.93, 0.03, 0.235, 0.13, 0.18);
  mesh(ball, hair, g, 0, 1.68, -0.16, 0.24, 0.3, 0.15);
  // la coleta termina por encima del distintivo para no taparlo
  mesh(ball, hair, g, 0, 1.5, -0.2, 0.16, 0.16, 0.11);
  mesh(ball, hair, g, -0.19, 1.62, -0.1, 0.075, 0.28, 0.075);
  mesh(ball, hair, g, 0.19, 1.62, -0.1, 0.075, 0.28, 0.075);
  // gorro de lana a juego: solo para los avatares de los demás jugadores
  if (options.beanie) {
    const beanieMat = mat(base);
    const trimMat = mat(accent);
    ownMats.push(beanieMat, trimMat);
    mesh(ball, beanieMat, g, 0, 2.0, -0.01, 0.27, 0.14, 0.27);
    mesh(cyl(0.275, 0.27, 0.06), trimMat, g, 0, 1.925, -0.01);
    mesh(ball, trimMat, g, 0, 2.14, -0.01, 0.065);
  }

  // brazos: hombro + codo + antebrazo + mano de piel
  const arms = [-1, 1].map((s) => {
    const sh = new T.Group();
    sh.position.set(s * 0.27, 1.46, 0);
    mesh(ball, hoodieMat, sh, 0, 0, 0, 0.1);
    mesh(cyl(0.085, 0.075, 0.3), hoodieMat, sh, 0, -0.15, 0);
    const fore = new T.Group();
    fore.position.set(0, -0.3, 0);
    fore.rotation.x = -0.25; // flexión natural del codo
    mesh(ball, hoodieMat, fore, 0, 0, 0, 0.075);
    mesh(cyl(0.07, 0.06, 0.26), hoodieMat, fore, 0, -0.13, 0);
    mesh(cyl(0.062, 0.062, 0.045), bootWhite, fore, 0, -0.27, 0);
    mesh(ball, skin, fore, 0, -0.325, 0, 0.058, 0.072, 0.062);
    sh.add(fore);
    g.add(sh);
    return sh;
  });

  // piernas: muslo + rodilla + pantorrilla + bota blanca con toque morado
  const legs = [-1, 1].map((s) => {
    const hip = new T.Group();
    hip.position.set(s * 0.13, 0.8, 0);
    mesh(cyl(0.105, 0.095, 0.34), pantsBlk, hip, 0, -0.17, 0);
    const knee = new T.Group();
    knee.position.set(0, -0.34, 0);
    knees.push(knee);
    mesh(ball, pantsBlk, knee, 0, 0, 0, 0.09);
    mesh(cyl(0.09, 0.075, 0.3), pantsBlk, knee, 0, -0.15, 0);
    // tobillo: permite mantener el patín plano al flexionar la rodilla
    const foot = new T.Group();
    foot.position.set(0, -0.3, 0);
    feet.push(foot);
    // bota blanca redondeada: cuerpo bajo + puntera y talón curvos
    mesh(box, bootWhite, foot, 0, 0, 0.02, 0.19, 0.17, 0.24);
    mesh(ball, bootWhite, foot, 0, -0.005, 0.16, 0.095, 0.082, 0.115);
    mesh(ball, bootWhite, foot, 0, -0.005, -0.06, 0.095, 0.082, 0.08);
    // toques rosas diminutos: puntera curva y talón
    mesh(ball, pink, foot, 0, -0.015, 0.245, 0.062, 0.032, 0.045);
    mesh(ball, pink, foot, 0, 0.03, -0.125, 0.05, 0.025, 0.025);
    // cuchilla con la punta delantera levantada
    mesh(box, steel, foot, 0, -0.115, 0.05, 0.035, 0.06, 0.42);
    const tip = mesh(box, steel, foot, 0, -0.095, 0.27, 0.035, 0.05, 0.1);
    tip.rotation.x = -0.5;
    knee.add(foot);
    hip.add(knee);
    g.add(hip);
    return hip;
  });

  return {
    group: g,
    arms,
    legs,
    knees,
    feet,
    hoodie: { mats: ownMats, texture },
  };
}

// la patinadora es siempre el modelo 3D de Alejandra: el modelo procedural
// antiguo ya no se añade a la escena
const model = buildModern();

const neck = new T.Object3D();
neck.position.set(0, 1.52, -0.2);
body.add(neck);
const scarf = [...Array(7)].map(() => mesh(box, teal, scene, 0, 1.5, 0, 0.2, 0.07, 0.28));
// la bufanda ya no se usa: la patinadora va siempre sin ella
const scarfOn = false;
for (const o of scarf) o.visible = scarfOn;

export const getScarf = () => scarfOn;
scene.add(girl);
const mirror = girl.clone(true);
mirror.scale.y = -1;
scene.add(mirror);
const parts = [],
  mparts = [];
girl.traverse((o) => parts.push(o));
const mirrorOf = new Map();
mirror.traverse((o) => {
  mirrorOf.set(parts[mparts.length], o);
  mparts.push(o);
  o.castShadow = false;
});

// las animaciones usan estos mismos grupos de hombro, cadera, rodilla y tobillo
export const arms = model.arms,
  legs = model.legs,
  knees = model.knees,
  feet = model.feet;
let figureVisible = true;

const meshes = [];
model.group.traverse((o) => {
  if (o.isMesh) meshes.push(o);
});
const mirrorMeshes = meshes.map((m) => mirrorOf.get(m));

function refreshVisibility() {
  for (const m of meshes) m.visible = figureVisible;
  for (const m of mirrorMeshes) if (m) m.visible = figureVisible;
  mirror.visible = figureVisible;
}

export function setFigureVisible(on: boolean) {
  figureVisible = !!on;
  refreshVisibility();
}
refreshVisibility();

export { girl, pivot, body, scarf, neck, mirror, parts, mparts };
