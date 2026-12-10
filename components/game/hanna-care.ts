// @ts-nocheck
// Cuidado de Hanna en el mundo infinito: hambre, huesos y retrato en el HUD.
// El hambre baja según lo que corre la jugadora y se recupera dándole huesos.
const MAX = 100;
const START = 72;
const FEED = 32; // hambre que recupera cada hueso
export const HANNA_HUNGRY = 60; // por debajo de esto pide comida

const FACE_SRC = '/facehanna.png'; // retrato real de Hanna, ya centrado

let hunger = START;
let bones = 0;
let fedT = 0;
let uiT = 0;
let els: any = null;

function cacheEls() {
  els = {
    widget: document.getElementById('hanna-widget'),
    mood: document.getElementById('hanna-mood'),
    fill: document.getElementById('hanna-hunger-fill'),
    count: document.getElementById('hanna-bone-count'),
    img: document.getElementById('hanna-face-img'),
  };
  return els;
}

function sync() {
  if (!els) cacheEls();
  const w = els && els.widget;
  if (!w) return;
  const h = Math.round(hunger);
  if (els.fill) els.fill.style.width = `${h}%`;
  if (els.count) els.count.textContent = String(bones);
  if (els.mood)
    els.mood.textContent = h >= 60 ? 'Feliz' : h >= 30 ? 'Con hambre' : 'Muy hambrienta';
  w.classList.toggle('hungry', hunger < HANNA_HUNGRY);
  w.classList.toggle('very', hunger < 30);
  w.classList.toggle('fed', fedT > 0);
}

export function initHannaCare() {
  cacheEls();
  if (els.img) {
    if (els.img.getAttribute('src') !== FACE_SRC) els.img.src = FACE_SRC;
    els.img.classList.add('ready');
  }
  sync();
}

export function resetHannaCare() {
  hunger = START;
  bones = 0;
  fedT = 0;
  sync();
}

export function getHannaBones() {
  return bones;
}

export function isHannaHungry() {
  return hunger < HANNA_HUNGRY;
}

export function addHannaBones(n = 1) {
  bones += n;
  sync();
}

// da de comer un hueso: solo si lleva alguno y no está llena
export function feedHanna() {
  if (bones <= 0 || hunger >= MAX) return false;
  bones -= 1;
  hunger = Math.min(MAX, hunger + FEED);
  fedT = 2.4;
  sync();
  return true;
}

export function updateHannaCare(dt: number, sp: number) {
  // el estómago se vacía en proporción a lo que corre, sin ser excesivo
  hunger = Math.max(0, hunger - dt * (0.04 + Math.max(0, sp) * 0.022));
  if (fedT > 0) fedT = Math.max(0, fedT - dt);
  uiT -= dt;
  if (uiT <= 0) {
    uiT = 0.25;
    sync();
  }
}
