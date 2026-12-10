'use client';

// Panel de mando para PC: muestra los mandos conectados (USB/Bluetooth),
// deja elegir el activo y reasignar cualquier botón de las acciones del juego.
import { useEffect, useState } from 'react';
import { Gamepad2, RotateCcw, X } from 'lucide-react';
import {
  PAD_ACTIONS,
  buttonLabel,
  beginCapture,
  cancelCapture,
  getActivePadIndex,
  getBindings,
  getConnectedPads,
  isGamepadEnabled,
  resetBindings,
  setActivePad,
  setGamepadBlocked,
  setGamepadEnabled,
  type PadAction,
  type PadBinding,
  type PadInfo,
} from '@/components/game/gamepad';

export default function GamepadPanel({ onClose }: { onClose: () => void }) {
  const [pads, setPads] = useState<PadInfo[]>([]);
  const [bindings, setBindings] = useState<PadBinding>(() => getBindings());
  const [active, setActive] = useState(getActivePadIndex());
  const [capturing, setCapturing] = useState<PadAction | null>(null);
  const [enabled, setEnabled] = useState(() => isGamepadEnabled());
  const [msg, setMsg] = useState('');

  useEffect(() => {
    // el panel manda: el juego no debe reaccionar a los botones del mando
    setGamepadBlocked(true);
    const refresh = () => setPads(getConnectedPads());
    refresh();
    const id = window.setInterval(refresh, 700);
    window.addEventListener('gamepadconnected', refresh);
    window.addEventListener('gamepaddisconnected', refresh);
    return () => {
      window.clearInterval(id);
      window.removeEventListener('gamepadconnected', refresh);
      window.removeEventListener('gamepaddisconnected', refresh);
      cancelCapture();
      setGamepadBlocked(false);
    };
  }, []);

  useEffect(() => {
    setBindings(getBindings());
  }, [pads.length]);

  function capture(action: PadAction) {
    if (!pads.length) {
      setMsg('Conecta un mando y pulsa un botón para que el navegador lo detecte.');
      return;
    }
    setCapturing(action);
    setMsg('Pulsa el botón del mando que quieras asignar…');
    beginCapture(action, (button) => {
      setCapturing(null);
      setBindings(getBindings());
      setMsg(`Asignado a ${buttonLabel(button)}`);
    });
  }

  function restore() {
    resetBindings();
    setBindings(getBindings());
    setCapturing(null);
    cancelCapture();
    setMsg('Botones restaurados');
  }

  const activeLabel = active < 0 ? 'Automático (primer mando)' : `Mando ${active + 1}`;

  return (
    <div id="pad-overlay" role="dialog" aria-modal="true" aria-labelledby="pad-title" onClick={onClose}>
      <div className="mp-panel pad-panel" onClick={(event) => event.stopPropagation()}>
        <div className="mp-head">
          <div>
            <p className="mp-eyebrow">PC · Gamepad</p>
            <h2 id="pad-title" className="mp-title">
              Mando y botones
            </h2>
          </div>
          <button className="mp-close" type="button" onClick={onClose} aria-label="Cerrar el panel de mando">
            <X aria-hidden="true" />
          </button>
        </div>

        <div className="pad-switch">
          <span className="pad-switch-copy">
            <b>Activar mando</b>
            <small>
              {enabled
                ? 'El mando controla el juego · el teclado sigue funcionando'
                : 'Mando desactivado: solo se juega con teclado'}
            </small>
          </span>
          <button
            type="button"
            role="switch"
            aria-checked={enabled}
            aria-label="Activar mando"
            className={`pad-toggle${enabled ? ' on' : ''}`}
            onClick={() => {
              const next = !enabled;
              setEnabled(next);
              setGamepadEnabled(next);
              setMsg(next ? 'Mando activado' : 'Mando desactivado');
            }}
          />
        </div>

        <div className="pad-section">
          <div className="ice-title">Mandos conectados</div>
          {pads.length === 0 ? (
            <p className="pad-note">
              Conecta el mando por USB o Bluetooth y pulsa un botón. En navegadores compatibles
              aparecerá aquí automáticamente.
            </p>
          ) : (
            <div className="pad-list">
              {pads.map((p) => {
                const isActive = active >= 0 ? active === p.index : p.index === pads[0].index;
                return (
                  <button
                    key={p.index}
                    type="button"
                    className={`pad-item${isActive ? ' on' : ''}`}
                    onClick={() => {
                      setActivePad(p.index);
                      setActive(p.index);
                      setMsg(`Usando ${p.id.slice(0, 42)}`);
                    }}
                  >
                    <Gamepad2 aria-hidden="true" />
                    <span className="pad-item-copy">
                      <b>{p.id}</b>
                      <small>
                        Ranura {p.index + 1} · {p.mapping === 'standard' ? 'estándar' : p.mapping}
                        {isActive ? ' · activo' : ''}
                      </small>
                    </span>
                  </button>
                );
              })}
            </div>
          )}
          <div className="pad-active-row">
            <span>{activeLabel}</span>
            <button
              type="button"
              className="pad-mini"
              onClick={() => {
                setActivePad(-1);
                setActive(-1);
                setMsg('Se usará el primer mando conectado');
              }}
            >
              Automático
            </button>
          </div>
        </div>

        <div className="pad-section">
          <div className="ice-title">Botones y acciones</div>
          <p className="pad-note">
            Haz clic en una acción y pulsa el botón del mando que quieras usar. Joystick izquierdo:
            lados para girar, arriba para acelerar y abajo para frenar. Los gatillos valen como
            botón y L3/R3 son el clic de cada joystick (se pulsan hacia dentro).
          </p>
          <div className="pad-grid">
            {PAD_ACTIONS.map((a) => (
              <div className="pad-row" key={a.id}>
                <span>{a.label}</span>
                <button
                  type="button"
                  className={`pad-bind${capturing === a.id ? ' capture' : ''}`}
                  onClick={() => capture(a.id)}
                >
                  {capturing === a.id ? 'Pulsa un botón…' : buttonLabel(bindings[a.id])}
                </button>
              </div>
            ))}
          </div>
        </div>

        <div className="pad-actions">
          <button type="button" className="pad-reset" onClick={restore}>
            <RotateCcw aria-hidden="true" /> Restablecer
          </button>
          <button type="button" className="pad-done" onClick={onClose}>
            Cerrar
          </button>
        </div>
        {msg && <p className="pad-status">{msg}</p>}
      </div>
    </div>
  );
}
