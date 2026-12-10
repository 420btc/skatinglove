// @ts-nocheck
// Configuración del mundo infinito: curvas progresivas, biomas, misiones y guardado.
// No toca el recorrido original: solo se activa desde el modo infinito.
import { defaultCx, defaultHw } from './core';

export const ENDLESS_START = -1100;
const RAMP_START = 200; // a partir de aquí empiezan las curvas fuertes
const RAMP_END = 1400;

const smooth = (a, b, x) => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

// metros recorridos desde la entrada al mundo infinito
export const endlessDistance = (z) => Math.max(0, ENDLESS_START - z);

// forma del río: idéntica al original los primeros 200 m y cada vez más ondulada después
export function endlessCenter(z) {
  const d = endlessDistance(z);
  const ramp = smooth(RAMP_START, RAMP_END, d);
  return (
    defaultCx(z) +
    ramp * (Math.sin(z * 0.0105 + 0.7) * 20 + Math.sin(z * 0.0041 + 2.2) * 16 + Math.sin(z * 0.021) * 6)
  );
}
export function endlessHalfWidth(z) {
  const d = endlessDistance(z);
  const ramp = smooth(RAMP_START, RAMP_END, d);
  return Math.max(
    8,
    defaultHw(z) + ramp * (Math.sin(z * 0.0185 + 1.1) * 7 + Math.sin(z * 0.0063) * 6 + Math.sin(z * 0.031 + 2.4) * 2.5),
  );
}

export type Biome = {
  id: string;
  name: string;
  tree: number;
  bush: number;
  rock: number;
  reed: number;
  crystal: number;
  houses: number; // casas de ciudad por tramo de 40 m
  island: number; // densidad de islotes dentro del cauce
  breakup: number; // rotura del hielo: 0 = intacto, 1 = agua abierta y témpanos
  meters: number; // duración exacta de la zona en metros
  fogNear: number;
  fogFar: number;
  fogColor: number;
  sun: number;
  exposure: number;
};

// biomas con perfiles bien distintos: bosque cerrado, cañón de roca, ciudad,
// aurora, archipiélago, niebla, hielo roto, atardecer y ventisca
export const BIOMES: Biome[] = [
  {
    id: 'bosque',
    name: 'Bosque helado',
    tree: 1.25,
    bush: 1.1,
    rock: 0.8,
    reed: 1,
    crystal: 0,
    houses: 0,
    island: 1,
    breakup: 0,
    meters: 360,
    fogNear: 55,
    fogFar: 120,
    fogColor: 0x7d93b8,
    sun: 0xffe9cf,
    exposure: 1,
  },
  {
    id: 'canon',
    name: 'Cañón de hielo',
    tree: 0.2,
    bush: 0.4,
    rock: 2.4,
    reed: 0.3,
    crystal: 0.9,
    houses: 0,
    island: 0.6,
    breakup: 0,
    meters: 280,
    fogNear: 46,
    fogFar: 102,
    fogColor: 0x8fa8c8,
    sun: 0xdfe8ff,
    exposure: 0.92,
  },
  {
    id: 'ciudad',
    name: 'Ciudad nevada',
    tree: 0.3,
    bush: 0.4,
    rock: 0.3,
    reed: 0.4,
    crystal: 0,
    houses: 8,
    island: 0.4,
    breakup: 0,
    meters: 400,
    fogNear: 72,
    fogFar: 168,
    fogColor: 0x8b9cba,
    sun: 0xffd8ae,
    exposure: 1.06,
  },
  {
    id: 'aurora',
    name: 'Cielo de aurora',
    tree: 0.7,
    bush: 0.9,
    rock: 0.5,
    reed: 1.3,
    crystal: 1.8,
    houses: 0,
    island: 0.8,
    breakup: 0,
    meters: 300,
    fogNear: 36,
    fogFar: 96,
    fogColor: 0x4f7099,
    sun: 0xb9ffe6,
    exposure: 1.16,
  },
  {
    id: 'islas',
    name: 'Archipiélago helado',
    tree: 1.5,
    bush: 1.3,
    rock: 0.7,
    reed: 1.5,
    crystal: 0.3,
    houses: 0,
    island: 2.3,
    breakup: 0,
    meters: 340,
    fogNear: 48,
    fogFar: 126,
    fogColor: 0x6f8fb5,
    sun: 0xd6ffe8,
    exposure: 1.06,
  },
  {
    id: 'niebla',
    name: 'Niebla densa',
    tree: 0.75,
    bush: 1,
    rock: 0.7,
    reed: 1.2,
    crystal: 0.1,
    houses: 0,
    island: 1.1,
    breakup: 0,
    meters: 250,
    fogNear: 10,
    fogFar: 46,
    fogColor: 0xc3d0e2,
    sun: 0xf2f4ff,
    exposure: 0.88,
  },
  {
    id: 'rotos',
    name: 'Hielo quebrado',
    tree: 0.3,
    bush: 0.4,
    rock: 0.8,
    reed: 0.5,
    crystal: 0.4,
    houses: 0,
    island: 0.7,
    breakup: 1,
    meters: 310,
    fogNear: 42,
    fogFar: 98,
    fogColor: 0x9db6cf,
    sun: 0xcfe6ff,
    exposure: 0.95,
  },
  {
    id: 'atardecer',
    name: 'Atardecer',
    tree: 0.6,
    bush: 0.8,
    rock: 0.9,
    reed: 0.9,
    crystal: 0,
    houses: 0,
    island: 0.9,
    breakup: 0,
    meters: 300,
    fogNear: 62,
    fogFar: 172,
    fogColor: 0xd3907f,
    sun: 0xffb37a,
    exposure: 1.14,
  },
  {
    id: 'ventisca',
    name: 'Ventisca',
    tree: 0.35,
    bush: 0.5,
    rock: 1.2,
    reed: 0.5,
    crystal: 0.2,
    houses: 0,
    island: 0.6,
    breakup: 0,
    meters: 260,
    fogNear: 16,
    fogFar: 60,
    fogColor: 0xd6e2f2,
    sun: 0xe6eeff,
    exposure: 0.72,
  },
];

// ——— agenda de zonas ———
// Cada bioma dura exactamente sus metros; al completar una vuelta el orden
// rota para que el río no repita siempre la misma secuencia. Los primeros
// 200 m (salida) son siempre bosque.
const BIOME_ORDER = [
  'canon',
  'ciudad',
  'aurora',
  'islas',
  'niebla',
  'rotos',
  'atardecer',
  'ventisca',
  'bosque',
];
const ZONE_LIMIT = 500000; // agenda precalculada de sobra para una partida
const ZONES: { start: number; biome: Biome }[] = (() => {
  const byId = new Map(BIOMES.map((b) => [b.id, b]));
  const out: { start: number; biome: Biome }[] = [];
  let d = RAMP_START;
  let lap = 0;
  while (d < ZONE_LIMIT) {
    const shift = (lap * 4) % BIOME_ORDER.length;
    for (let k = 0; k < BIOME_ORDER.length && d < ZONE_LIMIT; k++) {
      const b = byId.get(BIOME_ORDER[(k + shift) % BIOME_ORDER.length]);
      if (!b) continue;
      out.push({ start: d, biome: b });
      d += b.meters;
    }
    lap++;
  }
  return out;
})();

export function biomeAtDistance(distance) {
  const d = Math.max(0, distance);
  if (d < RAMP_START) return BIOMES[0];
  let lo = 0,
    hi = ZONES.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (ZONES[mid].start <= d) lo = mid;
    else hi = mid - 1;
  }
  return ZONES[lo].biome;
}
export function biomeAtZ(z) {
  return biomeAtDistance(endlessDistance(z));
}

export type MissionKind = 'distance' | 'tricks';
export type Mission = { id: string; kind: MissionKind; target: number; label: string };

// misiones sencillas y encadenadas: distancia y trucos
export const MISSIONS: Mission[] = [
  { id: 'd500', kind: 'distance', target: 500, label: 'Recorre 500 m' },
  { id: 't5', kind: 'tricks', target: 5, label: 'Haz 5 trucos' },
  { id: 'd1200', kind: 'distance', target: 1200, label: 'Recorre 1.200 m' },
  { id: 't15', kind: 'tricks', target: 15, label: 'Haz 15 trucos' },
  { id: 'd2500', kind: 'distance', target: 2500, label: 'Recorre 2.500 m' },
  { id: 't30', kind: 'tricks', target: 30, label: 'Haz 30 trucos' },
  { id: 'd5000', kind: 'distance', target: 5000, label: 'Recorre 5.000 m' },
  { id: 't50', kind: 'tricks', target: 50, label: 'Haz 50 trucos' },
  { id: 'd8000', kind: 'distance', target: 8000, label: 'Recorre 8.000 m' },
  { id: 't80', kind: 'tricks', target: 80, label: 'Haz 80 trucos' },
];

export const isMissionDone = (mission, distance, tricks) =>
  (mission.kind === 'distance' ? distance : tricks) >= mission.target;
export const missionValue = (mission, distance, tricks) => (mission.kind === 'distance' ? distance : tricks);

// ——— guardado en este navegador ———
const SAVE_KEY = 'c-a-endless-save';

export type EndlessSave = {
  x: number;
  z: number;
  h: number;
  dist: number;
  tricks: number;
  mission: number;
  savedAt: number;
};

export function loadEndlessSave(): EndlessSave | null {
  try {
    if (typeof window === 'undefined') return null;
    const raw = window.localStorage.getItem(SAVE_KEY);
    if (!raw) return null;
    const saved = JSON.parse(raw);
    if (![saved.x, saved.z, saved.h, saved.dist, saved.tricks, saved.mission].every(Number.isFinite)) return null;
    return saved;
  } catch {
    return null;
  }
}

export function saveEndlessGame(data) {
  try {
    if (typeof window === 'undefined') return;
    window.localStorage.setItem(SAVE_KEY, JSON.stringify({ ...data, savedAt: Date.now() }));
  } catch {}
}

export function clearEndlessSave() {
  try {
    if (typeof window === 'undefined') return;
    window.localStorage.removeItem(SAVE_KEY);
  } catch {}
}
