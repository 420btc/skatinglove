// @ts-nocheck
import * as T from 'three';
import { scene, cx } from './core';
import { GOAL } from './journey';

export const kissesTotal = 5;
let found = 0;
export const getKissesFound = () => found;

function upperLip() {
  const s = new T.Shape();
  s.moveTo(-0.5, 0.02);
  s.bezierCurveTo(-0.44, 0.2, -0.24, 0.29, -0.06, 0.14);
  s.bezierCurveTo(-0.02, 0.1, 0.02, 0.1, 0.06, 0.14);
  s.bezierCurveTo(0.24, 0.29, 0.44, 0.2, 0.5, 0.02);
  s.bezierCurveTo(0.3, 0.07, -0.3, 0.07, -0.5, 0.02);
  return s;
}
function lowerLip() {
  const s = new T.Shape();
  s.moveTo(-0.5, -0.02);
  s.bezierCurveTo(-0.44, -0.26, -0.2, -0.38, 0, -0.38);
  s.bezierCurveTo(0.2, -0.38, 0.44, -0.26, 0.5, -0.02);
  s.bezierCurveTo(0.3, -0.07, -0.3, -0.07, -0.5, -0.02);
  return s;
}
const extrude = {
  depth: 0.16,
  bevelEnabled: true,
  bevelSegments: 3,
  bevelSize: 0.035,
  bevelThickness: 0.035,
  curveSegments: 28,
  steps: 1,
};
const upperGeo = new T.ExtrudeGeometry(upperLip(), extrude);
const lowerGeo = new T.ExtrudeGeometry(lowerLip(), extrude);
upperGeo.translate(0, 0, -0.08);
lowerGeo.translate(0, 0, -0.08);

const upperMat = new T.MeshStandardMaterial({
  color: 0xc42b55,
  roughness: 0.3,
  metalness: 0.08,
  emissive: 0x2a0010,
  emissiveIntensity: 0.9,
});
const lowerMat = new T.MeshStandardMaterial({
  color: 0xe2507b,
  roughness: 0.22,
  metalness: 0.12,
  emissive: 0x33000f,
  emissiveIntensity: 0.7,
});
const mouthMat = new T.MeshBasicMaterial({ color: 0x4a0618 });
const mouthGeo = new T.BoxGeometry(0.92, 0.1, 0.1);

function glowTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const x = c.getContext('2d');
  const g = x.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.3, 'rgba(255,150,190,0.75)');
  g.addColorStop(1, 'rgba(255,90,150,0)');
  x.fillStyle = g;
  x.fillRect(0, 0, 64, 64);
  return new T.CanvasTexture(c);
}
const glowMat = new T.SpriteMaterial({
  map: glowTexture(),
  color: 0xff7fa6,
  transparent: true,
  opacity: 0.55,
  depthWrite: false,
  blending: T.AdditiveBlending,
});

const kisses = [];
const fractions = [0.16, 0.34, 0.52, 0.7, 0.86];
const offsets = [0.9, -1.1, 0.6, -0.8, 1.0];
fractions.forEach((f, i) => {
  const z = -f * GOAL;
  const g = new T.Group();
  const up = new T.Mesh(upperGeo, upperMat);
  const lo = new T.Mesh(lowerGeo, lowerMat);
  const mouth = new T.Mesh(mouthGeo, mouthMat);
  up.position.y = 0.018;
  lo.position.y = -0.018;
  mouth.position.set(0, 0, -0.02);
  up.castShadow = lo.castShadow = true;
  const halo = new T.Sprite(glowMat);
  halo.scale.setScalar(2.8);
  halo.position.z = -0.3;
  g.add(up, lo, mouth, halo);
  g.scale.setScalar(1.18);
  g.rotation.x = -0.12;
  g.position.set(cx(z) + offsets[i], 2.4, z);
  scene.add(g);
  kisses.push({ g, ph: i * 0.9, found: false });
});

export function collectKiss(x, z) {
  for (const k of kisses) {
    if (k.found) continue;
    if (Math.hypot(k.g.position.x - x, k.g.position.z - z) < 4.4) {
      k.found = true;
      k.g.visible = false;
      found++;
      return {
        x: k.g.position.x,
        z: k.g.position.z,
        n: found,
        total: kissesTotal,
      };
    }
  }
  return null;
}

export function updateKisses(t) {
  for (const k of kisses) {
    if (k.found) continue;
    k.g.position.y = 2.4 + Math.sin(t * 1.4 + k.ph) * 0.18;
    k.g.rotation.y = t * 0.6 + k.ph;
    k.g.scale.setScalar(1.18 + Math.sin(t * 2 + k.ph) * 0.03);
  }
}
