import { NextResponse } from 'next/server'
import { writeFile } from 'fs/promises'
import path from 'path'

const HEX = /^#[0-9a-f]{6}$/i

export async function POST(request: Request) {
  const body = await request.json().catch(() => null)
  const surface = String(body?.surface ?? '')
  const mid = String(body?.mid ?? '')
  const deep = String(body?.deep ?? '')
  const opacity = Number(body?.opacity)
  if (![surface, mid, deep].every((c) => HEX.test(c)) || !Number.isFinite(opacity)) {
    return NextResponse.json({ ok: false }, { status: 400 })
  }
  const data = {
    surface,
    mid,
    deep,
    opacity: Math.max(0.3, Math.min(1, opacity)),
  }
  const file = path.join(process.cwd(), 'components', 'game', 'ice-config.json')
  await writeFile(file, JSON.stringify(data, null, 2) + '\n', 'utf8')
  return NextResponse.json({ ok: true, data })
}
