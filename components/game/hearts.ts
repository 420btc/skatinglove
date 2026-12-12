// @ts-nocheck
import * as T from 'three';
import { scene, cx, hw } from './core';

export const heartsTotal = 13;
let found = 0;
export const getHeartsFound = () => found;

// silueta de corazón extrusionada, en azul
function heartGeometry(scale) {
  const s = new T.Shape();
  s.moveTo(0.25, 0.25);
  s.bezierCurveTo(0.25, 0.25, 0.2, 0, 0, 0);
  s.bezierCurveTo(-0.3, 0, -0.3, 0.35, -0.3, 0.35);
  s.bezierCurveTo(-0.3, 0.55, -0.1, 0.77, 0.25, 1.0);
  s.bezierCurveTo(0.6, 0.77, 0.8, 0.55, 0.8, 0.35);
  s.bezierCurveTo(0.8, 0.35, 0.8, 0, 0.5, 0);
  s.bezierCurveTo(0.35, 0, 0.25, 0.25, 0.25, 0.25);
  const geo = new T.ExtrudeGeometry(s, {
    depth: 0.22,
    bevelEnabled: true,
    bevelThickness: 0.06,
    bevelSize: 0.06,
    bevelSegments: 2,
    curveSegments: 14,
  });
  geo.center();
  geo.rotateZ(Math.PI);
  geo.scale(scale, scale, scale);
  return geo;
}

function glowTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const x = c.getContext('2d');
  const g = x.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.3, 'rgba(130,195,255,0.68)');
  g.addColorStop(1, 'rgba(60,130,255,0)');
  x.fillStyle = g;
  x.fillRect(0, 0, 64, 64);
  return new T.CanvasTexture(c);
}
const glowTex = glowTexture();

const heartMat = new T.MeshStandardMaterial({
  color: 0x9fd8ff,
  roughness: 0.24,
  metalness: 0.15,
  emissive: 0x2f7bff,
  emissiveIntensity: 1.15,
});
const haloMat = new T.SpriteMaterial({
  map: glowTex,
  color: 0x9fd4ff,
  transparent: true,
  opacity: 0.55,
  depthWrite: false,
  blending: T.AdditiveBlending,
});

const hearts = [];
// 3 antes de la B (-70), 5 antes de la E (-340) y 5 hasta el restaurante (-850)
const ZS = [-22, -42, -58, -120, -170, -225, -280, -325, -400, -500, -610, -720, -820];
const XO = [3.0, -2.8, 3.6, -3.2, 4.0, -4.2, 2.8, -3.4, 4.2, -2.6, 3.8, -4.0, 2.4];
let built = false;
// los corazones se crean solo en los mundos del río; la Plaza queda limpia
function buildHearts() {
  if (built) return;
  built = true;
  const geo = heartGeometry(0.9);
  for (let i = 0; i < ZS.length; i++) {
    const z = ZS[i];
    // el tercero va pegado a la orilla izquierda, justo delante del primer cartel
    const px = i === 2 ? cx(z) - (hw(z) - 3) : cx(z) + XO[i];
    const g = new T.Group();
    const mesh = new T.Mesh(geo, heartMat);
    mesh.castShadow = true;
    const halo = new T.Sprite(haloMat.clone());
    halo.scale.setScalar(2.3);
    halo.position.z = -0.2;
    g.add(mesh, halo);
    g.position.set(px, 1.7, z);
    scene.add(g);
    hearts.push({ g, halo, ph: i * 1.3, found: false });
  }
}

export function setHeartsVisible(visible: boolean) {
  if (visible) buildHearts();
  for (const hh of hearts) hh.g.visible = !!visible && !hh.found;
}

export function collectHeart(x, z) {
  for (const hh of hearts) {
    if (hh.found) continue;
    if (Math.hypot(hh.g.position.x - x, hh.g.position.z - z) < 2.0) {
      hh.found = true;
      hh.g.visible = false;
      found++;
      return { x: hh.g.position.x, z: hh.g.position.z, n: found, total: heartsTotal };
    }
  }
  return null;
}

export function updateHearts(t) {
  for (const hh of hearts) {
    if (hh.found) continue;
    hh.g.position.y = 1.7 + Math.sin(t * 1.6 + hh.ph) * 0.18;
    // giro continuo sobre sí mismos, más rápido que el balanceo anterior
    hh.g.rotation.y = t * 2.6 + hh.ph;
    hh.halo.material.opacity = 0.4 + 0.2 * Math.sin(t * 2.4 + hh.ph);
  }
}
