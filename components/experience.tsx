'use client'

import { useCallback, useState } from 'react'
import BladeIntro from '@/components/blade-intro'
import GameStage from '@/components/game-stage'
import MenuExperience from '@/components/menu-experience'
import Snowfall from '@/components/snowfall'
import ValeCinematic from '@/components/vale-cinematic'
import { startSoundtrack, fadeOutSoundtrack } from '@/lib/soundtrack'
import { primeWind } from '@/components/game/audio'
import { useTouchUI } from '@/lib/use-touch-ui'

type Phase = 'start' | 'blade' | 'skate' | 'vale' | 'menu'

function StartScreen({
  onStart,
  blade,
  leaving,
  onBladeDone,
  mobile,
}: {
  onStart: () => void
  blade: boolean
  leaving: boolean
  onBladeDone: () => void
  mobile: boolean
}) {
  return (
    <main
      className={`start-screen${leaving ? ' start-leaving' : ''}${mobile ? ' mobile-start' : ''}`}
    >
      <picture className="start-picture">
        <source
          media="(orientation: portrait) and (pointer: coarse)"
          srcSet="/vertical.jpg"
        />
        <img className="start-bg" src="/proyecto2.jpeg" alt="¿Qué hay para cenar?" />
      </picture>
      <div className="start-veil" />
      <Snowfall />
      <div className="start-content">
        <div className={`start-action${blade ? ' is-blade' : ''}`}>
          <button type="button" className="start-btn" onClick={onStart}>
            Empezar a...
          </button>
          {blade && <span className="start-blade-word">patinar sobre hielo.</span>}
          {blade && <BladeIntro onDone={onBladeDone} />}
        </div>
      </div>
      <a
        className="start-credit"
        href="https://carlosfr.es"
        target="_blank"
        rel="noopener noreferrer"
      >
        made by carlosfr.es
      </a>
    </main>
  )
}

export default function Experience() {
  const [phase, setPhase] = useState<Phase>('start')
  const [revealing, setRevealing] = useState(false)
  const [fading, setFading] = useState(false)
  const touchUI = useTouchUI()

  const begin = useCallback(() => {
    // la banda sonora arranca con el gesto del botón (autoplay permitido);
    // el viento de la intro se prepara aquí para que el navegador lo permita
    startSoundtrack()
    primeWind()
    setPhase('blade')
  }, [])

  const bladeDone = useCallback(() => {
    setRevealing(true)
    window.setTimeout(() => {
      setPhase('skate')
      window.dispatchEvent(new CustomEvent('rio:play'))
    }, 700)
  }, [])

  const handleArrive = useCallback(() => {
    // si el tema aún no ha acabado, se apaga con fundido al entrar al restaurante
    fadeOutSoundtrack(2.5)
    setFading(true)
    // tras el fundido negro se presenta el vale antes de abrir la sorpresa
    window.setTimeout(() => setPhase('vale'), 2700)
  }, [])

  const openSurprise = useCallback(() => setPhase('menu'), [])

  if (phase === 'vale') return <ValeCinematic onContinue={openSurprise} />

  if (phase === 'menu')
    return (
      <div className="menu-reveal">
        <MenuExperience />
      </div>
    )

  return (
    <>
      <div className="experience-base" />
      {(phase === 'blade' || phase === 'skate') && <GameStage onArrive={handleArrive} />}
      {(phase === 'start' || phase === 'blade') && (
        <StartScreen
          onStart={begin}
          blade={phase === 'blade'}
          leaving={revealing}
          onBladeDone={bladeDone}
          mobile={touchUI}
        />
      )}
      {fading && <div className="arrive-fade" />}
    </>
  )
}
