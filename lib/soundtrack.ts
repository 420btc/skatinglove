// Banda sonora principal: arranca al pulsar "Empezar a…" en el menú principal,
// suena al 75% y se apaga con fundido al entrar al restaurante o al terminar.

const SRC = '/Copos%20de%20Nieve.mp3';
const VOLUME = 0.75;
const END_FADE = 8; // segundos de fundido largo antes del final del tema

let audio: HTMLAudioElement | null = null;
let fadeStart = 0;
let fadeFrom = 0;
let fadeDur = 0;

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
      remaining < END_FADE ? VOLUME * Math.max(0, remaining / END_FADE) : VOLUME;
  }
}

export function startSoundtrack() {
  if (!audio) {
    audio = new Audio(SRC);
    audio.loop = false;
    audio.preload = 'auto';
    audio.volume = VOLUME;
    window.setInterval(tick, 100);
  }
  fadeDur = 0;
  if (audio.paused) {
    audio.currentTime = 0;
    audio.volume = VOLUME;
    audio.play().catch(() => {});
  }
}

export function fadeOutSoundtrack(duration = 2.5) {
  if (!audio || audio.paused) return;
  fadeFrom = audio.volume;
  fadeStart = performance.now();
  fadeDur = Math.max(200, duration * 1000);
}
