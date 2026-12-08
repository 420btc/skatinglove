'use client'

import { useCallback, useState } from 'react'
import GameStage from '@/components/game-stage'
import MenuExperience from '@/components/menu-experience'

type Phase = 'start' | 'skate' | 'menu'

function StartScreen({ onStart, leaving }: { onStart: () => void; leaving: boolean }) {
  return (
    <main className={`start-screen${leaving ? ' start-leaving' : ''}`}>
      <img className="start-bg" src="/images/alejandra-luna.jpg" alt="" />
      <div className="start-veil" />
      <div className="start-content">
        <p className="start-eyebrow">Una noche para Alejandra</p>
        <h1 className="start-title">
          Polonia
          <br />
          <em>sin patinar</em>
        </h1>
        <p className="start-sub">
          No pudimos patinar en Polonia, así que te traje el hielo aquí. Sigue la estela y los
          corazones azules hasta la mesa para dos.
        </p>
        <button type="button" className="start-btn" onClick={onStart}>
          Empezar a patinar
        </button>
      </div>
    </main>
  )
}

export default function Experience() {
  const [phase, setPhase] = useState<Phase>('start')
  const [launching, setLaunching] = useState(false)
  const [fading, setFading] = useState(false)

  const begin = useCallback(() => {
    setLaunching(true)
    setPhase('skate')
    window.setTimeout(() => setLaunching(false), 1500)
  }, [])

  const handleArrive = useCallback(() => {
    setFading(true)
    window.setTimeout(() => setPhase('menu'), 2700)
  }, [])

  if (phase === 'menu')
    return (
      <div className="menu-reveal">
        <MenuExperience />
      </div>
    )

  return (
    <>
      {phase === 'skate' && <GameStage onArrive={handleArrive} />}
      {(phase === 'start' || launching) && <StartScreen onStart={begin} leaving={launching} />}
      {fading && <div className="arrive-fade" />}
    </>
  )
}
