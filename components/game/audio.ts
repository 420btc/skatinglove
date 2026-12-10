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
// capa continua de roce: bucle sacado del mismo audio de pasos
let glideBuf: AudioBuffer | null = null,
  glideSrc: AudioBufferSourceNode | null = null,
  glideHp: BiquadFilterNode | null = null,
  glideGain: GainNode | null = null,
  glideTarget = 0,
  glidePitch = 1,
  glideTone = 120;

// los pies tocan el hielo en stride = 5π/6 + kπ (ver la animación de patinaje)
const CONTACT = (5 * Math.PI) / 6,
  // algo más bajo que antes: ahora los pasos del modelo 3D van más espaciados
  // y cada golpe debe oírse sin tapar el roce continuo
  VOL = 0.165,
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

// bucle continuo de rayado sobre el hielo: ruido filtrado en la banda del roce,
// sintetizado para que suene a deslizamiento y no a pasos sobre la nieve
function buildGlideSound() {
  if (!ac) return;
  const sr = ac.sampleRate,
    dur = 3,
    n = Math.floor(sr * dur),
    fade = Math.floor(sr * 0.2),
    out = ac.createBuffer(2, n, sr);
  const coef = (f: number) => 1 - Math.exp((-2 * Math.PI * f) / sr);
  const aRumble = coef(320),
    aLow = coef(900),
    aMid = coef(2200),
    aHiss = coef(3800),
    aTop = coef(5200);
  for (let c = 0; c < 2; c++) {
    const raw = new Float32Array(n + fade);
    let rumble = 0,
      low = 0,
      mid = 0,
      hiss = 0,
      top = 0,
      crack = 0,
      drift = 0;
    const ph = c * 1.9;
    for (let i = 0; i < n + fade; i++) {
      const white = Math.random() * 2 - 1;
      // fuera los graves: el roce vive en medios y agudos
      rumble += (white - rumble) * aRumble;
      const x = white - rumble;
      low += (x - low) * aLow;
      mid += (x - mid) * aMid;
      hiss += (x - hiss) * aHiss;
      top += (x - top) * aTop;
      // cuerpo del rayado (900–2200 Hz), siseo fino y un resto de brillo
      const body = mid - low,
        air = hiss - mid,
        shine = x - top;
      // deriva lenta y chispas sueltas: textura de hielo, sin golpes de paso
      drift += (Math.random() * 2 - 1 - drift) * 0.00003;
      if (Math.random() < 0.00016) crack += Math.random() * 2 - 1;
      crack *= 0.994;
      const t = i / sr,
        mod = 1 + 0.12 * Math.sin(Math.PI * 2 * 0.8 * t + ph) + 0.06 * Math.sin(Math.PI * 2 * 2.6 * t + ph * 2);
      raw[i] = (body * 0.72 + air * 0.26 + shine * 0.08 + crack * 0.14) * mod * (1 + drift * 0.25);
    }
    const d = out.getChannelData(c);
    for (let i = 0; i < n; i++) d[i] = raw[i];
    // fundido cruzado del final con el inicio: bucle continuo sin chasquidos
    for (let j = 0; j < fade; j++) {
      const w = j / fade;
      d[j] = raw[n + j] * (1 - w) + raw[j] * w;
    }
  }
  // nivel uniforme para que la capa continua no destaque sobre los pasos
  const d0 = out.getChannelData(0);
  let sum = 0;
  for (let i = 0; i < n; i++) sum += d0[i] * d0[i];
  const rms = Math.sqrt(sum / n),
    norm = Math.min(2.5, Math.max(0.5, 0.11 / Math.max(rms, 0.001)));
  for (let c = 0; c < out.numberOfChannels; c++) {
    const d = out.getChannelData(c);
    for (let i = 0; i < n; i++) d[i] = Math.max(-1, Math.min(1, d[i] * norm));
  }
  glideBuf = out;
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
      buildGlideSound();
      // los efectos del skatepark se preparan ahora para que el primer grind
      // no genere el ruido en mitad de un frame
      ensureGrind();
      ensureRamp();
      ready = true;
      // el audio del truco Sentada se deja cargado desde el principio
      loadSitSound();
    })
    .catch(() => (ready = false));
}

function shot() {
  if (!ac || !buf || !onsets.length) return;
  const t0 = ac.currentTime + 0.005,
    idx = step % onsets.length,
    // entra casi en el golpe del sample (antes había 30 ms de colchón y se
    // notaba tarde respecto al apoyo de la cuchilla)
    start = Math.max(0, onsets[idx] - 0.012),
    dur = Math.min(PER_STEP, spacing * 0.8, buf.duration - start);
  step++;
  const src = ac.createBufferSource(),
    g = ac.createGain();
  src.buffer = buf;
  g.gain.setValueAtTime(0, t0);
  g.gain.linearRampToValueAtTime(VOL, t0 + 0.012); // entrada rápida, sin golpe
  g.gain.setValueAtTime(VOL, t0 + Math.max(0.05, dur - 0.18));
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

// paso disparado por el contacto real de una cuchilla (Alejandra 3D): el golpe
// suena justo cuando la bota apoya en el hielo, con la cadencia lenta del push
export function bladeStep() {
  if (ready) shot();
}

// ——— audio propio del truco Sentada ———
// se usa solo el tramo 6 s–11 s de sentada.mp3, sincronizado con el truco
let sitBuf: AudioBuffer | null = null,
  sitLoading = false,
  sitSrc: AudioBufferSourceNode | null = null,
  sitGain: GainNode | null = null;
const SIT_FROM = 6,
  SIT_LEN = 5,
  SIT_VOL = 0.5;

function loadSitSound() {
  if (!ac || sitBuf || sitLoading) return;
  sitLoading = true;
  const ctx = ac;
  fetch('/sentada.mp3')
    .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject()))
    .then((raw) => new Promise<AudioBuffer>((ok, no) => ctx.decodeAudioData(raw, ok, no)))
    .then((b) => {
      sitBuf = b;
      sitLoading = false;
    })
    .catch(() => {
      sitLoading = false;
    });
}

// arranca el tramo al empezar la sentada; si el archivo aún carga, se pide y
// quedará listo para la siguiente
export function startSitSound() {
  if (!ac) return;
  if (!sitBuf) {
    loadSitSound();
    return;
  }
  stopSitSound(0.06);
  const length = Math.max(0.3, Math.min(SIT_LEN, sitBuf.duration - SIT_FROM)),
    t = ac.currentTime + 0.01,
    src = ac.createBufferSource(),
    g = ac.createGain();
  src.buffer = sitBuf;
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(SIT_VOL, t + 0.08);
  g.gain.setValueAtTime(SIT_VOL, t + Math.max(0.1, length - 0.35));
  g.gain.linearRampToValueAtTime(0, t + length);
  src.connect(g).connect(ac.destination);
  src.start(t, SIT_FROM, length);
  sitSrc = src;
  sitGain = g;
  src.onended = () => {
    if (sitSrc === src) {
      sitSrc = null;
      sitGain = null;
    }
    try {
      g.disconnect();
    } catch {}
  };
}

// corta el audio con un fundido corto si el truco se interrumpe o termina
export function stopSitSound(fade = 0.22) {
  if (!ac || !sitSrc || !sitGain) return;
  const t = ac.currentTime,
    g = sitGain.gain,
    src = sitSrc;
  g.cancelScheduledValues(t);
  g.setValueAtTime(Math.max(0.0001, g.value), t);
  g.linearRampToValueAtTime(0, t + Math.max(0.05, fade));
  try {
    src.stop(t + Math.max(0.05, fade) + 0.02);
  } catch {}
  sitSrc = null;
  sitGain = null;
}

function ensureGlide() {
  if (!ac || !glideBuf || glideSrc) return;
  glideSrc = ac.createBufferSource();
  glideSrc.buffer = glideBuf;
  glideSrc.loop = true;
  glideHp = ac.createBiquadFilter();
  glideHp.type = 'highpass';
  glideHp.frequency.value = glideTone;
  glideHp.Q.value = 0.6;
  glideGain = ac.createGain();
  glideGain.gain.value = 0;
  glideSrc.connect(glideHp).connect(glideGain).connect(ac.destination);
  glideSrc.start();
}

// capa continua de roce: suena al deslizar con las dos cuchillas sin impulsarse
// (o con una sola en la espiral, con el tono más agudo y fino)
export function skateGlide(active: boolean, speed = 0, pitch = 1) {
  if (!ac || !ready) return;
  ensureGlide();
  if (!glideGain || !glideSrc) return;
  const rate = Math.max(0.9, Math.min(2, pitch));
  if (Math.abs(rate - glidePitch) > 0.005) {
    glidePitch = rate;
    const t = ac.currentTime;
    glideSrc.playbackRate.cancelScheduledValues(t);
    glideSrc.playbackRate.setValueAtTime(glideSrc.playbackRate.value, t);
    glideSrc.playbackRate.linearRampToValueAtTime(rate, t + 0.1);
  }
  // una sola cuchilla: se corta el cuerpo grave y queda el siseo agudo
  const tone = rate > 1.15 ? 820 : 120;
  if (glideHp && Math.abs(tone - glideTone) > 15) {
    glideTone = tone;
    const t = ac.currentTime,
      f = glideHp.frequency;
    f.cancelScheduledValues(t);
    f.setValueAtTime(f.value, t);
    f.linearRampToValueAtTime(tone, t + 0.12);
  }
  const target = active ? Math.min(0.075, 0.014 + speed * 0.0075) : 0;
  if (Math.abs(target - glideTarget) < 0.006) return;
  glideTarget = target;
  const t = ac.currentTime,
    g = glideGain.gain;
  g.cancelScheduledValues(t);
  g.setValueAtTime(g.value, t);
  // al pararse, fundido largo y progresivo para que el roce se apague solo
  g.linearRampToValueAtTime(target, t + (target > 0 ? 0.18 : 0.55));
}

export function stopGlide() {
  if (!ac || !glideGain) return;
  glideTarget = 0;
  const t = ac.currentTime,
    g = glideGain.gain;
  g.cancelScheduledValues(t);
  g.setValueAtTime(g.value, t);
  g.linearRampToValueAtTime(0, t + 0.15);
}

let impactNoise: AudioBuffer | null = null;

function ensureImpactNoise() {
  if (!ac || impactNoise) return;
  const sr = ac.sampleRate,
    b = ac.createBuffer(1, Math.floor(sr * 0.3), sr),
    d = b.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  impactNoise = b;
}

// golpe seco contra el hielo al caer de un truco aéreo: grave + crujido,
// con fuerza e intensidad escaladas según la caída
export function landImpact(strength = 0.6) {
  if (!ac || !ready) return;
  ensureImpactNoise();
  if (!impactNoise) return;
  const s = Math.max(0.25, Math.min(1, strength)),
    t = ac.currentTime + 0.005;
  // cuerpo grave del golpe
  const osc = ac.createOscillator(),
    og = ac.createGain();
  osc.type = 'sine';
  osc.frequency.setValueAtTime(130 + 30 * s, t);
  osc.frequency.exponentialRampToValueAtTime(48, t + 0.1);
  og.gain.setValueAtTime(0.0001, t);
  og.gain.exponentialRampToValueAtTime(0.095 + 0.105 * s, t + 0.008);
  og.gain.exponentialRampToValueAtTime(0.0001, t + 0.19);
  osc.connect(og).connect(ac.destination);
  osc.start(t);
  osc.stop(t + 0.22);
  // crujido de hielo y nieve al clavar las cuchillas
  const src = ac.createBufferSource(),
    bp = ac.createBiquadFilter(),
    ng = ac.createGain();
  src.buffer = impactNoise;
  bp.type = 'bandpass';
  bp.frequency.value = 1500 + 600 * s;
  bp.Q.value = 0.8;
  ng.gain.setValueAtTime(0.0001, t);
  ng.gain.exponentialRampToValueAtTime(0.055 + 0.08 * s, t + 0.012);
  ng.gain.exponentialRampToValueAtTime(0.0001, t + 0.14 + 0.1 * s);
  src.connect(bp).connect(ng).connect(ac.destination);
  src.start(t);
  src.stop(t + 0.32);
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

// ——— grind sobre la barandilla metálica ———
// Chirrido agudo + roce de metal filtrado + cuerpo grave, todo sintetizado:
// se afina con la velocidad y cambia algo según el estilo de grind.
let grindSrc: AudioBufferSourceNode | null = null,
  grindGain: GainNode | null = null,
  grindScreech: OscillatorNode | null = null,
  grindFilter: BiquadFilterNode | null = null,
  grindBody: OscillatorNode | null = null,
  grindTarget = 0,
  grindToneNow = 0;

function ensureGrind() {
  if (!ac || grindSrc) return;
  const sr = ac.sampleRate,
    n = Math.floor(sr * 2),
    buf = ac.createBuffer(1, n, sr),
    d = buf.getChannelData(0);
  for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
  grindSrc = ac.createBufferSource();
  grindSrc.buffer = buf;
  grindSrc.loop = true;
  const hp = ac.createBiquadFilter();
  hp.type = 'highpass';
  hp.frequency.value = 900;
  const bp = ac.createBiquadFilter();
  bp.type = 'bandpass';
  bp.frequency.value = 3100;
  bp.Q.value = 1.5;
  const noiseGain = ac.createGain();
  noiseGain.gain.value = 0.4;
  grindSrc.connect(hp).connect(bp).connect(noiseGain);

  // chirrido del acero: sierra muy resonante con vibrato
  grindScreech = ac.createOscillator();
  grindScreech.type = 'sawtooth';
  grindScreech.frequency.value = 1850;
  grindFilter = ac.createBiquadFilter();
  grindFilter.type = 'bandpass';
  grindFilter.frequency.value = 1850;
  grindFilter.Q.value = 7;
  const sg = ac.createGain();
  sg.gain.value = 0.13;
  grindScreech.connect(grindFilter).connect(sg);

  const vib = ac.createOscillator();
  vib.frequency.value = 8.3;
  const vibG = ac.createGain();
  vibG.gain.value = 55;
  vib.connect(vibG).connect(grindScreech.frequency);

  const trem = ac.createOscillator();
  trem.frequency.value = 10.7;
  const tremG = ac.createGain();
  tremG.gain.value = 0.045;
  trem.connect(tremG).connect(sg.gain);

  grindBody = ac.createOscillator();
  grindBody.type = 'triangle';
  grindBody.frequency.value = 145;
  const bg = ac.createGain();
  bg.gain.value = 0.065;
  grindBody.connect(bg);

  grindGain = ac.createGain();
  grindGain.gain.value = 0;
  noiseGain.connect(grindGain);
  sg.connect(grindGain);
  bg.connect(grindGain);
  grindGain.connect(ac.destination);

  grindSrc.start();
  grindScreech.start();
  grindBody.start();
  vib.start();
  trem.start();
}

// se llama cada frame mientras se grinda
export function grindSound(active: boolean, speed = 0, style = 0) {
  if (!ac) return;
  ensureGrind();
  if (!grindGain || !grindScreech) return;
  const t = ac.currentTime,
    target = active
      ? Math.min(0.11, 0.03 + speed * 0.0078) * (style === 2 ? 0.9 : style === 1 ? 0.84 : 1)
      : 0;
  if (Math.abs(target - grindTarget) > 0.003) {
    grindTarget = target;
    const g = grindGain.gain;
    g.cancelScheduledValues(t);
    g.setValueAtTime(g.value, t);
    g.linearRampToValueAtTime(target, t + (target > 0 ? 0.12 : 0.32));
  }
  if (active) {
    const tone =
      1620 + Math.min(820, speed * 95) + (style === 1 ? 120 : style === 2 ? -50 : 0);
    if (Math.abs(tone - grindToneNow) > 12) {
      grindToneNow = tone;
      const f = grindScreech.frequency;
      f.cancelScheduledValues(t);
      f.setValueAtTime(f.value, t);
      f.linearRampToValueAtTime(tone, t + 0.22);
      if (grindFilter) {
        const bf = grindFilter.frequency;
        bf.cancelScheduledValues(t);
        bf.setValueAtTime(bf.value, t);
        bf.linearRampToValueAtTime(tone, t + 0.22);
      }
    }
  }
}

// golpe metálico corto al engancharse o soltarse de la barra
export function grindHit(strength = 1) {
  if (!ac) return;
  const s = Math.max(0.25, Math.min(1, strength)),
    t = ac.currentTime + 0.004;
  const osc = ac.createOscillator(),
    g = ac.createGain();
  osc.type = 'square';
  osc.frequency.setValueAtTime(1350, t);
  osc.frequency.exponentialRampToValueAtTime(380, t + 0.07);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(0.045 * s, t + 0.005);
  g.gain.exponentialRampToValueAtTime(0.0001, t + 0.13);
  osc.connect(g).connect(ac.destination);
  osc.start(t);
  osc.stop(t + 0.15);
  ensureImpactNoise();
  if (!impactNoise) return;
  const src = ac.createBufferSource(),
    bp = ac.createBiquadFilter(),
    ng = ac.createGain();
  src.buffer = impactNoise;
  bp.type = 'bandpass';
  bp.frequency.value = 4300;
  bp.Q.value = 1.5;
  ng.gain.setValueAtTime(0.0001, t);
  ng.gain.exponentialRampToValueAtTime(0.03 * s, t + 0.004);
  ng.gain.exponentialRampToValueAtTime(0.0001, t + 0.075);
  src.connect(bp).connect(ng).connect(ac.destination);
  src.start(t);
  src.stop(t + 0.11);
}

export function stopGrind() {
  if (!ac || !grindGain) return;
  grindTarget = 0;
  const t = ac.currentTime,
    g = grindGain.gain;
  g.cancelScheduledValues(t);
  g.setValueAtTime(g.value, t);
  g.linearRampToValueAtTime(0, t + 0.1);
}

// ——— subida por la rampa de madera ———
// Ruido marrón filtrado (tabla hueca) + cuerpo grave + crujidos sueltos,
// con el filtro abriéndose a medida que se sube la curva.
let rampSrc: AudioBufferSourceNode | null = null,
  rampGain: GainNode | null = null,
  rampFilter: BiquadFilterNode | null = null,
  rampBody: OscillatorNode | null = null,
  rampTarget = 0,
  rampNextCreak = 0;

function ensureRamp() {
  if (!ac || rampSrc) return;
  const sr = ac.sampleRate,
    n = Math.floor(sr * 2.5),
    buf = ac.createBuffer(1, n, sr),
    d = buf.getChannelData(0);
  let last = 0;
  for (let i = 0; i < n; i++) {
    last = (last + 0.035 * (Math.random() * 2 - 1)) / 1.03;
    d[i] = last * 3.2;
  }
  rampSrc = ac.createBufferSource();
  rampSrc.buffer = buf;
  rampSrc.loop = true;
  rampFilter = ac.createBiquadFilter();
  rampFilter.type = 'lowpass';
  rampFilter.frequency.value = 620;
  rampFilter.Q.value = 1.15;
  rampGain = ac.createGain();
  rampGain.gain.value = 0;
  rampSrc.connect(rampFilter).connect(rampGain).connect(ac.destination);
  rampSrc.start();

  rampBody = ac.createOscillator();
  rampBody.type = 'sine';
  rampBody.frequency.value = 92;
  const bg = ac.createGain();
  bg.gain.value = 0.055;
  rampBody.connect(bg).connect(rampGain);
  rampBody.start();
}

function creak() {
  if (!ac) return;
  const t = ac.currentTime + 0.005,
    f = 240 + Math.random() * 260,
    osc = ac.createOscillator(),
    bp = ac.createBiquadFilter(),
    g = ac.createGain();
  osc.type = 'sawtooth';
  osc.frequency.setValueAtTime(f, t);
  osc.frequency.linearRampToValueAtTime(f * 0.72, t + 0.09);
  bp.type = 'bandpass';
  bp.frequency.value = f * 1.6;
  bp.Q.value = 3;
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(0.016 + Math.random() * 0.018, t + 0.008);
  g.gain.exponentialRampToValueAtTime(0.0001, t + 0.12);
  osc.connect(bp).connect(g).connect(ac.destination);
  osc.start(t);
  osc.stop(t + 0.14);
}

// se llama cada frame mientras se sube el quarter
export function rampSound(active: boolean, speed = 0, u = 0) {
  if (!ac) return;
  ensureRamp();
  if (!rampGain || !rampFilter || !rampBody) return;
  const t = ac.currentTime,
    target = active
      ? Math.min(0.11, 0.03 + speed * 0.011) * (0.55 + 0.45 * Math.min(1, u))
      : 0;
  if (Math.abs(target - rampTarget) > 0.004) {
    rampTarget = target;
    const g = rampGain.gain;
    g.cancelScheduledValues(t);
    g.setValueAtTime(g.value, t);
    g.linearRampToValueAtTime(target, t + (target > 0 ? 0.1 : 0.3));
  }
  if (active) {
    const f = 400 + Math.min(760, speed * 120) + Math.min(1, u) * 260;
    rampFilter.frequency.cancelScheduledValues(t);
    rampFilter.frequency.setValueAtTime(rampFilter.frequency.value, t);
    rampFilter.frequency.linearRampToValueAtTime(f, t + 0.2);
    rampBody.frequency.cancelScheduledValues(t);
    rampBody.frequency.setValueAtTime(rampBody.frequency.value, t);
    rampBody.frequency.linearRampToValueAtTime(80 + u * 45, t + 0.2);
    if (t > rampNextCreak) {
      rampNextCreak = t + 0.16 + Math.random() * 0.45;
      creak();
    }
  }
}

// golpe de tabla al entrar en la rampa o al saltar desde el labio
export function rampHit(strength = 1) {
  if (!ac) return;
  const s = Math.max(0.25, Math.min(1, strength)),
    t = ac.currentTime + 0.004;
  const osc = ac.createOscillator(),
    g = ac.createGain();
  osc.type = 'sine';
  osc.frequency.setValueAtTime(105, t);
  osc.frequency.exponentialRampToValueAtTime(50, t + 0.12);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(0.085 * s, t + 0.006);
  g.gain.exponentialRampToValueAtTime(0.0001, t + 0.2);
  osc.connect(g).connect(ac.destination);
  osc.start(t);
  osc.stop(t + 0.22);
  ensureImpactNoise();
  if (!impactNoise) return;
  const src = ac.createBufferSource(),
    lp = ac.createBiquadFilter(),
    ng = ac.createGain();
  src.buffer = impactNoise;
  lp.type = 'lowpass';
  lp.frequency.value = 520;
  lp.Q.value = 0.8;
  ng.gain.setValueAtTime(0.0001, t);
  ng.gain.exponentialRampToValueAtTime(0.045 * s, t + 0.008);
  ng.gain.exponentialRampToValueAtTime(0.0001, t + 0.16);
  src.connect(lp).connect(ng).connect(ac.destination);
  src.start(t);
  src.stop(t + 0.2);
}

export function stopRamp() {
  if (!ac || !rampGain) return;
  rampTarget = 0;
  const t = ac.currentTime,
    g = rampGain.gain;
  g.cancelScheduledValues(t);
  g.setValueAtTime(g.value, t);
  g.linearRampToValueAtTime(0, t + 0.1);
}
