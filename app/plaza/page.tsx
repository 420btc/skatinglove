import type { Metadata } from 'next'
import GameStage from '@/components/game-stage'

export const metadata: Metadata = {
  title: 'La Plaza · pista de hielo',
  description: 'Pista de hielo cuadrada y siempre online: entra y patina con quien esté en la Plaza.',
}

export default function Page() {
  return <GameStage plaza />
}
