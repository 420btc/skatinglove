// @ts-nocheck
import * as T from 'three';

const R = Math.random,
  rnd = (a, b) => a + R() * (b - a),
  L = 40;
const ren = new T.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
ren.setPixelRatio(Math.min(devicePixelRatio, 2));
ren.shadowMap.enabled = true;
ren.shadowMap.type = T.PCFSoftShadowMap;
const host = document.getElementById('game-stage');
(host || document.body).prepend(ren.domElement);
const scene = new T.Scene();
scene.background = new T.Color(0x2f4463);
scene.fog = new T.Fog(0x7d93b8, 65, 130);
const cam = new T.PerspectiveCamera(30, 1, 1, 200);
function resize() {
  ren.setSize(innerWidth, innerHeight);
  cam.aspect = innerWidth / innerHeight;
  cam.fov = cam.aspect < 1 ? 44 : 30;
  cam.updateProjectionMatrix();
}
addEventListener('resize', resize);
resize();
const hemi = new T.HemisphereLight(0xb9c4ff, 0x5f6f90, 0.55);
scene.add(hemi);
const sun = new T.DirectionalLight(0xffe9cf, 1.15);
sun.castShadow = true;
sun.shadow.mapSize.setScalar(innerWidth > 900 ? 4096 : 2048);
Object.assign(sun.shadow.camera, { left: -42, right: 42, top: 42, bottom: -42, far: 130 });
sun.shadow.bias = -0.0006;
sun.shadow.normalBias = 0.04;
scene.add(sun, sun.target);

// MeshLambertMaterial de three r128 no admite flatShading: se descarta para
// no llenar la consola de avisos (el material lo ignoraba de todas formas)
const mat = (c: number, o?: object) => {
  const opts: any = Object.assign({ color: c }, o);
  delete opts.flatShading;
  return new T.MeshLambertMaterial(opts);
};
// forma original del río (la que usa toda la experiencia normal)
const defaultCx = (z) => Math.sin(z * 0.022) * 13 + Math.sin(z * 0.009) * 9,
  defaultHw = (z) => 15 + Math.sin(z * 0.04) * 4 + Math.sin(z * 0.17) * 1.2;
// el modo infinito puede sustituir la forma sin tocar el recorrido original
let shapeCx = defaultCx,
  shapeHw = defaultHw;
const cx = (z) => shapeCx(z),
  hw = (z) => shapeHw(z);
function setRiverShape(cxFn?, hwFn?) {
  shapeCx = cxFn || defaultCx;
  shapeHw = hwFn || defaultHw;
}

function canvas(s) {
  const c = document.createElement('canvas');
  c.width = c.height = s;
  return [c, c.getContext('2d')];
}
function mesh(geo, m, p, x, y, z, sx = 1, sy = sx, sz = sx) {
  const o = new T.Mesh(geo, m);
  o.position.set(x, y, z);
  o.scale.set(sx, sy, sz);
  o.castShadow = o.receiveShadow = true;
  p.add(o);
  return o;
}

export { R, rnd, L, ren, scene, cam, sun, hemi, mat, mesh, cx, hw, canvas, defaultCx, defaultHw, setRiverShape };
