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
const coat = mat(0xf2b233),
  teal = mat(0x1fb5a8),
  skin = mat(0xf1b996),
  dark = mat(0x3a2348),
  white = mat(0xfff5ea),
  steel = mat(0xdfeaff);
const cyl = (a, b, h) => new T.CylinderGeometry(a, b, h, 12),
  ball = new T.SphereGeometry(1, 16, 12),
  box = new T.BoxGeometry(1, 1, 1);
mesh(cyl(0.23, 0.46, 0.8), coat, body, 0, 1.12, 0);
mesh(cyl(0.47, 0.48, 0.1), white, body, 0, 0.76, 0);
mesh(ball, skin, body, 0, 1.78, 0, 0.25);
mesh(ball, dark, body, 0, 1.84, -0.06, 0.28);
mesh(ball, white, body, 0, 1.99, -0.03, 0.25, 0.18, 0.25);
mesh(ball, teal, body, 0, 2.2, -0.04, 0.11);
mesh(cyl(0.27, 0.27, 0.15), teal, body, 0, 1.52, 0);
const limb = (x, y, m, len, r) => {
  const j = new T.Group();
  j.position.set(x, y, 0);
  mesh(cyl(r, r * 0.85, len), m, j, 0, -len / 2, 0);
  body.add(j);
  return j;
};
const arms = [-1, 1].map((s) => {
  const a = limb(s * 0.26, 1.45, coat, 0.6, 0.1);
  mesh(ball, teal, a, 0, -0.65, 0, 0.11);
  return a;
});
const legs = [-1, 1].map((s) => {
  const l = limb(s * 0.17, 0.82, dark, 0.66, 0.11);
  mesh(box, white, l, 0, -0.66, 0.06, 0.2, 0.18, 0.36);
  mesh(box, steel, l, 0, -0.79, 0.07, 0.04, 0.08, 0.48);
  return l;
});
const neck = new T.Object3D();
neck.position.set(0, 1.52, -0.2);
body.add(neck);
const scarf = [...Array(9)].map(() => mesh(box, teal, scene, 0, 1.5, 0, 0.2, 0.07, 0.28));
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
