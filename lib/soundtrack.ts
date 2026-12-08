// Banda sonora principal: arranca al pulsar "Empezar a…" en el menú principal,
// suena al 75% y se apaga con fundido al entrar al restaurante o al terminar.
// El menú del juego permite pausar, reanudar, reiniciar y ajustar el volumen.

const SRC = '/Copos%20de%20Nieve.mp3';
const DEFAULT_VOLUME = 0.75;
const END_FADE = 8; // segundos de fundido largo antes del final del tema
const STORAGE_KEY = 'rio:music';

let audio: HTMLAudioElement | null = null;
let master = DEFAULT_VOLUME;
let fadeStart = 0;
let fadeFrom = 0;
let fadeDur = 0;

// el volumen elegido se recuerda solo en este dispositivo
try {
  const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null');
  if (saved && Number.isFinite(saved.volume))
    master = Math.max(0, Math.min(1, saved.volume));
} catch {}

function tick() {
  if (!audio) return;
  // fundido manual (entrada al restaurante)
  if (fadeDur > 0) {
    const k = 1 - (performance.now() - fadeStart) / fadeDur;
    if (k <= 0) {
      audio.pause();
      audio.volume = 0;
      fadeDur = 0;
    } else {
      audio.volume = fadeFrom * k;
    }
    return;
  }
  // fundido final natural: se apaga durante los últimos segundos del tema
  const d = audio.duration;
  if (!audio.paused && Number.isFinite(d)) {
    const remaining = d - audio.currentTime;
    audio.volume =
      remaining < END_FADE ? master * Math.max(0, remaining / END_FADE) : master;
  }
}

export function startSoundtrack() {
  if (!audio) {
    audio = new Audio(SRC);
    audio.loop = false;
    audio.preload = 'auto';
    audio.volume = master;
    window.setInterval(tick, 100);
  }
  fadeDur = 0;
  if (audio.paused) {
    audio.currentTime = 0;
    audio.volume = master;
    audio.play().catch(() => {});
  }
}

export function fadeOutSoundtrack(duration = 2.5) {
  if (!audio || audio.paused) return;
  fadeFrom = audio.volume;
  fadeStart = performance.now();
  fadeDur = Math.max(200, duration * 1000);
}

export function pauseSoundtrack() {
  if (!audio || audio.paused) return;
  try {
    audio.pause();
  } catch {}
}

export function resumeSoundtrack() {
  if (!audio) return;
  fadeDur = 0;
  if (audio.ended) audio.currentTime = 0;
  audio.volume = master;
  audio.play().catch(() => {});
}

export function restartSoundtrack() {
  if (!audio) return;
  fadeDur = 0;
  audio.currentTime = 0;
  audio.volume = master;
  audio.play().catch(() => {});
}

export function setSoundtrackVolume(v: number) {
  master = Math.max(0, Math.min(1, v));
  if (audio && !audio.paused && fadeDur === 0) audio.volume = master;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ volume: master }));
  } catch {}
}

// ——— controles del menú (pausa, reinicio y volumen) ———
export function bindSoundtrackUi() {
  const toggle = document.getElementById('music-toggle') as HTMLButtonElement | null;
  const restart = document.getElementById('music-restart') as HTMLButtonElement | null;
  const volume = document.getElementById('music-volume') as HTMLInputElement | null;
  const value = document.getElementById('music-vol-value');

  const sync = () => {
    if (toggle) toggle.textContent = !audio || audio.paused ? 'Reanudar música' : 'Pausar música';
  };

  if (volume) {
    volume.value = String(Math.round(master * 100));
    if (value) value.textContent = `${Math.round(master * 100)}%`;
    volume.oninput = () => {
      const pct = Number(volume.value);
      setSoundtrackVolume(pct / 100);
      if (value) value.textContent = `${pct}%`;
    };
  }
  if (toggle)
    toggle.onclick = () => {
      if (!audio || audio.paused) resumeSoundtrack();
      else pauseSoundtrack();
      sync();
      toggle.blur();
    };
  if (restart)
    restart.onclick = () => {
      restartSoundtrack();
      sync();
      restart.blur();
    };
  if (audio) {
    audio.onplay = sync;
    audio.onpause = sync;
    audio.onended = sync;
  }
  sync();
}
