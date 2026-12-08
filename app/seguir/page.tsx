import type { Metadata } from 'next'
import GameStage from '@/components/game-stage'

export const metadata: Metadata = {
  title: 'Río sin final',
  description: 'Sigue patinando juntos, sin meta y sin reloj.',
}

export default function Page() {
  return <GameStage endless />
}
