// @ts-nocheck
import * as T from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

// Pack: Kenney Nature Kit (CC0) — modelos ligeros servidos desde /public/models/nature
export type NatureTemplate = { root: T.Object3D; h: number };

const TREES = [
  'tree_pineDefaultA',
  'tree_pineDefaultB',
  'tree_pineTallA',
  'tree_pineTallB',
  'tree_default',
];
const BUSHES = ['plant_bush', 'plant_bushDetailed', 'plant_bushLarge'];

export const pineModels: NatureTemplate[] = [];
export const bushModels: NatureTemplate[] = [];

const LEAF = [0x2f4a38, 0x36543d, 0x3d5e42, 0x2a4433, 0x41613f];
const BUSH = [0x3f5f45, 0x4a6b4b, 0x35503e, 0x56744d];
const BARK = [0x4f382e, 0x5a4033, 0x45312a];

const pick = (list: number[]) => new T.Color(list[(Math.random() * list.length) | 0]);
const loader = new GLTFLoader();
let started = false;
const waiting: (() => void)[] = [];

function template(scene: T.Object3D): NatureTemplate {
  const box = new T.Box3().setFromObject(scene),
    size = box.getSize(new T.Vector3());
  // el pivote del pack ya está en la base; lo aseguramos igualmente
  scene.position.y -= box.min.y;
  // un tono por modelo para que no queden todos idénticos
  let leaf: T.Color | null = null,
    bush: T.Color | null = null,
    bark: T.Color | null = null;
  scene.traverse((o: any) => {
    if (!o.isMesh) return;
    const old = o.material,
      name = old?.name || '';
    // el pack original es turquesa: lo repintamos con verdes naturales oscuros
    let color;
    if (/grass|bush|plant/i.test(name)) color = bush ??= pick(BUSH);
    else if (/leaf/i.test(name)) color = leaf ??= pick(LEAF);
    else if (/wood|bark|trunk/i.test(name)) color = bark ??= pick(BARK);
    else color = old?.color ? old.color.clone() : new T.Color(0xffffff);
    // el pack viene "unlit": lo pasamos a Lambert para que reciba luz y proyecte sombra
    o.material = new T.MeshLambertMaterial({
      color: color.clone(),
      side: old?.side ?? T.FrontSide,
      flatShading: true,
    });
    o.castShadow = o.receiveShadow = true;
  });
  return { root: scene, h: size.y || 1 };
}

function load(file: string, list: NatureTemplate[]) {
  return new Promise<void>((done) => {
    loader.load(
      `/models/nature/${file}.glb`,
      (g) => {
        list.push(template(g.scene));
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
  ]).then(() => waiting.splice(0).forEach((f) => f()));
}
