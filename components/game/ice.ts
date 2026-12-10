// @ts-nocheck
import * as T from 'three';
import { R, rnd, L, ren, canvas } from './core';
import { saveAtmosphere, getAtmosphereSettings } from './atmosphere';
import { saveLight, getLightSettings, isLightActive } from './light';
import iceConfig from './ice-config.json';

// ——— textura de la superficie: base clara para poder teñirla con color ———
const [ic, g] = canvas(2048);
g.scale(2, 2);
g.fillStyle = '#eef7ff';
g.fillRect(0, 0, 1024, 1024);
function wrap(fn) {
  const x = R() * 1024,
    y = R() * 1024;
  for (const a of [-1024, 0, 1024])
    for (const b of [-1024, 0, 1024]) {
      g.save();
      g.translate(x + a, y + b);
      fn();
      g.restore();
    }
}
function blot(r, c) {
  const gr = g.createRadialGradient(0, 0, 0, 0, 0, r);
  gr.addColorStop(0, c);
  gr.addColorStop(1, 'transparent');
  wrap(() => {
    g.fillStyle = gr;
    g.fillRect(-r, -r, 2 * r, 2 * r);
  });
}
for (let i = 0; i < 70; i++)
  blot(rnd(60, 220), ['#5b8db866', '#9dc4e055', '#6ba4cf44', '#416e9988'][i % 4]);
for (let i = 0; i < 1400; i++) {
  const r = rnd(1, 5),
    c = R() < 0.5 ? '#4a7ba955' : '#ffffff30';
  wrap(() => {
    g.fillStyle = c;
    g.beginPath();
    g.ellipse(0, 0, r * 1.6, r, r, 0, 7);
    g.fill();
  });
}
for (let i = 0; i < 34; i++) {
  const p: [number, number][] = [[0, 0]];
  let a = R() * 7,
    x = 0,
    y = 0;
  for (let k = 0; k < 9; k++) {
    a += rnd(-0.7, 0.7);
    x += Math.cos(a) * 22;
    y += Math.sin(a) * 22;
    p.push([x, y]);
  }
  wrap(() => {
    g.strokeStyle = '#eaf7ff70';
    g.lineWidth = rnd(0.8, 2.2);
    g.beginPath();
    p.forEach((q) => g.lineTo(...q));
    g.stroke();
  });
}
for (let i = 0; i < 22; i++) {
  const r = R() < 0.9 ? rnd(2, 6) : rnd(8, 14);
  wrap(() => {
    g.fillStyle = '#d9efff40';
    g.beginPath();
    g.arc(0, 0, r, 0, 7);
    g.fill();
    g.strokeStyle = '#ffffff45';
    g.lineWidth = 0.6;
    g.stroke();
  });
}
const iceTex = new T.CanvasTexture(ic);
iceTex.wrapS = iceTex.wrapT = T.RepeatWrapping;
iceTex.repeat.set(5, 1);
iceTex.anisotropy = ren.capabilities.getMaxAnisotropy();

// ——— capas de hielo con huecos, para dar profundidad real ———
function layerTexture(density) {
  const [c, lg] = canvas(1024);
  lg.clearRect(0, 0, 1024, 1024);
  // base tenue en toda la capa: así el tinte de "media"/"fondo" se ve siempre,
  // no solo en los copos de escarcha
  lg.fillStyle = 'rgba(255,255,255,0.55)';
  lg.fillRect(0, 0, 1024, 1024);
  const wrap9 = (fn) => {
    const x = R() * 1024,
      y = R() * 1024;
    for (const a of [-1024, 0, 1024])
      for (const b of [-1024, 0, 1024]) {
        lg.save();
        lg.translate(x + a, y + b);
        fn();
        lg.restore();
      }
  };
  for (let i = 0; i < density; i++) {
    const r = rnd(50, 190),
      a = rnd(0.16, 0.62);
    const gr = lg.createRadialGradient(0, 0, 0, 0, 0, r);
    gr.addColorStop(0, `rgba(255,255,255,${a})`);
    gr.addColorStop(0.65, `rgba(236,248,255,${a * 0.55})`);
    gr.addColorStop(1, 'rgba(225,242,255,0)');
    wrap9(() => {
      lg.fillStyle = gr;
      lg.beginPath();
      lg.ellipse(0, 0, r * 1.35, r * 0.9, R() * 7, 0, 7);
      lg.fill();
    });
  }
  for (let i = 0; i < 26; i++) {
    const pts = [[0, 0]];
    let a = R() * 7,
      x = 0,
      y = 0;
    for (let k = 0; k < 5; k++) {
      a += rnd(-0.8, 0.8);
      x += Math.cos(a) * rnd(26, 80);
      y += Math.sin(a) * rnd(26, 80);
      pts.push([x, y]);
    }
    wrap9(() => {
      lg.strokeStyle = `rgba(255,255,255,${rnd(0.12, 0.45)})`;
      lg.lineWidth = rnd(0.8, 2);
      lg.beginPath();
      pts.forEach((q) => lg.lineTo(...q));
      lg.stroke();
    });
  }
  const t = new T.CanvasTexture(c);
  t.wrapS = t.wrapT = T.RepeatWrapping;
  t.repeat.set(2, 1);
  t.anisotropy = ren.capabilities.getMaxAnisotropy();
  return t;
}

const cfg = { ...iceConfig };
// recupera los ajustes guardados en este dispositivo
try {
  const saved = JSON.parse(localStorage.getItem('rio:settings') || 'null');
  if (saved) {
    if (typeof saved.surface === 'string') cfg.surface = saved.surface;
    if (typeof saved.mid === 'string') cfg.mid = saved.mid;
    if (typeof saved.deep === 'string') cfg.deep = saved.deep;
    const op = Number(saved.opacity);
    if (Number.isFinite(op)) cfg.opacity = Math.max(0.3, Math.min(1, op));
  }
} catch {}
const layerMats = [
  new T.MeshBasicMaterial({
    map: layerTexture(26),
    color: cfg.mid,
    transparent: true,
    opacity: 0.55,
    depthWrite: false,
  }),
  new T.MeshBasicMaterial({
    map: layerTexture(18),
    color: cfg.deep,
    transparent: true,
    opacity: 0.85,
    depthWrite: false,
  }),
  new T.MeshBasicMaterial({
    map: layerTexture(11),
    color: cfg.deep,
    transparent: true,
    opacity: 0.95,
    depthWrite: false,
  }),
];
const iceLayers = [
  { mat: layerMats[0], y: -0.5 },
  { mat: layerMats[1], y: -1.15 },
  { mat: layerMats[2], y: -1.9 },
];

const iceMat = new T.MeshStandardMaterial({
  map: iceTex,
  color: cfg.surface,
  roughness: 0.3,
  metalness: 0.1,
  transparent: true,
  opacity: cfg.opacity,
});
const plane = new T.PlaneGeometry(200, L);

// ——— aplicar colorimetría (en vivo y persistida) ———
export function applyIceLook(c = cfg) {
  iceMat.color.set(c.surface);
  iceMat.opacity = c.opacity;
  layerMats[0].color.set(c.mid);
  layerMats[1].color.set(c.deep);
  layerMats[2].color.set(c.deep);
}
applyIceLook(cfg);

export function bindIceUi() {
  const surface = document.getElementById('ice-surface');
  const mid = document.getElementById('ice-mid');
  const deep = document.getElementById('ice-deep');
  const opacity = document.getElementById('ice-opacity');
  const save = document.getElementById('ice-save');
  const status = document.getElementById('ice-status');
  if (!surface || !mid || !deep || !opacity) return;

  surface.value = cfg.surface;
  mid.value = cfg.mid;
  deep.value = cfg.deep;
  opacity.value = String(cfg.opacity);

  const current = {
    surface: surface.value || cfg.surface,
    mid: mid.value || cfg.mid,
    deep: deep.value || cfg.deep,
    opacity: Number(opacity.value) || cfg.opacity,
  };
  const update = () => {
    current.surface = surface.value;
    current.mid = mid.value;
    current.deep = deep.value;
    current.opacity = Number(opacity.value);
    // mantiene el estado del módulo al día para poder copiarlo tal cual
    cfg.surface = current.surface;
    cfg.mid = current.mid;
    cfg.deep = current.deep;
    cfg.opacity = current.opacity;
    applyIceLook(current);
    if (status) status.textContent = '';
  };
  for (const el of [surface, mid, deep, opacity]) el.addEventListener('input', update);

  if (save)
    save.addEventListener('click', () => {
      if (status) status.textContent = 'Guardando…';
      // todo queda guardado solo en este dispositivo:
      // color del río, opacidad, niebla y profundidad de campo
      let local = false;
      try {
        localStorage.setItem(
          'rio:settings',
          JSON.stringify({
            surface: current.surface,
            mid: current.mid,
            deep: current.deep,
            opacity: current.opacity,
          }),
        );
        local = true;
      } catch {}
      saveAtmosphere();
      if (isLightActive()) saveLight();
      if (status) status.textContent = local ? 'Guardado' : 'No se pudo guardar';
    });

  // copia niebla, profundidad de campo y color del río en un solo texto
  const copy = document.getElementById('copy-settings');
  if (copy)
    copy.addEventListener('click', () => {
      const a = getAtmosphereSettings();
      const text = JSON.stringify(
        {
          fog: { on: a.fog, color: a.fogColor, near: a.fogNear, far: a.fogFar },
          dof: {
            on: a.dof,
            mode: a.dofMode,
            focus: a.dofFocus,
            radius: a.dofRadius,
            intensity: a.dofIntensity,
            quality: a.dofQuality,
            density: a.dofDensity,
          },
          ice: { ...cfg },
          ...(isLightActive() ? { light: getLightSettings() } : {}),
        },
        null,
        2,
      );
      const done = () => {
        if (status) status.textContent = 'Parámetros copiados al portapapeles';
      };
      if (navigator.clipboard?.writeText)
        navigator.clipboard.writeText(text).then(done).catch(() => {
          if (status) status.textContent = '';
          window.prompt('Copia los parámetros:', text);
        });
      else window.prompt('Copia los parámetros:', text);
    });
}

export { iceMat, plane, iceLayers };
