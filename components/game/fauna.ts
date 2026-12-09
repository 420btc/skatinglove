// @ts-nocheck
import * as T from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { SkeletonUtils } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { scene, cam, cx, hw, rnd, R } from './core';
import { hitsObstacle } from './obstacles';
import { isIntroFogActive } from './atmosphere';

// ——— fauna del río ———
// Ciervos pastando en las orillas y un oso polar caminando entre los árboles.
// Los modelos son GLB ligeros de Quaternius (CC0), clonados con SkeletonUtils:
// comparten geometría/materiales y cada uno lleva su propio AnimationMixer.
// Ningún animal atraviesa árboles, rocas, cabañas ni barandillas.

type Template = {
  root: T.Object3D;
  h: number;
  minY: number;
  cx: number;
  cz: number;
  clips: T.AnimationClip[];
};

const FILES = {
  deer: 'deer',
  stag: 'stag',
  bear: 'polar-bear',
};
const templates: Record<string, Template> = {};
let started = false,
  ready = false,
  built = false;

const loader = new GLTFLoader();

function convertMaterial(m: any, skinned: boolean, pale = false) {
  const out = new T.MeshLambertMaterial({
    color: pale
      ? new T.Color(0xe9eff8)
      : m && m.color
        ? m.color.clone()
        : new T.Color(0xffffff),
    map: m && m.map ? m.map : null,
    side: m ? m.side : T.FrontSide,
    transparent: !!(m && m.transparent),
    opacity: m && Number.isFinite(m.opacity) ? m.opacity : 1,
  });
  // three r128 pide la marca de skinning en el material del SkinnedMesh
  if (skinned) out.skinning = true;
  return out;
}

function prepare(key: string, gltf: any) {
  const root = gltf.scene;
  root.updateMatrixWorld(true);
  const box = new T.Box3().setFromObject(root);
  const size = box.getSize(new T.Vector3());
  const isBear = key === 'bear';
  root.traverse((o: any) => {
    if (o.isLight || o.isCamera) {
      o.visible = false;
      return;
    }
    if (!o.isMesh) return;
    o.castShadow = true;
    o.receiveShadow = false;
    // los huesos animados pueden salir de la esfera de la malla en bind pose
    o.frustumCulled = false;
    const skinned = !!o.isSkinnedMesh;
    const paint = (m: any) => {
      // el husky base conserva ojos y nariz oscuros; el pelaje pasa a blanco polar
      let pale = false;
      if (isBear && m && m.color) {
        const lum = m.color.r * 0.3 + m.color.g * 0.59 + m.color.b * 0.11;
        pale = lum > 0.03;
      }
      return convertMaterial(m, skinned, pale);
    };
    o.material = Array.isArray(o.material) ? o.material.map(paint) : paint(o.material);
  });
  templates[key] = {
    root,
    h: size.y || 1,
    minY: box.min.y,
    cx: (box.min.x + box.max.x) / 2,
    cz: (box.min.z + box.max.z) / 2,
    clips: gltf.animations || [],
  };
}

export function loadFauna() {
  if (started) return;
  started = true;
  Promise.all(
    Object.entries(FILES).map(
      ([key, file]) =>
        new Promise<void>((done) => {
          loader.load(
            `/models/animals/${file}.glb`,
            (g) => {
              prepare(key, g);
              done();
            },
            undefined,
            () => done(),
          );
        }),
    ),
  ).then(() => {
    ready = true;
  });
}

// ——— encuadre real del juego para colocar la fauna donde se ve ———
// Cámara de referencia con la misma posición y ángulo que la cámara de juego,
// así la colocación funciona también durante la cinemática de entrada.
const probe = new T.PerspectiveCamera(30, 1, 1, 200);
const pv = new T.Vector3();

function aimProbe(px: number, pz: number) {
  const fov = cam.aspect < 1 ? 44 : 30;
  if (probe.aspect !== cam.aspect || probe.fov !== fov) {
    probe.aspect = cam.aspect;
    probe.fov = fov;
    probe.updateProjectionMatrix();
  }
  probe.position.set(px + 12, 25, pz + 25);
  probe.lookAt(px, 0, pz - 1);
  probe.updateMatrixWorld();
}

function seen(x: number, y: number, z: number) {
  pv.set(x, y, z).project(probe);
  return pv.z > -1 && pv.z < 1 && Math.abs(pv.x) < 0.9 && Math.abs(pv.y) < 0.88;
}

type Spawned = {
  g: T.Group;
  root: T.Object3D;
  mixer: T.AnimationMixer | null;
  baseY: number;
};

function spawn(key: string, height: number, bulk = 1): Spawned | null {
  const t = templates[key];
  if (!t) return null;
  const root = SkeletonUtils.clone(t.root);
  const s = height / t.h;
  // bulk ensancha el cuerpo del oso sin cambiar su altura de cruz
  const sx = s * bulk,
    sz = s * bulk;
  root.scale.set(sx, s, sz);
  // centra el cuerpo en el grupo: algunos GLB traen la malla desplazada
  const baseY = -t.minY * s;
  root.position.set(-t.cx * sx, baseY, -t.cz * sz);
  const g = new T.Group();
  g.add(root);
  g.visible = false;
  scene.add(g);
  return { g, root, mixer: t.clips.length ? new T.AnimationMixer(root) : null, baseY };
}

function clipAction(mixer: T.AnimationMixer, clips: T.AnimationClip[], name: string) {
  const clip = clips.find((c) => c.name === name || c.name.endsWith('|' + name));
  if (!clip) return null;
  const a = mixer.clipAction(clip);
  a.setLoop(T.LoopRepeat, Infinity);
  return a;
}

function crossTo(d: any, next: any) {
  if (!next || d.cur === next) return;
  next.reset().fadeIn(0.45).play();
  if (d.cur) d.cur.fadeOut(0.45);
  d.cur = next;
}

// ——— ciervos de la orilla ———
const deerList: any[] = [];
const DEER_DEFS = [
  { key: 'deer', h: 1.72, graze: 'Eating' },
  { key: 'stag', h: 1.95, graze: 'Eating' },
];

function deerYaw(d: any, dir: number) {
  const z1 = d.z,
    z2 = d.z + dir * 0.6;
  const x1 = cx(z1) + d.side * (hw(z1) + d.off),
    x2 = cx(z2) + d.side * (hw(z2) + d.off);
  return Math.atan2(x2 - x1, dir * 0.6);
}

// busca un punto de aparición siempre fuera del encuadre: primero detrás de
// la cámara (el animal entra caminando por abajo) o muy lejos por delante,
// donde la distancia y la niebla esconden el cambio. Así nunca se ve
// materializarse a los animales y no da sensación de carga lenta.
function hiddenSpot(
  pz: number,
  offMin: number,
  offMax: number,
  radius: number,
  y: number,
  gap: number,
  others: any[],
) {
  const zones = R() < 0.5 ? ['behind', 'front'] : ['front', 'behind'];
  for (const zone of zones) {
    for (let i = 0; i < 24; i++) {
      const side = R() < 0.5 ? -1 : 1;
      const off = rnd(offMin, offMax);
      const zc = zone === 'behind' ? pz + rnd(8, 22) : pz - rnd(35, 52);
      const xc = cx(zc) + side * (hw(zc) + off);
      if (seen(xc, y, zc)) continue;
      if (hitsObstacle(xc, zc, radius)) continue;
      if (others.some((o) => Math.hypot(o.g.position.x - xc, o.z - zc) < gap)) continue;
      return { side, off, z: zc, behind: zone === 'behind' };
    }
  }
  return null;
}

function placeDeer(d: any, px: number, pz: number) {
  const others = deerList.filter((o) => o !== d);
  const spot = hiddenSpot(pz, 1.05, 2.2, 0.95, 1.25, 7, others);
  if (!spot) {
    // sin hueco libre: se oculta y se reintenta en medio segundo
    d.g.visible = false;
    return false;
  }
  d.side = spot.side;
  d.off = spot.off;
  d.z = spot.z;
  d.dir = spot.behind ? -1 : 1;
  d.approach = !spot.behind;
  d.g.position.set(cx(spot.z) + spot.side * (hw(spot.z) + spot.off), 0.7, spot.z);
  d.state = 'walk';
  d.timer = rnd(6, 10);
  d.speed = rnd(0.6, 0.85);
  d.flee = 0;
  d.g.rotation.y = deerYaw(d, d.dir);
  d.g.visible = true;
  crossTo(d, d.walk);
  return true;
}

function updateDeer(d: any, dt: number, px: number, pz: number) {
  if (!d.g.visible) {
    d.retry = (d.retry || 0) - dt;
    if (d.retry <= 0) {
      d.retry = 0.5;
      placeDeer(d, px, pz);
    }
    return;
  }
  const dist = Math.hypot(d.g.position.x - px, d.z - pz);
  // fuera de la ventana visible: reaparece fuera de cámara y entra caminando
  if (d.z > pz + 26 || d.z < pz - 72 || dist > 105) {
    placeDeer(d, px, pz);
    return;
  }
  // entrada desde lejos: se acerca andando hasta la zona de la orilla
  if (d.approach) {
    if (dist < 26) d.approach = false;
    else d.dir = d.z < pz ? 1 : -1;
  }
  // si la patinadora se le acerca, el ciervo se aparta unos metros
  if (dist < 6.5 && d.flee <= 0) {
    d.approach = false;
    d.flee = 1.5;
    d.dir = d.z > pz ? 1 : -1;
    d.state = 'walk';
    crossTo(d, d.walk);
  }
  d.flee = Math.max(0, d.flee - dt);
  const moving = d.flee > 0 || d.state === 'walk';
  if (moving) {
    const speed = d.flee > 0 ? 2.6 : d.approach ? 1.0 : d.speed;
    const step = d.dir * speed * dt;
    const nz = d.z + step;
    const nx = cx(nz) + d.side * (hw(nz) + d.off);
    if (!hitsObstacle(nx, nz, 0.95)) {
      d.z = nz;
      d.g.position.x += (nx - d.g.position.x) * Math.min(1, dt * 10);
      d.g.position.z = d.z;
      const yaw = deerYaw(d, d.dir);
      d.g.rotation.y +=
        Math.atan2(Math.sin(yaw - d.g.rotation.y), Math.cos(yaw - d.g.rotation.y)) *
        Math.min(1, dt * 6);
      d.timer -= dt;
      if (d.timer <= 0 && d.flee <= 0 && !d.approach) {
        d.state = 'graze';
        d.timer = rnd(3.5, 8);
        crossTo(d, d.graze);
      }
    } else {
      // árbol, roca o cabaña delante: se gira y pasta un momento
      d.approach = false;
      d.dir *= -1;
      d.flee = 0;
      d.state = 'graze';
      d.timer = rnd(1, 2.2);
      crossTo(d, d.graze);
    }
  } else {
    d.timer -= dt;
    if (d.timer <= 0) {
      d.state = 'walk';
      d.timer = rnd(5, 11);
      d.speed = rnd(0.32, 0.6);
      crossTo(d, d.walk);
    }
  }
  if (d.mixer) d.mixer.update(dt);
}

// ——— oso polar entre los árboles ———
let bear: any = null,
  bearWait = 8;

function bearYaw(b: any, dir: number) {
  const z1 = b.z,
    z2 = b.z + dir * 0.6;
  const x1 = cx(z1) + b.side * (hw(z1) + b.off),
    x2 = cx(z2) + b.side * (hw(z2) + b.off);
  return Math.atan2(x2 - x1, dir * 0.6);
}

function placeBear(px: number, pz: number) {
  // mismas reglas que los ciervos: fuera de cámara, entre los árboles
  const spot =
    hiddenSpot(pz, 4.5, 8, 1.25, 1.5, 10, deerList) ||
    hiddenSpot(pz, 2.2, 4, 1.25, 1.5, 10, deerList);
  if (!spot) return false;
  bear.side = spot.side;
  bear.off = spot.off;
  bear.z = spot.z;
  bear.dir = spot.behind ? -1 : 1;
  bear.approach = !spot.behind;
  bear.g.position.set(cx(spot.z) + spot.side * (hw(spot.z) + spot.off), 0.7, spot.z);
  bear.g.rotation.y = bearYaw(bear, bear.dir);
  bear.g.visible = true;
  bear.active = true;
  bear.state = 'walk';
  bear.timer = rnd(6, 12);
  if (bear.walk) {
    bear.walk.reset().setEffectiveWeight(1).play();
    if (bear.idle) bear.idle.stop();
    bear.cur = bear.walk;
  }
  return true;
}

function updateBear(dt: number, px: number, pz: number) {
  if (!bear) return;
  if (!bear.active) {
    bearWait -= dt;
    if (bearWait <= 0) {
      if (!placeBear(px, pz)) bearWait = 0.5;
    }
    return;
  }
  const dist = Math.hypot(bear.g.position.x - px, bear.z - pz);
  if (bear.z > pz + 30 || bear.z < pz - 80 || dist > 105) {
    bear.active = false;
    bear.g.visible = false;
    bearWait = rnd(20, 36);
    return;
  }
  if (bear.approach) {
    if (dist < 32) bear.approach = false;
    else bear.dir = bear.z < pz ? 1 : -1;
  }
  bear.timer -= dt;
  if (bear.state === 'walk') {
    // las patas se mueven con el clip Walk; avanza solo si el paso está libre
    const spd = bear.approach ? 0.9 : 0.52;
    const step = bear.dir * spd * dt;
    const nz = bear.z + step;
    const nx = cx(nz) + bear.side * (hw(nz) + bear.off);
    if (!hitsObstacle(nx, nz, 1.25)) {
      bear.z = nz;
      bear.g.position.x += (nx - bear.g.position.x) * Math.min(1, dt * 3);
      bear.g.position.z = nz;
      const yaw = bearYaw(bear, bear.dir);
      bear.g.rotation.y +=
        Math.atan2(Math.sin(yaw - bear.g.rotation.y), Math.cos(yaw - bear.g.rotation.y)) *
        Math.min(1, dt * 2.4);
      if (bear.timer <= 0 && !bear.approach) {
        bear.state = 'idle';
        bear.timer = rnd(2.5, 6);
        crossTo(bear, bear.idle);
      }
    } else {
      // árbol, roca o cabaña: se gira y se queda quieto un momento
      bear.approach = false;
      bear.dir *= -1;
      bear.state = 'idle';
      bear.timer = rnd(1.2, 2.4);
      crossTo(bear, bear.idle);
    }
  } else if (bear.timer <= 0) {
    bear.state = 'walk';
    bear.timer = rnd(6, 12);
    crossTo(bear, bear.walk);
  }
  if (bear.mixer) bear.mixer.update(dt);
}

// ——— construcción y ciclo ———
function build() {
  for (const def of DEER_DEFS) {
    const s = spawn(def.key, def.h);
    if (!s) continue;
    const t = templates[def.key];
    const walk = s.mixer ? clipAction(s.mixer, t.clips, 'Walk') : null;
    const graze = s.mixer ? clipAction(s.mixer, t.clips, def.graze) : null;
    if (walk) walk.play();
    deerList.push({
      ...s,
      walk,
      graze,
      cur: walk,
      side: 1,
      off: 1.4,
      z: 0,
      dir: -1,
      state: 'walk',
      timer: 5,
      speed: 0.45,
      flee: 0,
    });
  }
  // el oso usa el mismo esqueleto animado: camina con Walk y se detiene con Idle
  const b = spawn('bear', 1.7, 1.3);
  if (b) {
    const t = templates.bear;
    const walk = b.mixer ? clipAction(b.mixer, t.clips, 'Walk') : null;
    const idle = b.mixer ? clipAction(b.mixer, t.clips, 'Idle') : null;
    if (walk) {
      walk.timeScale = 0.7;
      walk.play();
    }
    if (idle) idle.timeScale = 0.85;
    bear = {
      ...b,
      active: false,
      side: 1,
      off: 6,
      z: 0,
      dir: -1,
      state: 'walk',
      timer: 6,
      walk,
      idle,
      cur: walk,
    };
  }
}

export function resetFauna(px: number, pz: number) {
  if (!ready || !built) return;
  aimProbe(px, pz);
  for (const d of deerList) placeDeer(d, px, pz);
  if (bear) {
    bear.active = false;
    bear.g.visible = false;
    bearWait = 8;
  }
}

export function updateFauna(dt: number, px: number, pz: number) {
  if (!ready) return;
  if (!built) {
    build();
    built = true;
    resetFauna(px, pz);
  }
  // durante la cinemática de entrada la fauna espera fuera de plano: así no
  // aparece de golpe nada más terminar de cargar los modelos
  if (isIntroFogActive()) {
    for (const d of deerList) if (d.g.visible) d.g.visible = false;
    if (bear) {
      bear.active = false;
      bear.g.visible = false;
    }
    return;
  }
  aimProbe(px, pz);
  for (const d of deerList) updateDeer(d, dt, px, pz);
  updateBear(dt, px, pz);
}
