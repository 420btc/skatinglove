'use client';

// Multijugador P2P del mundo infinito.
// WebRTC directo entre navegadores con PeerJS (CDN) solo como broker de
// señalización. El anfitrión hace de "listen server": valida el handshake,
// guarda las plazas y difunde el estado de todos a ~30 Hz. Los invitados solo
// envían su propio estado. Sin servidor de juego, sin base de datos.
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

export type MpChatMessage = {
  id: string;
  name: string;
  text: string;
  at: number;
  self?: boolean;
};

export type MpSnapshot = {
  status: MpStatus;
  error: string | null;
  room: MpRoomInfo | null;
  selfId: string | null;
  players: MpPlayerInfo[];
  latency: number;
  name: string;
  chat: MpChatMessage[];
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
  // pareja de la mano (id del otro jugador) y tiempo de giros para soltarse
  l?: string;
  c?: number;
  // trineo: 0 sin montar, 1 montando, 2 deslizándose, 3 bajándose
  sl?: number;
  // trineo compartido: 1 conductor con pasajero, 2 pasajero sentado
  sd?: number;
  // clip/truco exacto en curso (pose_spagat, spin_sit, grind_one_leg…)
  tk?: string;
  // giro del mortal en radianes (voltereta completa)
  f?: number;
};

export type MpSpawn = { x: number; z: number; h: number };

type Role = 'host' | 'guest';

type Guest = {
  slot: number; // 2..4
  id: string; // p2..p4
  sid: string;
  name: string;
  color: string;
  online: boolean;
  conn: any;
  state: MpLocalState | null;
  latency: number;
  lastSeen: number;
  reserveTimer: number | null;
  msgCount: number;
  msgStamp: number;
  lastChat: number;
};

const NAME_KEY = 'c-a-mp-name';
const SID_KEY = 'c-a-mp-sid';
const MAX_PLAYERS = 4;
// ——— Plaza: siempre online ———
// Canales fijos con nombre y contraseña conocidos. El primero que entra crea
// el canal (hace de anfitrión) y el resto se une; si un canal está lleno se
// prueba el siguiente. Así no hay que escribir nada para patinar en la Plaza.
export const PLAZA_PASSWORD = 'plaza-de-hielo';
const PLAZA_BUCKETS = 6;
const PLAZA_TIMEOUT = 16000;
const STATE_INTERVAL = 33; // ~30 Hz
const HOST_SYNC_INTERVAL = 200; // resincronización completa a 5 Hz
const PING_INTERVAL = 1100;
const PING_TIMEOUT = 16000;
const RESERVE_MS = 60000;
const HELLO_TIMEOUT = 12000;
const MAX_RECONNECT = 14;
const CHAT_INTERVAL = 1000;
const CHAT_MAX = 140;
const SLOT_COLORS = ['#9fe3ff', '#8dffc0', '#c7a6ff', '#ffd79f'];
const PEER_CDN = [
  'https://unpkg.com/peerjs@1.5.4/dist/peerjs.min.js',
  'https://cdn.jsdelivr.net/npm/peerjs@1.5.4/dist/peerjs.min.js',
];

// ——— servidores ICE: STUN + TURN ———
// Sin TURN, dos móviles en datos (NAT simétrico) no consiguen conectarse.
// Se usan los TURN gratuitos de OpenRelay por defecto y se permite
// sobrescribirlos con variables NEXT_PUBLIC_TURN_* para producción propia.
// Acceso directo a process.env para que Next.js las reemplace en build time.
const ENV_TURN_URL = process.env.NEXT_PUBLIC_TURN_URL || '';
const ENV_TURN_USERNAME = process.env.NEXT_PUBLIC_TURN_USERNAME || '';
const ENV_TURN_CREDENTIAL = process.env.NEXT_PUBLIC_TURN_CREDENTIAL || '';
const ENV_PEER_HOST = process.env.NEXT_PUBLIC_PEER_HOST || '';
const ENV_PEER_PORT = process.env.NEXT_PUBLIC_PEER_PORT || '';
const ENV_PEER_PATH = process.env.NEXT_PUBLIC_PEER_PATH || '';

function buildIceServers() {
  const servers: any[] = [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
    { urls: 'stun:stun2.l.google.com:19302' },
    { urls: 'stun:stun3.l.google.com:19302' },
    { urls: 'stun:stun4.l.google.com:19302' },
  ];
  // TURN propio configurado por variables de entorno (prioridad alta)
  if (ENV_TURN_URL) {
    const turnEntry: any = { urls: ENV_TURN_URL.split(',').map((s) => s.trim()).filter(Boolean) };
    if (ENV_TURN_USERNAME) turnEntry.username = ENV_TURN_USERNAME;
    if (ENV_TURN_CREDENTIAL) turnEntry.credential = ENV_TURN_CREDENTIAL;
    servers.unshift(turnEntry);
  }
  // TURN gratuitos de OpenRelay (retransmisión cuando el P2P directo falla)
  servers.push({
    urls: [
      'turn:openrelay.metered.ca:80',
      'turn:openrelay.metered.ca:443',
      'turn:openrelay.metered.ca:443?transport=tcp',
    ],
    username: 'openrelayproject',
    credential: 'openrelayproject',
  });
  return servers;
}

const PEER_OPTIONS: any = {
  debug: 0,
  config: {
    iceServers: buildIceServers(),
  },
};
// broker de señalización propio (opcional): si se define, se usa en vez del cloud público
if (ENV_PEER_HOST) {
  PEER_OPTIONS.host = ENV_PEER_HOST;
  if (ENV_PEER_PORT) PEER_OPTIONS.port = Number(ENV_PEER_PORT);
  if (ENV_PEER_PATH) PEER_OPTIONS.path = ENV_PEER_PATH;
  PEER_OPTIONS.secure = true;
}

const ERROR_TEXT: Record<string, string> = {
  not_found: 'No se encontró la sala. Revisa el nombre y la contraseña.',
  bad_password: 'La contraseña no coincide con la de la sala.',
  bad_room: 'Esa conexión no pertenece a esta sala.',
  room_full: 'La sala está completa (máximo 4 patinadores).',
  room_exists: 'Ya hay una sala abierta con ese nombre y contraseña.',
  kicked: 'El anfitrión te ha expulsado de la sala.',
  closed: 'El anfitrión cerró la sala.',
  browser: 'Tu navegador no soporta WebRTC.',
  broker: 'No se pudo conectar con el servicio de emparejamiento PeerJS.',
  peerjs: 'No se pudo cargar PeerJS desde el CDN.',
  timeout: 'La sala no respondió. Inténtalo de nuevo.',
  network: 'Se perdió la conexión con la sala.',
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
function ensureSid() {
  try {
    const stored = window.sessionStorage.getItem(SID_KEY);
    if (stored) return stored;
    const value = `s-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
    window.sessionStorage.setItem(SID_KEY, value);
    return value;
  } catch {
    return `s-${Math.random().toString(36).slice(2, 12)}`;
  }
}

function normalizeRoomName(value: unknown) {
  return String(value || '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 24);
}
function sanitizeName(value: unknown) {
  const clean = String(value || '')
    .replace(/[\u0000-\u001f<>]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 16);
  return clean || 'Patinador';
}
function sanitizeChat(value: unknown) {
  return String(value || '')
    .replace(/[\u0000-\u001f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, CHAT_MAX);
}
function sanitizeState(s: any): MpLocalState | null {
  if (!s || typeof s !== 'object') return null;
  const num = (v: any, min: number, max: number) => {
    const n = Number(v);
    if (!Number.isFinite(n)) return 0;
    return Math.max(min, Math.min(max, n));
  };
  return {
    x: num(s.x, -1e7, 1e7),
    y: num(s.y, 0, 60),
    z: num(s.z, -1e7, 1e7),
    h: num(s.h, -1e5, 1e5),
    sp: num(s.sp, 0, 80),
    a: s.a ? 1 : 0,
    g: s.g ? 1 : 0,
    r: s.r === 1 || s.r === 2 ? s.r : 0,
    l: typeof s.l === 'string' && /^p[1-9]$/.test(s.l) ? s.l : '',
    c: num(s.c, 0, 30),
    sl: s.sl === 1 || s.sl === 2 || s.sl === 3 ? s.sl : 0,
    sd: s.sd === 1 || s.sd === 2 ? s.sd : 0,
    tk: typeof s.tk === 'string' && /^[a-z0-9_]{1,24}$/.test(s.tk) ? s.tk : '',
    f: num(s.f, -7, 7),
  };
}
function parseMsg(raw: any) {
  if (!raw) return null;
  if (typeof raw === 'string') {
    try {
      return JSON.parse(raw);
    } catch {
      return null;
    }
  }
  return typeof raw === 'object' ? raw : null;
}
function fnv1a(text: string) {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}
// ID determinista de la sala: nombre + contraseña hasheados con FNV-1a.
// La contraseña nunca viaja dentro del ID; solo se valida en el handshake.
export function peerIdFor(roomName: string, password: string) {
  const key = `${normalizeRoomName(roomName).toLowerCase()}\n${String(password || '')}`;
  const code = fnv1a(key).toString(16).padStart(8, '0').slice(0, 6);
  return `m3d-${code}`;
}

// ——— carga de PeerJS por CDN (una sola vez) ———
let peerLib: Promise<any> | null = null;
function injectScript(src: string) {
  return new Promise<void>((resolve, reject) => {
    const el = document.createElement('script');
    el.src = src;
    el.async = true;
    el.onload = () => resolve();
    el.onerror = () => {
      el.remove();
      reject(new Error('cdn'));
    };
    document.head.appendChild(el);
  });
}
function loadPeerLib(): Promise<any> {
  const w = window as any;
  if (w.Peer) return Promise.resolve(w.Peer);
  if (!peerLib) {
    peerLib = (async () => {
      for (const src of PEER_CDN) {
        try {
          await injectScript(src);
          if ((window as any).Peer) return (window as any).Peer;
        } catch {}
      }
      throw new Error('peerjs');
    })();
    peerLib.catch(() => {
      peerLib = null;
    });
  }
  return peerLib;
}

function initialName() {
  const stored = read(NAME_KEY);
  return (stored && stored.trim()) || 'Patinador';
}

let playerName = initialName();
let sid = typeof window === 'undefined' ? 's-server' : ensureSid();

let current: MpSnapshot = {
  status: 'offline',
  error: null,
  room: null,
  selfId: null,
  players: [],
  latency: 0,
  name: playerName,
  chat: [],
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

// ——— suscriptores del juego (avatares, spawn, estados y chat) ———
type PlayersHandler = (players: MpPlayerInfo[], selfId: string | null) => void;
type StatesHandler = (list: [string, any][]) => void;
type SpawnHandler = (spawn: MpSpawn) => void;
type JoinedHandler = () => void;
type ChatHandler = (message: MpChatMessage) => void;
const playersHandlers = new Set<PlayersHandler>();
const statesHandlers = new Set<StatesHandler>();
const spawnHandlers = new Set<SpawnHandler>();
const joinedHandlers = new Set<JoinedHandler>();
const chatHandlers = new Set<ChatHandler>();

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
function emitSelfJoined() {
  for (const fn of joinedHandlers) {
    try {
      fn();
    } catch {}
  }
}
function pushChat(message: MpChatMessage) {
  patch({ chat: [...current.chat, message].slice(-6) });
  for (const fn of chatHandlers) {
    try {
      fn(message);
    } catch {}
  }
}

// ——— estado interno de la conexión ———
let peer: any = null;
let role: Role | null = null;
let roomName = '';
let password = '';
let hostPeerId = '';
let selfId: string | null = null;
let hostConn: any = null;
let guests = new Map<number, Guest>();
let bannedSids = new Set<string>();
let localState: MpLocalState | null = null;
let manualClose = false;
let attempts = 0;
let guestGen = 0;
let networkBound = false;
let hostTickTimer: number | null = null;
let pingTimer: number | null = null;
let reconnectTimer: number | null = null;
let helloTimer: number | null = null;
let lastStateAt = 0;
let lastHostSeen = 0;
let lastChatAt = 0;

function slotColor(slot: number) {
  return SLOT_COLORS[Math.max(0, Math.min(SLOT_COLORS.length - 1, slot - 1))];
}
function hostPlayer(): MpPlayerInfo {
  return { id: 'p1', name: playerName, color: slotColor(1), host: true, online: true };
}
function roomInfo(): MpRoomInfo {
  return {
    code: hostPeerId || peerIdFor(roomName, password),
    name: roomName,
    maxPlayers: MAX_PLAYERS,
    hostId: 'p1',
  };
}
function playerList(): MpPlayerInfo[] {
  const list = [hostPlayer()];
  for (let slot = 2; slot <= MAX_PLAYERS; slot++) {
    const g = guests.get(slot);
    if (!g) continue;
    list.push({ id: g.id, name: g.name, color: g.color, host: false, online: g.online });
  }
  return list;
}
function refreshPlayers(broadcast: boolean) {
  const players = playerList();
  patch({ players, room: roomInfo(), selfId: role === 'host' ? 'p1' : selfId });
  emitPlayers();
  if (broadcast) hostBroadcast({ t: 'room', room: roomInfo(), players });
}
function hostBroadcast(payload: any, exceptSlot?: number) {
  for (const g of guests.values()) {
    if (!g.online || !g.conn) continue;
    if (exceptSlot && g.slot === exceptSlot) continue;
    try {
      g.conn.send(payload);
    } catch {}
  }
}
function sendError(conn: any, code: string) {
  try {
    conn.send({ t: 'error', code });
  } catch {}
}
function stopHostLoop() {
  if (hostTickTimer !== null) {
    window.clearInterval(hostTickTimer);
    hostTickTimer = null;
  }
}
function stopPingLoop() {
  if (pingTimer !== null) {
    window.clearInterval(pingTimer);
    pingTimer = null;
  }
}
function clearReconnect() {
  if (reconnectTimer !== null) {
    window.clearTimeout(reconnectTimer);
    reconnectTimer = null;
  }
}
function clearHello() {
  if (helloTimer !== null) {
    window.clearTimeout(helloTimer);
    helloTimer = null;
  }
}
function closePeer() {
  if (hostConn) {
    try {
      hostConn.close();
    } catch {}
    hostConn = null;
  }
  for (const g of guests.values()) {
    if (g.reserveTimer !== null) window.clearTimeout(g.reserveTimer);
    if (g.conn) {
      try {
        g.conn.close();
      } catch {}
    }
  }
  guests.clear();
  bannedSids.clear();
  const oldPeer = peer;
  peer = null;
  if (oldPeer) {
    try {
      oldPeer.destroy();
    } catch {}
  }
}
function teardown() {
  manualClose = true;
  guestGen++;
  clearHello();
  stopHostLoop();
  stopPingLoop();
  clearReconnect();
  closePeer();
  role = null;
  roomName = '';
  password = '';
  hostPeerId = '';
  selfId = null;
  localState = null;
  attempts = 0;
}
function fail(message: string) {
  teardown();
  patch({
    status: 'error',
    error: message,
    room: null,
    selfId: null,
    players: [],
    latency: 0,
    chat: [],
  });
  emitPlayers();
  emitStates([]);
}
function resetToOffline() {
  teardown();
  patch({
    status: 'offline',
    error: null,
    room: null,
    selfId: null,
    players: [],
    latency: 0,
    chat: [],
  });
  emitPlayers();
  emitStates([]);
}

function bindNetwork() {
  if (networkBound || typeof window === 'undefined') return;
  networkBound = true;
  window.addEventListener('online', () => {
    if (role === 'guest' && current.status === 'reconnecting') {
      clearReconnect();
      attempts = 0;
      startGuest(true);
    } else if (role === 'host' && peer?.disconnected) {
      try {
        peer.reconnect();
      } catch {}
    }
  });
  window.addEventListener('offline', () => {
    if (role === 'guest') {
      try {
        hostConn?.close();
      } catch {}
    }
  });
}

// ——— anfitrión: lobby, handshake y difusión ———
function updateHostLatency() {
  let total = 0;
  let count = 0;
  for (const g of guests.values()) {
    if (g.online && g.latency > 0) {
      total += g.latency;
      count++;
    }
  }
  const value = count ? Math.round(total / count) : 0;
  if (value !== current.latency) patch({ latency: value });
}
function startHostLoop() {
  stopHostLoop();
  // latencia baja: cada estado se reenvía al instante desde handleGuestMessage
  // y publishState; este ciclo solo reconcilia el estado completo cada 200 ms
  hostTickTimer = window.setInterval(hostTick, HOST_SYNC_INTERVAL);
}
// el anfitrión simula/recoge todo y reparte el estado completo a los invitados
function hostTick() {
  if (role !== 'host' || current.status !== 'joined') return;
  const list: [string, MpLocalState][] = [];
  if (localState) list.push(['p1', localState]);
  for (const g of guests.values()) {
    if (g.online && g.state) list.push([g.id, g.state]);
  }
  for (const g of guests.values()) {
    if (!g.online || !g.conn) continue;
    const own = `p${g.slot}`;
    try {
      g.conn.send({ t: 'states', list: list.filter(([id]) => id !== own) });
    } catch {}
  }
  const remote = list.filter(([id]) => id !== 'p1');
  if (remote.length) emitStates(remote);
}
function startPingLoop() {
  stopPingLoop();
  lastHostSeen = Date.now();
  pingTimer = window.setInterval(() => {
    const now = Date.now();
    if (role === 'host' && current.status === 'joined') {
      for (const g of guests.values()) {
        if (!g.online || !g.conn) continue;
        try {
          g.conn.send({ t: 'ping', ts: now });
        } catch {}
        if (now - g.lastSeen > PING_TIMEOUT) guestLeft(g);
      }
      updateHostLatency();
    } else if (role === 'guest' && current.status === 'joined' && hostConn?.open) {
      try {
        hostConn.send({ t: 'ping', ts: now });
      } catch {}
      if (now - lastHostSeen > PING_TIMEOUT) {
        try {
          hostConn.close();
        } catch {}
      }
    }
  }, PING_INTERVAL);
}

function freeGuest(g: Guest) {
  if (g.reserveTimer !== null) {
    window.clearTimeout(g.reserveTimer);
    g.reserveTimer = null;
  }
  if (guests.get(g.slot) === g) guests.delete(g.slot);
  try {
    g.conn?.close();
  } catch {}
  refreshPlayers(true);
}
function guestLeft(g: Guest) {
  if (role !== 'host') return;
  if (guests.get(g.slot) !== g || !g.online) return;
  g.online = false;
  g.conn = null;
  g.state = null;
  g.latency = 0;
  // el puesto queda reservado 60 s por si el invitado vuelve con su sid
  if (g.reserveTimer !== null) window.clearTimeout(g.reserveTimer);
  g.reserveTimer = window.setTimeout(() => {
    if (guests.get(g.slot) === g && !g.online) {
      guests.delete(g.slot);
      refreshPlayers(true);
    }
  }, RESERVE_MS);
  refreshPlayers(true);
}

function acceptHello(conn: any, g: Guest, hello: any) {
  const helloRoom = normalizeRoomName(hello.room);
  if (helloRoom.toLowerCase() !== roomName.toLowerCase()) {
    sendError(conn, 'bad_room');
    return false;
  }
  if (String(hello.password || '') !== password) {
    sendError(conn, 'bad_password');
    return false;
  }
  const helloSid = String(hello.sid || '').slice(0, 48);
  if (helloSid && bannedSids.has(helloSid)) {
    sendError(conn, 'kicked');
    return false;
  }
  let slot = 0;
  if (helloSid) {
    for (const other of guests.values()) {
      if (other.sid === helloSid && other.slot >= 2) {
        slot = other.slot;
        break;
      }
    }
  }
  const resumed = slot > 0;
  if (!resumed) {
    for (let s = 2; s <= MAX_PLAYERS; s++) {
      if (!guests.has(s)) {
        slot = s;
        break;
      }
    }
  }
  if (!slot) {
    sendError(conn, 'room_full');
    return false;
  }

  const old = guests.get(slot);
  if (old && old.reserveTimer !== null) {
    window.clearTimeout(old.reserveTimer);
    old.reserveTimer = null;
  }
  if (old && old.conn && old.conn !== conn) {
    try {
      old.conn.close();
    } catch {}
  }

  g.slot = slot;
  g.id = `p${slot}`;
  g.sid = helloSid;
  g.name = sanitizeName(hello.name);
  g.color = slotColor(slot);
  g.online = true;
  g.lastSeen = Date.now();
  g.reserveTimer = null;
  guests.set(slot, g);

  const snapshot: [string, any][] = [];
  if (localState) snapshot.push(['p1', localState]);
  for (const other of guests.values()) {
    if (other !== g && other.online && other.state) snapshot.push([other.id, other.state]);
  }
  const spawn = localState ? { x: localState.x, z: localState.z, h: localState.h } : null;
  try {
    conn.send({
      t: 'welcome',
      selfId: g.id,
      room: roomInfo(),
      players: playerList(),
      snapshot,
      spawn: resumed ? null : spawn,
      resumed,
    });
  } catch {}
  refreshPlayers(true);
  return true;
}

function handleGuestMessage(g: Guest, msg: any) {
  if (!g.online) return;
  const now = Date.now();
  g.lastSeen = now;
  if (now - g.msgStamp > 1000) {
    g.msgStamp = now;
    g.msgCount = 0;
  }
  g.msgCount++;
  if (g.msgCount > 60) return;

  switch (msg.t) {
    case 'state': {
      const state = sanitizeState(msg.s);
      if (state) {
        g.state = state;
        // fan-out inmediato al resto de invitados y a los avatares del host,
        // sin esperar a la resincronización de 200 ms
        hostBroadcast({ t: 'states', list: [[g.id, state]] }, g.slot);
        emitStates([[g.id, state]]);
      }
      break;
    }
    case 'ping': {
      try {
        g.conn?.send({ t: 'pong', ts: msg.ts });
      } catch {}
      break;
    }
    case 'pong': {
      if (typeof msg.ts === 'number') {
        g.latency = Math.max(0, Math.min(9999, now - msg.ts));
      }
      break;
    }
    case 'chat': {
      const text = sanitizeChat(msg.text);
      if (!text || now - g.lastChat < CHAT_INTERVAL) break;
      g.lastChat = now;
      const chat = { id: g.id, name: g.name, text, at: now };
      hostBroadcast({ t: 'chat', chat }, g.slot);
      pushChat(chat);
      break;
    }
    case 'bye': {
      freeGuest(g);
      break;
    }
  }
}

function handleGuestConnection(conn: any) {
  if (role !== 'host' || current.status !== 'joined') {
    try {
      conn.close();
    } catch {}
    return;
  }
  const g: Guest = {
    slot: 0,
    id: '',
    sid: '',
    name: '',
    color: '',
    online: false,
    conn,
    state: null,
    latency: 0,
    lastSeen: Date.now(),
    reserveTimer: null,
    msgCount: 0,
    msgStamp: Date.now(),
    lastChat: 0,
  };
  let accepted = false;
  const timer = window.setTimeout(() => {
    if (!accepted) {
      try {
        conn.close();
      } catch {}
    }
  }, HELLO_TIMEOUT);

  conn.on('data', (raw: any) => {
    const msg = parseMsg(raw);
    if (!msg) return;
    if (!accepted) {
      if (msg.t !== 'hello') return;
      accepted = acceptHello(conn, g, msg);
      window.clearTimeout(timer);
      if (!accepted) {
        // deja margen a que el error llegue antes de cerrar el canal
        window.setTimeout(() => {
          try {
            conn.close();
          } catch {}
        }, 350);
      }
      return;
    }
    handleGuestMessage(g, msg);
  });
  conn.on('close', () => {
    window.clearTimeout(timer);
    if (!accepted) return;
    guestLeft(g);
  });
  conn.on('error', () => {});
}

async function createRoom(options: {
  roomName?: string;
  password: string;
  name?: string;
}) {
  if (typeof window === 'undefined') return;
  if (current.status === 'joined' || current.status === 'connecting') return;
  const rn = normalizeRoomName(options.roomName || '');
  if (rn.length < 2) {
    patch({ status: 'error', error: 'El nombre de la sala debe tener al menos 2 caracteres.' });
    return;
  }
  const pass = String(options.password || '');
  if (pass.length < 4 || pass.length > 32) {
    patch({ status: 'error', error: 'La contraseña debe tener entre 4 y 32 caracteres.' });
    return;
  }
  if (options.name) setName(options.name);

  teardown();
  bindNetwork();
  role = 'host';
  roomName = rn;
  password = pass;
  hostPeerId = peerIdFor(rn, pass);
  manualClose = false;
  attempts = 0;
  patch({
    status: 'connecting',
    error: null,
    room: roomInfo(),
    selfId: 'p1',
    players: [hostPlayer()],
    latency: 0,
    chat: [],
  });
  emitPlayers();

  let PeerCtor: any;
  try {
    PeerCtor = await loadPeerLib();
  } catch {
    if (role === 'host') fail(ERROR_TEXT.peerjs);
    return;
  }
  if (role !== 'host' || roomName !== rn) return;

  let hostPeer: any;
  try {
    hostPeer = new PeerCtor(hostPeerId, PEER_OPTIONS);
  } catch {
    fail(ERROR_TEXT.browser);
    return;
  }
  peer = hostPeer;
  hostPeer.on('open', () => {
    if (peer !== hostPeer || role !== 'host') return;
    attempts = 0;
    patch({ status: 'joined', error: null });
    refreshPlayers(false);
    startHostLoop();
    startPingLoop();
    emitSelfJoined();
  });
  hostPeer.on('connection', (conn: any) => {
    if (peer === hostPeer) handleGuestConnection(conn);
  });
  hostPeer.on('error', (err: any) => {
    if (peer !== hostPeer) return;
    const type = err?.type;
    // si la sala ya está en marcha, los canales directos siguen vivos
    // aunque el broker de señalización se caiga
    if (
      current.status === 'joined' &&
      (type === 'network' ||
        type === 'server-error' ||
        type === 'socket-error' ||
        type === 'socket-closed' ||
        type === 'peer-unavailable')
    ) {
      return;
    }
    const message =
      type === 'unavailable-id'
        ? ERROR_TEXT.room_exists
        : type === 'browser-incompatible'
          ? ERROR_TEXT.browser
          : type === 'network' || type === 'server-error' || type === 'socket-error' || type === 'socket-closed'
            ? ERROR_TEXT.broker
            : err?.message || 'Error de conexión P2P.';
    fail(message);
  });
  hostPeer.on('disconnected', () => {
    if (peer === hostPeer) {
      try {
        hostPeer.reconnect();
      } catch {}
    }
  });
  hostPeer.on('close', () => {
    if (peer === hostPeer && !manualClose) fail(ERROR_TEXT.network);
  });
}

// ——— invitado: conexión, handshake y reconexión ———
function scheduleGuestReconnect() {
  if (role !== 'guest' || manualClose) return;
  clearReconnect();
  attempts++;
  if (attempts > MAX_RECONNECT) {
    fail(ERROR_TEXT.network);
    return;
  }
  patch({ status: 'reconnecting', error: null });
  const delay =
    Math.min(6000, 500 * Math.pow(2, Math.min(attempts - 1, 4))) * (0.85 + Math.random() * 0.3);
  reconnectTimer = window.setTimeout(() => {
    reconnectTimer = null;
    startGuest(true);
  }, delay);
}

function hostLost() {
  if (role !== 'guest' || manualClose) return;
  if (current.status === 'error') return;
  if (reconnectTimer !== null) return;
  try {
    hostConn?.close();
  } catch {}
  hostConn = null;
  const oldPeer = peer;
  peer = null;
  try {
    oldPeer?.destroy();
  } catch {}
  stopPingLoop();
  if (current.status === 'joined' || current.status === 'reconnecting' || current.status === 'connecting') {
    scheduleGuestReconnect();
  }
}

function handleHostMessage(raw: any) {
  const msg = parseMsg(raw);
  if (!msg) return;
  lastHostSeen = Date.now();
  switch (msg.t) {
    case 'welcome': {
      clearHello();
      attempts = 0;
      clearReconnect();
      selfId = String(msg.selfId || '');
      const room = msg.room as MpRoomInfo;
      const players: MpPlayerInfo[] = Array.isArray(msg.players) ? msg.players : [];
      patch({ status: 'joined', error: null, room, selfId, players });
      emitPlayers();
      if (Array.isArray(msg.snapshot) && msg.snapshot.length) emitStates(msg.snapshot);
      if (msg.spawn && !msg.resumed) emitSpawn(msg.spawn);
      startPingLoop();
      emitSelfJoined();
      break;
    }
    case 'states': {
      if (Array.isArray(msg.list)) emitStates(msg.list);
      break;
    }
    case 'room': {
      if (!msg.room) break;
      const players: MpPlayerInfo[] = Array.isArray(msg.players) ? msg.players : [];
      if (
        current.status === 'joined' &&
        current.selfId &&
        !players.some((p: MpPlayerInfo) => p.id === current.selfId)
      ) {
        fail(ERROR_TEXT.kicked);
        return;
      }
      patch({ room: msg.room, players });
      emitPlayers();
      break;
    }
    case 'chat': {
      const c = msg.chat;
      const text = sanitizeChat(c?.text);
      if (!text) break;
      pushChat({
        id: String(c.id || ''),
        name: sanitizeName(c.name),
        text,
        at: Number(c.at) || Date.now(),
      });
      break;
    }
    case 'ping': {
      try {
        hostConn?.send({ t: 'pong', ts: msg.ts });
      } catch {}
      break;
    }
    case 'pong': {
      if (typeof msg.ts === 'number') {
        patch({ latency: Math.max(0, Math.min(9999, Date.now() - msg.ts)) });
      }
      break;
    }
    case 'kicked': {
      fail(ERROR_TEXT.kicked);
      break;
    }
    case 'closed': {
      fail(ERROR_TEXT.closed);
      break;
    }
    case 'error': {
      const code = String(msg.code || '');
      const text = ERROR_TEXT[code] || 'No se pudo entrar en la sala.';
      if (current.status === 'joined') patch({ error: text });
      else fail(text);
      break;
    }
  }
}

async function startGuest(isRetry: boolean) {
  if (typeof window === 'undefined' || role !== 'guest' || manualClose) return;
  const gen = ++guestGen;
  const previous = peer;
  peer = null;
  hostConn = null;
  if (previous) {
    try {
      previous.destroy();
    } catch {}
  }
  let PeerCtor: any;
  try {
    PeerCtor = await loadPeerLib();
  } catch {
    if (role === 'guest' && gen === guestGen) fail(ERROR_TEXT.peerjs);
    return;
  }
  if (role !== 'guest' || manualClose || gen !== guestGen) return;

  let guestPeer: any;
  try {
    guestPeer = new PeerCtor(undefined, PEER_OPTIONS);
  } catch {
    fail(ERROR_TEXT.browser);
    return;
  }
  peer = guestPeer;
  const wantedRoom = roomName;
  const wantedPassword = password;

  clearHello();
  helloTimer = window.setTimeout(() => {
    helloTimer = null;
    if (peer !== guestPeer || role !== 'guest') return;
    if (!hostConn || !hostConn.open) {
      peer = null;
      try {
        guestPeer.destroy();
      } catch {}
      if (isRetry) scheduleGuestReconnect();
      else fail(ERROR_TEXT.timeout);
    }
  }, HELLO_TIMEOUT);

  guestPeer.on('open', () => {
    if (peer !== guestPeer || role !== 'guest') return;
    let conn: any;
    try {
      conn = guestPeer.connect(peerIdFor(wantedRoom, wantedPassword), { reliable: true });
    } catch {
      peer = null;
      try {
        guestPeer.destroy();
      } catch {}
      scheduleGuestReconnect();
      return;
    }
    hostConn = conn;
    conn.on('open', () => {
      if (peer !== guestPeer) return;
      try {
        conn.send({
          t: 'hello',
          name: playerName,
          room: wantedRoom,
          password: wantedPassword,
          sid,
        });
      } catch {}
    });
    conn.on('data', (raw: any) => {
      if (peer === guestPeer) handleHostMessage(raw);
    });
    conn.on('close', () => {
      if (peer === guestPeer) hostLost();
    });
    conn.on('error', () => {});
  });
  guestPeer.on('error', (err: any) => {
    if (peer !== guestPeer) return;
    clearHello();
    const type = err?.type;
    if (
      current.status === 'joined' &&
      (type === 'network' ||
        type === 'server-error' ||
        type === 'socket-error' ||
        type === 'socket-closed' ||
        type === 'peer-unavailable')
    ) {
      return;
    }
    if (type === 'peer-unavailable') {
      peer = null;
      try {
        guestPeer.destroy();
      } catch {}
      if (isRetry) {
        // dos intentos sin encontrar al anfitrión: la sala se cerró
        if (attempts >= 2) fail(ERROR_TEXT.closed);
        else scheduleGuestReconnect();
      } else {
        fail(ERROR_TEXT.not_found);
      }
      return;
    }
    if (type === 'browser-incompatible') {
      fail(ERROR_TEXT.browser);
      return;
    }
    if (type === 'network' || type === 'server-error' || type === 'socket-error' || type === 'socket-closed') {
      peer = null;
      try {
        guestPeer.destroy();
      } catch {}
      if (isRetry) scheduleGuestReconnect();
      else fail(ERROR_TEXT.broker);
      return;
    }
    fail(err?.message || 'Error de conexión P2P.');
  });
  guestPeer.on('disconnected', () => {
    if (peer === guestPeer) {
      try {
        guestPeer.reconnect();
      } catch {}
    }
  });
  guestPeer.on('close', () => {
    if (peer === guestPeer && role === 'guest' && !manualClose) hostLost();
  });
}

async function joinRoom(options: { roomName?: string; password: string; name?: string }) {
  if (typeof window === 'undefined') return;
  if (current.status === 'joined' || current.status === 'connecting') return;
  const rn = normalizeRoomName(options.roomName || '');
  if (rn.length < 2) {
    patch({ status: 'error', error: 'Escribe el nombre de la sala.' });
    return;
  }
  const pass = String(options.password || '');
  if (!pass) {
    patch({ status: 'error', error: 'Escribe la contraseña de la sala.' });
    return;
  }
  if (options.name) setName(options.name);

  teardown();
  bindNetwork();
  role = 'guest';
  roomName = rn;
  password = pass;
  hostPeerId = peerIdFor(rn, pass);
  manualClose = false;
  attempts = 0;
  selfId = null;
  patch({
    status: 'connecting',
    error: null,
    room: {
      code: hostPeerId,
      name: rn,
      maxPlayers: MAX_PLAYERS,
      hostId: null,
    },
    selfId: null,
    players: [],
    latency: 0,
    chat: [],
  });
  emitPlayers();
  startGuest(false);
}

// ——— emparejamiento automático de la Plaza ———
// Reutiliza createRoom/joinRoom sobre canales deterministas: el nombre y la
// contraseña fijos hacen que todos los jugadores calculen el mismo peer ID.
let plazaAuto = false;
let plazaBusy = false;
let plazaToken = 0;
let plazaRetry: number | null = null;
let plazaWatch = false;

function sleep(ms: number) {
  return new Promise<void>((resolve) => window.setTimeout(resolve, ms));
}

// espera a que el intento en curso termine en sala, error, corte o tiempo
function plazaWaitStatus(
  token: number,
  timeout: number,
): Promise<'joined' | 'error' | 'timeout' | 'offline'> {
  return new Promise((resolve) => {
    if (token !== plazaToken) return resolve('offline');
    const state = () => {
      if (current.status === 'joined') return 'joined' as const;
      if (current.status === 'error') return 'error' as const;
      if (current.status === 'offline') return 'offline' as const;
      return null;
    };
    const now = state();
    if (now) return resolve(now);
    let settled = false;
    const finish = (value: 'joined' | 'error' | 'timeout' | 'offline') => {
      if (settled) return;
      settled = true;
      unsub();
      window.clearTimeout(timer);
      resolve(value);
    };
    const unsub = subscribe(() => {
      const value = state();
      if (value) finish(value);
    });
    const timer = window.setTimeout(() => finish('timeout'), timeout);
  });
}

function plazaInfraError() {
  const text = current.error;
  return (
    text === ERROR_TEXT.broker ||
    text === ERROR_TEXT.peerjs ||
    text === ERROR_TEXT.browser ||
    text === ERROR_TEXT.network ||
    text === ERROR_TEXT.timeout
  );
}

function schedulePlazaRetry(delay: number) {
  if (!plazaAuto || plazaRetry !== null) return;
  plazaRetry = window.setTimeout(() => {
    plazaRetry = null;
    void autoJoinPlaza();
  }, delay);
}

// la sala se ha caído (el anfitrión salió, se cortó la red...): se vuelve a
// emparejar sin que el jugador tenga que hacer nada
function watchPlazaErrors() {
  if (plazaWatch) return;
  plazaWatch = true;
  subscribe(() => {
    if (!plazaAuto || plazaBusy) return;
    if (current.status === 'error') schedulePlazaRetry(4000);
  });
}

export function stopPlazaAuto() {
  plazaAuto = false;
  plazaBusy = false;
  plazaToken++;
  if (plazaRetry !== null) {
    window.clearTimeout(plazaRetry);
    plazaRetry = null;
  }
}

async function autoJoinPlaza(options: { name?: string } = {}) {
  if (typeof window === 'undefined') return;
  if (current.status === 'joined') return;
  if (plazaAuto && plazaBusy) return;
  plazaAuto = true;
  watchPlazaErrors();
  const token = ++plazaToken;
  plazaBusy = true;
  if (options.name) setName(options.name);
  let infra = false;
  try {
    for (let i = 1; i <= PLAZA_BUCKETS; i++) {
      if (!plazaAuto || token !== plazaToken) return;
      const rn = `Plaza ${i}`;
      // primero se intenta entrar: el canal suele existir ya
      joinRoom({ roomName: rn, password: PLAZA_PASSWORD });
      let res = await plazaWaitStatus(token, PLAZA_TIMEOUT);
      if (!plazaAuto || token !== plazaToken) return;
      if (res === 'joined') return;
      if (res === 'offline') return;
      if (res === 'timeout') {
        infra = true;
        break;
      }
      if (current.error === ERROR_TEXT.room_full) continue;
      if (current.error === ERROR_TEXT.not_found) {
        // no hay anfitrión: se crea el canal
        createRoom({ roomName: rn, password: PLAZA_PASSWORD });
        res = await plazaWaitStatus(token, PLAZA_TIMEOUT);
        if (!plazaAuto || token !== plazaToken) return;
        if (res === 'joined') return;
        if (res === 'offline') return;
        if (res === 'timeout') {
          infra = true;
          break;
        }
        if (current.error === ERROR_TEXT.room_exists) {
          // carrera: otro jugador creó el canal en el mismo instante
          await sleep(700);
          if (!plazaAuto || token !== plazaToken) return;
          joinRoom({ roomName: rn, password: PLAZA_PASSWORD });
          res = await plazaWaitStatus(token, PLAZA_TIMEOUT);
          if (!plazaAuto || token !== plazaToken) return;
          if (res === 'joined') return;
          if (res === 'offline') return;
          if (res === 'timeout') {
            infra = true;
            break;
          }
          if (current.error === ERROR_TEXT.room_full) continue;
          if (current.error === ERROR_TEXT.not_found) continue;
        }
        if (plazaInfraError()) {
          infra = true;
          break;
        }
        continue;
      }
      if (plazaInfraError()) {
        infra = true;
        break;
      }
      // bad_room, bad_password u otro error de ese canal: siguiente
    }
    if (!plazaAuto || token !== plazaToken) return;
    fail(
      infra
        ? 'No se pudo conectar con la Plaza. Reintentando…'
        : 'La Plaza está completa. Reintentando…',
    );
  } finally {
    if (token === plazaToken) plazaBusy = false;
  }
  if (plazaAuto && token === plazaToken) schedulePlazaRetry(infra ? 8000 : 6000);
}

function leave() {
  if (role === 'guest' && hostConn?.open) {
    try {
      hostConn.send({ t: 'bye' });
    } catch {}
  }
  if (role === 'host') hostBroadcast({ t: 'closed' });
  stopPlazaAuto();
  manualClose = true;
  resetToOffline();
}

function kick(id: string) {
  if (role !== 'host' || current.status !== 'joined') return;
  for (const g of guests.values()) {
    if (g.id !== id || !g.online) continue;
    if (g.sid) bannedSids.add(g.sid);
    try {
      g.conn?.send({ t: 'kicked' });
    } catch {}
    freeGuest(g);
    return;
  }
}

function publishState(state: MpLocalState, force = false) {
  if (typeof window === 'undefined') return;
  const clean = sanitizeState(state);
  if (!clean) return;
  const t = typeof performance !== 'undefined' ? performance.now() : Date.now();
  if (role === 'host') {
    localState = clean;
    if (!force && t - lastStateAt < STATE_INTERVAL) return;
    lastStateAt = t;
    // el estado del anfitrión sale al momento, sin esperar al ciclo de 200 ms
    hostBroadcast({ t: 'states', list: [['p1', clean]] });
    return;
  }
  if (role !== 'guest' || current.status !== 'joined') return;
  const conn = hostConn;
  if (!conn || !conn.open) return;
  if (!force && t - lastStateAt < STATE_INTERVAL) return;
  lastStateAt = t;
  try {
    conn.send({ t: 'state', s: clean });
  } catch {}
}

function sendChat(text: string) {
  const clean = sanitizeChat(text);
  if (!clean || current.status !== 'joined') return;
  const now = Date.now();
  if (now - lastChatAt < CHAT_INTERVAL) return;
  lastChatAt = now;
  if (role === 'host') {
    const chat = { id: 'p1', name: playerName, text: clean, at: now };
    hostBroadcast({ t: 'chat', chat });
    pushChat({ ...chat, self: true });
    return;
  }
  if (role === 'guest' && hostConn?.open) {
    try {
      hostConn.send({ t: 'chat', text: clean });
    } catch {}
    pushChat({ id: selfId || '', name: playerName, text: clean, at: now, self: true });
  }
}

function setName(name: string) {
  const clean = sanitizeName(name);
  playerName = clean;
  write(NAME_KEY, clean);
  patch({ name: clean });
  if (role === 'host' && current.status === 'joined') refreshPlayers(true);
}

export function useMultiplayer() {
  return useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
}

export const mp = {
  createRoom,
  joinRoom,
  leave,
  kick,
  setName,
  publishState,
  sendChat,
  getSnapshot,
  subscribe,
  autoJoinPlaza,
  stopPlazaAuto,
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
  onChat(fn: ChatHandler) {
    chatHandlers.add(fn);
    return () => chatHandlers.delete(fn);
  },
};
