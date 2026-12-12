// @ts-nocheck
import * as T from 'three';
import { R, rnd, L, ren, scene, cam, sun, cx, hw, setRiverShape } from './core';
import { wind, chunks, islands, TAU, makeChunk, dropChunk, setEndlessWorld, waterAt, updateTownCulling } from './world';
import { girl, pivot, body, arms, legs, knees, feet as ankles, scarf, neck, mirror, parts, mparts } from './skater';
import { charUpdate, isClassic, isRigged, bindCharUi, preloadAlejandra, setMultiplayerLook, getRigBlades, getRigHand, setMode, setRigSource, ensureLocalSledClips, isAlejandraReady, boostNextGetUp, getLocalRigRoot, getWardrobeColors as readWardrobeColors, setWardrobeColor as applyWardrobeColor, resetWardrobeColors, getRigClip } from './characters';
import { loadSled, setSledVisible, getSledRails } from './sled';
import { pollGamepad } from './gamepad';
import {
  initSteps,
  skateSteps,
  bladeStep,
  startSitSound,
  stopSitSound,
  skateGlide,
  stopGlide,
  landImpact,
  startWind,
  stopWind,
  grindSound,
  rampSound,
  grindHit,
  rampHit,
  stopGrind,
  stopRamp,
} from './audio';
import { bindIceUi, iceMat } from './ice';
import { bindAtmosphereUi, renderFrame, setDynamicFog, pushIntroFog, popIntroFog } from './atmosphere';
import { loadFauna, updateFauna, resetFauna, setGoldenCompanion, getHannaFaceInfo, setHannaFocus, hannaLoveBurst, setFaunaVisible } from './fauna';
import { initHannaCare, resetHannaCare, updateHannaCare, isHannaHungry, getHannaBones, feedHanna } from './hanna-care';
import { updateHannaBones, resetHannaBones, createBoneProp } from './hanna-bones';
import { updateValePickup } from './vale-pickup';
import { initLight, updateLight } from './light';
import { bindSoundtrackUi } from '../../lib/soundtrack';
import { showClouds, updateClouds, hideClouds } from './clouds';
import {
  burst,
  flakes,
  glints,
  mark,
  endStroke,
  updateSpray,
  updateMarks,
  updateSnow,
  celebrateTrail,
} from './effects';
import { GOAL, DOOR, STAGES, updateGuide, playHallVideo, stopHallVideo, updateRestaurantDog, setJourneyVisible } from './journey';
import {
  ENDLESS_START,
  endlessCenter,
  endlessHalfWidth,
  biomeAtZ,
  MISSIONS,
  missionValue,
  loadEndlessSave,
  saveEndlessGame,
  clearEndlessSave,
} from './endless';
import {
  lettersTotal,
  getLettersFound,
  getLettersFlags,
  collectLetter,
  updateLetters,
  setLettersVisible,
} from './letters';
import {
  heartsTotal,
  getHeartsFound,
  collectHeart,
  updateHearts,
  setHeartsVisible,
} from './hearts';
import { photoButtons, updatePhotoButtons, setSignsVisible } from './signs';
import { createRail, createQuarter, findGrind, findLaunch, parkNear } from './skatepark';
import { mp } from './multiplayer';
import {
  buildPlazaWorld,
  dropPlazaWorld,
  PLAZA_ISLAND_R,
  PLAZA_LIMIT,
} from './plaza';
import {
  applyMpPlayers,
  applyMpStates,
  updateRemoteSkaters,
  clearRemoteSkaters,
  showRemoteBubble,
  getNearestRemoteInfo,
  DUO_LINK_SIDE,
} from './remote-skaters';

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
  steer = 0,
  dist = 0,
  feet = [null, null],
  ac;
// posiciones mundiales de las cuchillas del modelo 3D para las marcas
const rigBlades = [
  [0, 0, 0],
  [0, 0, 0],
];
// contacto previo de cada cuchilla: el audio del paso suena al apoyar
const bladeGrounded = [false, false];
let bladeGroundedValid = false;
// anticipación del paso: altura previa de cada cuchilla y si ya sonó su golpe
const bladePrevY = [0, 0];
const bladeStepFired = [false, false];
// evita dos golpes casi seguidos si ambos pies coinciden en el apoyo
let bladeStepAt = 0;
let running = false,
  stopped = true,
  arriving = false,
  arriveT = 0,
  arriveSent = false,
  guideT = 0,
  stage = 0,
  photoCine = null,
  // cinemática del vestuario: la cámara se planta de frente para ver el cuerpo
  // entero y se queda ahí hasta que el panel de colores se cierra
  wardrobeCine = null,
  besoDone = false,
  mouseTutShown = false;
let introT = 0,
  introActive = false,
  introRequested = false,
  introDof = 1;
// modo turbo del mundo infinito: 6 clics rápidos lo activan y lo desactivan
let turbo = false,
  turboFx = 0,
  turboIdle = 0,
  clicks = [],
  hannaClicks = [],
  // toques seguidos sobre la propia patinadora: abren el vestuario
  girlClicks = [],
  wardrobeHintShown = false;
// modo infinito: se entra más allá del restaurante y no hay meta
let endlessMode = false,
  // mundo Plaza: pista cuadrada estática, siempre online y sin río
  plazaMode = false,
  distOffset = 0,
  endlessPaused = false,
  endlessTricks = 0,
  endlessMission = 0,
  endlessAllDone = false,
  endlessBiome = '',
  missionStamp = 0,
  endlessFogNear = 65,
  endlessFogFar = 130;
// ritmo de precarga de tramos: evita crear varios chunks en el mismo frame
let chunkTimer = 0;
const endlessFogColor = new T.Color(0x7d93b8),
  endlessFogTarget = new T.Color(),
  endlessSunColor = new T.Color(0xffe9cf),
  endlessSunTarget = new T.Color();
// dirección inicial del sol idéntica al modo normal (x-26, 23, z-4) y radio del giro
const SUN_R = 26.3,
  SUN_AZ0 = Math.atan2(-4, -26);
// ——— puente multijugador: solo actúa cuando el mundo infinito está activo ———
// jugadores de la sala: avisa al momento cuando alguien entra o se va
let mpRoster: Map<string, { name: string; online: boolean }> | null = null;
function announceRoster(players, self) {
  const now = new Map<string, { name: string; online: boolean }>();
  for (const p of players || []) {
    if (!p || !p.id) continue;
    now.set(p.id, { name: p.name || p.id, online: p.online !== false });
  }
  // sin sala propia no hay nada que anunciar y se olvida la lista anterior
  if (!self) {
    mpRoster = null;
    return;
  }
  if (!mpRoster) {
    mpRoster = now;
    return;
  }
  for (const [id, p] of now) {
    if (id === self) continue;
    const prev = mpRoster.get(id);
    if (p.online && (!prev || !prev.online)) say(`${p.name} se ha unido`, 2.4);
  }
  for (const [id, prev] of mpRoster) {
    if (id === self) continue;
    const cur = now.get(id);
    if (prev.online && (!cur || !cur.online)) say(`${prev.name} se ha ido`, 2.4);
  }
  mpRoster = now;
}

mp.onPlayers((players, self) => {
  if (!endlessMode && !plazaMode) return;
  mpSelfId = self || null;
  applyMpPlayers(players, self);
  announceRoster(players, self);
  // en sala todo el mundo va con el modelo 3D teñido de verde según su plaza;
  // al salir se recupera el personaje elegido
  const m = /^p([1-9])$/.exec(String(self || ''));
  const slot = m ? Math.max(0, Math.min(3, Number(m[1]) - 1)) : 0;
  setMultiplayerLook(Array.isArray(players) && players.length > 0 && !!self, slot);
});
mp.onStates((list) => {
  if (!endlessMode && !plazaMode) return;
  applyMpStates(list);
});
mp.onSpawn((spawn) => {
  if (!endlessMode && !plazaMode) return;
  spawnBesideHost(spawn);
});
mp.onSelfJoined(() => {
  if (!endlessMode && !plazaMode) return;
  mp.publishState(localNetState(), true);
});
// los mensajes de la sala aparecen como burbujas sobre el avatar que los envía
mp.onChat((msg) => {
  if ((!endlessMode && !plazaMode) || !msg || msg.self) return;
  showRemoteBubble(msg.id, msg.text);
});
// medición de FPS del contador de la esquina
let fpsCount = 0,
  fpsStamp = performance.now();
const INTRO_LEAD = 2.2,
  INTRO_CUT = 3,
  INTRO_T = 6 + INTRO_LEAD;
const introCloudStart = new T.Vector3(),
  introCamStart = new T.Vector3(),
  introCamMid = new T.Vector3(),
  introPos = new T.Vector3(),
  introTarget = new T.Vector3(),
  introLook = new T.Vector3();
const arriveFrom = new T.Vector3(),
  arriveLook = new T.Vector3(),
  cineCam = new T.Vector3(),
  cineLook = new T.Vector3(),
  cineA = new T.Vector3(),
  cineB = new T.Vector3(),
  cineC = new T.Vector3();

const TRICKS = [
  { key: 'KeyQ', label: 'Spagat' },
  { key: 'KeyE', label: 'Agarre' },
  { key: 'KeyR', label: 'Estrella' },
  { key: 'KeyF', label: 'Biellmann' },
  { key: 'KeyG', label: 'Espiral' },
  { key: 'ArrowUp', label: 'Mortal' },
  { key: 'KeyC', label: 'Camel' },
  { key: 'KeyX', label: 'Sentada' },
  { key: 'Spin', label: 'Giro 360' },
];
// variantes 360 que cuelgan de sus filas en la rueda
const SENTADA_SLOT = TRICKS.findIndex((t) => t.key === 'KeyX');
const STAR_SLOT = TRICKS.findIndex((t) => t.key === 'KeyR');
// piezas del skatepark: rueda propia del mundo infinito, separada de los trucos
const PARK_ITEMS: { spawn: 'rail' | 'quarter'; label: string }[] = [
  { spawn: 'rail', label: 'Barra de grind' },
  { spawn: 'quarter', label: 'Quarter' },
];
// ——— rutinas automáticas: coreografías encadenadas (10-15 s) ———
// cada opción de la rueda calcula su trayectoria y va lanzando trucos sola
const ROUTINES = [
  {
    label: 'Clásica',
    speed: 6.4,
    sway: 2.4,
    swayRate: 0.55,
    steps: [
      { kind: 'glide', dur: 0.6 },
      { kind: 'spiral' },
      { kind: 'glide', dur: 0.5 },
      { kind: 'jump', pose: 'KeyQ', spin: 1 },
      { kind: 'glide', dur: 0.55 },
      { kind: 'spin', spin: 'camel' },
      { kind: 'glide', dur: 0.5 },
      { kind: 'jump', pose: 'KeyF', spin: 1 },
    ],
  },
  {
    label: 'Tornado',
    speed: 7.2,
    sway: 3.4,
    swayRate: 0.8,
    steps: [
      { kind: 'glide', dur: 0.5 },
      { kind: 'jump', pose: 'KeyE', spin: 1 },
      { kind: 'glide', dur: 0.3 },
      { kind: 'jump', flip: 1, spin: 1 },
      { kind: 'glide', dur: 0.4 },
      { kind: 'spin', spin: 'sit' },
      { kind: 'glide', dur: 0.45 },
      { kind: 'jump', pose: 'KeyQ', spin: 1 },
      { kind: 'glide', dur: 0.35 },
      { kind: 'spin', spin: 'camel' },
    ],
  },
  {
    label: 'Estrella',
    speed: 6.8,
    sway: 2.9,
    swayRate: 0.7,
    steps: [
      { kind: 'glide', dur: 0.45 },
      { kind: 'jump', pose: 'KeyR', spin: 1 },
      { kind: 'glide', dur: 0.35 },
      { kind: 'jump', pose: 'KeyF', spin: 1 },
      { kind: 'glide', dur: 0.4 },
      { kind: 'spiral' },
      { kind: 'glide', dur: 0.35 },
      { kind: 'spin', spin: 'sit' },
      { kind: 'glide', dur: 0.3 },
      { kind: 'jump', flip: 1, spin: 1 },
    ],
  },
];
// rueda del trineo: reutiliza la rueda de trucos para previsualizar sus clips
const SLED_ACTIONS = [
  { clip: 'sled_grab', label: 'Agarrar' },
  { clip: 'sled_mount', label: 'Montar' },
  { clip: 'sled_ride', label: 'Deslizar' },
  { clip: 'sled_uphill', label: 'Subida' },
  { clip: 'sled_downhill', label: 'Bajada' },
  { clip: 'sled_dismount', label: 'Bajarse' },
];
const SLED_ACTION_T: Record<string, number> = {
  sled_grab: 0.8,
  sled_mount: 1.6,
  sled_ride: 1.8,
  sled_uphill: 1.6,
  sled_downhill: 1.6,
  sled_dismount: 1.8,
};
let menuOpen = false,
  menuIndex = 0,
  // variante 360 seleccionada en la rueda: '' | 'sit' | 'star'
  menuSub: '' | 'sit' | 'star' = '',
  parkOpen = false,
  parkIndex = 0,
  routineOpen = false,
  routineIndex = 0,
  routine = null,
  routineActing = false,
  wheelCenterX = 0,
  wheelCenterY = 0,
  wheelSize = 340,
  menuFollowStamp = 0,
  // marca del primer clic central para detectar el doble clic de rutinas
  parkClickStamp = 0;
const menuPoint = new T.Vector3();

function wheelRows(menuId: string) {
  return document.querySelectorAll<HTMLElement>(`#${menuId} .trick-row`);
}
function markWheelRows(menuId: string, active: number) {
  wheelRows(menuId).forEach((r, i) => r.classList.toggle('on', i === active));
}
// coloca una variante 360 y el hilo que la une a su fila
function placeSub(
  subId: string,
  linkId: string,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
) {
  const sub = document.getElementById(subId);
  if (sub) {
    sub.style.left = `${x2}%`;
    sub.style.top = `${y2}%`;
  }
  const line = document.querySelector(`#${linkId} line`) as SVGLineElement | null;
  if (line) {
    line.setAttribute('x1', x1.toFixed(2));
    line.setAttribute('y1', y1.toFixed(2));
    line.setAttribute('x2', x2.toFixed(2));
    line.setAttribute('y2', y2.toFixed(2));
  }
}
// reparte las filas visibles en un círculo alrededor de la patinadora
function layoutWheel(menuId: string) {
  const rows = [...wheelRows(menuId)].filter((r) => r.style.display !== 'none');
  const n = rows.length || 1;
  rows.forEach((row, i) => {
    const a = -Math.PI / 2 + (i * Math.PI * 2) / n;
    row.style.left = `${50 + Math.cos(a) * 44}%`;
    row.style.top = `${50 + Math.sin(a) * 44}%`;
  });
  if (menuId === 'trick-menu' && activeWheel() === TRICKS) {
    // en móvil las variantes 360 se separan un poco más hacia fuera
    const mobile = document
      .getElementById('game-stage')
      ?.classList.contains('game-mobile');
    const subR = mobile ? 57 : 54;
    // sentada: su 360 va hacia fuera en diagonal para no taparla
    const aSit = -Math.PI / 2 + (SENTADA_SLOT / TRICKS.length) * Math.PI * 2;
    const aSitSub = aSit + 0.12;
    placeSub(
      'trick-sub',
      'trick-sub-link',
      50 + Math.cos(aSit) * 44,
      50 + Math.sin(aSit) * 44,
      50 + Math.cos(aSitSub) * subR,
      50 + Math.sin(aSitSub) * subR,
    );
    // estrella: su 360 va fuera del aro, tan cerca como el de la sentada,
    // pero colgando hacia abajo
    const aStar = -Math.PI / 2 + (STAR_SLOT / TRICKS.length) * Math.PI * 2;
    const aStarSub = aStar + 0.14;
    placeSub(
      'trick-sub-star',
      'trick-sub-star-link',
      50 + Math.cos(aStar) * 44,
      50 + Math.sin(aStar) * 44,
      50 + Math.cos(aStarSub) * subR,
      50 + Math.sin(aStarSub) * subR,
    );
  }
}
// la rueda muestra trucos o, solo mientras se va en trineo, sus animaciones
const activeWheel = () =>
  sledRiding || (duoId && duoRole === 'ride') ? SLED_ACTIONS : TRICKS;
function refreshWheelRows() {
  const items = activeWheel();
  wheelRows('trick-menu').forEach((row, i) => {
    const item = items[i];
    row.style.display = item ? '' : 'none';
    if (item) row.textContent = item.label;
  });
  // las variantes 360 solo existen en la rueda de trucos
  const show = items === TRICKS;
  for (const id of ['trick-sub', 'trick-sub-star']) {
    const el = document.getElementById(id);
    if (el) el.style.display = show ? 'block' : 'none';
  }
  for (const id of ['trick-sub-link', 'trick-sub-star-link']) {
    const el = document.getElementById(id);
    if (el) el.style.display = show ? 'block' : 'none';
  }
}
// vista previa del clip elegido; montar/bajarse hacen la acción real
function performSledFromMenu() {
  const item = SLED_ACTIONS[menuIndex];
  if (!item) return;
  if (!sledRiding) {
    setSledRide(true);
    return;
  }
  if (item.clip === 'sled_dismount') {
    setSledRide(false);
    return;
  }
  sledDemo = { clip: item.clip, t: SLED_ACTION_T[item.clip] || 1.5 };
  say(item.label, 1.4);
}
function setTrickMenu(open: boolean) {
  if (stopped || arriving || routine) open = false;
  const menu = document.getElementById('trick-menu');
  if (!menu) {
    menuOpen = false;
    return;
  }
  if (open) setParkMenu(false);
  if (open) setRoutineMenu(false);
  menuOpen = open;
  menu.classList.toggle('open', open);
  menu.setAttribute('aria-hidden', String(!open));
  // las variantes 360 se deseleccionan al abrir o cerrar la rueda
  menuSub = '';
  for (const id of ['trick-sub', 'trick-sub-star']) {
    const el = document.getElementById(id);
    if (el) {
      el.classList.remove('on');
      if (!open) el.style.display = 'none';
    }
  }
  if (!open)
    for (const id of ['trick-sub-link', 'trick-sub-star-link']) {
      const el = document.getElementById(id);
      if (el) el.style.display = 'none';
    }
  if (open) {
    refreshWheelRows();
    menuIndex = Math.min(menuIndex, activeWheel().length - 1);
    markWheelRows('trick-menu', menuIndex);
    layoutWheel('trick-menu');
    positionWheel('trick-menu');
    menuFollowStamp = performance.now();
  }
}
function setParkMenu(open: boolean) {
  if (!endlessMode || stopped || arriving || routine) open = false;
  const menu = document.getElementById('park-menu');
  if (!menu) {
    parkOpen = false;
    return;
  }
  if (open) setTrickMenu(false);
  if (open) setRoutineMenu(false);
  parkOpen = open;
  menu.classList.toggle('open', open);
  menu.setAttribute('aria-hidden', String(!open));
  if (open) {
    markWheelRows('park-menu', parkIndex);
    layoutWheel('park-menu');
    positionWheel('park-menu');
    menuFollowStamp = performance.now();
  }
}
// tercera rueda: coreografías automáticas (solo mundo infinito)
function setRoutineMenu(open: boolean) {
  if (!endlessMode || stopped || arriving || routine) open = false;
  const menu = document.getElementById('routine-menu');
  if (!menu) {
    routineOpen = false;
    return;
  }
  if (open) {
    setTrickMenu(false);
    setParkMenu(false);
  }
  routineOpen = open;
  menu.classList.toggle('open', open);
  menu.setAttribute('aria-hidden', String(!open));
  if (open) {
    markWheelRows('routine-menu', routineIndex);
    layoutWheel('routine-menu');
    positionWheel('routine-menu');
    menuFollowStamp = performance.now();
  }
}
// devuelve la fila apuntada con el ratón (-1 en la zona muerta central)
function wheelSlot(clientX: number, clientY: number, n: number) {
  const dx = clientX - wheelCenterX,
    dy = clientY - wheelCenterY;
  // zona muerta en el centro: la patinadora se ve a través del hueco
  if (Math.hypot(dx, dy) < 34) return -1;
  const slot = Math.round(((Math.atan2(dy, dx) + Math.PI / 2) / (Math.PI * 2)) * n);
  return ((slot % n) + n) % n;
}
// apuntar a una pompa 360 (o hacia su zona) la marca como seleccionada
function overSub(id: string, clientX: number, clientY: number) {
  const el = document.getElementById(id);
  if (!el || el.style.display === 'none') return false;
  const r = el.getBoundingClientRect();
  const pad = 12;
  return (
    clientX >= r.left - pad &&
    clientX <= r.right + pad &&
    clientY >= r.top - pad &&
    clientY <= r.bottom + pad
  );
}
function updateTrickMenuSelection(clientX: number, clientY: number) {
  if (!menuOpen) return;
  const items = activeWheel();
  const slot = wheelSlot(clientX, clientY, items.length);
  const dist = Math.hypot(clientX - wheelCenterX, clientY - wheelCenterY);
  let next: '' | 'sit' | 'star' = '';
  if (items === TRICKS) {
    // la estrella cuelga por debajo: vale apuntar a su pompa o al sector de abajo
    const pointerAngle = Math.atan2(clientY - wheelCenterY, clientX - wheelCenterX);
    const aStar = -Math.PI / 2 + (STAR_SLOT / TRICKS.length) * Math.PI * 2;
    let relStar = pointerAngle - aStar;
    relStar = Math.atan2(Math.sin(relStar), Math.cos(relStar));
    if (overSub('trick-sub-star', clientX, clientY) || (slot === STAR_SLOT && relStar > 0.1))
      next = 'star';
    // la sentada la tiene hacia fuera: vale apuntar a su pompa o salir del aro
    else if (
      overSub('trick-sub', clientX, clientY) ||
      (slot === SENTADA_SLOT && dist > wheelSize * 0.48)
    )
      next = 'sit';
  }
  if (next !== menuSub) {
    menuSub = next;
    document.getElementById('trick-sub')?.classList.toggle('on', next === 'sit');
    document.getElementById('trick-sub-star')?.classList.toggle('on', next === 'star');
  }
  if (next) {
    menuIndex = next === 'sit' ? SENTADA_SLOT : STAR_SLOT;
    markWheelRows('trick-menu', -1);
    return;
  }
  if (slot < 0) return;
  menuIndex = slot;
  markWheelRows('trick-menu', menuIndex);
}
function updateParkMenuSelection(clientX: number, clientY: number) {
  if (!parkOpen) return;
  const slot = wheelSlot(clientX, clientY, PARK_ITEMS.length);
  if (slot < 0 || slot === parkIndex) return;
  parkIndex = slot;
  markWheelRows('park-menu', parkIndex);
}
function updateRoutineMenuSelection(clientX: number, clientY: number) {
  if (!routineOpen) return;
  const slot = wheelSlot(clientX, clientY, ROUTINES.length);
  if (slot < 0 || slot === routineIndex) return;
  routineIndex = slot;
  markWheelRows('routine-menu', routineIndex);
}
function positionWheel(menuId: string) {
  const menu = document.getElementById(menuId);
  if (!menu) return;
  const size = Math.round(
    Math.min(420, Math.max(270, Math.min(innerWidth, innerHeight) * 0.62)),
  );
  wheelSize = size;
  const px = `${size}px`;
  if (menu.style.width !== px) {
    menu.style.width = px;
    menu.style.height = px;
  }
  cam.updateMatrixWorld();
  menuPoint.set(x, 1.2 + Math.min(1.2, y), z).project(cam);
  const sx = (menuPoint.x * 0.5 + 0.5) * innerWidth;
  const sy = (-menuPoint.y * 0.5 + 0.5) * innerHeight;
  const margin = 38;
  const left = Math.max(margin, Math.min(innerWidth - size - margin, sx - size / 2));
  const top = Math.max(margin, Math.min(innerHeight - size - margin, sy - size / 2));
  menu.style.left = `${left}px`;
  menu.style.top = `${top}px`;
  wheelCenterX = left + size / 2;
  wheelCenterY = top + size / 2;
}
function performTrickFromMenu() {
  if (sledRiding || (duoId && duoRole === 'ride')) {
    performSledFromMenu();
    setTrickMenu(false);
    return;
  }
  // variantes 360: sentada girando sola u estrella con giro completo
  if (menuSub === 'sit') {
    startGroundSpin('sit', true);
    setTrickMenu(false);
    return;
  }
  if (menuSub === 'star') {
    performStarSpin();
    setTrickMenu(false);
    return;
  }
  const t = TRICKS[menuIndex];
  if (t?.key) trick(t.key);
  setTrickMenu(false);
}
// estrella mientras se da un giro completo en el aire
function performStarSpin() {
  trick('KeyR');
  if (!air) return;
  air.goal += TAU;
  // la pose de estrella se mantiene durante todo el giro
  if (air.pose === 'KeyR') air.pt = Math.max(air.pt, 0.95);
}
function performParkFromMenu() {
  const item = PARK_ITEMS[parkIndex];
  if (item) spawnParkAhead(item.spawn);
  setParkMenu(false);
}
// coloca una pieza del skatepark delante de la patinadora
function spawnParkAhead(kind: 'rail' | 'quarter') {
  if (!endlessMode) return;
  const fx = Math.sin(h),
    fz = Math.cos(h);
  // ningún tramo de la pieza puede caer sobre un islote ni sobre agua abierta
  const blocked = (ax, az, bx, bz, pad) => {
    for (const a of islands) {
      const ex = bx - ax,
        ez = bz - az,
        l2 = ex * ex + ez * ez || 1,
        u = Math.max(0, Math.min(1, ((a.x - ax) * ex + (a.z - az) * ez) / l2));
      if (Math.hypot(a.x - (ax + ex * u), a.z - (az + ez * u)) < a.r + pad) return true;
    }
    for (let i = 0; i <= 6; i++) {
      const u = i / 6;
      if (waterAt(ax + (bx - ax) * u, az + (bz - az) * u)) return true;
    }
    return false;
  };
  for (const ahead of [10, 16, 22]) {
    const px = x + fx * ahead,
      pz = z + fz * ahead;
    const lim = Math.max(0, hw(pz) - 1.5),
      sx = cx(pz) + Math.max(-lim, Math.min(lim, px - cx(pz)));
    if (kind === 'rail') {
      const len = 12;
      if (blocked(sx - fx * len * 0.5, pz - fz * len * 0.5, sx + fx * len * 0.5, pz + fz * len * 0.5, 0.9))
        continue;
      createRail(scene, sx, pz, h, len, Math.floor(pz / L));
    } else {
      const ry = Math.atan2(-fz, fx),
        qx = Math.cos(ry),
        qz = -Math.sin(ry);
      if (blocked(sx, pz, sx + qx * 2.6, pz + qz * 2.6, 2)) continue;
      createQuarter(scene, sx, pz, ry, Math.floor(pz / L));
    }
    say(kind === 'rail' ? 'Barra de grind colocada' : 'Quarter colocado', 1.8);
    return;
  }
  say('No hay hueco despejado, prueba más adelante', 2);
}

// ——— rutinas automáticas: piloto, trayectoria y coreografía ———
// devuelve true si el punto cae sobre agua abierta o demasiado cerca de un islote
function routineBlocked(px, pz, pad) {
  if (waterAt(px, pz)) return true;
  if (parkNear(px, pz, pad + 0.6)) return true;
  for (const a of islands)
    if (Math.hypot(a.x - px, a.z - pz) < a.r + pad) return true;
  return false;
}

// deja que la rutina use las acciones normales sin que el jugador las bloquee
function autoAct(fn) {
  routineActing = true;
  try {
    fn();
  } finally {
    routineActing = false;
  }
}

function startRoutine(def) {
  if (!endlessMode || stopped || arriving || introActive || photoCine) return;
  if (routine) {
    say('Ya hay una rutina en curso', 1.6);
    return;
  }
  if (sledRiding) {
    say('Bájate del trineo para la rutina', 1.8);
    return;
  }
  if (duoId) {
    say('Suelta la mano para la rutina', 1.8);
    return;
  }
  if (fallen || waterT > 0) {
    say('Espera a recuperarte', 1.8);
    return;
  }
  if (y > 0.02 || air) {
    say('Aterriza para empezar la rutina', 1.8);
    return;
  }
  if (grind) grind = null;
  if (ramp) ramp = null;
  endGroundSpin(true);
  spiral = -1;
  fakie = false;
  fakieT = 0;
  fakieVis = 0;
  y = 0;
  vy = 0;
  tilt = 0;
  gyaw = 0;
  turbo = false;
  turboIdle = 0;
  ptr = null;
  gestureEnd();
  const sp = Math.hypot(vx, vz);
  routine = {
    def,
    i: 0,
    stepT: 0,
    elapsed: 0,
    speed: Math.max(3, Math.min(8, sp || 4)),
    launched: false,
    settle: 0,
    seed: R() * TAU,
  };
  setRoutineMenu(false);
  say(`Rutina ${def.label}`, 1.6, true);
}

function routineNext() {
  if (!routine) return;
  routine.i++;
  routine.stepT = 0;
  routine.launched = false;
  routine.settle = 0;
  if (routine.i >= routine.def.steps.length) finishRoutine();
}

function finishRoutine() {
  if (!routine) return;
  const label = routine.def.label;
  routine = null;
  routineActing = false;
  points += 300;
  if (endlessMode) endlessTricks += 2;
  say(`Rutina ${label} completada  +300`, 2.6, true);
  ptr = null;
  gestureEnd();
}

function cancelRoutine(silent = false) {
  if (!routine) return;
  routine = null;
  routineActing = false;
  if (!silent) say('Rutina cancelada', 1.8);
}

// trayectoria: busca un punto seguro delante y gira hacia él con suavidad
function routinePath(dt) {
  const def = routine.def,
    step = def.steps[routine.i],
    slow = step && (step.kind === 'spin' || step.kind === 'spiral'),
    target = slow ? Math.min(def.speed, 4.8) : def.speed;
  routine.speed += (target - routine.speed) * (1 - Math.exp(-2.2 * dt));

  if (!air) {
    const look = 9 + routine.speed * 1.4,
      tz = z - look,
      lim = Math.max(0.5, hw(tz) - 3),
      wave = Math.sin(routine.elapsed * def.swayRate + routine.seed) * def.sway;
    let tx = cx(tz) + Math.max(-lim, Math.min(lim, wave));
    if (routineBlocked(tx, tz, 1.1)) {
      const alt = cx(tz) - Math.max(-lim, Math.min(lim, wave));
      if (!routineBlocked(alt, tz, 1.1)) tx = alt;
      else {
        // último recurso: buscar un lateral libre dentro del cauce
        let free = false;
        for (const off of [3.2, -3.2, 5.2, -5.2]) {
          const cand = cx(tz) + Math.max(-lim, Math.min(lim, off));
          if (!routineBlocked(cand, tz, 1.1)) {
            tx = cand;
            free = true;
            break;
          }
        }
        if (!free) tx = cx(tz);
      }
    }
    const desired = Math.atan2(tx - x, tz - z),
      delta = Math.atan2(Math.sin(desired - h), Math.cos(desired - h)),
      // en una pirueta el rumbo se corrige más despacio para no romper el giro
      turnMax = (groundSpin ? 0.7 : 2.1) * dt;
    h += Math.max(-turnMax, Math.min(turnMax, delta));
    // inclinación del cuerpo acompañando la curva
    const want = Math.max(-1, Math.min(1, delta * 1.6));
    steer += (want - steer) * (1 - Math.exp(-6 * dt));
  } else {
    steer *= Math.exp(-6 * dt);
  }
  vx = Math.sin(h) * routine.speed;
  vz = Math.cos(h) * routine.speed;
}

// avanza la coreografía: cada paso espera a que el anterior termine de verdad
function updateRoutine(dt) {
  if (!routine) return;
  if (fallen || waterT > 0 || introActive || photoCine) {
    cancelRoutine(true);
    return;
  }
  routine.elapsed += dt;
  routine.stepT += dt;
  routinePath(dt);

  const step = routine.def.steps[routine.i];
  if (!step) {
    finishRoutine();
    return;
  }
  if (step.kind === 'glide') {
    if (routine.stepT >= step.dur) routineNext();
    return;
  }
  // red de seguridad: ningún paso debe colgar la rutina para siempre
  if (routine.stepT > 10) {
    routineNext();
    return;
  }
  if (step.kind === 'jump') {
    if (!routine.launched) {
      if (!air && y === 0 && !groundSpin) {
        routine.launched = true;
        routine.settle = 0;
        autoAct(() => {
          jump();
          if (step.pose) trick(step.pose);
          if (step.spin) trick('Spin');
          if (step.flip) trick(step.flip > 0 ? 'ArrowUp' : 'ArrowDown');
        });
      }
    } else if (!air) {
      routine.settle += dt;
      if (routine.settle > 0.35) routineNext();
    }
    return;
  }
  if (step.kind === 'spin') {
    if (!routine.launched) {
      if (!air && y === 0 && !groundSpin) {
        routine.launched = true;
        routine.settle = 0;
        autoAct(() => startGroundSpin(step.spin, step.spin === 'sit'));
      }
    } else if (!groundSpin) {
      routine.settle += dt;
      if (routine.settle > 0.3) routineNext();
    }
    return;
  }
  if (step.kind === 'spiral') {
    if (!routine.launched) {
      if (!air && y === 0 && !groundSpin && !grind && !ramp) {
        routine.launched = true;
        routine.settle = 0;
        autoAct(() => trick('KeyG'));
      }
    } else if (spiral < 0) {
      routine.settle += dt;
      if (routine.settle > 0.25) routineNext();
    }
  }
}

function performRoutineFromMenu() {
  const def = ROUTINES[routineIndex];
  setRoutineMenu(false);
  if (def) startRoutine(def);
}

function sound() {
  if (ac) {
    ac.resume();
    return;
  }
  try {
    // solo sonido de pasos/cuchillas: sin ruido ambiente de fondo
    ac = new AudioContext();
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
  // fakie: tras caer a 180° con el Biellmann se sigue deslizando de espaldas;
  // fakieT mide cuánto lleva así y fakieVis es el giro visual al salir
  fakie = false,
  fakieT = 0,
  fakieVis = 0,
  // flexión actual de cada rodilla (se suaviza con ~70 ms de transición)
  kneeBend = [0.12, 0.12];
// caída al agua del hielo roto: temporizador de hundimiento y último punto
// seguro sobre el que reaparecer (el río infinito lo actualiza a cada paso)
const WATER_FALL = 0.9;
let waterT = 0,
  safeX = 0,
  safeZ = 0,
  safeH = Math.PI;
// espiral: truco de suelo sobre una sola pierna (-1 = inactivo)
let spiral = -1;
// repetir la espiral suma segundos a la duración en curso, sin reiniciar la pose
const SPIRAL_DUR = 4.5,
  SPIRAL_FADE = 0.4,
  SPIRAL_EXTRA = 3;
let spiralDur = SPIRAL_DUR,
  spiralW = 0;
// piruetas de suelo: camel (pierna libre atrás) y sentada (posición baja)
// las velocidades se calculan para que la pirueta termine en vueltas completas
// (5 giros) y la dirección de avance no cambie al salir del truco
const GROUND_SPINS = {
  camel: { duration: 3.7, speed: 9.308, points: 180, label: 'Pirueta camel' },
  sit: { duration: 3.1, speed: 11.321, points: 160, label: 'Pirueta sentada' },
};
// repetir la sentada suma segundos a la pirueta en curso
const SPIN_EXTRA = 3;
let groundSpin = null;
// ——— modo trineo: descenso infinito por balance (solo /seguir) ———
const SLED_MOUNT_T = 1.6,
  SLED_DISMOUNT_T = 1.8;
let sledMode = false,
  sledRiding = false,
  sledPhase = '',
  sledT = 0,
  // clip elegido en la rueda del trineo (vista previa temporal)
  sledDemo = null,
  // acumulador de nieve levantada por las cuchillas del trineo
  sledFx = 0,
  // balanceo lateral con inercia del trineo (sensación de gravedad)
  sledRoll = 0,
  sledRollV = 0;
// velocidad angular actual de la sentada y último puntero del ratón para
// derivar la velocidad del arrastre (rápido = gira rápido, lento = gira lento)
let sitSpinVel = 0,
  sitPtrX = 0,
  sitPtrOn = false;
// acumuladores del rastro de nieve propio de la camel
let camelFx = 0,
  camelSparkFx = 0;
// estado del grind: barra, avance sobre ella y chispas
let grind = null,
  // estado del quarter: recorrido sobre la curva y ángulo de inclinación
  ramp = null,
  tilt = 0,
  // giro lateral del cuerpo en el grind de lado
  gyaw = 0;
// cola de frases del toast: ninguna se corta; cada una termina su tiempo
let sayUntil = 0,
  sayKey = null,
  sayNow = null,
  sayQueue: { m: string; s: number; big: boolean; key?: string }[] = [];
function showSay(m, s, big, key = null) {
  const t = document.getElementById('toast');
  sayNow = { m, s, big, key };
  sayUntil = performance.now() + s * 1000;
  sayKey = key;
  if (!t) return;
  t.classList.toggle('big', big);
  t.textContent = m;
  t.style.animation = 'none';
  void t.offsetWidth;
  t.style.animation = `toast-life ${s}s ease forwards`;
}
// ——— HUD y cinemática de entrada ———
// el bloque de información (metros, BESO, corazones…) se oculta hasta que
// termina la cinemática del principio y luego entra con un fundido
function setHudIntroHidden(hidden) {
  const hud = document.getElementById('hud');
  if (hud) hud.style.opacity = hidden ? '0' : '1';
}
function say(m, s = 1.6, big = false, key = null) {
  // durante la cinemática de llegada no se muestra ningún mensaje encima
  if (arriving) return;
  // en las cinemáticas de los carteles las frases esperan a que terminen
  if (photoCine) {
    sayQueue.push({ m, s, big, key });
    return;
  }
  const now = performance.now();
  // una misma frase viva (los combos del aire) se refresca en su sitio
  if (key && key === sayKey && now < sayUntil) {
    showSay(m, s, big, key);
    return;
  }
  if (now < sayUntil || sayQueue.length) {
    // si el combo ya estaba en cola, se actualiza sin ocupar otro turno
    if (key)
      for (let i = sayQueue.length - 1; i >= 0; i--)
        if (sayQueue[i].key === key) {
          sayQueue[i] = { m, s, big, key };
          return;
        }
    sayQueue.push({ m, s, big, key });
    return;
  }
  showSay(m, s, big, key);
}
// el contador de corazones entra en la misma cola que el resto de frases
function sayCount(m, s = 1.5) {
  say(m, s);
}
// corta cualquier frase en curso y vacía la cola (cinemática de llegada)
function hideSay() {
  const t = document.getElementById('toast');
  if (t) {
    t.style.animation = 'none';
    t.textContent = '';
  }
  sayUntil = 0;
  sayKey = null;
  sayNow = null;
  sayQueue.length = 0;
}
// oculta el toast al entrar en una cinemática de cartel, sin perder las frases:
// la que estaba a medias vuelve a la cola para salir después
function pauseSay() {
  const t = document.getElementById('toast'),
    now = performance.now();
  if (sayNow && now < sayUntil) {
    const remain = Math.max(0.6, (sayUntil - now) / 1000);
    sayQueue.unshift({ ...sayNow, s: remain });
  }
  if (t) {
    t.style.animation = 'none';
    t.textContent = '';
  }
  sayUntil = 0;
  sayKey = null;
  sayNow = null;
}
function add(n, p) {
  air.list.push([n, p]);
  say(air.list.map((a) => a[0]).join(' + '), 1.6, false, 'combo');
  if (endlessMode) endlessTricks++;
}
// ——— modo infinito: estado, misiones, niebla, sol y guardado ———
function endlessMeters() {
  return Math.max(0, Math.round(dist - distOffset));
}
function syncEndlessBiome() {
  const b = biomeAtZ(z);
  endlessBiome = b.name;
  endlessFogNear = b.fogNear;
  endlessFogFar = b.fogFar;
  endlessFogColor.setHex(b.fogColor);
  setDynamicFog(endlessFogNear, endlessFogFar, endlessFogColor);
  const el = document.getElementById('biome');
  if (el) el.textContent = b.name;
}
function placeEndlessCamera() {
  look.set(x, 0, z - 3);
  cam.position.set(look.x + 12, 25, look.z + 25);
  cam.lookAt(look);
}
// cámara de la Plaza: mismo encuadre que finito e infinito para que la
// profundidad de campo se comporte exactamente igual
function placePlazaCamera() {
  look.set(x, 0, z - 3);
  cam.position.set(look.x + 12, 25, look.z + 25);
  cam.lookAt(look);
}
// activa o retira el decorado del río: la Plaza debe quedar aislada, sin
// carteles, corazones, rastro, restaurante ni perro compartiendo escena
function setRiverWorldVisible(visible) {
  setJourneyVisible(visible);
  setLettersVisible(visible);
  setHeartsVisible(visible);
  setSignsVisible(visible);
  setFaunaVisible(visible);
}
function primeEndlessChunks() {
  const cur = Math.floor(z / L);
  // los cercanos se crean ya; los dos tramos extra los va pidiendo el bucle
  for (const i of [cur, cur - 1, cur - 2, cur + 1]) if (!chunks.has(i)) makeChunk(i);
  for (const i of [...chunks.keys()]) if (i < cur - 5 || i > cur + 3) dropChunk(i);
}
// ——— pareja de la mano en el multijugador ———
let mpSelfId: string | null = null,
  duoId: string | null = null,
  duoLead = false,
  // '' = de la mano, 'drive' = conductor del trineo, 'ride' = pasajero
  duoRole: '' | 'drive' | 'ride' = '',
  duoLinked = false,
  duoPairT = 0,
  duoCircleT = 0,
  duoPartnerC = 0,
  duoMatchT = 0,
  duoCooldown = 0,
  duoRingEl = null,
  duoRingOn = false,
  // velocidad del compañero mientras se va de la mano: el seguidor la usa
  // para animar el cuerpo aunque su velocidad física sea 0
  duoPartnerSp = 0;
const duoRingP = new T.Vector3();
const DUO_NEAR = 3.4; // distancia para poder cogerse de la mano
const DUO_HINT_T = 0.9; // el anillo rosa aparece al estar un rato juntos
const DUO_LINK_T = 2.2; // y se cogen de la mano poco después
const DUO_RELEASE_C = 6; // segundos girando en círculos para soltarse

function duoLocked() {
  return !!duoId && !duoLead;
}

function showDuoRing(show: boolean) {
  if (!duoRingEl) duoRingEl = document.getElementById('duo-ring');
  if (!duoRingEl) return;
  if (show === duoRingOn) return;
  duoRingOn = show;
  duoRingEl.classList.toggle('on', show);
}

function releaseDuo() {
  if (!duoId) return;
  const wasPassenger = duoRole === 'ride';
  duoId = null;
  duoLead = false;
  duoRole = '';
  duoLinked = false;
  duoCircleT = 0;
  duoPartnerC = 0;
  duoMatchT = 0;
  duoPairT = 0;
  duoCooldown = 2.5;
  duoPartnerSp = 0;
  // al bajarse del trineo compartido, se aparta un paso del asiento
  if (wasPassenger) {
    x += Math.cos(h) * 0.9;
    z -= Math.sin(h) * 0.9;
    vx = vz = y = vy = 0;
    feet = [null, null];
  }
  showDuoRing(false);
}

function updateDuo(dt: number) {
  duoCooldown = Math.max(0, duoCooldown - dt);
  if ((!endlessMode && !plazaMode) || !mpSelfId) {
    if (duoId) releaseDuo();
    showDuoRing(false);
    return;
  }
  const info = getNearestRemoteInfo(x, z, duoId || undefined);
  if (duoId) {
    if (!info || info.id !== duoId) {
      releaseDuo();
      return;
    }
    duoPartnerC = info.circle || 0;
    duoPartnerSp = info.sp || 0;
    // ——— trineo compartido: el pasajero va sentado detrás del conductor ———
    if (duoRole === 'ride') {
      const stillRiding = info.sl === 2 && info.sd !== 2;
      const confirmed = stillRiding && info.link === mpSelfId;
      duoMatchT = confirmed ? 0 : duoMatchT + dt;
      if (duoMatchT > (duoLinked ? 0.6 : 2.5)) {
        releaseDuo();
        return;
      }
      if (confirmed) duoLinked = true;
      // se pega al asiento trasero del trineo con la misma orientación
      const back = 0.8;
      x = info.x - Math.sin(info.h) * back;
      z = info.z - Math.cos(info.h) * back;
      h = info.h;
      vx = vz = y = vy = 0;
      air = null;
      grind = null;
      ramp = null;
      groundSpin = null;
      spiral = -1;
      fallen = 0;
      showDuoRing(false);
      return;
    }
    if (duoRole === 'drive') {
      const stillPassenger = info.sd === 2;
      const confirmed = stillPassenger && info.link === mpSelfId;
      duoMatchT = confirmed ? 0 : duoMatchT + dt;
      if (duoMatchT > (duoLinked ? 0.6 : 2.5)) {
        releaseDuo();
        return;
      }
      if (confirmed) duoLinked = true;
      showDuoRing(false);
      return;
    }
    // ——— pareja de la mano (comportamiento original) ———
    // el otro debe confirmar la pareja; si no la confirma, se suelta solo.
    // Una vez confirmada, si el otro pulsa «Soltar» se suelta enseguida.
    const confirmed = info.link === mpSelfId;
    duoMatchT = confirmed ? 0 : duoMatchT + dt;
    if (confirmed) duoLinked = true;
    if (duoMatchT > (duoLinked ? 0.2 : 2.5)) {
      releaseDuo();
      return;
    }
    // los dos girando en círculos a la vez durante 6 s → se sueltan
    if (duoCircleT >= DUO_RELEASE_C && duoPartnerC >= DUO_RELEASE_C) {
      releaseDuo();
      burst(x, z, 0, 0, 22, 1.7);
      for (let j = 0; j < 10; j++) glints[j % 2].add(x + rnd(-1, 1), z + rnd(-1, 1));
      return;
    }
    if (!duoLead) {
      // el seguidor se pega al lado del que impulsa sin suavizado: la pareja
      // queda siempre junta y no se queda atrás por la latencia de la red
      const side = String(mpSelfId) < String(duoId) ? 1 : -1;
      const rx = Math.cos(info.h) * side,
        rz = -Math.sin(info.h) * side;
      x = info.x + rx * DUO_LINK_SIDE;
      z = info.z + rz * DUO_LINK_SIDE;
      h = info.h;
      // el lado de la pareja no debe sacarla del hielo ni meterla en la isla
      if (plazaMode) {
        x = Math.max(-PLAZA_LIMIT, Math.min(PLAZA_LIMIT, x));
        z = Math.max(-PLAZA_LIMIT, Math.min(PLAZA_LIMIT, z));
        const d = Math.hypot(x, z);
        if (d < PLAZA_ISLAND_R + 0.5) {
          const k = (PLAZA_ISLAND_R + 0.5) / (d || 1);
          x *= k;
          z *= k;
        }
      } else {
        const lim = Math.max(0, hw(z) - 0.7);
        x = cx(z) + Math.max(-lim, Math.min(lim, x - cx(z)));
      }
      vx = vz = y = vy = 0;
      air = null;
      grind = null;
      ramp = null;
      groundSpin = null;
      spiral = -1;
      fallen = 0;
    }
    showDuoRing(false);
    return;
  }
  // sin pareja: hay que estar cerca un rato, los dos casi parados
  const mySpeed = Math.hypot(vx, vz);
  const near =
    info &&
    !info.a &&
    info.sp < 4 &&
    mySpeed < 3 &&
    info.dist < DUO_NEAR &&
    y === 0 &&
    !fallen;
  const freePartner = info && (!info.link || info.link === mpSelfId);
  const iRideSled = sledRiding && sledPhase === 'ride';
  const remoteRidesSled = info && info.sl === 2 && info.sd !== 2;
  const remoteFree = info && (info.sl || 0) === 0 && info.sd !== 2;
  // solo se puede compartir el trineo cuando uno monta y el otro no;
  // si ninguno lleva trineo, sigue la pareja de la mano de siempre
  let mode: '' | 'drive' | 'ride' | 'hand' = '';
  if (near && freePartner) {
    if (iRideSled && remoteFree) mode = 'drive';
    else if (!sledRiding && remoteRidesSled) mode = 'ride';
    else if (!sledRiding && remoteFree) mode = 'hand';
  }
  if (!mode) {
    duoPairT = Math.max(0, duoPairT - dt * 2);
    showDuoRing(false);
    return;
  }
  duoPairT += dt;
  if (!duoRingEl) duoRingEl = document.getElementById('duo-ring');
  if (duoRingEl) {
    duoRingP.set((x + info.x) / 2, 1.25, (z + info.z) / 2).project(cam);
    if (duoRingP.z < 1) {
      duoRingEl.style.left = ((duoRingP.x * 0.5 + 0.5) * window.innerWidth).toFixed(1) + 'px';
      duoRingEl.style.top = ((-duoRingP.y * 0.5 + 0.5) * window.innerHeight).toFixed(1) + 'px';
    }
  }
  showDuoRing(duoPairT >= DUO_HINT_T && duoCooldown <= 0);
  if (duoPairT >= DUO_LINK_T && duoCooldown <= 0) {
    duoId = info.id;
    duoCircleT = 0;
    duoPartnerC = 0;
    duoMatchT = 0;
    duoLinked = false;
    duoPairT = 0;
    duoRole = mode === 'hand' ? '' : mode;
    if (mode === 'drive') {
      // el que monta invita y lleva el trineo
      duoLead = true;
      say('Pasajero a bordo', 1.6);
    } else if (mode === 'ride') {
      // el otro acepta y se sienta: se acabaron sus trucos y su propio trineo
      duoLead = false;
      air = null;
      grind = null;
      ramp = null;
      groundSpin = null;
      spiral = -1;
      fallen = 0;
      vx = vz = y = vy = 0;
      feet = [null, null];
      setSledVisible(false);
      say('Subiendo al trineo', 1.6);
    } else {
      // lidera el que impulsa (va más rápido); empate → el id menor
      const mySp = Math.hypot(vx, vz);
      duoLead = Math.abs(mySp - info.sp) > 0.4 ? mySp > info.sp : String(mpSelfId) < info.id;
      if (!duoLead) {
        air = null;
        grind = null;
        ramp = null;
        groundSpin = null;
        spiral = -1;
        fallen = 0;
      }
    }
    showDuoRing(false);
  }
}

// ——— estado que viaja a los demás jugadores de la sala ———
function localNetState() {
  const spinAngle = (air ? air.spin : 0) + (groundSpin ? groundSpin.angle : 0);
  const sp = Math.hypot(vx, vz);
  // el seguidor de la mano viaja con el líder: comparte su velocidad para que
  // los demás le vean patinar en vez de quedarse quieto
  const netSp = duoId && duoRole === '' && !duoLead ? Math.max(sp, duoPartnerSp) : sp;
  return {
    x: Math.round(x * 100) / 100,
    y: Math.round(y * 100) / 100,
    z: Math.round(z * 100) / 100,
    h: Math.round((h + spinAngle) * 1000) / 1000,
    sp: Math.round(netSp * 10) / 10,
    a: air ? 1 : 0,
    g: grind ? 1 : 0,
    r: groundSpin ? (groundSpin.kind === 'camel' ? 1 : 2) : 0,
    l: duoId || '',
    c: Math.round(duoCircleT * 10) / 10,
    // 1 montando, 2 deslizándose, 3 bajándose: los demás ven el trineo
    sl: sledRiding ? (sledPhase === 'mount' ? 1 : sledPhase === 'dismount' ? 3 : 2) : 0,
    // 1 conductor con pasajero, 2 pasajero sentado en el trineo de otro
    sd: duoId ? (duoRole === 'drive' ? 1 : duoRole === 'ride' ? 2 : 0) : 0,
    // truco exacto en curso: el resto reproduce este mismo clip en directo
    tk: getRigClip(),
    // giro del mortal (voltereta) para que el resto lo vea girar entero
    f:
      air && air.flip
        ? Math.round(air.flip * Math.min(1, air.fp) * TAU * 100) / 100
        : 0,
  };
}
// al unirse a una sala se aparece justo detrás del anfitrión para patinar juntos
function spawnBesideHost(spawn) {
  if (stopped || (!endlessMode && !plazaMode) || !spawn) return;
  cancelRoutine(true);
  const sx = Number(spawn.x),
    sz = Number(spawn.z);
  if (!Number.isFinite(sx) || !Number.isFinite(sz)) return;
  const heading = Number.isFinite(spawn.h) ? spawn.h : Math.PI;
  let nz = sz - Math.cos(heading) * 3;
  let nx = sx - Math.sin(heading) * 3;
  if (plazaMode) {
    // pista cuadrada: se entra detrás del anfitrión sin salir de la banda
    nx = Math.max(-PLAZA_LIMIT, Math.min(PLAZA_LIMIT, nx));
    nz = Math.max(-PLAZA_LIMIT, Math.min(PLAZA_LIMIT, nz));
    const d = Math.hypot(nx, nz);
    if (d < PLAZA_ISLAND_R + 1.2) {
      const k = (PLAZA_ISLAND_R + 1.2) / (d || 1);
      nx *= k;
      nz *= k;
    }
  } else {
    const lim = Math.max(0, hw(nz) - 0.8);
    nx = cx(nz) + Math.max(-lim, Math.min(lim, nx - cx(nz)));
  }
  x = nx;
  z = nz;
  h = heading;
  vx = vz = y = vy = 0;
  air = null;
  // unirse a una sala cancela la caída de llegada
  skyFallArmed = false;
  skyFallT = 0;
  skyFalling = false;
  grind = null;
  ramp = null;
  spiral = -1;
  groundSpin = null;
  tilt = 0;
  gyaw = 0;
  fallen = 0;
  feet = [null, null];
  ptr = null;
  setTrickMenu(false);
  setParkMenu(false);
  if (plazaMode) placePlazaCamera();
  else placeEndlessCamera();
  resetWaterFall();
  if (!plazaMode) {
    syncEndlessBiome();
    primeEndlessChunks();
  }
  clock.getDelta();
  say('Patina junto a tu sala', 2.6, true);
}
function applyEndlessState(saved) {
  cancelRoutine(true);
  z = Number.isFinite(saved.z) ? saved.z : ENDLESS_START;
  x = Number.isFinite(saved.x) ? saved.x : endlessCenter(z);
  const lim = hw(z) - 0.7;
  x = Math.max(cx(z) - lim, Math.min(cx(z) + lim, x));
  h = Number.isFinite(saved.h) ? saved.h : Math.PI;
  dist = Number.isFinite(saved.dist) ? saved.dist : Math.max(0, -z + distOffset);
  endlessTricks = Number.isFinite(saved.tricks) ? saved.tricks : 0;
  endlessMission = Number.isFinite(saved.mission) ? saved.mission : 0;
  endlessAllDone = endlessMission >= MISSIONS.length;
  vx = vz = y = vy = 0;
  air = null;
  grind = null;
  ramp = null;
  spiral = -1;
  groundSpin = null;
  tilt = 0;
  gyaw = 0;
  fallen = 0;
  feet = [null, null];
  arriving = false;
  arriveT = 0;
  arriveSent = false;
  photoCine = null;
  wardrobeCine = null;
  hideFeedBone();
  setHannaFocus(false);
  releaseDuo();
  resetHannaCare();
  resetHannaBones(x, z);
  placeEndlessCamera();
  resetWaterFall();
  syncEndlessBiome();
  primeEndlessChunks();
  startSkyFall();
}
// ——— llegada al mundo infinito: caída desde el cielo ———
// aparece a 10 m y baja con la pose de caída, sin el aviso de "¡Caída!".
// La caída se lanza en cuanto Alejandra 3D está listo para que se vea entera.
const SKY_FALL_H = 10;
let skyFallArmed = false,
  skyFallT = 0,
  // mientras cae desde el cielo el foco del DOF la sigue para que no se vea
  // desenfocada por salir del plano fijo
  skyFalling = false;
function startSkyFall() {
  if (!endlessMode) return;
  skyFallArmed = true;
  skyFallT = 3;
  skyFalling = false;
  vx = vz = 0;
}
function applySkyFall() {
  skyFallArmed = false;
  skyFalling = true;
  y = SKY_FALL_H;
  vy = 0;
  vx = vz = 0;
  // cubre la bajada (~1,2 s) y deja un instante en el suelo antes de levantarse
  fallen = Math.max(fallen, 1.4);
  air = { list: [], spin: 0, goal: 0, flip: 0, fp: 0, pose: null, pt: 0, fresh: {}, sky: 1 };
  grind = null;
  ramp = null;
  groundSpin = null;
  spiral = -1;
  tilt = 0;
  gyaw = 0;
  feet = [null, null];
}
function resetEndlessState() {
  cancelRoutine(true);
  z = ENDLESS_START;
  x = endlessCenter(z);
  h = Math.PI;
  vx = vz = y = vy = 0;
  dist = 0;
  endlessTricks = 0;
  endlessMission = 0;
  endlessAllDone = false;
  air = null;
  grind = null;
  ramp = null;
  spiral = -1;
  groundSpin = null;
  tilt = 0;
  gyaw = 0;
  fallen = 0;
  feet = [null, null];
  arriving = false;
  arriveT = 0;
  arriveSent = false;
  photoCine = null;
  wardrobeCine = null;
  hideFeedBone();
  setHannaFocus(false);
  releaseDuo();
  resetHannaCare();
  resetHannaBones(x, z);
  placeEndlessCamera();
  resetWaterFall();
  syncEndlessBiome();
  primeEndlessChunks();
  startSkyFall();
}
// ——— estado inicial de la Plaza: centro-sur de la pista, mirando al árbol ———
function resetPlazaState() {
  cancelRoutine(true);
  x = 0;
  z = 24;
  h = Math.PI;
  vx = vz = y = vy = 0;
  dist = 0;
  air = null;
  grind = null;
  ramp = null;
  spiral = -1;
  groundSpin = null;
  tilt = 0;
  gyaw = 0;
  fallen = 0;
  feet = [null, null];
  arriving = false;
  arriveT = 0;
  arriveSent = false;
  photoCine = null;
  wardrobeCine = null;
  hideFeedBone();
  setHannaFocus(false);
  releaseDuo();
  resetWaterFall();
  placePlazaCamera();
  clock.getDelta();
}
function updateEndless(dt, t) {
  const meters = endlessMeters();
  const b = biomeAtZ(z);
  if (b.name !== endlessBiome) {
    endlessBiome = b.name;
    const el = document.getElementById('biome');
    if (el) el.textContent = b.name;
    say(b.name, 3.2, true);
  }
  // niebla y temperatura de color por bioma, suavizadas: las zonas ahora son
  // más cortas, así que el cambio llega algo antes que con el ritmo anterior
  const k = 1 - Math.exp(-1.1 * dt);
  endlessFogNear += (b.fogNear - endlessFogNear) * k;
  endlessFogFar += (b.fogFar - endlessFogFar) * k;
  endlessFogColor.lerp(endlessFogTarget.setHex(b.fogColor), k);
  setDynamicFog(endlessFogNear, endlessFogFar, endlessFogColor);

  // luz de partida como en el recorrido normal (sin quemar la nieve) y el sol
  // girando muy despacio: la dirección de la luz recorre el cielo este → oeste
  const az = SUN_AZ0 + t * 0.0087;
  sun.position.set(x + Math.cos(az) * SUN_R, 23, z + Math.sin(az) * SUN_R);
  sun.intensity = 1;
  endlessSunColor.lerp(endlessSunTarget.setHex(b.sun), k);
  sun.color.copy(endlessSunColor);
  ren.toneMappingExposure = Math.max(0.85, Math.min(1, b.exposure * 0.92));

  // misiones encadenadas
  let completed = null;
  while (endlessMission < MISSIONS.length) {
    const m = MISSIONS[endlessMission];
    if (missionValue(m, meters, endlessTricks) < m.target) break;
    completed = m;
    endlessMission++;
  }
  if (completed) say(`Misión completada · ${completed.label}`, 3.6, true);
  if (endlessMission >= MISSIONS.length && !endlessAllDone) {
    endlessAllDone = true;
    window.setTimeout(() => say('Todas las misiones completadas', 4, true), 1200);
  }

  if (performance.now() - missionStamp > 150) {
    missionStamp = performance.now();
    const mission = MISSIONS[endlessMission];
    const labelEl = document.getElementById('mission-label');
    const countEl = document.getElementById('mission-count');
    const fillEl = document.getElementById('mission-fill');
    if (labelEl) labelEl.textContent = mission ? mission.label : 'Todas las misiones completadas';
    if (countEl)
      countEl.textContent = mission
        ? `${Math.min(missionValue(mission, meters, endlessTricks), mission.target)} / ${mission.target}`
        : 'Completadas';
    if (fillEl)
      fillEl.style.width = mission
        ? `${Math.min(100, (missionValue(mission, meters, endlessTricks) / mission.target) * 100).toFixed(1)}%`
        : '100%';
  }
}
let introStarted = false;
function startIntroMessages() {
  if (introStarted) return;
  introStarted = true;
  say('Sigue hacia delante', 3, true);
  // 3 s visible + 7 s de pausa antes del siguiente mensaje
  window.setTimeout(() => say('Tu menú está al final de este río…', 3.5, true), 10000);
}
addEventListener('rio:play', () => {
  introRequested = true;
  startIntroCinematic();
});
function jump(v?: number) {
  if (routine && !routineActing) return;
  if (stopped || arriving || photoCine || fallen || waterT > 0 || sledRiding) return;
  // el pasajero se baja del trineo compartido con un salto
  if (duoId && duoRole === 'ride') {
    releaseDuo();
    return;
  }
  if (duoLocked()) return;
  // en el quarter se puede saltar antes del labio: el impulso crece con la altura
  if (ramp) {
    launchFromRamp();
    return;
  }
  if (y !== 0) return;
  endGroundSpin(true);
  // saltar o lanzar un truco desde fakie hace un giro rápido de 180° para
  // volver a ir de cara sin perder la inercia
  if (fakie) exitFakie();
  spiral = -1;
  vy = v || 7.5 + Math.hypot(vx, vz) * 0.12;
  y = 0.01;
  air = { list: [], spin: 0, goal: 0, flip: 0, fp: 0, pose: null, pt: 0, fresh: {} };
  sound();
}
// salto temprano desde la curva del quarter: aprovecha altura y velocidad actuales
function launchFromRamp() {
  if (!ramp) return;
  const sp = ramp.speed,
    u = Math.max(0, Math.min(1, ramp.u || 0));
  y += 0.02;
  vy = (2.6 + sp * 0.32) * (0.45 + 0.55 * u);
  air = { list: [], spin: 0, goal: 0, flip: 0, fp: 0, pose: null, pt: 0, fresh: {} };
  add('Quarter', Math.round(100 + 80 * u));
  rampHit(1);
  ramp = null;
  sound();
}
// salto desde la barra: se suelta del raíl y sigue en el aire
function grindJump() {
  if (routine && !routineActing) return;
  if (!grind) return;
  const r = grind.rail,
    sp = Math.max(4.5, grind.speed);
  vx = r.dx * grind.dir * sp;
  vz = r.dz * grind.dir * sp;
  y = r.y + 0.01;
  vy = 6.4 + sp * 0.12;
  air = { list: [], spin: 0, goal: 0, flip: 0, fp: 0, pose: null, pt: 0, fresh: {} };
  grindHit(0.8);
  grind = null;
  spiral = -1;
  groundSpin = null;
  sound();
}
function trick(k) {
  if (routine && !routineActing) return;
  if (stopped || arriving || introActive || photoCine || sledRiding) return;
  if (duoLocked()) return;
  // espiral arabesque: solo en el suelo, deslizando sobre una pierna
  if (k === 'KeyG') {
    if (y === 0 && !fallen && !grind && !ramp) {
      if (spiral >= 0) {
        // ya en espiral: se añaden segundos sin cortar ni reiniciar la animación
        spiralDur += SPIRAL_EXTRA;
      } else {
        endGroundSpin(true);
        spiral = 0;
        spiralDur = SPIRAL_DUR;
        spiralW = 0;
      }
    }
    return;
  }
  // piruetas de suelo: camel y sentada
  if (k === 'KeyC' || k === 'KeyX') {
    startGroundSpin(k === 'KeyC' ? 'camel' : 'sit');
    return;
  }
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
      // el Biellmann va a 0.6×: su ventana se alarga para que el clip termine
      air.pt = k === 'KeyF' ? 0.92 : 0.55;
      add(...POSE[k]);
    }
  } else air.fresh[k] = 1;
}
const flipName = () => (air.flip > 0 ? 'Mortal adelante' : 'Mortal atrás');

// ——— mando de PC: acciones por flanco (saltar, trucos, turbo, skatepark) ———
function padAction(a, pad) {
  if (routine) return;
  switch (a) {
    case 'jump':
      if (grind) grindJump();
      else jump();
      break;
    case 'spagat':
      trick('KeyQ');
      break;
    case 'agarre':
      trick('KeyE');
      break;
    case 'estrella':
      trick('KeyR');
      break;
    case 'biellmann':
      trick('KeyF');
      break;
    case 'espiral':
      trick('KeyG');
      break;
    case 'mortal':
      trick('ArrowUp');
      break;
    case 'camel':
      trick('KeyC');
      break;
    case 'sentada':
      trick('KeyX');
      break;
    case 'giro360':
      spin360(pad.turn < -0.1 ? -1 : 1);
      break;
    case 'turbo':
      if (endlessMode) {
        turbo = !turbo;
        turboIdle = 0;
        say(turbo ? 'Turbo activado' : 'Turbo desactivado', 1.4);
      }
      break;
    case 'rail':
      spawnParkAhead('rail');
      break;
    case 'quarter':
      spawnParkAhead('quarter');
      break;
  }
}

// ——— gesto circular con el ratón: tres vueltas completas lanzan el giro de 360 ———
const CIRCLE_TURN = Math.PI * 6;
let gesture = null;
function gestureStart(e) {
  gesture = { lx: e.clientX, ly: e.clientY, dx: 0, dy: 0, has: false, total: 0 };
}
function gestureMove(e) {
  if (!gesture) return;
  const mx = e.clientX - gesture.lx,
    my = e.clientY - gesture.ly,
    len = Math.hypot(mx, my);
  if (len < 5) return;
  gesture.lx = e.clientX;
  gesture.ly = e.clientY;
  const nx = mx / len,
    ny = my / len;
  if (!gesture.has) {
    gesture.dx = nx;
    gesture.dy = ny;
    gesture.has = true;
    return;
  }
  // suma del cambio de dirección: recto = 0, un círculo = ±2π
  const dAng = Math.atan2(gesture.dx * ny - gesture.dy * nx, gesture.dx * nx + gesture.dy * ny);
  gesture.total += dAng;
  gesture.dx = nx;
  gesture.dy = ny;
  // con la mano cogida, girar en círculos suma segundos para soltarse
  if (duoId) duoCircleT = Math.min(DUO_RELEASE_C, duoCircleT + Math.abs(dAng) / (Math.PI * 2));
  if (Math.abs(gesture.total) >= CIRCLE_TURN) {
    const dir = gesture.total > 0 ? 1 : -1;
    gesture.total = 0;
    if (!duoId) spin360(dir);
  }
}
function gestureEnd() {
  gesture = null;
}
function spin360(dir: number) {
  if (routine && !routineActing) return;
  if (stopped || arriving || introActive || photoCine || sledRiding) return;
  if (!air) jump();
  if (!air) return;
  air.goal += TAU * (dir >= 0 ? 1 : -1);
}
// la dificultad sube con el recorrido: 1 de cada 10 al empezar y va creciendo
// de forma suave hasta estabilizarse cerca del 30 % en recorridos largos
function fallChance() {
  const m = Math.max(0, endlessMode ? dist - distOffset : dist);
  return 0.1 + 0.2 * (1 - Math.exp(-m / 2500));
}
function land(impact = 0.5) {
  const skyDrop = !!air.sky;
  // el Biellmann y el Spagat girables se cuentan en medios giros: 180° y 360°
  // se distinguen (antes 180° se redondeaba a giro completo y siempre daba 600)
  const spinPose = air.pose === 'KeyF' || air.pose === 'KeyQ',
    half = spinPose ? Math.round(Math.abs(air.spin) / Math.PI) : 0,
    turns = spinPose ? 0 : Math.round(Math.abs(air.spin) / TAU),
    err = Math.abs(air.spin - Math.round(air.spin / TAU) * TAU),
    // misma tolerancia (0.33 s desde el inicio de la pose) aunque el Biellmann dure más
    poseLimit = air.pose === 'KeyF' ? 0.59 : 0.22,
    // los giros de pose (Biellmann y Spagat) pueden aterrizar a media vuelta (180°) sin caerse
    bad = (err > 1.7 && !spinPose) || (air.flip && air.fp < 0.8) || air.pt > poseLimit;
  landImpact(impact);
  if (air.flip) add(flipName(), 250);
  if (turns)
    add(['Giro', 'Doble giro', 'Triple giro'][turns - 1] || turns + ' giros', turns * turns * 100);
  if (half)
    add(
      ['Medio giro', 'Giro', 'Giro y medio', 'Doble giro'][half - 1] ||
        (half % 2 ? `${(half - 1) / 2} giros y medio` : `${half / 2} giros`),
      half * half * 25,
    );
  // margen de fallo humano: al empezar 1 de cada 10 trucos y sube con los metros
  const didTrick = !!(air.flip || turns || air.list.length),
    failFall = didTrick && !routine && Math.random() < fallChance();
  // durante una rutina la coreografía está calculada: siempre aterriza limpia
  if (!skyDrop && !routine && (bad || failFall)) {
    fallen = 1.1;
    fakie = false;
    fakieT = 0;
    fakieVis = 0;
    say('¡Caída!');
    vx *= 0.35;
    vz *= 0.35;
  } else if (air.list.length) {
    const p = air.list.reduce((s, a) => s + a[1], 0) * air.list.length;
    points += p;
    say(air.list.map((a) => a[0]).join(' + ') + '  +' + p, 2.6, false, 'combo');
    // caer a 180° con el Biellmann o el Spagat deja en fakie: se conserva la
    // inercia y sigue deslizando de espaldas hasta girar a favor de la marcha o pararse
    if (spinPose && half % 2 === 1) {
      h += Math.PI;
      fakie = !fakie;
      fakieT = 0;
    }
  }
  // llegada desde el cielo: sin texto de caída, de pie casi al instante y con
  // el clip de levantarse acelerado
  if (skyDrop) {
    fallen = 0;
    skyFalling = false;
    if (isAlejandraReady()) boostNextGetUp();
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
// salir del fakie: el rumbo pasa a la marcha y el cuerpo gira 180° en medio
// segundo mientras la velocidad se conserva intacta
function exitFakie() {
  if (!fakie) return;
  fakie = false;
  fakieT = 0;
  h += Math.PI;
  fakieVis = -Math.PI;
}
// ——— caída al agua del hielo roto ———
function startWaterFall() {
  if (waterT > 0) return;
  waterT = WATER_FALL;
  fakie = false;
  fakieT = 0;
  fakieVis = 0;
  // caer al agua hace soltar el trineo
  if (duoRole === 'drive' || duoRole === 'ride') releaseDuo();
  if (sledRiding) {
    sledRiding = false;
    sledPhase = '';
    setSledVisible(false);
  }
  vx = vz = 0;
  endGroundSpin(true);
  spiral = -1;
  // la pose de caída acompaña al hundimiento
  fallen = Math.max(fallen, WATER_FALL);
  // salpicón de nieve y hielo en el punto de entrada
  burst(x, z, 0, 0, 30, 2.2);
  for (let j = 0; j < 24; j++) {
    const a = R() * TAU,
      d = rnd(0.3, 1.4);
    flakes.add(x + Math.cos(a) * d, z + Math.sin(a) * d);
  }
  say('¡Al agua!', 2.2);
}
function resetWaterFall() {
  waterT = 0;
  safeX = x;
  safeZ = z;
  safeH = h;
}
function respawnFromWater() {
  // si el punto seguro quedó dentro del agua (p. ej. al cargar una partida),
  // busca hielo firme cerca para no caer en bucle
  let rx = safeX,
    rz = safeZ;
  if (waterAt(rx, rz)) {
    outer: for (let r = 1.5; r <= 16; r += 1.5) {
      for (let a = 0; a < TAU; a += Math.PI / 4) {
        const nx = safeX + Math.cos(a) * r,
          nz = safeZ + Math.sin(a) * r,
          lim = hw(nz) - 0.9;
        if (Math.abs(nx - cx(nz)) > lim) continue;
        if (!waterAt(nx, nz)) {
          rx = nx;
          rz = nz;
          break outer;
        }
      }
    }
  }
  x = rx;
  z = rz;
  h = safeH;
  vx = vz = y = vy = 0;
  air = null;
  grind = null;
  ramp = null;
  spiral = -1;
  groundSpin = null;
  tilt = 0;
  gyaw = 0;
  girl.position.set(x, 0, z);
}
// ——— piruetas de suelo (camel y sentada) ———
function startGroundSpin(kind, autoSpin = false) {
  if (routine && !routineActing) return;
  if (stopped || arriving || introActive || photoCine) return;
  if (y !== 0 || fallen || grind || ramp) return;
  // repetir la sentada alarga la pirueta sin reiniciar la animación
  if (kind === 'sit' && groundSpin && groundSpin.kind === kind) {
    groundSpin.dur += SPIN_EXTRA;
    if (autoSpin) groundSpin.auto = true;
    return;
  }
  endGroundSpin(true);
  spiral = -1;
  sitSpinVel = 0;
  sitPtrOn = false;
  groundSpin = { kind, t: 0, angle: 0, dur: GROUND_SPINS[kind].duration, w: 0, dir: 1, auto: !!autoSpin };
  if (autoSpin) say('Sentada 360', 1.4);
  steer = 0;
  feet = [null, null];
  burst(x, z, 0, 0, 18, 1.6);
  sound();
  // el camel usa el mismo sonido que la sentada
  startSitSound();
}
// conserva el rumbo y la velocidad al salir de la pirueta, sin frenazos
function endGroundSpin(keepHeading) {
  if (!groundSpin) return null;
  const info = { kind: groundSpin.kind, angle: groundSpin.angle };
  // si la pirueta se interrumpe o termina, su audio se apaga con fundido
  stopSitSound();
  if (keepHeading) {
    const ca = Math.cos(groundSpin.angle),
      sa = Math.sin(groundSpin.angle);
    const nvx = vx * ca + vz * sa,
      nvz = vz * ca - vx * sa;
    h += groundSpin.angle;
    h = Math.atan2(Math.sin(h), Math.cos(h));
    vx = nvx;
    vz = nvz;
  }
  groundSpin = null;
  return info;
}
function finishGroundSpin() {
  const info = endGroundSpin(true);
  if (!info) return;
  const cfg = GROUND_SPINS[info.kind];
  points += cfg.points;
  if (endlessMode) endlessTricks++;
  say(`${cfg.label}  +${cfg.points}`, 2.4);
  burst(x, z, 0, 0, 30, 2);
  for (let j = 0; j < 18; j++) glints[1].add(x + rnd(-1, 1), z + rnd(-1, 1));
}
// los campos de texto del multijugador no deben mover a la patinadora
function isTypingTarget(e: Event) {
  const el = e.target as HTMLElement | null;
  if (!el) return false;
  return (
    el.tagName === 'INPUT' ||
    el.tagName === 'TEXTAREA' ||
    el.tagName === 'SELECT' ||
    el.isContentEditable === true
  );
}
addEventListener('keydown', (e) => {
  if (isTypingTarget(e)) return;
  // con el panel de salas abierto el juego está en pausa: no se salta ni se hacen trucos
  if (document.getElementById('mp-overlay')) return;
  // el panel de mando captura los botones y bloquea la acción
  if (document.getElementById('pad-overlay')) return;
  // el menú de partida del modo infinito también congela la acción
  if (document.getElementById('endless-menu')) return;
  if (stopped) return;
  // durante la cinemática del vestuario solo Escape la cierra
  if (wardrobeCine) {
    if (e.code === 'Escape') {
      e.preventDefault();
      closeWardrobe();
    }
    return;
  }
  // la coreografía automática se puede cancelar con Escape
  if (routine) {
    if (e.code === 'Escape') {
      e.preventDefault();
      cancelRoutine();
    }
    return;
  }
  if (e.code === 'Escape' && routineOpen) {
    setRoutineMenu(false);
    return;
  }
  keys[e.code] = 1;
  sound();
  if (e.code === 'Space' || e.code.startsWith('Arrow')) e.preventDefault();
  if (e.repeat || arriving || introActive || photoCine) return;
  if (e.code === 'Space') {
    if (grind) grindJump();
    else jump();
  } else if (
    e.code === 'KeyG' ||
    e.code === 'KeyC' ||
    e.code === 'KeyX' ||
    air ||
    POSE[e.code]
  )
    trick(e.code);
});
addEventListener('keyup', (e) => (keys[e.code] = 0));
addEventListener('blur', () => {
  for (const k in keys) keys[k] = 0;
  ptr = null;
  gestureEnd();
  if (menuOpen) setTrickMenu(false);
  if (parkOpen) setParkMenu(false);
  if (routineOpen) setRoutineMenu(false);
});
const cv = ren.domElement,
  setP = (e) =>
    (ptr = new T.Vector2(
      (e.clientX / cv.clientWidth) * 2 - 1,
      1 - ((e.clientY - cv.getBoundingClientRect().top) / cv.clientHeight) * 2,
    ));
cv.addEventListener('contextmenu', (e) => e.preventDefault());
// 6 clics rápidos en el modo infinito activan o desactivan el turbo
function turboClick() {
  if (!endlessMode) return;
  const now = performance.now();
  clicks = clicks.filter((c) => now - c < 1200);
  clicks.push(now);
  if (clicks.length >= 6) {
    clicks.length = 0;
    turbo = !turbo;
    turboIdle = 0;
  }
}
cv.onpointerdown = (e) => {
  if (stopped) return;
  if (wardrobeCine) return;
  if (menuOpen) {
    // en táctil el truco se confirma al soltar el botón Trucos, no con un toque
    if (e.button === 0 && e.pointerType !== 'touch') performTrickFromMenu();
    return;
  }
  if (parkOpen) {
    if (e.button === 0) performParkFromMenu();
    return;
  }
  if (routineOpen) {
    if (e.button === 0 && e.pointerType !== 'touch') performRoutineFromMenu();
    return;
  }
  if (routine) return;
  if (e.button !== 0) return;
  const rect = cv.getBoundingClientRect();
  // clic izquierdo sobre el botón VER de un cartel → cinemática de la foto
  if (!plazaMode && !arriving && !introActive && !photoCine) {
    const ndc = new T.Vector2(
      ((e.clientX - rect.left) / rect.width) * 2 - 1,
      1 - ((e.clientY - rect.top) / rect.height) * 2,
    );
    ray.setFromCamera(ndc, cam);
    const b = ray.intersectObjects(photoButtons, false)[0];
    const v = b && b.object.userData.view;
    if (v && Math.hypot(v.x - x, v.z - z) < 20) {
      startPhotoView(v);
      return;
    }
  }
  // Hanna: darle de comer si tiene hambre, o triple clic para la vista cercana
  if (endlessMode && !arriving && !introActive && !photoCine && hannaScreenOn) {
    const near = Math.hypot(e.clientX - hannaScreenX, e.clientY - hannaScreenY) < 62;
    if (near && hannaFoodOn && feedHanna()) {
      hannaClicks = [];
      hannaLoveBurst(5);
      // pequeño plano de la patinadora ofreciéndole el hueso
      const info = getHannaFaceInfo();
      if (info) startHannaFeedView(info);
      return;
    }
    const hanna = getHannaFaceInfo();
    if (near && hanna && hanna.onShore && hanna.waiting) {
      const now = performance.now();
      hannaClicks = hannaClicks.filter((c) => now - c < 1300);
      hannaClicks.push(now);
      if (hannaClicks.length >= 3) {
        hannaClicks = [];
        startHannaView(hanna);
        return;
      }
    }
  }
  // triple toque sobre la propia patinadora: cinemática de vestuario
  if (
    endlessMode &&
    !arriving &&
    !introActive &&
    !photoCine &&
    !wardrobeCine &&
    !sledRiding &&
    !duoId &&
    !fallen &&
    y === 0 &&
    !routine &&
    tappedOwnCharacter(e)
  ) {
    const now = performance.now();
    girlClicks = girlClicks.filter((c) => now - c < 1400);
    girlClicks.push(now);
    if (!wardrobeHintShown) {
      wardrobeHintShown = true;
      say('Toca 3 veces tu personaje · Vestuario', 1.7);
    }
    if (girlClicks.length >= 3) {
      girlClicks = [];
      openWardrobeView();
      return;
    }
    // tocar el cuerpo no arrastra la vista ni suma clics para el turbo
    return;
  }
  if (photoCine) return;
  turboClick();
  cv.setPointerCapture(e.pointerId);
  setP(e);
  gestureStart(e);
  sound();
};
cv.addEventListener('mousedown', (e) => {
  if (e.button !== 2 && e.button !== 1) return;
  e.preventDefault();
  if (stopped || arriving || introActive || photoCine || wardrobeCine) return;
  sound();
  // botón central: un clic abre Skatepark y un doble clic abre las rutinas
  if (e.button === 1) {
    const now = performance.now(),
      doubleClick = !menuOpen && now - parkClickStamp < 380;
    parkClickStamp = now;
    if (routineOpen) {
      setRoutineMenu(false);
      parkClickStamp = 0;
    } else if (doubleClick) setRoutineMenu(true);
    else if (parkOpen) setParkMenu(false);
    else setParkMenu(true);
    return;
  }
  if (menuOpen) setTrickMenu(false);
  else setTrickMenu(true);
});
cv.onpointermove = (e) => {
  if (wardrobeCine) return;
  if (menuOpen) {
    updateTrickMenuSelection(e.clientX, e.clientY);
    return;
  }
  if (parkOpen) {
    updateParkMenuSelection(e.clientX, e.clientY);
    return;
  }
  if (routineOpen) {
    updateRoutineMenuSelection(e.clientX, e.clientY);
    return;
  }
  // sobre el raíl, mover el ratón cambia el tipo de grind
  if (grind) {
    if (grind.mouseY == null) grind.mouseY = e.clientY;
    const dy = e.clientY - grind.mouseY,
      next = dy < -70 ? 1 : dy > 70 ? 2 : 0;
    if (next !== grind.style) {
      grind.style = next;
      say(next === 1 ? 'Grind a una pierna' : next === 2 ? 'Grind de lado' : 'Grind normal', 1.2);
    }
  }
  if (ptr) {
    setP(e);
    gestureMove(e);
  }
};
cv.onpointerup = (e) => {
  if (e.button !== 0) return;
  ptr = null;
  gestureEnd();
};
cv.onpointercancel = () => {
  if (menuOpen) setTrickMenu(false);
  if (parkOpen) setParkMenu(false);
  if (routineOpen) setRoutineMenu(false);
  ptr = null;
  gestureEnd();
};

const ray = new T.Raycaster(),
  floor = new T.Plane(new T.Vector3(0, 1, 0), 0),
  hit = new T.Vector3(),
  look = new T.Vector3(x, 0, z - 3),
  clock = new T.Clock();

// profundidad del centro del cuerpo de la patinadora en espacio de cámara:
// así el foco del DOF la sigue cuando cambia de altura (caída) o de cámara (trineo)
const focusPoint = new T.Vector3();
function characterFocusDepth() {
  cam.updateMatrixWorld();
  focusPoint.set(x, y + 1.1, z).applyMatrix4(cam.matrixWorldInverse);
  return Math.max(1, -focusPoint.z);
}
function tick() {
  if (!running) return;
  requestAnimationFrame(tick);
  // ——— contador de FPS (medido en tiempo real, sin tocar el render) ———
  fpsCount++;
  const fpsNow = performance.now();
  if (fpsNow - fpsStamp >= 500) {
    const el = document.getElementById('fps');
    if (el) el.textContent = `${Math.round((fpsCount * 1000) / (fpsNow - fpsStamp))} FPS`;
    fpsCount = 0;
    fpsStamp = fpsNow;
  }
  const dt = Math.min(clock.getDelta(), 0.04),
    t = clock.elapsedTime;
  wind.value = t;
  if ((endlessMode || plazaMode) && endlessPaused) {
    updateHannaRing(true);
    showDuoRing(false);
    renderFrame(false);
    return;
  }
  // la caída de llegada espera a que el GLB de Alejandra esté listo
  if (skyFallArmed) {
    skyFallT -= dt;
    if (isAlejandraReady() || skyFallT <= 0) applySkyFall();
  }
  // espiral en curso: el tiempo avanza para todos los personajes
  if (spiral >= 0) {
    spiral += dt;
    if (spiral >= spiralDur) spiral = -1;
  }
  // pirueta de suelo en curso: avanza el tiempo y el ángulo de giro
  if (groundSpin) {
    const cfg = GROUND_SPINS[groundSpin.kind];
    groundSpin.t += dt;
    // la sentada gira despacio y se modula arrastrando el ratón o el dedo:
    // gesto rápido = algo más de vueltas, gesto lento = apenas gira.
    // la variante 360 gira sola a ritmo constante sin depender del puntero
    if (groundSpin.kind === 'sit') {
      let vel = groundSpin.auto ? 9 : 0.7 * groundSpin.dir;
      if (!groundSpin.auto) {
        // giro base lento continuo; el ratón manda como sobre el hielo: mantener
        // el cursor a un lado gira sin parar y el arrastre rápido suma velocidad
        if (ptr) {
          ray.setFromCamera(ptr, cam);
          if (ray.ray.intersectPlane(floor, hit)) {
            const a = Math.atan2(hit.x - x, hit.z - z) - h,
              err = Math.atan2(Math.sin(a), Math.cos(a)),
              turnLike = Math.abs(err) < 0.06 ? 0 : Math.max(-1, Math.min(1, err * 2.2)),
              dx = sitPtrOn ? ptr.x - sitPtrX : 0,
              drag = Math.max(-1, Math.min(1, -(dx / Math.max(0.001, dt)) * 0.3)),
              v = turnLike * 2.2 + drag;
            if (Math.abs(v) > 0.12) vel = Math.max(-2.6, Math.min(2.6, v));
          }
        }
        sitPtrX = ptr ? ptr.x : 0;
        sitPtrOn = !!ptr;
      }
      if (Math.abs(vel) > 0.01) groundSpin.dir = Math.sign(vel);
      sitSpinVel += (vel - sitSpinVel) * (1 - Math.exp(-8 * dt));
    } else sitSpinVel = 0;
    // envolvente con peso suavizado: al sumar segundos no hay corte ni reinicio
    const target = Math.min(
      1,
      Math.min(groundSpin.t / 0.35, Math.max(0, (groundSpin.dur - groundSpin.t) / 0.3)),
    );
    groundSpin.w += (target - groundSpin.w) * Math.min(1, dt * 16);
    const rate = groundSpin.kind === 'sit' ? sitSpinVel : cfg.speed * groundSpin.dir;
    groundSpin.angle += rate * Math.max(0, groundSpin.w) * dt;
    // nieve de la camel: un anillo de copos y chispas que dibuja el giro,
    // distinto al abanico lateral que levantan las curvas
    if (groundSpin.kind === 'camel' && y === 0 && !fallen && groundSpin.w > 0.25) {
      camelFx += dt;
      while (camelFx >= 0.05) {
        camelFx -= 0.05;
        const a = groundSpin.angle + Math.PI + Math.sin(t * 4) * 0.12,
          r = 0.85 + Math.sin(t * 2.6) * 0.12,
          px = x + Math.cos(a) * r,
          pz = z + Math.sin(a) * r;
        flakes.add(px, pz);
        if (R() < 0.55)
          burst(px, pz, -Math.sin(a) * 0.7, Math.cos(a) * 0.7, 1, 0.3, 0.06);
      }
      camelSparkFx += dt;
      if (camelSparkFx > 0.14) {
        camelSparkFx = 0;
        const a = groundSpin.angle + Math.PI + rnd(-0.5, 0.5);
        glints[0].add(x + Math.cos(a) * 1.05, z + Math.sin(a) * 1.05);
      }
    } else {
      camelFx = 0;
      camelSparkFx = 0;
    }
    if (groundSpin.t >= groundSpin.dur) finishGroundSpin();
  }
  // fase del trineo: montar → deslizarse; bajarse devuelve a patinar
  if (sledRiding) {
    sledT -= dt;
    if (sledPhase === 'mount' && sledT <= 0) sledPhase = 'ride';
    else if (sledPhase === 'dismount' && sledT <= 0) {
      sledRiding = false;
      sledPhase = '';
      setSledVisible(false);
    }
  }
  // vista previa elegida en la rueda del trineo: dura lo que el clip
  if (sledDemo) {
    sledDemo.t -= dt;
    if (sledDemo.t <= 0) sledDemo = null;
  }
  // ——— mando de PC (Gamepad API) ———
  // Se consulta siempre para que los flancos no se acumulen, pero solo se
  // aplica al juego cuando no hay ningún panel abierto.
  const pad = pollGamepad();
  const padUi =
    !!document.getElementById('mp-overlay') ||
    !!document.getElementById('endless-menu') ||
    !!document.getElementById('pad-overlay');
  const padPlay =
    !padUi &&
    !menuOpen &&
    !parkOpen &&
    !routineOpen &&
    !routine &&
    !stopped &&
    !arriving &&
    !introActive &&
    !photoCine &&
    !wardrobeCine &&
    !fallen &&
    waterT <= 0;
  const padSteering = padPlay && (pad.push || Math.abs(pad.turn) > 0.12);
  const padBrake = padPlay && pad.brake;
  // el turbo dura hasta que el jugador lo desactive (otros 6 clics o frenando)
  if (turbo && (keys.ArrowDown || keys.KeyS || padBrake)) turbo = false;
  let turn = (keys.ArrowLeft || keys.KeyA ? 1 : 0) - (keys.ArrowRight || keys.KeyD ? 1 : 0),
    push = keys.ArrowUp || keys.KeyW ? 1 : 0;
  if (ptr && !padSteering && !arriving && !menuOpen && !introActive && !photoCine && !wardrobeCine) {
    ray.setFromCamera(ptr, cam);
    if (ray.ray.intersectPlane(floor, hit)) {
      const a = Math.atan2(hit.x - x, hit.z - z) - h;
      const d = Math.atan2(Math.sin(a), Math.cos(a));
      // zona muerta: apuntar recto no debe hacer temblar el cuerpo
      turn = Math.abs(d) < 0.06 ? 0 : Math.max(-1, Math.min(1, d * 2.2));
      push = Math.hypot(hit.x - x, hit.z - z) > 1.5 ? 1 : 0;
    }
  }
  // el mando se suma al teclado: stick para girar, gatillo para acelerar y
  // botones para saltar/trucos (por flanco)
  if (padPlay) {
    if (Math.abs(pad.turn) > 0.12) turn = pad.turn;
    if (pad.push) push = 1;
    for (const a of pad.pressed) padAction(a, pad);
  }
  // el pasajero del trineo no controla el movimiento: lo lleva el conductor;
  // durante la caída de llegada tampoco se controla a la patinadora
  if (
    fallen ||
    waterT > 0 ||
    arriving ||
    introActive ||
    photoCine ||
    wardrobeCine ||
    duoRole === 'ride' ||
    skyFallArmed ||
    routine
  )
    turn = push = 0;
  // el turbo se apaga solo al dejar de impulsar: vuelve al modo normal y
  // la patinadora frena poco a poco como siempre
  if (turbo) {
    if (push || menuOpen) turboIdle = 0;
    else turboIdle += dt;
    if (turboIdle > 0.99) {
      turbo = false;
      turboIdle = 0;
      say('Turbo desactivado', 1.4);
    }
  }
  // suavizado del giro: entra rápido y se suelta algo más lento
  const steerK = 1 - Math.exp(-(Math.abs(turn) >= Math.abs(steer) ? 16 : 9) * dt);
  steer += (turn - steer) * steerK;
  // durante las piruetas de suelo el rumbo no se gira: el giro lo marca la pirueta
  // (en una rutina el rumbo lo lleva el piloto automático)
  h += y || groundSpin || routine ? 0 : steer * dt * 4.5;
  const fx = Math.sin(h),
    fz = Math.cos(h);
  let f = vx * fx + vz * fz,
    s = vx * fz - vz * fx;
  if (y === 0) {
    if (!menuOpen) {
      // 10% menos de velocidad de patinaje; en fakie el impulso va hacia atrás
      const fDir = fakie ? -1 : 1,
        // montando o bajándose del trineo no se impulsa
        canPush = !sledRiding || sledPhase === 'ride' ? 1 : 0;
      f += fDir * push * 7.2 * dt * canPush;
      // en modo turbo acelera sola, pero solo mientras se impulse
      if (turbo && push) f += fDir * 17 * dt * canPush;
      // la pendiente del río cae siempre hacia el avance del recorrido (-z):
      // a favor empuja sola y en contra frena como la gravedad, con deriva
      // lateral si el trineo va cruzado
      if (sledRiding && sledPhase === 'ride' && !fallen) {
        const g = 4.2;
        f += -g * fz * dt;
        s += g * fx * dt;
      }
      s *= Math.exp(-3.5 * dt);
      f *= Math.exp(-(keys.ArrowDown || keys.KeyS || padBrake ? 2.5 : 0.25) * dt);
      // los cantos muerden al girar: cuanto más cerrado el giro, más se frena
      f *= Math.exp(-steer * steer * 0.38 * dt);
      // se sale del fakie al girar a favor de la marcha o al quedarse casi parada
      if (fakie && (f > 0.4 || (Math.abs(f) < 0.4 && !push))) {
        fakie = false;
        fakieT = 0;
      }
    }
    // si nadie gira, el fakie se suelta solo a los pocos segundos
    if (fakie) {
      fakieT += dt;
      if (fakieT > 3.5) exitFakie();
    }
  } else fakieT = 0;
  // el modo turbo sube el tope; al acabar, la velocidad baja suave
  // (con la rueda de trucos abierta la velocidad queda congelada)
  if (!menuOpen && !sledRiding && f > 9.9)
    f = 9.9 + (f - 9.9) * Math.exp(-(turbo ? 2.5 : 1.5) * dt);
  // en fakie se conserva la inercia hacia atrás al aterrizar de espaldas;
  // el trineo admite deslizar de espaldas con la misma inercia de la pendiente
  f = Math.max(sledRiding ? -12.5 : fakie ? -9.9 : -2.7, Math.min(20, f));
  // el trineo tiene un tope propio más bajo: baja rápida pero controlable
  if (sledRiding) f = Math.min(f, 12.5);
  vx = fx * f + fz * s;
  vz = fz * f - fx * s;
  if (arriving) {
    // se desliza y se detiene sola frente a la puerta
    vx *= Math.exp(-2.6 * dt);
    vz *= Math.exp(-2.6 * dt);
  }
  // piloto automático de la rutina: decide rumbo, velocidad y siguientes trucos
  if (routine) updateRoutine(dt);
  x += vx * dt;
  z += vz * dt;
  if (plazaMode) {
    // pista cuadrada: rebote en las bandas y choque con la isla central
    if (Math.abs(x) > PLAZA_LIMIT) {
      x = Math.sign(x) * PLAZA_LIMIT;
      vx *= -0.4;
      vz *= 0.9;
      burst(x, z, 0, 0, 12, 2);
    }
    if (Math.abs(z) > PLAZA_LIMIT) {
      z = Math.sign(z) * PLAZA_LIMIT;
      vz *= -0.4;
      vx *= 0.9;
      burst(x, z, 0, 0, 12, 2);
    }
    const cd = Math.hypot(x, z),
      minD = PLAZA_ISLAND_R + 0.5;
    if (cd < minD && y < 1.5 && !grind && !ramp) {
      const nx = cd > 0.001 ? x / cd : 0,
        nz = cd > 0.001 ? z / cd : 1;
      x = nx * minD;
      z = nz * minD;
      const vn = Math.min(0, vx * nx + vz * nz);
      vx -= 1.4 * vn * nx;
      vz -= 1.4 * vn * nz;
      burst(x, z, 0, 0, 10, 1.4);
    }
  } else {
    const lim = hw(z) - 0.7,
      off = x - cx(z);
    if (Math.abs(off) > lim) {
      x = cx(z) + Math.sign(off) * lim;
      vx *= -0.4;
      vz *= 0.9;
      burst(x, z, 0, 0, 12, 2);
    }
  }
  // ——— skatepark: engancharse a una barra, grindar y salir despedida ———
  if (!grind && !ramp && !fallen && !arriving && !photoCine && !menuOpen && !sledRiding && !routine) {
    const sp = Math.hypot(vx, vz);
    if (sp > 2.2) {
      const g = findGrind(x, z, vx / sp, vz / sp);
      // desde el suelo se sube sola; en el aire hay que caer cerca de la barra
      const reach = g && (y === 0 || (air && y > g.rail.y - 0.5 && y < g.rail.y + 0.7 && vy <= 1.5));
      if (reach) {
        grind = { rail: g.rail, t: g.t, dir: g.dir, speed: Math.max(3.4, sp), sparkT: 0, style: 0, mouseY: null };
        grindHit(1);
        x = g.rail.ax + (g.rail.bx - g.rail.ax) * g.t;
        z = g.rail.az + (g.rail.bz - g.rail.az) * g.t;
        y = g.rail.y;
        vx = g.rail.dx * g.dir * grind.speed;
        vz = g.rail.dz * g.dir * grind.speed;
        air = null;
        spiral = -1;
        groundSpin = null;
        points += 150;
        if (endlessMode) endlessTricks++;
        burst(x, z, 0, 0, 10, 1.4, y);
        say('Grind  +150', 1.5);
      }
    }
  }
  if (grind) {
    const r = grind.rail;
    grind.speed = Math.max(3.2, grind.speed - 0.55 * dt) + (turbo ? 2.4 : 0) * dt;
    grind.t += (grind.dir * grind.speed * dt) / r.len;
    const out = grind.t <= 0 || grind.t >= 1;
    grind.t = Math.max(0, Math.min(1, grind.t));
    x = r.ax + (r.bx - r.ax) * grind.t;
    z = r.az + (r.bz - r.az) * grind.t;
    y = r.y;
    vx = r.dx * grind.dir * grind.speed;
    vz = r.dz * grind.dir * grind.speed;
    // la patinadora mira hacia donde avanza sobre la barra
    const targetH = Math.atan2(vx, vz),
      dh = Math.atan2(Math.sin(targetH - h), Math.cos(targetH - h));
    h += dh * Math.min(1, 12 * dt);
    if (out) {
      // fin de la barra: se suelta y cae con un pequeño impulso
      air = { list: [], spin: 0, goal: 0, flip: 0, fp: 0, pose: null, pt: 0, fresh: {} };
      vy = 1.2;
      y += 0.01;
      grindHit(0.55);
      grind = null;
    } else {
      grind.sparkT -= dt;
      if (grind.sparkT <= 0) {
        grind.sparkT = 0.05;
        burst(x, z, -vx * 0.08, -vz * 0.08, 3, 1.1, y + 0.05);
      }
    }
  }
  // quarter: se sube toda la curva y se salta desde el labio
  if (!grind && !ramp && y === 0 && !fallen && !arriving && !photoCine && !sledRiding && !routine) {
    const sp = Math.hypot(vx, vz);
    if (sp > 2.5) {
      const q = findLaunch(x, z, vx / sp, vz / sp);
      if (q) {
        ramp = { q, u: 0, speed: Math.max(3.4, sp) };
        rampHit(0.85);
        spiral = -1;
        groundSpin = null;
        y = 0;
      }
    }
  }
  if (ramp) {
    const q = ramp.q,
      R = q.R,
      rx = x - q.x,
      rz = z - q.z,
      side = rx * q.fx + rz * q.fz,
      // eje lateral de la rampa para centrar la patinadora
      latx = q.fz,
      latz = -q.fx,
      lat = rx * latx + rz * latz,
      latMax = q.W * 0.34,
      latC = Math.max(-latMax, Math.min(latMax, lat));
    if (lat !== latC) {
      x += latx * (latC - lat);
      z += latz * (latC - lat);
    }
    ramp.speed = Math.max(3.1, ramp.speed - 0.5 * dt);
    vx = q.fx * ramp.speed;
    vz = q.fz * ramp.speed;
    // la patinadora se gira suavemente hacia la rampa
    const rampH = Math.atan2(q.fx, q.fz),
      dhR = Math.atan2(Math.sin(rampH - h), Math.cos(rampH - h));
    h += dhR * Math.min(1, 14 * dt);
    if (side < -2.5) {
      // se ha salido muy atrás de la base (no debería ocurrir al entrar)
      rampHit(0.4);
      ramp = null;
      y = 0;
    } else if (side >= R - 0.02) {
      // labio: mini salto con el impulso que traía de la rampa
      const sp = ramp.speed;
      y = R + 0.02;
      vy = 2.6 + sp * 0.32;
      air = { list: [], spin: 0, goal: 0, flip: 0, fp: 0, pose: null, pt: 0, fresh: {} };
      add('Quarter', 180);
      rampHit(1);
      ramp = null;
    } else {
      // la altura sigue la curva del quarter: los patines tocan la rampa
      const u = Math.max(0, Math.min(1, side / R));
      ramp.u = u;
      y = R - R * Math.sqrt(Math.max(0, 1 - u * u));
    }
  }
  if (air) {
    // en Biellmann y en Spagat el giro se controla como sobre el hielo: ratón
    // (apuntando), teclas mantenidas o stick del mando; sin entrada del jugador
    // no se gira y el cuerpo se queda recto, como siempre
    const poseSpin = (air.pose === 'KeyF' || air.pose === 'KeyQ') && air.pt > 0;
    const held = (a) => a.some((k) => air.fresh[k] && keys[k]),
      d = poseSpin
        ? Math.max(-1, Math.min(1, turn))
        : Number(held(['ArrowLeft', 'KeyA'])) - Number(held(['ArrowRight', 'KeyD']));
    // en Biellmann el giro se toma más despacio: el foco está en el agarre del
    // pie; el Spagat gira algo más vivo para poder clavar el 360
    const spinRate = poseSpin ? (air.pose === 'KeyQ' ? 9 : 6) : 12;
    if (d) {
      air.spin += d * spinRate * dt;
      // el objetivo es el siguiente medio giro en el sentido del giro, con
      // ~35° de margen: un toque clava el 180 y manteniendo sale el 360,
      // en vez de volver siempre al 180
      const abs = Math.abs(air.spin),
        sgn = air.spin < 0 ? -1 : 1;
      air.goal = poseSpin
        ? Math.max(1, Math.ceil((abs - 0.6) / Math.PI)) * Math.PI * sgn
        : Math.round(air.spin / TAU + d * 0.25) * TAU;
    } else air.spin += Math.max(-spinRate * dt, Math.min(spinRate * dt, air.goal - air.spin));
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
      // la fuerza del golpe depende de la velocidad de caída y del truco
      const fall = Math.max(
        0.3,
        Math.min(1, Math.abs(vy) / 9 + Math.min(0.25, air.list.length * 0.08)),
      );
      y = vy = 0;
      land(fall);
    }
  }
  const sp = Math.hypot(vx, vz);
  // el seguidor de la mano viaja con el líder: usa su velocidad para animar
  // cuerpo, sonido y estela aunque su velocidad física sea 0
  const spVis = duoId && duoRole === '' && !duoLead ? Math.max(sp, duoPartnerSp) : sp;
  dist = Math.max(dist, -z);
  const go = (!!push || turbo) && !wardrobeCine;
  stride += dt * (go ? (turbo ? 11 : 6) + Math.abs(steer) * 2.5 : 0);
  // la espiral apoya una sola cuchilla: el roce suena más agudo
  const onSpiral = spiral >= 0;
  // el patinador clásico sigue el vaivén sintético; Alejandra 3D dispara el
  // paso con el contacto real de sus cuchillas (más abajo), ya más lento.
  // Durante la sentada manda su propio audio, sin pasos encima.
  skateSteps(
    !isRigged() && go && y === 0 && !fallen && sp > 0.6 && !onSpiral && !groundSpin,
    stride,
  );
  // roce continuo de las dos cuchillas al dejarse llevar sin impulsarse
  skateGlide(
    y === 0 &&
      !fallen &&
      spVis > 0.4 &&
      !grind &&
      !ramp &&
      !groundSpin &&
      (onSpiral || !go),
    spVis,
    onSpiral ? 1.6 : 1,
  );
  // chirrido de la barandilla y traqueteo de madera al subir el quarter
  grindSound(!!grind && !fallen, grind ? grind.speed : 0, grind ? grind.style : 0);
  rampSound(!!ramp && !fallen, ramp ? ramp.speed : 0, ramp ? ramp.u || 0 : 0);
  const sw = go ? Math.sin(stride) : 0;
  // estela de nieve continua mientras va en turbo
  if (turbo && y === 0 && !fallen && sp > 6) {
    turboFx += dt;
    if (turboFx > 0.08) {
      turboFx = 0;
      burst(x - fx * 1.15, z - fz * 1.15, -vx * 0.15, -vz * 0.15, 2, 1.2);
    }
  } else turboFx = 0;
  // nieve levantada por los listones del trineo al bajar
  if (sledRiding && y === 0 && !fallen && sp > 4) {
    sledFx += dt;
    if (sledFx > 0.07) {
      sledFx = 0;
      burst(x - fx * 1.25, z - fz * 1.25, -vx * 0.12, -vz * 0.12, 2, 1);
    }
  } else sledFx = 0;
  // pareja de la mano: si soy el seguidor me pego al que impulsa
  if ((endlessMode || plazaMode) && !photoCine && !wardrobeCine && !arriving && !introActive) updateDuo(dt);
  // hundimiento en el agua: se hunde un par de metros antes de reaparecer
  const sink = waterT > 0 ? (1 - waterT / WATER_FALL) * 1.7 : 0;
  girl.position.set(x, y - sink, z);
  // el grind de lado gira el cuerpo cruzado sobre la barra
  const yawTarget = grind && grind.style === 2 ? -0.95 : 0;
  gyaw += (yawTarget - gyaw) * (1 - Math.exp(-10 * dt));
  // el giro visual de la salida del fakie se disuelve suave hasta 0
  fakieVis += (0 - fakieVis) * (1 - Math.exp(-8 * dt));
  girl.rotation.y =
    h + (air ? air.spin : 0) + (groundSpin ? groundSpin.angle : 0) + gyaw + fakieVis;
  // inclinación real de la rampa: los patines se alinean con la curva
  // (el cuerpo queda perpendicular a la superficie, hacia atrás al subir)
  const tiltTarget = ramp ? -Math.min(1.05, Math.asin(Math.min(1, ramp.u || 0))) : 0;
  tilt += (tiltTarget - tilt) * (1 - Math.exp(-14 * dt));
  girl.rotation.x = tilt;
  // balanceo lateral del trineo: se inclina en las curvas con inercia y una
  // leve oscilación para que se note la gravedad y el posible vuelco
  if (sledRiding && !fallen) {
    const bank =
      steer * Math.min(0.3, 0.08 + sp * 0.02) * Math.min(1, sp / 5) +
      Math.sin(t * 1.8) * 0.012;
    sledRollV += (bank - sledRoll) * 30 * dt;
    sledRollV *= Math.exp(-7 * dt);
    sledRoll = Math.max(-0.45, Math.min(0.45, sledRoll + sledRollV * dt));
  } else {
    sledRoll *= Math.exp(-12 * dt);
    sledRollV = 0;
  }
  girl.rotation.z = sledRoll;
  pivot.rotation.x =
    air && air.flip ? air.flip * Math.min(1, air.fp) * TAU : fallen && !isRigged() ? 1.4 : 0;
  pivot.position.y = fallen && !isRigged() ? 0.45 : 1.2;
  // el modelo riggeado trae clips más rectos: se le suma un balanceo lateral
  // de hasta 5° al empujar, una oscilación lenta al deslizar y un pequeño
  // vaivén extra al girar, para que se mueva como una persona de verdad
  const rigSway =
    isRigged() && !fallen
      ? sw * Math.min(1, spVis / 5) * 0.087 +
        Math.sin(t * 1.6) * 0.02 * Math.min(1, spVis / 2) +
        Math.abs(steer) * Math.sin(t * 3.1) * 0.022 * Math.min(1, spVis / 6)
      : 0;
  // durante el Biellmann y el Spagat giratorios, las piruetas de suelo y el
  // trineo el cuerpo no se balancea hacia el lado: solo rota/inclina lo justo
  const poseLean =
    (air && (air.pose === 'KeyF' || air.pose === 'KeyQ') && air.pt > 0) ||
    groundSpin ||
    sledRiding ||
    duoRole === 'ride'
      ? 0
      : 1;
  // el trineo cuelga del cuerpo: con él montado no se inclina hacia delante
  // para que los listones no se despeguen del hielo
  const bodyLeanX = sledRiding || duoRole === 'ride' ? 0 : Math.min(spVis * 0.03, 0.3);
  body.rotation.set(bodyLeanX, rigSway * 0.5, (steer * Math.min(spVis * 0.07, 0.48) + rigSway) * poseLean);
  // pasajero sentado en el trineo de otro jugador: pose de trineo sin huellas
  const sledSeat = !!duoId && duoRole === 'ride';
  if (isClassic()) {
    const pump = turbo ? 1.35 : 1,
      spN = Math.min(sp / 8, 1),
      braking = !!(keys.ArrowDown || keys.KeyS || padBrake),
      // flexión base algo más marcada al deslizar; crece al girar o frenar
      bendBase = 0.2 + spN * 0.1 + Math.abs(steer) * 0.12,
      kT = [bendBase, bendBase];
    legs.forEach((l, i) => {
      const s = i ? 1 : -1;
      // apenas abrimos las piernas a los lados: el balanceo es adelante/atrás
      l.rotation.set(sw * s * 0.45 * pump, 0, s * Math.max(0, sw * s) * 0.1 * pump);
      // al llevar la pierna atrás se cierra la rodilla (talón sube) y al
      // recogerla vuelve a flexionarse: el eje siempre es adelante/atrás
      const drive = sw * s;
      kT[i] = Math.max(0.08, bendBase + Math.max(0, drive) * 0.36 + Math.max(0, -drive) * 0.12);
    });
    if (braking) kT[0] = kT[1] = 0.5 + spN * 0.15;
    if (air) kT[0] = kT[1] = 0.5;
    arms.forEach((a, i) => {
      const s = i ? 1 : -1;
      a.rotation.set(
        -sw * s * 0.5 * pump,
        0,
        s * (y > 0 ? 1.6 : turbo ? 0.85 : 0.55 + Math.sin(t * 2) * 0.06),
      );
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
        kT[0] = kT[1] = 0.1;
      }
      if (P === 'KeyE') {
        l0.rotation.x = -0.7;
        l1.rotation.x = 1.9;
        a1.rotation.set(1.3, 0, 0.2);
        kT[0] = 0.3;
        kT[1] = 0.95;
      }
      if (P === 'KeyR') {
        l0.rotation.z = -0.9;
        l1.rotation.z = 0.9;
        a0.rotation.z = -2.4;
        a1.rotation.z = 2.4;
        kT[0] = kT[1] = 0.1;
      }
      if (P === 'KeyF') {
        l1.rotation.set(2.6, 0, 0);
        a0.rotation.set(2.8, 0, -0.2);
        a1.rotation.set(2.8, 0, 0.2);
        kT[0] = 0.25;
        kT[1] = 1.15;
      }
      burst(x, z, 0, 0, 2, 1, y + 1);
    }
    // postura de grind: normal, a una pierna o de lado (según el ratón)
    if (grind) {
      const wob = Math.sin(t * 8) * 0.06,
        [l0, l1] = legs,
        [a0, a1] = arms;
      if (grind.style === 1) {
        // una pierna: la derecha se levanta atrás y los brazos buscan equilibrio
        l0.rotation.set(-0.35, 0.15, -0.1 + wob);
        l1.rotation.set(1.5, 0, 0.3);
        a0.rotation.set(0.2, 0, -1.5 - wob);
        a1.rotation.set(0.1, 0, 1.3 + wob);
        body.rotation.set(0.1, 0, -0.08);
        kT[0] = 0.72;
        kT[1] = 0.3;
      } else if (grind.style === 2) {
        // de lado: rodillas cerradas y cuerpo girado sobre la barra
        l0.rotation.set(-0.7, 0.5, -0.2 + wob);
        l1.rotation.set(-0.35, -0.35, 0.2 + wob);
        a0.rotation.set(0.2, 0, -1.7 - wob);
        a1.rotation.set(-0.1, 0, 0.75 + wob);
        body.rotation.set(0.2, 0, -0.3 + wob * 0.5);
        kT[0] = 0.7;
        kT[1] = 0.62;
      } else {
        l0.rotation.set(-0.5, 0.18, -0.12 + wob);
        l1.rotation.set(-0.5, -0.18, 0.12 + wob);
        a0.rotation.set(0.3, 0, -1.35 - wob);
        a1.rotation.set(-0.2, 0, 1.35 + wob);
        body.rotation.set(0.14, 0, -0.16 + wob * 0.5);
        kT[0] = kT[1] = 0.58;
      }
    }
    if (fallen) kT[0] = kT[1] = 0.4;
    // ——— espiral arabesque: equilibrio sobre una pierna, la otra estirada atrás
    // el peso se suaviza: al sumar segundos la pose continúa sin ningún corte
    const spiralTarget =
      spiral >= 0
        ? Math.min(1, Math.min(spiral / SPIRAL_FADE, (spiralDur - spiral) / SPIRAL_FADE))
        : 0;
    spiralW += (spiralTarget - spiralW) * Math.min(1, dt * 16);
    const spiralE = spiralW * spiralW * (3 - 2 * spiralW);
    if (spiralE > 0.001 && y === 0 && !fallen && !grind && !ramp) {
      const [l0, l1] = legs,
        [a0, a1] = arms;
      // apoyo: pierna izquierda casi recta bajo el cuerpo
      l0.rotation.x += (0.04 - l0.rotation.x) * spiralE;
      l0.rotation.y += (0 - l0.rotation.y) * spiralE;
      l0.rotation.z += (0.04 - l0.rotation.z) * spiralE;
      // libre: pierna derecha estirada hacia atrás por encima de la cadera
      l1.rotation.x += (1.55 - l1.rotation.x) * spiralE;
      l1.rotation.y += (0.08 - l1.rotation.y) * spiralE;
      l1.rotation.z += (0.06 - l1.rotation.z) * spiralE;
      // brazos abiertos y tronco adelantado para el equilibrio
      a0.rotation.x += (0.18 - a0.rotation.x) * spiralE;
      a0.rotation.z += (-1.35 - a0.rotation.z) * spiralE;
      a1.rotation.x += (-0.05 - a1.rotation.x) * spiralE;
      a1.rotation.z += (1.45 - a1.rotation.z) * spiralE;
      body.rotation.x += (0.32 - body.rotation.x) * spiralE;
      kT[0] = kT[0] * (1 - spiralE) + 0.14 * spiralE;
      kT[1] = kT[1] * (1 - spiralE) + 0.1 * spiralE;
    }
    // ——— piruetas de suelo: camel y sentada ———
    if (groundSpin) {
      const e = groundSpin.w * groundSpin.w * (3 - 2 * groundSpin.w);
      if (e > 0.001 && y === 0 && !fallen) {
        const [l0, l1] = legs,
          [a0, a1] = arms;
        if (groundSpin.kind === 'camel') {
          // apoyo recto, pierna libre atrás y tronco adelantado
          l0.rotation.x += (0.04 - l0.rotation.x) * e;
          l0.rotation.y += (0 - l0.rotation.y) * e;
          l0.rotation.z += (0.04 - l0.rotation.z) * e;
          l1.rotation.x += (1.5 - l1.rotation.x) * e;
          l1.rotation.y += (0.06 - l1.rotation.y) * e;
          l1.rotation.z += (0.05 - l1.rotation.z) * e;
          a0.rotation.x += (0.2 - a0.rotation.x) * e;
          a0.rotation.z += (-1.2 - a0.rotation.z) * e;
          a1.rotation.x += (-0.1 - a1.rotation.x) * e;
          a1.rotation.z += (1.35 - a1.rotation.z) * e;
          body.rotation.x += (0.7 - body.rotation.x) * e;
          kT[0] = kT[0] * (1 - e) + 0.12 * e;
          kT[1] = kT[1] * (1 - e) + 0.12 * e;
        } else {
          // sentada: apoyo flexionado y pierna libre extendida al frente
          l0.rotation.x += (-0.18 - l0.rotation.x) * e;
          l0.rotation.y += (0 - l0.rotation.y) * e;
          l0.rotation.z += (0.08 - l0.rotation.z) * e;
          l1.rotation.x += (-1.35 - l1.rotation.x) * e;
          l1.rotation.y += (0.12 - l1.rotation.y) * e;
          l1.rotation.z += (0.08 - l1.rotation.z) * e;
          a0.rotation.x += (0.28 - a0.rotation.x) * e;
          a0.rotation.z += (-1.0 - a0.rotation.z) * e;
          a1.rotation.x += (-0.05 - a1.rotation.x) * e;
          a1.rotation.z += (1.05 - a1.rotation.z) * e;
          body.rotation.x += (0.22 - body.rotation.x) * e;
          kT[0] = kT[0] * (1 - e) + 1.45 * e;
          kT[1] = kT[1] * (1 - e) + 0.12 * e;
        }
      }
    }
    // flexión suave (~70 ms) y tobillo que mantiene el patín plano
    const kk = 1 - Math.exp(-14 * dt);
    kneeBend[0] += (kT[0] - kneeBend[0]) * kk;
    kneeBend[1] += (kT[1] - kneeBend[1]) * kk;
    knees.forEach((kn, i) => (kn.rotation.x = kneeBend[i]));
    ankles.forEach((f, i) => (f.rotation.x = -kneeBend[i] * 0.9));
    // baja el cuerpo lo justo para que la pierna de apoyo no se separe del hielo
    const hipX = [legs[0].rotation.x, legs[1].rotation.x],
      support =
        Math.abs(hipX[0]) * 0.8 + kneeBend[0] <= Math.abs(hipX[1]) * 0.8 + kneeBend[1] ? 0 : 1,
      drop = 0.44 * (1 - Math.cos(kneeBend[support]));
    body.position.y = -1.2 - drop;
    // la sentada necesita una bajada extra para que la cadera quede baja
    if (groundSpin) {
      const e = groundSpin.w * groundSpin.w * (3 - 2 * groundSpin.w);
      body.position.y = -1.2 - (groundSpin.kind === 'sit' ? 0.26 : 0.02) * e;
    }
  } else {
    charUpdate({
      sp: spVis,
      push: go ? 1 : 0,
      turn: steer,
      brake: !!(keys.ArrowDown || keys.KeyS || padBrake),
      air,
      stride,
      t,
      dt,
      hyper: turbo ? 1 : 0,
      grind: grind ? 1 : 0,
      grindStyle: grind ? grind.style : 0,
      fallen: fallen > 0,
      spiral: spiral >= 0,
      spin: groundSpin ? groundSpin.kind : null,
      rampU: ramp ? ramp.u || 0 : null,
      sled:
        sledRiding || sledSeat
          ? {
              phase: sledSeat
                ? 'ride'
                : sledPhase === 'mount'
                  ? 'mount'
                  : sledPhase === 'dismount'
                    ? 'dismount'
                    : 'ride',
              sp,
              clip: sledSeat ? null : sledDemo ? sledDemo.clip : null,
              passenger: sledSeat,
            }
          : null,
    });
    body.position.y = -1.2;
  }
  parts.forEach((o, i) => {
    const m = mparts[i];
    m.position.copy(o.position);
    m.rotation.copy(o.rotation);
  });
  mirror.position.y = -y;
  girl.updateMatrixWorld();
  let { x: px, y: py, z: pz } = neck.getWorldPosition(hit);
  const scarfFloor = 0.12;
  scarf.forEach((o, i) => {
    const p = o.position,
      k = 1 - Math.exp(-(30 - i * 2) * dt);
    p.x += (px - fx * 0.22 - p.x) * k;
    p.z += (pz - fz * 0.22 - p.z) * k;
    const resting = p.y <= scarfFloor + 0.03;
    const sway = resting ? 0 : Math.sin(t * 9 - i) * 0.04;
    p.y += (py - 0.45 / (1 + sp) + sway - p.y) * k;
    // el hielo la sostiene: la bufanda se apoya y resbala, no lo atraviesa
    if (p.y < scarfFloor) p.y = scarfFloor;
    o.lookAt(px, py, pz);
    px = p.x;
    py = p.y;
    pz = p.z;
  });
  // en la espiral y en las piruetas solo apoya el pie izquierdo: una sola cuchilla
  const spiralOn = spiral >= 0 && y === 0 && !fallen && !grind && !ramp;
  const spinOn = !!groundSpin;
  const oneFootOn = spiralOn || spinOn;
  const spin = groundSpin;
  // montada en el trineo, las huellas salen de sus dos listones reales
  const sledRails =
    sledRiding && y === 0 && !fallen && !grind && !ramp ? getSledRails(rigBlades) : null;
  // con Alejandra 3D las marcas salen de las cuchillas reales de cada bota,
  // así el trazo sigue la animación de empuje (más lenta) pie a pie
  const blades =
    !sledSeat && !sledRails && isRigged() && !oneFootOn && y === 0 && !fallen && !grind && !ramp && !sledRiding
      ? getRigBlades(rigBlades)
      : null;
  const bladeLow = blades ? Math.min(blades[0][1], blades[1][1]) : 0;
  const groundedNow = [false, false];
  [-1, 1].forEach((s, i) => {
    // el pasajero del trineo no deja huellas propias: las deja el conductor
    if (sledSeat) {
      feet[i] = null;
      return;
    }
    // el pie libre (derecho) va levantado: no deja marca ni arrastra el trazo anterior
    if (oneFootOn && i === 1) {
      feet[1] = null;
      return;
    }
    let p, lift;
    if (blades) {
      // contacto con histeresis: apoya al bajar de 5 cm y solo se suelta
      // al subir más de 10 cm, así ni las marcas ni el sonido parpadean
      const diff = blades[i][1] - bladeLow;
      groundedNow[i] = diff <= (bladeGrounded[i] ? 0.1 : 0.05);
      lift = !groundedNow[i];
      p = [blades[i][0], blades[i][2]];
    } else if (sledRails) {
      // el listón deja huella mientras siga apoyado; al balancearse el trineo
      // el lado que se levanta deja de marcar, como en la realidad
      p = [sledRails[i][0], sledRails[i][2]];
      lift = sledRails[i][1] > 0.08;
      groundedNow[i] = !lift;
    } else if (spin) {
      // la cuchilla de apoyo pivota: deja un pequeño círculo en el hielo
      const r = 0.12;
      p = [x + Math.cos(spin.angle) * r, z + Math.sin(spin.angle) * r];
      lift = false;
    } else {
      // el trineo deja dos surcos de listones, más separados que las cuchillas
      const w = sledRiding ? 0.55 : oneFootOn ? 0.06 : 0.18 + Math.max(0, sw * s) * 0.45;
      p = [x + fz * s * w, z - fx * s * w];
      lift = sledRiding ? false : oneFootOn ? false : Math.max(0, sw * s) > 0.5;
    }
    if (y === 0 && !lift && !fallen && (spinOn || spVis > 0.3)) {
      const q = feet[i];
      if (!q) feet[i] = p;
      else if (Math.hypot(p[0] - q[0], p[1] - q[1]) > 0.1) {
        mark(q, p);
        feet[i] = p;
      }
    } else feet[i] = null;
  });
  // audio del paso: contacto real más una pequeña anticipación según la
  // velocidad de bajada de la cuchilla, para compensar la latencia del audio
  if (blades) {
    if (!bladeGroundedValid) {
      bladeGrounded[0] = groundedNow[0];
      bladeGrounded[1] = groundedNow[1];
      bladePrevY[0] = blades[0][1];
      bladePrevY[1] = blades[1][1];
      bladeStepFired[0] = bladeStepFired[1] = false;
      bladeGroundedValid = true;
    } else {
      const dtv = Math.max(0.001, dt),
        nowMs = performance.now();
      let firedNow = false;
      for (let i = 0; i < 2; i++) {
        const y = blades[i][1],
          gap = y - (bladeLow + 0.035),
          fallSpeed = (bladePrevY[i] - y) / dtv; // positiva al bajar
        // al levantar la cuchilla se rearma el golpe para el siguiente apoyo
        if (gap > 0.16) bladeStepFired[i] = false;
        const edge = groundedNow[i] && !bladeGrounded[i] && !bladeStepFired[i];
        // tiempo estimado hasta el apoyo: se adelanta ~50 ms
        const ttc = fallSpeed > 0.12 && gap > 0 ? gap / fallSpeed : 99;
        const advance = !bladeStepFired[i] && ttc <= 0.05;
        if (
          !firedNow &&
          (edge || advance) &&
          go &&
          sp > 0.6 &&
          !fallen &&
          nowMs - bladeStepAt > 90
        ) {
          bladeStep();
          bladeStepAt = nowMs;
          firedNow = true;
          bladeStepFired[i] = true;
        }
        bladePrevY[i] = y;
      }
      bladeGrounded[0] = groundedNow[0];
      bladeGrounded[1] = groundedNow[1];
    }
  } else bladeGroundedValid = false;
  if (!feet[0] && !feet[1]) endStroke();
  glints.forEach((g, i) => (g.m.opacity = 0.55 + 0.45 * Math.sin(t * 5 + i * 3)));
  if (y === 0 && !fallen && sp > 2) {
    const k = steer * Math.min(1, sp / 6);
    if (Math.abs(k) > 0.2 || Math.abs(s) > 1) {
      const bite = 6 + Math.round(Math.abs(steer) * 9);
      burst(x, z, -fz * k * 3.2 - vx * 0.1, fx * k * 3.2 - vz * 0.1, bite, 1);
      const side = Math.sign(k || s);
      for (let j = 0; j < 3 + Math.round(Math.abs(steer) * 3); j++) {
        const d = rnd(0.4, 1.6) * side;
        flakes.add(x - fz * d + rnd(-0.2, 0.2), z + fx * d + rnd(-0.2, 0.2));
      }
    } else if (sp > 3.5) burst(x, z, -vx * 0.15, -vz * 0.15, 2, 0.9);
  }
  if (!plazaMode) {
    const cur = Math.floor(z / L);
    // los tramos donde va la patinadora y el de delante, de inmediato
    for (const i of [cur, cur - 1, cur - 2, cur + 1]) if (!chunks.has(i)) makeChunk(i);
    // precarga dos tramos más por delante: como mucho uno cada 80 ms para que
    // no haya picos de trabajo ni se note la generación
    chunkTimer -= dt;
    if (chunkTimer <= 0) {
      for (const i of [cur - 3, cur - 4, cur - 5, cur + 2]) {
        if (!chunks.has(i)) {
          makeChunk(i);
          chunkTimer = 0.08;
          break;
        }
      }
    }
    // el descarte respeta la precarga: no se borra lo que acaba de crearse
    for (const i of [...chunks.keys()]) if (i < cur - 5 || i > cur + 3) dropChunk(i);
    // las casas de ciudad se ocultan cuando el tramo queda lejos
    updateTownCulling(x, z);
    for (const a of islands) {
      const dx = x - a.x,
        dz = z - a.z,
        d = Math.hypot(dx, dz) || 1;
      // mientras grinda o sube una rampa no se empuja contra los islotes:
      // la pieza ya está libre de ellos y así nunca se atasca
      if (d < a.r && y < 1.5 && !grind && !ramp) {
        const nx = dx / d,
          nz = dz / d,
          vn = Math.min(0, vx * nx + vz * nz);
        x = a.x + nx * a.r;
        z = a.z + nz * a.r;
        vx -= 1.4 * vn * nx;
        vz -= 1.4 * vn * nz;
      }
    }
  }
  // hielo roto: pisar el agua hace caer a la patinadora; el resto del río se
  // comporta como siempre. El respawn devuelve al último punto seguro.
  if (endlessMode && waterT <= 0 && y === 0 && !fallen && !grind && !ramp && !arriving && !photoCine) {
    if (waterAt(x, z)) startWaterFall();
    else {
      safeX = x;
      safeZ = z;
      safeH = h;
    }
  }
  if (waterT > 0) {
    waterT -= dt;
    if (waterT <= 0) {
      waterT = 0;
      respawnFromWater();
    }
  }
  fallen = Math.max(0, fallen - dt);
  updateSpray(dt);
  updateSnow(dt, x, z, t);
  updateMarks(t);
  flakes.update(dt);

  // ——— la experiencia guiada ———
  while (stage < STAGES.length && dist >= STAGES[stage].d) {
    say(STAGES[stage].m, 3.2);
    stage++;
  }
  // ——— tutorial: a los 166 m enseña el clic derecho de los trucos ———
  if (!mouseTutShown && dist >= 166 && !arriving && !introActive && !photoCine) {
    mouseTutShown = true;
    const tut = document.getElementById('tut-mouse');
    if (tut) {
      tut.classList.add('show');
      window.setTimeout(() => tut.classList.remove('show'), 5600);
    }
  }
  const letter = plazaMode ? null : collectLetter(x, z);
  if (letter) {
    burst(x, z, 0, 0, 36, 2.2);
    for (let j = 0; j < 18; j++)
      glints[1].add(letter.x + rnd(-1, 1), letter.z + rnd(-1, 1));
    for (let j = 0; j < 22; j++)
      flakes.add(letter.x + rnd(-1.2, 1.2), letter.z + rnd(-1.2, 1.2));
    // BESO completo: la estela de las cuchillas se mantiene blanca con brillo
    if (letter.n === letter.total) celebrateTrail();
    if (letter.n === letter.total) {
      say('B E S O Completado', 3);
      window.setTimeout(() => say('Te lo doy ahora mismo.'), 3000);
    } else
      say(letter.letter === 'E' ? 'Pronto patinaremos juntos...' : `${letter.word} · ${letter.n}/${letter.total}`, 3);
  }
  const heart = plazaMode ? null : collectHeart(x, z);
  if (heart) {
    burst(x, z, 0, 0, 26, 1.8);
    for (let j = 0; j < 14; j++)
      glints[1].add(heart.x + rnd(-1, 1), heart.z + rnd(-1, 1));
    for (let j = 0; j < 12; j++)
      flakes.add(heart.x + rnd(-1, 1), heart.z + rnd(-1, 1));
    sayCount(`♥ ${heart.n}/${heart.total}`, 1.5);
  }
  if (!plazaMode) {
    updateGuide(t, (guideT += dt));
    updateLetters(t);
    updateHearts(t);
    updatePhotoButtons(t);
  }
  // la cola de frases sale en orden, nunca durante una cinemática de cartel
  if (!photoCine && sayQueue.length && performance.now() >= sayUntil) {
    const p = sayQueue.shift();
    showSay(p.m, p.s, p.big, p.key);
  }
  if (
    !endlessMode &&
    !plazaMode &&
    !arriving &&
    !photoCine &&
    (Math.hypot(x - DOOR.x, z - DOOR.z) < 12 || z <= -GOAL + 3)
  ) {
    arriving = true;
    arriveT = 0;
    arriveSent = false;
    spiral = -1;
    endGroundSpin(true);
    arriveFrom.copy(cam.position);
    arriveLook.copy(look);
    playHallVideo();
    setTrickMenu(false);
    hideSay();
    for (const id of ['chars']) {
      const el = document.getElementById(id);
      if (el) el.style.opacity = '0';
    }
  }

  const scoreDist = document.getElementById('score-dist');
  if (scoreDist) scoreDist.textContent = `${Math.max(0, Math.round(dist - distOffset))} m`;
  const beso = document.getElementById('beso');
  if (beso) {
    const flags = getLettersFlags();
    for (let i = 0; i < beso.children.length; i++)
      beso.children[i].classList.toggle('on', !!flags[i]);
    // al reunir las cuatro letras, animación de celebración en el HUD
    if (!besoDone && getLettersFound() === lettersTotal) {
      besoDone = true;
      beso.classList.add('complete');
    }
  }
  const heartsEl = document.getElementById('hearts');
  if (heartsEl) heartsEl.textContent = `♥ ${getHeartsFound()} / ${heartsTotal}`;
  const fill = document.getElementById('prog-fill');
  if (fill) fill.style.width = `${Math.min(100, (dist / GOAL) * 100).toFixed(1)}%`;
  if (endlessMode || plazaMode) {
    // avatares remotos + envío del estado propio a la sala
    const localSeat =
      sledRiding && duoId && duoRole === 'drive'
        ? { id: mpSelfId || '', x, y, z, h }
        : null;
    // datos de la pareja local para pegar el avatar remoto al lado correcto
    const localDuo =
      duoId && mpSelfId
        ? { id: mpSelfId, x, z, h, sp: Math.hypot(vx, vz), lead: duoLead, role: duoRole }
        : null;
    updateRemoteSkaters(dt, t, localSeat, localDuo);
    mp.publishState(localNetState());
    if (endlessMode) updateEndless(dt, t);
  }

  if (arriving) {
    arriveT += dt;
    const HERO_T = 2.9,
      HOLD_T = 0.5,
      CINE_T = 7.8,
      baseFov = cam.aspect < 1 ? 44 : 30,
      sweep = (k) => k * k * (3 - 2 * k);
    // plano general frente a la fachada
    cineCam.set(DOOR.x + 2.2, 4, DOOR.z + 15);
    cineA.set(DOOR.x, 2.6, DOOR.z - 1);
    // dentro del pasillo, ya mirando la foto del fondo; la distancia final
    // se calcula para que el cuadro entero quepa en pantalla
    const photoZ = DOOR.z - 8.17,
      endFov = baseFov + 8,
      halfV = (endFov * Math.PI) / 360,
      halfH = Math.atan(Math.tan(halfV) * cam.aspect),
      endDist = Math.max(2.15 / Math.tan(halfV), 2.7 / Math.tan(halfH));
    cineB.set(DOOR.x, 2.35, photoZ + endDist);
    cineC.set(DOOR.x, 1.8, photoZ);
    if (arriveT < HERO_T) {
      const e = sweep(arriveT / HERO_T);
      cam.position.lerpVectors(arriveFrom, cineCam, e);
      cineLook.lerpVectors(arriveLook, cineA, e);
      cam.fov = baseFov;
      cam.updateProjectionMatrix();
    } else if (arriveT < HERO_T + HOLD_T) {
      cam.position.copy(cineCam);
      cineLook.copy(cineA);
    } else {
      const k = Math.min(1, (arriveT - HERO_T - HOLD_T) / (CINE_T - HERO_T - HOLD_T));
      const e = sweep(k);
      // la cámara cruza la puerta y se adentra en el pasillo
      cam.position.lerpVectors(cineCam, cineB, e);
      // vuela por encima del porche y baja al cruzar la puerta
      cam.position.y += Math.sin(k * Math.PI) * 0.55;
      cineLook.lerpVectors(cineA, cineC, e);
      // se abre el objetivo al entrar para abarcar la foto entera
      cam.fov = baseFov + 8 * e;
      cam.updateProjectionMatrix();
    }
    cam.lookAt(cineLook);
    // el fundido se lanza cuando la cámara ya está dentro encuadrando la foto entera
    if (!arriveSent && arriveT >= 8.8) {
      arriveSent = true;
      window.dispatchEvent(new CustomEvent('rio:arrive'));
    }
  } else if (wardrobeCine) {
    // ——— primer plano del vestuario: de frente y con el cuerpo entero ———
    const w = wardrobeCine,
      ease = (k) => k * k * (3 - 2 * k);
    if (w.closing) {
      w.closeT += dt;
      const e = ease(Math.min(1, w.closeT / 1.15));
      // se vuelve a la misma cámara de juego que había antes del acercamiento
      cineCam.set(look.x + 12, 25, look.z + 25);
      cam.position.lerpVectors(w.closeFrom, cineCam, e);
      cineLook.lerpVectors(w.closeLook, look, e);
      cam.lookAt(cineLook);
      if (w.closeT >= 1.15) {
        cam.position.copy(cineCam);
        cam.lookAt(look);
        wardrobeCine = null;
      }
    } else {
      w.t += dt;
      const e = ease(Math.min(1, w.t / 1.45));
      cam.position.lerpVectors(w.fromPos, w.camPos, e);
      cineLook.lerpVectors(w.fromLook, w.target, e);
      cam.lookAt(cineLook);
    }
  } else if (photoCine) {
    // ——— cinemática de la foto: zoom en primera persona y vuelta ———
    // la de dar de comer a Hanna es algo más rápida que las demás
    photoCine.t += dt;
    const T_ZOOM = photoCine.fast ? FEED_ZOOM : 2.2,
      T_HOLD = photoCine.hold,
      T_BACK = photoCine.fast ? 1.15 : 1.5,
      T1 = T_ZOOM,
      T2 = T1 + T_HOLD,
      T3 = T2 + T_BACK,
      ease = (k) => k * k * (3 - 2 * k);
    if (photoCine.feed) updateFeedBone(photoCine, T1);
    if (photoCine.t < T1) {
      const e = ease(photoCine.t / T1);
      cam.position.lerpVectors(photoCine.fromPos, photoCine.camPos, e);
      cineLook.lerpVectors(photoCine.fromLook, photoCine.target, e);
    } else if (photoCine.t < T2) {
      cam.position.copy(photoCine.camPos);
      cineLook.copy(photoCine.target);
    } else if (photoCine.t < T3) {
      const e = ease((photoCine.t - T2) / T_BACK);
      cam.position.lerpVectors(photoCine.camPos, photoCine.fromPos, e);
      cineLook.lerpVectors(photoCine.target, photoCine.fromLook, e);
    } else {
      photoCine = null;
      hideFeedBone();
      setHannaFocus(false);
    }
    if (photoCine) cam.lookAt(cineLook);
  } else {
    look.lerp(hit.set(x + vx * 0.25, 0, z + vz * 0.25 - 1), 1 - Math.exp(-3 * dt));
    if (introActive) {
      // ——— cinematografía de entrada: despertar de un sueño ———
      introT += dt;
      const baseFov = cam.aspect < 1 ? 44 : 30;
      const ease = (k: number) => k * k * (3 - 2 * k);
      introTarget.set(look.x + 12, 25, look.z + 25);
      if (introT < INTRO_LEAD) {
        // 0-2.2 s: la cámara atraviesa las nubes con calma antes del zoom
        const e = ease(Math.min(1, introT / INTRO_LEAD));
        introPos.lerpVectors(introCloudStart, introCamStart, e);
        cam.fov = 46 + (40 - 46) * e;
        introDof = 0.25;
      } else if (introT < INTRO_LEAD + INTRO_CUT) {
        // 2.2-5.2 s: aparece desde muy arriba mientras se abre el fundido
        const e = ease(Math.min(1, (introT - INTRO_LEAD) / INTRO_CUT));
        introPos.lerpVectors(introCamStart, introCamMid, e);
        cam.fov = 40 + (34 - 40) * e;
        // el desenfoque crece poco a poco para enlazar con el tramo final
        introDof = 0.25 + 0.15 * e;
      } else {
        // 5.2-8.2 s: la cámara baja hasta el personaje y arranca el juego
        const e = ease(
          Math.min(1, (introT - INTRO_LEAD - INTRO_CUT) / (INTRO_T - INTRO_LEAD - INTRO_CUT)),
        );
        introPos.lerpVectors(introCamMid, introTarget, e);
        cam.fov = 34 + (baseFov - 34) * e;
        // al empezar a bajar hay menos profundidad de campo; vuelve a la normal al llegar
        introDof = 0.4 + 0.6 * e;
      }
      cam.position.copy(introPos);
      // el punto de mira converge al mismo que usa la cámara de juego
      const kLook = ease(Math.min(1, introT / INTRO_T));
      introLook.set(look.x, 0.9 * (1 - kLook) + look.y * kLook, look.z);
      cam.lookAt(introLook);
      cam.updateProjectionMatrix();
      updateClouds(introT);
      // color desaturado → saturado
      const k = Math.min(1, introT / 5.2);
      const s = k * k * (3 - 2 * k);
      ren.domElement.style.filter = `saturate(${(0.06 + 0.94 * s).toFixed(3)}) contrast(${(1.05 - 0.05 * s).toFixed(3)}) brightness(${(0.9 + 0.1 * s).toFixed(3)})`;
      const fade = document.getElementById('cine-fade');
      if (fade) fade.style.opacity = String(Math.max(0, 1 - introT / 1.5));
      if (introT >= INTRO_T) {
        introActive = false;
        introDof = 1;
        stopWind(0.5);
        hideClouds();
        ren.domElement.style.filter = '';
        popIntroFog();
        cam.far = 200;
        cam.fov = baseFov;
        cam.updateProjectionMatrix();
        // la cinemática ha terminado: ahora sí entra el HUD del recorrido
        setHudIntroHidden(false);
        if (fade) {
          fade.style.opacity = '0';
          fade.style.display = 'none';
        }
      }
    } else {
      // en trineo (propio o de acompañante) la cámara baja un poco: se siente
      // más la pendiente
      const onSled = sledRiding || duoRole === 'ride';
      cam.position.set(look.x + 12, onSled ? 22.5 : 25, look.z + (onSled ? 23 : 25));
      cam.lookAt(look);
    }
  }
  if (!endlessMode) sun.position.set(x - 26, 23, z - 4);
  sun.target.position.set(x, 0, z);
  // la rueda abierta (trucos, skatepark o rutinas) sigue a la patinadora
  if ((menuOpen || parkOpen || routineOpen) && performance.now() - menuFollowStamp > 45) {
    menuFollowStamp = performance.now();
    positionWheel(routineOpen ? 'routine-menu' : menuOpen ? 'trick-menu' : 'park-menu');
  }
  // fauna viva del río: ciervos y oso polar (la Plaza no tiene fauna)
  if (!plazaMode) updateFauna(dt, x, z);
  updateHannaRing();
  if (endlessMode) {
    // cuidado de Hanna y huesos que se recogen por el cauce
    updateHannaCare(dt, Math.hypot(vx, vz));
    const bone = updateHannaBones(dt, x, z);
    if (bone) {
      burst(bone.x, bone.z, 0, 0, 16, 1.3);
      for (let j = 0; j < 8; j++)
        glints[1].add(bone.x + rnd(-0.8, 0.8), bone.z + rnd(-0.8, 0.8));
    }
  }
  if (!plazaMode) updateRestaurantDog(dt, x, z);
  if (!endlessMode && !plazaMode) {
    // vale único en mitad del cauce, a 600 m del recorrido
    const vale = updateValePickup(dt, x, z);
    if (vale) {
      burst(vale.x, vale.z, 0, 0, 26, 1.8);
      for (let j = 0; j < 12; j++)
        glints[1].add(vale.x + rnd(-1, 1), vale.z + rnd(-1, 1));
      say('Vale conseguido · Patinaje sobre hielo', 3);
    }
  }
  // hora, sol, luna y emisión nocturna del hielo
  updateLight(dt, x, z, endlessMode ? endlessSunColor : null);
  // en la cinemática del restaurante la profundidad de campo se desactiva sola;
  // en la cinemática de la foto se fuerza enfocando justo la foto. En la caída
  // de entrada y en trineo el foco sigue al personaje para no desenfocarlo.
  // El vestuario tiene su propio foco: la patinadora siempre nítida de cerca.
  const focusOverride = photoCine
    ? cam.position.distanceTo(photoCine.target)
    : wardrobeCine
      ? characterFocusDepth()
      : null;
  const followFocus =
    !photoCine && !wardrobeCine && (skyFalling || sledRiding || duoRole === 'ride')
      ? characterFocusDepth()
      : null;
  renderFrame(
    arriving,
    focusOverride,
    !!photoCine,
    introActive ? introDof : 1,
    followFocus,
  );
  // (la niebla y la profundidad de campo se aplican dentro de renderFrame)
}

// indicadores sobre Hanna: anillo rosa de aviso y anillo ámbar de comida
let hannaRingEl = null,
  hannaFoodEl = null,
  hannaRingOn = false,
  hannaFoodOn = false,
  hannaScreenOn = false,
  hannaScreenX = 0,
  hannaScreenY = 0,
  hannaHintUntil = 0,
  hannaNextHint = 0;
const hannaRingP = new T.Vector3();
const HANNA_HINT_MS = 4000; // dos parpadeos de aviso
const HANNA_HINT_GAP_MS = 300000; // vuelve a avisar pasados unos minutos
function updateHannaRing(forceHide = false) {
  if (!hannaRingEl) hannaRingEl = document.getElementById('hanna-ring');
  if (!hannaFoodEl) hannaFoodEl = document.getElementById('hanna-food');
  const now = performance.now();
  let showPink = false,
    showFood = false;
  hannaScreenOn = false;
  const info =
    !forceHide && endlessMode && !stopped && !arriving && !introActive && !photoCine && !wardrobeCine && !menuOpen && !parkOpen && !routine
      ? getHannaFaceInfo()
      : null;
  if (info && info.onShore && info.waiting) {
    hannaRingP.set(info.x, info.y + 0.5, info.z).project(cam);
    if (hannaRingP.z < 1 && Math.abs(hannaRingP.x) < 1.1 && Math.abs(hannaRingP.y) < 1.1) {
      hannaScreenX = (hannaRingP.x * 0.5 + 0.5) * window.innerWidth;
      hannaScreenY = (-hannaRingP.y * 0.5 + 0.5) * window.innerHeight;
      hannaScreenOn = true;
      const px = hannaScreenX.toFixed(1) + 'px',
        py = hannaScreenY.toFixed(1) + 'px';
      if (hannaRingEl) {
        hannaRingEl.style.left = px;
        hannaRingEl.style.top = py;
      }
      if (hannaFoodEl) {
        hannaFoodEl.style.left = px;
        hannaFoodEl.style.top = py;
      }
      // con hambre y huesos encima, el aviso pasa a ser el anillo de comida
      if (isHannaHungry() && getHannaBones() > 0) {
        showFood = true;
      } else {
        // si no le ha dado clic, el aviso rosa vuelve pasado un rato
        if (now >= hannaNextHint) {
          hannaHintUntil = now + HANNA_HINT_MS;
          hannaNextHint = hannaHintUntil + HANNA_HINT_GAP_MS;
        }
        showPink = now < hannaHintUntil;
      }
    }
  }
  if (showPink !== hannaRingOn) {
    hannaRingOn = showPink;
    if (hannaRingEl) hannaRingEl.classList.toggle('on', showPink);
  }
  if (showFood !== hannaFoodOn) {
    hannaFoodOn = showFood;
    if (hannaFoodEl) hannaFoodEl.classList.toggle('on', showFood);
  }
}

// ——— cinemática de dar un hueso a Hanna (más breve que las demás) ———
const FEED_ZOOM = 1.6;
let feedBone: any = null;
const feedHand = [0, 0, 0];
function ensureFeedBone() {
  if (!feedBone) {
    feedBone = createBoneProp(0.3);
    scene.add(feedBone);
  }
  return feedBone;
}
function hideFeedBone() {
  if (feedBone) feedBone.visible = false;
}

function startHannaFeedView(hanna) {
  if (stopped || arriving || introActive || photoCine) return;
  vx = vz = y = vy = 0;
  air = null;
  grind = null;
  ramp = null;
  spiral = -1;
  endGroundSpin(true);
  tilt = 0;
  gyaw = 0;
  fallen = 0;
  feet = [null, null];
  ptr = null;
  setTrickMenu(false);
  pauseSay();
  setHannaFocus(true);
  // la patinadora se gira hacia Hanna para ofrecerle el hueso
  h = Math.atan2(hanna.x - x, hanna.z - z);
  // plano lateral: se ve a la patinadora ofreciendo el hueso y a Hanna cogiendo
  let dx = x - hanna.x,
    dz = z - hanna.z;
  const d = Math.hypot(dx, dz);
  if (d < 0.2) {
    dx = Math.sin(hanna.yaw);
    dz = Math.cos(hanna.yaw);
  } else {
    dx /= d;
    dz /= d;
  }
  let sx = -dz,
    sz = dx;
  const mx = (x + hanna.x) / 2,
    mz = (z + hanna.z) / 2,
    side = 3,
    center = cx(mz);
  // se elige el lado con más hueco hacia el centro del cauce
  if (Math.abs(mx + sx * side - center) > Math.abs(mx - sx * side - center)) {
    sx = -sx;
    sz = -sz;
  }
  photoCine = {
    t: 0,
    fast: true,
    feed: true,
    fromPos: cam.position.clone(),
    fromLook: look.clone(),
    camPos: new T.Vector3(mx + sx * side, 1.3, mz + sz * side),
    target: new T.Vector3(mx, 0.85, mz),
    mouth: new T.Vector3(hanna.x, hanna.y + 0.58, hanna.z),
    hold: 2.3,
  };
  ensureFeedBone().visible = true;
  updateFeedBone(photoCine, FEED_ZOOM);
}

// el hueso pequeño sale de la mano derecha y se ofrece a Hanna durante el plano
function updateFeedBone(cine, zoom) {
  const bone = feedBone;
  if (!bone) return;
  if (cine.t >= zoom + cine.hold) {
    bone.visible = false;
    return;
  }
  const held = isRigged() && getRigHand(feedHand);
  if (held) {
    // se adelanta un poco desde la muñeca hacia Hanna para que se vea ofrecido
    const ox = cine.mouth.x - feedHand[0],
      oz = cine.mouth.z - feedHand[2],
      ol = Math.hypot(ox, oz) || 1;
    feedHand[0] += (ox / ol) * 0.1;
    feedHand[2] += (oz / ol) * 0.1;
  }
  const hx = held ? feedHand[0] : x + Math.sin(h) * 0.34,
    hy = held ? feedHand[1] : 1.02,
    hz = held ? feedHand[2] : z + Math.cos(h) * 0.34;
  const k = Math.max(0, Math.min(1, (cine.t - (zoom - 0.15)) / Math.max(0.55, cine.hold * 0.7)));
  const e = k * k * (3 - 2 * k);
  if (e > 0.98 && !cine.loved) {
    cine.loved = true;
    hannaLoveBurst(4);
  }
  const gx = hx + (cine.mouth.x - hx) * e,
    gy = hy + (cine.mouth.y - hy) * e + Math.sin(e * Math.PI) * 0.07,
    gz = hz + (cine.mouth.z - hz) * e;
  bone.position.set(gx, gy, gz);
  bone.lookAt(cine.mouth);
}

// vista cercana de Hanna: la cámara baja hasta su cara, enfocada, y vuelve
function startHannaView(hanna) {
  if (stopped || arriving || introActive || photoCine) return;
  vx = vz = y = vy = 0;
  air = null;
  grind = null;
  ramp = null;
  spiral = -1;
  endGroundSpin(true);
  tilt = 0;
  gyaw = 0;
  fallen = 0;
  feet = [null, null];
  ptr = null;
  setTrickMenu(false);
  // las frases del juego no deben verse durante el primer plano
  pauseSay();
  setHannaFocus(true);
  // encuadre pov: delante de su hocico, un poco por encima de su cabeza y con
  // una distancia mínima de seguridad para no meternos nunca dentro de ella
  let dx = x - hanna.x,
    dz = z - hanna.z;
  const d = Math.hypot(dx, dz);
  if (d < 0.2) {
    dx = Math.sin(hanna.yaw);
    dz = Math.cos(hanna.yaw);
  } else {
    dx /= d;
    dz /= d;
  }
  const standoff = Math.min(1.7, Math.max(1.3, d - 0.55));
  photoCine = {
    t: 0,
    fromPos: cam.position.clone(),
    fromLook: look.clone(),
    camPos: new T.Vector3(hanna.x + dx * standoff, hanna.y + 1.02, hanna.z + dz * standoff),
    target: new T.Vector3(hanna.x + dx * 0.3, hanna.y + 0.68, hanna.z + dz * 0.3),
    hold: 4.4,
  };
}

function startPhotoView(view) {
  if (stopped || arriving || introActive || photoCine) return;
  vx = vz = y = vy = 0;
  air = null;
  grind = null;
  ramp = null;
  spiral = -1;
  endGroundSpin(true);
  tilt = 0;
  gyaw = 0;
  fallen = 0;
  feet = [null, null];
  ptr = null;
  setTrickMenu(false);
  // las frases del juego no deben verse durante la vista del cartel
  pauseSay();
  photoCine = {
    t: 0,
    fromPos: cam.position.clone(),
    fromLook: look.clone(),
    camPos: view.camPos.clone(),
    target: view.target.clone(),
    hold: view.hold ?? 3.2,
  };
}

// ——— vestuario: triple toque sobre la propia patinadora ———
// la cámara se coloca delante de su cara (siempre el frente real, esté donde
// esté) a la distancia justa para que el cuerpo entero quepa en pantalla
function wardrobeFrame() {
  const halfTan = Math.tan((cam.fov * Math.PI) / 360),
    hfovTan = Math.max(0.2, halfTan * cam.aspect),
    portrait = cam.aspect < 0.85;
  let dist = (1.5 / halfTan) * (portrait ? 1.5 : 1);
  dist = Math.max(dist, 0.68 / hfovTan);
  dist *= 1.04;
  // en vertical el panel queda a la derecha: la figura se desplaza a la izquierda
  const rx = Math.cos(h),
    rz = -Math.sin(h),
    shift = portrait ? dist * hfovTan * 0.5 : 0;
  return {
    camPos: new T.Vector3(x + Math.sin(h) * dist, y + 1.32, z + Math.cos(h) * dist),
    target: new T.Vector3(x + rx * shift, y + 1.2, z + rz * shift),
  };
}
function openWardrobeView() {
  if (wardrobeCine || stopped || arriving || introActive || photoCine || (!endlessMode && !plazaMode)) return;
  if (fallen || waterT > 0 || y > 0 || sledRiding || duoId || routine) return;
  const frame = wardrobeFrame();
  wardrobeCine = {
    t: 0,
    closing: false,
    closeT: 0,
    fromPos: cam.position.clone(),
    fromLook: look.clone(),
    camPos: frame.camPos,
    target: frame.target,
    closeFrom: null,
    closeLook: null,
  };
  // la patinadora se queda quieta y de frente durante la cinemática
  vx = vz = y = vy = 0;
  steer = 0;
  fakie = false;
  fakieVis = 0;
  air = null;
  grind = null;
  ramp = null;
  spiral = -1;
  endGroundSpin(true);
  tilt = 0;
  gyaw = 0;
  fallen = 0;
  feet = [null, null];
  ptr = null;
  for (const k in keys) keys[k] = 0;
  setTrickMenu(false);
  setParkMenu(false);
  setRoutineMenu(false);
  // el selector de personajes de la esquina queda plegado al volver
  const charList = document.getElementById('charList');
  if (charList) charList.classList.remove('open');
  const charBtn = document.getElementById('charBtn');
  if (charBtn) {
    charBtn.setAttribute('aria-expanded', 'false');
    charBtn.parentElement?.classList.remove('show');
  }
  hideSay();
  clicks = [];
  girlClicks = [];
  window.dispatchEvent(
    new CustomEvent('rio:wardrobe', { detail: { open: true, colors: readWardrobeColors() } }),
  );
}
export function closeWardrobe() {
  if (!wardrobeCine || wardrobeCine.closing) return;
  wardrobeCine.closing = true;
  wardrobeCine.closeT = 0;
  wardrobeCine.closeFrom = cam.position.clone();
  wardrobeCine.closeLook = cineLook.clone();
  window.dispatchEvent(new CustomEvent('rio:wardrobe', { detail: { open: false } }));
}
export function setWardrobeColor(part, color) {
  applyWardrobeColor(part, color);
}
export function resetWardrobe() {
  resetWardrobeColors();
  return readWardrobeColors();
}
const tapPoint = new T.Vector3();
function tappedOwnCharacter(e) {
  const rect = cv.getBoundingClientRect();
  const ndc = new T.Vector2(
    ((e.clientX - rect.left) / rect.width) * 2 - 1,
    1 - ((e.clientY - rect.top) / rect.height) * 2,
  );
  const root = getLocalRigRoot();
  if (root) {
    ray.setFromCamera(ndc, cam);
    if (ray.intersectObject(root, true).length) return true;
  }
  // área táctil generosa alrededor del cuerpo, para que en móvil sea fácil
  tapPoint.set(x, y + 1.2, z).project(cam);
  if (tapPoint.z >= 1) return false;
  const sx = (tapPoint.x * 0.5 + 0.5) * rect.width + rect.left,
    sy = (-tapPoint.y * 0.5 + 0.5) * rect.height + rect.top,
    radius = e.pointerType === 'touch' ? 92 : 42;
  return Math.hypot(e.clientX - sx, e.clientY - sy) < radius;
}


export function teleportToRestaurant() {
  if (stopped || arriving) return;
  x = DOOR.x;
  z = DOOR.z + 10;
  vx = vz = y = vy = 0;
  h = Math.PI;
  air = null;
  grind = null;
  ramp = null;
  spiral = -1;
  groundSpin = null;
  tilt = 0;
  gyaw = 0;
  fallen = 0;
  feet = [null, null];
  ptr = null;
  guideT = 1e9;
  setTrickMenu(false);
  look.set(x, 0, z - 3);
  cam.position.set(look.x + 12, 25, look.z + 25);
  cam.lookAt(look);
}

function startIntroCinematic() {
  if (!running || arriving || endlessMode) return;
  introRequested = false;
  introT = 0;
  introActive = true;
  introDof = 0.25;
  // el HUD (metros, BESO, corazones…) espera a que termine la cinemática
  setHudIntroHidden(true);
  look.set(x, 0, z - 1);
  introCloudStart.set(look.x + 40, 96, look.z + 98);
  introCamStart.set(look.x + 26, 76, look.z + 72);
  introCamMid.set(look.x + 16, 44, look.z + 44);
  introPos.copy(introCloudStart);
  cam.position.copy(introCloudStart);
  cam.lookAt(x, 0.9, z);
  cam.fov = 46;
  // bruma temporal y fondo lejano: el horizonte se funde con el cielo y no se
  // llega a ver el borde de los chunks durante el descenso
  pushIntroFog();
  cam.far = 320;
  cam.updateProjectionMatrix();
  showClouds(introCloudStart, introCamStart);
  // viento suave entre las nubes que se apaga durante el descenso
  startWind(INTRO_LEAD + INTRO_CUT, INTRO_T - INTRO_LEAD - INTRO_CUT);
  ren.domElement.style.filter = 'saturate(0.06) contrast(1.05) brightness(0.9)';
  const fade = document.getElementById('cine-fade');
  if (fade) {
    fade.style.display = 'block';
    fade.style.opacity = '1';
  }
  // único mensaje de la cinemática: de 2.6 s a 5.6 s durante la salida de las nubes
  window.setTimeout(() => say('Bienvenida Alejandra', 3, true), 2600);
  // "Sigue hacia delante" justo 2 s después de terminar la cinemática
  window.setTimeout(startIntroMessages, (INTRO_T + 2) * 1000);
  clock.getDelta();
}

// ——— sliders del menú: relleno degradado vía variable CSS --fill ———
function syncRangeFill(el: HTMLInputElement) {
  const min = Number(el.min || 0);
  const max = Number(el.max || 100);
  const p = max > min ? ((Number(el.value) - min) / (max - min)) * 100 : 0;
  el.style.setProperty('--fill', `${Math.max(0, Math.min(100, p))}%`);
}
function bindRangeFills() {
  document.querySelectorAll<HTMLInputElement>('#chars input[type="range"]').forEach((el) => {
    syncRangeFill(el);
    el.addEventListener('input', () => syncRangeFill(el));
  });
}

export function startGame(opts: { endless?: boolean; sled?: boolean; plaza?: boolean } = {}) {
  if (running) return;
  plazaMode = !!opts.plaza;
  sledMode = !plazaMode && !!opts.sled;
  endlessMode = !plazaMode && (!!opts.endless || sledMode);
  stopped = false;
  fakie = false;
  fakieT = 0;
  fakieVis = 0;
  // en trineo se usa el GLB con los clips sled_* (misma jerarquía de huesos);
  // se elige antes de cualquier precarga del modelo
  if (sledMode) setRigSource('/patinadora-trineo.glb');
  // el trineo arranca ya montado, con la animación de montar
  sledRiding = sledMode;
  sledPhase = sledMode ? 'mount' : '';
  sledT = sledMode ? SLED_MOUNT_T : 0;
  if (!sledMode) setSledVisible(false);
  // la fauna se carga en segundo plano; aparece en cuanto los GLB están listos.
  // En la Plaza no hay fauna del río.
  if (!plazaMode) loadFauna();
  if (plazaMode) {
    // pista cuadrada estática, sin río ni chunks
    distOffset = 0;
    setRiverShape();
    setEndlessWorld(false);
    ren.toneMapping = T.ACESFilmicToneMapping;
    ren.toneMappingExposure = 1;
    sun.intensity = 1.15;
    sun.color.setHex(0xffe9cf);
    endlessPaused = false;
    stage = STAGES.length;
    guideT = 1e9;
    mouseTutShown = true;
    introActive = false;
    introRequested = false;
    // la Plaza es un mundo aparte: retira cualquier tramo del río que pudiera
    // seguir en escena (por ejemplo al cambiar de mundo sin recargar)
    for (const i of [...chunks.keys()]) dropChunk(i);
    for (let k = islands.length; k--; ) if (islands[k].i === 1e9) islands.splice(k, 1);
    buildPlazaWorld();
    resetPlazaState();
    // el modelo 3D queda listo para el multijugador desde el principio
    preloadAlejandra();
    window.setTimeout(() => say('Plaza de hielo', 3, true), 900);
  } else if (endlessMode) {
    // arrancamos más allá del restaurante y seguimos sin meta
    distOffset = -ENDLESS_START;
    setRiverShape(endlessCenter, endlessHalfWidth);
    setEndlessWorld(true);
    ren.toneMapping = T.ACESFilmicToneMapping;
    ren.toneMappingExposure = 1;
    endlessPaused = false;
    stage = STAGES.length;
    guideT = 1e9;
    mouseTutShown = true;
    introActive = false;
    introRequested = false;
    const saved = loadEndlessSave();
    if (saved) applyEndlessState(saved);
    else resetEndlessState();
    if (saved)
      window.setTimeout(() => say(`Partida recuperada · ${endlessMeters()} m`, 3.2, true), 900);
    else window.setTimeout(() => say(sledMode ? 'Pendiente helada' : 'Río sin final', 3, true), 900);
    // el modelo 3D queda listo para el multijugador desde el principio
    preloadAlejandra();
    initHannaCare();
  } else {
    distOffset = 0;
    setRiverShape();
    setEndlessWorld(false);
    ren.toneMapping = T.NoToneMapping;
    ren.toneMappingExposure = 1;
    sun.intensity = 1.15;
    sun.color.setHex(0xffe9cf);
    // recorrido normal desde el principio, aunque se venga de otro mundo
    endlessPaused = false;
    x = cx(0);
    z = 0;
    h = Math.PI;
    vx = vz = y = vy = 0;
    dist = 0;
    stage = 0;
    guideT = 0;
    mouseTutShown = false;
    arriving = false;
    arriveT = 0;
    arriveSent = false;
    clock.getDelta();
  }
  // el río (restaurante, carteles, corazones, rastro y perro) solo se activa
  // en los mundos del recorrido; en la Plaza ni se crea ni se muestra
  setRiverWorldVisible(!plazaMode);
  // en finito el HUD espera al final de la cinemática inicial
  setHudIntroHidden(!endlessMode && !plazaMode);
  const host = document.getElementById('game-stage');
  if (host && ren.domElement.parentElement !== host) host.prepend(ren.domElement);
  bindCharUi();
  // en modo trineo la rueda muestra las animaciones del trineo
  if (sledMode) refreshWheelRows();
  // siempre se arranca con Alejandra 3D, tanto en el recorrido normal como
  // en el mundo infinito (si el GLB aún carga, entra en cuanto está listo)
  setMode('alejandra');
  if (sledMode) {
    loadSled();
    setSledVisible(true);
  }
  bindIceUi();
  initLight(iceMat, endlessMode);
  bindAtmosphereUi();
  bindSoundtrackUi();
  bindRangeFills();
  const teleport = document.getElementById('teleport');
  if (teleport)
    teleport.onclick = () => {
      const list = document.getElementById('charList');
      if (list) list.classList.remove('open');
      const btn = document.getElementById('charBtn');
      if (btn) {
        btn.setAttribute('aria-expanded', 'false');
        btn.parentElement?.classList.remove('show');
      }
      teleportToRestaurant();
    };
  setTrickMenu(false);
  setParkMenu(false);
  clock.getDelta();
  if (endlessMode || plazaMode) {
    // sin portada ni cinemática: el mundo arranca directamente
    ren.domElement.style.filter = '';
    const fade = document.getElementById('cine-fade');
    if (fade) {
      fade.style.opacity = '0';
      fade.style.display = 'none';
    }
  } else {
    // pre-roll: lienzo en negro y color apagado hasta que termine la portada;
    // 'rio:play' dispara la cinematografía de entrada
    ren.domElement.style.filter = 'saturate(0.06) contrast(1.05) brightness(0.9)';
    const prerollFade = document.getElementById('cine-fade');
    if (prerollFade) {
      prerollFade.style.display = 'block';
      prerollFade.style.opacity = '1';
    }
  }
  running = true;
  mouseTutShown = endlessMode || plazaMode;
  besoDone = false;
  const besoEl = document.getElementById('beso');
  if (besoEl) besoEl.classList.remove('complete');
  fpsCount = 0;
  fpsStamp = performance.now();
  setGoldenCompanion(endlessMode);
  if (!plazaMode) resetFauna(x, z);
  requestAnimationFrame(tick);
  if (endlessMode || plazaMode) return;
  if (introRequested) startIntroCinematic();
  else
    window.setTimeout(() => {
      if (introActive) return;
      ren.domElement.style.filter = '';
      const fade = document.getElementById('cine-fade');
      if (fade) {
        fade.style.opacity = '0';
        fade.style.display = 'none';
      }
      setHudIntroHidden(false);
      startIntroMessages();
    }, 12000);
}

// ——— API del menú de partida (solo modo infinito y Plaza) ———
export function setEndlessPaused(value) {
  if (!endlessMode && !plazaMode) return;
  endlessPaused = !!value;
  if (endlessPaused) {
    stopGlide();
    stopGrind();
    stopRamp();
  }
  if (!endlessPaused) clock.getDelta();
}

// ——— API del trineo (menú de partida del mundo infinito) ———
export function isSledMode() {
  return sledMode;
}
export function isSledRiding() {
  return sledRiding;
}
export function isSledPassenger() {
  return !!duoId && duoRole === 'ride';
}
// pareja de la mano activa (sin trineo de por medio)
export function isHoldingHands() {
  return !!duoId && duoRole === '';
}
// soltarse al instante desde el botón «Soltar»
export function releaseHands() {
  if (!isHoldingHands()) return;
  releaseDuo();
  say('Soltándote', 1.4);
}
export function setSledRide(on: boolean) {
  if (stopped) return;
  if (on) {
    // en una sala se puede coger el trineo sin recargar: el mundo es el mismo
    // y al rig local solo hay que añadirle los clips sled_*
    if (!sledMode) {
      if (!endlessMode && !plazaMode) return;
      sledMode = true;
      ensureLocalSledClips();
      refreshWheelRows();
    }
    if (sledRiding) return;
    // montar en el trineo propio suelta cualquier pareja o asiento anterior
    if (duoId) releaseDuo();
    endGroundSpin(true);
    spiral = -1;
    sledRiding = true;
    sledPhase = 'mount';
    sledT = SLED_MOUNT_T;
    loadSled();
    setSledVisible(true);
    say('Cogiendo el trineo', 1.8);
  } else if (duoId || sledRiding) {
    // bajarse del trineo compartido o del propio
    if (duoId) releaseDuo();
    if (!sledRiding) return;
    sledPhase = 'dismount';
    sledT = SLED_DISMOUNT_T;
    say('Bajándose del trineo', 1.8);
  }
}
export function getEndlessMeters() {
  return endlessMeters();
}
export function getEndlessSnapshot() {
  return { x, z, h, dist, tricks: endlessTricks, mission: endlessMission };
}
export function saveEndlessCheckpoint() {
  if (!endlessMode) return 0;
  saveEndlessGame(getEndlessSnapshot());
  return endlessMeters();
}
export function hasEndlessCheckpoint() {
  return !!loadEndlessSave();
}
export function loadEndlessCheckpoint() {
  const saved = loadEndlessSave();
  if (!saved) return null;
  applyEndlessState(saved);
  missionStamp = 0;
  clock.getDelta();
  return endlessMeters();
}
export function restartEndlessRun() {
  clearEndlessSave();
  resetEndlessState();
  missionStamp = 0;
  say('Empezamos de nuevo', 3, true);
}

// ——— ruedas radiales en pantalla táctil (trucos, skatepark y rutinas) ———
// Se abren al mantener pulsado su botón, se eligen moviendo el dedo y se
// confirman al soltar: el mismo rosco para las tres.
export function beginMobileTrickWheel() {
  if (stopped || arriving || introActive || photoCine || wardrobeCine || fallen || waterT > 0) return false;
  setTrickMenu(true);
  return menuOpen;
}
export function beginMobileParkWheel() {
  if (stopped || arriving || introActive || photoCine || wardrobeCine || fallen || waterT > 0 || routine)
    return false;
  setParkMenu(true);
  return parkOpen;
}
export function beginMobileRoutineWheel() {
  if (stopped || arriving || introActive || photoCine || wardrobeCine || fallen || waterT > 0 || routine)
    return false;
  setRoutineMenu(true);
  return routineOpen;
}
// el dedo marca la opción moviéndose alrededor del círculo
export function moveMobileWheel(clientX: number, clientY: number) {
  if (menuOpen) updateTrickMenuSelection(clientX, clientY);
  else if (parkOpen) updateParkMenuSelection(clientX, clientY);
  else if (routineOpen) updateRoutineMenuSelection(clientX, clientY);
}
// al soltar se confirma la opción marcada; cancelar simplemente cierra
export function endMobileWheel(commit: boolean) {
  if (menuOpen) {
    if (commit) performTrickFromMenu();
    else setTrickMenu(false);
  } else if (parkOpen) {
    if (commit) performParkFromMenu();
    else setParkMenu(false);
  } else if (routineOpen) {
    if (commit) performRoutineFromMenu();
    else setRoutineMenu(false);
  }
}

// ——— acciones de los controles táctiles (salto, trucos y piezas) ———
export function triggerMobileAction(action) {
  if (stopped || arriving || introActive || photoCine || wardrobeCine || menuOpen || parkOpen || routine) return;
  if (action === 'jump') {
    if (grind) grindJump();
    else jump();
    sound();
    return;
  }
  if (typeof action === 'string' && action.startsWith('trick:')) {
    trick(action.slice(6));
    return;
  }
  if (action === 'spawn:rail') spawnParkAhead('rail');
  else if (action === 'spawn:quarter') spawnParkAhead('quarter');
}
export function stopGame() {
  running = false;
  stopped = true;
  // ninguna tecla (incluido el freno táctil) debe quedar pulsada al salir
  for (const k in keys) keys[k] = 0;
  introActive = false;
  stopWind(0.25);
  grind = null;
  ramp = null;
  spiral = -1;
  groundSpin = null;
  sledRiding = false;
  sledPhase = '';
  setSledVisible(false);
  skyFallArmed = false;
  skyFallT = 0;
  skyFalling = false;
  tilt = 0;
  gyaw = 0;
  hideClouds();
  turbo = false;
  turboFx = 0;
  turboIdle = 0;
  clicks = [];
  hannaClicks = [];
  girlClicks = [];
  wardrobeCine = null;
  hideFeedBone();
  setHannaFocus(false);
  updateHannaRing(true);
  hannaHintUntil = 0;
  hannaNextHint = 0;
  releaseDuo();
  duoCooldown = 0;
  showDuoRing(false);
  gestureEnd();
  stopHallVideo();
  setTrickMenu(false);
  setParkMenu(false);
  stopGlide();
  stopGrind();
  stopRamp();
  // salir de la sala multijugador y retirar los avatares remotos
  mp.leave();
  mpRoster = null;
  clearRemoteSkaters();
  // retirar la pista de la Plaza si era el mundo activo
  dropPlazaWorld();
  plazaMode = false;
  setHudIntroHidden(false);
  const tut = document.getElementById('tut-mouse');
  if (tut) tut.classList.remove('show');
  try {
    ren.domElement.style.filter = '';
  } catch (e) {}
  const cineFade = document.getElementById('cine-fade');
  if (cineFade) {
    cineFade.style.display = 'none';
    cineFade.style.opacity = '0';
  }
  if (ac) {
    try {
      ac.suspend();
    } catch (e) {}
  }
  try {
    ren.domElement.remove();
  } catch (e) {}
}
