// Banda sonora principal: arranca al pulsar "Empezar a…" en el menú principal,
// suena al 75% y se apaga con fundido al entrar al restaurante o al terminar.
// Mundo finito: Copos de Nieve → coposnieve2 → coposnieve3 → coposdenieve4 → vuelve a empezar.
// Mundo infinito: coposnieve2 → coposnieve3 → coposdenieve4 → coposdenieve5 → vuelve a empezar.
// El menú del juego permite pausar, reanudar, reiniciar y ajustar el volumen.

type TrackName = 'main' | 'second' | 'third' | 'fourth' | 'fifth';

const SRC: Record<TrackName, string> = {
  main: '/Copos%20de%20Nieve.mp3',
  second: '/coposnieve2.mp3',
  third: '/coposnieve3.mp3',
  fourth: '/coposdenieve4.mp3',
  fifth: '/coposdenieve5.mp3',
};
const FINITE_TRACKS: TrackName[] = ['main', 'second', 'third', 'fourth'];
const ENDLESS_TRACKS: TrackName[] = ['second', 'third', 'fourth', 'fifth'];
const DEFAULT_VOLUME = 0.75;
const END_FADE = 8; // segundos de fundido largo antes del final del tema
const STORAGE_KEY = 'rio:music';

let audio: HTMLAudioElement | null = null;
let master = DEFAULT_VOLUME;
let fadeStart = 0;
let fadeFrom = 0;
let fadeDur = 0;
let gestureArmed = false;
let playlist: TrackName[] = FINITE_TRACKS;
let track: TrackName = 'main';
let chainBlocked = false;
let warmers: Partial<Record<TrackName, HTMLAudioElement>> = {};

// el volumen elegido se recuerda solo en este dispositivo
try {
  const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null');
  if (saved && Number.isFinite(saved.volume))
    master = Math.max(0, Math.min(1, saved.volume));
} catch {}

function tick() {
  if (!audio) return;
  // al acabar un tema entra el siguiente de la lista (el último queda en bucle)
  if (!chainBlocked && audio.ended) {
    advanceTrack();
    return;
  }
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

// reproduce un tema concreto de la lista; solo con una única pista se repite sola
function playTrack(name: TrackName) {
  if (!audio) return;
  track = name;
  audio.src = SRC[name];
  audio.loop = playlist.length === 1;
  fadeDur = 0;
  audio.volume = master;
  audio.play().catch(() => {});
  warmNext();
}

// pasa al siguiente tema de la lista y, tras el último, vuelve al primero
function advanceTrack() {
  const i = playlist.indexOf(track);
  const next = playlist[(i + 1) % playlist.length];
  if (next) playTrack(next);
}

// controles del menú: saltar a la canción anterior o siguiente
export function nextSoundtrack() {
  if (!audio) return;
  const i = playlist.indexOf(track);
  playTrack(playlist[(i + 1) % playlist.length]);
}

export function prevSoundtrack() {
  if (!audio) return;
  const i = playlist.indexOf(track);
  playTrack(playlist[(i - 1 + playlist.length) % playlist.length]);
}

// deja descargándose el siguiente tema mientras suena el actual
function warmNext() {
  const i = playlist.indexOf(track);
  const next = playlist[(i + 1) % playlist.length];
  if (!next || next === track || warmers[next]) return;
  const warm = new Audio(SRC[next]);
  warm.preload = 'auto';
  warm.load();
  warmers[next] = warm;
}

// la lista arranca por su primer tema y encadena los demás al terminar
function startPlaylist(list: TrackName[], withGestureFallback: boolean) {
  chainBlocked = false;
  playlist = list;
  warmers = {};
  const first = list[0];
  if (!audio) {
    audio = new Audio(SRC[first]);
    audio.preload = 'auto';
    audio.volume = master;
    window.setInterval(tick, 100);
  } else {
    audio.src = SRC[first];
  }
  track = first;
  audio.loop = list.length === 1;
  fadeDur = 0;
  audio.volume = master;
  audio.play().catch(withGestureFallback ? armGesture : () => {});
  warmNext();
}

export function startSoundtrack() {
  startPlaylist(FINITE_TRACKS, false);
}

// mundo infinito: coposnieve2 primero y coposnieve3 después; sin gesto de
// botón, si el autoplay se bloquea espera al primer toque
export function startEndlessSoundtrack() {
  startPlaylist(ENDLESS_TRACKS, true);
}

// si el navegador bloquea el autoplay, la música arranca con el primer toque
function armGesture() {
  if (!audio || gestureArmed) return;
  gestureArmed = true;
  const resume = () => {
    window.removeEventListener('click', resume);
    window.removeEventListener('keydown', resume);
    gestureArmed = false;
    if (!audio || !audio.paused) return;
    audio.volume = master;
    audio.play().catch(() => armGesture());
  };
  window.addEventListener('click', resume);
  window.addEventListener('keydown', resume);
}

export function fadeOutSoundtrack(duration = 2.5) {
  // al llegar al restaurante no debe entrar la segunda canción
  chainBlocked = true;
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

// ——— controles del menú (pausa, cambio de canción, reinicio y volumen) ———
export function bindSoundtrackUi() {
  const toggle = document.getElementById('music-toggle') as HTMLButtonElement | null;
  const restart = document.getElementById('music-restart') as HTMLButtonElement | null;
  const prev = document.getElementById('music-prev') as HTMLButtonElement | null;
  const next = document.getElementById('music-next') as HTMLButtonElement | null;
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
  if (prev)
    prev.onclick = () => {
      prevSoundtrack();
      sync();
      prev.blur();
    };
  if (next)
    next.onclick = () => {
      nextSoundtrack();
      sync();
      next.blur();
    };
  if (audio) {
    audio.onplay = sync;
    audio.onpause = sync;
    audio.onended = sync;
  }
  sync();
}
