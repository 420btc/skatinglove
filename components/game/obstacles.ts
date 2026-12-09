// @ts-nocheck
// Obstáculos estáticos por chunk (árboles, rocas, cabañas, barandillas...).
// La fauna los consulta para no atravesarlos; al descargar el chunk se borran.

type Obstacle = { x: number; z: number; r: number; soft?: boolean };

const byChunk = new Map<number, Obstacle[]>();

// soft = se puede atravesar (arbustos marrones); el resto es físico
export function addObstacle(chunk: number, x: number, z: number, r: number, soft = false) {
  if (chunk == null || chunk < 0) return;
  let list = byChunk.get(chunk);
  if (!list) {
    list = [];
    byChunk.set(chunk, list);
  }
  list.push({ x, z, r, soft });
}

export function clearObstacles(chunk: number) {
  byChunk.delete(chunk);
}

// círculo contra círculo; rad es el radio del animal que consulta.
// ignoreSoft lo usan los animales que pueden cruzar los arbustos blandos.
export function hitsObstacle(x: number, z: number, rad = 0.6, ignoreSoft = false) {
  for (const list of byChunk.values()) {
    for (let i = 0; i < list.length; i++) {
      const o = list[i];
      if (ignoreSoft && o.soft) continue;
      const dx = x - o.x,
        dz = z - o.z,
        rr = o.r + rad;
      if (dx * dx + dz * dz < rr * rr) return true;
    }
  }
  return false;
}
