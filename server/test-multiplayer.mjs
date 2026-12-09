#!/usr/bin/env node
// @ts-nocheck
/**
 * Pruebas de integración del servidor multijugador.
 *
 * Ejecuta con: node server/test-multiplayer.mjs
 * No necesita dependencias: usa el WebSocket nativo de Node 22+.
 */
import assert from 'node:assert/strict';
import { createMultiplayerServer } from './multiplayer-server.mjs';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const results = [];

function record(name, fn) {
  return (async () => {
    const started = Date.now();
    try {
      await fn();
      results.push({ name, ok: true, ms: Date.now() - started });
      console.log(`  ✓ ${name} (${Date.now() - started} ms)`);
    } catch (err) {
      results.push({ name, ok: false, ms: Date.now() - started, error: err });
      console.log(`  ✗ ${name}`);
      console.log(`    ${err && err.stack ? err.stack.split('\n').slice(0, 4).join('\n    ') : err}`);
    }
  })();
}

class Client {
  constructor(url) {
    this.url = url;
    this.messages = [];
    this.seen = new Set();
    this.closed = false;
    this.ws = new WebSocket(url);
    this.opened = new Promise((resolve, reject) => {
      this.ws.addEventListener('open', () => resolve());
      this.ws.addEventListener('error', () => reject(new Error('websocket error')));
    });
    this.ws.addEventListener('message', (event) => {
      try {
        this.messages.push(JSON.parse(event.data));
      } catch {}
    });
    this.ws.addEventListener('close', () => {
      this.closed = true;
    });
  }
  static async connect(url) {
    const c = new Client(url);
    await c.opened;
    return c;
  }
  send(obj) {
    this.ws.send(JSON.stringify(obj));
  }
  async waitFor(type, predicate = () => true, timeout = 5000) {
    const start = Date.now();
    while (Date.now() - start < timeout) {
      for (let i = 0; i < this.messages.length; i++) {
        if (this.seen.has(i)) continue;
        const m = this.messages[i];
        if (m.t === type && predicate(m)) {
          this.seen.add(i);
          return m;
        }
      }
      await sleep(15);
    }
    const summary = this.messages.map((m) => m.t).join(', ');
    throw new Error(`timeout esperando "${type}". Recibidos: [${summary}]`);
  }
  async join(payload) {
    this.send({ t: 'join', ...payload });
    return this.waitFor('joined');
  }
  async create(payload) {
    this.send({ t: 'create', ...payload });
    return this.waitFor('joined');
  }
  close() {
    try {
      this.ws.close();
    } catch {}
  }
}

const server = createMultiplayerServer({
  host: '127.0.0.1',
  port: 0,
  quiet: true,
  graceMs: 1500,
  emptyRoomTtlMs: 250,
  defaultMaxPlayers: 8,
});
const port = await server.listen();
const base = `ws://127.0.0.1:${port}`;

console.log(`\nServidor de pruebas en ${base}\n`);

let ana, beto, carla, dora, eva, fede;
let roomCode = '';
let anaToken = '';
let betoToken = '';
let betoId = '';

await record('HTTP /health responde ok', async () => {
  const res = await fetch(`http://127.0.0.1:${port}/health`);
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(body.ok, true);
  assert.equal(body.protocol, 1);
});

await record('Rechaza una contraseña demasiado corta al crear sala', async () => {
  carla = await Client.connect(base);
  carla.send({ t: 'create', name: 'Carla', roomName: 'Prueba', password: '12' });
  const err = await carla.waitFor('error');
  assert.equal(err.code, 'invalid_password');
  carla.close();
});

await record('Ana crea una sala protegida y recibe código de 6 caracteres', async () => {
  ana = await Client.connect(base);
  const joined = await ana.create({
    name: 'Ana',
    roomName: 'Nieve compartida',
    password: '1234',
    maxPlayers: 4,
  });
  assert.equal(joined.room.code.length, 6);
  assert.match(joined.room.code, /^[A-Z0-9]{6}$/);
  assert.equal(joined.players.length, 1);
  assert.equal(joined.players[0].id, joined.selfId);
  assert.equal(joined.players[0].host, true);
  assert.equal(joined.rejoined, false);
  roomCode = joined.room.code;
  anaToken = joined.token;
});

await record('Beto no puede entrar con la contraseña incorrecta', async () => {
  beto = await Client.connect(base);
  beto.send({ t: 'join', code: roomCode, name: 'Beto', password: '0000' });
  const err = await beto.waitFor('error');
  assert.equal(err.code, 'bad_password');
});

await record('Beto entra con la contraseña correcta y el anfitrión lo ve', async () => {
  beto.send({ t: 'join', code: roomCode, name: 'Beto', password: '1234' });
  const joined = await beto.waitFor('joined');
  assert.equal(joined.players.length, 2);
  assert.notEqual(joined.room.hostId, joined.selfId);
  betoToken = joined.token;
  betoId = joined.selfId;
  const room = await ana.waitFor('room', (m) => m.players.length === 2);
  assert.equal(room.room.code, roomCode);
  assert.equal(room.players.filter((p) => p.host).length, 1);
  assert.ok(room.players.every((p) => p.color.startsWith('#')));
});

await record('El estado de Beto se sincroniza con Ana (patinaje compartido)', async () => {
  beto.send({ t: 'state', s: { x: 12.5, z: -1200, h: 3.1, y: 0, sp: 6.4, a: 0, g: 0 } });
  const msg = await ana.waitFor('states', (m) => m.list.some(([id]) => id === betoId));
  const entry = msg.list.find(([id]) => id === betoId);
  assert.equal(entry[1].x, 12.5);
  assert.equal(entry[1].z, -1200);
  assert.equal(entry[1].h, 3.1);
  assert.equal(entry[1].sp, 6.4);
});

await record('El estado de Ana se sincroniza con Beto', async () => {
  ana.send({ t: 'state', s: { x: -3.25, z: -1300, h: 2.2, y: 1.5, sp: 4, a: 1, g: 0 } });
  const msg = await beto.waitFor('states', (m) => m.list.some(([id, s]) => s.z === -1300));
  const entry = msg.list.find(([, s]) => s.z === -1300);
  assert.equal(entry[1].x, -3.25);
  assert.equal(entry[1].a, 1);
});

await record('El servidor limita valores de estado fuera de rango', async () => {
  beto.send({ t: 'state', s: { x: 1e12, z: -1e12, h: 1e9, y: -30, sp: 9999, a: 1, g: 1 } });
  const msg = await ana.waitFor('states', (m) => m.list.some(([id, s]) => s.x === 1e7 && s.z === -1e7));
  const entry = msg.list.find(([id, s]) => s.x === 1e7 && s.z === -1e7);
  assert.equal(entry[1].y, 0);
  assert.equal(entry[1].sp, 80);
});

await record('Sala llena: un tercer jugador es rechazado con room_full', async () => {
  dora = await Client.connect(base);
  const joined = await dora.create({ name: 'Dora', roomName: 'Llena', password: 'abcd', maxPlayers: 2 });
  const roomLlena = joined.room.code;
  dora.send({ t: 'state', s: { x: 40, z: -1500, h: 2.8, y: 0, sp: 3, a: 0, g: 0 } });
  await sleep(80);
  eva = await Client.connect(base);
  const evaJoined = await eva.join({ code: roomLlena, name: 'Eva', password: 'abcd' });
  assert.ok(evaJoined.spawn, 'la sala debe ofrecer la posición del anfitrión al entrar');
  assert.equal(evaJoined.spawn.x, 40);
  assert.equal(evaJoined.spawn.z, -1500);
  fede = await Client.connect(base);
  fede.send({ t: 'join', code: roomLlena, name: 'Fede', password: 'abcd' });
  const err = await fede.waitFor('error');
  assert.equal(err.code, 'room_full');
  // limpieza de la sala paralela
  eva.send({ t: 'leave' });
  await sleep(60);
  dora.send({ t: 'leave' });
  await sleep(60);
});

await record('El anfitrión se traspasa al salir Ana', async () => {
  ana.send({ t: 'leave' });
  const room = await beto.waitFor('room', (m) => m.players.length === 1 && m.players[0].host === true);
  assert.equal(room.players[0].id, betoId);
  ana.close();
});

await record('Ana vuelve a entrar con contraseña y Beto sigue como anfitrión', async () => {
  ana = await Client.connect(base);
  const joined = await ana.join({ code: roomCode, name: 'Ana', password: '1234' });
  assert.equal(joined.players.length, 2);
  assert.equal(joined.room.hostId, betoId);
});

await record('Desconexión brusca: se marca offline y se detecta', async () => {
  beto.close();
  const room = await ana.waitFor('room', (m) => m.players.some((p) => p.id === betoId && p.online === false));
  assert.equal(room.players.find((p) => p.id === betoId).online, false);
  // el rol de anfitrión pasa a Ana inmediatamente
  assert.equal(room.room.hostId, room.players.find((p) => p.name === 'Ana').id);
});

await record('Reconexión con token dentro de la ventana de gracia', async () => {
  const resumed = await Client.connect(base);
  const joined = await resumed.join({
    code: roomCode,
    name: 'Beto',
    password: '1234',
    token: betoToken,
  });
  assert.equal(joined.rejoined, true);
  assert.equal(joined.selfId, betoId);
  const room = await ana.waitFor('room', (m) => m.players.some((p) => p.id === betoId && p.online === true));
  assert.equal(room.players.length, 2);
  beto = resumed;
});

await record('Expiración de la ventana de gracia libera la ranura', async () => {
  ana.close();
  const room = await beto.waitFor('room', (m) => m.players.length === 1, 6000);
  assert.equal(room.players.length, 1);
  assert.equal(room.players[0].id, betoId);
});

await record('Código de sala inexistente devuelve not_found', async () => {
  const pepe = await Client.connect(base);
  pepe.send({ t: 'join', code: 'ZZZZZZ', name: 'Pepe', password: '1234' });
  const err = await pepe.waitFor('error');
  assert.equal(err.code, 'not_found');
  pepe.close();
});

await record('Mensajes inválidos se rechazan sin tumbar la conexión', async () => {
  beto.ws.send('esto no es json');
  const err = await beto.waitFor('error', (m) => m.code === 'bad_message');
  assert.equal(err.code, 'bad_message');
  beto.send({ t: 'estado-inventado' });
  const err2 = await beto.waitFor('error', (m) => m.code === 'bad_message');
  assert.equal(err2.code, 'bad_message');
});

await record('Sincronización simultánea de 8 jugadores en una sala', async () => {
  const host8 = await Client.connect(base);
  const created = await host8.create({ name: 'Host8', roomName: 'Ocho', password: '8888', maxPlayers: 10 });
  const guests = [];
  for (let i = 0; i < 7; i++) {
    const c = await Client.connect(base);
    await c.join({ code: created.room.code, name: `G${i}`, password: '8888' });
    guests.push(c);
  }
  await host8.waitFor('room', (m) => m.players.length === 8);
  for (let i = 0; i < guests.length; i++) {
    guests[i].send({ t: 'state', s: { x: i, z: -2000 - i, h: 1, y: 0, sp: 5, a: 0, g: 0 } });
  }
  host8.send({ t: 'state', s: { x: 99, z: -2100, h: 1, y: 0, sp: 5, a: 0, g: 0 } });
  const hostView = await host8.waitFor('states', (m) => m.list.length === 7, 6000);
  assert.equal(hostView.list.length, 7);
  const guestView = await guests[0].waitFor('states', (m) => m.list.length === 7, 6000);
  assert.equal(guestView.list.length, 7);
  for (const c of guests) c.send({ t: 'leave' });
  host8.send({ t: 'leave' });
  await sleep(150);
});

await record('El latido de aplicación responde pong con la marca de tiempo', async () => {
  beto.send({ t: 'ping', ts: 123456 });
  const pong = await beto.waitFor('pong', (m) => m.ts === 123456);
  assert.equal(pong.ts, 123456);
});

await record('Al quedarse vacía por salida explícita la sala se cierra', async () => {
  beto.send({ t: 'leave' });
  await beto.waitFor('left');
  await sleep(120);
  const res = await fetch(`http://127.0.0.1:${port}/health`);
  const body = await res.json();
  assert.equal(body.rooms, 0);
});

// ——— resumen ———
const passed = results.filter((r) => r.ok).length;
const failed = results.length - passed;
console.log(`\nResultado: ${passed}/${results.length} pruebas correctas, ${failed} fallidas.\n`);

for (const c of [ana, beto, carla, dora, eva, fede]) {
  try {
    c && c.close();
  } catch {}
}
await sleep(100);
await server.close();
process.exit(failed ? 1 : 0);
