'use client';

// Cliente multijugador del mundo infinito.
// Gestiona la conexión WebSocket, la reconexión con token y el estado de la sala.
import { useSyncExternalStore } from 'react';

export type MpPlayerInfo = {
  id: string;
  name: string;
  color: string;
  host: boolean;
  online: boolean;
};

export type MpRoomInfo = {
  code: string;
  name: string;
  maxPlayers: number;
  hostId: string | null;
};

export type MpStatus = 'offline' | 'connecting' | 'reconnecting' | 'joined' | 'error';

export type MpSnapshot = {
  status: MpStatus;
  error: string | null;
  room: MpRoomInfo | null;
  selfId: string | null;
  players: MpPlayerInfo[];
  latency: number;
  serverUrl: string;
  name: string;
};

export type MpLocalState = {
  x: number;
  y: number;
  z: number;
  h: number;
  sp: number;
  a: number;
  g: number;
  r: number;
};

export type MpSpawn = { x: number; z: number; h: number };

type Intent =
  | { kind: 'create'; roomName: string; password: string; maxPlayers: number }
  | { kind: 'join'; code: string; password: string };

type Session = { code: string; password: string; token: string; name: string };

const NAME_KEY = 'c-a-mp-name';
const SERVER_KEY = 'c-a-mp-server';
const SESSION_KEY = 'c-a-mp-session';
const STATE_INTERVAL = 60; // ~16 Hz
const HEARTBEAT_MS = 15000;
const PONG_TIMEOUT = 45000;
const MAX_RECONNECT = 24;

const ERROR_TEXT: Record<string, string> = {
  bad_password: 'Contraseña incorrecta.',
  not_found: 'Esa sala no existe o ha caducado.',
  room_full: 'La sala está llena.',
  server_full: 'El servidor ha alcanzado su límite de salas. Inténtalo más tarde.',
  invalid_password: 'La contraseña debe tener entre 4 y 32 caracteres.',
  already_in_room: 'Ya estás dentro de una sala.',
  rate_limited: 'Demasiados intentos seguidos. Espera un momento.',
  bad_message: 'El servidor rechazó un mensaje no válido.',
  not_in_room: 'No estás dentro de una sala.',
  network: 'No se puede conectar con el servidor multijugador.',
};

function read(key: string) {
  try {
    return typeof window === 'undefined' ? null : window.localStorage.getItem(key);
  } catch {
    return null;
  }
}
function write(key: string, value: string) {
  try {
    if (typeof window !== 'undefined') window.localStorage.setItem(key, value);
  } catch {}
}
function readSession(): Session | null {
  try {
    if (typeof window === 'undefined') return null;
    const raw = window.sessionStorage.getItem(SESSION_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}
function writeSession(session: Session | null) {
  try {
    if (typeof window === 'undefined') return;
    if (session) window.sessionStorage.setItem(SESSION_KEY, JSON.stringify(session));
    else window.sessionStorage.removeItem(SESSION_KEY);
  } catch {}
}

export function normalizeServerUrl(input: string) {
  let value = String(input || '').trim();
  if (!value) return '';
  if (/^http:\/\//i.test(value)) value = `ws://${value.slice(7)}`;
  else if (/^https:\/\//i.test(value)) value = `wss://${value.slice(8)}`;
  else if (!/^wss?:\/\//i.test(value)) value = `ws://${value}`;
  return value.replace(/\/+$/, '');
}

function defaultServerUrl() {
  const env = typeof process !== 'undefined' ? process.env.NEXT_PUBLIC_MULTIPLAYER_URL : '';
  if (env) return normalizeServerUrl(env);
  if (typeof window === 'undefined') return '';
  const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  const host = window.location.hostname || 'localhost';
  return `${proto}//${host}:8787`;
}

function initialName() {
  const stored = read(NAME_KEY);
  return (stored && stored.trim()) || 'Patinador';
}

let playerName = initialName();
let current: MpSnapshot = {
  status: 'offline',
  error: null,
  room: null,
  selfId: null,
  players: [],
  latency: 0,
  serverUrl: read(SERVER_KEY) || (typeof window !== 'undefined' ? defaultServerUrl() : ''),
  name: playerName,
};

const listeners = new Set<() => void>();
function patch(next: Partial<MpSnapshot>) {
  current = { ...current, ...next };
  for (const fn of listeners) {
    try {
      fn();
    } catch {}
  }
}
function subscribe(fn: () => void) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}
function getSnapshot() {
  return current;
}

// ——— suscriptores del juego (avatares, spawn y estado) ———
type PlayersHandler = (players: MpPlayerInfo[], selfId: string | null) => void;
type StatesHandler = (list: [string, any][]) => void;
type SpawnHandler = (spawn: MpSpawn) => void;
type JoinedHandler = () => void;
const playersHandlers = new Set<PlayersHandler>();
const statesHandlers = new Set<StatesHandler>();
const spawnHandlers = new Set<SpawnHandler>();
const joinedHandlers = new Set<JoinedHandler>();
function emitPlayers() {
  for (const fn of playersHandlers) {
    try {
      fn(current.players, current.selfId);
    } catch {}
  }
}
function emitStates(list: [string, any][]) {
  for (const fn of statesHandlers) {
    try {
      fn(list);
    } catch {}
  }
}
function emitSpawn(spawn: MpSpawn | null) {
  if (!spawn || !Number.isFinite(spawn.x) || !Number.isFinite(spawn.z)) return;
  for (const fn of spawnHandlers) {
    try {
      fn(spawn);
    } catch {}
  }
}

// ——— estado interno de conexión ———
let socket: WebSocket | null = null;
let intent: Intent | null = null;
let session: Session | null = readSession();
let reconnectTimer: number | null = null;
let heartbeatTimer: number | null = null;
let attempts = 0;
let manualClose = false;
let lastPong = 0;
let lastStateAt = 0;
let networkBound = false;

function rawSend(obj: any) {
  const ws = socket;
  if (!ws || ws.readyState !== WebSocket.OPEN) return false;
  try {
    ws.send(JSON.stringify(obj));
    return true;
  } catch {
    return false;
  }
}

function stopHeartbeat() {
  if (heartbeatTimer !== null) {
    window.clearInterval(heartbeatTimer);
    heartbeatTimer = null;
  }
}

function startHeartbeat() {
  stopHeartbeat();
  lastPong = Date.now();
  heartbeatTimer = window.setInterval(() => {
    if (!socket || socket.readyState !== WebSocket.OPEN) return;
    rawSend({ t: 'ping', ts: Date.now() });
    if (Date.now() - lastPong > PONG_TIMEOUT) {
      try {
        socket.close();
      } catch {}
    }
  }, HEARTBEAT_MS);
}

function clearReconnect() {
  if (reconnectTimer !== null) {
    window.clearTimeout(reconnectTimer);
    reconnectTimer = null;
  }
}

function bindNetwork() {
  if (networkBound || typeof window === 'undefined') return;
  networkBound = true;
  window.addEventListener('online', () => {
    if ((session || intent) && (!socket || socket.readyState > WebSocket.OPEN)) openSocket();
  });
  window.addEventListener('offline', () => {
    try {
      socket?.close();
    } catch {}
  });
}

function scheduleReconnect() {
  clearReconnect();
  attempts++;
  const limit = intent ? 6 : MAX_RECONNECT;
  if (attempts > limit) {
    session = null;
    writeSession(null);
    intent = null;
    patch({
      status: 'error',
      error: ERROR_TEXT.network,
      room: null,
      players: [],
      selfId: null,
    });
    emitPlayers();
    emitStates([]);
    return;
  }
  patch({ status: 'reconnecting', error: null });
  const delay =
    Math.min(9000, 700 * Math.pow(2, Math.min(attempts - 1, 4))) * (0.85 + Math.random() * 0.3);
  reconnectTimer = window.setTimeout(() => {
    reconnectTimer = null;
    openSocket();
  }, delay);
}

function resetTo(error: string | null, status: MpStatus = error ? 'error' : 'offline') {
  clearReconnect();
  stopHeartbeat();
  session = null;
  writeSession(null);
  intent = null;
  manualClose = true;
  const ws = socket;
  socket = null;
  if (ws) {
    try {
      ws.close();
    } catch {}
  }
  patch({ status, error, room: null, players: [], selfId: null, latency: 0 });
  emitPlayers();
  emitStates([]);
}

function sendHandshake() {
  if (session) {
    rawSend({
      t: 'join',
      code: session.code,
      password: session.password,
      token: session.token,
      name: playerName,
    });
    return;
  }
  if (!intent) return;
  if (intent.kind === 'create') {
    rawSend({
      t: 'create',
      name: playerName,
      roomName: intent.roomName,
      password: intent.password,
      maxPlayers: intent.maxPlayers,
    });
  } else {
    rawSend({
      t: 'join',
      code: intent.code,
      password: intent.password,
      name: playerName,
    });
  }
}

function openSocket() {
  if (typeof window === 'undefined') return;
  if (socket && (socket.readyState === WebSocket.OPEN || socket.readyState === WebSocket.CONNECTING)) {
    return;
  }
  clearReconnect();
  bindNetwork();
  const url = current.serverUrl || defaultServerUrl();
  if (!url) {
    patch({ status: 'error', error: 'Configura la dirección del servidor.' });
    return;
  }
  let ws: WebSocket;
  try {
    ws = new WebSocket(url);
  } catch {
    patch({ status: 'error', error: ERROR_TEXT.network });
    return;
  }
  socket = ws;
  manualClose = false;
  patch({ status: session ? 'reconnecting' : 'connecting', error: null });
  ws.onopen = () => {
    lastPong = Date.now();
    startHeartbeat();
    sendHandshake();
  };
  ws.onmessage = (event) => {
    if (typeof event.data === 'string') handleMessage(event.data);
  };
  ws.onerror = () => {};
  ws.onclose = () => {
    // un socket antiguo (ya reemplazado o cerrado a propósito) no debe reconectar
    if (socket !== ws) return;
    socket = null;
    stopHeartbeat();
    if (manualClose) {
      manualClose = false;
      return;
    }
    if (session || intent) scheduleReconnect();
    else patch({ status: 'offline', error: null });
  };
}

function removeSelfFromRoom(message: string) {
  resetTo(message);
}

function handleServerError(code: string, serverMessage?: string) {
  const text = ERROR_TEXT[code] || serverMessage || 'Error del servidor multijugador.';
  if (current.status === 'joined') {
    // errores no fatales dentro de la sala
    patch({ error: text });
    return;
  }
  if (session || intent) {
    patch({ status: 'error', error: text });
    resetTo(text);
    return;
  }
  patch({ status: 'error', error: text });
}

function handleMessage(raw: string) {
  let msg: any;
  try {
    msg = JSON.parse(raw);
  } catch {
    return;
  }
  if (!msg || typeof msg.t !== 'string') return;

  switch (msg.t) {
    case 'joined': {
      const room = msg.room as MpRoomInfo;
      if (!room || typeof room.code !== 'string') return;
      const password = intent?.password ?? session?.password ?? '';
      session = { code: room.code, password, token: String(msg.token || ''), name: playerName };
      writeSession(session);
      intent = null;
      attempts = 0;
      patch({
        status: 'joined',
        error: null,
        room,
        selfId: msg.selfId || null,
        players: Array.isArray(msg.players) ? msg.players : [],
      });
      emitPlayers();
      if (Array.isArray(msg.snapshot) && msg.snapshot.length) emitStates(msg.snapshot);
      emitSpawn(msg.spawn || null);
      for (const fn of joinedHandlers) {
        try {
          fn();
        } catch {}
      }
      break;
    }
    case 'room': {
      if (!msg.room) return;
      const players: MpPlayerInfo[] = Array.isArray(msg.players) ? msg.players : [];
      if (
        current.status === 'joined' &&
        current.selfId &&
        !players.some((p) => p.id === current.selfId)
      ) {
        removeSelfFromRoom('Te han sacado de la sala.');
        return;
      }
      patch({ room: msg.room, players });
      emitPlayers();
      break;
    }
    case 'states': {
      if (Array.isArray(msg.list)) emitStates(msg.list);
      break;
    }
    case 'pong': {
      lastPong = Date.now();
      if (typeof msg.ts === 'number') patch({ latency: Math.max(0, Date.now() - msg.ts) });
      break;
    }
    case 'error': {
      handleServerError(String(msg.code || ''), msg.message);
      break;
    }
    case 'left': {
      resetTo(null);
      break;
    }
  }
}

// ——— acciones públicas ———
function startIntent(next: Intent) {
  if (typeof window === 'undefined') return;
  if (current.status === 'joined') return;
  manualClose = false;
  // una sala nueva invalida cualquier sesión anterior guardada en la pestaña
  session = null;
  writeSession(null);
  intent = next;
  attempts = 0;
  if (socket && socket.readyState === WebSocket.OPEN) sendHandshake();
  else openSocket();
}

function createRoom(options: {
  roomName?: string;
  password: string;
  maxPlayers?: number;
  name?: string;
}) {
  if (options.name) setName(options.name);
  const password = String(options.password || '');
  if (password.length < 4 || password.length > 32) {
    patch({ status: 'error', error: 'La contraseña debe tener entre 4 y 32 caracteres.' });
    return;
  }
  startIntent({
    kind: 'create',
    roomName: String(options.roomName || '').slice(0, 24),
    password,
    maxPlayers: Math.max(2, Math.min(12, Math.round(Number(options.maxPlayers) || 8))),
  });
}

function joinRoom(options: { code: string; password: string; name?: string }) {
  if (options.name) setName(options.name);
  const code = String(options.code || '')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '');
  if (code.length !== 6) {
    patch({ status: 'error', error: 'El código de sala tiene 6 caracteres.' });
    return;
  }
  const password = String(options.password || '');
  if (!password) {
    patch({ status: 'error', error: 'Escribe la contraseña de la sala.' });
    return;
  }
  startIntent({ kind: 'join', code, password });
}

function leave() {
  if (session || current.status === 'joined') rawSend({ t: 'leave' });
  resetTo(null);
}

function setName(name: string) {
  const clean = String(name || '').replace(/\s+/g, ' ').trim().slice(0, 16) || 'Patinador';
  playerName = clean;
  write(NAME_KEY, clean);
  patch({ name: clean });
}

function setServer(url: string) {
  const value = normalizeServerUrl(url);
  if (!value) return;
  write(SERVER_KEY, value);
  patch({ serverUrl: value });
}

function publishState(state: MpLocalState, force = false) {
  if (current.status !== 'joined') return;
  const ws = socket;
  if (!ws || ws.readyState !== WebSocket.OPEN) return;
  const t = typeof performance !== 'undefined' ? performance.now() : Date.now();
  if (!force && t - lastStateAt < STATE_INTERVAL) return;
  lastStateAt = t;
  try {
    ws.send(JSON.stringify({ t: 'state', s: state }));
  } catch {}
}

export function useMultiplayer() {
  return useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
}

export const mp = {
  createRoom,
  joinRoom,
  leave,
  setName,
  setServer,
  publishState,
  getServerUrl: () => current.serverUrl || defaultServerUrl(),
  getSnapshot,
  subscribe,
  onPlayers(fn: PlayersHandler) {
    playersHandlers.add(fn);
    return () => playersHandlers.delete(fn);
  },
  onStates(fn: StatesHandler) {
    statesHandlers.add(fn);
    return () => statesHandlers.delete(fn);
  },
  onSpawn(fn: SpawnHandler) {
    spawnHandlers.add(fn);
    return () => spawnHandlers.delete(fn);
  },
  onSelfJoined(fn: JoinedHandler) {
    joinedHandlers.add(fn);
    return () => joinedHandlers.delete(fn);
  },
};
