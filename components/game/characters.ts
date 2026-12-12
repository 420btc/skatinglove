// @ts-nocheck
import * as T from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { SkeletonUtils } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { body, scarf, getScarf, setFigureVisible } from './skater';
import { mat } from './core';

// modelos: la patinadora procedural, una patinadora 3D riggeada
// (Quaternius "Animated Woman", CC0) animada a mano para patinar sobre hielo
// y el modelo nuevo riggeado con clips propios (AlejandraRig1.glb)
type Mode = 'modern' | 'ice' | 'alejandra';

let mode: Mode = 'alejandra',
  avatar: T.Group | null = null,
  loading = false,
  pending = false,
  baseY = 0,
  amp = 0, // amplitud del impulso
  airBlend = 0, // mezcla a postura aérea
  crouch = 0.045;
// modelo nuevo con clips de animación
let alejandra: any = null,
  loadingA = false,
  pendingA = false,
  // GLB a cargar: el modo trineo usa la misma patinadora con los clips sled_*
  rigUrl = '/models/AlejandraRig1.glb';

// debe llamarse antes de cargar el modelo: elige el GLB del modo en curso
export function setRigSource(url: string) {
  if (!alejandra && !loadingA) rigUrl = url;
}

// — huesos y ejes de control (rotaciones en ejes del mundo, no del hueso) —
const BONES = {
  hips: 'Hips',
  spine: 'Spine1',
  chest: 'Spine2',
  neck: 'Neck',
  head: 'Head',
  thighL: 'LeftUpLeg',
  shinL: 'LeftLeg',
  footL: 'LeftFoot',
  thighR: 'RightUpLeg',
  shinR: 'RightLeg',
  footR: 'RightFoot',
  armL: 'LeftArm',
  foreL: 'LeftForeArm',
  armR: 'RightArm',
  foreR: 'RightForeArm',
} as const;
type Joint = keyof typeof BONES;
interface BoneInfo {
  bone: T.Bone;
  rest: T.Quaternion;
  ax: T.Vector3;
  ay: T.Vector3;
  az: T.Vector3;
}
const infos: Partial<Record<Joint, BoneInfo>> = {};
const smooth: Partial<Record<Joint, [number, number, number]>> = {};

const q1 = new T.Quaternion(),
  q2 = new T.Quaternion(),
  q3 = new T.Quaternion(),
  qd = new T.Quaternion();

function setBone(k: Joint, x: number, y: number, z: number) {
  const bi = infos[k];
  if (!bi) return;
  q1.setFromAxisAngle(bi.ax, x);
  q2.setFromAxisAngle(bi.ay, y);
  q3.setFromAxisAngle(bi.az, z);
  qd.copy(q1).multiply(q2).multiply(q3);
  bi.bone.quaternion.copy(qd).multiply(bi.rest);
}

function apply() {
  const proc = mode === 'modern';
  setFigureVisible(proc);
  for (const o of scarf) o.visible = proc && getScarf();
  if (avatar) avatar.visible = mode === 'ice';
  if (alejandra) alejandra.root.visible = mode === 'alejandra';
}

// — patines: bota y cuchilla ancladas al hueso del pie —
const bootM = mat(0xfff5ea),
  bladeM = mat(0xdfeaff),
  bootG = new T.BoxGeometry(1, 1, 1);
function skate(bone: T.Bone) {
  const g = new T.Group();
  const qw = bone.getWorldQuaternion(new T.Quaternion()).invert();
  g.quaternion.copy(qw);
  bone.add(g);
  const boot = new T.Mesh(bootG, bootM);
  boot.scale.set(0.17, 0.22, 0.46);
  boot.position.set(0, -0.07, 0.1);
  const blade = new T.Mesh(bootG, bladeM);
  blade.scale.set(0.035, 0.05, 0.58);
  blade.position.set(0, -0.23, 0.11);
  boot.castShadow = blade.castShadow = true;
  g.add(boot, blade);
}

function setup(g: any) {
  const root = g.scene as T.Group;
  root.updateMatrixWorld(true);
  // altura real medida sobre los huesos (el mesh viene con escalas raras)
  let lo = Infinity,
    hi = -Infinity;
  const v = new T.Vector3();
  root.traverse((o: any) => {
    if (o.isBone) {
      v.setFromMatrixPosition(o.matrixWorld);
      lo = Math.min(lo, v.y);
      hi = Math.max(hi, v.y);
    }
  });
  if (!(hi - lo > 0.01)) {
    const bb = new T.Box3().setFromObject(root);
    lo = bb.min.y;
    hi = bb.max.y;
  }
  const sc = 2.2 / (hi - lo + 0.3);
  root.scale.setScalar(sc);
  root.position.set(0, -lo * sc, 0);
  baseY = root.position.y;
  root.updateMatrixWorld(true);
  root.traverse((o: any) => {
    if (o.isMesh) {
      o.castShadow = o.receiveShadow = true;
      o.frustumCulled = false;
      const mats = Array.isArray(o.material) ? o.material : [o.material];
      for (const m of mats) {
        if (!m) continue;
        // acabado mate y color plano, coherente con el resto del juego
        if ('metalness' in m) m.metalness = 0;
        if ('roughness' in m) m.roughness = 0.9;
        if (m.map) {
          m.map.encoding = T.LinearEncoding;
          m.map.needsUpdate = true;
        }
      }
    }
  });
  for (const key of Object.keys(BONES) as Joint[]) {
    const bone = root.getObjectByName(BONES[key]) as T.Bone | undefined;
    if (!bone || !bone.parent) continue;
    const pw = bone.parent.getWorldQuaternion(new T.Quaternion()).invert();
    infos[key] = {
      bone,
      rest: bone.quaternion.clone(),
      ax: new T.Vector3(1, 0, 0).applyQuaternion(pw),
      ay: new T.Vector3(0, 1, 0).applyQuaternion(pw),
      az: new T.Vector3(0, 0, 1).applyQuaternion(pw),
    };
  }
  const footL = root.getObjectByName('LeftFoot'),
    footR = root.getObjectByName('RightFoot');
  if (footL) skate(footL as T.Bone);
  if (footR) skate(footR as T.Bone);
  avatar = root;
  body.add(root);
  apply();
  // si la sala pidió el tinte antes de que cargara el modelo, se aplica ahora
  if (pendingTint != null) applyLocalTint(pendingTint);
}

function load() {
  if (loading || avatar) return;
  loading = true;
  const btn = document.getElementById('charBtn');
  if (btn) btn.textContent = 'Cargando…';
  new GLTFLoader().load(
    '/models/animated-woman.glb',
    (g) => {
      setup(g);
      loading = false;
      if (btn) btn.textContent = 'Menu';
      if (pending) {
        pending = false;
        setMode('ice');
      }
    },
    undefined,
    () => {
      loading = false;
      pending = false;
      mode = 'modern';
      apply();
      if (btn) btn.textContent = 'Menu';
      markActive('modern');
    },
  );
}

function markActive(m: Mode) {
  document
    .querySelectorAll<HTMLButtonElement>('#charList button[data-c]')
    .forEach((b) => b.classList.toggle('on', b.dataset.c === m));
}

// ——— modelo nuevo riggeado con clips (AlejandraRig1.glb) ———
function setupAlejandra(g: any) {
  const root = g.scene as T.Group;
  root.updateMatrixWorld(true);
  // escala 25 % por encima de la altura de la patinadora procedural
  const bb = new T.Box3().setFromObject(root);
  const h = Math.max(0.01, bb.max.y - bb.min.y);
  root.scale.setScalar(2.5 / h);
  root.updateMatrixWorld(true);
  const bb2 = new T.Box3().setFromObject(root);
  root.position.set(-(bb2.min.x + bb2.max.x) / 2, -bb2.min.y, 0);
  root.traverse((o: any) => {
    if (o.isMesh) {
      o.castShadow = o.receiveShadow = true;
      o.frustumCulled = false;
      const mats = Array.isArray(o.material) ? o.material : [o.material];
      for (const m of mats) {
        if (!m) continue;
        if ('metalness' in m) m.metalness = 0;
        if ('roughness' in m) m.roughness = 0.9;
      }
    }
  });
  const mixer = new T.AnimationMixer(root);
  const actions: Record<string, any> = {};
  for (const clip of g.animations || []) actions[clip.name] = mixer.clipAction(clip);
  // copia limpia sin teñir: los avatares remotos se clonan de aquí para que el
  // tinte local (verde/azul/…) no se herede y cada plaza tenga su color real
  const raw = SkeletonUtils.clone(root);
  raw.visible = true;
  alejandra = {
    root,
    raw,
    clips: g.animations || [],
    mixer,
    actions,
    current: '',
    // el GLB de trineo ya trae los clips sled_*; el normal los recibe aparte
    sledReady: !!actions.sled_ride,
    wasAir: false,
    wasFallen: false,
    lock: '',
    lockT: 0,
    // pies: se giran hacia dentro cada frame para que las cuchillas queden
    // paralelas, como la huella recta que deja el juego
    footL: root.getObjectByName('foot.L') || null,
    footR: root.getObjectByName('foot.R') || null,
    // cuchillas reales: de aquí salen las marcas del hielo de cada bota
    bladeL: root.getObjectByName('Cuchilla_L') || null,
    bladeR: root.getObjectByName('Cuchilla_R') || null,
    // mano derecha: el hueso de la cinemática de alimentar a Hanna sale de aquí
    handR: root.getObjectByName('hand.R') || null,
  };
  body.add(root);
  apply();
  loadWardrobeState();
  setupWardrobeMesh();
  // si la sala pidió el tinte antes de que cargara el modelo, se aplica ahora
  if (pendingTint != null) applyLocalTint(pendingTint);
  else applyWardrobeLook();
}

function loadAlejandra() {
  if (loadingA || alejandra) return;
  loadingA = true;
  const btn = document.getElementById('charBtn');
  if (btn) btn.textContent = 'Cargando…';
  new GLTFLoader().load(
    rigUrl,
    (g) => {
      setupAlejandra(g);
      loadingA = false;
      if (btn) btn.textContent = 'Menu';
      if (pendingA) {
        pendingA = false;
        setMode('alejandra');
      }
    },
    undefined,
    () => {
      loadingA = false;
      pendingA = false;
      // no se vuelve al modelo antiguo: Alejandra es la única patinadora
      mode = 'alejandra';
      apply();
      markActive('alejandra');
      if (btn) btn.textContent = 'Menu';
    },
  );
}

export function setMode(m: Mode) {
  // la patinadora es siempre Alejandra 3D; las variantes antiguas ya no existen
  if (m !== 'alejandra') return;
  if (!alejandra) {
    pendingA = true;
    // se oculta de inmediato cualquier resto del modelo antiguo y se carga
    // el GLB de una vez, sin pasar por la patinadora procedural
    mode = 'alejandra';
    apply();
    loadAlejandra();
    markActive('alejandra');
    return;
  }
  mode = 'alejandra';
  apply();
  markActive('alejandra');
}

// la animación manual de brazos/piernas aplica solo a la variante procedural
export const isClassic = () => mode === 'modern';
// el modelo nuevo ya trae sus propios clips y no debe recibir las poses manuales
export const isRigged = () => mode === 'alejandra';

// ——— modelo nuevo para avatares remotos del multijugador ———
export function preloadAlejandra() {
  if (!alejandra) loadAlejandra();
}
export function isAlejandraReady() {
  return !!alejandra;
}

// al entrar en una sala todo el mundo va con el modelo 3D; al salir se vuelve
// al personaje que tuviera elegido
let mpLookSaved: Mode | null = null;
let pendingTint: number | null = null;
let tintAppliedSlot: number | null = null;
const localTintRecs: any[] = [];

// tiñe el modelo local con el color de su plaza (o lo restaura con null)
function applyLocalTint(slot: number | null) {
  if (!alejandra) {
    pendingTint = slot;
    return;
  }
  pendingTint = null;
  if (slot !== tintAppliedSlot) {
    tintAppliedSlot = slot;
    for (const rec of localTintRecs) {
      rec.mesh.material = rec.orig;
      const list = Array.isArray(rec.tinted) ? rec.tinted : [rec.tinted];
      for (const m of list) if (m && m.dispose) m.dispose();
    }
    localTintRecs.length = 0;
    if (slot != null) {
      alejandra.root.traverse((o: any) => {
        if (!o.isMesh) return;
        const mats = Array.isArray(o.material) ? o.material : [o.material];
        const tinted = mats.map((m: any) => tintRigMaterial(m, slot));
        localTintRecs.push({
          mesh: o,
          orig: o.material,
          tinted: Array.isArray(o.material) ? tinted : tinted[0],
        });
        o.material = Array.isArray(o.material) ? tinted : tinted[0];
      });
    }
  }
  applyWardrobeLook();
}

export function setMultiplayerLook(on: boolean, slot = 0) {
  if (on) {
    if (mode !== 'alejandra') {
      // si el 3D estaba cargando, al salir de la sala se vuelve a él
      mpLookSaved = pendingA ? 'alejandra' : mode;
      setMode('alejandra');
    }
    applyLocalTint(slot);
  } else {
    applyLocalTint(null);
    if (mpLookSaved) {
      const m = mpLookSaved;
      mpLookSaved = null;
      if (mode === 'alejandra') setMode(m);
    }
  }
}

// un color distinto por plaza: verde, azul, violeta y ámbar, para que nunca
// haya dos jugadores del mismo color en la sala
const AVATAR_HUES = [142, 215, 275, 30];
const avatarTexCache = new Map<number, T.Texture>();

function hslToRgb(h: number, s: number, l: number) {
  if (s <= 0) return [l, l, l];
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s,
    p = 2 * l - q;
  const f = (t: number) => {
    let x = t;
    if (x < 0) x += 1;
    if (x > 1) x -= 1;
    if (x < 1 / 6) return p + (q - p) * 6 * x;
    if (x < 1 / 2) return q;
    if (x < 2 / 3) return p + (q - p) * (2 / 3 - x) * 6;
    return p;
  };
  return [f(h + 1 / 3), f(h), f(h - 1 / 3)];
}

// cambia los tonos azules/morados de la ropa por el verde de la plaza
function shiftedTexture(tex: any, hueTarget: number) {
  try {
    const img = tex.image;
    const w = img && (img.width || img.videoWidth);
    const h = img && (img.height || img.videoHeight);
    if (!w || !h) return null;
    const cv = document.createElement('canvas');
    cv.width = w;
    cv.height = h;
    const g = cv.getContext('2d');
    if (!g) return null;
    g.drawImage(img, 0, 0, w, h);
    const data = g.getImageData(0, 0, w, h);
    const d = data.data;
    for (let i = 0; i < d.length; i += 4) {
      if (!d[i + 3]) continue;
      const r = d[i] / 255,
        gg = d[i + 1] / 255,
        b = d[i + 2] / 255;
      const mx = Math.max(r, gg, b),
        mn = Math.min(r, gg, b),
        delta = mx - mn;
      if (delta < 0.05) continue;
      const l = (mx + mn) / 2,
        s = delta / (1 - Math.abs(2 * l - 1) || 1);
      let hue;
      if (mx === r) hue = ((gg - b) / delta) % 6;
      else if (mx === gg) hue = (b - r) / delta + 2;
      else hue = (r - gg) / delta + 4;
      hue *= 60;
      if (hue < 0) hue += 360;
      if (hue >= 165 && hue <= 305) {
        const [nr, ng, nb] = hslToRgb(hueTarget / 360, Math.min(1, s * 1.05), l);
        d[i] = nr * 255;
        d[i + 1] = ng * 255;
        d[i + 2] = nb * 255;
      }
    }
    g.putImageData(data, 0, 0);
    const out = new T.CanvasTexture(cv);
    out.flipY = tex.flipY;
    out.encoding = tex.encoding;
    out.anisotropy = 4;
    return out;
  } catch {
    return null;
  }
}

function tintRigMaterial(m: any, slot: number) {
  if (!m) return m;
  const c = m.clone ? m.clone() : m;
  const hue = AVATAR_HUES[Math.max(0, Math.min(AVATAR_HUES.length - 1, slot))];
  if (m.map && m.map.image) {
    let tex = avatarTexCache.get(slot);
    if (!tex) {
      const shifted = shiftedTexture(m.map, hue);
      if (shifted) {
        tex = shifted;
        avatarTexCache.set(slot, tex);
      }
    }
    if (tex) {
      c.map = tex;
      c.needsUpdate = true;
    }
  } else if (m.color) {
    c.color = m.color.clone().lerp(new T.Color(0x7dffb0), 0.25);
  }
  return c;
}

// clona el modelo nuevo para un jugador remoto, con su mixer y tinte por plaza
export function createAlejandraRig(slot = 0) {
  if (!alejandra) return null;
  const holder = new T.Group();
  holder.rotation.order = 'YXZ';
  // siempre desde la copia limpia, nunca desde el modelo local ya teñido
  const inner = SkeletonUtils.clone(alejandra.raw || alejandra.root);
  // el clon hereda la visibilidad del modelo local: si aún estaba oculto,
  // el avatar remoto quedaría invisible; se fuerza visible siempre
  inner.visible = true;
  inner.traverse((o: any) => {
    if (o.isMesh) {
      o.visible = true;
      o.castShadow = false;
      o.receiveShadow = false;
      o.frustumCulled = false;
      const mats = Array.isArray(o.material) ? o.material : [o.material];
      const tinted = mats.map((m: any) => tintRigMaterial(m, slot));
      o.material = Array.isArray(o.material) ? tinted : tinted[0];
    }
  });
  holder.add(inner);
  const mixer = new T.AnimationMixer(inner);
  const actions: Record<string, any> = {};
  for (const clip of alejandra.clips || [])
    actions[clip.name] = mixer.clipAction(clip);
  return {
    root: holder,
    mixer,
    actions,
    current: '',
    sledReady: !!actions.sled_ride,
    footL: inner.getObjectByName('foot.L') || null,
    footR: inner.getObjectByName('foot.R') || null,
  };
}

// ——— clips del trineo para cualquier rig ———
// ambos GLB comparten la misma jerarquía de huesos, así que los clips sled_*
// del modelo de trineo se pueden añadir al mixer del rig que los necesite
// (el jugador local si monta en mitad de una partida, o un avatar remoto)
let getUpBoost = 1;

// la llegada desde el cielo se levanta mucho más rápido que una caída normal
export function boostNextGetUp() {
  getUpBoost = 2;
}

let sledClips: any[] | null = null,
  loadingSledClips = false,
  sledClipWaiters: ((clips: any[]) => void)[] = [];

function loadSledClips(cb: (clips: any[]) => void) {
  if (sledClips) {
    cb(sledClips);
    return;
  }
  sledClipWaiters.push(cb);
  if (loadingSledClips) return;
  loadingSledClips = true;
  new GLTFLoader().load('/patinadora-trineo.glb', (g) => {
    loadingSledClips = false;
    sledClips = (g.animations || []).filter((c: any) => String(c.name).startsWith('sled_'));
    const waiters = sledClipWaiters.splice(0);
    for (const fn of waiters) fn(sledClips);
  });
}

export function ensureSledClips(rig: any) {
  if (!rig || rig.sledReady || rig.sledPending) return;
  rig.sledPending = true;
  loadSledClips((clips) => {
    rig.sledPending = false;
    if (rig.sledReady) return;
    for (const clip of clips)
      if (!rig.actions[clip.name]) rig.actions[clip.name] = rig.mixer.clipAction(clip);
    rig.sledReady = true;
  });
}

// al montar en trineo desde el mundo normal (multijugador) el rig local
// necesita estos clips aunque haya cargado el GLB de patinaje
export function ensureLocalSledClips() {
  if (alejandra) ensureSledClips(alejandra);
}

export interface SkateCtx {
  sp: number;
  push: number;
  turn: number;
  brake: boolean;
  air: any;
  stride: number;
  t: number;
  dt: number;
  // 1 = modo turbo: piernas y brazos más exagerados
  hyper?: number;
  // 1 = grindando sobre una barra: postura de equilibrio
  grind?: number;
  // 0 normal, 1 a una pierna, 2 de lado
  grindStyle?: number;
  // el modelo riggeado necesita el resto del estado del juego
  fallen?: boolean;
  spiral?: boolean;
  spin?: 'camel' | 'sit' | null;
  rampU?: number | null;
  // trineo: fase en curso y velocidad para elegir la pose de la bajada;
  // clip fuerza una vista previa concreta desde la rueda del trineo y
  // passenger indica que va sentado detrás del conductor
  sled?: {
    phase: 'mount' | 'ride' | 'dismount';
    sp: number;
    clip?: string | null;
    passenger?: boolean;
  } | null;
}

type Pose = Record<string, [number, number, number]>;

// ——— reproducción de los clips del modelo nuevo ———
const POSE_CLIP: Record<string, string> = {
  KeyQ: 'pose_spagat',
  KeyE: 'pose_grab',
  KeyR: 'pose_star',
  KeyF: 'pose_biellmann',
};

// corrige la apertura de los pies del modelo (venía con las puntas hacia fuera)
// girándolas hacia dentro sobre la vertical, para que las cuchillas queden
// paralelas como la huella que dibuja el juego
const FOOT_IN = 0.2; // ~11° hacia dentro por pie
const _footUp = new T.Vector3(),
  _footPQ = new T.Quaternion(),
  _footAQ = new T.Quaternion(),
  _footWorldUp = new T.Vector3(),
  _footRot = new T.Quaternion();
export function alignRigFeet(r: any) {
  if (!r.footL && !r.footR) return;
  r.root.updateWorldMatrix(true, true);
  const anchor = r.root.parent;
  if (anchor) _footWorldUp.set(0, 1, 0).applyQuaternion(anchor.getWorldQuaternion(_footAQ));
  else _footWorldUp.set(0, 1, 0);
  const feet = [
    [r.footL, -1],
    [r.footR, 1],
  ];
  for (const [bone, sign] of feet) {
    if (!bone || !bone.parent) continue;
    bone.parent.getWorldQuaternion(_footPQ).invert();
    _footUp.copy(_footWorldUp).applyQuaternion(_footPQ).normalize();
    _footRot.setFromAxisAngle(_footUp, (sign as number) * FOOT_IN);
    bone.quaternion.premultiply(_footRot);
  }
}

// posición mundial de cada cuchilla del modelo 3D: el juego la usa para
// dibujar las marcas del hielo justo bajo cada bota
const _bladeL = new T.Vector3(),
  _bladeR = new T.Vector3();
export function getRigBlades(out: number[][]) {
  const r = alejandra;
  if (!r || !r.bladeL || !r.bladeR) return null;
  r.bladeL.getWorldPosition(_bladeL);
  r.bladeR.getWorldPosition(_bladeR);
  out[0][0] = _bladeL.x;
  out[0][1] = _bladeL.y;
  out[0][2] = _bladeL.z;
  out[1][0] = _bladeR.x;
  out[1][1] = _bladeR.y;
  out[1][2] = _bladeR.z;
  return out;
}

// posición mundial de la mano derecha (para ofrecer el hueso a Hanna)
const _handP = new T.Vector3();
export function getRigHand(out: number[]) {
  const r = alejandra;
  if (!r || !r.handR) return false;
  r.handR.getWorldPosition(_handP);
  out[0] = _handP.x;
  out[1] = _handP.y;
  out[2] = _handP.z;
  return true;
}

function playRigClip(name: string, fade: number, once: boolean, timeScale = 1) {
  const r = alejandra;
  const next = r.actions[name];
  if (!next) return;
  if (r.current === name) {
    if (!once && Math.abs((next.timeScale || 1) - timeScale) > 0.01) next.timeScale = timeScale;
    return;
  }
  const cur = r.current ? r.actions[r.current] : null;
  next.reset();
  next.setLoop(once ? T.LoopOnce : T.LoopRepeat, once ? 1 : Infinity);
  next.clampWhenFinished = once;
  next.timeScale = timeScale;
  next.setEffectiveWeight(1);
  next.fadeIn(fade).play();
  if (cur && cur !== next) cur.fadeOut(fade);
  r.current = name;
}

// clip que está reproduciendo ahora mismo el modelo local: se envía por la
// red para que el resto de jugadores vean el truco exacto (Spagat, Biellmann,
// Estrella, Sentada, Camel, Espiral, grind…) en lugar de una pose genérica
export function getRigClip(): string {
  return alejandra && alejandra.current ? alejandra.current : '';
}

// elige el clip según el estado real del juego; los giros y volteretas los sigue
// aplicando el motor sobre la raíz, los clips solo ponen la pose
function updateRig(o: SkateCtx) {
  const r = alejandra;
  // si la partida empezó con el GLB de patinaje, al montar en trineo hay que
  // añadirle los clips sled_* (se cargan una sola vez)
  if (o.sled) ensureSledClips(r);
  const dt = Math.min(o.dt || 0.016, 0.05);
  const fallen = !!o.fallen;
  const air = o.air || null;

  // golpes, despegues y aterrizajes puntuales (se mantienen un instante)
  if (fallen && !r.wasFallen) {
    r.lock = 'fall';
    r.lockT = 0.7;
  } else if (!fallen && r.wasFallen) {
    r.lock = 'get_up';
    // la llegada desde el cielo se levanta en la mitad de tiempo
    r.lockT = getUpBoost > 1 ? 0.45 : 0.95;
    r.lockSpeed = getUpBoost;
    getUpBoost = 1;
  }
  if (!fallen) {
    if (air && !r.wasAir) {
      r.lock = 'jump_takeoff';
      r.lockT = 0.16;
    } else if (!air && r.wasAir) {
      r.lock = 'jump_land';
      r.lockT = 0.26;
    }
  }
  r.lockT = Math.max(0, r.lockT - dt);
  r.wasAir = !!air;
  r.wasFallen = fallen;

  let clip = 'idle_glide',
    fade = 0.2,
    once = false,
    ts = 1;
  if (r.lockT > 0) {
    clip = r.lock;
    once = clip !== 'jump_air';
    fade = 0.12;
    // el levantarse rápido de la llegada acelera también el clip
    if (clip === 'get_up') ts = r.lockSpeed || 1;
  } else if (fallen) {
    clip = 'fall';
    once = true;
    fade = 0.1;
  } else if (o.sled) {
    // trineo: montar, deslizarse (la pose cambia con la velocidad) y bajarse;
    // un clip de la rueda manda como vista previa temporal. El pasajero va
    // siempre sentado con la misma pose de deslizamiento.
    if (o.sled.passenger) {
      clip = 'sled_ride';
      once = false;
    } else {
      clip =
        o.sled.clip ||
        (o.sled.phase === 'mount'
          ? 'sled_mount'
          : o.sled.phase === 'dismount'
            ? 'sled_dismount'
            : o.sled.sp > 8
              ? 'sled_downhill'
              : o.sled.sp > 2.5
                ? 'sled_ride'
                : 'sled_uphill');
      once = o.sled.clip ? true : o.sled.phase !== 'ride';
    }
    fade = 0.16;
  } else if (air) {
    const pose = air.pose && air.pt > 0 ? POSE_CLIP[air.pose] || null : null;
    if (air.flip && (air.fp || 0) < 0.999) {
      clip = 'pose_flip_tuck';
      once = true;
    } else if (pose) {
      clip = pose;
      once = true;
      // el Biellmann se toma con calma: subida de piernas, agarre del pie y brazos
      ts = pose === 'pose_biellmann' ? 0.6 : 1;
    } else if (Math.abs((air.goal || 0) - (air.spin || 0)) > 0.02) {
      clip = 'pose_air_spin';
      once = true;
    } else {
      clip = 'jump_air';
    }
    fade = 0.14;
  } else if (o.spin) {
    clip = o.spin === 'camel' ? 'spin_camel' : 'spin_sit';
    fade = 0.22;
  } else if (o.spiral) {
    clip = 'spiral_arabesque';
    fade = 0.25;
  } else if (o.grind) {
    clip = o.grindStyle === 1 ? 'grind_one_leg' : o.grindStyle === 2 ? 'grind_side' : 'grind_normal';
    fade = 0.16;
  } else if (o.rampU != null) {
    clip = o.rampU > 0.86 ? 'quarter_air' : 'quarter_up';
    fade = 0.16;
  } else if (o.brake) {
    clip = 'brake';
    fade = 0.14;
  } else if (Math.abs(o.turn || 0) > 0.45 && o.sp > 2.2) {
    clip = (o.turn || 0) > 0 ? 'turn_left' : 'turn_right';
    ts = Math.min(1.25, 0.9 + o.sp / 14);
  } else if ((o.hyper || 0) > 0.5) {
    clip = 'turbo';
    ts = Math.min(1.4, 0.9 + o.sp / 14);
  } else if (o.push) {
    clip = 'push';
    // empuje tranquilo: antes el clip corría hasta 1.5× y salían demasiadas
    // patadas por segundo; ahora la cadencia máxima es 0.7×
    ts = Math.min(0.7, Math.max(0.4, o.sp / 12));
    fade = 0.18;
  } else {
    clip = 'idle_glide';
    ts = Math.min(1.3, 0.85 + o.sp / 16);
  }

  playRigClip(clip, fade, once, ts);
  r.mixer.update(dt);
  alignRigFeet(r);
}

// postura de patinaje: deslizamiento, impulso alterno de ambas piernas,
// inclinación en giros, frenada en arado y postura aérea
export function charUpdate(o: SkateCtx) {
  if (mode === 'alejandra') {
    if (alejandra) updateRig(o);
    return;
  }
  if (mode !== 'ice' || !avatar) return;
  const dt = Math.min(o.dt || 0.016, 0.05),
    sp = o.sp,
    air = !!o.air,
    sL = Math.sin(o.stride),
    spN = Math.min(sp / 9, 1),
    lean = -o.turn * 0.34 * Math.min(sp / 6.5, 1),
    sway = 0.02 * Math.sin(o.t * 1.6);
  amp += ((o.push ? 1 : 0) - amp) * (1 - Math.exp(-9 * dt));
  airBlend += ((air ? 1 : 0) - airBlend) * (1 - Math.exp(-11 * dt));

  const P: Pose = {};
  const hyper = Math.min(1, Math.max(0, o.hyper || 0)),
    boost = 1 + hyper * 0.55;
  // torso: inclinación adelante, giro y caída hacia el interior del giro
  P.hips = [0.02, 0.16 * sL * amp, lean];
  P.spine = [0.12 + 0.1 * spN + sway - (o.brake ? 0.1 : 0), -0.1 * sL * amp, lean * 0.5];
  P.chest = [0.06, -0.08 * sL * amp, lean * 0.4];
  P.neck = [-0.14 - 0.05 * spN, 0, -lean * 0.6];
  P.head = [-0.06, 0.05 * sL * amp, 0];

  // piernas: empuje lateral alternado + recuperación con rodilla flexionada
  const pose = o.air && o.air.pt > 0 ? o.air.pose : null;
  const leg = (sgn: number, phase: number, thigh: Joint, shin: Joint, foot: Joint) => {
    const p = phase,
      out = Math.max(0, Math.cos(p)) * amp * boost,
      sw = Math.sin(p) * amp * boost,
      rec = Math.max(0, -Math.cos(p)) * amp * boost;
    let thighX = -0.06 + 0.26 * sw - (o.brake ? 0.14 : 0);
    let thighZ = sgn * (0.14 + 0.32 * out);
    let shinX = 0.42 + 0.14 * rec - 0.3 * out + (o.brake ? 0.4 : 0);
    // el tobillo compensa la flexión para mantener la cuchilla apoyada
    let footX = -(thighX + shinX) + 0.12 * out + (o.brake ? 0.05 : 0);
    const footY = o.brake ? -sgn * 0.4 : 0;
    // postura aérea: recogida o figura del truco
    let aX = -0.4,
      aZ = sgn * 0.16,
      aSh = 0.75,
      aFt = -0.35;
    if (pose === 'KeyQ') {
      aX = sgn > 0 ? -1.35 : 1.35;
      aZ = sgn * 0.1;
      aSh = 0.08;
      aFt = 0;
    } else if (pose === 'KeyR') {
      aZ = sgn * 1.05;
      aSh = 0.08;
      aFt = 0;
    } else if (pose === 'KeyE') {
      if (sgn > 0) {
        aX = -0.9;
        aSh = 0.9;
      } else {
        aX = 1.25;
        aSh = 0.25;
      }
    } else if (pose === 'KeyF') {
      if (sgn < 0) {
        aX = 2.1;
        aSh = 0.3;
      } else {
        aX = -0.2;
        aSh = 0.45;
      }
    }
    thighX = thighX * (1 - airBlend) + aX * airBlend;
    thighZ = thighZ * (1 - airBlend) + aZ * airBlend;
    shinX = shinX * (1 - airBlend) + aSh * airBlend;
    footX = footX * (1 - airBlend) + aFt * airBlend;
    P[thigh] = [thighX, 0, thighZ];
    P[shin] = [shinX, 0, 0];
    P[foot] = [footX, footY, 0];
  };
  leg(1, o.stride, 'thighL', 'shinL', 'footL');
  leg(-1, o.stride + Math.PI, 'thighR', 'shinR', 'footR');

  // brazos: balanceo opuesto y apertura para el equilibrio
  const arm = (sgn: number, phase: number, upper: Joint, fore: Joint) => {
    const sw = Math.sin(phase) * amp * boost,
      ax = 0.02 - 0.3 * sw,
      az = sgn * (0.34 + 0.12 * spN + (o.brake ? 0.15 : 0));
    let aX = -0.25,
      aZ = sgn * 1.15;
    if (pose === 'KeyR') aZ = sgn * 2.3;
    else if (pose === 'KeyF') aZ = sgn * 2.5;
    else if (pose === 'KeyQ') aZ = sgn * 1.9;
    else if (pose === 'KeyE' && sgn > 0) {
      aX = 1.0;
      aZ = 0.2;
    }
    P[upper] = [ax * (1 - airBlend) + aX * airBlend, 0, az * (1 - airBlend) + aZ * airBlend];
    P[fore] = [-0.5 - 0.15 * amp, 0, 0];
  };
  arm(1, o.stride, 'armL', 'foreL');
  arm(-1, o.stride + Math.PI, 'armR', 'foreR');

  // grind: rodillas dobladas, pies paralelos y brazos abiertos con balanceo
  const gb = Math.min(1, Math.max(0, o.grind || 0));
  if (gb > 0) {
    const wob = Math.sin(o.t * 8) * 0.06;
    const mix = (key: Joint, v: [number, number, number]) => {
      const cur = P[key];
      P[key] = cur
        ? [cur[0] * (1 - gb) + v[0] * gb, cur[1] * (1 - gb) + v[1] * gb, cur[2] * (1 - gb) + v[2] * gb]
        : [v[0] * gb, v[1] * gb, v[2] * gb];
    };
    mix('hips', [0.05, 0, 0.1 + wob]);
    mix('spine', [0.18, 0, 0.06]);
    mix('thighL', [-0.5, 0, 0.22 + wob]);
    mix('shinL', [0.95, 0, 0]);
    mix('footL', [-0.35, 0, 0]);
    mix('thighR', [-0.5, 0, -0.22 + wob]);
    mix('shinR', [0.95, 0, 0]);
    mix('footR', [-0.35, 0, 0]);
    mix('armL', [0.2, 0, 1.25 + wob]);
    mix('foreL', [-0.45, 0, 0]);
    mix('armR', [-0.15, 0, -1.25 + wob]);
    mix('foreR', [-0.45, 0, 0]);
    // variantes: una pierna levantada o cuerpo cruzado de lado
    const gs = o.grindStyle || 0;
    if (gs === 1) {
      mix('thighR', [1.35, 0, -0.2]);
      mix('shinR', [0.35, 0, 0]);
      mix('footR', [-0.7, 0, 0]);
      mix('armL', [0.15, 0, 1.5 + wob]);
      mix('armR', [0.1, 0, -1.3 + wob]);
    } else if (gs === 2) {
      mix('thighL', [-0.65, 0, 0.45]);
      mix('shinL', [1.05, 0, 0]);
      mix('thighR', [-0.35, 0, -0.3]);
      mix('shinR', [1.0, 0, 0]);
      mix('armL', [0.15, 0, 1.55 + wob]);
      mix('armR', [0.05, 0, -0.7 + wob]);
    }
  }

  // suavizado y aplicación a los huesos
  const k = 1 - Math.exp(-16 * dt);
  for (const key of Object.keys(P) as Joint[]) {
    const tgt = P[key],
      cur = smooth[key] || (smooth[key] = [0, 0, 0]);
    cur[0] += (tgt[0] - cur[0]) * k;
    cur[1] += (tgt[1] - cur[1]) * k;
    cur[2] += (tgt[2] - cur[2]) * k;
    setBone(key, cur[0], cur[1], cur[2]);
  }

  // agachado: baja el cuerpo para que los patines sigan apoyados al flexionar
  const crouchT = air ? 0.015 : 0.045 + 0.02 * amp + hyper * 0.02 + gb * 0.05 + (o.brake ? 0.03 : 0);
  crouch += (crouchT - crouch) * k;
  avatar.position.y = baseY - crouch;
}

// — selector minimalista del menú (esquina superior derecha) —
// se enlaza al arrancar para que los botones existan ya en el DOM
// todo el menú permanece oculto hasta que el ratón entra en esa zona
export function bindCharUi() {
  const btn = document.getElementById('charBtn'),
    list = document.getElementById('charList');
  if (!btn || !list) return;
  const zone = btn.parentElement as HTMLElement | null;

  const close = () => {
    list.classList.remove('open');
    btn.setAttribute('aria-expanded', 'false');
    zone?.classList.remove('show');
  };

  btn.onclick = () => {
    const open = list.classList.toggle('open');
    btn.setAttribute('aria-expanded', String(open));
    zone?.classList.toggle('show', open);
  };
  zone?.addEventListener('mouseleave', close);

  list.querySelectorAll<HTMLButtonElement>('button[data-c]').forEach((b) => {
    b.onclick = () => {
      close();
      b.blur();
      setMode(b.dataset.c as Mode);
      if (b.dataset.c === 'ice' && avatar)
        charUpdate({ sp: 0, push: 0, turn: 0, brake: false, air: null, stride: 0, t: 0, dt: 1 });
    };
  });
  markActive(mode);
}

// ——— vestuario: colores de la sudadera, el pantalón y el detalle de las botas ———
// El GLB de Alejandra usa una única textura para todo el cuerpo. En lugar de
// teñir el material entero, se reescribe solo la zona de la textura que ocupa
// cada prenda y se conserva el dibujado original (pliegues, costuras y brillos).
export type WardrobePart = 'hoodie' | 'pants' | 'boots';
export type WardrobeColors = Record<WardrobePart, string>;

const WARDROBE_KEY = 'rio:vestuario:v1';
const WARDROBE_DEFAULTS: WardrobeColors = {
  hoodie: '#184acf',
  pants: '#0a0a0a',
  boots: '#7f609c',
};
const WARDROBE_PARTS: WardrobePart[] = ['hoodie', 'pants', 'boots'];

let wardrobe: WardrobeColors = { ...WARDROBE_DEFAULTS };
let wardrobeLoaded = false;
let wardrobeBaseImage: any = null;
let wardrobeMask: {
  hoodie: Uint32Array;
  pants: Uint32Array;
  boots: Uint32Array;
  // luz y croma de cada píxel en la textura original: así el color nuevo
  // hereda el sombreado real de la tela y no queda plano
  hoodieL: Float32Array;
  hoodieC: Float32Array;
  bootsL: Float32Array;
  bootsC: Float32Array;
  pantsShade: Float32Array;
  hoodieRefL: number;
  hoodieRefC: number;
  bootsRefL: number;
  bootsRefC: number;
  width: number;
  height: number;
} | null = null;
let wardrobeBackups: { mesh: any; material: any }[] = [];
let wardrobeTextures: T.Texture[] = [];
let wardrobeApplied = false;
// el vestuario nuevo trabaja por vértices en el shader: la textura original no
// se toca, así que la piel nunca puede teñirse por accidente
let wardrobeMesh: any = null;
const wardrobeUniforms = {
  uHoodieW: { value: new T.Color('#184acf') },
  uPantsW: { value: new T.Color('#0a0a0a') },
  uBootsW: { value: new T.Color('#7f609c') },
  uHoodieOnW: { value: 0 },
  uPantsOnW: { value: 0 },
  uBootsOnW: { value: 0 },
};

function isHexColor(value: any) {
  return typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value);
}
function isWardrobeCustom() {
  return WARDROBE_PARTS.some((p) => wardrobe[p] !== WARDROBE_DEFAULTS[p]);
}
function loadWardrobeState() {
  if (wardrobeLoaded) return;
  wardrobeLoaded = true;
  try {
    const raw = localStorage.getItem(WARDROBE_KEY);
    if (!raw) return;
    const saved = JSON.parse(raw);
    if (!saved || typeof saved !== 'object') return;
    for (const part of WARDROBE_PARTS)
      if (isHexColor(saved[part])) wardrobe[part] = String(saved[part]).toLowerCase();
  } catch {}
}
// guarda la textura original del GLB: las máscaras de las prendas salen de ahí
function captureWardrobeBase() {
  if (wardrobeBaseImage || !alejandra) return;
  alejandra.root.traverse((o: any) => {
    if (wardrobeBaseImage) return;
    const m = o.isMesh && o.material;
    if (m && !Array.isArray(m) && m.map && m.map.image) wardrobeBaseImage = m.map.image;
  });
}

function rgbToHsl(r: number, g: number, b: number) {
  const mx = Math.max(r, g, b),
    mn = Math.min(r, g, b),
    d = mx - mn,
    l = (mx + mn) / 2;
  let h = 0;
  if (d > 1e-4) {
    if (mx === r) h = ((g - b) / d) % 6;
    else if (mx === g) h = (b - r) / d + 2;
    else h = (r - g) / d + 4;
    h *= 60;
    if (h < 0) h += 360;
  }
  const s = l <= 0 || l >= 1 ? 0 : d / (1 - Math.abs(2 * l - 1));
  return { h, s, l };
}
function hexToRgb(hex: string) {
  const n = parseInt(hex.slice(1), 16);
  return { r: ((n >> 16) & 255) / 255, g: ((n >> 8) & 255) / 255, b: (n & 255) / 255 };
}
function hexToHsl(hex: string) {
  const c = hexToRgb(hex);
  return rgbToHsl(c.r, c.g, c.b);
}
function hexChroma(hex: string) {
  const c = hexToRgb(hex);
  return Math.max(c.r, c.g, c.b) - Math.min(c.r, c.g, c.b);
}
// versión en grados (0-360) para el vestuario; la de arriba usa 0-1
function hslDegToRgb(h: number, s: number, l: number) {
  const c = (1 - Math.abs(2 * l - 1)) * s,
    x = c * (1 - Math.abs(((h / 60) % 2) - 1)),
    m = l - c / 2;
  let r = 0,
    g = 0,
    b = 0;
  if (h < 60) [r, g, b] = [c, x, 0];
  else if (h < 120) [r, g, b] = [x, c, 0];
  else if (h < 180) [r, g, b] = [0, c, x];
  else if (h < 240) [r, g, b] = [0, x, c];
  else if (h < 300) [r, g, b] = [x, 0, c];
  else [r, g, b] = [c, 0, x];
  return [r + m, g + m, b + m];
}

// separa los píxeles de la textura por prenda una sola vez
function buildWardrobeMask() {
  if (wardrobeMask) return true;
  const img = wardrobeBaseImage;
  const w = img?.width || img?.videoWidth || 0,
    h = img?.height || img?.videoHeight || 0;
  if (!w || !h) return false;
  const cv = document.createElement('canvas');
  cv.width = w;
  cv.height = h;
  const g = cv.getContext('2d', { willReadFrequently: true } as any);
  if (!g) return false;
  g.drawImage(img, 0, 0, w, h);
  let data: Uint8ClampedArray;
  try {
    data = g.getImageData(0, 0, w, h).data;
  } catch {
    return false;
  }
  const hoodie: number[] = [],
    pants: number[] = [],
    boots: number[] = [],
    hoodieL: number[] = [],
    hoodieC: number[] = [],
    bootsL: number[] = [],
    bootsC: number[] = [],
    pantsShade: number[] = [];
  for (let i = 0, p = 0; i < data.length; i += 4, p++) {
    if (data[i + 3] < 8) continue;
    const r = data[i] / 255,
      gg = data[i + 1] / 255,
      b = data[i + 2] / 255;
    const { h: hue, s, l } = rgbToHsl(r, gg, b);
    const chroma = Math.max(r, gg, b) - Math.min(r, gg, b);
    const px = p % w,
      py = (p / w) | 0;
    if (hue >= 196 && hue <= 252 && s > 0.4 && l > 0.045) {
      hoodie.push(p);
      hoodieL.push(l);
      hoodieC.push(chroma);
    } else if (hue >= 252 && hue <= 330 && s > 0.08 && l > 0.1 && l < 0.82) {
      boots.push(p);
      bootsL.push(l);
      bootsC.push(chroma);
    } else if (s < 0.18 && l < 0.12 && !(px > 868 && py > 868)) {
      // (se excluye la cara de la esquina inferior derecha para no pintar el ojo)
      pants.push(p);
      // el pantalón original es casi negro: se le da un mínimo de luz para que
      // el color elegido se note sin perder los pliegues
      pantsShade.push(0.5 + 0.5 * Math.min(1, l / 0.09));
    }
  }
  const avg = (list: number[], fallback: number) =>
    list.length ? list.reduce((sum, v) => sum + v, 0) / list.length : fallback;
  wardrobeMask = {
    hoodie: Uint32Array.from(hoodie),
    pants: Uint32Array.from(pants),
    boots: Uint32Array.from(boots),
    hoodieL: Float32Array.from(hoodieL),
    hoodieC: Float32Array.from(hoodieC),
    bootsL: Float32Array.from(bootsL),
    bootsC: Float32Array.from(bootsC),
    pantsShade: Float32Array.from(pantsShade),
    hoodieRefL: avg(hoodieL, 0.42),
    hoodieRefC: Math.max(0.02, avg(hoodieC, 0.6)),
    bootsRefL: avg(bootsL, 0.44),
    bootsRefC: Math.max(0.02, avg(bootsC, 0.2)),
    width: w,
    height: h,
  };
  return true;
}

// el color nuevo hereda la luz y el croma de cada píxel de la tela original:
// el resultado mantiene los pliegues, las costuras y las variaciones de brillo
// en vez de quedar una prenda de un color plano
function paintWardrobeTint(
  data: Uint8ClampedArray,
  pixels: Uint32Array,
  lums: Float32Array,
  chromas: Float32Array,
  refL: number,
  refC: number,
  targetHex: string,
) {
  const target = hexToHsl(targetHex),
    targetC = hexChroma(targetHex),
    lScale = target.l / Math.max(0.03, refL),
    cScale = targetC / refC;
  for (let k = 0; k < pixels.length; k++) {
    const i = pixels[k] * 4,
      outL = Math.max(0.02, Math.min(0.985, lums[k] * lScale)),
      outC = chromas[k] * cScale,
      denom = 1 - Math.abs(2 * outL - 1),
      outS = denom > 0.02 ? Math.max(0, Math.min(1, outC / denom)) : 0;
    const [r, g, b] = hslDegToRgb(target.h, outS, outL);
    data[i] = r * 255;
    data[i + 1] = g * 255;
    data[i + 2] = b * 255;
  }
}

// el pantalón original es negro casi puro: se coloriza con una base de luz
// mínima para que el tono elegido se vea sin perder los pliegues
function paintWardrobeFlat(
  data: Uint8ClampedArray,
  pixels: Uint32Array,
  shades: Float32Array,
  targetHex: string,
) {
  const target = hexToRgb(targetHex);
  for (let k = 0; k < pixels.length; k++) {
    const i = pixels[k] * 4,
      factor = shades[k];
    data[i] = target.r * factor * 255;
    data[i + 1] = target.g * factor * 255;
    data[i + 2] = target.b * factor * 255;
  }
}

function recolorSkinImage(img: any, w: number, h: number) {
  if (!wardrobeMask) return null;
  const cv = document.createElement('canvas');
  cv.width = w;
  cv.height = h;
  const g = cv.getContext('2d', { willReadFrequently: true } as any);
  if (!g) return null;
  g.drawImage(img, 0, 0, w, h);
  let image: ImageData;
  try {
    image = g.getImageData(0, 0, w, h);
  } catch {
    return null;
  }
  const data = image.data;
  // solo se repinta la prenda que se ha cambiado: las demás conservan
  // exactamente su textura original, sin pasar por ningún filtro de color
  if (wardrobe.hoodie !== WARDROBE_DEFAULTS.hoodie)
    paintWardrobeTint(
      data,
      wardrobeMask.hoodie,
      wardrobeMask.hoodieL,
      wardrobeMask.hoodieC,
      wardrobeMask.hoodieRefL,
      wardrobeMask.hoodieRefC,
      wardrobe.hoodie,
    );
  if (wardrobe.pants !== WARDROBE_DEFAULTS.pants)
    paintWardrobeFlat(data, wardrobeMask.pants, wardrobeMask.pantsShade, wardrobe.pants);
  if (wardrobe.boots !== WARDROBE_DEFAULTS.boots)
    paintWardrobeTint(
      data,
      wardrobeMask.boots,
      wardrobeMask.bootsL,
      wardrobeMask.bootsC,
      wardrobeMask.bootsRefL,
      wardrobeMask.bootsRefC,
      wardrobe.boots,
    );
  g.putImageData(image, 0, 0);
  return cv;
}

function detachWardrobeSkin() {
  if (!wardrobeApplied) return;
  for (const rec of wardrobeBackups) rec.mesh.material = rec.material;
  wardrobeBackups = [];
  for (const tex of wardrobeTextures) tex.dispose();
  wardrobeTextures = [];
  wardrobeApplied = false;
}

function applyWardrobeSkin() {
  if (!alejandra) return;
  if (!isWardrobeCustom()) {
    detachWardrobeSkin();
    return;
  }
  if (!buildWardrobeMask() || !wardrobeMask) return;
  const targets: any[] = [];
  alejandra.root.traverse((o: any) => {
    if (o.isMesh && o.material && !Array.isArray(o.material) && o.material.map) targets.push(o);
  });
  if (!targets.length) return;
  if (!wardrobeApplied) {
    wardrobeBackups = targets.map((mesh) => ({ mesh, material: mesh.material }));
    wardrobeApplied = true;
  }
  const baseMats = new Map<any, any>();
  for (const rec of wardrobeBackups) baseMats.set(rec.mesh, rec.material);
  const oldTextures = wardrobeTextures;
  wardrobeTextures = [];
  for (const mesh of targets) {
    // siempre se parte del material original (o del tinte de la sala), nunca
    // del resultado del cambio anterior: así las prendas que no se tocan
    // conservan su textura intacta y los colores no se acumulan
    const baseMat = baseMats.get(mesh) || mesh.material;
    const tex = baseMat?.map || mesh.material?.map;
    const img = tex?.image;
    if (!img) continue;
    const w = img.width || img.videoWidth || 0,
      h = img.height || img.videoHeight || 0;
    if (w !== wardrobeMask.width || h !== wardrobeMask.height) continue;
    const canvas = recolorSkinImage(img, w, h);
    if (!canvas) continue;
    const out = new T.CanvasTexture(canvas);
    out.flipY = tex.flipY;
    out.encoding = T.LinearEncoding;
    out.wrapS = tex.wrapS;
    out.wrapT = tex.wrapT;
    out.anisotropy = 4;
    out.needsUpdate = true;
    const next = baseMat.clone ? baseMat.clone() : baseMat;
    next.map = out;
    next.needsUpdate = true;
    mesh.material = next;
    wardrobeTextures.push(out);
  }
  for (const tex of oldTextures) tex.dispose();
}

export function getWardrobeColors(): WardrobeColors {
  loadWardrobeState();
  return { ...wardrobe };
}
export function setWardrobeColor(part: WardrobePart, color: string) {
  if (!WARDROBE_PARTS.includes(part) || !isHexColor(color)) return;
  loadWardrobeState();
  const next = color.toLowerCase();
  if (wardrobe[part] === next) return;
  wardrobe = { ...wardrobe, [part]: next };
  try {
    localStorage.setItem(WARDROBE_KEY, JSON.stringify(wardrobe));
  } catch {}
  applyWardrobeLook();
}
export function resetWardrobeColors() {
  wardrobe = { ...WARDROBE_DEFAULTS };
  try {
    localStorage.removeItem(WARDROBE_KEY);
  } catch {}
  applyWardrobeLook();
}
// raíz del modelo local (para poder pulsarla con el ratón o el dedo)
export function getLocalRigRoot() {
  return alejandra ? alejandra.root : null;
}

// ——— vestuario por vértices: la textura del GLB no se modifica ———
// Cada vértice se asigna a una prenda según el hueso que lo mueve; el shader
// cambia el color solo en esos vértices y deja la piel (cara, cuello y manos)
// exactamente como estaba. Así no hay forma de teñir la piel por error.
const GARMENT = { skin: 0, hoodie: 1, pants: 2, boots: 3 };
let wardrobeTexData: { data: Uint8ClampedArray; width: number; height: number } | null = null;
// en la cintura la tela decide: el bajo azul de la sudadera o el negro del pantalón
function sampleWardrobeTexture(u: number, v: number) {
  if (!wardrobeBaseImage) return GARMENT.skin;
  if (!wardrobeTexData) {
    const w = wardrobeBaseImage.width || 0,
      h = wardrobeBaseImage.height || 0;
    if (!w || !h) return GARMENT.skin;
    const cv = document.createElement('canvas');
    cv.width = w;
    cv.height = h;
    const g = cv.getContext('2d', { willReadFrequently: true } as any);
    if (!g) return GARMENT.skin;
    g.drawImage(wardrobeBaseImage, 0, 0, w, h);
    try {
      wardrobeTexData = { data: g.getImageData(0, 0, w, h).data, width: w, height: h };
    } catch {
      return GARMENT.skin;
    }
  }
  const tx = Math.min(wardrobeTexData.width - 1, Math.floor(((u % 1) + 1) % 1 * wardrobeTexData.width)),
    ty = Math.min(wardrobeTexData.height - 1, Math.floor(((v % 1) + 1) % 1 * wardrobeTexData.height)),
    i = (ty * wardrobeTexData.width + tx) * 4,
    d = wardrobeTexData.data,
    { h: hue, s: sat, l } = rgbToHsl(d[i] / 255, d[i + 1] / 255, d[i + 2] / 255);
  if (hue >= 196 && hue <= 252 && sat > 0.4 && l > 0.045) return GARMENT.hoodie;
  if (sat < 0.18 && l < 0.12) return GARMENT.pants;
  return GARMENT.skin;
}
function garmentOfBone(name: string, x: number, y: number, z: number, u: number, v: number) {
  const n = name.toLowerCase();
  if (n.includes('foot') || n.includes('toe') || n.startsWith('skate')) return GARMENT.boots;
  if (n.includes('thigh') || n.includes('shin')) return GARMENT.pants;
  // la cadera mezcla el bajo de la sudadera y la cintura del pantalón:
  // se mira el color de la textura en ese vértice para no dejar un aro suelto
  if (n === 'hips') {
    const tex = sampleWardrobeTexture(u, v);
    if (tex === GARMENT.hoodie || tex === GARMENT.pants) return tex;
    return y > 0.9 ? GARMENT.hoodie : GARMENT.pants;
  }
  // el cuello lleva piel delante y la capucha detrás
  if (n === 'head' || n.includes('head_front') || n.includes('head_tip') || n === 'neck') {
    if (n === 'neck' && z < -0.03) return GARMENT.hoodie;
    // la capucha o el cuello de la prenda se distinguen por su azul;
    // la piel de la cara nunca es azul, así que se queda intacta
    return sampleWardrobeTexture(u, v) === GARMENT.hoodie ? GARMENT.hoodie : GARMENT.skin;
  }
  // los puños azules de la sudadera también cuentan como sudadera
  if (n.includes('hand'))
    return sampleWardrobeTexture(u, v) === GARMENT.hoodie ? GARMENT.hoodie : GARMENT.skin;
  if (
    n.includes('shoulder') ||
    n.includes('upper_arm') ||
    n.includes('forearm') ||
    n === 'chest' ||
    n === 'spine' ||
    n === 'upper_spine'
  )
    return GARMENT.hoodie;
  return GARMENT.skin;
}
function setupGarmentIds(mesh: any) {
  const geo = mesh.geometry;
  if (!geo || geo.getAttribute('garmentId')) return;
  const skinIndex = geo.getAttribute('skinIndex'),
    skinWeight = geo.getAttribute('skinWeight'),
    position = geo.getAttribute('position'),
    uv = geo.getAttribute('uv');
  const bones = mesh.skeleton?.bones || [];
  if (!skinIndex || !skinWeight || !position || !bones.length) return;
  if (!wardrobeBaseImage && mesh.material?.map?.image) wardrobeBaseImage = mesh.material.map.image;
  const ids = new Float32Array(position.count);
  for (let i = 0; i < position.count; i++) {
    let best = 0,
      bestW = -1;
    for (let k = 0; k < 4; k++) {
      const w =
        k === 0
          ? skinWeight.getX(i)
          : k === 1
            ? skinWeight.getY(i)
            : k === 2
              ? skinWeight.getZ(i)
              : skinWeight.getW(i);
      if (w > bestW) {
        bestW = w;
        best =
          k === 0
            ? skinIndex.getX(i)
            : k === 1
              ? skinIndex.getY(i)
              : k === 2
                ? skinIndex.getZ(i)
                : skinIndex.getW(i);
      }
    }
    const bone = bones[Math.round(best)];
    ids[i] = garmentOfBone(
      bone?.name || '',
      position.getX(i),
      position.getY(i),
      position.getZ(i),
      uv ? uv.getX(i) : 0,
      uv ? uv.getY(i) : 0,
    );
  }
  geo.setAttribute('garmentId', new T.BufferAttribute(ids, 1));
}
function setupWardrobeMesh() {
  wardrobeMesh = null;
  if (!alejandra) return;
  alejandra.root.traverse((o: any) => {
    if (wardrobeMesh) return;
    if (
      o.isMesh &&
      o.material &&
      !Array.isArray(o.material) &&
      o.material.map &&
      o.geometry?.getAttribute('skinIndex')
    )
      wardrobeMesh = o;
  });
  if (wardrobeMesh) setupGarmentIds(wardrobeMesh);
}
function installWardrobeShader(mat: any) {
  mat.onBeforeCompile = (shader: any) => {
    shader.uniforms.uHoodieW = wardrobeUniforms.uHoodieW;
    shader.uniforms.uPantsW = wardrobeUniforms.uPantsW;
    shader.uniforms.uBootsW = wardrobeUniforms.uBootsW;
    shader.uniforms.uHoodieOnW = wardrobeUniforms.uHoodieOnW;
    shader.uniforms.uPantsOnW = wardrobeUniforms.uPantsOnW;
    shader.uniforms.uBootsOnW = wardrobeUniforms.uBootsOnW;
    shader.vertexShader =
      'attribute float garmentId;\nvarying float vGarmentId;\n' + shader.vertexShader;
    shader.vertexShader = shader.vertexShader.replace(
      '#include <begin_vertex>',
      '#include <begin_vertex>\nvGarmentId = garmentId;',
    );
    shader.fragmentShader =
      'uniform vec3 uHoodieW;\nuniform vec3 uPantsW;\nuniform vec3 uBootsW;\n' +
      'uniform float uHoodieOnW;\nuniform float uPantsOnW;\nuniform float uBootsOnW;\n' +
      'varying float vGarmentId;\n' +
      shader.fragmentShader;
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <map_fragment>',
      [
        '#include <map_fragment>',
        'float wrLum = dot(diffuseColor.rgb, vec3(0.299, 0.587, 0.114));',
        'float wrMax = max(max(diffuseColor.r, diffuseColor.g), diffuseColor.b);',
        'float wrMin = min(min(diffuseColor.r, diffuseColor.g), diffuseColor.b);',
        'float wrChroma = wrMax - wrMin;',
        'if (vGarmentId > 0.5 && vGarmentId < 1.5) {',
        '  if (uHoodieOnW > 0.5 && !(wrLum > 0.62 && wrChroma < 0.09)) {',
        '    diffuseColor.rgb = uHoodieW * (0.42 + wrLum);',
        '  }',
        '} else if (vGarmentId > 1.5 && vGarmentId < 2.5) {',
        '  if (uPantsOnW > 0.5) {',
        '    float wrF = clamp(wrLum / 0.09, 0.0, 1.0);',
        '    diffuseColor.rgb = uPantsW * (0.55 + 0.45 * wrF);',
        '  }',
        '} else if (vGarmentId > 2.5) {',
        '  if (uBootsOnW > 0.5 && wrChroma > 0.045 && wrLum < 0.85) {',
        '    diffuseColor.rgb = uBootsW * (0.42 + wrLum);',
        '  }',
        '}',
      ].join('\n'),
    );
  };
  mat.customProgramCacheKey = () => 'wardrobe-look-v1';
  mat.needsUpdate = true;
}
function applyWardrobeLook() {
  if (!alejandra) return;
  if (!wardrobeMesh) setupWardrobeMesh();
  const mesh = wardrobeMesh;
  if (!mesh) return;
  let mat = mesh.material;
  if (!mat || Array.isArray(mat)) return;
  if (!mat.__wardrobeW) {
    // se clona para no afectar a los avatares remotos que comparten material
    const next = mat.clone ? mat.clone() : mat;
    next.__wardrobeW = true;
    installWardrobeShader(next);
    mesh.material = next;
    mat = next;
  }
  wardrobeUniforms.uHoodieW.value.set(wardrobe.hoodie);
  wardrobeUniforms.uPantsW.value.set(wardrobe.pants);
  wardrobeUniforms.uBootsW.value.set(wardrobe.boots);
  wardrobeUniforms.uHoodieOnW.value = wardrobe.hoodie !== WARDROBE_DEFAULTS.hoodie ? 1 : 0;
  wardrobeUniforms.uPantsOnW.value = wardrobe.pants !== WARDROBE_DEFAULTS.pants ? 1 : 0;
  wardrobeUniforms.uBootsOnW.value = wardrobe.boots !== WARDROBE_DEFAULTS.boots ? 1 : 0;
}
