// @ts-nocheck
import * as T from 'three';
import { BokehShader } from 'three/examples/jsm/shaders/BokehShader.js';
import { FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js';
import { ren, scene, cam } from './core';

// ——— atmósfera: niebla real de la escena y profundidad de campo real ———
// la niebla usa THREE.Fog (afecta a todos los materiales de la escena) y la
// profundidad de campo reutiliza el color y la profundidad de UN solo render
// (antes se renderizaba la escena dos veces, que era lo que hundía los FPS).

// nueva clave: así los ajustes guardados antiguos no pisan estos valores por defecto
const STORAGE_KEY = 'rio:atmo:v2';

const cfg = {
  fog: false,
  fogColor: '#7d93b8',
  fogNear: 65,
  fogFar: 130,
  dof: true,
  dofFocus: 36,
  dofRadius: 51,
  dofIntensity: 68,
  dofQuality: 95,
};

try {
  const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null');
  if (saved) {
    if (typeof saved.fog === 'boolean') cfg.fog = saved.fog;
    if (typeof saved.fogColor === 'string') cfg.fogColor = saved.fogColor;
    if (Number.isFinite(saved.fogNear)) cfg.fogNear = saved.fogNear;
    if (Number.isFinite(saved.fogFar)) cfg.fogFar = saved.fogFar;
    if (typeof saved.dof === 'boolean') cfg.dof = saved.dof;
    if (Number.isFinite(saved.dofRadius)) cfg.dofRadius = saved.dofRadius;
    if (Number.isFinite(saved.dofIntensity)) cfg.dofIntensity = saved.dofIntensity;
    if (Number.isFinite(saved.dofQuality))
      cfg.dofQuality = Math.max(40, Math.min(100, saved.dofQuality));
  }
} catch {}

// el enfoque debe apuntar siempre al personaje: se fija en 36 y no se
// recupera un valor antiguo guardado que lo dejaba desenfocado al recargar
cfg.dofFocus = 36;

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

// ——— niebla temporal de la cinemática de entrada ———
// desde tanta altura se veía el final de los chunks en el horizonte; esta
// bruma del color del fondo funde el borde y se retira al terminar el descenso
const introFog = new T.Fog(new T.Color(0x2f4463), 85, 175);
export function pushIntroFog() {
  if (scene.background && scene.background.isColor) introFog.color.copy(scene.background);
  scene.fog = introFog;
}
export function popIntroFog() {
  applyFog();
}
// el módulo de luz necesita saber si la bruma de la intro sigue activa para
// no pisarla con el tinte nocturno
export function isIntroFogActive() {
  return scene.fog === introFog;
}
export function syncIntroFogColor() {
  if (scene.fog === introFog && scene.background && scene.background.isColor)
    introFog.color.copy(scene.background);
}
// color base de la niebla configurada por el jugador (sin el tinte de la noche)
export function getFogBaseColor() {
  return new T.Color(cfg.fogColor);
}

// el modo infinito mueve la niebla de forma dinámica sin pasar por el editor
export function setDynamicFog(near, far, color) {
  fog.near = near;
  fog.far = far;
  fog.color.copy(color);
  scene.fog = fog;
}

// ——— profundidad de campo (un solo render de escena) ———
// La escena se dibuja una sola vez en un render target que lleva su propio
// buffer de profundidad; después un único pase de pantalla completa aplica el
// desenfoque leyendo ese color y esa profundidad. Antes la escena se dibujaba
// dos veces (color y otra vez solo profundidad), que era el gran coste.
let rt: any = null;
let bokehMat: any = null;
let quad: any = null;

function targetSize() {
  const q = Math.max(0.4, Math.min(1, cfg.dofQuality / 100));
  const s = new T.Vector2();
  ren.getDrawingBufferSize(s);
  return [Math.max(2, Math.round(s.x * q)), Math.max(2, Math.round(s.y * q))];
}

function buildTarget() {
  const [w, h] = targetSize();
  const depth = new T.DepthTexture(w, h, T.UnsignedShortType);
  depth.minFilter = T.NearestFilter;
  depth.magFilter = T.NearestFilter;
  rt = new T.WebGLRenderTarget(w, h, {
    minFilter: T.LinearFilter,
    magFilter: T.LinearFilter,
    format: T.RGBAFormat,
    depthTexture: depth,
  });
  if (bokehMat) {
    bokehMat.uniforms.tColor.value = rt.texture;
    bokehMat.uniforms.tDepth.value = rt.depthTexture;
  }
}

// al cambiar de tamaño o de calidad se rehace el target (con su profundidad)
function rebuildTarget() {
  if (!bokehMat || !rt) return;
  const old = rt;
  buildTarget();
  old.dispose();
}

function ensureDof() {
  if (!bokehMat) {
    bokehMat = new T.ShaderMaterial({
      defines: Object.assign({}, BokehShader.defines, { DEPTH_PACKING: 0 }),
      uniforms: T.UniformsUtils.clone(BokehShader.uniforms),
      vertexShader: BokehShader.vertexShader,
      fragmentShader: BokehShader.fragmentShader,
      depthTest: false,
      depthWrite: false,
    });
    quad = new FullScreenQuad(bokehMat);
    addEventListener('resize', rebuildTarget);
  }
  if (!rt) buildTarget();
}

function applyDof() {
  if (!cfg.dof) return;
  ensureDof();
  const u = bokehMat.uniforms;
  u.focus.value = cfg.dofFocus;
  u.aperture.value = cfg.dofIntensity * 0.00001;
  // maxblur es una fracción de pantalla: 0.015 = 1.5% (antes 1.0, enorme)
  u.maxblur.value = cfg.dofRadius * 0.0003;
  u.aspect.value = cam.aspect;
  u.nearClip.value = cam.near;
  u.farClip.value = cam.far;
}

// el bucle del juego llama a esto en lugar de ren.render()
// noDof: desactiva el efecto (cinemática del restaurante)
// focusOverride: fuerza la profundidad de campo enfocando a esa distancia
// strong: desenfoque cinematográfico marcado (vista de la foto)
// dofScale: 0..1 reduce la intensidad del desenfoque solo en ese fotograma
// followFocus: distancia al personaje para mantenerlo siempre enfocado cuando
// la cámara o su altura cambian (caída de entrada, trineo)
export function renderFrame(
  noDof = false,
  focusOverride = null,
  strong = false,
  dofScale = 1,
  followFocus = null,
) {
  const active = !noDof && (cfg.dof || focusOverride !== null);
  if (!active) {
    ren.render(scene, cam);
    return;
  }
  ensureDof();
  const u = bokehMat.uniforms,
    k = Math.max(0, Math.min(1, dofScale));
  u.focus.value =
    focusOverride !== null ? focusOverride : followFocus !== null ? followFocus : cfg.dofFocus;
  u.aperture.value = (strong ? 0.0016 : cfg.dofIntensity * 0.00001) * (strong ? 1 : k);
  u.maxblur.value = (strong ? 0.05 : cfg.dofRadius * 0.0003) * (strong ? 1 : k);
  u.aspect.value = cam.aspect;
  u.nearClip.value = cam.near;
  u.farClip.value = cam.far;
  ren.setRenderTarget(rt);
  ren.render(scene, cam);
  ren.setRenderTarget(null);
  quad.render(ren);
}

// guarda toda la atmósfera en este dispositivo (se llama desde el botón Guardar)
export function saveAtmosphere() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(cfg));
  } catch {}
}

// valores actuales del editor, para poder copiarlos tal cual
export function getAtmosphereSettings() {
  return {
    fog: cfg.fog,
    fogColor: cfg.fogColor,
    fogNear: cfg.fogNear,
    fogFar: cfg.fogFar,
    dof: cfg.dof,
    dofFocus: cfg.dofFocus,
    dofRadius: cfg.dofRadius,
    dofIntensity: cfg.dofIntensity,
    dofQuality: cfg.dofQuality,
  };
}

export function bindAtmosphereUi() {
  const fogOn = document.getElementById('fog-on');
  const fogColor = document.getElementById('fog-color');
  const fogAmount = document.getElementById('fog-amount');
  const fogNear = document.getElementById('fog-near');
  const fogFar = document.getElementById('fog-far');
  const dofOn = document.getElementById('dof-on');
  const dofFocus = document.getElementById('dof-focus');
  const dofRadius = document.getElementById('dof-radius');
  const dofIntensity = document.getElementById('dof-intensity');
  const dofQuality = document.getElementById('dof-quality');
  if (!fogOn || !fogColor || !fogAmount || !fogNear || !fogFar) return;
  if (!dofOn || !dofFocus || !dofRadius || !dofIntensity || !dofQuality) return;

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
  dofQuality.value = String(cfg.dofQuality);
  applyDof();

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
  dofQuality.oninput = () => {
    cfg.dofQuality = Number(dofQuality.value);
    rebuildTarget();
  };
}
