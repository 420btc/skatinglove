// @ts-nocheck
import * as T from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { BokehPass } from 'three/examples/jsm/postprocessing/BokehPass.js';
import { ren, scene, cam } from './core';

// ——— atmósfera: niebla real de la escena y profundidad de campo real ———
// la niebla usa THREE.Fog (afecta a todos los materiales de la escena) y la
// profundidad de campo usa EffectComposer + BokehPass (desenfoque por buffer
// de profundidad). El coste de la profundidad de campo es un render extra por
// fotograma, por eso solo se activa cuando el jugador lo pide.

const STORAGE_KEY = 'rio:atmo';

const cfg = {
  fog: true,
  fogColor: '#7d93b8',
  fogNear: 65,
  fogFar: 130,
  dof: false,
  dofFocus: 37,
  dofRadius: 50,
  dofIntensity: 40,
};

try {
  const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null');
  if (saved) {
    if (typeof saved.fog === 'boolean') cfg.fog = saved.fog;
    if (typeof saved.fogColor === 'string') cfg.fogColor = saved.fogColor;
    if (Number.isFinite(saved.fogNear)) cfg.fogNear = saved.fogNear;
    if (Number.isFinite(saved.fogFar)) cfg.fogFar = saved.fogFar;
    if (typeof saved.dof === 'boolean') cfg.dof = saved.dof;
    if (Number.isFinite(saved.dofFocus)) cfg.dofFocus = saved.dofFocus;
    if (Number.isFinite(saved.dofRadius)) cfg.dofRadius = saved.dofRadius;
    if (Number.isFinite(saved.dofIntensity)) cfg.dofIntensity = saved.dofIntensity;
  }
} catch {}

// ——— niebla ———
const fog = new T.Fog(new T.Color(cfg.fogColor), cfg.fogNear, cfg.fogFar);
// el slider "Cantidad" mueve el muro de niebla: 0 = lejos, 100 = encima
const FAR_AT_ZERO = 320;
const FAR_SPAN = 2.8;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const amountFromFar = (far) => clamp(Math.round((FAR_AT_ZERO - far) / FAR_SPAN), 0, 100);

function applyFog() {
  fog.color.set(cfg.fogColor);
  fog.near = cfg.fogNear;
  fog.far = cfg.fogFar;
  scene.fog = cfg.fog ? fog : null;
}
applyFog();

// ——— profundidad de campo ———
let composer: any = null;
let bokeh: any = null;

function syncComposerSize() {
  if (!composer) return;
  composer.setSize(innerWidth, innerHeight);
  if (bokeh) {
    bokeh.uniforms.aspect.value = cam.aspect;
    bokeh.uniforms.nearClip.value = cam.near;
    bokeh.uniforms.farClip.value = cam.far;
  }
}

function ensureComposer() {
  if (composer) return;
  composer = new EffectComposer(ren);
  composer.addPass(new RenderPass(scene, cam));
  bokeh = new BokehPass(scene, cam, {
    focus: cfg.dofFocus,
    aperture: cfg.dofIntensity * 0.00001,
    maxblur: cfg.dofRadius * 0.02,
  });
  composer.addPass(bokeh);
  syncComposerSize();
  addEventListener('resize', syncComposerSize);
}

function applyDof() {
  if (!cfg.dof) return;
  ensureComposer();
  bokeh.uniforms.focus.value = cfg.dofFocus;
  bokeh.uniforms.aperture.value = cfg.dofIntensity * 0.00001;
  bokeh.uniforms.maxblur.value = cfg.dofRadius * 0.02;
  bokeh.uniforms.aspect.value = cam.aspect;
}

// el bucle del juego llama a esto en lugar de ren.render()
export function renderFrame() {
  if (!cfg.dof) {
    ren.render(scene, cam);
    return;
  }
  ensureComposer();
  composer.render();
}

// guarda toda la atmósfera en este dispositivo (se llama desde el botón Guardar)
export function saveAtmosphere() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(cfg));
  } catch {}
}

export function bindAtmosphereUi() {
  const btn = document.getElementById('atmo-btn');
  const editor = document.getElementById('atmo-editor');
  const fogOn = document.getElementById('fog-on');
  const fogColor = document.getElementById('fog-color');
  const fogAmount = document.getElementById('fog-amount');
  const fogNear = document.getElementById('fog-near');
  const fogFar = document.getElementById('fog-far');
  const dofOn = document.getElementById('dof-on');
  const dofFocus = document.getElementById('dof-focus');
  const dofRadius = document.getElementById('dof-radius');
  const dofIntensity = document.getElementById('dof-intensity');
  if (!fogOn || !fogColor || !fogAmount || !fogNear || !fogFar) return;
  if (!dofOn || !dofFocus || !dofRadius || !dofIntensity) return;

  // estado inicial
  fogOn.checked = cfg.fog;
  fogColor.value = cfg.fogColor;
  fogAmount.value = String(amountFromFar(cfg.fogFar));
  fogNear.value = String(cfg.fogNear);
  fogFar.value = String(cfg.fogFar);
  dofOn.checked = cfg.dof;
  dofFocus.value = String(cfg.dofFocus);
  dofRadius.value = String(cfg.dofRadius);
  dofIntensity.value = String(cfg.dofIntensity);
  applyDof();

  if (btn && editor)
    btn.onclick = () => {
      const open = editor.classList.toggle('open');
      btn.setAttribute('aria-expanded', String(open));
      btn.blur();
    };

  fogOn.onchange = () => {
    cfg.fog = fogOn.checked;
    applyFog();
  };
  fogColor.oninput = () => {
    cfg.fogColor = fogColor.value;
    applyFog();
  };
  // cantidad: mueve inicio y fin a la vez (mantiene la proporción)
  fogAmount.oninput = () => {
    const far = Math.max(10, Math.round(FAR_AT_ZERO - FAR_SPAN * Number(fogAmount.value)));
    cfg.fogFar = far;
    cfg.fogNear = Math.max(0, Math.round(far * 0.5));
    fogNear.value = String(cfg.fogNear);
    fogFar.value = String(cfg.fogFar);
    applyFog();
  };
  fogNear.oninput = () => {
    let near = Number(fogNear.value);
    if (near >= cfg.fogFar) {
      near = Math.max(0, cfg.fogFar - 5);
      fogNear.value = String(near);
    }
    cfg.fogNear = near;
    fogAmount.value = String(amountFromFar(cfg.fogFar));
    applyFog();
  };
  fogFar.oninput = () => {
    let far = Number(fogFar.value);
    if (far <= cfg.fogNear) {
      far = cfg.fogNear + 5;
      fogFar.value = String(far);
    }
    cfg.fogFar = far;
    fogAmount.value = String(amountFromFar(far));
    applyFog();
  };

  dofOn.onchange = () => {
    cfg.dof = dofOn.checked;
    if (cfg.dof) applyDof();
  };
  dofFocus.oninput = () => {
    cfg.dofFocus = Number(dofFocus.value);
    applyDof();
  };
  dofRadius.oninput = () => {
    cfg.dofRadius = Number(dofRadius.value);
    applyDof();
  };
  dofIntensity.oninput = () => {
    cfg.dofIntensity = Number(dofIntensity.value);
    applyDof();
  };
}
