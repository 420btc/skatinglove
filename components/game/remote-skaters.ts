// @ts-nocheck
// Patinadores remotos del multijugador: avatares interpolados sobre el hielo.
// Solo se activan cuando hay una sala conectada en el mundo infinito.
import * as T from 'three';
import { scene } from './core';
import { buildModern } from './skater';

type NetState = {
  x: number;
  y: number;
  z: number;
  h: number;
  sp: number;
  a: number;
  g: number;
  r: number;
};

type Sample = NetState & { t: number };

type Avatar = {
  id: string;
  name: string;
  color: string;
  online: boolean;
  root: T.Group;
  model: ReturnType<typeof buildModern>;
  ring: T.Mesh;
  ring2: T.Mesh;
  sprite: T.Sprite;
  bubble: T.Sprite | null;
  bubbleUntil: number;
  samples: Sample[];
  lastSeen: number;
  phase: number;
};

const avatars = new Map<string, Avatar>();
let selfId: string | null = null;
const FALLBACK_COLOR = '#9fe3ff';
// color de la sudadera de cada plaza: el 2.º jugador va de verde,
// el 3.º de morado y el 4.º de naranja para distinguirlos de un vistazo
const HOODIE_COLORS = ['#2b59ff', '#2ecc71', '#8b5cf6', '#f59e0b'];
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

function makeLabel(name: string, color: string) {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 128;
  const g = canvas.getContext('2d');
  if (g) {
    g.clearRect(0, 0, 512, 128);
    roundedRect(g, 10, 26, 492, 76, 38);
    g.fillStyle = 'rgba(12, 8, 30, 0.78)';
    g.fill();
    g.lineWidth = 3;
    g.strokeStyle = color;
    g.stroke();
    g.font = '600 42px "Segoe UI", system-ui, sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillStyle = '#f5edff';
    g.fillText(name.slice(0, 18), 256, 65);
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
  sprite.scale.set(2.8, 0.7, 1);
  sprite.position.y = 2.55;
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

function safeColor(value: string) {
  try {
    return new T.Color(value || FALLBACK_COLOR);
  } catch {
    return new T.Color(FALLBACK_COLOR);
  }
}

function createAvatar(player: { id: string; name: string; color: string }) {
  const slot = slotIndex(player.id);
  const badge = slot >= 0 ? String(slot + 1) : String(player.name || '').charAt(0).toUpperCase() || 'A';
  const model = buildModern({
    color: HOODIE_COLORS[slot] || player.color || FALLBACK_COLOR,
    badge,
    beanie: true,
  });
  // los avatares remotos no proyectan sombras: mantiene el rendimiento en móvil
  model.group.traverse((o: any) => {
    if (o.isMesh) {
      o.castShadow = false;
      o.receiveShadow = false;
    }
  });
  const root = new T.Group();
  root.rotation.order = 'YXZ';
  root.add(model.group);

  const color = safeColor(player.color);
  const ringMat = new T.MeshBasicMaterial({
    color,
    transparent: true,
    opacity: 0.65,
    depthWrite: false,
  });
  const ring = new T.Mesh(new T.TorusGeometry(0.8, 0.032, 8, 48), ringMat);
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.03;
  ring.renderOrder = 3;

  const ring2 = new T.Mesh(
    new T.TorusGeometry(1.02, 0.016, 6, 48),
    new T.MeshBasicMaterial({ color, transparent: true, opacity: 0.26, depthWrite: false }),
  );
  ring2.rotation.x = -Math.PI / 2;
  ring2.position.y = 0.025;
  ring2.renderOrder = 2;

  const sprite = makeLabel(player.name, player.color || FALLBACK_COLOR);
  root.add(ring, ring2, sprite);
  root.visible = false;
  scene.add(root);

  return {
    id: player.id,
    name: player.name,
    color: player.color,
    online: true,
    root,
    model,
    ring,
    ring2,
    sprite,
    bubble: null,
    bubbleUntil: 0,
    samples: [],
    lastSeen: 0,
    phase: Math.random() * Math.PI * 2,
  } as Avatar;
}

function disposeAvatar(av: Avatar) {
  scene.remove(av.root);
  av.ring.geometry.dispose();
  av.ring2.geometry.dispose();
  av.ring.material.dispose();
  av.ring2.material.dispose();
  disposeSprite(av.sprite);
  if (av.bubble) disposeSprite(av.bubble);
  // la sudadera y el gorro son materiales propios de este avatar
  const hoodie = av.model.hoodie;
  if (hoodie) {
    hoodie.texture?.dispose();
    for (const material of hoodie.mats || []) material.dispose();
  }
  // el modelo comparte esferas y cajas con la patinadora principal:
  // solo se liberan los cilindros, que sí son exclusivos de este avatar
  av.root.traverse((o: any) => {
    if (o.isMesh && o.geometry && o.geometry.type === 'CylinderGeometry') o.geometry.dispose();
  });
}

function recolor(av: Avatar, color: string) {
  av.color = color;
  const c = safeColor(color);
  av.ring.material.color.copy(c);
  av.ring2.material.color.copy(c);
  disposeSprite(av.sprite);
  const sprite = makeLabel(av.name, color);
  av.root.remove(av.sprite);
  av.sprite = sprite;
  av.root.add(sprite);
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
    av.name = p.name || av.name;
    if (p.color && p.color !== av.color) recolor(av, p.color);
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
    const last = av.samples[av.samples.length - 1];
    if (
      last &&
      Math.abs(last.x - s.x) < 0.0001 &&
      Math.abs(last.y - s.y) < 0.0001 &&
      Math.abs(last.z - s.z) < 0.0001 &&
      Math.abs(last.h - s.h) < 0.0001 &&
      last.a === s.a &&
      last.g === s.g &&
      last.r === (s.r === 1 || s.r === 2 ? s.r : 0)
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

export function updateRemoteSkaters(dt: number, time: number) {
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
      continue;
    }
    if (!av.online && stale > 5000) {
      av.root.visible = false;
      continue;
    }
    const sample = sampleAt(av, target);
    if (!sample) continue;
    const { a, b, u } = sample;
    const lerp = (p: number, q: number) => p + (q - p) * u;
    const x = lerp(a.x, b.x);
    const z = lerp(a.z, b.z);
    const y = Math.max(0, lerp(a.y, b.y));
    let dh = b.h - a.h;
    dh = Math.atan2(Math.sin(dh), Math.cos(dh));
    const h = a.h + dh * Math.min(u, 1.1);
    const sp = Math.max(0, lerp(a.sp, b.sp));

    av.root.visible = true;
    av.root.position.set(x, y, z);
    av.root.rotation.y = h;

    // ——— animación de patinaje del avatar remoto ———
    av.phase += dt * (1.8 + sp * 1.15);
    const strength = Math.min(1, sp / 7);
    const swing = Math.sin(av.phase) * (0.1 + strength * 0.5);
    const grinding = a.g === 1 || b.g === 1;
    const airborne = a.a === 1 || b.a === 1;
    // pirueta de suelo remota: 1 = camel, 2 = sentada
    const spinKind = a.r === 1 || a.r === 2 ? a.r : b.r === 1 || b.r === 2 ? b.r : 0;
    const { legs, arms, knees, feet } = av.model;
    av.model.group.rotation.x = 0;
    av.model.group.position.y = 0;
    if (spinKind === 1) av.model.group.rotation.x = 0.7;
    else if (spinKind === 2) {
      av.model.group.rotation.x = 0.22;
      av.model.group.position.y = -0.26;
    }
    for (let i = 0; i < 2; i++) {
      const s = i ? 1 : -1;
      if (spinKind === 1) {
        // camel: apoyo izquierdo recto y pierna derecha extendida atrás
        if (i === 0) {
          legs[0].rotation.set(0.04, 0, 0.04);
          knees[0].rotation.x = 0.12;
          feet[0].rotation.x = -0.1;
        } else {
          legs[1].rotation.set(1.5, 0.06, 0.05);
          knees[1].rotation.x = 0.12;
          feet[1].rotation.x = -0.1;
        }
        arms[0].rotation.set(0.2, 0, -1.2);
        arms[1].rotation.set(-0.1, 0, 1.35);
      } else if (spinKind === 2) {
        // sentada: apoyo flexionado y pierna libre al frente
        if (i === 0) {
          legs[0].rotation.set(-0.18, 0, 0.08);
          knees[0].rotation.x = 1.45;
          feet[0].rotation.x = -1.3;
        } else {
          legs[1].rotation.set(-1.35, 0.12, 0.08);
          knees[1].rotation.x = 0.12;
          feet[1].rotation.x = -0.1;
        }
        arms[0].rotation.set(0.28, 0, -1.0);
        arms[1].rotation.set(-0.05, 0, 1.05);
      } else if (grinding) {
        legs[i].rotation.set(-0.5, 0, s * 0.2);
        knees[i].rotation.x = 0.95;
        feet[i].rotation.x = -0.35;
        arms[i].rotation.set(0.1, 0, s * (1.2 + Math.sin(time * 8 + i) * 0.06));
      } else if (airborne) {
        legs[i].rotation.set(-0.35, 0, s * 0.16);
        knees[i].rotation.x = 0.7;
        feet[i].rotation.x = -0.3;
        arms[i].rotation.set(-0.2, 0, s * 1.15);
      } else {
        legs[i].rotation.set(swing * s, 0, s * Math.max(0, swing * s) * 0.08);
        const bend = 0.16 + Math.max(0, swing * s) * 0.3;
        knees[i].rotation.x = bend;
        feet[i].rotation.x = -bend * 0.85;
        arms[i].rotation.set(-swing * s * 0.55, 0, s * (0.5 + Math.sin(time * 1.8 + i) * 0.04));
      }
    }

    // las anillas se quedan sobre el hielo aunque el jugador salte
    const ringY = -y + 0.03;
    av.ring.position.y = ringY;
    av.ring2.position.y = ringY - 0.005;
    av.ring.material.opacity = 0.55 + 0.18 * Math.sin(time * 4 + av.phase * 0.2);
    av.ring2.rotation.z = time * 0.25;
  }
}

export function clearRemoteSkaters() {
  for (const av of avatars.values()) disposeAvatar(av);
  avatars.clear();
  selfId = null;
}
