// @ts-nocheck
import * as T from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

// Pack: Kenney Nature Kit (CC0) — modelos ligeros servidos desde /public/models/nature
export type NatureTemplate = { root: T.Object3D; h: number; r: number; baseY: number };

const TREES = [
  'tree_pineDefaultA',
  'tree_pineDefaultB',
  'tree_pineTallA',
  'tree_pineTallB',
  'tree_default',
];
const BUSHES = ['plant_bush', 'plant_bushDetailed', 'plant_bushLarge'];
// rocas low poly del mismo pack: grandes, pequeñas y variantes para el borde
const ROCKS = [
  'rock_largeA',
  'rock_largeB',
  'rock_largeC',
  'rock_largeD',
  'rock_largeE',
  'rock_largeF',
  'rock_smallA',
  'rock_smallB',
  'rock_smallC',
  'rock_smallD',
  'rock_smallE',
  'rock_smallF',
];

export const pineModels: NatureTemplate[] = [];
export const bushModels: NatureTemplate[] = [];
export const rockModels: NatureTemplate[] = [];

const LEAF = [0x2f4a38, 0x36543d, 0x3d5e42, 0x2a4433, 0x41613f];
const BUSH = [0x3f5f45, 0x4a6b4b, 0x35503e, 0x56744d];
const BARK = [0x4f382e, 0x5a4033, 0x45312a];
const ROCK = [0x6d6690, 0x625b86, 0x78719c, 0x5a537e];
// la capita superior de las rocas del pack se pinta como nieve/hielo
const ICE = [0xdde7fa, 0xd3e0f7, 0xe6eefc, 0xc9d8f2];

const pick = (list: number[]) => new T.Color(list[(Math.random() * list.length) | 0]);
const loader = new GLTFLoader();
let started = false;
const waiting: (() => void)[] = [];

function template(scene: T.Object3D, kind: 'plant' | 'rock' = 'plant'): NatureTemplate {
  const box = new T.Box3().setFromObject(scene),
    size = box.getSize(new T.Vector3());
  // el pivote del pack ya está en la base; lo aseguramos igualmente
  scene.position.y -= box.min.y;
  // un tono por modelo para que no queden todos idénticos
  let leaf: T.Color | null = null,
    bush: T.Color | null = null,
    bark: T.Color | null = null,
    stone: T.Color | null = null,
    frost: T.Color | null = null;
  scene.traverse((o: any) => {
    if (!o.isMesh) return;
    const old = o.material,
      name = old?.name || '';
    // el pack original es turquesa: lo repintamos con tonos del mundo
    let color;
    if (kind === 'rock') {
      // cuerpo de la roca en pizarra y la capa superior como hielo/nieve
      if (/grass|leaf/i.test(name)) color = frost ??= pick(ICE);
      else color = stone ??= pick(ROCK);
    } else if (/grass|bush|plant/i.test(name)) color = bush ??= pick(BUSH);
    else if (/leaf/i.test(name)) color = leaf ??= pick(LEAF);
    else if (/wood|bark|trunk/i.test(name)) color = bark ??= pick(BARK);
    else color = old?.color ? old.color.clone() : new T.Color(0xffffff);
    // el pack viene "unlit": lo pasamos a Lambert para que reciba luz y proyecte sombra
    o.material = new T.MeshLambertMaterial({
      color: color.clone(),
      side: old?.side ?? T.FrontSide,
    });
    o.castShadow = o.receiveShadow = true;
  });
  return {
    root: scene,
    h: size.y || 1,
    // radio máximo desde el origen en horizontal: sirve para no invadir el río
    r:
      Math.max(-box.min.x, box.max.x, -box.min.z, box.max.z) || 0.5,
    // corrección del pivote para que la base quede en el nivel del suelo
    baseY: scene.position.y,
  };
}

function load(file: string, list: NatureTemplate[], kind: 'plant' | 'rock' = 'plant') {
  return new Promise<void>((done) => {
    loader.load(
      `/models/nature/${file}.glb`,
      (g) => {
        list.push(template(g.scene, kind));
        done();
      },
      undefined,
      () => done(),
    );
  });
}

export function loadNature(ready: () => void) {
  if (pineModels.length) {
    ready();
    return;
  }
  waiting.push(ready);
  if (started) return;
  started = true;
  Promise.all([
    ...TREES.map((f) => load(f, pineModels)),
    ...BUSHES.map((f) => load(f, bushModels)),
    ...ROCKS.map((f) => load(f, rockModels, 'rock')),
  ]).then(() => waiting.splice(0).forEach((f) => f()));
}
