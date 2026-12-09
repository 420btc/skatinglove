'use client'

import { useCallback, useEffect, useRef, useState } from 'react'

export default function GameStage({ onArrive, endless = false }: { onArrive?: () => void; endless?: boolean }) {
  const gameRef = useRef<any>(null)
  const menuOpenRef = useRef(false)
  const [menuOpen, setMenuOpen] = useState(false)
  const [meters, setMeters] = useState(0)
  const [hasSave, setHasSave] = useState(false)
  const [saveStatus, setSaveStatus] = useState('')

  useEffect(() => {
    let alive = true
    import('./game/game').then((m) => {
      if (!alive) return
      gameRef.current = m
      m.startGame({ endless })
      if (endless) setHasSave(m.hasEndlessCheckpoint())
    })
    const handler = () => onArrive?.()
    if (onArrive) window.addEventListener('rio:arrive', handler)
    return () => {
      alive = false
      if (onArrive) window.removeEventListener('rio:arrive', handler)
      gameRef.current = null
      import('./game/game').then((m) => m.stopGame())
    }
  }, [onArrive, endless])

  const toggleMenu = useCallback(
    (open?: boolean) => {
      if (!endless) return
      const next = typeof open === 'boolean' ? open : !menuOpenRef.current
      menuOpenRef.current = next
      setMenuOpen(next)
      gameRef.current?.setEndlessPaused(next)
      if (next) {
        setMeters(gameRef.current?.getEndlessMeters() ?? 0)
        setHasSave(gameRef.current?.hasEndlessCheckpoint() ?? false)
        setSaveStatus('')
      }
    },
    [endless],
  )

  useEffect(() => {
    if (!endless) return
    const onKey = (e: KeyboardEvent) => {
      if (e.code === 'Escape') {
        e.preventDefault()
        toggleMenu()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [endless, toggleMenu])

  useEffect(() => {
    if (!menuOpen) return
    const id = window.setInterval(() => setMeters(gameRef.current?.getEndlessMeters() ?? 0), 300)
    return () => window.clearInterval(id)
  }, [menuOpen])

  function saveNow() {
    const m = gameRef.current?.saveEndlessCheckpoint() ?? 0
    setMeters(m)
    setHasSave(true)
    setSaveStatus(`Guardado · ${m} m`)
  }
  function loadNow() {
    const m = gameRef.current?.loadEndlessCheckpoint()
    if (m == null) return
    setMeters(m)
    setSaveStatus(`Partida cargada · ${m} m`)
    toggleMenu(false)
  }
  function restartNow() {
    gameRef.current?.restartEndlessRun()
    setMeters(0)
    setHasSave(false)
    setSaveStatus('Nueva partida')
    toggleMenu(false)
  }
  function exitRun() {
    if (window.history.length > 1) window.history.back()
    else window.location.href = '/'
  }

  return (
    <div id="game-stage" className={endless ? 'game-root endless' : 'game-root'}>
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
        {endless && <div id="biome">Bosque helado</div>}
        {endless && (
          <div id="mission">
            <div className="mission-row">
              <span id="mission-label">Misión</span>
              <span id="mission-count">0 / 0</span>
            </div>
            <div className="mission-bar">
              <i id="mission-fill" />
            </div>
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
        <div className="trick-row">Espiral</div>
        <div className="trick-row">Barra de grind</div>
        <div className="trick-row">Quarter</div>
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
          <button type="button" data-c="modern" className="on">
            Nueva
          </button>
          {!endless && (
            <button id="teleport" type="button">
              Ir al restaurante
            </button>
          )}
          {!endless && (
            <button
              id="endless-jump"
              type="button"
              onClick={() => {
                window.location.href = '/seguir'
              }}
            >
              Mundo infinito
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
      {endless && (
        <button id="endless-menu-btn" type="button" onClick={() => toggleMenu(true)}>
          Menú
        </button>
      )}
      {endless && menuOpen && (
        <div id="endless-menu" role="dialog" aria-modal="true" onClick={() => toggleMenu(false)}>
          <div className="endless-panel" onClick={(event) => event.stopPropagation()}>
            <p className="endless-eyebrow">Partida</p>
            <h2 className="endless-title">Río sin final</h2>
            <p className="endless-meters">{meters} m recorridos</p>
            <div className="endless-actions">
              <button type="button" onClick={() => toggleMenu(false)}>
                Continuar
              </button>
              <button type="button" onClick={saveNow}>
                Guardar partida
              </button>
              <button type="button" onClick={loadNow} disabled={!hasSave}>
                Cargar partida
              </button>
              <button type="button" onClick={restartNow}>
                Empezar de nuevo
              </button>
              <button type="button" onClick={exitRun}>
                Volver al inicio
              </button>
            </div>
            {saveStatus && <p className="endless-status">{saveStatus}</p>}
          </div>
        </div>
      )}
    </div>
  )
}
