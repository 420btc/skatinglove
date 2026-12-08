// @ts-nocheck
import * as T from 'three';
import { R, rnd, L, ren, canvas } from './core';

const [ic, g] = canvas(2048);
g.scale(2, 2);
g.fillStyle = '#3d3b73';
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
  blot(rnd(60, 220), ['#22245499', '#8a5c9455', '#5b79b044', '#1b1c4488'][i % 4]);
for (let i = 0; i < 1400; i++) {
  const r = rnd(1, 5),
    c = R() < 0.5 ? '#14143a44' : '#b7a6d626';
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
    g.strokeStyle = '#d6b6e040';
    g.lineWidth = rnd(0.8, 2.2);
    g.beginPath();
    p.forEach((q) => g.lineTo(...q));
    g.stroke();
  });
}
for (let i = 0; i < 22; i++) {
  const r = R() < 0.9 ? rnd(2, 6) : rnd(8, 14);
  wrap(() => {
    g.fillStyle = '#a9d4e01c';
    g.beginPath();
    g.arc(0, 0, r, 0, 7);
    g.fill();
    g.strokeStyle = '#dff4ff28';
    g.lineWidth = 0.6;
    g.stroke();
  });
}
const iceTex = new T.CanvasTexture(ic);
iceTex.wrapS = iceTex.wrapT = T.RepeatWrapping;
iceTex.repeat.set(5, 1);
iceTex.anisotropy = ren.capabilities.getMaxAnisotropy();
const iceMat = new T.MeshStandardMaterial({
  map: iceTex,
  color: 0xffffff,
  roughness: 0.3,
  metalness: 0.1,
  transparent: true,
  opacity: 0.88,
});
const plane = new T.PlaneGeometry(200, L);

export { iceMat, plane };
