'use client'

import { useEffect, useRef } from 'react'
import type * as THREE from 'three'

const CTRL: [number, number][] = [
  [0.08, 0.58],
  [0.28, 0.38],
  [0.45, 0.6],
  [0.62, 0.36],
  [0.8, 0.58],
  [0.92, 0.42],
]
const DRAW_MS = 1300
const DELAY_MS = 1750
const HOLD_MS = 450
const POINTS = 140
const SPARKS = 90

export default function BladeIntro({ onDone }: { onDone: () => void }) {
  const hostRef = useRef<HTMLDivElement | null>(null)

  useEffect(() => {
    let disposed = false
    let raf = 0
    let teardown = () => {}

    import('three').then((T) => {
      if (disposed) return
      const host = hostRef.current
      if (!host) return

      const renderer = new T.WebGLRenderer({ antialias: true, alpha: true })
      renderer.setClearColor(0x000000, 0)
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2))
      renderer.domElement.className = 'blade-canvas'
      host.appendChild(renderer.domElement)

      const scene = new T.Scene()
      const cam = new T.OrthographicCamera(-1, 1, 1, -1, 0.1, 10)
      cam.position.z = 3

      const dotCanvas = document.createElement('canvas')
      dotCanvas.width = dotCanvas.height = 64
      const dctx = dotCanvas.getContext('2d')!
      const grad = dctx.createRadialGradient(32, 32, 0, 32, 32, 32)
      grad.addColorStop(0, 'rgba(255,255,255,1)')
      grad.addColorStop(0.35, 'rgba(190,235,255,0.7)')
      grad.addColorStop(1, 'rgba(140,200,255,0)')
      dctx.fillStyle = grad
      dctx.fillRect(0, 0, 64, 64)
      const dotTex = new T.CanvasTexture(dotCanvas)

      const shadowMat = new T.LineBasicMaterial({
        color: 0x0b2740,
        transparent: true,
        opacity: 0.5,
      })
      const glowMat = new T.LineBasicMaterial({
        color: 0xa9e4ff,
        transparent: true,
        opacity: 0.35,
        blending: T.AdditiveBlending,
        depthWrite: false,
      })
      const lineMat = new T.LineBasicMaterial({
        color: 0xf7fdff,
        transparent: true,
        opacity: 0.98,
      })
      const shadowLine = new T.Line(new T.BufferGeometry(), shadowMat)
      shadowLine.position.set(0.014, -0.034, 0)
      const glowLine = new T.Line(new T.BufferGeometry(), glowMat)
      const line = new T.Line(new T.BufferGeometry(), lineMat)
      scene.add(shadowLine)
      scene.add(glowLine)
      scene.add(line)
      let drawGeo: THREE.BufferGeometry | null = null

      const tipGeo = new T.BufferGeometry()
      const tipPos = new Float32Array(3)
      tipGeo.setAttribute('position', new T.BufferAttribute(tipPos, 3))
      const tip = new T.Points(
        tipGeo,
        new T.PointsMaterial({
          map: dotTex,
          color: 0xdff6ff,
          size: 11,
          sizeAttenuation: false,
          transparent: true,
          opacity: 0.9,
          depthWrite: false,
          blending: T.AdditiveBlending,
        }),
      )
      scene.add(tip)

      const sparkGeo = new T.BufferGeometry()
      const sparkPos = new Float32Array(SPARKS * 3).fill(-9)
      sparkGeo.setAttribute('position', new T.BufferAttribute(sparkPos, 3))
      const sparks = new T.Points(
        sparkGeo,
        new T.PointsMaterial({
          map: dotTex,
          color: 0xffffff,
          size: 3,
          sizeAttenuation: false,
          transparent: true,
          opacity: 0.85,
          depthWrite: false,
          blending: T.AdditiveBlending,
        }),
      )
      scene.add(sparks)
      const sparkData = Array.from({ length: SPARKS }, () => ({
        x: 0,
        y: 0,
        vx: 0,
        vy: 0,
        born: 0,
        life: 0,
        on: false,
      }))
      let cursor = 0

      let pts: THREE.Vector3[] = []
      let halfW = 1
      let halfH = 0.5
      const build = () => {
        const w = host.clientWidth || 400
        const h = host.clientHeight || 76
        renderer.setSize(w, h, false)
        halfH = 0.5
        halfW = (w / h) * halfH
        cam.left = -halfW
        cam.right = halfW
        cam.top = halfH
        cam.bottom = -halfH
        cam.updateProjectionMatrix()

        const ctrl = CTRL.map(
          ([u, v]) =>
            new T.Vector3((u - 0.5) * halfW * 2 * 0.9, (v - 0.5) * halfH * 2 * 0.55, 0),
        )
        const curve = new T.CatmullRomCurve3(ctrl, false, 'catmullrom', 0.35)
        pts = []
        for (let i = 0; i < POINTS; i++) pts.push(curve.getPoint(i / (POINTS - 1)))
        const oldGeo = new Set([shadowLine.geometry, glowLine.geometry, line.geometry])
        oldGeo.forEach((geometry) => geometry.dispose())
        const geo = new T.BufferGeometry().setFromPoints(pts)
        geo.setDrawRange(0, 2)
        shadowLine.geometry = geo
        glowLine.geometry = geo
        line.geometry = geo
        drawGeo = geo
      }
      build()
      window.addEventListener('resize', build)

      const start = performance.now()
      let finishedAt = 0
      let done = false

      const spawnSpark = (x: number, y: number, tx: number, ty: number, now: number) => {
        const s = sparkData[cursor]
        cursor = (cursor + 1) % SPARKS
        const side = Math.random() < 0.5 ? -1 : 1
        const a = Math.atan2(ty, tx) + Math.PI + side * (0.4 + Math.random() * 0.5)
        const sp = 0.1 + Math.random() * 0.45
        s.x = x
        s.y = y
        s.vx = Math.cos(a) * sp
        s.vy = Math.sin(a) * sp
        s.born = now
        s.life = 0.4 + Math.random() * 0.55
        s.on = true
      }

      const frame = (now: number) => {
        raf = requestAnimationFrame(frame)
        const raw = (now - start - DELAY_MS) / DRAW_MS
        const t = raw <= 0 ? 0 : raw >= 1 ? 1 : raw * raw * (3 - 2 * raw)
        if (pts.length > 1) {
          const count = Math.max(
            2,
            Math.min(pts.length, Math.floor(t * (pts.length - 1)) + 1),
          )
          drawGeo?.setDrawRange(0, count)
          const tipP = pts[count - 1]
          const prevP = pts[Math.max(0, count - 2)]
          tipPos[0] = tipP.x
          tipPos[1] = tipP.y
          tipPos[2] = 0
          tipGeo.attributes.position.needsUpdate = true
          if (raw > 0 && raw < 1) {
            if (Math.random() < 0.8)
              spawnSpark(
                tipP.x,
                tipP.y,
                tipP.x - prevP.x,
                tipP.y - prevP.y,
                now,
              )
            if (Math.random() < 0.45) {
              const back = Math.floor(Math.random() * Math.min(count - 1, 40))
              const p = pts[Math.max(0, count - 1 - back)]
              spawnSpark(
                p.x + (Math.random() - 0.5) * 0.08,
                p.y + (Math.random() - 0.5) * 0.08,
                0,
                0,
                now,
              )
            }
          }
        }

        for (let i = 0; i < SPARKS; i++) {
          const s = sparkData[i]
          if (!s.on) continue
          const age = (now - s.born) / 1000
          if (age >= s.life) {
            s.on = false
            sparkPos[i * 3 + 1] = -9
            continue
          }
          sparkPos[i * 3] = s.x + s.vx * age
          sparkPos[i * 3 + 1] = s.y + s.vy * age - 0.55 * age * age
          sparkPos[i * 3 + 2] = 0.1
        }
        sparkGeo.attributes.position.needsUpdate = true

        renderer.render(scene, cam)

        if (raw >= 1) {
          if (!finishedAt) finishedAt = now
          if (!done && now - finishedAt > HOLD_MS) {
            done = true
            onDone()
            cancelAnimationFrame(raf)
          }
        }
      }
      raf = requestAnimationFrame(frame)

      teardown = () => {
        cancelAnimationFrame(raf)
        window.removeEventListener('resize', build)
        renderer.dispose()
        line.geometry.dispose()
        lineMat.dispose()
        glowMat.dispose()
        shadowMat.dispose()
        tipGeo.dispose()
        sparkGeo.dispose()
        dotTex.dispose()
        renderer.domElement.remove()
      }
    })

    return () => {
      disposed = true
      teardown()
    }
  }, [onDone])

  return <div className="blade-wrap" ref={hostRef} />
}
