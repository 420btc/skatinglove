'use client'

import { useEffect } from 'react'

export default function GameStage({ onArrive }: { onArrive: () => void }) {
  useEffect(() => {
    let alive = true
    import('./game/game').then((m) => {
      if (alive) m.startGame()
    })
    const handler = () => onArrive()
    window.addEventListener('rio:arrive', handler)
    return () => {
      alive = false
      window.removeEventListener('rio:arrive', handler)
      import('./game/game').then((m) => m.stopGame())
    }
  }, [onArrive])

  return (
    <div id="game-stage" className="game-root">
      <div className="fx" id="blur" />
      <div className="fx" id="vig" />
      <div id="hud">
        <h1>El invierno te espera</h1>
        <div id="score">0 m · 0/12 corazones</div>
        <div id="kisses">Besos 0/5</div>
        <div id="progress">
          <div id="prog-fill" />
        </div>
      </div>
      <div id="help">
        Mantén pulsado hacia donde quieras ir, o usa las flechas / WASD. Espacio para saltar. En
        el aire: ← → giran, ↑ ↓ mortales.
      </div>
      <div id="toast" aria-live="polite" />
      <div id="chars">
        <button id="charBtn" type="button" aria-expanded="false">
          Personaje
        </button>
        <div id="charList">
          <button type="button" data-c="classic" className="on">
            Clásica
          </button>
          <button type="button" data-c="ice">
            Patinadora 3D
          </button>
        </div>
      </div>
      <div id="bar">
        <button type="button" data-k="Space">
          Saltar
        </button>
        <button type="button" data-k="Spin">
          Giro ← →
        </button>
        <button type="button" data-k="ArrowUp">
          Mortal ↑
        </button>
        <button type="button" data-k="ArrowDown">
          Mortal atrás ↓
        </button>
        <button type="button" data-k="KeyQ">
          Spagat Q
        </button>
        <button type="button" data-k="KeyE">
          Agarre E
        </button>
        <button type="button" data-k="KeyR">
          Estrella R
        </button>
        <button type="button" data-k="KeyF">
          Biellmann F
        </button>
      </div>
    </div>
  )
}
