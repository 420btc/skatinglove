// @ts-nocheck
import * as T from 'three';
import { R, rnd, scene, cx, mat } from './core';

// ——— el viaje: 850 m de río hasta el restaurante ———
export const GOAL = 850;
export const heartsTotal = 12;
export const DOOR = new T.Vector3(cx(-GOAL), 0, -GOAL + 1);

export const STAGES = [
  { d: 0, m: 'Sigue la estela de luz' },
  { d: 120, m: 'Muy bien… no hay prisa' },
  { d: 250, m: 'Cada corazón azul te acerca' },
  { d: 390, m: 'A mitad del río. Respira.' },
  { d: 520, m: 'Ya se ve un brillo cálido al fondo' },
  { d: 650, m: 'Queda poco. Sigue los corazones' },
  { d: 750, m: 'Ahí está. Te espera una mesa para dos' },
];

let found = 0;
export const getHeartsFound = () => found;

// ——— estela de puntos luminosos (solo el primer minuto) ———
const TRAIL_SECONDS = 60;
const TRAIL_FADE = 6;
const trailCurve = (() => {
  const pts = [];
  for (let z = 6; z >= -GOAL + 8; z -= 18) pts.push(new T.Vector3(cx(z), 0, z));
  return new T.CatmullRomCurve3(pts, false, 'catmullrom', 0.35);
})();

const trailCount = Math.floor(GOAL / 2.2);
const trailPos = new Float32Array(trailCount * 3);
const trailPhase = new Float32Array(trailCount);
const trailPoint = new T.Vector3();
for (let i = 0; i < trailCount; i++) {
  const u = i / (trailCount - 1);
  trailCurve.getPointAt(u, trailPoint);
  trailPos[i * 3] = trailPoint.x;
  trailPos[i * 3 + 1] = 0.05;
  trailPos[i * 3 + 2] = trailPoint.z;
  trailPhase[i] = u;
}
const trailGeo = new T.BufferGeometry();
trailGeo.setAttribute('position', new T.BufferAttribute(trailPos, 3));
trailGeo.setAttribute('aPhase', new T.BufferAttribute(trailPhase, 1));
const trailMat = new T.ShaderMaterial({
  uniforms: {
    uTime: { value: 0 },
    uShow: { value: 1 },
    uSize: { value: 0.55 },
  },
  vertexShader: `
    uniform float uTime;
    uniform float uSize;
    attribute float aPhase;
    varying float vGlow;
    void main() {
      vec4 mv = modelViewMatrix * vec4(position, 1.0);
      gl_Position = projectionMatrix * mv;
      float wave = fract(aPhase * 6.0 - uTime * 0.05);
      vGlow = 0.35 + 0.65 * pow(1.0 - abs(wave * 2.0 - 1.0), 2.0);
      gl_PointSize = clamp(uSize * (1.0 + 0.5 * vGlow) * (900.0 / max(1.0, -mv.z)), 2.0, 36.0);
    }
  `,
  fragmentShader: `
    uniform float uShow;
    varying float vGlow;
    void main() {
      float d = length(gl_PointCoord - 0.5);
      float core = 1.0 - smoothstep(0.0, 0.5, d);
      float a = core * core * (0.3 + 0.7 * vGlow) * uShow;
      gl_FragColor = vec4(vec3(0.74, 0.9, 1.0) * (0.9 + 0.5 * vGlow), a);
    }
  `,
  transparent: true,
  depthWrite: false,
  blending: T.AdditiveBlending,
});
const trail = new T.Points(trailGeo, trailMat);
trail.frustumCulled = false;
trail.renderOrder = 2;
scene.add(trail);

// ——— textura de resplandor reutilizable ———
function glowTexture(r, g, b) {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const x = c.getContext('2d');
  const gr = x.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, 'rgba(255,255,255,1)');
  gr.addColorStop(0.28, `rgba(${r},${g},${b},0.75)`);
  gr.addColorStop(1, `rgba(${r},${g},${b},0)`);
  x.fillStyle = gr;
  x.fillRect(0, 0, 64, 64);
  return new T.CanvasTexture(c);
}
const heartGlowTex = glowTexture(120, 200, 255);
const warmGlowTex = glowTexture(255, 186, 120);

// ——— corazones flotantes azules ———
function heartGeometry() {
  const s = new T.Shape();
  s.moveTo(0.5, 0.5);
  s.bezierCurveTo(0.5, 0.5, 0.4, 0, 0, 0);
  s.bezierCurveTo(-0.6, 0, -0.6, 0.7, -0.6, 0.7);
  s.bezierCurveTo(-0.6, 1.1, -0.3, 1.54, 0.5, 1.9);
  s.bezierCurveTo(1.2, 1.54, 1.6, 1.1, 1.6, 0.7);
  s.bezierCurveTo(1.6, 0.7, 1.6, 0, 1.0, 0);
  s.bezierCurveTo(0.7, 0, 0.5, 0.5, 0.5, 0.5);
  const g = new T.ExtrudeGeometry(s, {
    depth: 0.22,
    bevelEnabled: true,
    bevelSegments: 2,
    bevelSize: 0.05,
    bevelThickness: 0.05,
    steps: 1,
  });
  g.center();
  g.scale(0.55, 0.55, 0.55);
  g.rotateZ(Math.PI);
  return g;
}
const heartGeo = heartGeometry();
const heartMat = new T.MeshBasicMaterial({ color: 0x7fd0ff, side: T.DoubleSide });
const heartSpriteMat = new T.SpriteMaterial({
  map: heartGlowTex,
  color: 0x9fe3ff,
  transparent: true,
  opacity: 0.85,
  depthWrite: false,
  blending: T.AdditiveBlending,
});
const hearts = [];
const heartGap = (GOAL - 190) / (heartsTotal - 1);
for (let i = 0; i < heartsTotal; i++) {
  const z = -(100 + i * heartGap);
  const g = new T.Group();
  const m = new T.Mesh(heartGeo, heartMat);
  m.castShadow = false;
  const halo = new T.Sprite(heartSpriteMat);
  halo.scale.setScalar(2.9);
  g.add(m, halo);
  g.position.set(cx(z) + Math.sin(i * 1.7) * 1.6, 2.5, z);
  scene.add(g);
  hearts.push({ g, ph: i * 0.7, found: false });
}

export function collectHeart(x, z) {
  for (const h of hearts) {
    if (h.found) continue;
    if (Math.hypot(h.g.position.x - x, h.g.position.z - z) < 4.2) {
      h.found = true;
      h.g.visible = false;
      found++;
      return {
        x: h.g.position.x,
        z: h.g.position.z,
        n: found,
        total: heartsTotal,
      };
    }
  }
  return null;
}

export function updateGuide(t, elapsed) {
  let show = 1;
  if (elapsed >= TRAIL_SECONDS) show = 0;
  else if (elapsed > TRAIL_SECONDS - TRAIL_FADE)
    show = (TRAIL_SECONDS - elapsed) / TRAIL_FADE;
  trailMat.uniforms.uTime.value = t;
  trailMat.uniforms.uShow.value = show;
  trail.visible = show > 0.001;
  for (const h of hearts) {
    if (h.found) continue;
    h.g.position.y = 2.5 + Math.sin(t * 1.5 + h.ph) * 0.22;
    h.g.rotation.y = t * 0.7 + h.ph;
  }
}

// ——— restaurante 3D al final del río ———
const wood = mat(0x5a3a33),
  woodL = mat(0x7a5145),
  trim = mat(0x3b2626),
  snowM = mat(0xe9e2fa),
  pineM = mat(0x2c4a44),
  carpetM = mat(0x8f2f45),
  rockM = mat(0x6d6690, { flatShading: true });
const warm = new T.MeshBasicMaterial({ color: 0xffc98a });
const warmSoft = new T.MeshBasicMaterial({ color: 0xffe3bb });

const G = new T.Group();
G.position.set(cx(-GOAL), 0, -GOAL);
scene.add(G);

const box = (w, h, d, x, y, z, m, ry = 0) => {
  const o = new T.Mesh(new T.BoxGeometry(w, h, d), m);
  o.position.set(x, y, z);
  o.rotation.y = ry;
  o.castShadow = o.receiveShadow = true;
  G.add(o);
  return o;
};

// plataforma y alfombra
box(26, 0.2, 9, 0, 0.1, 4.5, wood);
box(26.6, 0.12, 9.6, 0, 0.24, 4.5, woodL);
box(26, 0.18, 1.1, 0, 0.09, 9.6, woodL);
box(24, 0.12, 1.1, 0, 0.06, 10.4, wood);
const carpet = new T.Mesh(new T.PlaneGeometry(3.8, 9.4), carpetM);
carpet.rotation.x = -Math.PI / 2;
carpet.position.set(0, 0.32, 4.4);
carpet.receiveShadow = true;
G.add(carpet);

// cuerpo del refugio
box(20, 7, 0.8, 0, 3.5, -13, wood);
box(0.8, 7, 13.4, 10, 3.5, -6.6, wood);
box(0.8, 7, 13.4, -10, 3.5, -6.6, wood);
box(7.2, 7, 0.8, 6.4, 3.5, 0, woodL);
box(7.2, 7, 0.8, -6.4, 3.5, 0, woodL);
box(6, 3.2, 0.8, 0, 5.4, 0, woodL);
box(0.28, 3.9, 0.55, 3.15, 1.95, 0.1, trim);
box(0.28, 3.9, 0.55, -3.15, 1.95, 0.1, trim);
box(6.6, 0.28, 0.55, 0, 3.95, 0.1, trim);

// techo a dos aguas con nieve
const roofSide = (sign) => {
  const g = new T.Group();
  g.position.set(sign * 5.6, 7.95, -6.7);
  g.rotation.z = -sign * 0.22;
  const r = new T.Mesh(new T.BoxGeometry(13.2, 0.55, 15.8), wood);
  r.castShadow = r.receiveShadow = true;
  const s = new T.Mesh(new T.BoxGeometry(13.5, 0.24, 16.1), snowM);
  s.position.y = 0.38;
  s.castShadow = s.receiveShadow = true;
  g.add(r, s);
  G.add(g);
};
roofSide(1);
roofSide(-1);
box(0.9, 0.55, 16, 0, 9.5, -6.7, snowM);
box(1.6, 3.4, 1.6, 6.4, 9.4, -9, trim);
box(1.9, 0.3, 1.9, 6.4, 11.15, -9, snowM);

// ventanas cálidas
for (const x of [-6.4, 6.4]) {
  box(3.2, 2.4, 0.22, x, 4.15, 0.28, trim);
  const win = new T.Mesh(new T.PlaneGeometry(2.7, 1.9), warm);
  win.position.set(x, 4.15, 0.42);
  G.add(win);
  box(0.1, 1.9, 0.08, x, 4.15, 0.47, trim);
  box(2.7, 0.1, 0.08, x, 4.15, 0.47, trim);
}

// puerta abierta con luz cálida dentro
const doorGlow = new T.Mesh(new T.PlaneGeometry(5.8, 3.8), warmSoft);
doorGlow.position.set(0, 1.9, -0.28);
G.add(doorGlow);
const doorHalo = new T.Sprite(
  new T.SpriteMaterial({
    map: warmGlowTex,
    color: 0xffb066,
    transparent: true,
    opacity: 0.5,
    depthWrite: false,
    blending: T.AdditiveBlending,
  }),
);
doorHalo.scale.set(7, 5.5, 1);
doorHalo.position.set(0, 2.2, 0.6);
G.add(doorHalo);

// letrero "C + A" sobre la puerta
const [sc, sg] = (() => {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 256;
  return [c, c.getContext('2d')];
})();
sg.clearRect(0, 0, 512, 256);
sg.textAlign = 'center';
sg.fillStyle = '#ffe6c4';
sg.shadowColor = '#ffb066';
sg.shadowBlur = 26;
sg.font = 'italic 600 132px Georgia, serif';
sg.fillText('C + A', 256, 150);
sg.shadowBlur = 14;
sg.font = 'italic 500 44px Georgia, serif';
sg.fillStyle = '#ffd7ae';
sg.fillText('para dos', 256, 214);
const signTex = new T.CanvasTexture(sc);
signTex.anisotropy = 4;
const sign = new T.Mesh(
  new T.PlaneGeometry(5, 2.5),
  new T.MeshBasicMaterial({ map: signTex, transparent: true, depthWrite: false }),
);
sign.position.set(0, 5.5, 0.46);
G.add(sign);

// faroles y guirnalda del porche
const bulbGeo = new T.SphereGeometry(0.16, 10, 8);
for (const x of [-11, 11]) {
  box(0.32, 3.6, 0.32, x, 1.8, 8.4, trim);
  box(0.7, 0.16, 0.7, x, 0.05, 8.4, trim);
  const bulb = new T.Mesh(bulbGeo, warm);
  bulb.position.set(x, 3.75, 8.4);
  G.add(bulb);
  const halo = new T.Sprite(
    new T.SpriteMaterial({
      map: warmGlowTex,
      color: 0xffb066,
      transparent: true,
      opacity: 0.55,
      depthWrite: false,
      blending: T.AdditiveBlending,
    }),
  );
  halo.scale.setScalar(3.4);
  halo.position.copy(bulb.position);
  G.add(halo);
}
const lightPts = [];
for (let i = 0; i <= 16; i++) {
  const u = i / 16;
  const x = -11 + u * 22;
  const y = 3.75 - Math.sin(u * Math.PI) * 0.65;
  const b = new T.Mesh(bulbGeo, warm);
  b.position.set(x, y, 8.4);
  G.add(b);
  lightPts.push(new T.Vector3(x, y, 8.4));
}
const wireGeo = new T.BufferGeometry().setFromPoints(lightPts);
G.add(new T.Line(wireGeo, new T.LineBasicMaterial({ color: 0x3b2626 })));

// montones de nieve a los lados (cierran el paso al río)
const driftGeo = new T.SphereGeometry(1, 12, 10);
for (const [x, z, sx, sy, sz] of [
  [-27, 1, 13, 4.2, 10],
  [27, 1, 13, 4.2, 10],
  [-35, 5, 12, 3.2, 9],
  [35, 5, 12, 3.2, 9],
]) {
  const d = new T.Mesh(driftGeo, snowM);
  d.position.set(x, 0.4, z);
  d.scale.set(sx, sy, sz);
  d.receiveShadow = d.castShadow = true;
  G.add(d);
}
// colina nevada de fondo que cierra el paisaje
const back = new T.Mesh(driftGeo, snowM);
back.position.set(0, 0.3, -24);
back.scale.set(42, 10, 10);
back.receiveShadow = true;
G.add(back);
for (let i = 0; i < 10; i++) {
  const r = rnd(0.5, 1.1);
  const s = R() < 0.5 ? -1 : 1;
  const m = new T.Mesh(new T.DodecahedronGeometry(1, 0), rockM);
  m.position.set(s * rnd(12, 20), r * 0.5, rnd(3, 12));
  m.scale.set(r, r * 0.8, r);
  m.castShadow = m.receiveShadow = true;
  G.add(m);
}

// pinos nevados junto al refugio
function pine(x, z, s) {
  for (let i = 0; i < 3; i++) {
    const k = s * (1 - i * 0.22);
    const cone = new T.Mesh(new T.ConeGeometry(1, 1.6, 9), pineM);
    cone.position.set(x, 1 + i * s * 0.55, z);
    cone.scale.set(k, k, k);
    cone.castShadow = true;
    G.add(cone);
    const top = new T.Mesh(new T.ConeGeometry(1, 1.6, 9), snowM);
    top.position.set(x, 1 + i * s * 0.55 + k * 0.42, z);
    top.scale.set(k * 0.55, k * 0.4, k * 0.55);
    G.add(top);
  }
}
pine(-15, 7, 1.7);
pine(15, 7, 1.9);
pine(-17, -2, 2.1);
pine(17, -3, 1.6);

// luces cálidas del refugio
const doorLight = new T.PointLight(0xffb070, 1.7, 42, 1.4);
doorLight.position.set(0, 3.4, 3);
G.add(doorLight);
const porchLight = new T.PointLight(0xffc98a, 0.9, 30, 1.5);
porchLight.position.set(0, 4.6, 8.4);
G.add(porchLight);
const innerLight = new T.PointLight(0xffa860, 1.1, 26, 1.5);
innerLight.position.set(0, 3, -4);
G.add(innerLight);
