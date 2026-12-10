// @ts-nocheck
// Vale coleccionable del recorrido finito: una única tarjeta flota en el
// centro del cauce a 600 m, gira sobre sí misma y se recoge al pasar cerca.
import * as T from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { scene, cx } from './core';

const VALE_Z = -600;
const VALE_X = 3;
const VALE_Y = 1.02;
const VALE_W = 1.265;
const PICK_R = 2.2;

let group: any = null;
let halo: any = null;
let phase = 0;
let taken = false;
let loading = false;
let failed = false;

function glowTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const x = c.getContext('2d');
  if (x) {
    const g = x.createRadialGradient(32, 32, 0, 32, 32, 32);
    // centro transparente: el brillo rodea la tarjeta y no la quema a blanco
    g.addColorStop(0, 'rgba(255,255,255,0)');
    g.addColorStop(0.42, 'rgba(190,235,255,0.34)');
    g.addColorStop(0.72, 'rgba(150,200,255,0.12)');
    g.addColorStop(1, 'rgba(150,200,255,0)');
    x.fillStyle = g;
    x.fillRect(0, 0, 64, 64);
  }
  return new T.CanvasTexture(c);
}

export function updateValePickup(dt: number, px: number, pz: number) {
  if (!group && !loading && !failed) {
    loading = true;
    new GLTFLoader().load(
      '/models/vale-noche.glb',
      (gltf) => {
        loading = false;
        if (group) return;
        const model = gltf.scene;
        model.traverse((obj) => {
          if (!obj.isMesh) return;
          obj.castShadow = false;
          obj.receiveShadow = false;
          const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
          for (const m of mats) {
            if (!m) continue;
            if (m.map) {
              m.map.encoding = T.sRGBEncoding;
              m.map.anisotropy = 4;
              m.map.needsUpdate = true;
            }
            m.needsUpdate = true;
          }
        });
        const box = new T.Box3().setFromObject(model);
        const size = box.getSize(new T.Vector3());
        const center = box.getCenter(new T.Vector3());
        model.position.sub(center);
        const holder = new T.Group();
        holder.add(model);
        holder.scale.setScalar(VALE_W / Math.max(0.0001, size.x));
        group = new T.Group();
        group.add(holder);
        halo = new T.Sprite(
          new T.SpriteMaterial({
            map: glowTexture(),
            color: 0xcdefff,
            transparent: true,
            opacity: 0.38,
            depthWrite: false,
            blending: T.AdditiveBlending,
          }),
        );
        halo.scale.set(2.6, 2.6, 1);
        group.add(halo);
        group.position.set(cx(VALE_Z) + VALE_X, VALE_Y, VALE_Z);
        scene.add(group);
      },
      undefined,
      () => {
        loading = false;
        failed = true;
      },
    );
  }
  if (!group || taken) return null;
  phase += dt;
  group.rotation.y += dt * 0.75;
  group.position.y = VALE_Y + Math.sin(phase * 1.15) * 0.09;
  halo.material.opacity = 0.32 + 0.12 * Math.sin(phase * 1.9);
  if (Math.hypot(group.position.x - px, group.position.z - pz) < PICK_R) {
    taken = true;
    scene.remove(group);
    return { x: group.position.x, z: group.position.z };
  }
  return null;
}
