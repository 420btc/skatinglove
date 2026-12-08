// @ts-nocheck
import * as T from 'three';
import { scene } from './core';

// ——— nubes solo para la cinemática de entrada ———
// sprites suaves con textura de canvas: baratas y se retiran al terminar el zoom

let group: T.Group | null = null;
let mats: T.SpriteMaterial[] = [];
// nubes ligeras: dejan ver el mundo desaturado detrás
const ALPHA = 0.62;

function texture(seed: number) {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d');
  let s = seed >>> 0;
  const rand = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
  for (let i = 0; i < 11; i++) {
    const x = 128 + (rand() - 0.5) * 130,
      y = 128 + (rand() - 0.5) * 92,
      r = 32 + rand() * 52;
    const grd = g.createRadialGradient(x, y, 0, x, y, r);
    grd.addColorStop(0, 'rgba(255,255,255,0.8)');
    grd.addColorStop(0.5, 'rgba(250,252,255,0.38)');
    grd.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = grd;
    g.beginPath();
    g.arc(x, y, r, 0, Math.PI * 2);
    g.fill();
  }
  const t = new T.CanvasTexture(c);
  return t;
}

function build() {
  group = new T.Group();
  group.visible = false;
  const texs = [texture(11), texture(97), texture(233)];
  mats = [];
  for (let i = 0; i < 6; i++) {
    mats.push(
      new T.SpriteMaterial({
        map: texs[i % 3],
        transparent: true,
        depthWrite: false,
        opacity: ALPHA,
        fog: false,
        rotation: i * 1.05,
      }),
    );
  }
  scene.add(group);
}

// coloca una nube alargada entre la cámara de arranque y el inicio del zoom
export function showClouds(from: T.Vector3, to: T.Vector3) {
  if (!group) build();
  group.visible = true;
  while (group.children.length) group.remove(group.children[0]);
  mats.forEach((m) => (m.opacity = ALPHA));
  const dir = new T.Vector3().subVectors(to, from);
  // varios racimos sueltos de nubes alrededor del recorrido (no una capa uniforme)
  let idx = 0;
  for (let c = 0; c < 8; c++) {
    const t = -0.15 + (c / 7) * 1.35;
    const center = new T.Vector3().copy(from).addScaledVector(dir, t);
    // los primeros racimos van centrados para atravesarlos; el resto a los lados
    const onPath = c < 2 || Math.random() < 0.25;
    const sx = onPath ? (Math.random() - 0.5) * 12 : (Math.random() < 0.5 ? -1 : 1) * (16 + Math.random() * 20);
    const sy = onPath ? (Math.random() - 0.5) * 6 : (Math.random() - 0.5) * 22;
    const sz = onPath ? (Math.random() - 0.5) * 12 : (Math.random() - 0.5) * 26;
    const puffs = 4 + ((Math.random() * 4) | 0);
    for (let j = 0; j < puffs; j++) {
      const spr = new T.Sprite(mats[idx++ % mats.length]);
      spr.position.set(
        center.x + sx + (Math.random() - 0.5) * 13,
        center.y + sy + (Math.random() - 0.5) * 9,
        center.z + sz + (Math.random() - 0.5) * 13,
      );
      const k = 15 + Math.random() * 20;
      spr.scale.set(k, k * (0.5 + Math.random() * 0.3), 1);
      spr.renderOrder = 8;
      group.add(spr);
    }
  }
}

// elapsed = segundos desde el inicio de la cinemática
export function updateClouds(elapsed: number) {
  if (!group || !group.visible) return;
  group.position.y = Math.sin(elapsed * 0.7) * 0.8;
  const fade = elapsed < 2.2 ? 1 : Math.max(0, 1 - (elapsed - 2.2) / 1.3);
  for (const m of mats) m.opacity = ALPHA * fade;
  if (fade <= 0) group.visible = false;
}

export function hideClouds() {
  if (group) group.visible = false;
}
