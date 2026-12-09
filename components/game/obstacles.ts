// @ts-nocheck
// Obstáculos estáticos por chunk (árboles, rocas, cabañas, barandillas...).
// La fauna los consulta para no atravesarlos; al descargar el chunk se borran.

type Obstacle = { x: number; z: number; r: number };

const byChunk = new Map<number, Obstacle[]>();

export function addObstacle(chunk: number, x: number, z: number, r: number) {
  if (chunk == null || chunk < 0) return;
  let list = byChunk.get(chunk);
  if (!list) {
    list = [];
    byChunk.set(chunk, list);
  }
  list.push({ x, z, r });
}

export function clearObstacles(chunk: number) {
  byChunk.delete(chunk);
}

// círculo contra círculo; rad es el radio del animal que consulta
export function hitsObstacle(x: number, z: number, rad = 0.6) {
  for (const list of byChunk.values()) {
    for (let i = 0; i < list.length; i++) {
      const o = list[i],
        dx = x - o.x,
        dz = z - o.z,
        rr = o.r + rad;
      if (dx * dx + dz * dz < rr * rr) return true;
    }
  }
  return false;
}
