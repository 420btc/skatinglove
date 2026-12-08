'use client'

import { useEffect, useMemo, useRef } from 'react'
import type { CSSProperties } from 'react'

type Flake = {
  left: number
  size: number
  opacity: number
  blur: number
  duration: number
  swayDuration: number
  sway: number
  spin: number
  delay: number
}

// tres planos de profundidad: lejos (lento y difuso), medio y cerca (rápido y grande)
const LAYERS = [
  { key: 'far', count: 42, seed: 911, depth: [0, 0.34], parallax: 0.35 },
  { key: 'mid', count: 34, seed: 577, depth: [0.36, 0.68], parallax: 1 },
  { key: 'near', count: 26, seed: 233, depth: [0.7, 1], parallax: 1.9 },
] as const

function seeded(seed: number) {
  let a = seed
  return () => {
    a |= 0
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function buildFlakes(count: number, seed: number, min: number, max: number): Flake[] {
  const rnd = seeded(seed)
  return Array.from({ length: count }, () => {
    // profundidad: 0 = lejos, 1 = cerca de la pantalla
    const depth = min + rnd() * (max - min)
    return {
      left: rnd() * 100,
      size: 1.6 + depth * 7.4 + (rnd() < 0.12 ? 3.2 : 0),
      opacity: Math.min(0.94, 0.22 + depth * 0.52 + rnd() * 0.16),
      blur: (1 - depth) * 1.35,
      // caída un 10% más lenta (duración / 0.9)
      duration: (19 - depth * 10 + rnd() * 3.5) / 0.9,
      swayDuration: 3.2 + rnd() * 3.6,
      sway: 6 + depth * 24 + rnd() * 10,
      spin: (rnd() < 0.5 ? -1 : 1) * (50 + rnd() * 210),
      delay: -rnd() * 22,
    }
  })
}

export default function Snowfall({
  variant = 'dark',
}: {
  variant?: 'dark' | 'light'
}) {
  const ref = useRef<HTMLDivElement>(null)
  const layers = useMemo(
    () =>
      LAYERS.map((layer) => ({
        ...layer,
        flakes: buildFlakes(layer.count, layer.seed, layer.depth[0], layer.depth[1]),
      })),
    [],
  )

  // parallax con el puntero: cada plano se mueve a distinta escala
  useEffect(() => {
    const el = ref.current
    if (!el || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const onMove = (event: PointerEvent) => {
      const x = event.clientX / window.innerWidth - 0.5
      const y = event.clientY / window.innerHeight - 0.5
      el.style.setProperty('--snow-x', `${(-x * 30).toFixed(1)}px`)
      el.style.setProperty('--snow-y', `${(-y * 16).toFixed(1)}px`)
    }
    window.addEventListener('pointermove', onMove, { passive: true })
    return () => window.removeEventListener('pointermove', onMove)
  }, [])

  return (
    <div ref={ref} className={`snowfall snowfall-${variant}`} aria-hidden="true">
      {layers.map((layer) => (
        <div
          key={layer.key}
          className={`snow-depth snow-depth-${layer.key}`}
          style={{ '--k': layer.parallax } as CSSProperties}
        >
          {layer.flakes.map((flake, index) => {
            const fall: CSSProperties = {
              left: `${flake.left}%`,
              animationDuration: `${flake.duration.toFixed(2)}s`,
              animationDelay: `${flake.delay.toFixed(2)}s`,
            }
            const body = {
              width: `${flake.size.toFixed(2)}px`,
              height: `${flake.size.toFixed(2)}px`,
              opacity: flake.opacity,
              filter: flake.blur > 0.05 ? `blur(${flake.blur.toFixed(2)}px)` : undefined,
              animationDuration: `${flake.swayDuration.toFixed(2)}s`,
              animationDelay: `${flake.delay.toFixed(2)}s`,
              '--sway': `${flake.sway.toFixed(1)}px`,
              '--spin': `${flake.spin.toFixed(0)}deg`,
            } as CSSProperties
            return (
              <span key={index} className="snow-fall" style={fall}>
                <span className="snow-flake" style={body} />
              </span>
            )
          })}
        </div>
      ))}
    </div>
  )
}
