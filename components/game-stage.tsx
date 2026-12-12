'use client'

import { useCallback, useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react'
import { ArrowUp, Check, Construction, SkipBack, SkipForward, Sparkles, Star, Users, X } from 'lucide-react'
import { useTouchUI } from '@/lib/use-touch-ui'
import { startEndlessSoundtrack } from '@/lib/soundtrack'
import MultiplayerPanel from '@/components/multiplayer-panel'
import GamepadPanel from '@/components/gamepad-panel'
import { useMultiplayer, mp } from '@/components/game/multiplayer'

// paleta del vestuario: los mismos tonos fríos del resto de menús
type WardrobePart = 'hoodie' | 'pants' | 'boots'
const WARDROBE_GROUPS: { key: WardrobePart; label: string; hint: string; colors: string[] }[] = [
  {
    key: 'hoodie',
    label: 'Sudadera',
    hint: 'Color principal',
    colors: ['#184acf', '#9fe3ff', '#7df9ff', '#b49bff', '#ffc8ec', '#ff8fc7', '#f5f0ff', '#0a0a0a', '#ffd166', '#7dffb0'],
  },
  {
    key: 'pants',
    label: 'Pantalón',
    hint: 'Color de la prenda',
    colors: ['#0a0a0a', '#2a2b33', '#3a3f52', '#f5f0ff', '#c3b2df', '#184acf', '#7f609c', '#8a2f4f', '#ffd166', '#7dffb0'],
  },
  {
    key: 'boots',
    label: 'Botas',
    hint: 'Detalle secundario',
    colors: ['#7f609c', '#9fe3ff', '#ff8fc7', '#f5f0ff', '#ffd166', '#7dffb0', '#ff6b6b', '#0a0a0a', '#184acf', '#b49bff'],
  },
]
const WARDROBE_COLOR_NAMES: Record<string, string> = {
  '#184acf': 'azul hielo',
  '#9fe3ff': 'celeste',
  '#7df9ff': 'turquesa',
  '#b49bff': 'violeta',
  '#ffc8ec': 'rosa claro',
  '#ff8fc7': 'rosa',
  '#f5f0ff': 'blanco',
  '#0a0a0a': 'negro',
  '#ffd166': 'ámbar',
  '#7dffb0': 'verde menta',
  '#2a2b33': 'grafito',
  '#3a3f52': 'pizarra',
  '#c3b2df': 'lila',
  '#7f609c': 'morado',
  '#8a2f4f': 'burdeos',
  '#ff6b6b': 'coral',
}

// icono de pista de hielo para el botón del mundo online
function RinkIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <rect x="2.5" y="4.5" width="19" height="15" rx="5" />
      <path d="M12 4.5v15" opacity=".5" />
      <circle cx="12" cy="12" r="3.2" />
    </svg>
  )
}

// icono de trineo para la bolita móvil que alterna entre patinar y deslizarse
function SledIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M4 15h12.5A3.5 3.5 0 0 0 20 11.5" />
      <path d="M6.5 15v-4.5h9V15" />
      <path d="M8.5 10.5V7h5v3.5" />
    </svg>
  )
}

export default function GameStage({
  onArrive,
  endless = false,
  sled = false,
  plaza = false,
}: {
  onArrive?: () => void
  endless?: boolean
  sled?: boolean
  plaza?: boolean
}) {
  const gameRef = useRef<any>(null)
  const menuOpenRef = useRef(false)
  const [menuOpen, setMenuOpen] = useState(false)
  const [meters, setMeters] = useState(0)
  const [hasSave, setHasSave] = useState(false)
  const [saveStatus, setSaveStatus] = useState('')
  const [sledOn, setSledOn] = useState(sled)
  // modo trineo activo (la página o haberlo cogido dentro de una sala)
  const [sledActive, setSledActive] = useState(sled)
  // sentado en el trineo de otro jugador de la sala
  const [sledSeat, setSledSeat] = useState(false)
  // pareja de la mano activa: muestra la bola roja «Soltar»
  const [duoHand, setDuoHand] = useState(false)
  const touchUI = useTouchUI()
  const [wheelMode, setWheelMode] = useState<'' | 'tricks' | 'park' | 'routines'>('')
  const wheelHoldRef = useRef<number | null>(null)
  const [mobileHint, setMobileHint] = useState(false)
  const [mpOpen, setMpOpen] = useState(false)
  const [padOpen, setPadOpen] = useState(false)
  const [connectedTick, setConnectedTick] = useState(false)
  const prevMpStatus = useRef<string>('idle')
  const mpState = useMultiplayer()
  // vestuario: el motor abre la cinemática al tocar tres veces a la patinadora
  const [wardrobeOpen, setWardrobeOpen] = useState(false)
  const [wardrobeColors, setWardrobeColors] = useState<Record<WardrobePart, string>>({
    hoodie: '#184acf',
    pants: '#0a0a0a',
    boots: '#7f609c',
  })

  useEffect(() => {
    let alive = true
    if (endless || plaza) startEndlessSoundtrack()
    import('./game/game').then((m) => {
      if (!alive) return
      gameRef.current = m
      m.startGame({ endless, sled, plaza })
      if (endless) setHasSave(m.hasEndlessCheckpoint())
      // la Plaza es siempre online: al entrar se busca sala automáticamente
      if (plaza) mp.autoJoinPlaza()
    })
    const handler = () => onArrive?.()
    if (onArrive) window.addEventListener('rio:arrive', handler)
    return () => {
      alive = false
      if (onArrive) window.removeEventListener('rio:arrive', handler)
      gameRef.current = null
      mp.stopPlazaAuto()
      import('./game/game').then((m) => m.stopGame())
    }
  }, [onArrive, endless, sled, plaza])

  // el motor puede montar o bajar del trineo (rueda o asiento compartido):
  // se sincroniza el estado para que la bolita y la rueda cambien solas.
  // También se vigila la pareja de la mano para mostrar el botón de soltarse.
  useEffect(() => {
    if (!endless && !plaza) return
    const id = window.setInterval(() => {
      const m = gameRef.current
      if (!m) return
      if (endless) {
        const riding = m.isSledRiding() ?? false
        const seated = m.isSledPassenger() ?? false
        setSledOn(riding)
        setSledSeat(seated)
        setSledActive(riding || seated)
      }
      setDuoHand(m.isHoldingHands?.() ?? false)
    }, 250)
    return () => window.clearInterval(id)
  }, [endless, plaza])

  const toggleMenu = useCallback(
    (open?: boolean) => {
      if (!endless) return
      const next = typeof open === 'boolean' ? open : !menuOpenRef.current
      menuOpenRef.current = next
      setMenuOpen(next)
      if (next) {
        gameRef.current?.endMobileWheel(false)
      }
      gameRef.current?.setEndlessPaused(next)
      if (next) {
        setMeters(gameRef.current?.getEndlessMeters() ?? 0)
        setHasSave(gameRef.current?.hasEndlessCheckpoint() ?? false)
        const riding = gameRef.current?.isSledRiding() ?? false
        const seated = gameRef.current?.isSledPassenger() ?? false
        setSledOn(riding)
        setSledSeat(seated)
        setSledActive(riding || seated)
        setSaveStatus('')
      }
    },
    [endless, sled],
  )

  // el motor avisa al abrir o cerrar la cinemática del vestuario
  useEffect(() => {
    const onWardrobe = (event: Event) => {
      const detail = (event as CustomEvent).detail || {}
      setWardrobeOpen(!!detail.open)
      if (detail.open && detail.colors)
        setWardrobeColors((prev) => ({ ...prev, ...detail.colors }))
    }
    window.addEventListener('rio:wardrobe', onWardrobe)
    return () => window.removeEventListener('rio:wardrobe', onWardrobe)
  }, [])

  const pickWardrobeColor = useCallback((part: WardrobePart, color: string) => {
    setWardrobeColors((prev) => ({ ...prev, [part]: color }))
    gameRef.current?.setWardrobeColor?.(part, color)
  }, [])

  const closeWardrobePanel = useCallback(() => {
    setWardrobeOpen(false)
    gameRef.current?.closeWardrobe?.()
  }, [])

  const resetWardrobePanel = useCallback(() => {
    const colors = gameRef.current?.resetWardrobe?.()
    if (colors) setWardrobeColors((prev) => ({ ...prev, ...colors }))
  }, [])

  const openMultiplayer = useCallback(() => {
    if (!endless && !plaza) return
    toggleMenu(false)
    document.getElementById('charList')?.classList.remove('open')
    document.getElementById('charBtn')?.setAttribute('aria-expanded', 'false')
    setMpOpen(true)
    gameRef.current?.setEndlessPaused(true)
  }, [endless, plaza, toggleMenu])

  const closeMultiplayer = useCallback(() => {
    setMpOpen(false)
    if (!menuOpenRef.current) gameRef.current?.setEndlessPaused(false)
  }, [])

  // sala conectada con el panel abierto: se cierra solo y confirma con el tick verde
  useEffect(() => {
    const prev = prevMpStatus.current
    prevMpStatus.current = mpState.status
    if (mpOpen && prev !== 'joined' && mpState.status === 'joined') {
      closeMultiplayer()
      setConnectedTick(true)
    } else if (plaza && prev !== 'joined' && mpState.status === 'joined') {
      setConnectedTick(true)
    }
  }, [mpState.status, mpOpen, plaza, closeMultiplayer])

  // el tick se oculta solo pasados unos instantes
  useEffect(() => {
    if (!connectedTick) return
    const id = window.setTimeout(() => setConnectedTick(false), 1500)
    return () => window.clearTimeout(id)
  }, [connectedTick])

  useEffect(() => {
    if (!endless && !plaza) return
    const onKey = (e: KeyboardEvent) => {
      if (e.code === 'Escape') {
        e.preventDefault()
        if (mpOpen) closeMultiplayer()
        else toggleMenu()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [endless, plaza, toggleMenu, mpOpen, closeMultiplayer])

  useEffect(() => {
    if (!menuOpen) return
    const id = window.setInterval(() => setMeters(gameRef.current?.getEndlessMeters() ?? 0), 300)
    return () => window.clearInterval(id)
  }, [menuOpen])

  // en móvil el panel de ajustes se cierra al tocar fuera de él
  useEffect(() => {
    if (!touchUI) return
    const onPointerDown = (event: PointerEvent) => {
      const list = document.getElementById('charList')
      if (!list?.classList.contains('open')) return
      const zone = document.getElementById('chars')
      if (zone && event.target instanceof Node && zone.contains(event.target)) return
      list.classList.remove('open')
      document.getElementById('charBtn')?.setAttribute('aria-expanded', 'false')
      zone?.classList.remove('show')
    }
    document.addEventListener('pointerdown', onPointerDown)
    return () => document.removeEventListener('pointerdown', onPointerDown)
  }, [touchUI])

  // pista táctil breve: tras la cinemática de entrada o al arrancar el infinito
  useEffect(() => {
    if (!touchUI) return
    const delay = endless || plaza ? 300 : 8600
    const show = window.setTimeout(() => setMobileHint(true), delay)
    const hide = window.setTimeout(() => setMobileHint(false), delay + 6000)
    return () => {
      window.clearTimeout(show)
      window.clearTimeout(hide)
    }
  }, [touchUI, endless, plaza])

  function closeCharMenu() {
    document.getElementById('charList')?.classList.remove('open')
    document.getElementById('charBtn')?.setAttribute('aria-expanded', 'false')
    document.getElementById('chars')?.classList.remove('show')
  }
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
  function runMobileAction(action: string) {
    gameRef.current?.triggerMobileAction(action)
  }
  // bolita táctil: coge el trineo o bájate para volver a los trucos
  function toggleSled() {
    const m = gameRef.current
    if (!m) return
    const next = !((m.isSledRiding() ?? false) || (m.isSledPassenger() ?? false))
    m.setSledRide(next)
    if (next) setSledActive(true)
    setSledSeat(false)
    setSledOn(next)
  }
  // bola roja «Soltar»: libera la pareja de la mano al instante
  function releasePartner() {
    gameRef.current?.releaseHands?.()
    setDuoHand(false)
  }
  // rueda radial táctil: mantener pulsado, mover el dedo y soltar para elegir
  function wheelDown(mode: 'tricks' | 'park' | 'routines', e: ReactPointerEvent<HTMLButtonElement>) {
    if (wheelHoldRef.current !== null) return
    const m = gameRef.current
    const opened =
      mode === 'tricks'
        ? m?.beginMobileTrickWheel()
        : mode === 'park'
          ? m?.beginMobileParkWheel()
          : m?.beginMobileRoutineWheel()
    if (!opened) return
    wheelHoldRef.current = e.pointerId
    setWheelMode(mode)
    e.currentTarget.setPointerCapture(e.pointerId)
  }
  function wheelMove(e: ReactPointerEvent<HTMLButtonElement>) {
    if (wheelHoldRef.current !== e.pointerId) return
    gameRef.current?.moveMobileWheel(e.clientX, e.clientY)
  }
  function wheelUp(e: ReactPointerEvent<HTMLButtonElement>) {
    if (wheelHoldRef.current !== e.pointerId) return
    wheelHoldRef.current = null
    setWheelMode('')
    gameRef.current?.endMobileWheel(true)
  }
  function wheelCancel(e: ReactPointerEvent<HTMLButtonElement>) {
    if (wheelHoldRef.current !== e.pointerId) return
    wheelHoldRef.current = null
    setWheelMode('')
    gameRef.current?.endMobileWheel(false)
  }

  return (
    <div
      id="game-stage"
      className={`${endless ? 'game-root endless' : plaza ? 'game-root plaza' : 'game-root'}${touchUI ? ' game-mobile' : ''}${wardrobeOpen ? ' wardrobe-open' : ''}`}
    >
      <div className="fx" id="blur" />
      <div className="fx" id="vig" />
      <div id="cine-fade" aria-hidden="true" />
      <div id="hud">
        <h1>El invierno te espera</h1>
        {!endless && !plaza && <div id="hearts">♥ 0 / 13</div>}
        {!endless && !plaza && (
          <div id="score">
            <span id="score-dist">0 m</span>
            <span id="beso" aria-label="Letras BESO">
              <span className="wl">B</span>
              <span className="wl">E</span>
              <span className="wl">S</span>
              <span className="wl">O</span>
            </span>
          </div>
        )}
        {!endless && !plaza && (
          <div id="progress">
            <div id="prog-fill" />
          </div>
        )}
        {endless && <div id="biome">{sled ? 'Pendiente helada' : 'Bosque helado'}</div>}
        {plaza && (
          <div id="biome">
            {mpState.status === 'joined'
              ? `Plaza de hielo · ${mpState.players.filter((p) => p.online).length}/4`
              : 'Plaza de hielo · emparejando…'}
          </div>
        )}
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
        {endless && (
          <div id="hud-badges">
            <button id="sky-clock" type="button" aria-label="Cambiar la hora y la luz">
              <span id="sky-clock-dot" aria-hidden="true" />
              <span className="sky-clock-copy">
                <span id="sky-clock-label">Hora</span>
                <span id="sky-clock-time">08:29</span>
              </span>
            </button>
            <div id="hanna-widget" aria-live="polite">
              <span id="hanna-face" aria-hidden="true">
                <img id="hanna-face-img" alt="" />
              </span>
              <span className="hanna-copy">
                <span id="hanna-mood">Feliz</span>
                <span className="hanna-hunger" aria-hidden="true">
                  <i id="hanna-hunger-fill" />
                </span>
                <span id="hanna-bones" aria-label="Huesos para Hanna">
                  <svg viewBox="0 0 32 16" aria-hidden="true">
                    <circle cx="6" cy="5" r="4" />
                    <circle cx="6" cy="11" r="4" />
                    <circle cx="26" cy="5" r="4" />
                    <circle cx="26" cy="11" r="4" />
                    <rect x="6" y="5.5" width="20" height="5" rx="2.5" />
                  </svg>
                  <b id="hanna-bone-count">0</b>
                </span>
              </span>
            </div>
            {(mpState.status === 'joined' || mpState.status === 'reconnecting') && (
              <button
                id="mp-badge"
                type="button"
                onClick={openMultiplayer}
                aria-label="Abrir la sala multijugador"
              >
                <span className={`mp-live-dot${mpState.status === 'reconnecting' ? ' waiting' : ''}`} />
                <span className="mp-badge-code">{mpState.room?.name ?? 'SALA'}</span>
                <span className="mp-badge-count">
                  <Users aria-hidden="true" />
                  {mpState.players.filter((p) => p.online).length}
                </span>
              </button>
            )}
          </div>
        )}
        {plaza && (
          <div id="hud-badges">
            <button
              id="mp-badge"
              type="button"
              onClick={openMultiplayer}
              aria-label="Abrir la sala automática de la Plaza"
              title="Sala automática de la Plaza"
            >
              <span className={`mp-live-dot${mpState.status === 'joined' ? '' : ' waiting'}`} />
              <span className="mp-badge-code">
                {mpState.room?.name ?? (mpState.status === 'joined' ? 'PLAZA' : 'Emparejando…')}
              </span>
              <span className="mp-badge-count">
                <Users aria-hidden="true" />
                {mpState.players.filter((p) => p.online).length}
              </span>
            </button>
          </div>
        )}
      </div>
      <div id="toast" aria-live="polite" />
      {endless && <div id="hanna-ring" aria-hidden="true" />}
      {endless && (
        <div id="hanna-food" aria-hidden="true">
          <svg viewBox="0 0 32 16">
            <circle cx="6" cy="5" r="4" />
            <circle cx="6" cy="11" r="4" />
            <circle cx="26" cy="5" r="4" />
            <circle cx="26" cy="11" r="4" />
            <rect x="6" y="5.5" width="20" height="5" rx="2.5" />
          </svg>
        </div>
      )}
      {(endless || plaza) && (
        <div id="duo-ring" aria-hidden="true">
          <svg viewBox="0 0 24 24">
            <path d="M12 21s-7.2-4.7-9.4-8.3C.8 9.5 2.1 5.7 5.6 5c2-.4 3.9.5 4.9 2.1C11.5 5.5 13.4 4.6 15.4 5c3.5.7 4.8 4.5 3 7.7C16.2 16.3 12 21 12 21z" />
          </svg>
        </div>
      )}
      {(endless || plaza) && connectedTick && (
        <div id="mp-connected" role="status" aria-live="polite" aria-label="Conectado a la sala">
          <Check aria-hidden="true" />
        </div>
      )}
      {!touchUI && duoHand && (
        <button id="duo-release" type="button" onClick={releasePartner} aria-label="Soltar a tu pareja">
          <X aria-hidden="true" />
          <span>Soltar</span>
        </button>
      )}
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
        <div className="tut-label">{sledActive ? 'Clic derecho · Trineo' : 'Clic derecho · Trucos'}</div>
      </div>
      <div id="trick-menu" aria-hidden="true">
        <svg
          id="trick-sub-link"
          className="trick-sub-link"
          viewBox="0 0 100 100"
          preserveAspectRatio="none"
          aria-hidden="true"
        >
          <line x1="6.68" y1="42.36" x2="-1.67" y2="34.32" />
        </svg>
        <svg
          id="trick-sub-star-link"
          className="trick-sub-link"
          viewBox="0 0 100 100"
          preserveAspectRatio="none"
          aria-hidden="true"
        >
          <line x1="93.31" y1="42.36" x2="103.97" y2="48.14" />
        </svg>
        <div className="trick-row on">Spagat</div>
        <div className="trick-row">Agarre</div>
        <div className="trick-row">Estrella</div>
        <div className="trick-row">Biellmann</div>
        <div className="trick-row">Espiral</div>
        <div className="trick-row">Mortal</div>
        <div className="trick-row">Camel</div>
        <div className="trick-row">Sentada</div>
        <div className="trick-row">Giro 360</div>
        <div id="trick-sub" className="trick-sub" aria-hidden="true">360</div>
        <div id="trick-sub-star" className="trick-sub" aria-hidden="true">360</div>
        <div className="trick-hint">
          <span className="hint-pc">Mueve el ratón · Clic izq.</span>
          <span className="hint-touch">Arrastra y suelta</span>
        </div>
      </div>
      {endless && (
        <div id="park-menu" aria-hidden="true">
          <div className="trick-row on">Barra de grind</div>
          <div className="trick-row">Quarter</div>
          <div className="trick-hint">
            <span className="hint-pc">Mueve el ratón · Clic izq.</span>
            <span className="hint-touch">Arrastra y suelta</span>
          </div>
        </div>
      )}
      {endless && (
        <div id="routine-menu" aria-hidden="true">
          <div className="trick-row on">Clásica</div>
          <div className="trick-row">Tornado</div>
          <div className="trick-row">Estrella</div>
          <div className="trick-hint">
            <span className="hint-pc">10-15 s · Esc cancela</span>
            <span className="hint-touch">Arrastra y suelta</span>
          </div>
        </div>
      )}
      {endless && (
        <div id="park-tut" aria-hidden="true">
          Clic central · Skatepark
          <br />
          Doble clic central · Rutinas
        </div>
      )}
      <div id="chars">
        <button id="charBtn" type="button" aria-expanded="false">
          Menu
        </button>
        <div id="charList">
          {endless && (
            <button id="finite-jump" type="button" className="menu-wide" onClick={exitRun}>
              Mundo finito
            </button>
          )}
          {!endless && !plaza && (
            <button
              id="endless-jump"
              type="button"
              className="menu-wide"
              onClick={() => {
                window.location.href = '/seguir'
              }}
            >
              <span className="world-glif" aria-hidden="true">
                ∞
              </span>
              <span className="world-name">Mundo infinito</span>
              <span className="world-net" aria-hidden="true">
                <i />
                Online
              </span>
            </button>
          )}
          {plaza && (
            <>
              <button
                id="endless-jump"
                type="button"
                className="menu-wide"
                onClick={() => {
                  window.location.href = '/seguir'
                }}
              >
                <span className="world-glif" aria-hidden="true">
                  ∞
                </span>
                <span className="world-name">Mundo infinito</span>
                <span className="world-net" aria-hidden="true">
                  <i />
                  Online
                </span>
              </button>
              <button id="finite-jump" type="button" className="menu-wide" onClick={exitRun}>
                <span className="world-name">Mundo finito</span>
              </button>
            </>
          )}
          {!plaza && (
            <button
              id="plaza-jump"
              type="button"
              className="menu-wide"
              onClick={() => {
                window.location.href = '/plaza'
              }}
            >
              <span className="world-glif" aria-hidden="true">
                <RinkIcon />
              </span>
              <span className="world-name">Pista de Hielo</span>
              <span className="world-net" aria-hidden="true">
                <i />
                Online
              </span>
            </button>
          )}
          <div className="ice-title">Música</div>
          <div className="music-actions">
            <button id="music-toggle" type="button">
              Pausar música
            </button>
            <button id="music-restart" type="button">
              Reiniciar música
            </button>
          </div>
          <div className="music-skip">
            <button id="music-prev" type="button" aria-label="Canción anterior" title="Canción anterior">
              <SkipBack className="size-3.5" />
            </button>
            <button id="music-next" type="button" aria-label="Canción siguiente" title="Canción siguiente">
              <SkipForward className="size-3.5" />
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
          <div className="ice-title">Juego</div>
          <div className="menu-grid">
            {!touchUI && (
              <button
                id="pad-open"
                type="button"
                onClick={() => {
                  document.getElementById('charList')?.classList.remove('open')
                  document.getElementById('charBtn')?.setAttribute('aria-expanded', 'false')
                  document.getElementById('chars')?.classList.remove('show')
                  setPadOpen(true)
                }}
              >
                Mando
              </button>
            )}
            {endless && !touchUI && (
              <button
                id="run-open"
                type="button"
                onClick={() => {
                  document.getElementById('charList')?.classList.remove('open')
                  document.getElementById('charBtn')?.setAttribute('aria-expanded', 'false')
                  toggleMenu(true)
                }}
              >
                Partida
              </button>
            )}
            {touchUI && endless && (
              <>
                <button type="button" onClick={saveNow}>
                  Guardar partida
                </button>
                <button
                  type="button"
                  disabled={!hasSave}
                  onClick={() => {
                    closeCharMenu()
                    loadNow()
                  }}
                >
                  Cargar partida
                </button>
                <button
                  type="button"
                  onClick={() => {
                    closeCharMenu()
                    restartNow()
                  }}
                >
                  Empezar de nuevo
                </button>
                <button type="button" onClick={exitRun}>
                  Volver al inicio
                </button>
              </>
            )}
            {(endless || plaza) && (
              <button id="mp-open" type="button" onClick={openMultiplayer}>
                {plaza ? 'Sala de la Plaza' : 'Multijugador'}
              </button>
            )}
            <button
              id="light-open"
              type="button"
              className={touchUI && !endless ? 'menu-wide' : undefined}
            >
              {endless ? 'Luz y hora' : 'Luz'}
            </button>
            {endless && !touchUI && (
              <button
                type="button"
                className="menu-wide"
                onClick={() => {
                  document.getElementById('charList')?.classList.remove('open')
                  document.getElementById('charBtn')?.setAttribute('aria-expanded', 'false')
                  document.getElementById('chars')?.classList.remove('show')
                  // fuera de una sala, el trineo vive en su propia variante del río
                  if (!sled && !mpState.selfId) {
                    window.location.href = '/seguir?sled=1'
                    return
                  }
                  const riding = gameRef.current?.isSledRiding() ?? false
                  const seated = gameRef.current?.isSledPassenger() ?? false
                  const next = !(riding || seated)
                  gameRef.current?.setSledRide(next)
                  setSledOn(next)
                  setSledSeat(false)
                  if (next) setSledActive(true)
                }}
              >
                {sledOn || sledSeat
                  ? 'Bajarse del trineo'
                  : sled || mpState.selfId
                    ? 'Coger el trineo'
                    : 'Bajar en trineo'}
              </button>
            )}
            {!endless && !plaza && (
              <button id="teleport" type="button" className="menu-wide">
                Ir al restaurante
              </button>
            )}
          </div>
          {touchUI && endless && saveStatus && (
            <p className="endless-status">{saveStatus}</p>
          )}
          <div id="atmo-editor">
            <div className="ice-title">Niebla</div>
            <label className="ice-row">
              Activar
              <input id="fog-on" type="checkbox" />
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
              <input id="dof-on" type="checkbox" defaultChecked />
            </label>
            <label className="ice-row">
              Modo
              <select id="dof-mode" defaultValue="bokeh">
                <option value="bokeh">Bokeh (actual)</option>
                <option value="coc">CoC rápido</option>
              </select>
            </label>
            <label className="ice-row">
              Enfoque
              <input
                id="dof-focus"
                type="range"
                min="5"
                max="100"
                step="1"
                defaultValue="36"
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
                defaultValue="51"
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
                defaultValue="68"
              />
            </label>
            <label className="ice-row" id="dof-density-row">
              Densidad CoC
              <input
                id="dof-density"
                type="range"
                min="0"
                max="300"
                step="5"
                defaultValue="100"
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
                defaultValue="95"
              />
            </label>
            <label className="ice-row" id="dof-focus-row">
              Ver foco
              <input id="dof-focus-view" type="checkbox" />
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
              <input id="ice-mid" type="color" defaultValue="#82a5bf" />
            </label>
            <label className="ice-row">
              Fondo
              <input id="ice-deep" type="color" defaultValue="#4674a4" />
            </label>
            <label className="ice-row">
              Opacidad
              <input
                id="ice-opacity"
                type="range"
                min="0.4"
                max="1"
                step="0.01"
                defaultValue="0.97"
              />
            </label>
            <button id="ice-save" type="button">
              Guardar
            </button>
            <button id="copy-settings" type="button">
              Copiar parámetros
            </button>
            <span id="ice-status" />
          </div>
        </div>
      </div>
      <div id="light-panel" aria-hidden="true">
        <div className="light-card" role="dialog" aria-modal="true" aria-label="Luz y hora">
          <div className="light-head">
            <div>
              <p className="light-eyebrow">Atmósfera</p>
              <h2 className="light-title">{endless ? 'Luz y hora' : 'Luz'}</h2>
            </div>
            <button id="light-close" type="button" aria-label="Cerrar el panel de luz">
              ×
            </button>
          </div>
          {endless && (
            <>
          <div className="light-quick">
            <button id="light-dawn" type="button">
              Amanecer
            </button>
            <button id="light-noon" type="button">
              Mediodía
            </button>
            <button id="light-dusk" type="button">
              Atardecer
            </button>
            <button id="light-night" type="button">
              Noche
            </button>
          </div>
          <div className="light-section">
            <div className="ice-title">Hora</div>
            <label className="light-field">
              <span className="light-label">
                Hora del día <b id="light-hour-value">08:29</b>
              </span>
              <input id="light-hour" type="range" min="0" max="24" step="0.25" defaultValue="8.5" />
            </label>
            <label className="ice-row">
              Paso del día y noche
              <input id="light-cycle" type="checkbox" />
            </label>
            <label className="light-field">
              <span className="light-label">
                Velocidad <b id="light-speed-value">1.0×</b>
              </span>
              <input id="light-speed" type="range" min="0.5" max="6" step="0.5" defaultValue="1" />
            </label>
          </div>
          </>
        )}
          <div className="light-section">
            <div className="ice-title">Sol y sombras</div>
            <label className="light-field">
              <span className="light-label">
                Altura <b id="light-elev-value">41°</b>
              </span>
              <input id="light-elev" type="range" min="-68" max="68" step="1" defaultValue="41" />
            </label>
            <label className="light-field">
              <span className="light-label">
                Ángulo <b id="light-az-value">189°</b>
              </span>
              <input id="light-az" type="range" min="0" max="360" step="1" defaultValue="189" />
            </label>
            <label className="light-field">
              <span className="light-label">
                Intensidad <b id="light-sun-value">1.15</b>
              </span>
              <input id="light-sun" type="range" min="0" max="3" step="0.05" defaultValue="1.15" />
            </label>
            <label className="ice-row">
              Color del sol
              <input id="light-color" type="color" defaultValue="#ffe9cf" />
            </label>
          </div>
          <div className="light-section">
            <div className="ice-title">Ambiente y hielo</div>
            <label className="light-field">
              <span className="light-label">
                Ambiente <b id="light-ambient-value">0.55</b>
              </span>
              <input id="light-ambient" type="range" min="0" max="2" step="0.05" defaultValue="0.55" />
            </label>
            <label className="ice-row">
              Color del cielo
              <input id="light-sky" type="color" defaultValue="#2f4463" />
            </label>
            <label className="light-field">
              <span className="light-label">
                Emisión del hielo <b id="light-glow-value">55%</b>
              </span>
              <input id="light-glow" type="range" min="0" max="1" step="0.01" defaultValue="0.55" />
            </label>
          </div>
          <div className="light-actions">
            <button id="light-save" type="button">
              Guardar
            </button>
            <button id="light-copy" type="button">
              Copiar luz
            </button>
          </div>
          <button id="light-reset" type="button" className="light-reset">
            Restaurar luz original
          </button>
          <span id="light-status" />
          <p className="light-note">
            {endless
              ? 'Restaurar vuelve a la luz de día original y desactiva el ciclo. Se guarda solo en este dispositivo.'
              : 'Restaurar vuelve a la luz original. Se guarda solo en este dispositivo.'}
          </p>
        </div>
      </div>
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
              <button type="button" id="light-open-endless" onClick={() => toggleMenu(false)}>
                Luz y hora
              </button>
              <button type="button" onClick={openMultiplayer}>
                Multijugador · salas
              </button>
              {!touchUI && (
                <button
                  type="button"
                  onClick={() => {
                    // en una sala el mundo es el mismo: se coge el trineo sin
                    // recargar la página para no perder la conexión
                    if (!sled && !mpState.selfId) {
                      window.location.href = '/seguir?sled=1'
                      return
                    }
                    const riding = gameRef.current?.isSledRiding() ?? false
                    const seated = gameRef.current?.isSledPassenger() ?? false
                    const next = !(riding || seated)
                    gameRef.current?.setSledRide(next)
                    setSledOn(next)
                    setSledSeat(false)
                    if (next) setSledActive(true)
                    toggleMenu(false)
                  }}
                >
                  {sledOn || sledSeat
                    ? 'Bajarse del trineo'
                    : sled || mpState.selfId
                      ? 'Coger el trineo'
                      : 'Bajar en trineo'}
                </button>
              )}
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
      {(endless || plaza) && wardrobeOpen && (
        <div id="wardrobe-menu">
          <aside className="wardrobe-panel" role="dialog" aria-label="Vestuario">
            <button
              type="button"
              className="wardrobe-close"
              onClick={closeWardrobePanel}
              aria-label="Cerrar el vestuario"
            >
              <X aria-hidden="true" />
            </button>
            <p className="wardrobe-eyebrow">Vestuario</p>
            <h2 className="wardrobe-title">A tu gusto</h2>
            <p className="wardrobe-note">Elige los colores y mírate de cerca.</p>
            {WARDROBE_GROUPS.map((group) => (
              <section className="wardrobe-group" key={group.key}>
                <div className="wardrobe-group-head">
                  <span
                    className="wardrobe-dot"
                    style={{
                      background: wardrobeColors[group.key],
                      boxShadow: `0 0 10px ${wardrobeColors[group.key]}`,
                    }}
                  />
                  <span className="wardrobe-label">{group.label}</span>
                  <span className="wardrobe-hint">{group.hint}</span>
                </div>
                <div className="wardrobe-swatches">
                  {group.colors.map((color) => (
                    <button
                      key={color}
                      type="button"
                      className={`wardrobe-swatch${wardrobeColors[group.key] === color ? ' on' : ''}`}
                      style={{ color, background: color }}
                      onClick={() => pickWardrobeColor(group.key, color)}
                      aria-label={`${group.label}: ${WARDROBE_COLOR_NAMES[color] || color}`}
                      aria-pressed={wardrobeColors[group.key] === color}
                      title={WARDROBE_COLOR_NAMES[color] || color}
                    />
                  ))}
                </div>
              </section>
            ))}
            <div className="wardrobe-footer">
              <button type="button" className="wardrobe-reset" onClick={resetWardrobePanel}>
                Restaurar
              </button>
              <button type="button" className="wardrobe-done" onClick={closeWardrobePanel}>
                Volver a patinar
              </button>
            </div>
          </aside>
        </div>
      )}
      {(endless || plaza) && mpOpen && (
        <MultiplayerPanel onClose={closeMultiplayer} plaza={plaza} />
      )}
      {!touchUI && padOpen && <GamepadPanel onClose={() => setPadOpen(false)} />}
      {touchUI && (
        <>
          <div className="mobile-actions" role="group" aria-label="Controles táctiles">
            <div className="ma-row">
              {endless && !duoHand && (
                <button
                  type="button"
                  className="ma-btn ma-mini"
                  onClick={toggleSled}
                  aria-label={
                    sledActive
                      ? 'Bajarse del trineo y volver a los trucos'
                      : 'Coger el trineo'
                  }
                >
                  {sledActive ? <Sparkles aria-hidden="true" /> : <SledIcon />}
                  <span>{sledActive ? 'Trucos' : 'Trineo'}</span>
                </button>
              )}
              {duoHand && (
                <button
                  type="button"
                  className="ma-btn ma-mini ma-release"
                  onClick={releasePartner}
                  aria-label="Soltar a tu pareja"
                >
                  <X aria-hidden="true" />
                  <span>Soltar</span>
                </button>
              )}
              <button
                type="button"
                className={`ma-btn ma-tricks${wheelMode === 'tricks' ? ' holding' : ''}`}
                onPointerDown={(e) => wheelDown('tricks', e)}
                onPointerMove={wheelMove}
                onPointerUp={wheelUp}
                onPointerCancel={wheelCancel}
                aria-label={sledActive ? 'Mantén pulsado para elegir animación de trineo' : 'Mantén pulsado para elegir truco'}
              >
                {sledActive ? <SledIcon /> : <Sparkles aria-hidden="true" />}
                <span>{sledActive ? 'Trineo' : 'Trucos'}</span>
              </button>
              {endless && (
                <button
                  type="button"
                  className={`ma-btn${wheelMode === 'routines' ? ' holding' : ''}`}
                  onPointerDown={(e) => wheelDown('routines', e)}
                  onPointerMove={wheelMove}
                  onPointerUp={wheelUp}
                  onPointerCancel={wheelCancel}
                  aria-label="Mantén pulsado para elegir rutina automática"
                >
                  <Star aria-hidden="true" />
                  <span>Rutinas</span>
                </button>
              )}
            </div>
            <div className="ma-row">
              {endless && (
                <button
                  type="button"
                  className={`ma-btn${wheelMode === 'park' ? ' holding' : ''}`}
                  onPointerDown={(e) => wheelDown('park', e)}
                  onPointerMove={wheelMove}
                  onPointerUp={wheelUp}
                  onPointerCancel={wheelCancel}
                  aria-label="Mantén pulsado para colocar una pieza de skatepark"
                >
                  <Construction aria-hidden="true" />
                  <span>Park</span>
                </button>
              )}
              <button
                type="button"
                className="ma-btn ma-jump"
                onClick={() => runMobileAction('jump')}
                aria-label="Saltar"
              >
                <ArrowUp aria-hidden="true" />
                <span>Salto</span>
              </button>
            </div>
          </div>
          {mobileHint && !wheelMode && (
            <div className="mobile-hint" role="status">
              {sledActive
                ? 'Arrastra para bajar · mantén Trineo'
                : 'Arrastra para patinar · mantén Trucos'}
            </div>
          )}
        </>
      )}
    </div>
  )
}
