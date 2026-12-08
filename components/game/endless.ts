// @ts-nocheck
// Configuración del mundo infinito: curvas progresivas, biomas, misiones y guardado.
// No toca el recorrido original: solo se activa desde el modo infinito.
import { defaultCx, defaultHw } from './core';

export const ENDLESS_START = -1100;
const RAMP_START = 200; // a partir de aquí empiezan las curvas fuertes
const RAMP_END = 1400;
const ZONE_LENGTH = 500; // cada 500 m cambia el bioma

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
  fogNear: number;
  fogFar: number;
  fogColor: number;
  sun: number;
  exposure: number;
};

export const BIOMES: Biome[] = [
  {
    id: 'bosque',
    name: 'Bosque helado',
    tree: 1,
    bush: 1,
    rock: 1,
    reed: 1,
    crystal: 0,
    fogNear: 65,
    fogFar: 130,
    fogColor: 0x7d93b8,
    sun: 0xffe9cf,
    exposure: 1,
  },
  {
    id: 'canon',
    name: 'Cañón de hielo',
    tree: 0.35,
    bush: 0.5,
    rock: 1.9,
    reed: 0.4,
    crystal: 0.5,
    fogNear: 58,
    fogFar: 118,
    fogColor: 0x8fa8c8,
    sun: 0xdfe8ff,
    exposure: 0.96,
  },
  {
    id: 'aurora',
    name: 'Cielo de aurora',
    tree: 0.7,
    bush: 0.8,
    rock: 0.6,
    reed: 1.2,
    crystal: 1.2,
    fogNear: 46,
    fogFar: 108,
    fogColor: 0x5f7fa8,
    sun: 0xbfffe8,
    exposure: 1.1,
  },
  {
    id: 'niebla',
    name: 'Niebla densa',
    tree: 0.8,
    bush: 0.9,
    rock: 0.7,
    reed: 1.1,
    crystal: 0.2,
    fogNear: 18,
    fogFar: 68,
    fogColor: 0xb8c6dc,
    sun: 0xf2f4ff,
    exposure: 0.9,
  },
  {
    id: 'atardecer',
    name: 'Atardecer',
    tree: 0.6,
    bush: 0.7,
    rock: 0.9,
    reed: 1,
    crystal: 0,
    fogNear: 52,
    fogFar: 150,
    fogColor: 0xd39a8a,
    sun: 0xffc08a,
    exposure: 1.08,
  },
  {
    id: 'ventisca',
    name: 'Ventisca',
    tree: 0.5,
    bush: 0.6,
    rock: 1,
    reed: 0.7,
    crystal: 0.3,
    fogNear: 26,
    fogFar: 84,
    fogColor: 0xc7d6ea,
    sun: 0xeaf0ff,
    exposure: 0.85,
  },
];

export function biomeAtDistance(distance) {
  const d = Math.max(0, distance);
  if (d < RAMP_START) return BIOMES[0];
  const index = (Math.floor((d - RAMP_START) / ZONE_LENGTH) + 1) % BIOMES.length;
  return BIOMES[index];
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
