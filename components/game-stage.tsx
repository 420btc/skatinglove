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
        <div id="score">0 m · BESO 0/4 · ♥ 0/6</div>
        <div id="progress">
          <div id="prog-fill" />
        </div>
      </div>
      <div id="toast" aria-live="polite" />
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
    </div>
  )
}
