// @ts-nocheck
import * as T from 'three';
import { scene, mat, mesh } from './core';

// patinadora
const girl = new T.Group(),
  pivot = new T.Group(),
  body = new T.Group();
girl.add(pivot);
pivot.add(body);
pivot.position.y = 1.2;
body.position.y = -1.2;
const coat = mat(0x2b59ff),
  teal = mat(0x7df9ff),
  skin = mat(0xf1b996),
  hair = mat(0x4a2b18),
  pants = mat(0x1a2f8f),
  white = mat(0xfff5ea),
  steel = mat(0xdfeaff);

// abrigo azul eléctrico con una "A" pintada en la espalda:
// en el cilindro, el centro del UV (u = 0.5) cae en la espalda (z negativa)
function coatTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 512;
  const x = c.getContext('2d');
  x.fillStyle = '#2b59ff';
  x.fillRect(0, 0, 512, 512);
  x.textAlign = 'center';
  x.textBaseline = 'middle';
  x.font = '700 140px "Segoe UI", Arial, sans-serif';
  x.lineWidth = 8;
  x.strokeStyle = 'rgba(9, 18, 70, 0.55)';
  x.fillStyle = '#f2f7ff';
  x.strokeText('A', 256, 340);
  x.fillText('A', 256, 340);
  const t = new T.CanvasTexture(c);
  t.anisotropy = 4;
  return t;
}
const torsoMat = new T.MeshLambertMaterial({ map: coatTexture(), color: 0xffffff });

const cyl = (a, b, h) => new T.CylinderGeometry(a, b, h, 12),
  ball = new T.SphereGeometry(1, 16, 12),
  box = new T.BoxGeometry(1, 1, 1);
mesh(new T.CylinderGeometry(0.22, 0.34, 0.8, 24), torsoMat, body, 0, 1.12, 0);
mesh(cyl(0.35, 0.36, 0.1), white, body, 0, 0.76, 0);
mesh(ball, skin, body, 0, 1.78, 0, 0.25);
// pelo castaño oscuro, largo y cayendo por la espalda
mesh(ball, hair, body, 0, 1.84, -0.06, 0.285);
mesh(ball, hair, body, 0, 1.92, 0.04, 0.24, 0.14, 0.19);
mesh(ball, hair, body, 0, 1.62, -0.17, 0.25, 0.4, 0.16);
mesh(ball, hair, body, 0, 1.4, -0.2, 0.17, 0.22, 0.12);
mesh(ball, hair, body, -0.19, 1.6, -0.11, 0.08, 0.3, 0.08);
mesh(ball, hair, body, 0.19, 1.6, -0.11, 0.08, 0.3, 0.08);
mesh(cyl(0.22, 0.22, 0.15), teal, body, 0, 1.52, 0);
const limb = (x, y, m, len, r) => {
  const j = new T.Group();
  j.position.set(x, y, 0);
  mesh(cyl(r, r * 0.85, len), m, j, 0, -len / 2, 0);
  body.add(j);
  return j;
};
const arms = [-1, 1].map((s) => {
  const a = limb(s * 0.26, 1.45, coat, 0.6, 0.09);
  mesh(ball, teal, a, 0, -0.65, 0, 0.1);
  return a;
});
const legs = [-1, 1].map((s) => {
  const l = limb(s * 0.17, 0.82, pants, 0.66, 0.1);
  mesh(box, white, l, 0, -0.66, 0.06, 0.2, 0.18, 0.36);
  mesh(box, steel, l, 0, -0.79, 0.07, 0.04, 0.08, 0.48);
  return l;
});
const neck = new T.Object3D();
neck.position.set(0, 1.52, -0.2);
body.add(neck);
const scarf = [...Array(7)].map(() => mesh(box, teal, scene, 0, 1.5, 0, 0.2, 0.07, 0.28));
// bufanda opcional: se puede ocultar desde el panel de personaje
let scarfOn = true;
try {
  const saved = JSON.parse(localStorage.getItem('rio:settings') || 'null');
  if (saved && typeof saved.scarf === 'boolean') scarfOn = saved.scarf;
} catch {}
for (const o of scarf) o.visible = scarfOn;

export const getScarf = () => scarfOn;
export function setScarf(on: boolean) {
  scarfOn = on;
  for (const o of scarf) o.visible = on;
}
scene.add(girl);
const mirror = girl.clone(true);
mirror.scale.y = -1;
scene.add(mirror);
const parts = [],
  mparts = [];
girl.traverse((o) => parts.push(o));
mirror.traverse((o) => {
  mparts.push(o);
  o.castShadow = false;
});

export { girl, pivot, body, arms, legs, scarf, neck, mirror, parts, mparts };
