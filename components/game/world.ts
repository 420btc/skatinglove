// @ts-nocheck
import * as T from 'three';
import { R, rnd, L, scene, mat, mesh, cx, hw } from './core';
import { iceMat, plane, iceLayers } from './ice';
import { GOAL } from './journey';
import { pineModels, bushModels, rockModels, loadNature } from './vegetation';
import { biomeAtZ } from './endless';
import { planStory, planEndless, buildStory, islandCabin } from './props';
import { buildEndlessPark, dropPark } from './skatepark';
import { addObstacle, clearObstacles } from './obstacles';
import { clearLamps } from './light';

// islotes fijos con cabaña y pinos en el cauce (metros 250, 600 y 800)
const STORY_ISLANDS = [
  { z: -250, off: -0.42 },
  { z: -600, off: -0.38 },
  { z: -800, off: 0.08 },
];

// el modo infinito puede variar densidades por bioma sin afectar al recorrido normal
let endlessWorld = false;
export function setEndlessWorld(enabled) {
  endlessWorld = enabled;
}

const wind = { value: 0 };
const reedMat = mat(0xd58f5e, { side: T.DoubleSide });
reedMat.onBeforeCompile = (s) => {
  s.uniforms.t = wind;
  s.vertexShader =
    'uniform float t;\n' +
    s.vertexShader.replace(
      '#include <begin_vertex>',
      '#include <begin_vertex>\ntransformed.x+=sin(t*1.7+instanceMatrix[3].x*.6+instanceMatrix[3].z*.4)*.16*position.y*position.y;',
    );
};
const blade = new T.ConeGeometry(0.06, 1.5, 3, 3);
blade.translate(0, 0.75, 0);
const cone = new T.ConeGeometry(1, 1.4, 11),
  twig = new T.CylinderGeometry(0.03, 0.09, 1, 5);
twig.translate(0, 0.5, 0);
const rock = new T.DodecahedronGeometry(1, 0);
const crystal = new T.ConeGeometry(0.16, 1.8, 5);
const crystalM = mat(0x9fe3ff, { transparent: true, opacity: 0.6 });
const pineM = [mat(0x28443f, { flatShading: true }), mat(0x3b5145, { flatShading: true })],
  snowM = mat(0xe9e2fa),
  barkM = mat(0x70343f),
  redM = mat(0xa23a56),
  rockM = mat(0x6d6690, { flatShading: true });
function pine(p, x, z, y0 = 0) {
  // modelos del pack (Kenney Nature Kit); si aún no han cargado, pino procedural
  if (pineModels.length) {
    const t = pineModels[(R() * pineModels.length) | 0],
      h = rnd(3.8, 6.6),
      o = t.root.clone();
    o.position.set(x, y0, z);
    o.scale.setScalar(h / t.h);
    o.rotation.y = R() * TAU;
    p.add(o);
    return;
  }
  const s = rnd(1, 2),
    m = pineM[(R() * 2) | 0];
  for (let i = 0; i < 4; i++) {
    const k = s * (1 - i * 0.2),
      y = y0 + 1 + i * s * 0.6;
    mesh(cone, m, p, x, y, z, k, k).rotation.y = R() * 7;
    mesh(cone, snowM, p, x, y + k * 0.5, z, k * 0.32, k * 0.3);
  }
}
function bush(p, x, y, z, h, m) {
  if (bushModels.length) {
    const t = bushModels[(R() * bushModels.length) | 0],
      o = t.root.clone();
    o.position.set(x, y, z);
    o.scale.setScalar((h * 1.15) / t.h);
    o.rotation.y = R() * 7;
    p.add(o);
    return;
  }
  function br(par, len, d) {
    const o = mesh(twig, m, par, 0, 0, 0);
    o.scale.set(1, len, 1);
    const j = new T.Group();
    j.position.y = len;
    par.add(j);
    if (d)
      for (const s of [-1, 1]) {
        const k = new T.Group();
        k.rotation.set(rnd(-0.5, 0.5), R() * 3, s * rnd(0.4, 0.9));
        j.add(k);
        br(k, len * 0.72, d - 1);
      }
  }
  const r = new T.Group();
  r.position.set(x, y, z);
  p.add(r);
  br(r, h, 3);
}

const chunks = new Map(),
  islands = [],
  TAU = Math.PI * 2;
const disc = new T.CylinderGeometry(0.8, 1, 1, 24);
// roca clásica del mundo: dodecaedro de pizarra con su capa de nieve/hielo
function iceRock(p, x, z, h) {
  const r = h * 0.55,
    // la nieve de la orilla está a 0.7: la roca asoma por encima y queda asentada
    y = 0.7 + r * 0.3;
  mesh(rock, rockM, p, x, y, z, r);
  mesh(rock, snowM, p, x, y + r * 0.5, z, r * 0.75, r * 0.4, r * 0.75);
}
// roca suelta: se combinan las low poly del pack con las de hielo de siempre
function rockPiece(p, x, z, h) {
  if (rockModels.length && R() < 0.5) {
    const t = rockModels[(R() * rockModels.length) | 0],
      o = t.root.clone(),
      sc = h / t.h,
      sy = sc * rnd(0.78, 1.02);
    o.position.set(x, 0.7 - rnd(0.01, 0.05) + t.baseY * sy, z);
    o.scale.set(sc, sy, sc);
    o.rotation.y = R() * TAU;
    p.add(o);
    return;
  }
  iceRock(p, x, z, h);
}
// grupo de rocas del borde: piezas distintas, hundidas y giradas, siempre en
// tierra firme (el conjunto se separa del hielo por su propio tamaño)
function shoreRocks(p, z, s) {
  const shore = cx(z) + s * hw(z),
    n = 2 + ((R() * 2) | 0),
    parts = [];
  let ext = 0.4;
  for (let i = 0; i < n; i++) {
    const ox = rnd(-0.75, 0.75),
      oz = rnd(-0.95, 0.95);
    if (rockModels.length && R() < 0.6) {
      const t = rockModels[(R() * rockModels.length) | 0],
        h = i === 0 ? rnd(0.5, 1.3) : rnd(0.3, 0.85),
        sc = h / t.h;
      parts.push({
        glb: t,
        sc,
        ox,
        oz,
        yaw: R() * TAU,
        flat: rnd(0.72, 1),
        sink: rnd(0.02, 0.16),
      });
      ext = Math.max(ext, Math.hypot(ox, oz) + t.r * sc);
    } else {
      const r = rnd(0.2, 0.55);
      parts.push({ r, ox, oz, yaw: R() * TAU });
      ext = Math.max(ext, Math.hypot(ox, oz) + r);
    }
  }
  const base = shore + s * (ext + rnd(0.2, 0.8));
  // base de nieve pisada que asienta el conjunto en la orilla (nivel 0.7)
  mesh(disc, snowM, p, base, 0.81, z, ext * 0.95, 0.22, ext * 0.95);
  for (const q of parts) {
    if (q.glb) {
      const o = q.glb.root.clone(),
        sy = q.sc * q.flat;
      o.position.set(base + q.ox, 0.7 - q.sink + q.glb.baseY * sy, z + q.oz);
      o.scale.set(q.sc, sy, q.sc);
      o.rotation.y = q.yaw;
      p.add(o);
    } else {
      // roca de hielo de siempre, aplastada y medio hundida en la nieve
      iceRock(p, base + q.ox, z + q.oz, q.r / 0.55);
    }
  }
}
function makeChunk(i) {
  clearObstacles(i);
  const G = new T.Group(),
    z0 = i * L,
    mid = z0 + L / 2;
  const biome = endlessWorld ? biomeAtZ(mid) : null;
  // decorado: en la historia cabañas, faroles y arcos; en el infinito una versión más ligera
  const decor = endlessWorld
    ? planEndless(z0)
    : mid > -GOAL + 70 && mid < -14
      ? planStory(z0)
      : null;
  const ice = new T.Mesh(plane, iceMat);
  ice.rotation.x = -Math.PI / 2;
  ice.position.set(0, 0, mid);
  ice.receiveShadow = true;
  ice.renderOrder = 1;
  G.add(ice);
  for (const l of iceLayers) {
    const lm = new T.Mesh(plane, l.mat);
    lm.rotation.x = -Math.PI / 2;
    lm.position.set(0, l.y, mid);
    lm.renderOrder = 0;
    G.add(lm);
  }
  const geos = [];
  for (const side of [-1, 1]) {
    const top = [],
      wall = [];
    // el lado derecho necesita el orden inverso: si no, la cara superior queda
    // mirando hacia abajo y la nieve se ve oscura por la iluminación invertida
    const flip = side > 0;
    for (let k = 0; k < 20; k++) {
      const f = (n) => {
        const z = z0 + n * 2;
        return [cx(z) + side * (hw(z) + Math.sin(z * 1.3) * 0.4), z];
      };
      const [a, za] = f(k),
        [b, zb] = f(k + 1),
        far = side * 100;
      if (flip) {
        top.push(b, 0.7, zb, far, 0.7, za, a, 0.7, za, far, 0.7, zb, far, 0.7, za, b, 0.7, zb);
        wall.push(b, 0, zb, a, 0.7, za, a, 0, za, b, 0.7, zb, a, 0.7, za, b, 0, zb);
      } else {
        top.push(a, 0.7, za, far, 0.7, za, b, 0.7, zb, b, 0.7, zb, far, 0.7, za, far, 0.7, zb);
        wall.push(a, 0, za, a, 0.7, za, b, 0, zb, b, 0, zb, a, 0.7, za, b, 0.7, zb);
      }
    }
    for (const [v, col, up] of [
      [top, 0xe9effc, 1],
      [wall, 0xa8bce4, 0],
    ]) {
      const q = new T.BufferGeometry();
      q.setAttribute('position', new T.Float32BufferAttribute(v, 3));
      q.computeVertexNormals();
      if (up) {
        // nieve: normal siempre hacia arriba y vetas suaves para que no se vea plana
        const n = q.attributes.normal;
        for (let k = 0; k < n.count; k++) n.setXYZ(k, 0, 1, 0);
        const pos = q.attributes.position,
          colors = [];
        for (let k = 0; k < pos.count; k++) {
          const wx = pos.getX(k),
            wz = pos.getZ(k);
          const t =
            0.94 +
            0.04 * Math.sin(wx * 0.7 + wz * 0.3) +
            0.02 * Math.sin(wx * 2.1 - wz * 0.9);
          colors.push(t, t, Math.min(1, t * 1.015));
        }
        q.setAttribute('color', new T.Float32BufferAttribute(colors, 3));
      }
      geos.push(q);
      const m = new T.Mesh(
        q,
        mat(col, { side: T.DoubleSide, vertexColors: !!up }),
      );
      m.receiveShadow = true;
      G.add(m);
    }
  }
  const reeds = new T.InstancedMesh(blade, reedMat, 1200),
    d = new T.Object3D();
  let n = 0;
  const reedTufts = biome ? Math.min(8, Math.max(2, Math.round(7 * biome.reed))) : 7;
  for (let k = 0; k < reedTufts; k++) {
    const z = z0 + rnd(2, 38),
      s = R() < 0.5 ? -1 : 1,
      // siempre sobre la orilla: el centro queda lejos del borde para que
      // ninguna brizna (ni con la inclinación o el viento) llegue al hielo
      px = cx(z) + s * (hw(z) + 4);
    for (let j = 0; j < ((900 / 7) | 0); j++) {
      const a = R() * 7,
        r = Math.sqrt(R()) * 2.4;
      d.position.set(px + Math.cos(a) * r, 0.7, z + Math.sin(a) * r);
      d.rotation.set(rnd(-0.3, 0.3), R() * 7, rnd(-0.3, 0.3));
      d.scale.set(1, rnd(0.5, 1.4), 1);
      d.updateMatrix();
      reeds.setMatrixAt(n++, d.matrix);
    }
  }
  reeds.castShadow = true;
  reeds.frustumCulled = false;
  G.add(reeds);
  // manojos de juncos marrones repartidos por los lados del árbol, con
  // posición, número de briznas y tamaño distintos en cada islote
  function tuft(tx, tz) {
    const clumps = 2 + ((R() * 2) | 0);
    for (let c = 0; c < clumps; c++) {
      const ang = R() * 7,
        off = rnd(0.35, 0.7),
        ux = tx + Math.cos(ang) * off,
        uz = tz + Math.sin(ang) * off,
        count = 3 + ((R() * 4) | 0);
      for (let j = 0; j < count; j++) {
        const a = R() * 7,
          rr = Math.sqrt(R()) * rnd(0.14, 0.26);
        d.position.set(ux + Math.cos(a) * rr, 0.6, uz + Math.sin(a) * rr);
        d.rotation.set(rnd(-0.2, 0.2), R() * 7, rnd(-0.2, 0.2));
        d.scale.set(0.8, rnd(0.35, 0.85), 0.8);
        d.updateMatrix();
        reeds.setMatrixAt(n++, d.matrix);
      }
    }
  }
  const pineCount = biome ? Math.max(2, Math.round(22 * biome.tree)) : 22;
  for (let k = 0; k < pineCount; k++) {
    const z = z0 + R() * L,
      s = R() < 0.5 ? -1 : 1;
    // deja libre el hueco de las cabañas y de los postes del arco de luces
    if (decor && decor.cabins.some((c) => c.s === s && Math.abs(c.z - z) < 4.6)) continue;
    if (decor && decor.arch != null && Math.abs(decor.arch - z) < 2) continue;
    // deja libre el hueco de las farolas (luz nocturna del infinito)
    if (decor && decor.lamps.some((l) => l.s === s && Math.abs(l.z - z) < 1.8)) continue;
    const px = cx(z) + s * (hw(z) + rnd(2.5, 18));
    pine(G, px, z);
    addObstacle(i, px, z, 0.8);
  }
  const bushCount = biome ? Math.max(1, Math.round(7 * biome.bush)) : 7;
  for (let k = 0; k < bushCount; k++) {
    const z = z0 + R() * L,
      s = R() < 0.5 ? -1 : 1;
    const px = cx(z) + s * (hw(z) + rnd(2, 4.2));
    const bm = k % 2 ? redM : barkM;
    bush(G, px, 0.7, z, rnd(0.6, 1.4), bm);
    // los arbustos marrones son blandos: la perra puede cruzarlos
    addObstacle(i, px, z, 0.55, bm === barkM);
  }
  const rockCount = biome ? Math.max(2, Math.round(16 * biome.rock)) : 16;
  for (let k = 0; k < rockCount; k++) {
    const z = z0 + R() * L,
      s = R() < 0.5 ? -1 : 1;
    // deja libre el hueco de las cabañas, como los pinos
    if (decor && decor.cabins.some((c) => c.s === s && Math.abs(c.z - z) < 4.6)) continue;
    // tierra firme y con margen: ninguna roca llega al filo del río
    const px = cx(z) + s * (hw(z) + rnd(3.5, 14));
    rockPiece(G, px, z, rnd(0.35, 1.15));
    addObstacle(i, px, z, 0.9);
  }
  // rocas de siempre junto a la orilla: a 1–2 m del filo, con toda la base en tierra
  const shoreRockCount = biome ? Math.max(3, Math.round(10 * biome.rock)) : 10;
  for (let k = 0; k < shoreRockCount; k++) {
    const z = z0 + R() * L,
      s = R() < 0.5 ? -1 : 1;
    if (decor && decor.cabins.some((c) => c.s === s && Math.abs(c.z - z) < 4.6)) continue;
    const h = rnd(0.3, 0.9),
      r = h * 0.55;
    const px = cx(z) + s * (hw(z) + r + rnd(1, 2.2));
    iceRock(G, px, z, h);
    addObstacle(i, px, z, r + 0.3);
  }
  // algunos conjuntos al borde: piezas nuevas y variadas, no copias de las de tierra
  for (const side of [-1, 1]) {
    const z = z0 + rnd(3, L - 3);
    if (decor && decor.cabins.some((c) => c.s === side && Math.abs(c.z - z) < 4.6)) continue;
    const chance = Math.min(0.9, 0.35 + (biome ? biome.rock * 0.25 : 0.25));
    if (R() < chance) {
      shoreRocks(G, z, side);
      addObstacle(i, cx(z) + side * (hw(z) + 2), z, 1);
    }
  }
  // cristales de hielo en los biomas de aurora y ventisca
  if (biome && biome.crystal > 0) {
    const crystalCount = Math.round(rnd(4, 10) * biome.crystal);
    for (let k = 0; k < crystalCount; k++) {
      const z = z0 + rnd(1, L - 1),
        s = R() < 0.5 ? -1 : 1,
        r = rnd(0.5, 1.3),
        px = cx(z) + s * (hw(z) + rnd(0.8, 4));
      const m = mesh(crystal, crystalM, G, px, 0.7 + 0.9 * r, z, r);
      m.castShadow = false;
      addObstacle(i, px, z, r * 0.6);
    }
  }
  for (const s of [-1, 1]) {
    const z = z0 + (s < 0 ? rnd(8, 15) : rnd(27, 34));
    // la primera foto ya tiene su propio islote dentro del río: sin islote extra
    if (s < 0 && Math.abs(z + 70) < 10) continue;
    // deja libre la llegada al restaurante
    if (Math.abs(z + GOAL) < 70) continue;
    // no siembra islotes sueltos junto a los islotes fijos con cabaña
    if (!endlessWorld && STORY_ISLANDS.some((f) => Math.abs(f.z - z) < 9)) continue;
    const px = cx(z) + s * rnd(hw(z) * 0.62, hw(z) * 0.82),
      r = rnd(1.8, 3.4);
    mesh(disc, snowM, G, px, 0.3, z, r, 0.6, r);
    islands.push({ x: px, z, r: r + 0.3, i });
    for (let j = 0; j < 3; j++) {
      const tx = px + rnd(-0.4, 0.4) * r,
        tz = z + rnd(-0.4, 0.4) * r;
      pine(G, tx, tz);
      tuft(tx, tz);
    }
    bush(G, px + rnd(-0.2, 0.2) * r, 0.6, z, rnd(0.55, 0.9), redM);
  }
  // islote fijo con árboles a la derecha, en pleno río, a la altura del primer cartel
  if (i === -2) {
    const z = -72,
      px = cx(z) + hw(z) * 0.45,
      r = 2.4;
    mesh(disc, snowM, G, px, 0.3, z, r, 0.6, r);
    islands.push({ x: px, z, r: r + 0.3, i });
    for (let j = 0; j < 4; j++) {
      const tx = px + rnd(-0.55, 0.55) * r,
        tz = z + rnd(-0.55, 0.55) * r;
      pine(G, tx, tz);
      tuft(tx, tz);
    }
    bush(G, px + rnd(-0.3, 0.3) * r, 0.6, z + rnd(-0.3, 0.3) * r, rnd(0.6, 0.95), redM);
  }
  // islotes fijos con cabaña y pinos: sin arbustos marrones, solo casa y árboles
  if (!endlessWorld) {
    for (const f of STORY_ISLANDS) {
      if (f.z < z0 || f.z >= z0 + L) continue;
      const r = 5.8,
        px = cx(f.z) + f.off * hw(f.z);
      mesh(disc, snowM, G, px, 0.3, f.z, r, 0.6, r);
      islands.push({ x: px, z: f.z, r: r * 0.8 + 0.3, i });
      islandCabin(G, px, 0.6, f.z, 0);
      for (const [dx, dz] of [
        [-3.5, -2.2],
        [3.4, -2.4],
        [-1.7, -3.9],
        [2.2, -3.9],
      ]) {
        pine(G, px + dx, f.z + dz, 0.6);
      }
    }
  }
  reeds.count = n;
  // cabañas y adornos sobre las orillas, después de la vegetación
  if (decor) buildStory(G, decor, i);
  // barras de grind y quarters del modo infinito (sin pisar los islotes)
  if (endlessWorld) buildEndlessPark(G, z0, i, islands.filter((a) => Math.abs(a.i - i) <= 1));
  scene.add(G);
  chunks.set(i, { G, geos });
}
function dropChunk(i) {
  const c = chunks.get(i);
  dropPark(i);
  clearObstacles(i);
  clearLamps(i);
  scene.remove(c.G);
  c.geos.forEach((q) => q.dispose());
  c.G.traverse((o: any) => o.isInstancedMesh && o.dispose && o.dispose());
  chunks.delete(i);
  for (let k = islands.length; k--; ) if (islands[k].i === i) islands.splice(k, 1);
}

// al terminar la carga, se regeneran los tramos ya creados para cambiar
// los pinos/arbustos procedurales por los modelos del pack
loadNature(() => {
  for (const i of [...chunks.keys()]) {
    dropChunk(i);
    makeChunk(i);
  }
});

export { wind, chunks, islands, TAU, makeChunk, dropChunk };
