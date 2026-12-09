'use client'

import { useEffect, useState } from 'react'

// Detecta si el dispositivo principal es táctil (móviles y tablets).
// En un PC con ratón devuelve false y la interfaz de escritorio no cambia.
export function useTouchUI() {
  const [touch, setTouch] = useState(false)

  useEffect(() => {
    const coarse = window.matchMedia('(pointer: coarse)')
    const noHover = window.matchMedia('(hover: none)')
    const update = () =>
      setTouch(coarse.matches || (noHover.matches && navigator.maxTouchPoints > 0))
    update()
    coarse.addEventListener?.('change', update)
    noHover.addEventListener?.('change', update)
    return () => {
      coarse.removeEventListener?.('change', update)
      noHover.removeEventListener?.('change', update)
    }
  }, [])

  return touch
}
