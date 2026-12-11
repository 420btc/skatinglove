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
// horario del río infinito: el sol sale a las 7:00 y la noche cerrada
// empieza a las 21:30 (antes oscurecía demasiado pronto)
const SUNRISE = 7;
const SUNSET = 21.5;
const DAY_LEN = SUNSET - SUNRISE; // 14,5 h de día
const NIGHT_LEN = 24 - DAY_LEN; // 9,5 h de noche
const DAWN_RAMP = 1; // amanecer suave de 7:00 a 8:00
const DUSK_RAMP = 1; // atardecer suave de 20:30 a 21:30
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
let nightLevel = 0; // 0 = día, 1 = noche cerrada (lo fija apply)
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
const elevAt = (hour: number) => {
  if (!endlessMode) {
    // el recorrido normal conserva su arco de siempre
    return MAX_ELEV * Math.sin((Math.PI * (hour - 6)) / 12);
  }
  const h = ((hour % 24) + 24) % 24;
  if (h >= SUNRISE && h <= SUNSET)
    return MAX_ELEV * Math.sin((Math.PI * (h - SUNRISE)) / DAY_LEN);
  // de noche el sol recorre la mitad inferior del arco hasta el amanecer
  const t = (h > SUNSET ? h - SUNSET : h + 24 - SUNSET) / NIGHT_LEN;
  return -MAX_ELEV * Math.sin(Math.PI * t);
};
// luz del día según la hora: 0 = noche cerrada, 1 = día pleno.
// De 21:30 a 7:00 es noche; el amanecer arranca a las 7:00 en punto.
const dayAtHour = (hour: number) => {
  const h = ((hour % 24) + 24) % 24;
  if (h < SUNRISE || h >= SUNSET) return 0;
  return Math.min(
    smooth(SUNRISE, SUNRISE + DAWN_RAMP, h),
    1 - smooth(SUNSET - DUSK_RAMP, SUNSET, h),
  );
};
const azAt = (hour: number) => AZ0 + (hour - H0) * 15;
const hourFromElev = (elev: number) => {
  if (!endlessMode)
    return elev >= 0
      ? 6 + (12 * Math.asin(clamp(elev / MAX_ELEV, -1, 1))) / Math.PI
      : 22;
  const e = clamp(elev / MAX_ELEV, -1, 1);
  return e >= 0
    ? SUNRISE + (DAY_LEN * Math.asin(e)) / Math.PI
    : (SUNSET + (NIGHT_LEN * Math.asin(-e)) / Math.PI) % 24;
};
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

  // en el infinito el día va por horas (noche de 21:30 a 7:00); en la
  // historia y con el ajuste manual se mantiene la luz por elevación
  const day =
    state.manual || !endlessMode ? smooth(-8, 12, elev) : dayAtHour(state.hour);
  const night = 1 - day;
  nightLevel = night;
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
  // la luz direccional se apaga al llegar al horizonte y la luna entra
  // suave: así a las 21:30 no hay un salto brusco de iluminación
  const moonIn = smooth(-5, -11, elev);
  const sunOut = smooth(-5, 1.5, elev);
  sun.intensity = isMoon
    ? (0.22 + state.glow * 0.12) * moonIn
    : state.intensity * (0.08 + 0.92 * day) * sunOut;

  // algo más de ambiente nocturno para que el modelo no quede tan apagado
  hemi.intensity = state.ambient * (0.3 + 0.7 * day);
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
    // de noche el hielo se vuelve algo más espejo para que las farolas y las
    // casas se reflejen en la superficie
    if (Number.isFinite(iceMat.roughness)) iceMat.roughness = 0.3 - night * 0.1;
  }
}

// ——— luces nocturnas: la patinadora (semífría) y las farolas (cálidas) ———
// La patinadora recibe una luz direccional alta desde el lado de la cámara:
// ilumina el modelo y el entorno sin dejar charco ni reflejo en el hielo (al
// ser plana y llegar casi vertical, no se forma brillo especular). Las farolas
// y las casas mantienen su reflejo cálido en el suelo.
// Las farolas usan un pequeño pool de luces que se colocan en las más cercanas,
// así el coste no crece con el mundo infinito.
const SKATER_GLOW = 0xc8dcf5;
const LAMP_WARM = 0xffa85e;
export const lampGlassMat = new T.MeshLambertMaterial({
  color: 0x4a3a2c,
  emissive: 0xffb45f,
  emissiveIntensity: 0,
});

const skaterFill = new T.DirectionalLight(SKATER_GLOW, 0);
// queda siempre en escena (a 0 de día) para no recompilar shaders al anochecer
scene.add(skaterFill, skaterFill.target);

const LAMP_POOL = typeof innerWidth === 'number' && innerWidth < 760 ? 2 : 4;
const lampLights: any[] = [];
for (let i = 0; i < LAMP_POOL; i++) {
  const l = new T.PointLight(LAMP_WARM, 0, 16, 1.4);
  l.visible = false;
  l.userData.on = false;
  scene.add(l);
  lampLights.push(l);
}
// posiciones de las farolas construidas, por tramo (se borran al descargarlo)
const lampSpots = new Map<number, { x: number; y: number; z: number }[]>();
export function registerLamp(chunk: number, x: number, y: number, z: number) {
  const list = lampSpots.get(chunk);
  if (list) list.push({ x, y, z });
  else lampSpots.set(chunk, [{ x, y, z }]);
}
export function clearLamps(chunk: number) {
  lampSpots.delete(chunk);
}

let lastLampScan = 0;
function updateNightLights(x: number, z: number) {
  const night = nightLevel;
  lampGlassMat.emissiveIntensity = night * 1.9;
  skaterFill.intensity = night * 0.45;
  const on = night > 0.01;
  if (!on) {
    for (const l of lampLights) {
      l.visible = false;
      l.intensity = 0;
      l.userData.on = false;
    }
    return;
  }
  // relleno alto desde detrás de la cámara: alumbra al personaje y el entorno
  // sin dejar reflejo ni charco de luz sobre el hielo
  skaterFill.position.set(x + 10, 32, z + 26);
  skaterFill.target.position.set(x, 0, z);

  // recoloca el pool de farolas en las más cercanas (cada 140 ms basta)
  const now = performance.now();
  if (now - lastLampScan > 140) {
    lastLampScan = now;
    const near: { d: number; s: { x: number; y: number; z: number } }[] = [];
    for (const list of lampSpots.values())
      for (const s of list) {
        const d = (s.x - x) ** 2 + (s.z - z) ** 2;
        if (d < 3600) near.push({ d, s });
      }
    near.sort((a, b) => a.d - b.d);
    for (let i = 0; i < lampLights.length; i++) {
      const l = lampLights[i];
      if (near[i]) {
        l.position.set(near[i].s.x, near[i].s.y, near[i].s.z);
        l.userData.on = true;
      } else l.userData.on = false;
    }
  }
  for (const l of lampLights) {
    l.visible = !!l.userData.on;
    l.intensity = l.userData.on ? night * 2 : 0;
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
  if (!clockEl) return;
  let nightNow: boolean, duskNow: boolean;
  if (state.manual || !endlessMode) {
    nightNow = state.elev <= -5;
    duskNow = !nightNow && state.elev <= 20;
  } else {
    const h = ((state.hour % 24) + 24) % 24;
    nightNow = h < SUNRISE || h >= SUNSET;
    duskNow = !nightNow && (h < SUNRISE + DAWN_RAMP || h >= SUNSET - DUSK_RAMP);
  }
  clockEl.classList.toggle('night', nightNow);
  clockEl.classList.toggle('dusk', duskNow);
  clockEl.classList.toggle('day', !nightNow && !duskNow);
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
    // en el infinito elegir una hora no congela el reloj: salta a esa hora y
    // el día/noche sigue avanzando normal
    state.cycle = endlessMode;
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

  const quick = (id: string, storyHour: number, endlessHour = storyHour) => {
    const el = document.getElementById(id);
    on(el, 'click', () => {
      state.hour = endlessMode ? endlessHour : storyHour;
      state.manual = false;
      // salta a esa hora pero el ciclo sigue corriendo (no se queda pausado)
      state.cycle = endlessMode;
      apply();
      syncUi();
    });
  };
  quick('light-dawn', 6.3, 7.5);
  quick('light-noon', 12);
  quick('light-dusk', 17.7, 20.9);
  quick('light-night', 22, 22.5);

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
    // primera aparición en el río infinito: amanece a las 7:00
    if (!saved) {
      state.hour = SUNRISE;
      state.intensity = 1;
    }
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
  // farolas encendidas de noche y luz semífría alrededor de la patinadora
  updateNightLights(x, z);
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
