// @ts-nocheck
import * as T from 'three';
import fontJson from './helvetiker_bold.typeface.json';
import { scene, cx } from './core';

export const lettersTotal = 4;
let found = 0;
export const getLettersFound = () => found;
// qué letras concretas se han recogido, para pintarlas en el HUD
export const getLettersFlags = () => letters.map((l) => l.found);

const font = new T.FontLoader().parse(fontJson);

const letterMat = new T.MeshStandardMaterial({
  color: 0xffd6e2,
  roughness: 0.24,
  metalness: 0.18,
  emissive: 0x3a0816,
  emissiveIntensity: 0.7,
});

function glowTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const x = c.getContext('2d');
  const g = x.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.32, 'rgba(255,170,200,0.7)');
  g.addColorStop(1, 'rgba(255,110,160,0)');
  x.fillStyle = g;
  x.fillRect(0, 0, 64, 64);
  return new T.CanvasTexture(c);
}
const glowMat = new T.SpriteMaterial({
  map: glowTexture(),
  color: 0xffa8c6,
  transparent: true,
  opacity: 0.55,
  depthWrite: false,
  blending: T.AdditiveBlending,
});

const letters = [];
const WORD = ['B', 'E', 'S', 'O'];
const ZS = [-85, -340, -520, -700];
const XS = [0.8, -0.9, 0.7, -0.8];
let built = false;
// las letras se crean solo cuando el mundo del río está activo: la Plaza no
// carga geometría ni texturas que no le pertenecen
function buildLetters() {
  if (built) return;
  built = true;
  for (let i = 0; i < WORD.length; i++) {
    const z = ZS[i];
    const geo = new T.TextGeometry(WORD[i], {
      font,
      size: 1.25,
      height: 0.32,
      curveSegments: 10,
      bevelEnabled: true,
      bevelThickness: 0.035,
      bevelSize: 0.035,
      bevelSegments: 3,
    });
    geo.center();
    const g = new T.Group();
    const mesh = new T.Mesh(geo, letterMat);
    mesh.castShadow = true;
    const halo = new T.Sprite(glowMat);
    halo.scale.setScalar(2.7);
    halo.position.z = -0.42;
    g.add(mesh, halo);
    g.rotation.x = -0.1;
    g.position.set(cx(z) + XS[i], 2.5, z);
    scene.add(g);
    letters.push({ g, ph: i * 1.1, found: false, letter: WORD[i] });
  }
}

export function setLettersVisible(visible: boolean) {
  if (visible) buildLetters();
  for (const l of letters) l.g.visible = !!visible && !l.found;
}

export function collectLetter(x, z) {
  for (const l of letters) {
    if (l.found) continue;
    if (Math.hypot(l.g.position.x - x, l.g.position.z - z) < 4.4) {
      l.found = true;
      l.g.visible = false;
      found++;
      return {
        x: l.g.position.x,
        z: l.g.position.z,
        n: found,
        total: lettersTotal,
        letter: l.letter,
        word: WORD.slice(0, found).join(''),
      };
    }
  }
  return null;
}

export function updateLetters(t) {
  for (const l of letters) {
    if (l.found) continue;
    l.g.position.y = 2.5 + Math.sin(t * 1.5 + l.ph) * 0.2;
    l.g.rotation.y = Math.sin(t * 0.8 + l.ph) * 0.35;
    l.g.scale.setScalar(1 + Math.sin(t * 2 + l.ph) * 0.02);
  }
}
