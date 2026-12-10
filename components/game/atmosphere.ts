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
  // bokeh conserva las claves planas de siempre (compatibilidad con lo guardado)
  dofFocus: 36,
  dofRadius: 51,
  dofIntensity: 68,
  dofQuality: 95,
  // parámetros propios del modo CoC, independientes de bokeh
  cocFocus: 36,
  cocRadius: 51,
  cocIntensity: 68,
  cocQuality: 95,
  // densidad del modo CoC (100 = normal, hasta 300 para más desenfoque)
  cocDensity: 100,
  // 'bokeh' = shader clásico, 'coc' = CoC + separable
  dofMode: 'bokeh',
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
    // configs antiguas guardaban una sola densidad: se hereda en CoC
    const legacyDensity = Number.isFinite(saved.dofDensity)
      ? Math.max(0, Math.min(300, saved.dofDensity))
      : 100;
    cfg.cocRadius = Number.isFinite(saved.cocRadius) ? saved.cocRadius : cfg.dofRadius;
    cfg.cocIntensity = Number.isFinite(saved.cocIntensity) ? saved.cocIntensity : cfg.dofIntensity;
    cfg.cocQuality = Number.isFinite(saved.cocQuality)
      ? Math.max(40, Math.min(100, saved.cocQuality))
      : cfg.dofQuality;
    // el foco propio de CoC sí se conserva: ahora se ajusta con "Ver foco"
    if (Number.isFinite(saved.cocFocus))
      cfg.cocFocus = Math.max(5, Math.min(100, saved.cocFocus));
    cfg.cocDensity = Number.isFinite(saved.cocDensity)
      ? Math.max(0, Math.min(300, saved.cocDensity))
      : legacyDensity;
    if (saved.dofMode === 'bokeh' || saved.dofMode === 'coc') cfg.dofMode = saved.dofMode;
  }
} catch {}

// el enfoque de bokeh debe apuntar siempre al personaje: se fija en 36 y no se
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
// buffer de profundidad; el modo elegido decide el pase final:
// - 'bokeh': el shader de disco de siempre (41 muestras por píxel).
// - 'coc':   círculo de confusión + gaussiano separable a media resolución.
let rt: any = null;
let rtH = 2;
let bokehMat: any = null;
let cocDownMat: any = null;
let cocBlurMat: any = null;
let cocCompMat: any = null;
let focusMat: any = null;
let showFocusDebug = false;
let quad: any = null;
let cocA: any = null;
let cocB: any = null;
let resizeBound = false;

function effectiveMode() {
  return cfg.dofMode === 'coc' ? 'coc' : 'bokeh';
}

function bindResize() {
  if (resizeBound) return;
  resizeBound = true;
  addEventListener('resize', rebuildTarget);
}

const QUAD_VERT = `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 );
}`;

// color + círculo de confusión normalizado (0..1) en el alfa
const COC_DOWN_FRAG = `
#include <packing>
varying vec2 vUv;
uniform sampler2D tColor;
uniform sampler2D tDepth;
uniform float focus;
uniform float aperture;
uniform float maxblur;
uniform float nearClip;
uniform float farClip;
void main() {
  float viewZ = perspectiveDepthToViewZ( texture2D( tDepth, vUv ).x, nearClip, farClip );
  float coc = clamp( ( focus + viewZ ) * aperture, -maxblur, maxblur );
  gl_FragColor = vec4( texture2D( tColor, vUv ).rgb, abs( coc ) / max( maxblur, 0.00001 ) );
}`;

// gaussiano separable de 9 muestras, con radio proporcional al CoC de cada píxel
const COC_BLUR_FRAG = `
varying vec2 vUv;
uniform sampler2D tInput;
uniform vec2 uDir;
uniform float uScale;
uniform float uMaxPx;
void main() {
  vec4 center = texture2D( tInput, vUv );
  float radius = clamp( center.a * uScale, 0.0, uMaxPx );
  vec4 sum = center * 0.227027;
  sum += ( texture2D( tInput, vUv + uDir * radius * 0.25 ) + texture2D( tInput, vUv - uDir * radius * 0.25 ) ) * 0.1945946;
  sum += ( texture2D( tInput, vUv + uDir * radius * 0.50 ) + texture2D( tInput, vUv - uDir * radius * 0.50 ) ) * 0.1216216;
  sum += ( texture2D( tInput, vUv + uDir * radius * 0.75 ) + texture2D( tInput, vUv - uDir * radius * 0.75 ) ) * 0.0540540;
  sum += ( texture2D( tInput, vUv + uDir * radius * 1.00 ) + texture2D( tInput, vUv - uDir * radius * 1.00 ) ) * 0.0162162;
  gl_FragColor = vec4( sum.rgb, center.a );
}`;

// mezcla la imagen nítida con la desenfocada según el CoC
const COC_COMP_FRAG = `
varying vec2 vUv;
uniform sampler2D tColor;
uniform sampler2D tBlur;
void main() {
  vec4 sharp = texture2D( tColor, vUv );
  vec4 blur = texture2D( tBlur, vUv );
  float k = smoothstep( 0.0, 1.0, clamp( blur.a, 0.0, 1.0 ) );
  gl_FragColor = vec4( mix( sharp.rgb, blur.rgb, k ), 1.0 );
}`;

// visualización de ayuda: verde = zona enfocada, azul = primer plano, rojo = fondo
const FOCUS_DEBUG_FRAG = `
#include <packing>
varying vec2 vUv;
uniform sampler2D tColor;
uniform sampler2D tDepth;
uniform float focus;
uniform float aperture;
uniform float maxblur;
uniform float nearClip;
uniform float farClip;
void main() {
  vec4 base = texture2D( tColor, vUv );
  float viewZ = perspectiveDepthToViewZ( texture2D( tDepth, vUv ).x, nearClip, farClip );
  float signedCoc = ( focus + viewZ ) * aperture;
  float c = clamp( abs( signedCoc ) / max( maxblur, 0.00001 ), 0.0, 1.0 );
  float k = smoothstep( 0.0, 1.0, c );
  vec3 heat = mix( vec3( 0.10, 1.0, 0.35 ),
    signedCoc < 0.0 ? vec3( 0.15, 0.45, 1.0 ) : vec3( 1.0, 0.15, 0.10 ), k );
  gl_FragColor = vec4( mix( base.rgb, heat, 0.35 + 0.5 * k ), 1.0 );
}`;

function makePass(fragmentShader: string, uniforms: any) {
  return new T.ShaderMaterial({
    uniforms,
    vertexShader: QUAD_VERT,
    fragmentShader,
    depthTest: false,
    depthWrite: false,
  });
}

function useQuad(mat: any) {
  if (!quad) quad = new FullScreenQuad(mat);
  quad.material = mat;
  return quad;
}

function activeDofQuality() {
  return effectiveMode() === 'coc' ? cfg.cocQuality : cfg.dofQuality;
}

function targetSize() {
  const q = Math.max(0.4, Math.min(1, activeDofQuality() / 100));
  const s = new T.Vector2();
  ren.getDrawingBufferSize(s);
  return [Math.max(2, Math.round(s.x * q)), Math.max(2, Math.round(s.y * q))];
}

function refreshTargetUniforms() {
  if (!rt) return;
  if (bokehMat) {
    bokehMat.uniforms.tColor.value = rt.texture;
    bokehMat.uniforms.tDepth.value = rt.depthTexture;
  }
  if (cocDownMat) {
    cocDownMat.uniforms.tColor.value = rt.texture;
    cocDownMat.uniforms.tDepth.value = rt.depthTexture;
  }
  if (cocCompMat) {
    cocCompMat.uniforms.tColor.value = rt.texture;
    cocCompMat.uniforms.tBlur.value = cocB ? cocB.texture : null;
  }
  if (focusMat) {
    focusMat.uniforms.tColor.value = rt.texture;
    focusMat.uniforms.tDepth.value = rt.depthTexture;
  }
}

function buildTarget() {
  const [w, h] = targetSize();
  rtH = h;
  const depth = new T.DepthTexture(w, h, T.UnsignedShortType);
  depth.minFilter = T.NearestFilter;
  depth.magFilter = T.NearestFilter;
  rt = new T.WebGLRenderTarget(w, h, {
    minFilter: T.LinearFilter,
    magFilter: T.LinearFilter,
    format: T.RGBAFormat,
    depthTexture: depth,
  });
  if (cocA) {
    cocA.dispose();
    cocA = null;
  }
  if (cocB) {
    cocB.dispose();
    cocB = null;
  }
  // targets a media resolución del pase CoC (solo si ese modo ya se usó)
  if (cocDownMat || cocBlurMat || cocCompMat) {
    const bw = Math.max(2, Math.round(w * 0.5));
    const bh = Math.max(2, Math.round(h * 0.5));
    const opts = {
      minFilter: T.LinearFilter,
      magFilter: T.LinearFilter,
      format: T.RGBAFormat,
      depthBuffer: false,
      stencilBuffer: false,
    };
    cocA = new T.WebGLRenderTarget(bw, bh, opts);
    cocB = new T.WebGLRenderTarget(bw, bh, opts);
  }
  refreshTargetUniforms();
}

// al cambiar de tamaño, de calidad o de modo se rehace el target
function rebuildTarget() {
  const old = rt;
  rt = null;
  if (old) old.dispose();
  applyDof();
}

function ensureBokeh() {
  if (!bokehMat) {
    bokehMat = new T.ShaderMaterial({
      defines: Object.assign({}, BokehShader.defines, { DEPTH_PACKING: 0 }),
      uniforms: T.UniformsUtils.clone(BokehShader.uniforms),
      vertexShader: BokehShader.vertexShader,
      fragmentShader: BokehShader.fragmentShader,
      depthTest: false,
      depthWrite: false,
    });
  }
  if (!rt) buildTarget();
  bindResize();
  refreshTargetUniforms();
}

function ensureCoc() {
  if (!cocDownMat) {
    cocDownMat = makePass(COC_DOWN_FRAG, {
      tColor: { value: null },
      tDepth: { value: null },
      focus: { value: 36 },
      aperture: { value: 0.00068 },
      maxblur: { value: 0.0153 },
      nearClip: { value: cam.near },
      farClip: { value: cam.far },
    });
  }
  if (!cocBlurMat) {
    cocBlurMat = makePass(COC_BLUR_FRAG, {
      tInput: { value: null },
      uDir: { value: new T.Vector2(1, 0) },
      uScale: { value: 10 },
      uMaxPx: { value: 18 },
    });
  }
  if (!cocCompMat) {
    cocCompMat = makePass(COC_COMP_FRAG, {
      tColor: { value: null },
      tBlur: { value: null },
    });
  }
  if (!rt) buildTarget();
  bindResize();
  refreshTargetUniforms();
}

function ensureFocus() {
  if (!focusMat) {
    focusMat = makePass(FOCUS_DEBUG_FRAG, {
      tColor: { value: null },
      tDepth: { value: null },
      focus: { value: 36 },
      aperture: { value: 0.00068 },
      maxblur: { value: 0.0153 },
      nearClip: { value: cam.near },
      farClip: { value: cam.far },
    });
  }
  if (!rt) buildTarget();
  bindResize();
  refreshTargetUniforms();
}

function ensureActive() {
  if (showFocusDebug) ensureFocus();
  else if (effectiveMode() === 'coc') ensureCoc();
  else ensureBokeh();
}

function applyDof() {
  if (!cfg.dof) return;
  ensureActive();
}

function renderBokeh(focus: number, aperture: number, maxblur: number) {
  ensureBokeh();
  const u = bokehMat.uniforms;
  u.focus.value = focus;
  u.aperture.value = aperture;
  // maxblur es una fracción de pantalla: 0.015 = 1.5% (antes 1.0, enorme)
  u.maxblur.value = maxblur;
  u.aspect.value = cam.aspect;
  u.nearClip.value = cam.near;
  u.farClip.value = cam.far;
  ren.setRenderTarget(rt);
  ren.render(scene, cam);
  ren.setRenderTarget(null);
  useQuad(bokehMat).render(ren);
}

function renderCoc(focus: number, aperture: number, maxblur: number) {
  ensureCoc();
  const down = cocDownMat.uniforms;
  down.focus.value = focus;
  down.aperture.value = aperture;
  down.maxblur.value = maxblur;
  down.nearClip.value = cam.near;
  down.farClip.value = cam.far;

  ren.setRenderTarget(rt);
  ren.render(scene, cam);

  // 1) color + CoC a media resolución
  ren.setRenderTarget(cocA);
  useQuad(cocDownMat).render(ren);

  const bw = cocA.width,
    bh = cocA.height,
    halfH = rtH * 0.5;
  // radio en píxeles del target: imita el disco máximo del bokeh (0.4 * maxblur)
  cocBlurMat.uniforms.uScale.value = maxblur * halfH * 0.4 * cam.aspect;
  cocBlurMat.uniforms.uMaxPx.value = Math.max(10, Math.min(24, bh * 0.045));

  // 2) gaussiano horizontal
  cocBlurMat.uniforms.tInput.value = cocA.texture;
  cocBlurMat.uniforms.uDir.value.set(1 / bw, 0);
  ren.setRenderTarget(cocB);
  useQuad(cocBlurMat).render(ren);

  // 3) gaussiano vertical
  cocBlurMat.uniforms.tInput.value = cocB.texture;
  cocBlurMat.uniforms.uDir.value.set(0, 1 / bh);
  ren.setRenderTarget(cocA);
  useQuad(cocBlurMat).render(ren);

  // 4) composición con la imagen nítida
  ren.setRenderTarget(null);
  cocCompMat.uniforms.tBlur.value = cocA.texture;
  useQuad(cocCompMat).render(ren);
}

function renderFocus(focus: number, aperture: number, maxblur: number) {
  ensureFocus();
  const u = focusMat.uniforms;
  u.focus.value = focus;
  u.aperture.value = aperture;
  u.maxblur.value = maxblur;
  u.nearClip.value = cam.near;
  u.farClip.value = cam.far;
  ren.setRenderTarget(rt);
  ren.render(scene, cam);
  ren.setRenderTarget(null);
  useQuad(focusMat).render(ren);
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
  const active = !noDof && (cfg.dof || focusOverride !== null || showFocusDebug);
  if (!active) {
    ren.render(scene, cam);
    return;
  }
  const k = Math.max(0, Math.min(1, dofScale));
  const cocMode = effectiveMode() === 'coc';
  const focusSetting = cocMode ? cfg.cocFocus : cfg.dofFocus;
  const intensitySetting = cocMode ? cfg.cocIntensity : cfg.dofIntensity;
  const radiusSetting = cocMode ? cfg.cocRadius : cfg.dofRadius;
  const focus =
    focusOverride !== null ? focusOverride : followFocus !== null ? followFocus : focusSetting;
  const density = cocMode ? Math.max(0, Math.min(3, cfg.cocDensity / 100)) : 1;
  const aperture = (strong ? 0.0016 : intensitySetting * 0.00001) * (strong ? 1 : k);
  const maxblur = (strong ? 0.05 : radiusSetting * 0.0003) * (strong ? 1 : k);
  // la vista de ayuda muestra la zona de foco del modo CoC
  if (showFocusDebug && cocMode) {
    renderFocus(focus, aperture * density, maxblur);
    return;
  }
  if (cocMode) renderCoc(focus, aperture * density, maxblur);
  else renderBokeh(focus, aperture, maxblur);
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
    dofMode: cfg.dofMode,
    bokeh: {
      focus: cfg.dofFocus,
      radius: cfg.dofRadius,
      intensity: cfg.dofIntensity,
      quality: cfg.dofQuality,
    },
    coc: {
      focus: cfg.cocFocus,
      radius: cfg.cocRadius,
      intensity: cfg.cocIntensity,
      quality: cfg.cocQuality,
      density: cfg.cocDensity,
    },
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
  const dofDensity = document.getElementById('dof-density');
  const dofFocusView = document.getElementById('dof-focus-view');
  const dofMode = document.getElementById('dof-mode');
  if (!fogOn || !fogColor || !fogAmount || !fogNear || !fogFar) return;
  if (!dofOn || !dofFocus || !dofRadius || !dofIntensity || !dofQuality) return;

  // vuelca los valores del modo activo en los sliders y muestra solo sus opciones
  function syncDofUi() {
    const coc = effectiveMode() === 'coc';
    dofFocus.value = String(coc ? cfg.cocFocus : cfg.dofFocus);
    dofRadius.value = String(coc ? cfg.cocRadius : cfg.dofRadius);
    dofIntensity.value = String(coc ? cfg.cocIntensity : cfg.dofIntensity);
    dofQuality.value = String(coc ? cfg.cocQuality : cfg.dofQuality);
    if (dofDensity) dofDensity.value = String(cfg.cocDensity);
    const densityRow = document.getElementById('dof-density-row');
    const focusRow = document.getElementById('dof-focus-row');
    if (densityRow) densityRow.style.display = coc ? '' : 'none';
    if (focusRow) focusRow.style.display = coc ? '' : 'none';
    if (!coc) {
      showFocusDebug = false;
      if (dofFocusView) dofFocusView.checked = false;
    }
  }

  // estado inicial
  fogOn.checked = cfg.fog;
  fogColor.value = cfg.fogColor;
  fogAmount.value = String(amountFromFar(cfg.fogFar));
  fogNear.value = String(cfg.fogNear);
  fogFar.value = String(cfg.fogFar);
  dofOn.checked = cfg.dof;
  if (dofMode) dofMode.value = cfg.dofMode;
  syncDofUi();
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
    if (effectiveMode() === 'coc') cfg.cocFocus = Number(dofFocus.value);
    else cfg.dofFocus = Number(dofFocus.value);
    applyDof();
  };
  dofRadius.oninput = () => {
    if (effectiveMode() === 'coc') cfg.cocRadius = Number(dofRadius.value);
    else cfg.dofRadius = Number(dofRadius.value);
    applyDof();
  };
  dofIntensity.oninput = () => {
    if (effectiveMode() === 'coc') cfg.cocIntensity = Number(dofIntensity.value);
    else cfg.dofIntensity = Number(dofIntensity.value);
    applyDof();
  };
  dofQuality.oninput = () => {
    if (effectiveMode() === 'coc') cfg.cocQuality = Number(dofQuality.value);
    else cfg.dofQuality = Number(dofQuality.value);
    rebuildTarget();
  };
  if (dofDensity)
    dofDensity.oninput = () => {
      cfg.cocDensity = Number(dofDensity.value);
      applyDof();
    };
  if (dofFocusView)
    dofFocusView.onchange = () => {
      showFocusDebug = dofFocusView.checked;
      applyDof();
    };
  if (dofMode)
    dofMode.onchange = () => {
      // cada modo conserva sus propios valores; al cambiar se cargan los del otro
      cfg.dofMode = dofMode.value;
      syncDofUi();
      rebuildTarget();
    };
}
