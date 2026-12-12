// @ts-nocheck
import * as T from 'three';
import { R, rnd, scene, cx, mat } from './core';
import { createGoldenDogInstance, DOG_FOOT, DOG_WALK_SPEED } from './fauna';

// ——— el viaje: 850 m de río hasta el restaurante ———
export const GOAL = 850;
export const DOOR = new T.Vector3(cx(-GOAL), 0, -GOAL + 1);

export const STAGES = [
  { d: 120, m: 'Muy bien… no hay prisa' },
  { d: 250, m: 'Que sepas que te quiero tres mil ...' },
  { d: 390, m: 'O tu haciendo trucos y yo fotos! ...' },
  { d: 520, m: 'Ya se ve un brillo cálido al fondo' },
  { d: 650, m: 'Queda poco. Sigue las letras' },
  { d: 805, m: 'Ahí está. Te espera una mesa para dos' },
];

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
const warmGlowTex = glowTexture(255, 186, 120);

export function updateGuide(t, elapsed) {
  let show = 1;
  if (elapsed >= TRAIL_SECONDS) show = 0;
  else if (elapsed > TRAIL_SECONDS - TRAIL_FADE)
    show = (TRAIL_SECONDS - elapsed) / TRAIL_FADE;
  trailMat.uniforms.uTime.value = t;
  trailMat.uniforms.uShow.value = show;
  trail.visible = show > 0.001;
}

// muestra u oculta todo el decorado del recorrido (restaurante, rastro, perro).
// La Plaza es un mundo aparte y no debe ver nada de esto.
export function setJourneyVisible(visible: boolean) {
  G.visible = !!visible;
  if (!visible) trail.visible = false;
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

// ——— puerta principal: abre a un pasillo que entra en la casa ———
const HALL_W = 5.6,
  HALL_H = 3.8,
  HALL_D = 7.6;
const HALL_END = 0.4 - HALL_D;
const hallWall = mat(0x6b4436),
  hallFloor = mat(0x4a3129),
  hallCeil = mat(0x33221c),
  doorM = mat(0x4b2f28);

// marco de la puerta
box(0.34, 4, 0.9, HALL_W / 2 + 0.17, 2, 0.35, trim);
box(0.34, 4, 0.9, -HALL_W / 2 - 0.17, 2, 0.35, trim);
box(HALL_W + 0.68, 0.34, 0.9, 0, HALL_H + 0.17, 0.35, trim);
box(HALL_W + 0.3, 0.14, 1.1, 0, 0.07, 0.55, woodL);

// suelo, paredes y techo del pasillo
box(HALL_W, 0.14, HALL_D, 0, 0.07, 0.4 - HALL_D / 2, hallFloor);
box(0.4, HALL_H, HALL_D, HALL_W / 2 + 0.2, HALL_H / 2, 0.4 - HALL_D / 2, hallWall);
box(0.4, HALL_H, HALL_D, -HALL_W / 2 - 0.2, HALL_H / 2, 0.4 - HALL_D / 2, hallWall);
box(HALL_W, 0.28, HALL_D, 0, HALL_H + 0.14, 0.4 - HALL_D / 2, hallCeil);
// pared del fondo del pasillo
box(HALL_W + 1.2, HALL_H, 0.5, 0, HALL_H / 2, HALL_END - 0.25, hallWall);

// alfombra de entrada que guía la mirada hasta el fondo
const runner = new T.Mesh(new T.PlaneGeometry(2.4, HALL_D - 0.8), carpetM);
runner.rotation.x = -Math.PI / 2;
runner.position.set(0, 0.15, 0.4 - HALL_D / 2 + 0.2);
runner.receiveShadow = true;
G.add(runner);

// hojas de la puerta abiertas hacia dentro
for (const s of [-1, 1]) {
  const hinge = new T.Group();
  hinge.position.set(s * (HALL_W / 2 - 0.06), 0, 0.3);
  hinge.rotation.y = -s * 1.36;
  const leaf = new T.Mesh(new T.BoxGeometry(2.5, 3.3, 0.12), doorM);
  leaf.position.set(-s * 1.25, 1.68, 0);
  leaf.castShadow = leaf.receiveShadow = true;
  hinge.add(leaf);
  const knob = new T.Mesh(new T.SphereGeometry(0.09, 10, 8), warm);
  knob.position.set(-s * 2.3, 1.6, 0.12);
  hinge.add(knob);
  G.add(hinge);
}

// la foto de entrada, entera y al fondo del pasillo (sin recortes).
// el tamaño se adapta a su proporción real: vertical = vertical, horizontal = horizontal
const PHOTO_ASPECT = 1536 / 1006;
const PHOTO_CENTER_Y = 1.8,
  MAX_PHOTO_W = 4.2,
  MAX_PHOTO_H = 2.7;
let photoW = MAX_PHOTO_W,
  photoH = photoW / PHOTO_ASPECT;
if (photoH > MAX_PHOTO_H) {
  photoH = MAX_PHOTO_H;
  photoW = photoH * PHOTO_ASPECT;
}
const interiorMat = new T.MeshBasicMaterial({ color: 0x1a120e });
const interior = new T.Mesh(new T.PlaneGeometry(photoW, photoH), interiorMat);
interior.position.set(0, PHOTO_CENTER_Y, HALL_END + 0.03);
G.add(interior);
// marco de madera, ajustado al tamaño final de la foto
const frameGroup = new T.Group();
frameGroup.position.set(0, PHOTO_CENTER_Y, HALL_END + 0.09);
G.add(frameGroup);
function setFrame(w, h) {
  for (const c of frameGroup.children) c.geometry.dispose();
  frameGroup.clear();
  for (const [bw, bh, bx, by] of [
    [w + 0.34, 0.17, 0, h / 2 + 0.08],
    [w + 0.34, 0.17, 0, -h / 2 - 0.08],
    [0.17, h + 0.34, w / 2 + 0.08, 0],
    [0.17, h + 0.34, -w / 2 - 0.08, 0],
  ]) {
    const bar = new T.Mesh(new T.BoxGeometry(bw, bh, 0.14), woodL);
    bar.position.set(bx, by, 0);
    bar.castShadow = bar.receiveShadow = true;
    frameGroup.add(bar);
  }
}
setFrame(photoW, photoH);
// el fondo del pasillo es un vídeo (cocinero.mp4), encajado entero en la pared
const hallVideo = document.createElement('video');
hallVideo.src = '/cocinero.mp4';
hallVideo.muted = true;
hallVideo.loop = true;
hallVideo.playsInline = true;
hallVideo.preload = 'none';
const hallVideoTex = new T.VideoTexture(hallVideo);
hallVideoTex.minFilter = T.LinearFilter;
hallVideoTex.magFilter = T.LinearFilter;
hallVideoTex.generateMipmaps = false;
interiorMat.map = hallVideoTex;
interiorMat.color.set(0xffffff);
interiorMat.needsUpdate = true;
hallVideo.addEventListener('loadedmetadata', () => {
  const aspect = hallVideo.videoWidth / hallVideo.videoHeight;
  if (!(aspect > 0)) return;
  let w = MAX_PHOTO_W,
    h = w / aspect;
  if (h > MAX_PHOTO_H) {
    h = MAX_PHOTO_H;
    w = h * aspect;
  }
  interior.geometry.dispose();
  interior.geometry = new T.PlaneGeometry(w, h);
  setFrame(w, h);
});

// arranca / detiene el vídeo de la pared al entrar y salir del restaurante.
// Con preload 'none' el archivo solo se descarga al llegar al restaurante.
export function playHallVideo() {
  hallVideo.play().catch(() => {});
}
export function stopHallVideo() {
  try {
    hallVideo.pause();
    hallVideo.currentTime = 0;
  } catch {}
}

// apliques cálidos dentro del pasillo
for (const z of [-2.6, -5.6]) {
  for (const s of [-1, 1]) {
    const sconce = new T.Mesh(new T.BoxGeometry(0.1, 0.34, 0.5), warm);
    sconce.position.set(s * (HALL_W / 2 - 0.06), 2.5, z);
    G.add(sconce);
    const halo = new T.Sprite(
      new T.SpriteMaterial({
        map: warmGlowTex,
        color: 0xffb066,
        transparent: true,
        opacity: 0.45,
        depthWrite: false,
        blending: T.AdditiveBlending,
      }),
    );
    halo.scale.setScalar(2.4);
    halo.position.set(s * (HALL_W / 2 - 0.22), 2.5, z);
    G.add(halo);
  }
}

const doorHalo = new T.Sprite(
  new T.SpriteMaterial({
    map: warmGlowTex,
    color: 0xffb066,
    transparent: true,
    opacity: 0.16,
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
const innerLight = new T.PointLight(0xffa860, 1.2, 18, 1.5);
innerLight.position.set(0, 3.1, -4.4);
G.add(innerLight);
const photoLight = new T.PointLight(0xffb982, 0.75, 11, 1.4);
photoLight.position.set(0, 2.4, HALL_END + 1.6);
G.add(photoLight);

// ——— Hanna sale andando al llegar ———
// Se crea en cuanto fauna termina de cargar hanna1k.glb. Cuando la patinadora
// se acerca al restaurante, Hanna sale del pasillo con paso tranquilo, sube
// el escalón del porche y se queda esperando de frente.
const DOG_REST = { x: 0.85, z: -2.8 };
const DOG_OUT = { x: 0.85, z: 2.8 };
const DOG_WALK_PACE = 1.05; // m/s: paso tranquilo de salida
const DOG_LEAVE_RADIUS = 16; // empieza a salir cuando llegamos
const DOG_RESET_RADIUS = 90; // si nos alejamos, vuelve dentro
const DOG_WALK_TS = DOG_WALK_PACE / DOG_WALK_SPEED; // patas sin deslizar

// suelo real de su recorrido: la alfombra del pasillo está a 0.15 y el porche
// queda 15 cm más alto; la subida se reparte en el umbral para que no salte
function dogFloor(z: number) {
  const t = Math.max(0, Math.min(1, (z + 0.9) / 0.7));
  return 0.15 + 0.15 * t;
}

let goldenDog: any = null;

function setRestaurantDogClip(dog: any, name: string) {
  if (dog.clip === name) return;
  const next = dog.actions[name];
  if (!next) return;
  const cur = dog.actions[dog.clip];
  next.reset().setEffectiveWeight(1).fadeIn(0.22).play();
  if (cur) cur.fadeOut(0.22);
  dog.clip = name;
}

function resetRestaurantDog() {
  const dog = goldenDog;
  if (!dog) return;
  dog.state = 'rest';
  dog.clip = '';
  dog.groundOffset = DOG_FOOT.dog_idle;
  dog.root.position.set(DOG_REST.x, dogFloor(DOG_REST.z) + dog.groundOffset, DOG_REST.z);
  dog.root.rotation.set(0, 0.14, 0);
  const idle = dog.actions.dog_idle;
  if (idle) {
    dog.mixer.stopAllAction();
    idle.reset().setEffectiveWeight(1).play();
    dog.clip = 'dog_idle';
  }
}

function ensureRestaurantDog() {
  if (goldenDog) return goldenDog;
  const inst = createGoldenDogInstance();
  if (!inst) return null;
  const walk = inst.actions.dog_walk;
  if (walk) walk.timeScale = DOG_WALK_TS;
  goldenDog = { ...inst, state: 'rest', clip: '', groundOffset: DOG_FOOT.dog_idle };
  resetRestaurantDog();
  G.add(inst.root);
  return goldenDog;
}

export function updateRestaurantDog(dt: number, px: number, pz: number) {
  const dog = ensureRestaurantDog();
  if (!dog) return;
  const distDoor = Math.hypot(px - DOOR.x, pz - DOOR.z);
  // lejos del restaurante: vuelve a dentro y no gastamos animación
  if (distDoor > DOG_RESET_RADIUS) {
    if (dog.state !== 'rest') resetRestaurantDog();
    return;
  }
  // al acercarnos, sale del restaurante andando
  if (dog.state === 'rest' && distDoor < DOG_LEAVE_RADIUS) {
    dog.state = 'walk';
    setRestaurantDogClip(dog, 'dog_walk');
  }
  if (dog.state === 'walk') {
    dog.root.position.z += DOG_WALK_PACE * dt;
    if (dog.root.position.z >= DOG_OUT.z) {
      dog.root.position.z = DOG_OUT.z;
      dog.state = 'wait';
      setRestaurantDogClip(dog, 'dog_idle');
    }
    // el cuerpo se endereza hacia la puerta mientras camina
    dog.root.rotation.y += (0.02 - dog.root.rotation.y) * Math.min(1, dt * 5);
  }
  // apoyo exacto de las patas según el clip y la altura real del suelo
  const off = dog.state === 'walk' ? DOG_FOOT.dog_walk : DOG_FOOT.dog_idle;
  dog.groundOffset += (off - dog.groundOffset) * Math.min(1, dt * 8);
  dog.root.position.y = dogFloor(dog.root.position.z) + dog.groundOffset;
  dog.mixer.update(dt);
}
