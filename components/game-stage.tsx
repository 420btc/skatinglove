'use client'

import { useEffect } from 'react'

export default function GameStage({ onArrive, endless = false }: { onArrive?: () => void; endless?: boolean }) {
  useEffect(() => {
    let alive = true
    import('./game/game').then((m) => {
      if (alive) m.startGame({ endless })
    })
    const handler = () => onArrive?.()
    if (onArrive) window.addEventListener('rio:arrive', handler)
    return () => {
      alive = false
      if (onArrive) window.removeEventListener('rio:arrive', handler)
      import('./game/game').then((m) => m.stopGame())
    }
  }, [onArrive, endless])

  return (
    <div id="game-stage" className="game-root">
      <div className="fx" id="blur" />
      <div className="fx" id="vig" />
      <div id="cine-fade" aria-hidden="true" />
      <div id="hud">
        <h1>El invierno te espera</h1>
        {!endless && <div id="hearts">♥ 0 / 13</div>}
        <div id="score">
          <span id="score-dist">0 m</span>
          {!endless && (
            <span id="beso" aria-label="Letras BESO">
              <span className="wl">B</span>
              <span className="wl">E</span>
              <span className="wl">S</span>
              <span className="wl">O</span>
            </span>
          )}
        </div>
        {!endless && (
          <div id="progress">
            <div id="prog-fill" />
          </div>
        )}
        <div id="fps" aria-hidden="true">
          — FPS
        </div>
      </div>
      <div id="toast" aria-live="polite" />
      <div id="tut-mouse" aria-hidden="true">
        <svg viewBox="0 0 120 190" fill="none" xmlns="http://www.w3.org/2000/svg">
          <rect
            className="mouse-body"
            x="20"
            y="10"
            width="80"
            height="130"
            rx="40"
            pathLength="1"
          />
          <path
            className="mouse-right"
            d="M60 10 H76 a24 24 0 0 1 24 24 V56 H60 Z"
            pathLength="1"
          />
          <line className="mouse-wheel" x1="60" y1="32" x2="60" y2="58" pathLength="1" />
          <circle className="mouse-ripple" cx="82" cy="38" r="16" />
        </svg>
        <div className="tut-label">Clic derecho · Trucos</div>
      </div>
      <div id="trick-menu" aria-hidden="true">
        <div className="trick-row on">Spagat</div>
        <div className="trick-row">Agarre</div>
        <div className="trick-row">Estrella</div>
        <div className="trick-row">Biellmann</div>
        <div className="trick-row">Mortal</div>
        <div className="trick-hint">Clic izq.: hacer</div>
      </div>
      <div id="chars">
        <button id="charBtn" type="button" aria-expanded="false">
          Menu
        </button>
        <div id="charList">
          <div className="ice-title">Música</div>
          <div className="music-actions">
            <button id="music-toggle" type="button">
              Pausar música
            </button>
            <button id="music-restart" type="button">
              Reiniciar música
            </button>
          </div>
          <label className="ice-row">
            Volumen
            <span className="vol-wrap">
              <input
                id="music-volume"
                type="range"
                min="0"
                max="100"
                step="1"
                defaultValue="75"
              />
              <span id="music-vol-value" className="vol-value">
                75%
              </span>
            </span>
          </label>
          <div className="ice-title">Personaje</div>
          <button type="button" data-c="classic" className="on">
            Clásica
          </button>
          {!endless && (
            <button id="teleport" type="button">
              Ir al restaurante
            </button>
          )}
          <div id="atmo-editor">
            <div className="ice-title">Niebla</div>
            <label className="ice-row">
              Activar
              <input id="fog-on" type="checkbox" defaultChecked />
            </label>
            <label className="ice-row">
              Color
              <input id="fog-color" type="color" defaultValue="#7d93b8" />
            </label>
            <label className="ice-row">
              Cantidad
              <input
                id="fog-amount"
                type="range"
                min="0"
                max="100"
                step="1"
                defaultValue="68"
              />
            </label>
            <label className="ice-row">
              Inicio
              <input
                id="fog-near"
                type="range"
                min="0"
                max="400"
                step="5"
                defaultValue="65"
              />
            </label>
            <label className="ice-row">
              Fin
              <input
                id="fog-far"
                type="range"
                min="10"
                max="500"
                step="5"
                defaultValue="130"
              />
            </label>
            <div className="ice-title">Profundidad de campo</div>
            <label className="ice-row">
              Activar
              <input id="dof-on" type="checkbox" />
            </label>
            <label className="ice-row">
              Enfoque
              <input
                id="dof-focus"
                type="range"
                min="5"
                max="100"
                step="1"
                defaultValue="37"
              />
            </label>
            <label className="ice-row">
              Radio
              <input
                id="dof-radius"
                type="range"
                min="0"
                max="100"
                step="1"
                defaultValue="50"
              />
            </label>
            <label className="ice-row">
              Intensidad
              <input
                id="dof-intensity"
                type="range"
                min="0"
                max="100"
                step="1"
                defaultValue="40"
              />
            </label>
            <label className="ice-row">
              Calidad
              <input
                id="dof-quality"
                type="range"
                min="40"
                max="100"
                step="5"
                defaultValue="100"
              />
            </label>
          </div>
          <div id="ice-editor">
            <div className="ice-title">Color del río</div>
            <label className="ice-row">
              Superficie
              <input id="ice-surface" type="color" defaultValue="#6aa9dd" />
            </label>
            <label className="ice-row">
              Media
              <input id="ice-mid" type="color" defaultValue="#3d7cab" />
            </label>
            <label className="ice-row">
              Fondo
              <input id="ice-deep" type="color" defaultValue="#1f4874" />
            </label>
            <label className="ice-row">
              Opacidad
              <input
                id="ice-opacity"
                type="range"
                min="0.4"
                max="1"
                step="0.01"
                defaultValue="0.8"
              />
            </label>
            <button id="ice-save" type="button">
              Guardar
            </button>
            <span id="ice-status" />
          </div>
        </div>
      </div>
    </div>
  )
}
