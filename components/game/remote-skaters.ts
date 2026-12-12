// @ts-nocheck
// Patinadores remotos del multijugador: avatares interpolados sobre el hielo.
// Solo se activan cuando hay una sala conectada en el infinito o en la Plaza.
import * as T from 'three';
import { scene } from './core';
import { createAlejandraRig, isAlejandraReady, alignRigFeet, ensureSledClips } from './characters';
import { markRemote } from './effects';
import { createSledInstance } from './sled';

// separación lateral de la pareja de la mano (centro a centro). Debe coincidir
// con la que usa el jugador local para pegarse a su pareja.
export const DUO_LINK_SIDE = 0.68;
// clips de truco que viajan por la red y se reproducen tal cual en el avatar
// remoto para que se vean en directo (Spagat, Biellmann, Sentada, Camel…)
const AIR_TRICK_CLIPS = new Set([
  'pose_spagat',
  'pose_grab',
  'pose_star',
  'pose_biellmann',
  'pose_flip_tuck',
  'pose_air_spin',
]);
const GROUND_TRICK_CLIPS = new Set([
  'spiral_arabesque',
  'grind_normal',
  'grind_one_leg',
  'grind_side',
  'quarter_air',
  'quarter_up',
  'brake',
  'turn_left',
  'turn_right',
  'turbo',
  'spin_camel',
  'spin_sit',
  'fall',
  'get_up',
]);
function syncedTrickClip(...samples: any[]) {
  for (const s of samples) {
    const v = s && typeof s.tk === 'string' ? s.tk : '';
    if (AIR_TRICK_CLIPS.has(v) || GROUND_TRICK_CLIPS.has(v)) return v;
  }
  return '';
}

type NetState = {
  x: number;
  y: number;
  z: number;
  h: number;
  sp: number;
  a: number;
  g: number;
  r: number;
  l?: string;
  c?: number;
  // trineo: 0 sin montar, 1 montando, 2 deslizándose, 3 bajándose
  sl?: number;
  // trineo compartido: 1 conductor con pasajero, 2 pasajero sentado
  sd?: number;
  // clip exacto del truco en curso (pose_spagat, spin_sit, grind_one_leg…)
  tk?: string;
  // giro del mortal (voltereta) en radianes
  f?: number;
};

type Sample = NetState & { t: number };

type Avatar = {
  id: string;
  name: string;
  online: boolean;
  root: T.Group;
  // el balanceo lateral del trineo inclina modelo y trineo, no la etiqueta
  lean: T.Group;
  // modelo 3D riggeado (el único modelo de la patinadora)
  rig: any;
  // trineo propio de este avatar, visible cuando publica sl > 0
  sled: ReturnType<typeof createSledInstance> | null;
  roll: number;
  wasSled: boolean;
  sprite: T.Sprite;
  bubble: T.Sprite | null;
  bubbleUntil: number;
  trail: { left: [number, number] | null; right: [number, number] | null };
  samples: Sample[];
  lastSeen: number;
  phase: number;
  wasAir: boolean;
  lockClip: string;
  lockT: number;
  // pareja de la mano y progreso de giros que publica el jugador
  link: string;
  circle: number;
};

const avatars = new Map<string, Avatar>();
let selfId: string | null = null;
// búfer de interpolación: con estados a 30 Hz basta con ~80 ms para suavizar
// el jitter sin sumar latencia perceptible
const INTERP_DELAY = 80;

function slotIndex(id: string) {
  const m = /^p([1-9])$/.exec(String(id || ''));
  return m ? Number(m[1]) - 1 : -1;
}

function roundedRect(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  if (typeof g.roundRect === 'function') {
    g.beginPath();
    g.roundRect(x, y, w, h, r);
    return;
  }
  g.beginPath();
  g.moveTo(x + r, y);
  g.lineTo(x + w - r, y);
  g.quadraticCurveTo(x + w, y, x + w, y + r);
  g.lineTo(x + w, y + h - r);
  g.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  g.lineTo(x + r, y + h);
  g.quadraticCurveTo(x, y + h, x, y + h - r);
  g.lineTo(x, y + r);
  g.quadraticCurveTo(x, y, x + r, y);
  g.closePath();
}

function makeLabel(name: string) {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 128;
  const g = canvas.getContext('2d');
  if (g) {
    g.clearRect(0, 0, 512, 128);
    const label = name.slice(0, 18);
    g.font = '500 33px "Segoe UI", system-ui, sans-serif';
    // píldora discreta: casi transparente, sin borde de color
    const width = Math.min(420, Math.max(120, g.measureText(label).width + 58));
    const x = (512 - width) / 2;
    roundedRect(g, x, 36, width, 56, 28);
    g.fillStyle = 'rgba(8, 6, 20, 0.28)';
    g.fill();
    g.lineWidth = 1;
    g.strokeStyle = 'rgba(255, 255, 255, 0.08)';
    g.stroke();
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillStyle = 'rgba(245, 243, 255, 0.9)';
    g.shadowColor = 'rgba(0, 0, 0, 0.45)';
    g.shadowBlur = 5;
    g.fillText(label, 256, 65);
  }
  const texture = new T.CanvasTexture(canvas);
  texture.anisotropy = 2;
  const material = new T.SpriteMaterial({
    map: texture,
    transparent: true,
    depthWrite: false,
    depthTest: false,
  });
  const sprite = new T.Sprite(material);
  sprite.scale.set(2.45, 0.6125, 1);
  sprite.position.y = 2.5;
  sprite.renderOrder = 20;
  return sprite;
}

function disposeSprite(sprite: T.Sprite) {
  const material = sprite.material;
  if (material.map) material.map.dispose();
  material.dispose();
}

function wrapBubbleLines(g: CanvasRenderingContext2D, text: string, maxWidth: number, maxLines: number) {
  const words = text.split(' ');
  const lines: string[] = [];
  let line = '';
  let cut = false;
  for (const word of words) {
    const test = line ? `${line} ${word}` : word;
    if (!line || g.measureText(test).width <= maxWidth) {
      line = test;
      continue;
    }
    lines.push(line);
    line = word;
    if (lines.length >= maxLines) {
      cut = true;
      break;
    }
  }
  if (!cut && line) lines.push(line);
  if (cut && lines.length) {
    let last = lines[lines.length - 1];
    while (last.length > 1 && g.measureText(`${last}…`).width > maxWidth) last = last.slice(0, -1);
    lines[lines.length - 1] = `${last}…`;
  }
  return lines.slice(0, maxLines);
}

// burbuja de chat que flota sobre el avatar remoto
function makeBubble(text: string) {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 224;
  const g = canvas.getContext('2d');
  if (g) {
    g.clearRect(0, 0, 512, 224);
    g.font = '600 34px "Segoe UI", system-ui, sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    const lines = wrapBubbleLines(g, text, 430, 3);
    const widest = Math.max(120, ...lines.map((line) => g.measureText(line).width));
    const width = Math.min(492, widest + 56);
    const height = 32 + lines.length * 42;
    const x = (512 - width) / 2;
    const y = 10;
    roundedRect(g, x, y, width, height, 26);
    g.fillStyle = 'rgba(12, 8, 30, 0.88)';
    g.fill();
    g.lineWidth = 3;
    g.strokeStyle = 'rgba(159, 227, 255, 0.85)';
    g.stroke();
    g.beginPath();
    g.moveTo(242, y + height - 2);
    g.lineTo(256, y + height + 18);
    g.lineTo(270, y + height - 2);
    g.closePath();
    g.fillStyle = 'rgba(12, 8, 30, 0.88)';
    g.fill();
    g.fillStyle = '#f5edff';
    lines.forEach((line, i) => g.fillText(line, 256, y + 30 + i * 42));
  }
  const texture = new T.CanvasTexture(canvas);
  texture.anisotropy = 2;
  const sprite = new T.Sprite(
    new T.SpriteMaterial({ map: texture, transparent: true, depthWrite: false, depthTest: false }),
  );
  sprite.scale.set(3.9, 1.7, 1);
  sprite.position.y = 3.6;
  sprite.renderOrder = 22;
  return sprite;
}

function createAvatar(player: { id: string; name: string; color: string }) {
  const slot = slotIndex(player.id);
  // todos los jugadores van siempre con Alejandra 3D; hasta que el GLB está
  // listo solo se ve su etiqueta
  const rig = createAlejandraRig(slot >= 0 ? slot : 0);
  const root = new T.Group();
  root.rotation.order = 'YXZ';
  const lean = new T.Group();
  lean.rotation.order = 'YXZ';
  root.add(lean);
  if (rig) lean.add(rig.root);

  const sprite = makeLabel(player.name);
  sprite.position.y = rig ? 3.15 : 2.5;
  root.add(sprite);
  root.visible = false;
  scene.add(root);

  return {
    id: player.id,
    name: player.name,
    online: true,
    root,
    lean,
    rig,
    sled: null,
    roll: 0,
    wasSled: false,
    sprite,
    bubble: null,
    bubbleUntil: 0,
    trail: { left: null, right: null },
    samples: [],
    lastSeen: 0,
    phase: Math.random() * Math.PI * 2,
    wasAir: false,
    lockClip: '',
    lockT: 0,
    link: '',
    circle: 0,
  } as Avatar;
}

function disposeAvatar(av: Avatar) {
  scene.remove(av.root);
  disposeSprite(av.sprite);
  if (av.bubble) disposeSprite(av.bubble);
  if (av.rig) {
    av.lean.remove(av.rig.root);
    // materiales clonados por avatar; las texturas teñidas son caché compartida
    av.rig.root.traverse((o: any) => {
      if (!o.isMesh) return;
      const mats = Array.isArray(o.material) ? o.material : [o.material];
      for (const m of mats) if (m && m.dispose) m.dispose();
    });
    av.rig = null;
  }
  if (av.sled) {
    // las geometrías y materiales del trineo son compartidos por los clones
    av.lean.remove(av.sled.root);
    av.sled = null;
  }
}

// cuando el GLB de Alejandra termina de cargar, el avatar recibe su cuerpo
function ensureRig(av: Avatar) {
  if (av.rig || !isAlejandraReady()) return;
  const slot = slotIndex(av.id);
  const rig = createAlejandraRig(slot >= 0 ? slot : 0);
  if (!rig) return;
  av.rig = rig;
  av.lean.add(rig.root);
  av.sprite.position.y = 3.15;
}

function playRigClip(av: Avatar, name: string, fade: number, once: boolean, timeScale = 1) {
  const rig = av.rig;
  if (!rig) return;
  const next = rig.actions[name];
  if (!next) return;
  if (rig.current === name) {
    if (!once && Math.abs((next.timeScale || 1) - timeScale) > 0.01) next.timeScale = timeScale;
    return;
  }
  const cur = rig.current ? rig.actions[rig.current] : null;
  next.reset();
  next.setLoop(once ? T.LoopOnce : T.LoopRepeat, once ? 1 : Infinity);
  next.clampWhenFinished = once;
  next.timeScale = timeScale;
  next.setEffectiveWeight(1);
  next.fadeIn(fade).play();
  if (cur && cur !== next) cur.fadeOut(fade);
  rig.current = name;
}

// mensaje de chat flotando sobre la patinadora remota
export function showRemoteBubble(id: string, text: string) {
  const av = avatars.get(id);
  const clean = String(text || '').slice(0, 140);
  if (!av || !clean) return;
  if (av.bubble) {
    av.root.remove(av.bubble);
    disposeSprite(av.bubble);
    av.bubble = null;
  }
  av.bubble = makeBubble(clean);
  av.bubbleUntil =
    (typeof performance !== 'undefined' ? performance.now() : Date.now()) + 4200;
  av.root.add(av.bubble);
}

export function applyMpPlayers(players, ownId) {
  selfId = ownId || null;
  const keep = new Set();
  for (const p of players || []) {
    if (!p || !p.id || p.id === selfId) continue;
    keep.add(p.id);
    let av = avatars.get(p.id);
    if (!av) {
      av = createAvatar(p);
      avatars.set(p.id, av);
    }
    av.online = p.online !== false;
    if (p.name && p.name !== av.name) {
      av.name = p.name;
      const sprite = makeLabel(av.name);
      av.root.remove(av.sprite);
      disposeSprite(av.sprite);
      av.sprite = sprite;
      av.root.add(sprite);
    }
  }
  for (const [id, av] of [...avatars]) {
    if (!keep.has(id)) {
      disposeAvatar(av);
      avatars.delete(id);
    }
  }
}

export function applyMpStates(list) {
  if (!Array.isArray(list)) return;
  const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
  for (const entry of list) {
    if (!Array.isArray(entry)) continue;
    const [id, s] = entry;
    if (id === selfId || !s) continue;
    const av = avatars.get(id);
    if (!av) continue;
    av.link = typeof s.l === 'string' ? s.l : '';
    av.circle = Number(s.c) || 0;
    const sl = s.sl === 1 || s.sl === 2 || s.sl === 3 ? s.sl : 0;
    const sd = s.sd === 1 || s.sd === 2 ? s.sd : 0;
    const last = av.samples[av.samples.length - 1];
    if (
      last &&
      Math.abs(last.x - s.x) < 0.0001 &&
      Math.abs(last.y - s.y) < 0.0001 &&
      Math.abs(last.z - s.z) < 0.0001 &&
      Math.abs(last.h - s.h) < 0.0001 &&
      last.a === s.a &&
      last.g === s.g &&
      last.r === (s.r === 1 || s.r === 2 ? s.r : 0) &&
      last.sl === sl &&
      last.sd === sd &&
      (last.tk || '') === (typeof s.tk === 'string' ? s.tk : '') &&
      (last.f || 0) === (Number(s.f) || 0)
    ) {
      av.lastSeen = now;
      av.online = true;
      continue;
    }
    av.samples.push({
      t: now,
      x: Number(s.x) || 0,
      y: Number(s.y) || 0,
      z: Number(s.z) || 0,
      h: Number(s.h) || 0,
      sp: Number(s.sp) || 0,
      a: s.a ? 1 : 0,
      g: s.g ? 1 : 0,
      r: s.r === 1 || s.r === 2 ? s.r : 0,
      l: av.link,
      c: av.circle,
      sl,
      sd,
      tk: typeof s.tk === 'string' ? s.tk : '',
      f: Number(s.f) || 0,
    });
    if (av.samples.length > 8) av.samples.splice(0, av.samples.length - 8);
    av.lastSeen = now;
    av.online = true;
  }
}

function sampleAt(av: Avatar, target: number) {
  const ss = av.samples;
  if (!ss.length) return null;
  if (ss.length === 1) return { a: ss[0], b: ss[0], u: 0 };
  let a = ss[0];
  let b = ss[1];
  for (let i = ss.length - 1; i >= 0; i--) {
    if (ss[i].t <= target) {
      a = ss[i];
      b = ss[i + 1] || ss[i];
      break;
    }
  }
  const span = b.t - a.t;
  const u = span > 0 ? Math.max(0, Math.min(1.3, (target - a.t) / span)) : 1;
  return { a, b, u };
}

export function updateRemoteSkaters(
  dt: number,
  time: number,
  localSeat: { id: string; x: number; y: number; z: number; h: number } | null = null,
  localDuo: {
    id: string;
    x: number;
    z: number;
    h: number;
    sp: number;
    lead: boolean;
    role: string;
  } | null = null,
) {
  if (!avatars.size) return;
  const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const target = now - INTERP_DELAY;

  for (const av of avatars.values()) {
    if (av.bubble && now > av.bubbleUntil) {
      av.root.remove(av.bubble);
      disposeSprite(av.bubble);
      av.bubble = null;
    }
    if (!av.samples.length) continue;
    const stale = now - av.lastSeen;
    if (stale > 15000) {
      av.root.visible = false;
      av.sled?.setVisible(false);
      av.trail.left = null;
      av.trail.right = null;
      continue;
    }
    if (!av.online && stale > 5000) {
      av.root.visible = false;
      av.sled?.setVisible(false);
      av.trail.left = null;
      av.trail.right = null;
      continue;
    }
    const sample = sampleAt(av, target);
    if (!sample) continue;
    const { a, b, u } = sample;
    const latest = av.samples[av.samples.length - 1];
    const sledPhase = latest.sl || 0;
    const sledOn = sledPhase > 0;
    // pasajero sentado en el trineo de otro jugador (id del conductor en l)
    const passengerOf = latest.sd === 2 ? latest.l || '' : '';
    if (sledOn !== av.wasSled) {
      av.wasSled = sledOn;
      av.trail.left = null;
      av.trail.right = null;
    }
    // el trineo se crea la primera vez que este jugador lo usa, para no
    // cargar el GLB ni clonarlo si nadie de la sala baja en trineo
    if (sledOn && !av.sled) av.sled = createSledInstance(av.lean, { shadows: false });
    const lerp = (p: number, q: number) => p + (q - p) * u;
    let x = lerp(a.x, b.x);
    let z = lerp(a.z, b.z);
    let y = Math.max(0, lerp(a.y, b.y));
    let dh = b.h - a.h;
    dh = Math.atan2(Math.sin(dh), Math.cos(dh));
    let h = a.h + dh * Math.min(u, 1.1);
    const sp = Math.max(0, lerp(a.sp, b.sp));

    // el pasajero se pega al asiento trasero del trineo del conductor:
    // así no se despega por la latencia de la red
    if (passengerOf) {
      let ax = 0,
        ay = 0,
        az = 0,
        ah = 0,
        ok = false;
      if (localSeat && passengerOf === localSeat.id) {
        ax = localSeat.x;
        ay = localSeat.y;
        az = localSeat.z;
        ah = localSeat.h;
        ok = true;
      } else {
        const drv = avatars.get(passengerOf);
        if (drv && drv.root.visible) {
          ax = drv.root.position.x;
          ay = drv.root.position.y;
          az = drv.root.position.z;
          ah = drv.root.rotation.y;
          ok = true;
        }
      }
      if (ok) {
        x = ax - Math.sin(ah) * 0.8;
        z = az - Math.cos(ah) * 0.8;
        y = ay;
        h = ah;
      }
    }
    // ——— pareja de la mano: el avatar se pega al compañero ———
    // La posición de un jugador llega con latencia; si el seguidor se dibuja
    // con sus propios datos se ve separado. Se coloca exactamente al lado del
    // líder usando la posición ya mostrada del compañero.
    let animSp = sp;
    const handLink =
      (latest.sd || 0) === 0 && (latest.sl || 0) === 0 ? latest.l || '' : '';
    if (handLink) {
      if (localDuo && handLink === localDuo.id) {
        // mi pareja es este avatar: si yo llevo el mando, lo pego a mi lado
        if (localDuo.role === '' && localDuo.lead) {
          const side = String(av.id) < String(localDuo.id) ? 1 : -1;
          x = localDuo.x + Math.cos(localDuo.h) * side * DUO_LINK_SIDE;
          z = localDuo.z - Math.sin(localDuo.h) * side * DUO_LINK_SIDE;
          h = localDuo.h;
          animSp = Math.max(animSp, localDuo.sp || 0);
        }
        // si soy el seguidor, mi personaje local ya se pega a este avatar
      } else {
        // pareja entre dos avatares remotos: el seguidor se pega al líder
        const drv = avatars.get(handLink);
        const other = drv && drv.samples.length ? drv.samples[drv.samples.length - 1] : null;
        const otherSp = other ? Number(other.sp) || 0 : 0;
        const otherFree = other && (other.sd || 0) === 0 && (other.sl || 0) === 0;
        const iAmFollower =
          !!otherFree &&
          (Math.abs(sp - otherSp) > 0.4 ? sp < otherSp : String(av.id) > String(handLink));
        if (drv && drv.root.visible && iAmFollower) {
          const side = String(av.id) < String(handLink) ? 1 : -1;
          x = drv.root.position.x + Math.cos(drv.root.rotation.y) * side * DUO_LINK_SIDE;
          z = drv.root.position.z - Math.sin(drv.root.rotation.y) * side * DUO_LINK_SIDE;
          h = drv.root.rotation.y;
          animSp = Math.max(animSp, otherSp);
        }
      }
    }
    const onSled = sledOn || !!passengerOf;

    av.root.visible = true;
    av.root.position.set(x, y, z);
    av.root.rotation.y = h;
    // el estado remoto no trae el balanceo: se deriva de la velocidad de giro
    const span = (b.t - a.t) / 1000;
    const targetRoll = onSled
      ? Math.max(-0.35, Math.min(0.35, (span > 0.001 ? dh / span : 0) * 0.22))
      : 0;
    av.roll += (targetRoll - av.roll) * (1 - Math.exp(-8 * dt));
    av.lean.rotation.z = av.roll;
    // voltereta del mortal: se interpola con el resto del estado para ver el
    // giro completo del otro jugador en directo
    const flipA = Number(a.f) || 0;
    const flipB = Number(b.f) || 0;
    const flip = flipA + (flipB - flipA) * Math.min(u, 1);
    av.lean.rotation.x = Math.abs(flip) > 0.001 ? flip : 0;
    av.sled?.setVisible(sledOn);

    // ——— animación de patinaje del avatar remoto ———
    av.phase += dt * (1.8 + animSp * 1.15);
    const strength = Math.min(1, animSp / 7);
    const swing = Math.sin(av.phase) * (0.1 + strength * 0.5);
    const grinding = a.g === 1 || b.g === 1;
    const airborne = a.a === 1 || b.a === 1;
    // huellas sobre el hielo: dos líneas paralelas, solo en el suelo y en marcha.
    // Se generan con la posición interpolada, así que coinciden con el avatar.
    // En trineo se separan como los listones y salen algo retrasadas, bajo la
    // cola del trineo. El pasajero no deja huellas: las deja el conductor.
    const spinning = a.r === 1 || a.r === 2 || b.r === 1 || b.r === 2;
    const grounded =
      !passengerOf && !airborne && !grinding && y < 0.07 && (animSp > 0.4 || spinning || sledOn);
    if (!grounded) {
      av.trail.left = null;
      av.trail.right = null;
    } else {
      // al inclinarse fuerte, el listón que se levanta deja de marcar
      if (sledOn && av.roll > 0.3) av.trail.right = null;
      else if (sledOn && av.roll < -0.3) av.trail.left = null;
      const fx = Math.sin(h),
        fz = Math.cos(h),
        half = sledOn ? 0.275 : 0.16,
        back = sledOn ? 0.9 : 0,
        step = sledOn ? 0.22 : 0.16;
      const bx = x - fx * back,
        bz = z - fz * back;
      const rx = bx + fz * half,
        rz = bz - fx * half;
      const lx = bx - fz * half,
        lz = bz + fx * half;
      const right = av.trail.right;
      if (right) {
        const d = Math.hypot(rx - right[0], rz - right[1]);
        if (d >= step) {
          if (d < 4) markRemote(right, [rx, rz]);
          av.trail.right = [rx, rz];
        }
      } else av.trail.right = [rx, rz];
      const left = av.trail.left;
      if (left) {
        const d = Math.hypot(lx - left[0], lz - left[1]);
        if (d >= step) {
          if (d < 4) markRemote(left, [lx, lz]);
          av.trail.left = [lx, lz];
        }
      } else av.trail.left = [lx, lz];
    }
    // pirueta de suelo remota: 1 = camel, 2 = sentada
    const spinKind = a.r === 1 || a.r === 2 ? a.r : b.r === 1 || b.r === 2 ? b.r : 0;
    // truco exacto que está ejecutando el otro jugador (si lo hay)
    const netClip = syncedTrickClip(b, a);
    ensureRig(av);
    if (av.rig) {
      if (sledOn) {
        // trineo remoto: mismas poses que el jugador local (montar, deslizar
        // según la velocidad y bajarse)
        ensureSledClips(av.rig);
        const clip =
          sledPhase === 1
            ? 'sled_mount'
            : sledPhase === 3
              ? 'sled_dismount'
              : animSp > 8
                ? 'sled_downhill'
                : animSp > 2.5
                  ? 'sled_ride'
                  : 'sled_uphill';
        playRigClip(av, clip, 0.16, sledPhase !== 2);
        av.lockT = 0;
        av.wasAir = airborne;
      } else if (passengerOf) {
        // pasajero del trineo de otro: sentado con la pose de deslizamiento
        ensureSledClips(av.rig);
        playRigClip(av, 'sled_ride', 0.16, false);
        av.lockT = 0;
        av.wasAir = airborne;
      } else {
        // despegues y aterrizajes puntuales
        if (airborne && !av.wasAir) {
          av.lockClip = 'jump_takeoff';
          av.lockT = 0.16;
        } else if (!airborne && av.wasAir) {
          av.lockClip = 'jump_land';
          av.lockT = 0.26;
        }
        av.lockT = Math.max(0, av.lockT - dt);
        av.wasAir = airborne;
        let clip = 'idle_glide',
          once = false,
          ts = 1,
          fade = 0.18;
        if (av.lockT > 0) {
          clip = av.lockClip;
          once = true;
          fade = 0.12;
        } else if (airborne) {
          // el clip exacto del aire: Spagat, Agarre, Estrella, Biellmann,
          // Mortal o el giro en el aire. Si aún no ha llegado, salto genérico.
          if (AIR_TRICK_CLIPS.has(netClip)) {
            clip = netClip;
            once = true;
            fade = 0.14;
            ts = netClip === 'pose_biellmann' ? 0.6 : 1;
          } else clip = 'jump_air';
        } else if (grinding) {
          clip = netClip.startsWith('grind_') ? netClip : 'grind_normal';
        } else if (spinKind === 1) clip = 'spin_camel';
        else if (spinKind === 2) clip = 'spin_sit';
        else if (netClip === 'fall' || netClip === 'get_up') {
          // caídas y levantarse también se ven en directo
          clip = netClip;
          once = true;
          fade = 0.12;
        } else if (netClip === 'spiral_arabesque') {
          clip = netClip;
          fade = 0.25;
        } else if (
          netClip.startsWith('quarter_') ||
          netClip === 'brake' ||
          netClip.startsWith('turn_') ||
          netClip === 'turbo'
        ) {
          clip = netClip;
          fade = 0.14;
          if (netClip === 'turbo' || netClip.startsWith('turn_'))
            ts = Math.min(1.4, 0.9 + animSp / 14);
        } else if (animSp > 0.5) {
          clip = 'push';
          // misma cadencia pausada que el modelo local de Alejandra
          ts = Math.min(0.7, Math.max(0.4, animSp / 12));
        }
        playRigClip(av, clip, fade, once, ts);
      }
      av.rig.mixer.update(dt);
      alignRigFeet(av.rig);
    }
  }
}

// jugador remoto más cercano, con su estado de pareja: lo usa el modo "de la
// mano" y el trineo compartido. Con una pareja en curso se devuelve siempre
// esa pareja aunque otro jugador pase más cerca.
export function getNearestRemoteInfo(px: number, pz: number, prefer = '') {
  let best: any = null,
    picked: any = null;
  let bd = Infinity;
  const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
  for (const av of avatars.values()) {
    if (!av.online || !av.samples.length) continue;
    if (now - av.lastSeen > 15000) continue;
    const last = av.samples[av.samples.length - 1];
    const x = av.root.visible ? av.root.position.x : last.x;
    const z = av.root.visible ? av.root.position.z : last.z;
    const d = Math.hypot(x - px, z - pz);
    const info = {
      id: av.id,
      x,
      z,
      h: av.root.visible ? av.root.rotation.y : last.h,
      sp: last.sp,
      a: last.a,
      sl: last.sl || 0,
      sd: last.sd || 0,
      link: av.link || '',
      circle: av.circle || 0,
      dist: d,
    };
    if (prefer && av.id === prefer) picked = info;
    if (d >= bd) continue;
    bd = d;
    best = info;
  }
  return picked || best;
}

export function clearRemoteSkaters() {
  for (const av of avatars.values()) disposeAvatar(av);
  avatars.clear();
  selfId = null;
}
