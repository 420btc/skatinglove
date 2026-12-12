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
// El golden retriever es el GLB hanna1k.glb del proyecto, con sus clips
// dog_idle / dog_walk / dog_run. Ningún animal atraviesa obstáculos.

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
  dog: 'hanna1k',
};
const templates: Record<string, Template> = {};
let started = false,
  ready = false,
  built = false;

const loader = new GLTFLoader();

function convertMaterial(m: any, skinned: boolean, pale = false, detail = false) {
  if (detail) {
    // el perro conserva su mapa de normales (detalle de pelaje) y el brillo bajo
    const out = new T.MeshPhongMaterial({
      color: m && m.color ? m.color.clone() : new T.Color(0xffffff),
      map: m && m.map ? softenDogMap(m.map) : null,
      normalMap: m && m.normalMap ? m.normalMap : null,
      normalScale: m && m.normalScale ? m.normalScale.clone() : new T.Vector2(1, 1),
      specular: new T.Color(0x0a0a0a),
      shininess: 5,
      side: m ? m.side : T.FrontSide,
    });
    if (skinned) out.skinning = true;
    return out;
  }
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

// ——— pelaje de Hanna algo menos saturado ———
// Se pinta el mapa de color en un canvas con saturate(0.85); el mapa de
// normales se queda intacto. Si el navegador no soporta el filtro, el dibujo
// sale igual y el perro conserva su color original.
const dogMapCache = new Map<any, any>();
function softenDogMap(tex: any) {
  if (!tex) return tex;
  const cached = dogMapCache.get(tex);
  if (cached) return cached;
  const img: any = tex.image;
  if (!img || !img.width || !img.height) return tex;
  const canvas = document.createElement('canvas');
  canvas.width = img.width;
  canvas.height = img.height;
  const g = canvas.getContext('2d');
  if (!g) return tex;
  g.filter = 'saturate(0.85)';
  g.drawImage(img, 0, 0, canvas.width, canvas.height);
  const out = new T.CanvasTexture(canvas);
  out.flipY = tex.flipY;
  out.wrapS = tex.wrapS;
  out.wrapT = tex.wrapT;
  out.repeat.copy(tex.repeat);
  out.offset.copy(tex.offset);
  out.encoding = tex.encoding;
  out.anisotropy = tex.anisotropy;
  out.minFilter = tex.minFilter;
  out.magFilter = tex.magFilter;
  out.generateMipmaps = tex.generateMipmaps;
  out.needsUpdate = true;
  dogMapCache.set(tex, out);
  return out;
}

function prepare(key: string, gltf: any) {
  const root = gltf.scene;
  root.updateMatrixWorld(true);
  const box = new T.Box3().setFromObject(root);
  const size = box.getSize(new T.Vector3());
  const isBear = key === 'bear';
  const isDog = key === 'dog';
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
      return convertMaterial(m, skinned, pale, isDog);
    };
    o.material = Array.isArray(o.material) ? o.material.map(paint) : paint(o.material);
  });
  templates[key] = {
    root,
    // el Box3 de un SkinnedMesh sale rotado por el armature: del perro usamos
    // las medidas reales del GLB (0.70 m de alto, patas en y = 0)
    h: isDog ? 0.7 : size.y || 1,
    minY: isDog ? 0 : box.min.y,
    cx: isDog ? 0 : (box.min.x + box.max.x) / 2,
    cz: isDog ? 0 : (box.min.z + box.max.z) / 2,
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
// frases del perro, todas de amor hacia su dueña
const DOG_THOUGHTS = [
  'Mi humana favorita',
  'Te quiero mucho',
  'Siempre a tu lado',
  'Qué bien patina',
  'Eres mi hogar',
  'No te vayas...',
  'Hueles a nieve',
  'Qué guapa estás',
  'Juega conmigo',
  'Te espero siempre',
  'Eres lo mejor',
  'Mi persona favorita',
  'Contigo soy feliz',
  'Qué bien hueles',
  'Me gusta tu risa',
  'Cuídame mucho',
  'Eres mi humana',
  'Qué suave es',
  'Te sigo siempre',
  'Qué frío hace...',
];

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
  const pool = d.thoughtPool || THOUGHTS;
  let i = (R() * pool.length) | 0;
  if (pool.length > 1 && i === d.lastThought) i = (i + 1) % pool.length;
  d.lastThought = i;
  return pool[i];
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
let companion: any = null;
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

// ——— el golden que nos acompaña por la orilla ———
// Corre por la nieve, por fuera del hielo, en el lado derecho y de vez en
// cuando cruza el río helado para seguirnos por el izquierdo.
const COMPANION_OFF = 1.6;
const SHORE_Y = 0.7; // la nieve de la orilla está a 0.7
const ICE_Y = 0; // el hielo del río está a 0
// medidas reales del GLB (hanna1k.glb): 0.70 m de alto, hocico hacia +Z y
// patas en y = 0. Hanna se escala un 15 % (0.805 m de alto) y todos los
// apoyos y velocidades se escalan igual para no perder ni un milímetro.
export const DOG_SCALE = 1.15;
const DOG_MODEL_FOOT = { dog_idle: 0.011, dog_walk: -0.0024, dog_run: 0.017 };
export const DOG_FOOT = {
  dog_idle: DOG_MODEL_FOOT.dog_idle * DOG_SCALE,
  dog_walk: DOG_MODEL_FOOT.dog_walk * DOG_SCALE,
  dog_run: DOG_MODEL_FOOT.dog_run * DOG_SCALE,
};
// metros/segundo que avanza cada clip a 1x con la escala aplicada (medidos en
// la fase de apoyo: paseo 1.122 m/s, carrera 2.896 m/s en el modelo original)
export const DOG_WALK_SPEED = 1.122 * DOG_SCALE;
const DOG_RUN_SPEED = 2.896 * DOG_SCALE;
let companionOn = false;
// durante la vista cercana Hanna se queda quieta mirando a la jugadora
let companionFocus = false;
export function setHannaFocus(on: boolean) {
  companionFocus = !!on;
}

function freeShoreX(z: number, side: number) {
  for (const off of [COMPANION_OFF, 2.2, 1.0, 2.9]) {
    const x = cx(z) + side * (hw(z) + off);
    // Hanna puede meterse en los arbustos marrones
    if (!hitsObstacle(x, z, 0.55, true)) return x;
  }
  return null;
}

// paso con esquiva: prueba el rumbo deseado y, si hay un obstáculo, abre el
// abanico de rumbos y elige el desvío más pequeño que esté libre ahora y un
// poco más allá, para rodearlo con antelación y no quedarse atascada
function steerStep(x: number, z: number, dx: number, dz: number, rad: number) {
  const len = Math.hypot(dx, dz);
  if (len < 1e-5) return { x, z };
  const base = Math.atan2(dx, dz);
  for (const off of [0, 0.35, -0.35, 0.7, -0.7, 1.05, -1.05, 1.4, -1.4, 1.75, -1.75, 2.1, -2.1, 2.6, -2.6, 3.0, -3.0]) {
    const a = base + off;
    const ux = Math.sin(a),
      uz = Math.cos(a);
    if (hitsObstacle(x + ux * len, z + uz * len, rad, true)) continue;
    // mirada adelante proporcional a la velocidad: anticipa el obstáculo
    const look = len + Math.min(1.8, 0.45 + len * 3.2);
    if (hitsObstacle(x + ux * look, z + uz * look, rad * 0.9, true)) continue;
    return { x: x + ux * len, z: z + uz * len };
  }
  return { x, z };
}

// ——— resbalón sobre el hielo ———
// Hanna abre las cuatro patas hacia fuera, baja el cuerpo para que las patas
// sigan tocando el hielo y se desliza rígida, como si patinase sin control.
const _aimP0 = new T.Vector3(),
  _aimP1 = new T.Vector3(),
  _aimDir = new T.Vector3(),
  _aimTarget = new T.Vector3(),
  _aimOut = new T.Vector3(),
  _aimQa = new T.Quaternion(),
  _aimQb = new T.Quaternion(),
  _aimQc = new T.Quaternion(),
  _aimQd = new T.Quaternion(),
  _aimId = new T.Quaternion();

function aimLegBone(bone: any, child: any, outward: T.Vector3, lateral: number, k: number) {
  if (!bone || !child) return;
  bone.getWorldPosition(_aimP0);
  child.getWorldPosition(_aimP1);
  _aimDir.subVectors(_aimP1, _aimP0);
  if (_aimDir.lengthSq() < 1e-8) return;
  _aimDir.normalize();
  _aimTarget.set(outward.x * lateral, -1, outward.z * lateral).normalize();
  _aimQa.setFromUnitVectors(_aimDir, _aimTarget);
  if (k < 0.999) _aimQb.slerpQuaternions(_aimId, _aimQa, k);
  else _aimQb.copy(_aimQa);
  const parent = bone.parent;
  if (!parent) return;
  parent.getWorldQuaternion(_aimQc);
  _aimQd.copy(_aimQc).invert().multiply(_aimQb).multiply(_aimQc);
  bone.quaternion.premultiply(_aimQd);
  bone.updateWorldMatrix(false, true);
}

function toeLowestY(c: any) {
  let min = Infinity;
  for (const key of ['frontToeL', 'frontToeR', 'rearToeL', 'rearToeR']) {
    const b = c.bones && c.bones[key];
    if (!b) continue;
    b.getWorldPosition(_aimP0);
    if (_aimP0.y < min) min = _aimP0.y;
  }
  return min;
}

function applyIcePose(c: any, dt: number, onIce: boolean) {
  c.iceK += ((onIce ? 1 : 0) - c.iceK) * Math.min(1, dt * 6);
  const k = c.iceK;
  const root = c.root;
  root.position.y = 0;
  root.rotation.set(0, 0, 0);
  if (k < 0.005 || !c.bones) return;
  c.iceT += dt;
  // se retuerce y se balancea un poco: se nota que las patas patinan
  root.rotation.y = Math.sin(c.iceT * 2.2) * 0.08 * k;
  root.rotation.x = Math.cos(c.iceT * 1.7) * 0.012 * k;
  root.rotation.z = Math.sin(c.iceT * 2.6) * 0.02 * k;
  c.g.updateMatrixWorld(true);
  const baseY = toeLowestY(c);
  const legs = [
    ['frontUprL', 'frontLwrL', 'frontFootL'],
    ['frontUprR', 'frontLwrR', 'frontFootR'],
    ['rearUprL', 'rearLwrL', 'rearFootL'],
    ['rearUprR', 'rearLwrR', 'rearFootR'],
  ];
  // eje lateral del perro en el mundo: las patas se abren hacia su lado
  const ax = Math.cos(c.yaw),
    az = -Math.sin(c.yaw);
  for (const [upKey, lowKey, footKey] of legs) {
    const up = c.bones[upKey];
    if (!up) continue;
    const s = upKey.endsWith('L') ? 1 : -1;
    _aimOut.set(ax * s, 0, az * s);
    aimLegBone(up, c.bones[lowKey], _aimOut, 0.9, k);
    aimLegBone(c.bones[lowKey], c.bones[footKey], _aimOut, 0.4, k);
  }
  c.g.updateMatrixWorld(true);
  const posedY = toeLowestY(c);
  // baja el cuerpo para que las patas espatarradas no floten sobre el hielo
  if (Number.isFinite(baseY) && Number.isFinite(posedY)) {
    root.position.y = (baseY - posedY) * k;
  }
}

// instancia independiente del perro (esqueleto y mixer propios)
export function createGoldenDogInstance() {
  const t = templates.dog;
  if (!t) return null;
  const root = SkeletonUtils.clone(t.root);
  root.position.set(0, 0, 0);
  root.rotation.set(0, 0, 0);
  root.scale.setScalar(DOG_SCALE);
  const mixer = new T.AnimationMixer(root);
  const actions: Record<string, any> = {};
  for (const name of ['dog_idle', 'dog_walk', 'dog_run']) {
    const a = clipAction(mixer, t.clips, name);
    if (a) actions[name] = a;
  }
  // huesos de las cuatro patas: en el hielo se abren hacia fuera al resbalar
  const bones: Record<string, any> = {};
  root.traverse((o: any) => {
    const key = String(o.name || '').replace(/[^A-Za-z0-9]/g, '');
    if (/^(front|rear)(Upr|Lwr|Foot|Toe)(L|R)$/.test(key)) bones[key] = o;
  });
  return { root, mixer, actions, bones };
}

// cambio de clip con fundido; entre paseo y carrera conserva la fase del paso
function setCompanionClip(c: any, name: string) {
  if (c.clip === name) return;
  const next = c.actions[name];
  if (!next) return;
  const cur = c.actions[c.clip];
  const phase = cur && cur.getClip() ? cur.time / cur.getClip().duration : 0;
  next.reset();
  if (cur && name !== 'dog_idle' && c.clip !== 'dog_idle') {
    next.time = phase * next.getClip().duration;
  }
  next.setEffectiveWeight(1);
  next.fadeIn(0.18).play();
  if (cur) cur.fadeOut(0.18);
  c.clip = name;
}

function buildCompanion() {
  const inst = createGoldenDogInstance();
  if (!inst) return null;
  const g = new T.Group();
  g.add(inst.root);
  g.visible = false;
  scene.add(g);
  const idle = inst.actions.dog_idle;
  if (idle) idle.reset().setEffectiveWeight(1).play();
  return {
    g,
    root: inst.root,
    mixer: inst.mixer,
    actions: inst.actions,
    bones: inst.bones,
    clip: 'dog_idle',
    groundOffset: DOG_FOOT.dog_idle,
    side: 1,
    sideTarget: 1,
    z: 0,
    x: 0,
    y: SHORE_Y + DOG_FOOT.dog_idle,
    yaw: Math.PI,
    playerSpeed: 0,
    lastPx: 0,
    lastPz: 0,
    stoppedT: 0,
    iceK: 0,
    iceT: 0,
    // el primer cruce llega pronto (33 s) para que se vea el resbalón;
    // después los cambios de orilla siguen siendo espaciados
    sideT: 33,
    firstCross: true,
    thoughtT: rnd(12, 20),
    lookT: 0,
    heartT: 0,
    heartBurst: false,
    waiting: false,
    onShore: true,
    thoughtPool: DOG_THOUGHTS,
    lastThought: -1,
    thoughtSprite: null,
    thoughtAge: 0,
  };
}

function placeCompanion(px: number, pz: number) {
  const c = companion;
  if (!c) return;
  const z = pz - 1.6;
  const side = c.sideTarget || 1;
  const x = freeShoreX(z, side);
  c.side = side;
  c.sideTarget = side;
  c.z = z;
  c.x = x != null ? x : cx(z) + side * (hw(z) + COMPANION_OFF);
  c.groundOffset = DOG_FOOT.dog_idle;
  c.y = SHORE_Y + c.groundOffset;
  c.yaw = Math.PI;
  c.g.position.set(c.x, c.y, c.z);
  c.g.rotation.y = c.yaw;
  c.lookT = 0;
  c.heartT = 0;
  c.heartBurst = false;
  c.waiting = false;
  c.onShore = true;
  c.stoppedT = 0;
  c.iceK = 0;
  c.iceT = 0;
  c.root.position.y = 0;
  c.root.rotation.set(0, 0, 0);
  c.sideT = c.firstCross ? 33 : rnd(90, 150);
  c.thoughtT = rnd(12, 20);
  c.lastPx = px;
  c.lastPz = pz;
  c.playerSpeed = 0;
  if (c.mixer && c.actions.dog_idle) {
    c.mixer.stopAllAction();
    c.actions.dog_idle.reset().setEffectiveWeight(1).play();
  }
  c.clip = 'dog_idle';
  c.g.visible = companionOn;
  hideThought(c);
}

function updateCompanionThought(c: any, dt: number) {
  const sprite = c.thoughtSprite;
  if (!sprite || !sprite.visible) return;
  c.thoughtAge += dt;
  const elapsed = c.thoughtAge * 1000;
  if (elapsed >= THOUGHT_MS) {
    sprite.visible = false;
    return;
  }
  const inK = Math.min(1, elapsed / 260);
  const outK = Math.min(1, (THOUGHT_MS - elapsed) / 420);
  const back = 1.7;
  const p = inK - 1;
  const pop = 1 + (back + 1) * p * p * p + back * p * p;
  // flota justo encima de Hanna, con la colita de la nube hacia su cabeza
  const bob = Math.sin(elapsed * 0.0024) * 0.1;
  sprite.position.set(c.x, c.y + 2.45 + bob, c.z);
  const scale = 0.72 + 0.28 * pop;
  sprite.scale.set(6 * scale, 3 * scale, 1);
  sprite.material.opacity = 0.97 * Math.min(1, elapsed / 150) * outK;
  sprite.material.rotation = Math.sin(elapsed * 0.0018) * 0.015;
}

function updateCompanion(dt: number, px: number, pz: number) {
  const c = companion;
  if (!c || !companionOn) return;
  if (!c.g.visible) {
    if (!isIntroFogActive()) placeCompanion(px, pz);
    return;
  }
  // velocidad real de la patinadora (para saber si se ha parado a mirarlo)
  const moved = Math.hypot(px - c.lastPx, pz - c.lastPz);
  const speed = dt > 0 ? moved / dt : 0;
  c.playerSpeed += (speed - c.playerSpeed) * Math.min(1, dt * 6);
  c.lastPx = px;
  c.lastPz = pz;

  const dist = Math.hypot(c.x - px, c.z - pz);
  const onIceNow = Math.abs(c.x - cx(c.z)) < hw(c.z) - 0.2;
  const observed = c.playerSpeed < 1.1 && dist < 12.5;

  // si la jugadora se queda quieta un rato, Hanna busca la orilla más cercana
  // a ella: nunca se queda parada sobre el hielo mirándola
  c.stoppedT = c.playerSpeed < 0.9 ? c.stoppedT + dt : 0;
  const resting = c.stoppedT > 1.2;
  // ya sobre el hielo, si la jugadora frena, gira hacia la orilla más próxima
  if (resting || (onIceNow && c.playerSpeed < 0.9)) {
    const off = px - cx(pz);
    if (Math.abs(off) > 1.5) c.sideTarget = off > 0 ? 1 : -1;
    c.sideT = Math.max(c.sideT, 40);
  }
  const restZ = pz - 0.4;
  const restShore = freeShoreX(restZ, c.sideTarget);
  const restX = restShore != null ? restShore : cx(restZ) + c.sideTarget * (hw(restZ) + COMPANION_OFF);
  const atRest = resting && !onIceNow && Math.hypot(c.x - restX, c.z - restZ) < 0.85;

  const crossing = c.side !== c.sideTarget;
  const waiting = companionFocus || atRest || (observed && !resting && !onIceNow);
  c.waiting = waiting;

  if (waiting) {
    c.lookT += dt;
    if (c.lookT > 0.45) {
      if (!c.heartBurst) {
        c.heartBurst = true;
        emitHearts(c.x, c.y + 0.95, c.z, 3);
        c.heartT = 0.6;
      }
      c.heartT -= dt;
      if (c.heartT <= 0) {
        c.heartT = rnd(0.6, 0.95);
        emitHearts(c.x, c.y + 0.95, c.z, 1);
      }
    }
  } else {
    c.lookT = 0;
    c.heartBurst = false;
  }

  let nx = c.x,
    nz = c.z;
  if (!waiting) {
    // de vez en cuando cruza el río helado para cambiar de orilla
    if (!resting) {
      c.sideT -= dt;
      if (c.sideT <= 0) {
        c.sideT = rnd(100, 160);
        c.sideTarget = -c.sideTarget;
        c.firstCross = false;
      }
    }
    const targetZ = resting ? restZ : crossing ? pz - 0.8 : pz - 1.8;
    const dz = targetZ - c.z;
    const maxV = resting
      ? Math.min(6.5, 1.5 + Math.abs(dz) * 1.7)
      : 5.5 + Math.min(11, Math.abs(dz) * 1.5);
    const stepZ = Math.sign(dz) * Math.min(Math.abs(dz), maxV * dt);
    const shore = freeShoreX(c.z + stepZ, c.sideTarget);
    const wantX = resting
      ? shore != null
        ? shore
        : restX
      : shore != null
        ? shore
        : cx(c.z) + c.sideTarget * (hw(c.z) + COMPANION_OFF);
    const maxX = (crossing ? 7 : 9) * dt;
    const mx = Math.max(-maxX, Math.min(maxX, wantX - c.x));
    // esquiva con antelación árboles, rocas y demás props físicos
    const step = steerStep(c.x, c.z, mx, stepZ, 0.5);
    nx = step.x;
    nz = step.z;
  }

  const vx = nx - c.x,
    vz = nz - c.z;
  c.x = nx;
  c.z = nz;
  const runSpeed = dt > 0 ? Math.hypot(vx, vz) / dt : 0;

  // al cruzar el río baja al hielo y vuelve a subir a la nieve
  const inRiver = Math.abs(c.x - cx(c.z)) < hw(c.z) - 0.2;
  c.onShore = !inRiver;

  // en el hielo va rígida con las patas abiertas: se deja deslizar sin correr
  let clip = c.clip;
  if (inRiver || c.iceK > 0.4) {
    clip = 'dog_idle';
  } else {
    if (runSpeed < (clip === 'dog_idle' ? 0.3 : 0.16)) clip = 'dog_idle';
    else if (clip === 'dog_idle') clip = 'dog_walk';
    if (clip === 'dog_walk' && runSpeed > 2.4) clip = 'dog_run';
    else if (clip === 'dog_run' && runSpeed < 2.0) clip = 'dog_walk';
  }
  setCompanionClip(c, clip);
  const act = c.actions[clip];
  if (act) {
    if (clip === 'dog_walk') act.timeScale = Math.min(1.8, Math.max(0.6, runSpeed / DOG_WALK_SPEED));
    else if (clip === 'dog_run') act.timeScale = Math.min(1.9, Math.max(0.9, runSpeed / DOG_RUN_SPEED));
    else act.timeScale = inRiver ? 0.3 : 1;
  }
  // apoyo exacto de las patas para el clip activo
  c.groundOffset += ((DOG_FOOT[clip] || 0) - c.groundOffset) * Math.min(1, dt * 9);
  const ty = (inRiver ? ICE_Y : SHORE_Y) + c.groundOffset;
  c.y += (ty - c.y) * Math.min(1, dt * (inRiver ? 14 : 10));

  // orientación: hacia donde corre o hacia la jugadora si se ha parado a mirarlo
  let targetYaw = c.yaw;
  if (waiting) targetYaw = Math.atan2(px - c.x, pz - c.z);
  else if (runSpeed > 0.35) targetYaw = Math.atan2(vx, vz);
  const dy = Math.atan2(Math.sin(targetYaw - c.yaw), Math.cos(targetYaw - c.yaw));
  c.yaw += dy * Math.min(1, dt * (waiting ? 3.4 : 6));
  c.g.position.set(c.x, c.y, c.z);
  c.g.rotation.y = c.yaw;
  if (c.mixer) c.mixer.update(dt);
  applyIcePose(c, dt, inRiver);

  // cambio de orilla completado (con el margen que haya encontrado libre)
  const bankOff = c.x - cx(c.z);
  if (
    crossing &&
    Math.sign(bankOff) === c.sideTarget &&
    Math.abs(bankOff) > hw(c.z) + 0.7
  ) {
    c.side = c.sideTarget;
  }

  // suspiros de amor delante de la mirada, de vez en cuando
  c.thoughtT -= dt;
  if (c.thoughtT <= 0) {
    c.thoughtT = rnd(24, 40);
    if (dist < 60) showThought(c);
  }
  updateCompanionThought(c, dt);

  // si se queda muy atrás, vuelve a aparecer cerca sin que se le vea llegar
  if (c.z - pz > 55) placeCompanion(px, pz);
}

// datos de Hanna para la vista cercana (triple clic en el mundo infinito)
export function getHannaFaceInfo() {
  const c = companion;
  if (!companionOn || !c || !c.g.visible) return null;
  return {
    x: c.x,
    y: c.y,
    z: c.z,
    yaw: c.yaw,
    onShore: !!c.onShore,
    waiting: !!c.waiting,
    hearts: !!c.heartBurst,
  };
}

// ráfaga de corazones al alimentarla
export function hannaLoveBurst(count = 3) {
  const c = companion;
  if (!companionOn || !c || !c.g.visible) return;
  c.heartBurst = true;
  c.heartT = Math.max(c.heartT, 0.6);
  emitHearts(c.x, c.y + 0.95, c.z, count);
}

export function setGoldenCompanion(on: boolean) {
  companionOn = !!on;
  if (!companion) return;
  if (!companionOn) {
    companion.g.visible = false;
    hideThought(companion);
  }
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
  // el golden compañero llega con el resto de la fauna (hanna1k.glb)
  if (!companion) companion = buildCompanion();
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

export function setFaunaVisible(visible: boolean) {
  if (visible) return;
  // la Plaza es otro mundo: ningún animal del río debe quedar en escena
  for (const d of deerList) d.g.visible = false;
  if (bear) bear.g.visible = false;
  if (companion) companion.g.visible = false;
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
  if (companion) {
    if (companionOn) placeCompanion(px, pz);
    else {
      companion.g.visible = false;
      hideThought(companion);
    }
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
    if (companion) {
      companion.g.visible = false;
      hideThought(companion);
    }
    return;
  }
  aimProbe(px, pz);
  for (const d of deerList) updateDeer(d, dt, px, pz);
  updateBear(dt, px, pz);
  updateCompanion(dt, px, pz);
  updateHearts(dt);
}
