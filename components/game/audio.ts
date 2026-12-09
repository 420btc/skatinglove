// @ts-nocheck
// capa de sonido de pasos (sound1.mp3), sincronizada con el contacto de cada pie
let ac: AudioContext | null = null,
  buf: AudioBuffer | null = null,
  onsets: number[] = [],
  spacing = 1,
  step = 0,
  beat = 0,
  ready = false,
  loading = false;

// los pies tocan el hielo en stride = 5π/6 + kπ (ver la animación de patinaje)
const CONTACT = (5 * Math.PI) / 6,
  VOL = 0.23,
  PER_STEP = 0.6;

function findOnsets(b: AudioBuffer) {
  const sr = b.sampleRate,
    ch = b.getChannelData(0),
    win = Math.max(1, Math.floor(sr * 0.02)),
    env: number[] = [];
  for (let i = 0; i < ch.length; i += win) {
    let s = 0;
    for (let j = i; j < i + win && j < ch.length; j++) s += ch[j] * ch[j];
    env.push(Math.sqrt(s / win));
  }
  let max = 0;
  for (const v of env) if (v > max) max = v;
  const th = max * 0.3,
    out: number[] = [];
  let last = -9;
  for (let i = 1; i < env.length - 1; i++) {
    if (env[i] > th && env[i] >= env[i - 1] && env[i] > env[i + 1]) {
      const t = i * 0.02;
      if (t - last > 0.45) {
        out.push(t);
        last = t;
      }
    }
  }
  // si no se detectan pasos claros, se asume uno por segundo
  if (out.length < 2) {
    out.length = 0;
    for (let t = 0; t < b.duration - 0.2; t += 1) out.push(t);
  }
  return out;
}

export function initSteps(ctx: AudioContext) {
  if (ac || loading) return;
  ac = ctx;
  loading = true;
  fetch('/models/sound1.mp3')
    .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject()))
    .then((raw) => new Promise<AudioBuffer>((ok, no) => ac!.decodeAudioData(raw, ok, no)))
    .then((b) => {
      buf = b;
      onsets = findOnsets(b);
      let sum = 0;
      for (let i = 1; i < onsets.length; i++) sum += onsets[i] - onsets[i - 1];
      spacing = onsets.length > 1 ? sum / (onsets.length - 1) : 1;
      ready = true;
    })
    .catch(() => (ready = false));
}

function shot() {
  if (!ac || !buf || !onsets.length) return;
  const t0 = ac.currentTime + 0.005,
    idx = step % onsets.length,
    start = Math.max(0, onsets[idx] - 0.03),
    dur = Math.min(PER_STEP, spacing * 0.8, buf.duration - start);
  step++;
  const src = ac.createBufferSource(),
    g = ac.createGain();
  src.buffer = buf;
  g.gain.setValueAtTime(0, t0);
  g.gain.linearRampToValueAtTime(VOL, t0 + 0.03); // entrada suave, sin golpe
  g.gain.setValueAtTime(VOL, t0 + Math.max(0.06, dur - 0.18));
  g.gain.linearRampToValueAtTime(0, t0 + dur); // salida con fundido, sin corte
  src.connect(g).connect(ac.destination);
  src.start(t0, start, dur + 0.02);
  src.onended = () => g.disconnect();
}

// se llama cada frame: dispara un paso nuevo cuando un pie toca el hielo
export function skateSteps(active: boolean, stride: number) {
  const b = Math.floor((stride - CONTACT) / Math.PI);
  if (b === beat) return;
  beat = b;
  if (ready && active) shot();
}

// ——— viento de la cinemática de entrada ———
// ruido marrón filtrado (suave, sin siseo) que suena leve al empezar el viaje
// entre las nubes y se apaga del todo mientras la cámara baja al personaje
let wctx: AudioContext | null = null,
  wgain: GainNode | null = null;

const WIND_PEAK = 0.25;

export function primeWind() {
  if (wctx) {
    if (wctx.state === 'suspended') wctx.resume().catch(() => {});
    return;
  }
  try {
    const Ctx = window.AudioContext || (window as any).webkitAudioContext;
    wctx = new Ctx();
  } catch {
    return;
  }
  const ctx = wctx;
  // 4 s de ruido marrón en bucle: base cálida y sin grano
  const len = Math.floor(ctx.sampleRate * 4),
    buffer = ctx.createBuffer(1, len, ctx.sampleRate),
    data = buffer.getChannelData(0);
  let last = 0;
  for (let i = 0; i < len; i++) {
    last = (last + 0.02 * (Math.random() * 2 - 1)) / 1.02;
    data[i] = last * 2.6;
  }
  const src = ctx.createBufferSource();
  src.buffer = buffer;
  src.loop = true;
  const hp = ctx.createBiquadFilter();
  hp.type = 'highpass';
  hp.frequency.value = 200;
  hp.Q.value = 0.5;
  const lp = ctx.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.value = 1300;
  lp.Q.value = 0.6;
  // ráfaga muy lenta: el filtro se abre y cierra sin silbidos
  const lfo = ctx.createOscillator();
  lfo.frequency.value = 0.08;
  const depth = ctx.createGain();
  depth.gain.value = 200;
  lfo.connect(depth).connect(lp.frequency);
  lfo.start();
  wgain = ctx.createGain();
  wgain.gain.value = 0;
  src.connect(hp).connect(lp).connect(wgain).connect(ctx.destination);
  src.start();
}

// entra suave al 50%, se mantiene y baja a cero durante el descenso
export function startWind(hold = 5.2, fade = 3) {
  primeWind();
  if (!wctx || !wgain) return;
  if (wctx.state === 'suspended') wctx.resume().catch(() => {});
  const t = wctx.currentTime,
    g = wgain.gain;
  g.cancelScheduledValues(t);
  g.setValueAtTime(g.value, t);
  g.linearRampToValueAtTime(WIND_PEAK, t + 1);
  g.setValueAtTime(WIND_PEAK, t + Math.max(1, hold));
  g.linearRampToValueAtTime(0, t + Math.max(1, hold) + fade);
}

export function stopWind(fade = 0.4) {
  if (!wctx || !wgain) return;
  const t = wctx.currentTime,
    g = wgain.gain;
  g.cancelScheduledValues(t);
  g.setValueAtTime(g.value, t);
  g.linearRampToValueAtTime(0, t + Math.max(0.02, fade));
}
