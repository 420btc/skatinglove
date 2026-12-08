// @ts-nocheck
import * as T from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { body, parts, scarf, mirror, getScarf } from './skater';
import { mat } from './core';

// modelos: la patinadora procedural original y una patinadora 3D riggeada
// (Quaternius "Animated Woman", CC0) animada a mano para patinar sobre hielo
type Mode = 'classic' | 'ice';

let mode: Mode = 'classic',
  avatar: T.Group | null = null,
  loading = false,
  pending = false,
  baseY = 0,
  amp = 0, // amplitud del impulso
  airBlend = 0, // mezcla a postura aérea
  crouch = 0.045;

const classicMeshes = (parts as any[]).filter((o) => o.isMesh) as T.Object3D[];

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
  const classic = mode === 'classic';
  for (const o of classicMeshes) o.visible = classic;
  for (const o of scarf) o.visible = classic && getScarf();
  mirror.visible = classic;
  if (avatar) avatar.visible = !classic;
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
      mode = 'classic';
      apply();
      if (btn) btn.textContent = 'Menu';
      markActive('classic');
    },
  );
}

function markActive(m: Mode) {
  document
    .querySelectorAll<HTMLButtonElement>('#charList button[data-c]')
    .forEach((b) => b.classList.toggle('on', b.dataset.c === m));
}

export function setMode(m: Mode) {
  if (m === 'ice' && !avatar) {
    pending = true;
    load();
    return;
  }
  mode = m;
  apply();
  markActive(m);
}

export const isClassic = () => mode === 'classic';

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
}

type Pose = Record<string, [number, number, number]>;

// postura de patinaje: deslizamiento, impulso alterno de ambas piernas,
// inclinación en giros, frenada en arado y postura aérea
export function charUpdate(o: SkateCtx) {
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
