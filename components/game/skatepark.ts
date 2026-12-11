// @ts-nocheck
// Skatepark low-poly del modo infinito: barra de grind y quarter.
// Se construye con primitivas, al mismo estilo que el resto del decorado.
import * as T from 'three';
import { mat, cx, hw } from './core';
import { addObstacle } from './obstacles';

const railMetal = mat(0x6fe3ff, { flatShading: true }),
  railDark = mat(0x2f4b73, { flatShading: true }),
  snowM = mat(0xe9e2fa),
  rampM = mat(0xbfd4ef, { flatShading: true }),
  rampSide = mat(0x7f9cc4, { flatShading: true }),
  accentM = mat(0x7df9ff, { flatShading: true }),
  padM = mat(0xdce9ff);

const BOX = new T.BoxGeometry(1, 1, 1),
  CYL = new T.CylinderGeometry(1, 1, 1, 10);

// ——— registros de piezas activas ———
// { ax, az, bx, bz, y, len, dx, dz, chunk }
const rails = [];
// { x, z, fx, fz, r, chunk }
const quarters = [];

function part(parent, geo, m, x, y, z) {
  const o = new T.Mesh(geo, m);
  o.position.set(x, y, z);
  o.castShadow = o.receiveShadow = true;
  parent.add(o);
  return o;
}

// ——— barra de grind: dos postes, barra horizontal y nieve encima ———
export function createRail(parent, x, z, ry, len = 12, chunk = -1) {
  const H = 0.85,
    g = new T.Group();
  g.position.set(x, 0, z);
  g.rotation.y = ry;
  parent.add(g);

  const bar = part(g, CYL, railMetal, 0, H, 0);
  bar.rotation.x = Math.PI / 2;
  bar.scale.set(0.075, len, 0.075);

  const cap = part(g, BOX, snowM, 0, H + 0.075, 0);
  cap.scale.set(0.14, 0.05, len * 0.97);
  cap.castShadow = false;

  for (const s of [-1, 1]) {
    const zz = s * (len / 2 - 0.45);
    part(g, CYL, railDark, 0, H / 2, zz).scale.set(0.065, H, 0.065);
    part(g, BOX, railDark, 0, 0.06, zz).scale.set(0.52, 0.12, 0.52);
    // refuerzo diagonal hacia el centro
    const brace = part(g, CYL, railDark, 0, H * 0.55, zz - s * 0.42);
    brace.scale.set(0.035, H * 0.75, 0.035);
    brace.rotation.x = s * 0.45;
  }

  const dx = Math.sin(ry),
    dz = Math.cos(ry);
  rails.push({
    ax: x - dx * len * 0.5,
    az: z - dz * len * 0.5,
    bx: x + dx * len * 0.5,
    bz: z + dz * len * 0.5,
    y: H + 0.075,
    len,
    dx,
    dz,
    chunk,
  });
  // la barra también bloquea el paso a los animales
  for (let k = 0; k < 5; k++) {
    const t = k / 4 - 0.5;
    addObstacle(chunk, x + dx * len * t, z + dz * len * t, 0.4);
  }
  return g;
}

// ——— perfil del quarter (curva suave en la base, vertical en el labio) ———
const qGeoCache = new Map();
function quarterGeo(R, W) {
  const key = `${R}:${W}`;
  const cached = qGeoCache.get(key);
  if (cached) return cached;
  const shape = new T.Shape(),
    SEG = 12;
  shape.moveTo(0, 0);
  shape.lineTo(R, 0);
  for (let i = SEG; i >= 0; i--) {
    const a = (i / SEG) * (Math.PI / 2);
    shape.lineTo(R * Math.sin(a), R - R * Math.cos(a));
  }
  const geo = new T.ExtrudeGeometry(shape, { depth: W, bevelEnabled: false, curveSegments: 2 });
  geo.translate(0, 0, -W / 2);
  qGeoCache.set(key, geo);
  return geo;
}

export function createQuarter(parent, x, z, ry, chunk = -1, R = 2.6, W = 3.6) {
  const g = new T.Group();
  g.position.set(x, 0, z);
  g.rotation.y = ry;
  parent.add(g);

  const body = new T.Mesh(quarterGeo(R, W), rampM);
  body.castShadow = body.receiveShadow = true;
  g.add(body);

  // labio con nieve y franja de color en la pared trasera
  const lip = part(g, BOX, snowM, R - 0.12, R + 0.03, 0);
  lip.scale.set(0.34, 0.09, W + 0.14);
  lip.castShadow = false;
  part(g, BOX, accentM, R + 0.01, R * 0.6, 0).scale.set(0.07, R * 0.72, W + 0.08);
  for (const s of [-1, 1]) {
    part(g, BOX, rampSide, R * 0.5, R * 0.16, s * (W / 2 + 0.02)).scale.set(R * 1.05, R * 0.32, 0.1);
  }
  const pad = part(g, BOX, padM, R * 0.35, 0.02, 0);
  pad.scale.set(R * 1.5, 0.04, W + 0.5);
  pad.castShadow = false;

  quarters.push({ x, z, fx: Math.cos(ry), fz: -Math.sin(ry), r: R * 1.2, R, W, chunk });
  addObstacle(chunk, x, z, R * 0.85);
  return g;
}

// ——— consulta de cercanía: otros sistemas (rutinas) pueden rodear las piezas ———
export function parkNear(x, z, pad = 1.2) {
  for (const r of rails) {
    const ex = r.bx - r.ax,
      ez = r.bz - r.az,
      l2 = ex * ex + ez * ez || 1,
      u = Math.max(0, Math.min(1, ((x - r.ax) * ex + (z - r.az) * ez) / l2));
    if (Math.hypot(x - (r.ax + ex * u), z - (r.az + ez * u)) < pad + 0.35) return true;
  }
  for (const q of quarters) if (Math.hypot(x - q.x, z - q.z) < q.R + pad) return true;
  return false;
}

// ——— búsqueda de la barra más cercana para engancharse ———
export function findGrind(x, z, dirx, dirz) {
  let best = null;
  for (const r of rails) {
    const ex = r.bx - r.ax,
      ez = r.bz - r.az,
      t = ((x - r.ax) * ex + (z - r.az) * ez) / (r.len * r.len);
    if (t < 0.02 || t > 0.98) continue;
    const px = r.ax + ex * t,
      pz = r.az + ez * t,
      d = Math.hypot(x - px, z - pz);
    if (d > 1.1) continue;
    const along = dirx * r.dx + dirz * r.dz;
    if (Math.abs(along) < 0.5) continue;
    if (!best || d < best.d) best = { rail: r, t, dir: along >= 0 ? 1 : -1, d };
  }
  return best;
}

// ——— quarter: se detecta la entrada para subir la rampa completa ———
export function findLaunch(x, z, dirx, dirz) {
  for (const q of quarters) {
    const rx = x - q.x,
      rz = z - q.z,
      side = rx * q.fx + rz * q.fz,
      // desvío lateral respecto al eje de la rampa
      lat = rx * q.fz - rz * q.fx;
    // arranca justo delante de la base y dentro del ancho del quarter
    if (side < -2 || side > 0.6) continue;
    if (Math.abs(lat) > q.W * 0.62) continue;
    if (dirx * q.fx + dirz * q.fz < 0.35) continue;
    return q;
  }
  return null;
}

// ——— colocación determinista de piezas en cada tramo del río ———
function rngFor(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ——— distancia de un punto a un segmento (para no pisar islotes) ———
function segDist(px, pz, ax, az, bx, bz) {
  const ex = bx - ax,
    ez = bz - az,
    len2 = ex * ex + ez * ez || 1,
    t = Math.max(0, Math.min(1, ((px - ax) * ex + (pz - az) * ez) / len2));
  return Math.hypot(px - (ax + ex * t), pz - (az + ez * t));
}

export function buildEndlessPark(parent, z0, chunk, blockers = []) {
  const rand = rngFor(Math.abs(z0) * 811 + 23);
  // la dirección de avance del jugador es hacia -z
  const railDir = (z) => {
    const dx = (cx(z + 1) - cx(z - 1)) / 2;
    return Math.atan2(-dx, -2);
  };
  const rampDir = (z) => {
    const dx = (cx(z + 1) - cx(z - 1)) / 2,
      len = Math.hypot(dx, 2);
    return Math.atan2(2 / len, -dx / len);
  };
  const near = Array.isArray(blockers) ? blockers : [];
  // ningún tramo de pieza puede pasar cerca de un islote
  const clearSeg = (ax, az, bx, bz, pad) =>
    near.every((b) => segDist(b.x, b.z, ax, az, bx, bz) > b.r + pad);
  const placed = [];
  const freeZ = (minGap = 9, lo = 10, hi = 30) => {
    for (let k = 0; k < 6; k++) {
      const z = z0 + lo + rand() * (hi - lo);
      if (placed.every((p) => Math.abs(p - z) >= minGap)) {
        placed.push(z);
        return z;
      }
    }
    return null;
  };

  // el tramo de salida se deja limpio para que lo primero sea la barra central
  if (Math.abs(z0 + 1120) < 1) return;
  // al principio solo una barra, centrada y lejos del punto de salida
  if (Math.abs(z0 + 1160) < 1) {
    for (const z of [-1140, -1148, -1132]) {
      const ry = railDir(z),
        dx = Math.sin(ry),
        dz = Math.cos(ry);
      if (clearSeg(cx(z) - dx * 6, z - dz * 6, cx(z) + dx * 6, z + dz * 6, 0.9)) {
        createRail(parent, cx(z), z, ry, 12, chunk);
        break;
      }
    }
    return;
  }

  // el resto de piezas van siempre pegadas a los lados del río; se generan
  // con menos frecuencia para que el río no parezca un skatepark lleno
  if (rand() < 0.3) {
    for (let tries = 0; tries < 4; tries++) {
      const z = freeZ(9, 10, 30);
      if (z == null) break;
      const side = rand() < 0.5 ? -1 : 1,
        off = side * hw(z) * (0.5 + rand() * 0.18),
        px = cx(z) + off,
        ry = railDir(z) + (rand() - 0.5) * 0.35,
        len = 9 + rand() * 6,
        dx = Math.sin(ry),
        dz = Math.cos(ry);
      if (!clearSeg(px - dx * len * 0.5, z - dz * len * 0.5, px + dx * len * 0.5, z + dz * len * 0.5, 0.9))
        continue;
      createRail(parent, px, z, ry, len, chunk);
      break;
    }
  }
  if (rand() < 0.2) {
    for (let tries = 0; tries < 4; tries++) {
      const z = freeZ(11, 6, 33);
      if (z == null) break;
      const side = rand() < 0.5 ? -1 : 1,
        off = side * hw(z) * (0.48 + rand() * 0.18),
        px = cx(z) + off,
        ry = rampDir(z) + (rand() - 0.5) * 0.3,
        fx = Math.cos(ry),
        fz = -Math.sin(ry);
      if (!clearSeg(px, z, px + fx * 2.6, z + fz * 2.6, 2)) continue;
      createQuarter(parent, px, z, ry, chunk);
      break;
    }
  }
}

// ——— al descargar un tramo se borran sus piezas del registro ———
export function dropPark(chunk) {
  for (let i = rails.length; i--; ) if (rails[i].chunk === chunk) rails.splice(i, 1);
  for (let i = quarters.length; i--; ) if (quarters[i].chunk === chunk) quarters.splice(i, 1);
}
