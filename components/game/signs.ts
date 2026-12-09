// @ts-nocheck
import * as T from 'three';
import { scene, cx, hw, mat } from './core';
import { islands } from './world';

const wood = mat(0x5a3a33);
const woodL = mat(0x7a5145);
const trim = mat(0x3b2626);
const snowM = mat(0xe9e2fa);
const rockM = mat(0x6d6690, { flatShading: true });
const pineM = mat(0x2c4a44);
const bulbM = new T.MeshBasicMaterial({ color: 0xffc98a });

function warmTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const x = c.getContext('2d');
  const g = x.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.3, 'rgba(255,190,120,0.7)');
  g.addColorStop(1, 'rgba(255,150,80,0)');
  x.fillStyle = g;
  x.fillRect(0, 0, 64, 64);
  return new T.CanvasTexture(c);
}
const glowMat = new T.SpriteMaterial({
  map: warmTexture(),
  color: 0xffb066,
  transparent: true,
  opacity: 0.62,
  depthWrite: false,
  blending: T.AdditiveBlending,
});

// ——— botón "VER" semi 3D, rosa y palpitante (bajo cada cartel) ———
function verTexture() {
  const c = document.createElement('canvas');
  c.width = 320;
  c.height = 112;
  const x = c.getContext('2d');
  const r = 44;
  x.beginPath();
  x.moveTo(r, 4);
  x.arcTo(316, 4, 316, 108, r);
  x.arcTo(316, 108, 4, 108, r);
  x.arcTo(4, 108, 4, 4, r);
  x.arcTo(4, 4, 316, 4, r);
  x.closePath();
  x.fillStyle = 'rgba(74,24,54,0.92)';
  x.fill();
  x.lineWidth = 7;
  x.strokeStyle = 'rgba(255,150,205,0.95)';
  x.stroke();
  x.shadowColor = 'rgba(255,120,190,0.95)';
  x.shadowBlur = 22;
  x.fillStyle = '#ffd9ec';
  x.font = '600 50px Georgia, serif';
  x.textAlign = 'center';
  x.textBaseline = 'middle';
  x.fillText('VER', 160, 58);
  const t = new T.CanvasTexture(c);
  t.anisotropy = 4;
  return t;
}
function pinkGlowTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const x = c.getContext('2d');
  const g = x.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.3, 'rgba(255,140,200,0.75)');
  g.addColorStop(1, 'rgba(255,90,170,0)');
  x.fillStyle = g;
  x.fillRect(0, 0, 64, 64);
  return new T.CanvasTexture(c);
}
const verMat = new T.MeshBasicMaterial({
  map: verTexture(),
  transparent: true,
  depthWrite: false,
});
const verGeo = new T.PlaneGeometry(1.25, 0.44);
const verGlowBase = new T.SpriteMaterial({
  map: pinkGlowTexture(),
  color: 0xff9ec7,
  transparent: true,
  opacity: 0.55,
  depthWrite: false,
  blending: T.AdditiveBlending,
});
// meshes del botón que el juego usa para el raycast del clic
export const photoButtons: any[] = [];
const verPulses: any[] = [];
// en pantallas táctiles el botón VER (y su placa) se amplía para el dedo
const TOUCH_BTN_SCALE =
  typeof window !== 'undefined' && window.matchMedia('(pointer: coarse)').matches ? 1.35 : 1;

// latido del botón: escala y brillo, para que se note que se puede pulsar
export function updatePhotoButtons(t: number) {
  for (let i = 0; i < verPulses.length; i++) {
    const p = verPulses[i];
    const k = Math.sin(t * 3 + i * 0.7);
    p.group.scale.setScalar((1 + 0.06 * k) * TOUCH_BTN_SCALE);
    if (p.glow && p.glow.material) p.glow.material.opacity = 0.4 + 0.3 * (k * 0.5 + 0.5);
  }
}

function addPine(parent, x, z) {
  for (let i = 0; i < 3; i++) {
    const cone = new T.Mesh(new T.ConeGeometry(0.45 * (1 - i * 0.18), 0.8, 7), pineM);
    cone.position.set(x, 0.35 + i * 0.35, z);
    cone.castShadow = true;
    parent.add(cone);
  }
  const cap = new T.Mesh(new T.ConeGeometry(0.18, 0.45, 7), snowM);
  cap.position.set(x, 1.25, z);
  parent.add(cap);
}

function buildSign(photoUrl, x, z, baseY, angle, islet, tree = true) {
  const g = new T.Group();
  const postGeo = new T.BoxGeometry(0.16, 3.1, 0.16);
  for (const s of [-1, 1]) {
    const post = new T.Mesh(postGeo, wood);
    post.position.set(s * 0.72, 1.55, -0.12);
    post.castShadow = post.receiveShadow = true;
    g.add(post);
  }

  const board = new T.Mesh(new T.BoxGeometry(1.9, 2.45, 0.16), woodL);
  board.position.set(0, 1.8, 0.02);
  board.castShadow = board.receiveShadow = true;
  g.add(board);

  const photoMat = new T.MeshBasicMaterial({ color: 0x181818 });
  const photo = new T.Mesh(new T.PlaneGeometry(1.65, 2.2), photoMat);
  photo.position.set(0, 1.8, 0.115);
  g.add(photo);
  new T.TextureLoader().load(photoUrl, (tex) => {
    tex.anisotropy = 4;
    photoMat.map = tex;
    photoMat.color.set(0xffffff);
    photoMat.needsUpdate = true;
    // respeta la proporción real de cada foto (vertical u horizontal) sin deformarla
    const aspect = tex.image.width / tex.image.height;
    const maxW = 1.65,
      maxH = 2.2;
    let w = maxW,
      h = w / aspect;
    if (h > maxH) {
      h = maxH;
      w = h * aspect;
    }
    photo.geometry.dispose();
    photo.geometry = new T.PlaneGeometry(w, h);
  });

  for (const [w, h, px, py] of [
    [1.95, 0.07, 0, 2.96],
    [1.95, 0.07, 0, 0.64],
    [0.07, 2.35, 0.88, 1.8],
    [0.07, 2.35, -0.88, 1.8],
  ]) {
    const bar = new T.Mesh(new T.BoxGeometry(w, h, 0.06), trim);
    bar.position.set(px, py, 0.12);
    g.add(bar);
  }

  const cap = new T.Mesh(new T.BoxGeometry(2.0, 0.1, 0.3), snowM);
  cap.position.set(0, 3.08, 0.06);
  cap.castShadow = cap.receiveShadow = true;
  g.add(cap);

  const lantern = new T.Mesh(new T.BoxGeometry(0.18, 0.26, 0.18), trim);
  lantern.position.set(0, 3.26, 0.12);
  g.add(lantern);
  const bulb = new T.Mesh(new T.SphereGeometry(0.085, 8, 6), bulbM);
  bulb.position.set(0, 3.26, 0.23);
  g.add(bulb);
  const halo = new T.Sprite(glowMat);
  halo.scale.setScalar(2.1);
  halo.position.set(0, 3.26, 0.32);
  g.add(halo);

  const foot = new T.Mesh(new T.BoxGeometry(1.9, 0.12, 0.32), wood);
  foot.position.set(0, 0.06, 0.02);
  foot.castShadow = true;
  g.add(foot);

  // botón "VER" más grande, hacia abajo, rosa y palpitante (no tapa la foto)
  const btnGroup = new T.Group();
  btnGroup.position.set(0, 0.35, 0);
  g.add(btnGroup);
  const btnBack = new T.Mesh(new T.BoxGeometry(1.31, 0.48, 0.08), trim);
  btnBack.position.set(0, 0, 0.26);
  btnBack.castShadow = true;
  btnGroup.add(btnBack);
  const btnGlow = new T.Sprite(verGlowBase.clone());
  btnGlow.scale.set(2.4, 1.5, 1);
  btnGlow.position.set(0, 0, 0.3);
  btnGroup.add(btnGlow);
  const btn = new T.Mesh(verGeo, verMat);
  btn.position.set(0, 0, 0.32);
  btnGroup.add(btn);
  verPulses.push({ group: btnGroup, glow: btnGlow });

  if (islet) {
    const mound = new T.Mesh(new T.SphereGeometry(1, 14, 10), snowM);
    mound.position.set(x, -0.24, z);
    mound.scale.set(2.1, 0.92, 1.8);
    mound.castShadow = mound.receiveShadow = true;
    scene.add(mound);
    for (const [dx, dz, r] of [
      [-1.25, 0.4, 0.5],
      [1.2, -0.45, 0.4],
    ]) {
      const rock = new T.Mesh(new T.DodecahedronGeometry(1, 0), rockM);
      rock.position.set(x + dx, 0.38, z + dz);
      rock.scale.set(r, r * 0.8, r);
      rock.castShadow = rock.receiveShadow = true;
      scene.add(rock);
    }
    if (tree) addPine(g, -1.1, -0.5);
    islands.push({ x, z, r: 1.9, i: 1e9 });
  }

  g.position.set(x, baseY, z);
  g.rotation.y = angle;
  scene.add(g);
  // datos de la "vista de foto" para la cinemática al pulsar VER
  g.updateMatrixWorld(true);
  const viewTarget = g.localToWorld(new T.Vector3(0, 1.8, 0.3));
  const viewCam = g.localToWorld(new T.Vector3(0, 1.8, 5.4));
  btn.userData.view = { target: viewTarget, camPos: viewCam, x, z };
  photoButtons.push(btn);
}

const LAYOUT = [
  // la primera foto va sobre un islote dentro del río, sin árbol que la tape
  { z: -70, side: -1, islet: true, tree: false, photo: '/images/signs/cartel-2.jpg' },
  { z: -150, side: -1, islet: true, photo: '/images/IMG_20261007_191759_1.jpg' },
  { z: -245, side: 1, islet: true, photo: '/images/IMG_20261010_114310_1.jpg' },
  { z: -340, side: 1, islet: true, photo: '/images/signs/cartel-3.jpg' },
  { z: -435, side: -1, islet: true, photo: '/images/IMG_20261114_114244_1.jpg' },
  { z: -520, side: -1, islet: true, photo: '/images/signs/cartel-4.jpg' },
  { z: -590, side: 1, islet: true, photo: '/images/IMG_20261114_151412.jpg' },
  { z: -700, side: 1, islet: true, photo: '/images/signs/cartel-5.jpg' },
  { z: -775, side: -1, islet: true, photo: '/images/IMG_20261114_173027.jpg' },
  { z: -825, side: 1, islet: true, photo: '/images/IMG_20261121_115949.jpg' },
];

for (const s of LAYOUT) {
  const x = s.islet
    ? cx(s.z) + s.side * hw(s.z) * 0.45
    : cx(s.z) + s.side * (hw(s.z) + 0.6);
  const baseY = s.islet ? 0.66 : 0.72;
  const angle = Math.atan2(cx(s.z) - x, s.islet ? 14 : 20);
  buildSign(s.photo, x, s.z, baseY, angle, s.islet, s.tree !== false);
}
