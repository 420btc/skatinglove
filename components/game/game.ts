// @ts-nocheck
import * as T from 'three';
import { R, rnd, L, ren, scene, cam, sun, cx, hw } from './core';
import { wind, chunks, islands, TAU, makeChunk, dropChunk } from './world';
import { girl, pivot, body, arms, legs, scarf, neck, mirror, parts, mparts } from './skater';
import { charUpdate, isClassic, bindCharUi } from './characters';
import { initSteps, skateSteps, kissSound } from './audio';
import { snow, spray, burst, halo, line, flakes, glints, mark, endStroke, ti } from './effects';
import { GOAL, DOOR, STAGES, updateGuide } from './journey';
import {
  kissesTotal,
  getKissesFound,
  collectKiss,
  updateKisses,
} from './kisses';
import {
  lettersTotal,
  getLettersFound,
  collectLetter,
  updateLetters,
} from './letters';
import './signs';

const keys: Record<string, number> = {};
let ptr = null,
  x = cx(0),
  z = 0,
  h = Math.PI,
  vx = 0,
  vz = 0,
  y = 0,
  vy = 0,
  spin = 0,
  stride = 0,
  dist = 0,
  feet = [null, null],
  ac,
  gain;
let running = false,
  stopped = true,
  arriving = false,
  arriveT = 0,
  guideT = 0,
  stage = 0;
const arriveFrom = new T.Vector3(),
  cineCam = new T.Vector3(),
  cineLook = new T.Vector3();
function sound() {
  if (ac) {
    ac.resume();
    return;
  }
  try {
    ac = new AudioContext();
    const b = ac.createBuffer(1, ac.sampleRate, ac.sampleRate),
      a = b.getChannelData(0);
    for (let i = 0; i < a.length; i++) a[i] = R() * 2 - 1;
    const s = ac.createBufferSource(),
      f = ac.createBiquadFilter();
    s.buffer = b;
    s.loop = true;
    f.type = 'bandpass';
    f.frequency.value = 2600;
    gain = ac.createGain();
    gain.gain.value = 0;
    s.connect(f).connect(gain).connect(ac.destination);
    s.start();
    initSteps(ac);
  } catch (e) {}
}
const POSE: Record<string, [string, number]> = {
    KeyQ: ['Spagat', 150],
    KeyE: ['Agarre', 120],
    KeyR: ['Estrella', 100],
    KeyF: ['Biellmann', 200],
  };
let air = null,
  points = 0,
  fallen = 0,
  msgT = 0;
function say(m, s = 1.6) {
  const t = document.getElementById('toast');
  if (!t) return;
  t.textContent = m;
  msgT = s;
}
function add(n, p) {
  air.list.push([n, p]);
  say(air.list.map((a) => a[0]).join(' + '));
}
function jump(v?: number) {
  if (stopped || arriving || y !== 0 || fallen) return;
  vy = v || 7.5 + Math.hypot(vx, vz) * 0.12;
  y = 0.01;
  air = { list: [], spin: 0, goal: 0, flip: 0, fp: 0, pose: null, pt: 0, fresh: {} };
  sound();
}
function trick(k) {
  if (stopped || arriving) return;
  if (!air) jump();
  if (!air) return;
  if (k === 'Spin') air.goal += TAU;
  else if (/Up|KeyW|Down|KeyS/.test(k)) {
    if (!air.flip) {
      air.flip = /Up|KeyW/.test(k) ? 1 : -1;
      air.fp = 0;
    }
  } else if (POSE[k]) {
    if (air.pt <= 0) {
      air.pose = k;
      air.pt = 0.55;
      add(...POSE[k]);
    }
  } else air.fresh[k] = 1;
}
const flipName = () => (air.flip > 0 ? 'Mortal adelante' : 'Mortal atrás');
function land() {
  const turns = Math.round(Math.abs(air.spin) / TAU),
    err = Math.abs(air.spin - Math.round(air.spin / TAU) * TAU),
    bad = err > 1.7 || (air.flip && air.fp < 0.8) || air.pt > 0.22;
  if (air.flip) add(flipName(), 250);
  if (turns)
    add(['Giro', 'Doble giro', 'Triple giro'][turns - 1] || turns + ' giros', turns * turns * 100);
  if (bad) {
    fallen = 1.1;
    say('¡Caída!');
    vx *= 0.35;
    vz *= 0.35;
  } else if (air.list.length) {
    const p = air.list.reduce((s, a) => s + a[1], 0) * air.list.length;
    points += p;
    say(air.list.map((a) => a[0]).join(' + ') + '  +' + p, 2.6);
  }
  burst(x, z, 0, 0, 60, 3);
  for (let j = 0; j < 110; j++) {
    const a = R() * TAU,
      d = rnd(0.5, 1.6);
    flakes.add(x + Math.cos(a) * d, z + Math.sin(a) * d);
  }
  for (let j = 0; j < 10; j++) glints[j % 2].add(x + rnd(-1, 1), z + rnd(-1, 1));
  air = null;
}
addEventListener('keydown', (e) => {
  if (stopped) return;
  keys[e.code] = 1;
  sound();
  const help = document.getElementById('help');
  if (help) help.style.opacity = '0';
  if (e.code === 'Space' || e.code.startsWith('Arrow')) e.preventDefault();
  if (e.repeat || arriving) return;
  if (e.code === 'Space') jump();
  else if (air || POSE[e.code]) trick(e.code);
});
addEventListener('keyup', (e) => (keys[e.code] = 0));
addEventListener('blur', () => {
  for (const k in keys) keys[k] = 0;
  ptr = null;
});
const cv = ren.domElement,
  setP = (e) =>
    (ptr = new T.Vector2(
      (e.clientX / cv.clientWidth) * 2 - 1,
      1 - ((e.clientY - cv.getBoundingClientRect().top) / cv.clientHeight) * 2,
    ));
cv.onpointerdown = (e) => {
  if (stopped) return;
  cv.setPointerCapture(e.pointerId);
  setP(e);
  sound();
  const help = document.getElementById('help');
  if (help) help.style.opacity = '0';
};
cv.onpointermove = (e) => ptr && setP(e);
cv.onpointerup = cv.onpointercancel = () => (ptr = null);
for (const b of document.querySelectorAll<HTMLButtonElement>('#bar button'))
  b.onclick = () => {
    b.blur();
    if (stopped || arriving) return;
    const k = b.dataset.k;
    k === 'Space' ? jump() : trick(k);
  };

const ray = new T.Raycaster(),
  floor = new T.Plane(new T.Vector3(0, 1, 0), 0),
  hit = new T.Vector3(),
  look = new T.Vector3(x, 0, z - 3),
  clock = new T.Clock();

function tick() {
  if (!running) return;
  requestAnimationFrame(tick);
  const dt = Math.min(clock.getDelta(), 0.04),
    t = clock.elapsedTime;
  wind.value = t;
  let turn = (keys.ArrowLeft || keys.KeyA ? 1 : 0) - (keys.ArrowRight || keys.KeyD ? 1 : 0),
    push = keys.ArrowUp || keys.KeyW ? 1 : 0;
  if (ptr && !arriving) {
    ray.setFromCamera(ptr, cam);
    if (ray.ray.intersectPlane(floor, hit)) {
      const a = Math.atan2(hit.x - x, hit.z - z) - h;
      turn = Math.max(-1, Math.min(1, Math.atan2(Math.sin(a), Math.cos(a)) * 2));
      push = Math.hypot(hit.x - x, hit.z - z) > 1.5 ? 1 : 0;
    }
  }
  if (fallen || arriving) turn = push = 0;
  h += y ? 0 : turn * dt * 2.8;
  const fx = Math.sin(h),
    fz = Math.cos(h);
  let f = vx * fx + vz * fz,
    s = vx * fz - vz * fx;
  if (y === 0) {
    f += push * 8 * dt;
    s *= Math.exp(-3.5 * dt);
    f *= Math.exp(-(keys.ArrowDown || keys.KeyS ? 2.5 : 0.35) * dt);
  }
  f = Math.max(-3, Math.min(11, f));
  vx = fx * f + fz * s;
  vz = fz * f - fx * s;
  if (arriving) {
    // se desliza y se detiene sola frente a la puerta
    vx *= Math.exp(-2.6 * dt);
    vz *= Math.exp(-2.6 * dt);
  }
  x += vx * dt;
  z += vz * dt;
  const lim = hw(z) - 0.7,
    off = x - cx(z);
  if (Math.abs(off) > lim) {
    x = cx(z) + Math.sign(off) * lim;
    vx *= -0.4;
    vz *= 0.9;
    burst(x, z, 0, 0, 12, 2);
  }
  if (air) {
    const held = (a) => a.some((k) => air.fresh[k] && keys[k]),
      d = Number(held(['ArrowLeft', 'KeyA'])) - Number(held(['ArrowRight', 'KeyD']));
    if (d) {
      air.spin += d * 12 * dt;
      air.goal = Math.round(air.spin / TAU + d * 0.25) * TAU;
    } else air.spin += Math.max(-12 * dt, Math.min(12 * dt, air.goal - air.spin));
    if (air.flip) {
      air.fp += dt / 0.65;
      if (air.fp >= 1) {
        add(flipName(), 250);
        air.flip = 0;
      }
    }
    air.pt -= dt;
    vy -= 14 * dt;
    y += vy * dt;
    if (y <= 0) {
      y = vy = 0;
      land();
    }
  }
  const sp = Math.hypot(vx, vz);
  dist = Math.max(dist, -z);
  stride += dt * (push ? 6 : 0);
  skateSteps(!!push && y === 0 && !fallen && sp > 0.6, stride);
  const sw = push ? Math.sin(stride) : 0;
  girl.position.set(x, y, z);
  girl.rotation.y = h + (air ? air.spin : 0);
  pivot.rotation.x = air && air.flip ? air.flip * Math.min(1, air.fp) * TAU : fallen ? 1.4 : 0;
  pivot.position.y = fallen ? 0.45 : 1.2;
  body.rotation.set(Math.min(sp * 0.028, 0.26), 0, turn * Math.min(sp * 0.04, 0.32));
  if (isClassic()) {
    legs.forEach((l, i) => {
      const s = i ? 1 : -1;
      l.rotation.set(sw * s * 0.45, 0, s * Math.max(0, sw * s) * 0.3);
    });
    arms.forEach((a, i) => {
      const s = i ? 1 : -1;
      a.rotation.set(-sw * s * 0.5, 0, s * (y > 0 ? 1.6 : 0.55 + Math.sin(t * 2) * 0.06));
    });
    const P = air && air.pt > 0 && air.pose;
    if (P) {
      const [l0, l1] = legs,
        [a0, a1] = arms;
      if (P === 'KeyQ') {
        l0.rotation.set(-1.5, 0, 0);
        l1.rotation.set(1.5, 0, 0);
        a0.rotation.z = -1.7;
        a1.rotation.z = 1.7;
      }
      if (P === 'KeyE') {
        l0.rotation.x = -0.7;
        l1.rotation.x = 1.9;
        a1.rotation.set(1.3, 0, 0.2);
      }
      if (P === 'KeyR') {
        l0.rotation.z = -0.9;
        l1.rotation.z = 0.9;
        a0.rotation.z = -2.4;
        a1.rotation.z = 2.4;
      }
      if (P === 'KeyF') {
        l1.rotation.set(2.6, 0, 0);
        a0.rotation.set(2.8, 0, -0.2);
        a1.rotation.set(2.8, 0, 0.2);
      }
      burst(x, z, 0, 0, 2, 1, y + 1);
    }
  } else
    charUpdate({
      sp,
      push,
      turn,
      brake: !!(keys.ArrowDown || keys.KeyS),
      air,
      stride,
      t,
      dt,
    });
  parts.forEach((o, i) => {
    const m = mparts[i];
    m.position.copy(o.position);
    m.rotation.copy(o.rotation);
  });
  mirror.position.y = -y;
  girl.updateMatrixWorld();
  let { x: px, y: py, z: pz } = neck.getWorldPosition(hit);
  scarf.forEach((o, i) => {
    const p = o.position,
      k = 1 - Math.exp(-(30 - i * 2) * dt);
    p.x += (px - fx * 0.22 - p.x) * k;
    p.z += (pz - fz * 0.22 - p.z) * k;
    p.y += (py - 0.45 / (1 + sp) + Math.sin(t * 9 - i) * 0.04 - p.y) * k;
    o.lookAt(px, py, pz);
    px = p.x;
    py = p.y;
    pz = p.z;
  });
  const t0 = ti;
  [-1, 1].forEach((s, i) => {
    const lift = Math.max(0, sw * s) > 0.5,
      w = 0.18 + Math.max(0, sw * s) * 0.45,
      p = [x + fz * s * w, z - fx * s * w];
    if (y === 0 && !lift && !fallen && sp > 0.3) {
      const q = feet[i];
      if (!q) feet[i] = p;
      else if (Math.hypot(p[0] - q[0], p[1] - q[1]) > 0.1) {
        mark(q, p);
        feet[i] = p;
      }
    } else feet[i] = null;
  });
  if (!feet[0] && !feet[1]) endStroke();
  if (ti !== t0)
    for (const { a } of [halo, line]) {
      a.updateRange =
        ti > t0 ? { offset: t0 * 18, count: (ti - t0) * 18 } : { offset: 0, count: -1 };
      a.needsUpdate = true;
    }
  glints.forEach((g, i) => (g.m.opacity = 0.55 + 0.45 * Math.sin(t * 5 + i * 3)));
  if (y === 0 && !fallen && sp > 2) {
    const k = turn * Math.min(1, sp / 6);
    if (Math.abs(k) > 0.25 || Math.abs(s) > 1) {
      burst(x, z, -fz * k * 2.5 - vx * 0.1, fx * k * 2.5 - vz * 0.1, 7, 1);
      const side = Math.sign(k || s);
      for (let j = 0; j < 3; j++) {
        const d = rnd(0.4, 1.6) * side;
        flakes.add(x - fz * d + rnd(-0.2, 0.2), z + fx * d + rnd(-0.2, 0.2));
      }
    } else if (sp > 3.5) burst(x, z, -vx * 0.15, -vz * 0.15, 2, 0.9);
  }
  if (gain) gain.gain.value = y ? 0 : Math.min(0.08, sp * 0.003 + Math.abs(s) * 0.02);
  const cur = Math.floor(z / L);
  for (let i = cur - 3; i <= cur + 2; i++) if (!chunks.has(i)) makeChunk(i);
  for (const i of [...chunks.keys()]) if (i < cur - 3 || i > cur + 3) dropChunk(i);
  for (const a of islands) {
    const dx = x - a.x,
      dz = z - a.z,
      d = Math.hypot(dx, dz) || 1;
    if (d < a.r && y < 1.5) {
      const nx = dx / d,
        nz = dz / d,
        vn = Math.min(0, vx * nx + vz * nz);
      x = a.x + nx * a.r;
      z = a.z + nz * a.r;
      vx -= 1.4 * vn * nx;
      vz -= 1.4 * vn * nz;
    }
  }
  if (msgT > 0 && (msgT -= dt) <= 0) {
    const tEl = document.getElementById('toast');
    if (tEl) tEl.textContent = '';
  }
  fallen = Math.max(0, fallen - dt);
  for (let i = 0; i < 500; i++) {
    const v = spray.v[i];
    if (!v) continue;
    v[3] -= dt;
    v[1] -= 6 * dt;
    const p = spray.p;
    p[i * 3] += v[0] * dt;
    p[i * 3 + 1] = Math.max(0.04, p[i * 3 + 1] + v[1] * dt);
    p[i * 3 + 2] += v[2] * dt;
    if (v[3] < 0) {
      p[i * 3 + 1] = -9;
      spray.v[i] = null;
    }
  }
  for (let i = 0; i < 700; i++) {
    const p = snow.p,
      j = i * 3;
    p[j] += Math.sin(t + i) * dt * 0.5;
    p[j + 1] -= dt * 1.1;
    if (p[j + 1] < 0) p[j + 1] = 18;
    if (p[j] - x > 25) p[j] -= 50;
    if (p[j] - x < -25) p[j] += 50;
    if (p[j + 2] - z > 25) p[j + 2] -= 50;
    if (p[j + 2] - z < -25) p[j + 2] += 50;
  }
  spray.q.attributes.position.needsUpdate = snow.q.attributes.position.needsUpdate = true;

  // ——— la experiencia guiada ———
  while (stage < STAGES.length && dist >= STAGES[stage].d) {
    say(STAGES[stage].m, stage === 0 ? 7 : 3.2);
    stage++;
  }
  const letter = collectLetter(x, z);
  if (letter) {
    burst(x, z, 0, 0, 36, 2.2);
    for (let j = 0; j < 18; j++)
      glints[1].add(letter.x + rnd(-1, 1), letter.z + rnd(-1, 1));
    for (let j = 0; j < 22; j++)
      flakes.add(letter.x + rnd(-1.2, 1.2), letter.z + rnd(-1.2, 1.2));
    say(
      letter.n === letter.total
        ? 'BESO · te lo debo'
        : `${letter.word} · ${letter.n}/${letter.total}`,
      3,
    );
  }
  const kiss = collectKiss(x, z);
  if (kiss) {
    kissSound();
    burst(x, z, 0, 0, 44, 2.6);
    for (let j = 0; j < 16; j++)
      glints[1].add(kiss.x + rnd(-1, 1), kiss.z + rnd(-1, 1));
    for (let j = 0; j < 20; j++)
      flakes.add(kiss.x + rnd(-1.3, 1.3), kiss.z + rnd(-1.3, 1.3));
    say(`Beso ${kiss.n} de ${kiss.total} · te lo debo`, 2.8);
  }
  updateGuide(t, (guideT += dt));
  updateKisses(t);
  updateLetters(t);
  if (
    !arriving &&
    (Math.hypot(x - DOOR.x, z - DOOR.z) < 12 || z <= -GOAL + 3)
  ) {
    arriving = true;
    arriveT = 0;
    arriveFrom.copy(cam.position);
    say('Has llegado', 6);
    for (const id of ['help', 'bar', 'chars']) {
      const el = document.getElementById(id);
      if (el) el.style.opacity = '0';
    }
    window.setTimeout(() => window.dispatchEvent(new CustomEvent('rio:arrive')), 1300);
  }

  const score = document.getElementById('score');
  if (score)
    score.textContent = `${Math.round(dist)} m · BESO ${getLettersFound()}/${lettersTotal}`;
  const kissesEl = document.getElementById('kisses');
  if (kissesEl) kissesEl.textContent = `Besos ${getKissesFound()}/${kissesTotal}`;
  const fill = document.getElementById('prog-fill');
  if (fill) fill.style.width = `${Math.min(100, (dist / GOAL) * 100).toFixed(1)}%`;

  if (arriving) {
    arriveT += dt;
    const k = Math.min(1, arriveT / 3.6),
      e = k * k * (3 - 2 * k);
    cineCam.set(DOOR.x + 4.6, 4.4, DOOR.z + 16);
    cineLook.set(DOOR.x, 2.6, DOOR.z - 2);
    cam.position.lerpVectors(arriveFrom, cineCam, e);
    cam.lookAt(cineLook);
  } else {
    look.lerp(hit.set(x + vx * 0.4, 0, z + vz * 0.4 - 1), 1 - Math.exp(-2.5 * dt));
    cam.position.set(look.x + 12, 25, look.z + 25);
    cam.lookAt(look);
  }
  sun.position.set(x - 26, 23, z - 4);
  sun.target.position.set(x, 0, z);
  ren.render(scene, cam);
}

export function startGame() {
  if (running) return;
  stopped = false;
  const host = document.getElementById('game-stage');
  if (host && ren.domElement.parentElement !== host) host.prepend(ren.domElement);
  bindCharUi();
  clock.getDelta();
  running = true;
  requestAnimationFrame(tick);
}

export function stopGame() {
  running = false;
  stopped = true;
  if (gain) gain.gain.value = 0;
  if (ac) {
    try {
      ac.suspend();
    } catch (e) {}
  }
  try {
    ren.domElement.remove();
  } catch (e) {}
}
