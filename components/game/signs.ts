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
// raíces del decorado (carteles, montículos y rocas) para poder ocultarlo
const signRoots: any[] = [];
let signsBuilt = false;
let signsVisible = true;
// en pantallas táctiles el botón VER (y su placa) se amplía para el dedo
const TOUCH_BTN_SCALE =
  typeof window !== 'undefined' && window.matchMedia('(pointer: coarse)').matches ? 1.35 : 1;

// latido del botón: escala y brillo, para que se note que se puede pulsar
export function updatePhotoButtons(t: number) {
  if (!signsVisible) return;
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

// ——— panel con texto en vez de foto (cartel de la dedicatoria) ———
function wrapSignLines(ctx, text, maxW) {
  const out = [];
  for (const para of text.split('\n')) {
    const words = para.trim().split(/\s+/);
    let line = '',
      lines = [];
    for (const w of words) {
      const test = line ? `${line} ${w}` : w;
      if (line && ctx.measureText(test).width > maxW) {
        lines.push(line);
        line = w;
      } else line = test;
    }
    if (line) lines.push(line);
    if (lines.length) out.push(lines);
  }
  return out;
}
function textTexture(text) {
  const c = document.createElement('canvas');
  c.width = 1024;
  c.height = 1366;
  const x = c.getContext('2d');
  const bg = x.createLinearGradient(0, 0, 0, c.height);
  bg.addColorStop(0, '#2b1e38');
  bg.addColorStop(0.55, '#1d1428');
  bg.addColorStop(1, '#140e1f');
  x.fillStyle = bg;
  x.fillRect(0, 0, c.width, c.height);
  // vetas suaves, como madera pintada
  for (let i = 0; i < 90; i++) {
    const yy = Math.random() * c.height;
    x.strokeStyle = `rgba(255,255,255,${0.012 + Math.random() * 0.02})`;
    x.lineWidth = 1 + Math.random() * 2;
    x.beginPath();
    x.moveTo(0, yy);
    x.bezierCurveTo(
      c.width * 0.3,
      yy + (Math.random() * 24 - 12),
      c.width * 0.7,
      yy + (Math.random() * 24 - 12),
      c.width,
      yy,
    );
    x.stroke();
  }
  // marco interior
  x.strokeStyle = 'rgba(255,205,240,0.35)';
  x.lineWidth = 6;
  x.strokeRect(44, 44, c.width - 88, c.height - 88);
  x.strokeStyle = 'rgba(255,205,240,0.14)';
  x.lineWidth = 2;
  x.strokeRect(62, 62, c.width - 124, c.height - 124);
  // texto centrado, con las mismas pausas que la dedicatoria
  x.textAlign = 'center';
  x.textBaseline = 'middle';
  // los mensajes cortos van con letra mucho más grande
  const short = text.trim().length <= 28;
  x.font = `italic 600 ${short ? 108 : 54}px Georgia, "Times New Roman", serif`;
  x.shadowColor = 'rgba(8,4,16,0.85)';
  x.shadowBlur = 10;
  const paras = wrapSignLines(x, text, c.width - 190),
    lh = short ? 132 : 82,
    gap = 34;
  let total = 0;
  paras.forEach((lines, i) => {
    total += lines.length * lh + (i < paras.length - 1 ? gap : 0);
  });
  let y = c.height / 2 - total / 2 + lh / 2;
  x.fillStyle = '#f7ebff';
  for (let i = 0; i < paras.length; i++) {
    for (const line of paras[i]) {
      x.fillText(line, c.width / 2, y);
      y += lh;
    }
    if (i < paras.length - 1) y += gap;
  }
  const t = new T.CanvasTexture(c);
  t.anisotropy = 8;
  return t;
}

function buildSign(photoUrl, x, z, baseY, angle, islet, tree = true, text = null) {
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

  const photoMat = new T.MeshBasicMaterial(
    text ? { map: textTexture(text) } : { color: 0x181818 },
  );
  const photo = new T.Mesh(new T.PlaneGeometry(1.65, 2.2), photoMat);
  photo.position.set(0, 1.8, 0.115);
  g.add(photo);
  if (!text)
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
    signRoots.push(mound);
    for (const [dx, dz, r] of [
      [-1.25, 0.4, 0.5],
      [1.2, -0.45, 0.4],
    ]) {
      const rock = new T.Mesh(new T.DodecahedronGeometry(1, 0), rockM);
      rock.position.set(x + dx, 0.38, z + dz);
      rock.scale.set(r, r * 0.8, r);
      rock.castShadow = rock.receiveShadow = true;
      scene.add(rock);
      signRoots.push(rock);
    }
    if (tree) addPine(g, -1.1, -0.5);
    islands.push({ x, z, r: 1.9, i: 1e9 });
  }

  g.position.set(x, baseY, z);
  g.rotation.y = angle;
  scene.add(g);
  signRoots.push(g);
  // datos de la "vista" para la cinemática al pulsar VER
  g.updateMatrixWorld(true);
  const viewTarget = g.localToWorld(new T.Vector3(0, 1.8, 0.3));
  // el cartel de texto se mira más de cerca y se mantiene más tiempo
  const viewCam = g.localToWorld(new T.Vector3(0, 1.8, text ? 3.4 : 5.4));
  btn.userData.view = {
    target: viewTarget,
    camPos: viewCam,
    x,
    z,
    // los textos cortos necesitan menos tiempo de lectura
    hold: text ? Math.min(9, 3.5 + text.length * 0.03) : 3.2,
  };
  photoButtons.push(btn);
}

// ——— construcción perezosa: la Plaza no descarga fotos ni crea carteles ———
function buildSigns() {
  if (signsBuilt) return;
  signsBuilt = true;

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

// ——— cartel de madera con la dedicatoria (en un hueco entre carteles de foto) ———
const DEDICATION =
  'Gracias por haber estado ahí en los momentos duros y complicados, en los bonitos y en los no tan bonitos.\n' +
  'Quiero un río infinito de momentos y de experiencias contigo.\n' +
  'No lo olvides.';
const dZ = -198,
  dSide = 1,
  dX = cx(dZ) + dSide * (hw(dZ) + 0.6),
  dAngle = Math.atan2(cx(dZ) - dX, 20);
buildSign(null, dX, dZ, 0.72, dAngle, false, true, DEDICATION);

// ——— cartel del km 33, en la otra orilla: "Te quiero x33" ———
const lZ = -33,
  lSide = -1,
  lX = cx(lZ) + lSide * (hw(lZ) + 0.6),
  lAngle = Math.atan2(cx(lZ) - lX, 20);
buildSign(null, lX, lZ, 0.72, lAngle, false, true, 'Te quiero x33');

// ——— cartel del metro 666 ———
const kZ = -666,
  kSide = -1,
  kX = cx(kZ) + kSide * (hw(kZ) + 0.6),
  kAngle = Math.atan2(cx(kZ) - kX, 20);
buildSign(
  null,
  kX,
  kZ,
  0.72,
  kAngle,
  false,
  true,
  'Este numero no me gusta pero creo que te daría 666 besos en menos de 6 minutos. Probamos?',
);

// ——— cartel del metro 420 ———
const cZ = -420,
  cSide = 1,
  cX = cx(cZ) + cSide * (hw(cZ) + 0.6),
  cAngle = Math.atan2(cx(cZ) - cX, 20);
buildSign(
  null,
  cX,
  cZ,
  0.72,
  cAngle,
  false,
  true,
  'Este cartel me lo reservo yo en el metro 420. Para el Carlos fumón, que tiene que dejarlo ya de una maldita vez.',
);

// ——— cartel de la suerte del metro 777 ———
const sZ = -777,
  sSide = 1,
  sX = cx(sZ) + sSide * (hw(sZ) + 0.6),
  sAngle = Math.atan2(cx(sZ) - sX, 20);
buildSign(
  null,
  sX,
  sZ,
  0.72,
  sAngle,
  false,
  true,
  'Este cartel es el de la suerte, si lo ves significa que podrás pedir abrazos infinitas veces durante infinito tiempo!',
);
}

// oculta o muestra todos los carteles; al mostrarlos por primera vez se crean
export function setSignsVisible(visible: boolean) {
  signsVisible = !!visible;
  if (signsVisible) buildSigns();
  for (const o of signRoots) o.visible = signsVisible;
}
