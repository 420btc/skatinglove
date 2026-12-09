#!/usr/bin/env node
// @ts-nocheck
/**
 * Servidor dedicado de salas multijugador para el mundo infinito.
 *
 * - WebSocket nativo (RFC 6455) sin dependencias externas.
 * - Salas protegidas con contraseña (scrypt + salt) y código corto.
 * - Sincronización de estado a 20 Hz y validación de todos los campos.
 * - Reconexión con token dentro de una ventana de gracia.
 * - Migración automática de anfitrión y limpieza de salas inactivas.
 *
 * Uso:  node server/multiplayer-server.mjs
 * Docs: docs/multijugador.md
 */
import http from 'node:http';
import crypto from 'node:crypto';
import path from 'node:path';

const GUID = '258EAFA5-E914-47DA-95CA-C5AB0DC85B11';
const PROTOCOL = 1;
const MAX_MESSAGE = 8 * 1024; // 8 KB por mensaje de cliente
const MAX_BUFFER = 256 * 1024;
const RATE_PER_SEC = 60;
const RATE_BURST = 180;
const MAX_STRIKES = 40;
const PALETTE = [
  '#9fe3ff',
  '#ffc8ec',
  '#b6ffd9',
  '#ffd79f',
  '#c9b6ff',
  '#ff9f9f',
  '#9fffe3',
  '#e8ff9f',
  '#a8c8ff',
  '#ffb3e6',
  '#c2ffb3',
  '#ffd1b3',
];
const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

const now = () => Date.now();
const clampInt = (v, min, max, fallback) => {
  const n = Number(v);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, Math.round(n)));
};

function cleanText(value, max) {
  const raw = typeof value === 'string' ? value : '';
  return Array.from(raw.replace(/[\u0000-\u001f\u007f<>]/g, '').replace(/\s+/g, ' ').trim())
    .slice(0, max)
    .join('');
}
const cleanName = (value) => cleanText(value, 16) || 'Patinador';
const cleanRoomName = (value) => cleanText(value, 24);

function normalizeCode(value) {
  return String(value ?? '')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, 8);
}

function sanitizeState(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const n = (v, min, max) => {
    if (typeof v !== 'number' || !Number.isFinite(v)) return null;
    return Math.round(Math.max(min, Math.min(max, v)) * 1000) / 1000;
  };
  const x = n(raw.x, -1e7, 1e7);
  const z = n(raw.z, -1e7, 1e7);
  const h = n(raw.h, -1e4, 1e4);
  if (x === null || z === null || h === null) return null;
  return {
    x,
    z,
    h,
    y: n(raw.y, 0, 60) ?? 0,
    sp: n(raw.sp, 0, 80) ?? 0,
    a: raw.a ? 1 : 0,
    g: raw.g ? 1 : 0,
    // pirueta de suelo: 0 = ninguna, 1 = camel, 2 = sentada
    r: raw.r === 1 || raw.r === 2 ? raw.r : 0,
  };
}

function jsonResponse(res, status, body) {
  const data = JSON.stringify(body);
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'content-length': Buffer.byteLength(data),
    'access-control-allow-origin': '*',
    'cache-control': 'no-store',
  });
  res.end(data);
}

/**
 * Crea el servidor. No escucha hasta llamar a listen().
 */
export function createMultiplayerServer(options = {}) {
  const cfg = {
    host: options.host ?? process.env.MP_HOST ?? '0.0.0.0',
    port: options.port ?? Number(process.env.MP_PORT ?? process.env.PORT ?? 8787),
    quiet: options.quiet ?? process.env.MP_QUIET === '1',
    maxRooms: clampInt(options.maxRooms ?? process.env.MP_MAX_ROOMS, 1, 5000, 200),
    maxConnections: clampInt(options.maxConnections ?? process.env.MP_MAX_CONNECTIONS, 8, 5000, 300),
    defaultMaxPlayers: clampInt(options.defaultMaxPlayers ?? process.env.MP_MAX_PLAYERS, 2, 12, 8),
    graceMs: clampInt(options.graceMs ?? process.env.MP_GRACE_MS, 1000, 120000, 30000),
    emptyRoomTtlMs: clampInt(options.emptyRoomTtlMs ?? process.env.MP_EMPTY_TTL_MS, 0, 600000, 60000),
    roomTtlMs: clampInt(options.roomTtlMs ?? process.env.MP_ROOM_TTL_MS, 60000, 86400000, 12 * 3600000),
    allowedOrigins: String(options.allowedOrigins ?? process.env.MP_ALLOWED_ORIGINS ?? '*')
      .split(',')
      .map((o) => o.trim())
      .filter(Boolean),
  };

  const log = (...args) => {
    if (!cfg.quiet) console.log('[mp]', new Date().toISOString(), ...args);
  };

  /** @type {Map<string, any>} */
  const rooms = new Map();
  /** @type {Set<any>} */
  const conns = new Set();
  const ipHits = new Map();
  let shuttingDown = false;
  const startedAt = Date.now();

  // ——— límites por IP (crear/unirse) ———
  function allowPerIp(ip, bucket, limit, windowMs) {
    const key = `${bucket}:${ip || 'unknown'}`;
    const t = now();
    let entry = ipHits.get(key);
    if (!entry || t >= entry.resetAt) {
      entry = { count: 0, resetAt: t + windowMs };
      ipHits.set(key, entry);
    }
    entry.count++;
    return entry.count <= limit;
  }

  function originAllowed(origin) {
    if (cfg.allowedOrigins.includes('*')) return true;
    if (!origin) return true; // clientes nativos (Node, apps) sin cabecera Origin
    return cfg.allowedOrigins.includes(origin);
  }

  // ——— utilidades de sala ———
  function roomInfo(room) {
    return {
      code: room.code,
      name: room.name,
      maxPlayers: room.maxPlayers,
      hostId: room.hostId,
    };
  }
  function playersInfo(room) {
    return [...room.players.values()]
      .sort((a, b) => a.joinedAt - b.joinedAt)
      .map((p) => ({
        id: p.id,
        name: p.name,
        color: p.color,
        host: room.hostId === p.id,
        online: p.online,
      }));
  }
  function snapshotStates(room, exceptId) {
    const list = [];
    for (const p of room.players.values()) {
      if (p.id !== exceptId && p.state) list.push([p.id, p.state]);
    }
    return list;
  }
  function totalPlayers() {
    let n = 0;
    for (const room of rooms.values()) n += room.players.size;
    return n;
  }
  function onlinePlayers() {
    let n = 0;
    for (const room of rooms.values()) for (const p of room.players.values()) if (p.online) n++;
    return n;
  }
  function stats() {
    return {
      ok: true,
      protocol: PROTOCOL,
      rooms: rooms.size,
      connections: conns.size,
      players: totalPlayers(),
      online: onlinePlayers(),
      uptimeMs: now() - startedAt,
    };
  }

  function uniqueCode() {
    for (let i = 0; i < 64; i++) {
      let code = '';
      for (let j = 0; j < 6; j++) code += CODE_ALPHABET[crypto.randomInt(CODE_ALPHABET.length)];
      if (!rooms.has(code)) return code;
    }
    // fallback improbable
    return crypto.randomBytes(4).toString('hex').toUpperCase().slice(0, 6);
  }

  function handleText(conn, text) {
    if (!conn.open || shuttingDown) return;
    conn.alive = true;

    const t = now();
    const elapsed = (t - conn.bucketAt) / 1000;
    conn.tokens = Math.min(RATE_BURST, conn.tokens + elapsed * RATE_PER_SEC);
    conn.bucketAt = t;
    if (conn.tokens < 1) {
      conn.strikes++;
      if (conn.strikes >= MAX_STRIKES) closeConn(conn, 1008, 'rate_limited');
      return;
    }
    conn.tokens--;

    let msg;
    try {
      msg = JSON.parse(text);
    } catch {
      fail(conn, 'bad_message', 'El mensaje no es JSON válido.');
      return;
    }
    if (!msg || typeof msg !== 'object' || typeof msg.t !== 'string') {
      fail(conn, 'bad_message', 'Mensaje no reconocido.');
      return;
    }

    switch (msg.t) {
      case 'create':
        handleCreate(conn, msg);
        break;
      case 'join':
        handleJoin(conn, msg);
        break;
      case 'leave':
        handleLeave(conn);
        break;
      case 'state':
        handleState(conn, msg);
        break;
      case 'ping':
        send(conn, { t: 'pong', ts: typeof msg.ts === 'number' ? msg.ts : now() });
        break;
      case 'pong':
        conn.alive = true;
        break;
      default:
        fail(conn, 'bad_message', 'Tipo de mensaje desconocido.');
    }
  }

  function fail(conn, code, message) {
    send(conn, { t: 'error', code, message });
  }

  function addPlayer(room, conn, name) {
    const usedColors = new Set([...room.players.values()].map((p) => p.color));
    const color = PALETTE.find((c) => !usedColors.has(c)) || PALETTE[room.players.size % PALETTE.length];
    const player = {
      id: crypto.randomBytes(6).toString('hex'),
      token: crypto.randomBytes(18).toString('hex'),
      name,
      color,
      ws: conn,
      online: true,
      joinedAt: now(),
      lastSeen: now(),
      state: null,
      expireTimer: null,
    };
    room.players.set(player.id, player);
    conn.room = room;
    conn.player = player;
    return player;
  }

  function sendJoined(conn, room, player, spawn, rejoined) {
    send(conn, {
      t: 'joined',
      v: PROTOCOL,
      selfId: player.id,
      token: player.token,
      rejoined: !!rejoined,
      room: roomInfo(room),
      players: playersInfo(room),
      spawn: spawn || null,
      snapshot: snapshotStates(room, player.id),
    });
  }

  function broadcastRoom(room) {
    const payload = { t: 'room', room: roomInfo(room), players: playersInfo(room) };
    for (const p of room.players.values()) {
      if (p.online && p.ws) send(p.ws, payload);
    }
  }

  function handleCreate(conn, msg) {
    if (conn.room) {
      fail(conn, 'already_in_room', 'Ya estás dentro de una sala.');
      return;
    }
    if (!allowPerIp(conn.ip, 'create', 12, 60000)) {
      fail(conn, 'rate_limited', 'Demasiadas salas creadas. Espera un momento.');
      return;
    }
    const password = typeof msg.password === 'string' ? msg.password : '';
    if (password.length < 4 || password.length > 32) {
      fail(conn, 'invalid_password', 'La contraseña debe tener entre 4 y 32 caracteres.');
      return;
    }
    if (rooms.size >= cfg.maxRooms) {
      fail(conn, 'server_full', 'El servidor ha alcanzado el máximo de salas.');
      return;
    }
    const name = cleanName(msg.name);
    const salt = crypto.randomBytes(12).toString('hex');
    let hash;
    try {
      hash = crypto.scryptSync(password, salt, 32);
    } catch {
      fail(conn, 'server_error', 'No se pudo proteger la sala.');
      return;
    }
    const maxPlayers = clampInt(msg.maxPlayers, 2, 12, cfg.defaultMaxPlayers);
    const room = {
      code: uniqueCode(),
      name: cleanRoomName(msg.roomName) || `${name} · sala`,
      salt,
      hash,
      maxPlayers,
      players: new Map(),
      hostId: null,
      createdAt: now(),
      lastActivity: now(),
      stateDirty: false,
    };
    rooms.set(room.code, room);
    const player = addPlayer(room, conn, name);
    room.hostId = player.id;
    sendJoined(conn, room, player, null, false);
    broadcastRoom(room);
    log(`sala ${room.code} creada por ${name} (máx ${maxPlayers})`);
  }

  function handleJoin(conn, msg) {
    if (conn.room) {
      fail(conn, 'already_in_room', 'Ya estás dentro de una sala.');
      return;
    }
    if (!allowPerIp(conn.ip, 'join', 60, 60000)) {
      fail(conn, 'rate_limited', 'Demasiados intentos. Espera un momento.');
      return;
    }
    const code = normalizeCode(msg.code);
    const room = rooms.get(code);
    if (!room) {
      fail(conn, 'not_found', 'Esa sala no existe o ha caducado.');
      return;
    }

    // ——— reconexión con token (ventana de gracia) ———
    const token = typeof msg.token === 'string' ? msg.token : '';
    if (token) {
      const previous = [...room.players.values()].find((p) => p.token === token);
      if (previous) {
        if (previous.ws && previous.ws !== conn) {
          const old = previous.ws;
          old.player = null;
          old.room = null;
          try {
            old.socket.destroy();
          } catch {}
        }
        if (previous.expireTimer) {
          clearTimeout(previous.expireTimer);
          previous.expireTimer = null;
        }
        previous.ws = conn;
        previous.online = true;
        previous.lastSeen = now();
        conn.room = room;
        conn.player = previous;
        room.lastActivity = now();
        sendJoined(conn, room, previous, null, true);
        broadcastRoom(room);
        log(`reconexión de ${previous.name} en sala ${room.code}`);
        return;
      }
    }

    const password = typeof msg.password === 'string' ? msg.password : '';
    if (!password || !verifyPassword(password, room)) {
      fail(conn, 'bad_password', 'Contraseña incorrecta.');
      return;
    }
    if (room.players.size >= room.maxPlayers) {
      fail(conn, 'room_full', 'La sala está llena.');
      return;
    }
    const name = cleanName(msg.name);
    const player = addPlayer(room, conn, name);
    const host = room.players.get(room.hostId);
    const spawn =
      host && host.id !== player.id && host.state
        ? { x: host.state.x, z: host.state.z, h: host.state.h }
        : null;
    room.lastActivity = now();
    sendJoined(conn, room, player, spawn, false);
    broadcastRoom(room);
    log(`${name} entra en sala ${room.code} (${room.players.size}/${room.maxPlayers})`);
  }

  function verifyPassword(password, room) {
    try {
      const hash = crypto.scryptSync(password, room.salt, 32);
      return crypto.timingSafeEqual(hash, room.hash);
    } catch {
      return false;
    }
  }

  function handleLeave(conn) {
    const room = conn.room;
    const player = conn.player;
    conn.room = null;
    conn.player = null;
    if (!room || !player) {
      send(conn, { t: 'left' });
      return;
    }
    removePlayer(room, player.id, 'leave');
    send(conn, { t: 'left' });
    log(`${player.name} sale de sala ${room.code}`);
  }

  function removePlayer(room, playerId, reason) {
    const player = room.players.get(playerId);
    if (!player) return;
    if (player.expireTimer) {
      clearTimeout(player.expireTimer);
      player.expireTimer = null;
    }
    room.players.delete(playerId);

    if (room.hostId === playerId) {
      const candidates = [...room.players.values()].sort((a, b) => a.joinedAt - b.joinedAt);
      const next = candidates.find((p) => p.online) || candidates[0] || null;
      room.hostId = next ? next.id : null;
    }

    broadcastRoom(room);
    if (room.players.size === 0) {
      if (reason === 'leave') {
        deleteRoom(room);
      } else {
        scheduleRoomCleanup(room);
      }
    }
  }

  function deleteRoom(room) {
    if (rooms.get(room.code) !== room) return;
    for (const p of room.players.values()) {
      if (p.expireTimer) clearTimeout(p.expireTimer);
      p.expireTimer = null;
    }
    rooms.delete(room.code);
    log(`sala ${room.code} cerrada`);
  }

  function scheduleRoomCleanup(room) {
    if (cfg.emptyRoomTtlMs <= 0) return;
    const timer = setTimeout(() => {
      if (shuttingDown) return;
      const current = rooms.get(room.code);
      if (current === room && room.players.size === 0) deleteRoom(room);
    }, cfg.emptyRoomTtlMs);
    if (timer.unref) timer.unref();
  }

  function handleState(conn, msg) {
    const room = conn.room;
    const player = conn.player;
    if (!room || !player) {
      fail(conn, 'not_in_room', 'No estás dentro de una sala.');
      return;
    }
    const state = sanitizeState(msg.s);
    if (!state) {
      conn.strikes++;
      if (conn.strikes >= MAX_STRIKES) closeConn(conn, 1008, 'bad_state');
      return;
    }
    player.state = state;
    player.lastSeen = now();
    room.lastActivity = now();
    room.stateDirty = true;
  }

  // ——— WebSocket: tramas ———
  function writeFrame(conn, payload, opcode = 0x1) {
    const sock = conn.socket;
    if (!sock || sock.destroyed || !sock.writable) return;
    const len = payload.length;
    let header;
    if (len < 126) {
      header = Buffer.from([0x80 | opcode, len]);
    } else if (len < 65536) {
      header = Buffer.alloc(4);
      header[0] = 0x80 | opcode;
      header[1] = 126;
      header.writeUInt16BE(len, 2);
    } else {
      header = Buffer.alloc(10);
      header[0] = 0x80 | opcode;
      header[1] = 127;
      header.writeBigUInt64BE(BigInt(len), 2);
    }
    try {
      sock.write(Buffer.concat([header, payload]));
    } catch {}
  }

  function send(conn, obj) {
    if (!conn.open) return;
    let data;
    try {
      data = Buffer.from(JSON.stringify(obj));
    } catch {
      return;
    }
    writeFrame(conn, data, 0x1);
  }

  function closeConn(conn, code = 1000, reason = '') {
    if (!conn.open) return;
    const reasonBuf = Buffer.from(String(reason).slice(0, 120));
    const payload = Buffer.alloc(2 + reasonBuf.length);
    payload.writeUInt16BE(code, 0);
    reasonBuf.copy(payload, 2);
    writeFrame(conn, payload, 0x8);
    conn.open = false;
    try {
      conn.socket.end();
    } catch {}
    const timer = setTimeout(() => {
      try {
        conn.socket.destroy();
      } catch {}
    }, 800);
    if (timer.unref) timer.unref();
  }

  function onFrame(conn, fin, opcode, payload) {
    if (!conn.open) return;
    conn.alive = true;

    if (opcode === 0x8) {
      // cierre: se responde con el mismo código y se cierra el socket
      const code = payload.length >= 2 ? payload.readUInt16BE(0) : 1000;
      closeConn(conn, code >= 1000 && code < 5000 ? code : 1000, '');
      return;
    }
    if (opcode === 0x9) {
      writeFrame(conn, payload, 0xa);
      return;
    }
    if (opcode === 0xa) return;
    if (opcode === 0x2) {
      closeConn(conn, 1003, 'binary_not_supported');
      return;
    }
    if (opcode !== 0x1 && opcode !== 0x0) {
      closeConn(conn, 1002, 'bad_opcode');
      return;
    }

    if (opcode === 0x1) {
      if (conn.fragOpcode) {
        closeConn(conn, 1002, 'bad_fragment');
        return;
      }
      if (fin) {
        handleText(conn, payload.toString('utf8'));
      } else {
        conn.fragOpcode = opcode;
        conn.frags.push(payload);
        conn.fragBytes = payload.length;
      }
      return;
    }

    // opcode 0 = continuación
    if (!conn.fragOpcode) {
      closeConn(conn, 1002, 'unexpected_continuation');
      return;
    }
    conn.frags.push(payload);
    conn.fragBytes += payload.length;
    if (conn.fragBytes > MAX_MESSAGE) {
      closeConn(conn, 1009, 'too_large');
      return;
    }
    if (fin) {
      const full = Buffer.concat(conn.frags, conn.fragBytes);
      conn.frags = [];
      conn.fragBytes = 0;
      conn.fragOpcode = 0;
      handleText(conn, full.toString('utf8'));
    }
  }

  function onData(conn, chunk) {
    if (conn.closed) return;
    conn.buffer = conn.buffer.length ? Buffer.concat([conn.buffer, chunk]) : chunk;
    if (conn.buffer.length > MAX_BUFFER) {
      closeConn(conn, 1009, 'too_large');
      return;
    }
    let offset = 0;
    const buf = conn.buffer;
    while (buf.length - offset >= 2) {
      const b0 = buf[offset];
      const b1 = buf[offset + 1];
      const fin = (b0 & 0x80) !== 0;
      const opcode = b0 & 0x0f;
      const masked = (b1 & 0x80) !== 0;
      let len = b1 & 0x7f;
      let pos = offset + 2;

      if (!masked) {
        closeConn(conn, 1002, 'unmasked_frame');
        return;
      }
      if (len === 126) {
        if (buf.length - pos < 2) break;
        len = buf.readUInt16BE(pos);
        pos += 2;
      } else if (len === 127) {
        if (buf.length - pos < 8) break;
        const big = buf.readBigUInt64BE(pos);
        if (big > BigInt(MAX_MESSAGE)) {
          closeConn(conn, 1009, 'too_large');
          return;
        }
        len = Number(big);
        pos += 8;
      }
      if (len > MAX_MESSAGE) {
        closeConn(conn, 1009, 'too_large');
        return;
      }
      if (buf.length - pos < 4 + len) break;
      const mask = buf.subarray(pos, pos + 4);
      pos += 4;
      const payload = Buffer.allocUnsafe(len);
      for (let i = 0; i < len; i++) payload[i] = buf[pos + i] ^ mask[i & 3];
      pos += len;
      offset = pos;
      onFrame(conn, fin, opcode, payload);
      if (!conn.open) break;
    }
    conn.buffer = offset >= buf.length ? Buffer.alloc(0) : buf.subarray(offset);
  }

  function onSocketClosed(conn) {
    if (conn.closed) return;
    conn.closed = true;
    conn.open = false;
    conns.delete(conn);

    const room = conn.room;
    const player = conn.player;
    conn.room = null;
    conn.player = null;
    if (!room || !player) return;
    if (player.ws !== conn) return;

    player.ws = null;
    player.online = false;
    player.lastSeen = now();

    // el anfitrión cae: se traspasa el rol a otro jugador conectado al instante
    if (room.hostId === player.id) {
      const next = [...room.players.values()]
        .filter((p) => p.online)
        .sort((a, b) => a.joinedAt - b.joinedAt)[0];
      if (next) room.hostId = next.id;
    }

    broadcastRoom(room);
    log(`${player.name} desconectado de sala ${room.code} (gracia ${Math.round(cfg.graceMs / 1000)} s)`);

    if (player.expireTimer) clearTimeout(player.expireTimer);
    player.expireTimer = setTimeout(() => {
      if (shuttingDown) return;
      const current = rooms.get(room.code);
      if (!current) return;
      if (current.players.get(player.id) !== player) return;
      removePlayer(current, player.id, 'expired');
      log(`ranura de ${player.name} liberada en sala ${room.code}`);
    }, cfg.graceMs);
    if (player.expireTimer.unref) player.expireTimer.unref();
  }

  // ——— HTTP ———
  const server = http.createServer((req, res) => {
    const url = req.url || '/';
    if (req.method === 'GET' && (url === '/health' || url === '/healthz')) {
      jsonResponse(res, 200, stats());
      return;
    }
    if (req.method === 'GET' && url === '/') {
      const text = [
        'Servidor multijugador · El invierno te espera',
        '',
        `Protocolo WebSocket v${PROTOCOL}. Puerto ${cfg.port}.`,
        'Conecta el juego a esta misma dirección (ws://IP:puerto).',
        'Estado: /health',
      ].join('\n');
      res.writeHead(200, { 'content-type': 'text/plain; charset=utf-8' });
      res.end(text);
      return;
    }
    if (req.method === 'OPTIONS') {
      res.writeHead(204, {
        'access-control-allow-origin': '*',
        'access-control-allow-methods': 'GET, OPTIONS',
        'access-control-allow-headers': 'content-type',
      });
      res.end();
      return;
    }
    jsonResponse(res, 404, { ok: false, error: 'not_found' });
  });

  server.on('upgrade', (req, socket, head) => {
    const key = req.headers['sec-websocket-key'];
    const upgrade = String(req.headers.upgrade || '').toLowerCase();
    if (upgrade !== 'websocket' || !key || req.headers['sec-websocket-version'] !== '13') {
      socket.write('HTTP/1.1 400 Bad Request\r\nConnection: close\r\nContent-Length: 0\r\n\r\n');
      socket.destroy();
      return;
    }
    if (!originAllowed(req.headers.origin)) {
      socket.write('HTTP/1.1 403 Forbidden\r\nConnection: close\r\nContent-Length: 0\r\n\r\n');
      socket.destroy();
      return;
    }
    if (shuttingDown || conns.size >= cfg.maxConnections) {
      socket.write('HTTP/1.1 503 Service Unavailable\r\nConnection: close\r\nContent-Length: 0\r\n\r\n');
      socket.destroy();
      return;
    }

    const accept = crypto
      .createHash('sha1')
      .update(key + GUID)
      .digest('base64');
    socket.write(
      'HTTP/1.1 101 Switching Protocols\r\n' +
        'Upgrade: websocket\r\n' +
        'Connection: Upgrade\r\n' +
        `Sec-WebSocket-Accept: ${accept}\r\n` +
        '\r\n',
    );
    socket.setNoDelay(true);

    const conn = {
      id: crypto.randomBytes(8).toString('hex'),
      socket,
      ip: String(req.socket.remoteAddress || req.headers['x-forwarded-for'] || ''),
      open: true,
      closed: false,
      alive: true,
      buffer: Buffer.alloc(0),
      frags: [],
      fragBytes: 0,
      fragOpcode: 0,
      tokens: RATE_BURST,
      bucketAt: now(),
      strikes: 0,
      room: null,
      player: null,
    };
    conns.add(conn);
    socket.on('data', (chunk) => onData(conn, chunk));
    socket.on('close', () => onSocketClosed(conn));
    socket.on('end', () => onSocketClosed(conn));
    socket.on('error', () => onSocketClosed(conn));
    if (head && head.length) onData(conn, head);
  });

  // ——— latido y difusión ———
  const heartbeat = setInterval(() => {
    if (shuttingDown) return;
    for (const conn of conns) {
      if (!conn.alive) {
        try {
          conn.socket.destroy();
        } catch {}
        continue;
      }
      conn.alive = false;
      writeFrame(conn, Buffer.alloc(0), 0x9);
    }
  }, 25000);

  const syncTick = setInterval(() => {
    if (shuttingDown) return;
    const ts = now();
    for (const room of rooms.values()) {
      if (!room.stateDirty) continue;
      if (room.players.size < 2) {
        room.stateDirty = false;
        continue;
      }
      room.stateDirty = false;
      const entries = [];
      for (const p of room.players.values()) if (p.online && p.state) entries.push([p.id, p.state]);
      if (!entries.length) continue;
      for (const p of room.players.values()) {
        if (!p.online || !p.ws) continue;
        const list = entries.filter(([id]) => id !== p.id);
        if (list.length) send(p.ws, { t: 'states', ts, list });
      }
    }
  }, 50);

  const sweeper = setInterval(() => {
    if (shuttingDown) return;
    const t = now();
    for (const [key, hit] of ipHits) if (t >= hit.resetAt + 120000) ipHits.delete(key);
    for (const room of [...rooms.values()]) {
      const reference = room.lastActivity || room.createdAt;
      if (t - reference > cfg.roomTtlMs && room.players.size === 0) deleteRoom(room);
    }
  }, 60000);

  return {
    server,
    config: cfg,
    stats,
    listen() {
      return new Promise((resolve, reject) => {
        const onError = (err) => {
          server.off('listening', onListening);
          reject(err);
        };
        const onListening = () => {
          server.off('error', onError);
          const addr = server.address();
          resolve(typeof addr === 'object' && addr ? addr.port : cfg.port);
        };
        server.once('error', onError);
        server.once('listening', onListening);
        server.listen(cfg.port, cfg.host);
      });
    },
    async close() {
      if (shuttingDown) return;
      shuttingDown = true;
      clearInterval(heartbeat);
      clearInterval(syncTick);
      clearInterval(sweeper);
      for (const room of rooms.values()) {
        for (const p of room.players.values()) {
          if (p.expireTimer) clearTimeout(p.expireTimer);
          p.expireTimer = null;
        }
      }
      rooms.clear();
      ipHits.clear();
      for (const conn of [...conns]) {
        conn.open = false;
        try {
          conn.socket.destroy();
        } catch {}
      }
      conns.clear();
      await new Promise((resolve) => {
        if (!server.listening) return resolve();
        server.close(() => resolve());
      });
    },
  };
}

// ——— arranque directo ———
// Se compara el nombre del archivo de entrada para que este bloque no se ejecute
// cuando Next.js importa el módulo desde instrumentation.ts.
const isMain =
  !!process.argv[1] && path.basename(path.resolve(process.argv[1])) === 'multiplayer-server.mjs';

if (isMain) {
  const instance = createMultiplayerServer();
  instance
    .listen()
    .then((port) => {
      console.log(`[mp] servidor multijugador escuchando en ws://0.0.0.0:${port}`);
      console.log(`[mp] estado HTTP: http://localhost:${port}/health`);
    })
    .catch(async (err) => {
      await instance.close();
      if (err && err.code === 'EADDRINUSE') {
        console.error(
          `[mp] el puerto ${instance.config.port} ya está en uso. ` +
            'El servidor de salas probablemente ya se inició con el juego; ' +
            'no hace falta arrancarlo por separado.',
        );
      } else {
        console.error('[mp] no se pudo arrancar:', err);
      }
      process.exit(1);
    });

  const shutdown = async () => {
    console.log('[mp] cerrando…');
    await instance.close();
    process.exit(0);
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
  process.on('uncaughtException', (err) => console.error('[mp] excepción no capturada:', err));
  process.on('unhandledRejection', (err) => console.error('[mp] promesa rechazada:', err));
}
