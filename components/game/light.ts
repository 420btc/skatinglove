// @ts-nocheck
import * as T from 'three';
import { scene, sun, hemi } from './core';
import {
  getFogBaseColor,
  isIntroFogActive,
  syncIntroFogColor,
} from './atmosphere';

// ——— luz, hora y ciclo día/noche ———
// Los valores por defecto reproducen la luz del recorrido normal: mismo sol,
// misma luz ambiental y mismo fondo. Solo cambia lo que el usuario ajusta.
// En el modo infinito el reloj avanza y el cielo pasa por amanecer, día,
// atardecer y noche; de noche el hielo emite una luz azul suave.

const STORAGE_KEY = 'rio:light:v1';
const STORY_KEY = 'rio:light:story:v1';
const DEG = Math.PI / 180;
const SUN_R = 34.9;
const H0 = 8.49; // hora que reproduce la luz original
const AZ0 = 188.75; // azimut original en grados
const MAX_ELEV = 68;
const CYCLE_SECONDS = 600; // un día completo a velocidad 1 (20 % más lento)
const NIGHT_SKY = 0x081426;
const NIGHT_FOG = 0x081426;
const WARM_SUN = 0xff9a5c;
const DUSK_SKY = 0x5a3f63;
const MOON = 0x9fc0ea;
const GLOW = 0x2f7fb8;
const HEMI_SKY = 0xb9c4ff;
const HEMI_GROUND = 0x5f6f90;
const HEMI_SKY_NIGHT = 0x1c2f4a;
const HEMI_GROUND_NIGHT = 0x0a121f;

const C = {
  base: new T.Color(),
  baseSky: new T.Color(),
  warm: new T.Color(WARM_SUN),
  dusk: new T.Color(DUSK_SKY),
  moon: new T.Color(MOON),
  nightSky: new T.Color(NIGHT_SKY),
  nightFog: new T.Color(NIGHT_FOG),
  hemiSky: new T.Color(HEMI_SKY),
  hemiGround: new T.Color(HEMI_GROUND),
  hemiSkyNight: new T.Color(HEMI_SKY_NIGHT),
  hemiGroundNight: new T.Color(HEMI_GROUND_NIGHT),
  sky: new T.Color(),
  sun: new T.Color(),
  fogBase: new T.Color(),
};

const state = {
  hour: H0,
  cycle: false,
  speed: 1,
  elev: 41.2,
  az: AZ0,
  manual: false,
  intensity: 1.15,
  color: '#ffe9cf',
  ambient: 0.55,
  sky: '#2f4463',
  glow: 0.55,
  colorTouched: false,
  skyTouched: false,
};

let iceMat: any = null;
let endlessMode = false;
let active = false;
// cada modo guarda su propia luz: la noche del infinito no toca el recorrido
const storeKey = () => (endlessMode ? STORAGE_KEY : STORY_KEY);
let biomeColor: T.Color | null = null;
let biomeFog: T.Color | null = null;
let bound = false;
let panelOpen = false;
let lastX = 0,
  lastZ = 0,
  lastClock = 0,
  lastUi = 0;

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const smooth = (a: number, b: number, v: number) => {
  const t = clamp((v - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
const elevAt = (hour: number) => MAX_ELEV * Math.sin((Math.PI * (hour - 6)) / 12);
const azAt = (hour: number) => AZ0 + (hour - H0) * 15;
const hourFromElev = (elev: number) =>
  elev >= 0 ? 6 + (12 * Math.asin(clamp(elev / MAX_ELEV, -1, 1))) / Math.PI : 22;
const normAz = (az: number) => ((az % 360) + 360) % 360;
const fmtHour = (hour: number) => {
  const h = Math.floor(hour) % 24;
  const m = Math.floor((hour - Math.floor(hour)) * 60);
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
};

function load() {
  try {
    const saved = JSON.parse(localStorage.getItem(storeKey()) || 'null');
    if (!saved) return false;
    if (Number.isFinite(saved.hour)) state.hour = ((saved.hour % 24) + 24) % 24;
    if (typeof saved.cycle === 'boolean') state.cycle = saved.cycle;
    if (Number.isFinite(saved.speed)) state.speed = clamp(saved.speed, 0.5, 6);
    if (Number.isFinite(saved.elev)) state.elev = clamp(saved.elev, -68, 68);
    if (Number.isFinite(saved.az)) state.az = normAz(saved.az);
    if (typeof saved.manual === 'boolean') state.manual = saved.manual;
    if (Number.isFinite(saved.intensity)) state.intensity = clamp(saved.intensity, 0, 3);
    if (typeof saved.color === 'string') state.color = saved.color;
    if (Number.isFinite(saved.ambient)) state.ambient = clamp(saved.ambient, 0, 2);
    if (typeof saved.sky === 'string') state.sky = saved.sky;
    if (Number.isFinite(saved.glow)) state.glow = clamp(saved.glow, 0, 1);
    if (typeof saved.colorTouched === 'boolean') state.colorTouched = saved.colorTouched;
    if (typeof saved.skyTouched === 'boolean') state.skyTouched = saved.skyTouched;
    return true;
  } catch {
    return false;
  }
}

// ——— cálculo y aplicación de la luz ———
function apply() {
  let elev = state.manual ? state.elev : elevAt(state.hour);
  let az = state.manual ? state.az : azAt(state.hour);
  if (!state.manual) {
    state.elev = elev;
    state.az = normAz(az);
  }
  elev = clamp(elev, -MAX_ELEV, MAX_ELEV);
  az = normAz(az);

  const day = smooth(-8, 12, elev);
  const night = 1 - day;
  // cálido solo cerca del horizonte: amanecer y atardecer, no en la noche cerrada
  const warm = smooth(-12, 0, elev) * (1 - smooth(3, 22, elev));
  const isMoon = elev <= -5;

  // de día el sol recorre el arco; de noche entra la luna por el lado opuesto
  const useElev = isMoon ? 42 : Math.max(elev, 1.5);
  const useAz = isMoon ? az + 180 : az;
  const hRad = useElev * DEG;
  const aRad = useAz * DEG;
  const radius = SUN_R * Math.cos(hRad);
  sun.position.set(
    lastX + Math.cos(aRad) * radius,
    SUN_R * Math.sin(hRad),
    lastZ + Math.sin(aRad) * radius,
  );

  C.base.set(state.color);
  // en el infinito manda el color del bioma hasta que el usuario elija otro
  if (endlessMode && biomeColor && !state.colorTouched) C.base.copy(biomeColor);
  C.sun.copy(C.base);
  if (isMoon) C.sun.copy(C.moon);
  else C.sun.lerp(C.warm, warm * 0.7);
  sun.color.copy(C.sun);
  sun.intensity = isMoon
    ? 0.22 + state.glow * 0.12
    : state.intensity * (0.08 + 0.92 * day);

  hemi.intensity = state.ambient * (0.22 + 0.78 * day);
  hemi.color.copy(C.hemiSkyNight).lerp(C.hemiSky, day);
  hemi.groundColor.copy(C.hemiGroundNight).lerp(C.hemiGround, day);

  C.sky.copy(C.nightSky).lerp(C.baseSky.set(state.sky), day);
  if (warm > 0) C.sky.lerp(C.dusk, warm * 0.22 * night);
  if (scene.background && scene.background.isColor) scene.background.copy(C.sky);

  // niebla del bioma (infinito) o del editor (historia), oscurecida de noche
  if (scene.fog && !isIntroFogActive()) {
    if (endlessMode) C.fogBase.copy(biomeFog || scene.fog.color);
    else C.fogBase.copy(getFogBaseColor());
    scene.fog.color.copy(C.fogBase).lerp(C.nightFog, night * 0.55);
  }
  syncIntroFogColor();

  // el hielo devuelve una luz azul muy tenue cuando ya no hay sol
  if (iceMat) {
    iceMat.emissive.setHex(GLOW);
    iceMat.emissiveIntensity = state.glow * night;
  }
}

// ——— reloj y panel ———
let panel: HTMLElement | null = null,
  hourEl: HTMLInputElement | null = null,
  hourValue: HTMLElement | null = null,
  elevEl: HTMLInputElement | null = null,
  elevValue: HTMLElement | null = null,
  azEl: HTMLInputElement | null = null,
  azValue: HTMLElement | null = null,
  cycleEl: HTMLInputElement | null = null,
  speedEl: HTMLInputElement | null = null,
  speedValue: HTMLElement | null = null,
  sunEl: HTMLInputElement | null = null,
  sunValue: HTMLElement | null = null,
  colorEl: HTMLInputElement | null = null,
  ambientEl: HTMLInputElement | null = null,
  ambientValue: HTMLElement | null = null,
  skyEl: HTMLInputElement | null = null,
  glowEl: HTMLInputElement | null = null,
  glowValue: HTMLElement | null = null,
  statusEl: HTMLElement | null = null,
  clockEl: HTMLElement | null = null,
  clockTime: HTMLElement | null = null;

function fill(el: HTMLInputElement) {
  const min = Number(el.min || 0),
    max = Number(el.max || 100),
    p = max > min ? ((Number(el.value) - min) / (max - min)) * 100 : 0;
  el.style.setProperty('--fill', `${Math.max(0, Math.min(100, p))}%`);
}

function syncClock() {
  if (clockTime) clockTime.textContent = fmtHour(state.hour);
  if (clockEl) {
    clockEl.classList.toggle('night', state.elev <= -5);
    clockEl.classList.toggle('dusk', state.elev > -5 && state.elev <= 20);
    clockEl.classList.toggle('day', state.elev > 20);
  }
}

function syncUi() {
  if (!panel) return;
  if (hourEl) hourEl.value = String(state.hour);
  if (cycleEl) cycleEl.checked = state.cycle;
  if (speedEl) speedEl.value = String(state.speed);
  if (elevEl) elevEl.value = String(Math.round(state.elev));
  if (azEl) azEl.value = String(Math.round(normAz(state.az)));
  if (sunEl) sunEl.value = String(state.intensity);
  if (colorEl) colorEl.value = state.color;
  if (ambientEl) ambientEl.value = String(state.ambient);
  if (skyEl) skyEl.value = state.sky;
  if (glowEl) glowEl.value = String(state.glow);
  if (hourValue) hourValue.textContent = fmtHour(state.hour);
  if (speedValue) speedValue.textContent = `${state.speed.toFixed(1)}×`;
  if (elevValue) elevValue.textContent = `${Math.round(state.elev)}°`;
  if (azValue) azValue.textContent = `${Math.round(normAz(state.az))}°`;
  if (sunValue) sunValue.textContent = state.intensity.toFixed(2);
  if (ambientValue) ambientValue.textContent = state.ambient.toFixed(2);
  if (glowValue) glowValue.textContent = `${Math.round(state.glow * 100)}%`;
  panel.querySelectorAll<HTMLInputElement>('input[type="range"]').forEach(fill);
}

function openPanel(open: boolean) {
  if (!panel) return;
  panelOpen = open;
  panel.classList.toggle('open', open);
  panel.setAttribute('aria-hidden', String(!open));
  if (open) {
    syncUi();
    syncClock();
  }
}

function closeChars() {
  document.getElementById('charList')?.classList.remove('open');
  document.getElementById('chars')?.classList.remove('show');
}

function on(el: any, type: string, fn: () => void) {
  if (el) el.addEventListener(type, fn);
}

function bind() {
  const next = document.getElementById('light-panel');
  if (!next) return;
  // en desarrollo React puede remontar el HUD: si el panel es otro nodo, se
  // vuelven a enlazar los controles nuevos
  if (bound && panel === next) return;
  panel = next;
  const saveEl = document.getElementById('light-save'),
    copyEl = document.getElementById('light-copy'),
    resetEl = document.getElementById('light-reset'),
    closeEl = document.getElementById('light-close');
  bound = true;

  hourEl = document.getElementById('light-hour') as HTMLInputElement | null;
  hourValue = document.getElementById('light-hour-value');
  elevEl = document.getElementById('light-elev') as HTMLInputElement | null;
  elevValue = document.getElementById('light-elev-value');
  azEl = document.getElementById('light-az') as HTMLInputElement | null;
  azValue = document.getElementById('light-az-value');
  cycleEl = document.getElementById('light-cycle') as HTMLInputElement | null;
  speedEl = document.getElementById('light-speed') as HTMLInputElement | null;
  speedValue = document.getElementById('light-speed-value');
  sunEl = document.getElementById('light-sun') as HTMLInputElement | null;
  sunValue = document.getElementById('light-sun-value');
  colorEl = document.getElementById('light-color') as HTMLInputElement | null;
  ambientEl = document.getElementById('light-ambient') as HTMLInputElement | null;
  ambientValue = document.getElementById('light-ambient-value');
  skyEl = document.getElementById('light-sky') as HTMLInputElement | null;
  glowEl = document.getElementById('light-glow') as HTMLInputElement | null;
  glowValue = document.getElementById('light-glow-value');
  statusEl = document.getElementById('light-status');
  clockEl = document.getElementById('sky-clock');
  clockTime = document.getElementById('sky-clock-time');

  on(hourEl, 'input', () => {
    state.hour = Number(hourEl?.value) || 0;
    state.manual = false;
    apply();
    syncUi();
  });
  on(cycleEl, 'change', () => {
    state.cycle = !!cycleEl?.checked;
    if (state.cycle) state.manual = false;
    syncUi();
  });
  on(speedEl, 'input', () => {
    state.speed = Number(speedEl?.value) || 1;
    syncUi();
  });
  on(elevEl, 'input', () => {
    state.elev = Number(elevEl?.value) || 0;
    state.manual = true;
    state.cycle = false;
    state.hour = hourFromElev(state.elev);
    apply();
    syncUi();
  });
  on(azEl, 'input', () => {
    state.az = Number(azEl?.value) || 0;
    state.manual = true;
    state.cycle = false;
    apply();
    syncUi();
  });
  on(sunEl, 'input', () => {
    state.intensity = Number(sunEl?.value) || 0;
    apply();
    syncUi();
  });
  on(ambientEl, 'input', () => {
    state.ambient = Number(ambientEl?.value) || 0;
    apply();
    syncUi();
  });
  on(glowEl, 'input', () => {
    state.glow = Number(glowEl?.value) || 0;
    apply();
    syncUi();
  });
  on(colorEl, 'input', () => {
    state.color = colorEl?.value || state.color;
    state.colorTouched = true;
    apply();
  });
  on(skyEl, 'input', () => {
    state.sky = skyEl?.value || state.sky;
    state.skyTouched = true;
    apply();
  });

  const quick = (id: string, hour: number) => {
    const el = document.getElementById(id);
    on(el, 'click', () => {
      state.hour = hour;
      state.manual = false;
      state.cycle = false;
      apply();
      syncUi();
    });
  };
  quick('light-dawn', 6.3);
  quick('light-noon', 12);
  quick('light-dusk', 17.7);
  quick('light-night', 22);

  on(saveEl, 'click', () => {
    const ok = saveLight();
    if (statusEl) statusEl.textContent = ok ? 'Luz guardada' : 'No se pudo guardar';
  });
  on(resetEl, 'click', () => {
    resetLight();
    if (statusEl) statusEl.textContent = 'Luz original restaurada';
  });
  on(copyEl, 'click', () => {
    const text = JSON.stringify({ light: getLightSettings() }, null, 2);
    const done = () => {
      if (statusEl) statusEl.textContent = 'Luz copiada al portapapeles';
    };
    if (navigator.clipboard?.writeText)
      navigator.clipboard.writeText(text).then(done).catch(() => {
        if (statusEl) statusEl.textContent = '';
        window.prompt('Copia los parámetros de luz:', text);
      });
    else window.prompt('Copia los parámetros de luz:', text);
  });

  on(clockEl, 'click', () => openPanel(true));
  // delegación: el botón del menú de partida del infinito se monta más tarde
  document.addEventListener('click', (e: any) => {
    const btn = e.target && e.target.closest ? e.target.closest('#light-open, #light-open-endless') : null;
    if (!btn) return;
    if (btn.id === 'light-open') closeChars();
    openPanel(true);
  });
  on(closeEl, 'click', () => openPanel(false));
  on(panel, 'click', (e: MouseEvent) => {
    if (e.target === panel) openPanel(false);
  });
  addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && panelOpen) openPanel(false);
  });

  // el primer relleno de los sliders del panel
  panel.querySelectorAll<HTMLInputElement>('input[type="range"]').forEach(fill);
}

// ——— API del juego ———
// La luz está disponible en los dos modos; el reloj, la hora y el ciclo
// día/noche solo se activan en el río infinito.
export function initLight(iceMaterial: any, endless: boolean) {
  active = true;
  iceMat = iceMaterial;
  endlessMode = !!endless;
  const saved = load();
  state.cycle = endlessMode;
  if (endlessMode) {
    state.manual = false;
    if (!saved) state.intensity = 1;
  } else if (!saved) {
    state.hour = H0;
    state.elev = 41.2;
    state.az = AZ0;
    state.manual = false;
    state.intensity = 1.15;
    state.color = '#ffe9cf';
    state.ambient = 0.55;
    state.sky = '#2f4463';
    state.glow = 0.55;
    state.colorTouched = false;
    state.skyTouched = false;
  }
  bind();
  syncUi();
  syncClock();
  apply();
}

export function updateLight(dt: number, x: number, z: number, biomeSun: any) {
  if (!active) return;
  lastX = x;
  lastZ = z;
  biomeColor = biomeSun && biomeSun.isColor ? biomeSun : null;
  if (scene.fog && !isIntroFogActive()) {
    // guarda el color del bioma antes de teñirlo para no acumular oscuridad
    if (biomeFog) biomeFog.copy(scene.fog.color);
    else biomeFog = scene.fog.color.clone();
  } else biomeFog = null;
  if (state.cycle) {
    state.hour = (state.hour + (dt * 24 * state.speed) / CYCLE_SECONDS) % 24;
    state.manual = false;
  }
  apply();
  const now = performance.now();
  if (now - lastClock > 200) {
    lastClock = now;
    syncClock();
  }
  if (panelOpen && now - lastUi > 300) {
    lastUi = now;
    syncUi();
  }
}

export function isLightActive() {
  return active;
}

// vuelve a la luz de día original: mismo sol, ambiente, cielo y sin emisión
// del hielo; apaga el ciclo y borra la configuración guardada
export function resetLight() {
  if (!active) return;
  try {
    localStorage.removeItem(storeKey());
  } catch {}
  state.hour = H0;
  state.cycle = false;
  state.speed = 1;
  state.elev = 41.2;
  state.az = AZ0;
  state.manual = false;
  state.intensity = endlessMode ? 1 : 1.15;
  state.color = '#ffe9cf';
  state.ambient = 0.55;
  state.sky = '#2f4463';
  state.glow = 0.55;
  state.colorTouched = false;
  state.skyTouched = false;
  apply();
  syncUi();
  syncClock();
}

export function getLightSettings() {
  return active ? { ...state } : null;
}

export function saveLight() {
  if (!active) return false;
  try {
    localStorage.setItem(storeKey(), JSON.stringify(state));
    return true;
  } catch {
    return false;
  }
}
