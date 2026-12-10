// @ts-nocheck
'use client'

import { useEffect, useRef, useState } from 'react'
import * as T from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'

const BASE_Z = 6
const MIN_Z = 4.3
const MAX_Z = 8.8

export default function ValeCinematic({ onContinue }: { onContinue: () => void }) {
  const hostRef = useRef<HTMLDivElement | null>(null)
  const [ready, setReady] = useState(false)
  const [leaving, setLeaving] = useState(false)
  const [touched, setTouched] = useState(false)

  useEffect(() => {
    const host = hostRef.current
    if (!host) return

    const renderer = new T.WebGLRenderer({
      antialias: true,
      alpha: true,
      powerPreference: 'high-performance',
    })
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2))
    renderer.setClearColor(0x000000, 0)
    renderer.outputEncoding = T.sRGBEncoding
    renderer.toneMapping = T.ACESFilmicToneMapping
    renderer.toneMappingExposure = 0.82

    const canvas = renderer.domElement
    canvas.className = 'vale-canvas'
    canvas.setAttribute('role', 'img')
    canvas.setAttribute(
      'aria-label',
      'Vale 3D: cupón válido para una noche de patinaje sobre hielo',
    )
    host.appendChild(canvas)

    const scene = new T.Scene()
    const camera = new T.PerspectiveCamera(32, 1, 0.1, 80)
    camera.position.set(0, 0, BASE_Z)

    // luz cálida frontal + dos focos de color a los lados, como al abrir un
    // sobre especial: la tarjeta queda recortada por luces cian y violeta.
    // intensidades muy bajas para que el papel y su textura no se quemen a blanco
    scene.add(new T.AmbientLight(0xffffff, 0.1))
    scene.add(new T.HemisphereLight(0xc7ecff, 0x2a1830, 0.12))
    const key = new T.DirectionalLight(0xfff2df, 0.22)
    key.position.set(2.4, 3.2, 6)
    scene.add(key)
    const leftLight = new T.PointLight(0x63ddff, 0.55, 16, 2)
    leftLight.position.set(-3.6, 0.7, 2.6)
    const rightLight = new T.PointLight(0xd3a6ff, 0.55, 16, 2)
    rightLight.position.set(3.6, -0.5, 2.4)
    const warmLight = new T.PointLight(0xffcf9e, 0.2, 14, 2)
    warmLight.position.set(0, -2.6, 3.4)
    const rimLight = new T.PointLight(0xffffff, 0.15, 12, 2)
    rimLight.position.set(0, 1.6, -2.8)
    scene.add(leftLight, rightLight, warmLight, rimLight)

    const card = new T.Group()
    scene.add(card)

    let cardSize = null
    let raf = 0
    let disposed = false
    let readySet = false

    // encaja la tarjeta en el área del lienzo sin tapar el texto inferior
    function fit() {
      if (!cardSize) return
      const w = host.clientWidth || 1
      const h = host.clientHeight || 1
      camera.aspect = w / h
      camera.updateProjectionMatrix()
      const viewH = 2 * Math.tan((camera.fov * Math.PI) / 360) * BASE_Z
      const viewW = viewH * camera.aspect
      const scale = Math.min((viewH * 0.6) / cardSize.y, (viewW * 0.76) / cardSize.x)
      card.scale.setScalar(scale)
    }

    new GLTFLoader().load(
      '/models/vale-noche.glb',
      (gltf) => {
        if (disposed) return
        const model = gltf.scene
        model.traverse((obj) => {
          if (!obj.isMesh) return
          obj.castShadow = false
          obj.receiveShadow = false
          const mats = Array.isArray(obj.material) ? obj.material : [obj.material]
          for (const material of mats) {
            if (!material) continue
            if (material.map) {
              material.map.encoding = T.sRGBEncoding
              material.map.anisotropy = renderer.capabilities.getMaxAnisotropy()
              material.map.needsUpdate = true
            }
            material.needsUpdate = true
          }
        })
        const box = new T.Box3().setFromObject(model)
        const size = box.getSize(new T.Vector3())
        const center = box.getCenter(new T.Vector3())
        model.position.sub(center)
        cardSize = size
        card.add(model)
        fit()
        if (!readySet) {
          readySet = true
          setReady(true)
        }
      },
      undefined,
      () => {
        if (!readySet) {
          readySet = true
          setReady(true)
        }
      },
    )

    // ——— interacción: arrastrar para girar, rueda/pellizco para zoom ———
    let yaw = 0
    let targetYaw = 0
    let pitch = 0.02
    let targetPitch = 0.02
    let zoom = BASE_Z
    let targetZoom = BASE_Z
    let dragging = false
    let lastX = 0
    let lastY = 0
    let pauseUntil = 0
    const pointers = new Map()
    let pinchStart = 0
    let pinchZoom = BASE_Z

    const markTouched = () => setTouched(true)

    const onPointerDown = (event) => {
      pointers.set(event.pointerId, { x: event.clientX, y: event.clientY })
      markTouched()
      if (pointers.size === 1) {
        dragging = true
        lastX = event.clientX
        lastY = event.clientY
        pauseUntil = performance.now() + 6000
        host.setPointerCapture(event.pointerId)
      } else if (pointers.size === 2) {
        dragging = false
        const pts = [...pointers.values()]
        pinchStart = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y)
        pinchZoom = targetZoom
      }
    }

    const onPointerMove = (event) => {
      if (!pointers.has(event.pointerId)) return
      pointers.set(event.pointerId, { x: event.clientX, y: event.clientY })
      if (pointers.size === 2) {
        const pts = [...pointers.values()]
        const distance = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y)
        if (pinchStart > 0) {
          targetZoom = Math.max(
            MIN_Z,
            Math.min(MAX_Z, pinchZoom * (pinchStart / Math.max(1, distance))),
          )
        }
        return
      }
      if (!dragging) return
      const dx = event.clientX - lastX
      const dy = event.clientY - lastY
      lastX = event.clientX
      lastY = event.clientY
      targetYaw += dx * 0.007
      targetPitch = Math.max(-1.05, Math.min(1.05, targetPitch + dy * 0.005))
      pauseUntil = performance.now() + 6000
    }

    const endPointer = (event) => {
      pointers.delete(event.pointerId)
      if (pointers.size === 0) {
        dragging = false
        pauseUntil = performance.now() + 6000
      }
      if (pointers.size < 2) pinchStart = 0
    }

    const onWheel = (event) => {
      event.preventDefault()
      markTouched()
      targetZoom = Math.max(MIN_Z, Math.min(MAX_Z, targetZoom + event.deltaY * 0.0022))
      pauseUntil = performance.now() + 6000
    }

    host.addEventListener('pointerdown', onPointerDown)
    host.addEventListener('pointermove', onPointerMove)
    host.addEventListener('pointerup', endPointer)
    host.addEventListener('pointercancel', endPointer)
    host.addEventListener('wheel', onWheel, { passive: false })

    const resizeObserver = new ResizeObserver(() => {
      renderer.setSize(host.clientWidth, host.clientHeight, false)
      fit()
    })
    resizeObserver.observe(host)
    renderer.setSize(host.clientWidth, host.clientHeight, false)
    fit()

    const clock = new T.Clock()
    let elapsed = 0

    const animate = () => {
      if (disposed) return
      raf = requestAnimationFrame(animate)
      const dt = Math.min(0.05, clock.getDelta())
      elapsed += dt
      // giro lento automático; se mantiene de cara al empezar para poder leer
      // y se pausa al interactuar, reanudándose a los 6 s
      if (
        !dragging &&
        pointers.size < 2 &&
        elapsed > 4 &&
        performance.now() > pauseUntil
      ) {
        targetYaw += dt * 0.08
      }
      yaw += (targetYaw - yaw) * Math.min(1, dt * 8)
      pitch += (targetPitch - pitch) * Math.min(1, dt * 8)
      card.rotation.y = yaw
      card.rotation.x = pitch
      card.position.y = Math.sin(elapsed * 0.75) * 0.045
      zoom += (targetZoom - zoom) * Math.min(1, dt * 6)
      camera.position.z = zoom
      // leve pulso de las luces laterales
      leftLight.intensity = 0.55 + Math.sin(elapsed * 1.3) * 0.1
      rightLight.intensity = 0.55 + Math.sin(elapsed * 1.05 + 1.7) * 0.1
      warmLight.intensity = 0.2 + Math.sin(elapsed * 0.8 + 0.5) * 0.04
      renderer.render(scene, camera)
    }
    animate()

    return () => {
      disposed = true
      cancelAnimationFrame(raf)
      resizeObserver.disconnect()
      host.removeEventListener('pointerdown', onPointerDown)
      host.removeEventListener('pointermove', onPointerMove)
      host.removeEventListener('pointerup', endPointer)
      host.removeEventListener('pointercancel', endPointer)
      host.removeEventListener('wheel', onWheel)
      scene.traverse((obj) => {
        if (obj.geometry) obj.geometry.dispose()
        const mats = obj.material
          ? Array.isArray(obj.material)
            ? obj.material
            : [obj.material]
          : []
        for (const material of mats) {
          if (!material) continue
          if (material.map) material.map.dispose()
          material.dispose()
        }
      })
      renderer.dispose()
      if (canvas.parentNode === host) host.removeChild(canvas)
    }
  }, [])

  const continueNow = () => {
    if (leaving) return
    setLeaving(true)
    window.setTimeout(onContinue, 480)
  }

  return (
    <div className={`vale-overlay${leaving ? ' is-leaving' : ''}`}>
      <div className="vale-aura" aria-hidden="true">
        <span className="vale-beam vale-beam-left" />
        <span className="vale-beam vale-beam-right" />
        <span className="vale-halo" />
        <span className="vale-halo-ring" />
      </div>
      <div ref={hostRef} className={`vale-canvas-host${ready ? ' is-ready' : ''}`} />
      <div className="vale-copy">
        <p className="vale-kicker">Has desbloqueado</p>
        <p className="vale-text">
          Por haber llegado al restaurante conseguiste este vale, que te permite patinar
          infinitas veces conmigo en este juego.
        </p>
        <div className="vale-actions">
          <button type="button" className="vale-continue" onClick={continueNow}>
            Continuar
          </button>
          <span className={`vale-hint${touched ? ' is-dim' : ''}`}>
            Arrastra para girar · rueda o pellizca para zoom
          </span>
        </div>
      </div>
    </div>
  )
}
