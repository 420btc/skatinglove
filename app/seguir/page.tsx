import type { Metadata } from 'next'
import GameStage from '@/components/game-stage'

export const metadata: Metadata = {
  title: 'Río sin final',
  description: 'Sigue patinando juntos, sin meta y sin reloj.',
}

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ sled?: string }>
}) {
  const sp = await searchParams
  return <GameStage endless sled={sp?.sled === '1'} />
}
