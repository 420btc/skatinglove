// @ts-nocheck
'use client';

// ——— mando de PC (Gamepad API) ———
// Detecta mandos por USB o Bluetooth (PS5, Xbox, genéricos), guarda los
// bindings en este dispositivo y entrega al juego el estado de cada frame.
// No toca el teclado: ambos sistemas conviven.

export type PadAction =
  | 'push'
  | 'brake'
  | 'jump'
  | 'spagat'
  | 'agarre'
  | 'estrella'
  | 'biellmann'
  | 'espiral'
  | 'mortal'
  | 'camel'
  | 'sentada'
  | 'giro360'
  | 'turbo'
  | 'rail'
  | 'quarter';

export type PadBinding = Record<PadAction, number>;

export type PadInfo = { index: number; id: string; mapping: string };

const STORAGE_KEY = 'rio:gamepad:v1';
const ENABLE_KEY = 'rio:gamepad:on';
const DEADZONE = 0.2;
// zona muerta vertical del joystick izquierdo (acelerar/frenar)
const STICK_Y = 0.35;

// etiquetas genéricas de los botones estándar (PS5 / Xbox)
export const BUTTON_NAMES = [
  'A / ✕',
  'B / ○',
  'X / □',
  'Y / △',
  'LB / L1',
  'RB / R1',
  'LT / L2',
  'RT / R2',
  'Compartir',
  'Opciones',
  'L3 (stick izq.)',
  'R3 (stick der.)',
  'D-Pad ↑',
  'D-Pad ↓',
  'D-Pad ←',
  'D-Pad →',
  'Botón PS / Guía',
  'Touchpad',
];

// acciones configurables y su botón por defecto (-1 = sin asignar)
export const PAD_ACTIONS: { id: PadAction; label: string; def: number }[] = [
  { id: 'push', label: 'Acelerar (mantener)', def: 7 },
  { id: 'brake', label: 'Frenar (mantener)', def: 6 },
  { id: 'jump', label: 'Saltar', def: 0 },
  { id: 'spagat', label: 'Truco · Spagat', def: 2 },
  { id: 'agarre', label: 'Truco · Agarre', def: 1 },
  { id: 'estrella', label: 'Truco · Estrella', def: 3 },
  { id: 'biellmann', label: 'Truco · Biellmann', def: 4 },
  { id: 'espiral', label: 'Truco · Espiral', def: 5 },
  { id: 'mortal', label: 'Truco · Mortal', def: 10 },
  { id: 'camel', label: 'Truco · Camel', def: 11 },
  { id: 'sentada', label: 'Truco · Sentada', def: 8 },
  { id: 'giro360', label: 'Giro 360', def: 9 },
  { id: 'turbo', label: 'Turbo (alternar)', def: 17 },
  { id: 'rail', label: 'Skatepark · Barra', def: -1 },
  { id: 'quarter', label: 'Skatepark · Quarter', def: -1 },
];

const defaults = (): PadBinding => {
  const out: any = {};
  for (const a of PAD_ACTIONS) out[a.id] = a.def;
  return out as PadBinding;
};

function loadBindings(): PadBinding {
  const out = defaults();
  try {
    if (typeof window === 'undefined') return out;
    const saved = JSON.parse(window.localStorage.getItem(STORAGE_KEY) || 'null');
    if (saved && typeof saved === 'object')
      for (const a of PAD_ACTIONS)
        if (Number.isInteger(saved[a.id]) && saved[a.id] >= -1 && saved[a.id] <= 31)
          out[a.id] = saved[a.id];
  } catch {}
  return out;
}

// activador: el mando solo controla el juego si está encendido
function loadEnabled(): boolean {
  try {
    if (typeof window === 'undefined') return false;
    const saved = window.localStorage.getItem(ENABLE_KEY);
    return saved === null ? true : saved === '1';
  } catch {
    return false;
  }
}

let bindings: PadBinding = loadBindings();
let enabled = loadEnabled();
let blocked = false; // panel abierto: no manda acciones al juego
let activeIndex = -1; // -1 = primer mando conectado
let prevButtons: boolean[] = [];
let prevPadIndex = -2;
let capturing: PadAction | null = null;
let captureCb: ((button: number) => void) | null = null;

function save() {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(bindings));
  } catch {}
}

export function isGamepadEnabled() {
  return enabled;
}

export function setGamepadEnabled(value: boolean) {
  enabled = !!value;
  prevButtons = [];
  prevPadIndex = -2;
  try {
    window.localStorage.setItem(ENABLE_KEY, enabled ? '1' : '0');
  } catch {}
}

export function getBindings(): PadBinding {
  return { ...bindings };
}

export function resetBindings() {
  bindings = defaults();
  save();
}

export function buttonLabel(button: number) {
  if (!Number.isFinite(button) || button < 0) return 'Sin asignar';
  return BUTTON_NAMES[button] || `Botón ${button}`;
}

export function setGamepadBlocked(value: boolean) {
  blocked = !!value;
  prevButtons = [];
}

export function setActivePad(index: number) {
  activeIndex = Number.isInteger(index) ? index : -1;
  prevButtons = [];
  prevPadIndex = -2;
}

export function getActivePadIndex() {
  return activeIndex;
}

export function getConnectedPads(): PadInfo[] {
  if (typeof navigator === 'undefined' || !navigator.getGamepads) return [];
  const out: PadInfo[] = [];
  for (const p of navigator.getGamepads()) {
    if (!p) continue;
    out.push({
      index: p.index,
      id: p.id,
      mapping: (p as any).mapping || 'desconocido',
    });
  }
  return out;
}

function pressed(pad: Gamepad, i: number) {
  const b = pad.buttons[i];
  return !!b && (b.pressed || b.value > 0.25);
}

// empieza a capturar el siguiente botón pulsado para una acción
export function beginCapture(action: PadAction, cb: (button: number) => void) {
  capturing = action;
  captureCb = cb;
  prevButtons = [];
}

export function cancelCapture() {
  capturing = null;
  captureCb = null;
}

// ——— lectura por frame ———
// Devuelve acelerar/frenar/giro y las acciones que empiezan en este frame.
export function pollGamepad() {
  const neutral: {
    push: boolean;
    brake: boolean;
    turn: number;
    pressed: PadAction[];
  } = { push: false, brake: false, turn: 0, pressed: [] };
  if (typeof navigator === 'undefined' || !navigator.getGamepads) return neutral;
  const pads = navigator.getGamepads();
  let pad: Gamepad | null = null;
  if (activeIndex >= 0) pad = pads[activeIndex] || null;
  if (!pad) for (const p of pads) if (p) { pad = p; break; }
  if (!pad) {
    prevButtons = [];
    prevPadIndex = -2;
    return neutral;
  }
  if (pad.index !== prevPadIndex) {
    prevButtons = [];
    prevPadIndex = pad.index;
  }
  const now: boolean[] = [];
  for (let i = 0; i < pad.buttons.length; i++) now[i] = pressed(pad, i);

  // captura de binding: funciona aunque el panel tenga el juego bloqueado
  if (capturing) {
    for (let i = 0; i < now.length; i++) {
      if (now[i] && !prevButtons[i]) {
        const action = capturing,
          cb = captureCb;
        capturing = null;
        captureCb = null;
        bindings[action] = i;
        save();
        prevButtons = now;
        if (cb) cb(i);
        return neutral;
      }
    }
    prevButtons = now;
    return neutral;
  }

  if (blocked || !enabled) {
    prevButtons = now;
    return neutral;
  }

  if (bindings.push >= 0) neutral.push = !!now[bindings.push];
  if (bindings.brake >= 0) neutral.brake = !!now[bindings.brake];

  // joystick izquierdo: lados giran; arriba acelera y abajo frena
  const ax = pad.axes[0] || 0;
  const ay = pad.axes[1] || 0;
  if (ay < -STICK_Y) neutral.push = true;
  if (ay > STICK_Y) neutral.brake = true;
  if (Math.abs(ax) > DEADZONE) {
    const sign = ax > 0 ? 1 : -1;
    neutral.turn = Math.max(-1, Math.min(1, (ax - sign * DEADZONE) / (1 - DEADZONE)));
  }

  for (const a of PAD_ACTIONS) {
    if (a.id === 'push' || a.id === 'brake') continue;
    const b = bindings[a.id];
    if (b >= 0 && now[b] && !prevButtons[b]) neutral.pressed.push(a.id);
  }
  prevButtons = now;
  return neutral;
}
