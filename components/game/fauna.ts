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

// ——— emote de corazones: el ciervo se enamora si te acercas mucho ———
const HEART_POOL = 24;
let heartSprites: any[] = [];
let heartTexCache: T.CanvasTexture | null = null;

function heartTexture() {
  if (heartTexCache) return heartTexCache;
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d');
  if (g) {
    g.clearRect(0, 0, 256, 256);
    g.save();
    g.translate(128, 128);
    g.scale(0.92, 0.92);
    const trace = () => {
      g.beginPath();
      g.moveTo(0, 84);
      g.bezierCurveTo(-116, -8, -84, -108, -16, -64);
      g.bezierCurveTo(-6, -58, 0, -48, 0, -40);
      g.bezierCurveTo(0, -48, 6, -58, 16, -64);
      g.bezierCurveTo(84, -108, 116, -8, 0, 84);
      g.closePath();
    };
    const grad = g.createRadialGradient(-24, -28, 6, 0, 0, 120);
    grad.addColorStop(0, '#ff96a8');
    grad.addColorStop(0.4, '#ff3b61');
    grad.addColorStop(0.8, '#dc0f3c');
    grad.addColorStop(1, '#8f0022');
    trace();
    g.shadowColor = 'rgba(255, 42, 84, 0.5)';
    g.shadowBlur = 20;
    g.fillStyle = grad;
    g.fill();
    g.shadowBlur = 0;
    g.strokeStyle = 'rgba(110, 0, 28, 0.4)';
    g.lineWidth = 3;
    g.stroke();
    // brillo de esmalte
    g.save();
    g.rotate(-0.4);
    const shine = g.createLinearGradient(-80, -80, 0, 0);
    shine.addColorStop(0, 'rgba(255,255,255,0.9)');
    shine.addColorStop(0.55, 'rgba(255,255,255,0.18)');
    shine.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = shine;
    g.beginPath();
    g.ellipse(-34, -46, 28, 15, 0, 0, Math.PI * 2);
    g.fill();
    g.restore();
    g.restore();
  }
  heartTexCache = new T.CanvasTexture(c);
  heartTexCache.anisotropy = 4;
  return heartTexCache;
}

function ensureHeartPool() {
  if (heartSprites.length) return;
  const map = heartTexture();
  for (let i = 0; i < HEART_POOL; i++) {
    const material = new T.SpriteMaterial({
      map,
      transparent: true,
      depthWrite: false,
      depthTest: false,
      opacity: 0,
    });
    const sprite = new T.Sprite(material);
    sprite.visible = false;
    sprite.renderOrder = 30;
    scene.add(sprite);
    heartSprites.push({
      s: sprite,
      life: 0,
      max: 1,
      x: 0,
      y: 0,
      z: 0,
      vy: 0,
      sway: 0,
      phase: 0,
      size: 1,
    });
  }
}

function emitHearts(x: number, y: number, z: number, count: number) {
  ensureHeartPool();
  for (let i = 0; i < count; i++) {
    let h = heartSprites.find((q) => q.life <= 0);
    if (!h) h = heartSprites[(R() * heartSprites.length) | 0];
    h.life = h.max = rnd(1.3, 1.9);
    h.x = x + rnd(-0.3, 0.3);
    h.y = y + rnd(-0.08, 0.22);
    h.z = z + rnd(-0.3, 0.3);
    h.vy = rnd(0.5, 0.8);
    h.sway = rnd(0.18, 0.32);
    h.phase = R() * Math.PI * 2;
    h.size = rnd(0.62, 0.9);
    h.s.visible = true;
    h.s.position.set(h.x, h.y, h.z);
    h.s.material.opacity = 0;
    h.s.material.rotation = rnd(-0.2, 0.2);
    h.s.scale.setScalar(h.size);
  }
}

function updateHearts(dt: number) {
  if (!heartSprites.length) return;
  const now = typeof performance !== 'undefined' ? performance.now() : 0;
  for (const h of heartSprites) {
    if (h.life <= 0) continue;
    h.life -= dt;
    if (h.life <= 0) {
      h.s.visible = false;
      continue;
    }
    const k = 1 - h.life / h.max;
    h.y += h.vy * dt;
    h.x += Math.sin(now * 0.004 + h.phase) * h.sway * dt;
    h.s.position.set(h.x, h.y, h.z);
    const pop = Math.min(1, k * 6);
    const fade = Math.min(1, h.life / 0.5) * Math.min(1, k * 8);
    const pulse = 0.92 + 0.08 * Math.sin(k * Math.PI * 3 + h.phase);
    h.s.scale.setScalar(h.size * (0.55 + 0.55 * pop) * pulse);
    h.s.material.opacity = 0.95 * fade;
    h.s.material.rotation = Math.sin(h.phase + k * 3) * 0.16;
  }
}

function clearHearts() {
  for (const h of heartSprites) {
    h.life = 0;
    h.s.visible = false;
  }
}

// ——— pompa de pensamiento: reacción cariñosa al alejarse ———
const THOUGHTS = [
  '¡Qué guapa es!',
  'Tan bella...',
  '¿Cómo se llamará?',
  'Qué dulce es...',
  'Me robó el corazón',
  'Ojalá vuelva pronto',
  'Qué bonito patina',
  'Su sonrisa brilla',
  'Un sueño de invierno',
  'Qué elegante va',
  'Amor a primera vista',
  'Mi humana favorita',
  'Pienso en ella',
  'Y se marchó...',
  'Ay, qué tonta soy',
  'Ese giro fue precioso',
  'Quiero verla más',
  'Qué magia tiene',
  'Hasta pronto, bella',
];
const THOUGHT_MS = 3000;

function roundRectPath(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  const rr = Math.min(r, w / 2, h / 2);
  g.moveTo(x + rr, y);
  g.lineTo(x + w - rr, y);
  g.quadraticCurveTo(x + w, y, x + w, y + rr);
  g.lineTo(x + w, y + h - rr);
  g.quadraticCurveTo(x + w, y + h, x + w - rr, y + h);
  g.lineTo(x + rr, y + h);
  g.quadraticCurveTo(x, y + h, x, y + h - rr);
  g.lineTo(x, y + rr);
  g.quadraticCurveTo(x, y, x + rr, y);
  g.closePath();
}

function miniHeart(g: CanvasRenderingContext2D, x: number, y: number, size: number) {
  g.save();
  g.translate(x, y);
  g.scale(size / 60, size / 60);
  g.beginPath();
  g.moveTo(0, 22);
  g.bezierCurveTo(-34, -2, -24, -34, -5, -20);
  g.bezierCurveTo(-2, -18, 0, -15, 0, -13);
  g.bezierCurveTo(0, -15, 2, -18, 5, -20);
  g.bezierCurveTo(24, -34, 34, -2, 0, 22);
  g.closePath();
  g.fillStyle = '#ff4d6d';
  g.fill();
  g.restore();
}

function wrapThought(g: CanvasRenderingContext2D, text: string, maxWidth: number) {
  const words = text.split(' ');
  const lines: string[] = [];
  let line = '';
  for (const word of words) {
    const test = line ? `${line} ${word}` : word;
    if (line && g.measureText(test).width > maxWidth) {
      lines.push(line);
      line = word;
    } else {
      line = test;
    }
  }
  if (line) lines.push(line);
  return lines.slice(0, 2);
}

function thoughtTexture(phrase: string) {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 256;
  const g = c.getContext('2d');
  if (g) {
    g.clearRect(0, 0, 512, 256);
    g.save();
    g.shadowColor = 'rgba(18, 16, 36, 0.22)';
    g.shadowBlur = 14;
    g.shadowOffsetY = 6;
    const cloud = () => {
      g.beginPath();
      roundRectPath(g, 52, 38, 408, 134, 44);
      g.moveTo(150 + 38, 70);
      g.arc(150, 70, 38, 0, Math.PI * 2);
      g.moveTo(268 + 46, 60);
      g.arc(268, 60, 46, 0, Math.PI * 2);
      g.moveTo(378 + 34, 70);
      g.arc(378, 70, 34, 0, Math.PI * 2);
      // colita de puntitos hacia la cabeza del ciervo
      g.moveTo(250 + 15, 198);
      g.arc(250, 198, 15, 0, Math.PI * 2);
      g.moveTo(236 + 9, 220);
      g.arc(236, 220, 9, 0, Math.PI * 2);
      g.moveTo(226 + 5.5, 236);
      g.arc(226, 236, 5.5, 0, Math.PI * 2);
    };
    cloud();
    const grad = g.createLinearGradient(0, 30, 0, 180);
    grad.addColorStop(0, 'rgba(255, 255, 255, 0.98)');
    grad.addColorStop(1, 'rgba(236, 242, 255, 0.96)');
    g.fillStyle = grad;
    g.fill();
    g.restore();
    // brillo suave en la parte alta de la nube
    g.save();
    g.globalAlpha = 0.55;
    g.fillStyle = '#ffffff';
    g.beginPath();
    g.ellipse(256, 68, 148, 13, 0, 0, Math.PI * 2);
    g.fill();
    g.restore();
    miniHeart(g, 78, 58, 16);
    // texto editorial, como un susurro
    g.font = 'italic 600 46px "Cormorant Garamond", Georgia, serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillStyle = '#2c2844';
    const lines = wrapThought(g, phrase, 330);
    const lineH = 52;
    const startY = 104 - ((lines.length - 1) * lineH) / 2;
    lines.forEach((line, i) => g.fillText(line, 256, startY + i * lineH));
  }
  const tex = new T.CanvasTexture(c);
  tex.anisotropy = 4;
  return tex;
}

function pickThought(d: any) {
  let i = (R() * THOUGHTS.length) | 0;
  if (THOUGHTS.length > 1 && i === d.lastThought) i = (i + 1) % THOUGHTS.length;
  d.lastThought = i;
  return THOUGHTS[i];
}

function ensureThoughtSprite(d: any) {
  if (d.thoughtSprite) return d.thoughtSprite;
  const material = new T.SpriteMaterial({
    transparent: true,
    depthWrite: false,
    depthTest: false,
    opacity: 0,
  });
  const sprite = new T.Sprite(material);
  sprite.visible = false;
  sprite.renderOrder = 31;
  scene.add(sprite);
  d.thoughtSprite = sprite;
  d.thoughtAge = 0;
  return sprite;
}

function showThought(d: any) {
  const sprite = ensureThoughtSprite(d);
  const texture = thoughtTexture(pickThought(d));
  const material = sprite.material;
  const old = material.map;
  material.map = texture;
  material.needsUpdate = true;
  material.opacity = 0;
  if (old) old.dispose();
  sprite.visible = true;
  d.thoughtAge = 0;
}

function hideThought(d: any) {
  if (!d.thoughtSprite) return;
  d.thoughtSprite.visible = false;
  d.thoughtAge = 0;
}

function updateDeerThought(d: any, dt: number) {
  const sprite = d.thoughtSprite;
  if (!sprite || !sprite.visible) return;
  d.thoughtAge += dt;
  const elapsed = d.thoughtAge * 1000;
  if (elapsed >= THOUGHT_MS) {
    sprite.visible = false;
    return;
  }
  const inK = Math.min(1, elapsed / 260);
  const outK = Math.min(1, (THOUGHT_MS - elapsed) / 420);
  const back = 1.7;
  const p = inK - 1;
  const pop = 1 + (back + 1) * p * p * p + back * p * p;
  const bob = Math.sin(elapsed * 0.0024) * 0.05;
  const top = d.g.position.y + d.height;
  sprite.position.set(d.g.position.x, top + 1.0 + bob, d.z);
  const scale = 0.72 + 0.28 * pop;
  sprite.scale.set(4.6 * scale, 2.3 * scale, 1);
  sprite.material.opacity = 0.97 * Math.min(1, elapsed / 150) * outK;
  sprite.material.rotation = Math.sin(elapsed * 0.0018) * 0.02;
}

// ——— ciervos de la orilla ———
const deerList: any[] = [];
const LOVE_RADIUS = 4.6;
const LOVE_EXIT = 6.2;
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
  d.contact = false;
  d.contactT = 0;
  d.heartT = 0;
  d.thinkPending = false;
  d.thinkT = 0;
  hideThought(d);
  d.g.rotation.y = deerYaw(d, d.dir);
  d.g.visible = true;
  crossTo(d, d.walk);
  return true;
}

function updateDeer(d: any, dt: number, px: number, pz: number) {
  updateDeerThought(d, dt);
  if (!d.g.visible) {
    hideThought(d);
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
  // zona de contacto: se para, mira de frente al jugador y suelta corazones
  const contact = dist < LOVE_RADIUS || (d.contact && dist < LOVE_EXIT);
  if (contact) {
    if (!d.contact) {
      d.contact = true;
      d.flee = 0;
      d.approach = false;
      d.state = 'contact';
      d.contactT = 0;
      d.thinkPending = false;
      d.thinkT = 0;
      hideThought(d);
      crossTo(d, d.idle || d.graze);
      d.heartT = 0.3;
      emitHearts(d.g.position.x, d.g.position.y + d.height * 1.06, d.z, 3);
    }
    const yaw = Math.atan2(px - d.g.position.x, pz - d.z);
    const dh = Math.atan2(Math.sin(yaw - d.g.rotation.y), Math.cos(yaw - d.g.rotation.y));
    d.g.rotation.y += dh * Math.min(1, dt * 5);
    d.contactT += dt;
    d.heartT -= dt;
    if (d.heartT <= 0) {
      d.heartT = rnd(0.7, 1.05);
      emitHearts(d.g.position.x, d.g.position.y + d.height * 1.06, d.z, 1);
    }
    if (d.mixer) d.mixer.update(dt);
    return;
  }
  if (d.contact) {
    d.contact = false;
    d.heartT = 0;
    d.state = 'graze';
    d.timer = rnd(1.4, 2.8);
    crossTo(d, d.graze);
    // tras una interacción de verdad, el ciervo se queda pensando
    if (d.contactT >= 0.7) {
      d.thinkPending = true;
      d.thinkT = 0.55 + rnd(0, 0.2);
    }
    d.contactT = 0;
  }
  if (d.thinkPending) {
    d.thinkT -= dt;
    if (d.thinkT <= 0) {
      d.thinkPending = false;
      showThought(d);
    }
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
    const idle = s.mixer ? clipAction(s.mixer, t.clips, 'Idle') : null;
    if (walk) walk.play();
    deerList.push({
      ...s,
      walk,
      graze,
      idle,
      cur: walk,
      height: def.h,
      contact: false,
      contactT: 0,
      heartT: 0,
      thinkPending: false,
      thinkT: 0,
      lastThought: -1,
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
  clearHearts();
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
    for (const d of deerList) {
      if (d.g.visible) d.g.visible = false;
      d.thinkPending = false;
      d.thinkT = 0;
      hideThought(d);
    }
    if (bear) {
      bear.active = false;
      bear.g.visible = false;
    }
    return;
  }
  aimProbe(px, pz);
  for (const d of deerList) updateDeer(d, dt, px, pz);
  updateBear(dt, px, pz);
  updateHearts(dt);
}
