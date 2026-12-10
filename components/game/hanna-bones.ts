// @ts-nocheck
// Huesos de perro coleccionables del mundo infinito: flotan sobre el hielo,
// giran y, al pasar cerca, se recogen para alimentar a Hanna.
import * as T from 'three';
import { scene, cx, hw, rnd } from './core';
import { addHannaBones, getHannaBones } from './hanna-care';

const POOL = 1;
const bones: any[] = [];
let built = false;

const boneMat = new T.MeshStandardMaterial({
  color: 0xf7e8c9,
  roughness: 0.55,
  metalness: 0.05,
  emissive: 0x8a6228,
  emissiveIntensity: 0.35,
});
const shaftGeo = new T.CylinderGeometry(0.075, 0.075, 0.55, 10);
const lobeGeo = new T.SphereGeometry(0.115, 10, 8);

function glowTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const x = c.getContext('2d');
  if (x) {
    const g = x.createRadialGradient(32, 32, 0, 32, 32, 32);
    g.addColorStop(0, 'rgba(255,238,200,1)');
    g.addColorStop(0.4, 'rgba(255,205,120,0.55)');
    g.addColorStop(1, 'rgba(255,180,80,0)');
    x.fillStyle = g;
    x.fillRect(0, 0, 64, 64);
  }
  return new T.CanvasTexture(c);
}
const haloMat = new T.SpriteMaterial({
  map: glowTexture(),
  color: 0xffd9a0,
  transparent: true,
  opacity: 0.45,
  depthWrite: false,
  blending: T.AdditiveBlending,
});

// hueso suelto reutilizable (cinemática de alimentar): mismo aspecto que los
// coleccionables, sin halo y con el tamaño que se pida
export function createBoneProp(scale = 0.3) {
  const g = new T.Group();
  const shape = new T.Group();
  const shaft = new T.Mesh(shaftGeo, boneMat);
  shaft.rotation.z = Math.PI / 2;
  shaft.castShadow = true;
  shape.add(shaft);
  for (const sx of [-0.28, 0.28])
    for (const sy of [-0.085, 0.085]) {
      const m = new T.Mesh(lobeGeo, boneMat);
      m.position.set(sx, sy, 0);
      m.castShadow = true;
      shape.add(m);
    }
  // eje largo hacia +Z: así la cinemática puede orientarlo con lookAt
  shape.rotation.y = -Math.PI / 2;
  shape.scale.setScalar(scale);
  g.add(shape);
  g.visible = false;
  return g;
}

function makeBone() {
  const g = createBoneProp(1.7);
  const halo = new T.Sprite(haloMat.clone());
  halo.scale.set(1.7, 1.7, 1);
  g.add(halo);
  scene.add(g);
  return { g, halo, ph: 0 };
}

// coloca el hueso delante de la jugadora. Al principio aparece cerca y en el
// centro del cauce; los siguientes caen lejos y pegados a la orilla, para que
// haya que ir a buscarlos
function place(b: any, px: number, pz: number, dist: number, hard = true) {
  const z = pz - dist;
  const edge = Math.max(2.4, hw(z));
  const lane = hard
    ? (Math.random() < 0.5 ? -1 : 1) * (edge - rnd(1.7, 2.3))
    : rnd(-(edge - 4.5), edge - 4.5);
  const x = cx(z) + lane;
  b.g.position.set(x, 0.85, z);
  b.g.visible = true;
  b.ph = rnd(0, Math.PI * 2);
}

// cuánto tarda en aparecer el siguiente según la reserva: sin huesos sale
// pronto y alcanzable; con muchos acumulados, cada vez más lejos y raro
function nextDistance() {
  const held = getHannaBones();
  if (held <= 0) return { dist: rnd(70, 130), hard: false };
  if (held <= 2) return { dist: rnd(180, 300), hard: true };
  return { dist: rnd(320, 520), hard: true };
}

// recoloca el hueso alrededor de una posición (reinicio o carga)
export function resetHannaBones(px: number, pz: number) {
  if (!built) return;
  bones.forEach((b) => place(b, px, pz, 32, false));
}

export function updateHannaBones(dt: number, px: number, pz: number) {
  if (!built) {
    for (let i = 0; i < POOL; i++) {
      const b = makeBone();
      bones.push(b);
      place(b, px, pz, 32 + i * 48, false);
    }
    built = true;
  }
  let got: any = null;
  for (const b of bones) {
    // se recicla lo que queda atrás: reaparece según la reserva actual
    if (!b.g.visible || b.g.position.z > pz + 26) {
      const n = nextDistance();
      place(b, px, pz, n.dist, n.hard);
      continue;
    }
    b.ph += dt * 1.5;
    b.g.rotation.y += dt * 1.4;
    b.g.position.y = 0.85 + Math.sin(b.ph) * 0.1;
    b.halo.material.opacity = 0.35 + 0.15 * Math.sin(b.ph * 1.7);
    if (Math.hypot(b.g.position.x - px, b.g.position.z - pz) < 2.0) {
      got = { x: b.g.position.x, z: b.g.position.z };
      addHannaBones(1);
      const n = nextDistance();
      place(b, px, pz, n.dist, n.hard);
    }
  }
  return got;
}
