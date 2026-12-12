'use client'

import { useEffect, useMemo, useState } from 'react'
import { ArrowLeft, ArrowRight, Check, ChefHat, LockKeyhole, Plus, Settings2, Trash2, UtensilsCrossed } from 'lucide-react'
import { Button } from '@/components/ui/button'
import Snowfall from '@/components/snowfall'
import { useTouchUI } from '@/lib/use-touch-ui'

type Course = { number: string; eyebrow: string; title: string; description: string; accent: string }
type Menu = { id: number; label: string; code: string; courses: Course[]; desserts: string[] }

const accents = ['from-sky-200 via-cyan-100 to-blue-200', 'from-blue-200 via-indigo-100 to-sky-200', 'from-cyan-200 via-sky-100 to-indigo-200']
const defaultCourses = (): Course[] => [
  { number: '01', eyebrow: 'Primer plato', title: 'Ataque de besos', description: 'Una entrada suave, lenta y solo para nosotros dos.', accent: accents[0] },
  { number: '02', eyebrow: 'Segundo plato', title: 'Abrazo de oso', description: 'De esos que hacen que el resto del mundo desaparezca.', accent: accents[1] },
  { number: '03', eyebrow: 'Tercer plato', title: 'Caricias con cosquillas', description: 'Un poco de risa, un poco de ternura y muchas ganas de quedarnos cerca.', accent: accents[2] },
  { number: '04', eyebrow: 'El postre', title: 'Elige tu final', description: 'Tres posibilidades preparadas para ti. Tú decides cómo termina el menú.', accent: accents[0] },
]
const initialMenus: Menu[] = [{ id: 1, label: 'Menú 01', code: '7499', courses: defaultCourses(), desserts: ['Masaje lento', 'Película abrazados', 'Sorpresa de Carlos'] }]
const keypad = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '*', '0', '#']
const courseDurations = [60, 120, 180, 300] // segundos: primer, segundo, tercer plato y postre
const STORAGE_KEY = 'c-a-menu-config'

export default function MenuExperience() {
  const touchUI = useTouchUI()
  const [screen, setScreen] = useState<'welcome' | 'choose' | 'code' | 'menu' | 'admin'>('welcome')
  const [menus, setMenus] = useState(initialMenus)
  const [selectedMenuId, setSelectedMenuId] = useState(1)
  const [courseIndex, setCourseIndex] = useState(0)
  const [code, setCode] = useState('')
  const [accepted, setAccepted] = useState(false)
  const [dessertChoice, setDessertChoice] = useState('')
  const [hydrated, setHydrated] = useState(false)
  const [started, setStarted] = useState(false)
  const [remaining, setRemaining] = useState(courseDurations[0])

  // carga la configuración guardada en este navegador
  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY)
      if (raw) {
        const saved = JSON.parse(raw) as Menu[]
        const valid = Array.isArray(saved) ? saved.filter((menu) => menu && Array.isArray(menu.courses) && Array.isArray(menu.desserts)) : []
        if (valid.length > 0) setMenus(valid)
      }
    } catch {
      // si la copia guardada está dañada, se mantiene la configuración de fábrica
    }
    setHydrated(true)
  }, [])

  // guarda cada cambio para que nada se pierda al cerrar o actualizar
  useEffect(() => {
    if (!hydrated) return
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(menus))
    } catch {
      // sin espacio o almacenamiento bloqueado: se ignora
    }
  }, [menus, hydrated])

  const selectedMenu = menus.find((menu) => menu.id === selectedMenuId) ?? menus[0]
  const course = selectedMenu.courses[courseIndex]
  const progress = useMemo(() => ((courseIndex + 1) / selectedMenu.courses.length) * 100, [courseIndex, selectedMenu.courses.length])
  const duration = courseDurations[courseIndex] ?? 120
  const running = started && remaining > 0

  // cuenta atrás segundo a segundo
  useEffect(() => {
    if (!running) return
    const id = window.setInterval(() => setRemaining((value) => Math.max(0, value - 1)), 1000)
    return () => window.clearInterval(id)
  }, [running])

  function openCode(menuId: number) { setSelectedMenuId(menuId); setCode(''); setScreen('code') }
  function submitCode() { if (code === selectedMenu.code) { setCourseIndex(0); setStarted(false); setRemaining(courseDurations[0]); setAccepted(false); setDessertChoice(''); setScreen('menu') } else setCode('') }
  function updateMenu(id: number, field: 'label' | 'code', value: string) { setMenus((all) => all.map((menu) => menu.id === id ? { ...menu, [field]: field === 'code' ? value.replace(/[^0-9]/g, '').slice(0, 4) : value } : menu)) }
  function updateCourse(menuId: number, index: number, field: keyof Course, value: string) { setMenus((all) => all.map((menu) => menu.id === menuId ? { ...menu, courses: menu.courses.map((item, itemIndex) => itemIndex === index ? { ...item, [field]: value } : item) } : menu)) }
  function updateDessert(menuId: number, index: number, value: string) { setMenus((all) => all.map((menu) => menu.id === menuId ? { ...menu, desserts: menu.desserts.map((item, itemIndex) => itemIndex === index ? value : item) } : menu)) }
  function addDessert(menuId: number) { setMenus((all) => all.map((menu) => menu.id === menuId && menu.desserts.length < 3 ? { ...menu, desserts: [...menu.desserts, 'Nueva opción'] } : menu)) }
  function removeDessert(menuId: number, index: number) { setMenus((all) => all.map((menu) => menu.id === menuId && menu.desserts.length > 1 ? { ...menu, desserts: menu.desserts.filter((_, itemIndex) => itemIndex !== index) } : menu)) }
  function addMenu() { if (menus.length >= 3) return; const id = Math.max(...menus.map((menu) => menu.id)) + 1; setMenus((all) => [...all, { id, label: `Menú 0${id}`, code: '', courses: defaultCourses(), desserts: ['Opción 1', 'Opción 2', 'Opción 3'] }]) }
  function removeMenu(id: number) { if (menus.length === 1) return; setMenus((all) => all.filter((menu) => menu.id !== id)) }

  if (screen === 'admin') return <main className={`min-h-screen overflow-x-hidden bg-[#f7f1ea] px-4 py-6 text-[#2d2522] sm:px-8 sm:py-8${touchUI ? ' menu-mobile' : ''}`}><div className="mx-auto max-w-6xl"><div className="mb-6 flex flex-col gap-4 sm:mb-8 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between sm:gap-3"><div><p className="mb-2 text-xs font-semibold uppercase tracking-[0.25em] text-[#ad6b5f]">Zona de cocina</p><h1 className="font-serif text-3xl tracking-tight sm:text-4xl">Panel de Carlos</h1></div><div className="grid w-full grid-cols-1 gap-2 sm:flex sm:w-auto sm:items-center"><a href="/seguir" className="inline-flex w-full items-center justify-center gap-2 rounded-full border border-[#d9c8bc] bg-transparent px-4 py-2 text-sm font-medium text-[#2d2522] shadow-[0_10px_24px_rgba(45,37,34,0.12)] transition hover:bg-white/60 sm:w-auto">Mundo infinito <ArrowRight className="size-4" /></a><Button variant="outline" className="w-full rounded-full border-[#d9c8bc] bg-transparent shadow-[0_10px_24px_rgba(45,37,34,0.12)] sm:w-auto" onClick={() => setScreen('welcome')}><Check data-icon="inline-start" /> Guardar y ver portada</Button></div></div><div className="grid gap-5 lg:grid-cols-[0.65fr_1.35fr]"><section className="rounded-[2rem] bg-[#2d2522] p-6 text-[#fffaf6] shadow-xl sm:p-7"><Settings2 className="mb-6 size-6 text-[#efb9a7] sm:mb-10 sm:size-7" /><h2 className="font-serif text-2xl sm:text-3xl">Prepara hasta 3 sorpresas</h2><p className="mt-2 text-sm leading-6 text-[#ead7ce] sm:mt-3">Cada menú tiene un código de 4 cifras y hasta 3 postres para que Alejandra elija.</p><div className="mt-5 rounded-2xl border border-white/10 bg-white/5 p-4 text-sm text-[#ead7ce] sm:mt-10"><p className="font-medium text-white">Códigos configurados</p><p className="mt-1 text-[#efb9a7]">{menus.filter((menu) => menu.code.length === 4).length} de 3 menús listos</p></div></section><section className="rounded-[2rem] border border-[#e7d8ce] bg-white/70 p-5 shadow-sm sm:p-7"><div className="mb-5 flex flex-wrap items-center justify-between gap-2"><div className="flex items-center gap-2 text-sm font-semibold"><UtensilsCrossed className="size-4 text-[#b96e60]" /> Menús configurables</div><Button variant="outline" size="sm" disabled={menus.length >= 3} className="rounded-full border-[#d9c8bc] shadow-[0_8px_18px_rgba(45,37,34,0.1)]" onClick={addMenu}><Plus data-icon="inline-start" /> Añadir menú</Button></div><div className="flex flex-col gap-6">{menus.map((menu) => <div key={menu.id} className="rounded-2xl border border-[#eaded5] bg-[#fffaf6] p-4 sm:p-5"><div className="mb-4 flex flex-wrap items-center gap-3"><input aria-label="Nombre del menú" value={menu.label} onChange={(event) => updateMenu(menu.id, 'label', event.target.value)} className="min-w-0 grow basis-full bg-transparent font-serif text-2xl outline-none sm:basis-0" /><div className="flex w-full items-center gap-3 sm:w-auto"><input aria-label="Código de cuatro cifras" inputMode="numeric" maxLength={4} value={menu.code} onChange={(event) => updateMenu(menu.id, 'code', event.target.value)} placeholder="4 cifras" className="w-28 rounded-xl border border-[#e3d4ca] bg-white px-3 py-2 text-center text-sm outline-none focus:border-[#b96e60] sm:w-36" /><button aria-label={`Eliminar ${menu.label}`} onClick={() => removeMenu(menu.id)} className="ml-auto rounded-full p-2 text-[#a69288] hover:bg-[#f3e4dc] hover:text-[#b96e60] sm:ml-0"><Trash2 className="size-4" /></button></div></div><div className="grid gap-3 sm:grid-cols-2">{menu.courses.map((item, index) => <div key={item.number} className="rounded-xl border border-[#eaded5] bg-white p-3"><p className="mb-2 text-xs font-semibold uppercase tracking-[0.16em] text-[#b96e60]">{item.eyebrow}</p><input aria-label={`Título plato ${index + 1}`} value={item.title} onChange={(event) => updateCourse(menu.id, index, 'title', event.target.value)} className="w-full bg-transparent font-medium outline-none" /><textarea aria-label={`Descripción plato ${index + 1}`} value={item.description} onChange={(event) => updateCourse(menu.id, index, 'description', event.target.value)} className="mt-2 min-h-16 w-full resize-none bg-transparent text-sm leading-5 text-[#786861] outline-none" /></div>)}</div><div className="mt-4 rounded-xl border border-[#eaded5] bg-[#fff8f2] p-4"><div className="mb-3 flex flex-wrap items-center justify-between gap-2"><div className="min-w-0 pr-1"><p className="font-semibold">Opciones de postre</p><p className="text-xs text-[#8d756b]">Alejandra verá solo las opciones que escribas.</p></div><Button variant="outline" size="sm" disabled={menu.desserts.length >= 3} className="rounded-full border-[#d9c8bc] shadow-[0_8px_18px_rgba(45,37,34,0.1)]" onClick={() => addDessert(menu.id)}><Plus data-icon="inline-start" /> Añadir</Button></div><div className="grid gap-2 sm:grid-cols-3">{menu.desserts.map((dessert, index) => <div key={`${menu.id}-${index}`} className="flex items-center gap-2 rounded-xl border border-[#e3d4ca] bg-white px-3 py-2"><input aria-label={`Opción de postre ${index + 1}`} value={dessert} onChange={(event) => updateDessert(menu.id, index, event.target.value)} className="min-w-0 flex-1 bg-transparent text-sm outline-none" /><button aria-label={`Eliminar opción ${index + 1}`} onClick={() => removeDessert(menu.id, index)} className="text-[#b0968b] hover:text-[#b96e60]"><Trash2 className="size-3.5" /></button></div>)}</div></div></div>)}</div></section></div></div></main>

  const coverImage = touchUI ? '/movilrestaurante.jpg' : '/proyecto3.jpg'

  if (screen === 'welcome')
    return (
      <main className={`menu-cover${touchUI ? ' menu-mobile' : ''}`}>
        {touchUI && <img className="menu-cover-bg-blur" src={coverImage} alt="" aria-hidden="true" />}
        <picture className="menu-cover-picture">
          <source media="(pointer: coarse)" srcSet="/movilrestaurante.jpg" />
          <img className="menu-cover-bg" src="/proyecto3.jpg" alt="Tu menú favorito, está aquí" />
        </picture>
        <div className="menu-cover-veil" />
        <Snowfall variant="dark" />
        <div className="start-action menu-cover-action">
          <button type="button" className="start-btn" onClick={() => setScreen('choose')}>
            Empezar la sorpresa
          </button>
        </div>
      </main>
    )

  return <main style={screen === 'choose' ? { background: "linear-gradient(180deg, rgba(12,9,28,0.5), rgba(12,9,28,0.85)), url('/proyecto4.jpg') center/cover no-repeat" } : screen === 'code' ? { background: "linear-gradient(180deg, rgba(12,9,28,0.55), rgba(12,9,28,0.88)), url('/candado.jpg') center/cover no-repeat" } : { background: 'radial-gradient(90% 70% at 16% 18%, rgba(159,227,255,0.16), transparent 60%), radial-gradient(80% 65% at 86% 82%, rgba(201,150,131,0.2), transparent 65%), radial-gradient(120% 95% at 50% 0%, #3b2e66 0%, #241d44 48%, #131028 100%)' }} className={`relative min-h-screen overflow-x-hidden text-[#f5edff]${touchUI ? ' menu-mobile' : ''}`}><Snowfall variant="dark" /><header className="relative mx-auto flex max-w-6xl items-center justify-between px-5 py-6 sm:px-8"><div className="flex items-center gap-2 text-sm font-semibold tracking-wide"><ChefHat className="size-5 text-[#9fe3ff]" /> C + A <span className="font-normal text-[#c9b6e8]">/ menú privado</span></div><button aria-label="Abrir panel de Carlos" onClick={() => setScreen('admin')} className="rounded-full p-2 text-[#c9b6e8] shadow-[0_8px_20px_rgba(6,4,20,0.35)] transition hover:bg-white/10 hover:text-[#9fe3ff]"><LockKeyhole className="size-4" /></button></header><div className="relative mx-auto flex min-h-[calc(100svh_-_88px)] max-w-6xl items-center justify-center px-5 pb-12 sm:px-8">

    {screen === 'choose' && <section className="w-full max-w-3xl"><button onClick={() => setScreen('welcome')} className="mb-10 inline-flex items-center gap-2 text-sm text-[#c9b6e8] hover:text-[#9fe3ff]"><ArrowLeft className="size-4" /> Volver</button><p className="text-xs font-semibold uppercase tracking-[0.25em] text-[#c9b6e8]">Elige tu sorpresa</p><h1 className="mt-3 font-serif text-5xl text-[#fdf5ff]">¿Qué menú abrimos?</h1><div className="mt-8 grid gap-4 sm:grid-cols-3">{menus.filter((menu) => menu.code.length === 4).map((menu) => <button key={menu.id} onClick={() => openCode(menu.id)} className="group rounded-[1.5rem] border border-white/15 bg-white/10 p-6 text-left shadow-[0_16px_40px_rgba(10,8,26,0.35)] backdrop-blur-sm transition hover:-translate-y-1 hover:border-[#9fe3ff]/60 hover:bg-white/15 hover:shadow-[0_24px_54px_rgba(10,8,26,0.5)]"><span className="text-xs font-semibold uppercase tracking-[0.2em] text-[#c9b6e8]">Sorpresa</span><h2 className="mt-8 font-serif text-3xl text-[#fdf5ff]">{menu.label}</h2><span className="mt-6 inline-flex items-center gap-2 text-sm text-[#ded3f3]">Tengo una pista <ArrowRight className="size-4 transition group-hover:translate-x-1" /></span></button>)}</div>{menus.every((menu) => menu.code.length !== 4) && <p className="mt-8 text-sm text-[#ded3f3]">Carlos todavía no ha preparado ningún menú.</p>}</section>}
    {screen === 'code' && <section className="w-full max-w-md text-center"><button onClick={() => { setScreen('choose'); setCode('') }} className="mb-5 inline-flex items-center gap-2 py-2 text-sm text-[#c9b6e8] hover:text-[#9fe3ff] sm:mb-10"><ArrowLeft className="size-4" /> Volver</button><LockKeyhole className="mx-auto mb-3 size-7 text-[#9fe3ff] sm:mb-5 sm:size-8" /><p className="text-xs font-semibold uppercase tracking-[0.25em] text-[#c9b6e8]">{selectedMenu.label}</p><h1 className="mt-2 font-serif text-3xl text-[#fdf5ff] sm:mt-3 sm:text-4xl">Introduce el código</h1><p className="mt-2 text-sm leading-6 text-[#ded3f3] sm:mt-3">Cuatro pulsaciones y se abre el menú.</p><div aria-label="Código introducido" className="mx-auto my-5 flex justify-center gap-2.5 sm:my-8 sm:gap-3">{[0,1,2,3].map((index) => <span key={index} className={`size-3 rounded-full border border-[#9fe3ff] ${code[index] ? 'bg-[#9fe3ff]' : 'bg-transparent'}`} />)}</div><div className="mx-auto grid w-full max-w-[290px] grid-cols-3 gap-2.5 sm:max-w-xs sm:gap-3">{keypad.map((key) => <button key={key} onClick={() => code.length < 4 && setCode((current) => current + key)} className="aspect-square rounded-2xl border border-white/15 bg-white/10 font-serif text-xl text-[#fdf5ff] shadow-[0_8px_20px_rgba(6,4,20,0.35)] backdrop-blur-sm transition hover:-translate-y-0.5 hover:border-[#9fe3ff]/60 hover:bg-white/20 hover:shadow-[0_12px_28px_rgba(6,4,20,0.45)] active:translate-y-0 sm:text-2xl">{key}</button>)}</div><Button className="mt-5 w-full rounded-full border border-white/30 bg-gradient-to-r from-[#9fe3ff] to-[#c9b6ff] text-[#241c46] shadow-[0_16px_44px_rgba(120,180,255,0.35)] hover:from-[#b6ecff] hover:to-[#d9c9ff] sm:mt-6" disabled={code.length !== 4} onClick={submitCode}>Abrir menú <ArrowRight data-icon="inline-end" /></Button></section>}
    {screen === 'menu' && <section key={`${selectedMenu.id}-${courseIndex}`} className="w-full max-w-4xl animate-[menu-in_500ms_ease-out]"><div className="mb-8 flex items-end justify-between gap-4"><div><p className="mb-2 text-xs font-semibold uppercase tracking-[0.25em] text-[#c9b6e8]">{selectedMenu.label}</p><h1 className="font-serif text-5xl tracking-tight text-[#fdf5ff] sm:text-6xl">Para dos, con cariño.</h1></div><span className="hidden text-right text-xs text-[#c9b6e8] sm:block">Alejandra & Carlos<br />una noche a nuestro ritmo</span></div><div className="mb-5 h-1 rounded-full bg-white/15"><div className="h-1 rounded-full bg-[#9fe3ff] transition-all duration-700" style={{ width: `${progress}%` }} /></div><div className={`relative overflow-hidden rounded-[2rem] bg-gradient-to-br ${accents[courseIndex % accents.length]} p-7 shadow-xl sm:p-12`}><div className="absolute -right-12 -top-16 font-serif text-[15rem] leading-none text-white/35">{course.number}</div><div className="relative max-w-xl"><span className="text-xs font-semibold uppercase tracking-[0.25em] text-[#3f6a8a]">{course.eyebrow}</span><h2 className="mt-5 font-serif text-5xl leading-none text-[#2d2522] sm:text-7xl">{course.title}</h2><p className="mt-6 max-w-md text-base leading-7 text-[#4a5b73]">{course.description}</p><div className="mt-8 max-w-md"><div className="flex items-end justify-between gap-4"><p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#3f6a8a]">{!started ? `Duración · ${Math.round(duration / 60)} min` : remaining > 0 ? 'Tiempo en curso' : 'Tiempo cumplido'}</p><span className="font-serif text-3xl tabular-nums text-[#2d2522]">{`${Math.floor(remaining / 60)}:${String(remaining % 60).padStart(2, '0')}`}</span></div><div className="mt-2 h-2 overflow-hidden rounded-full bg-[#dbe7f2]"><div className="h-full rounded-full bg-[#5b9bd5] transition-[width] duration-1000 ease-linear" style={{ width: `${(remaining / duration) * 100}%` }} /></div></div>{courseIndex === 3 && <div className="mt-8 grid gap-3 sm:grid-cols-3">{selectedMenu.desserts.map((dessert, dessertIndex) => <button key={`${selectedMenu.id}-dessert-${dessertIndex}`} onClick={() => setDessertChoice(dessert)} className={`rounded-2xl border p-4 text-left text-sm text-[#3f4f66] shadow-[0_10px_24px_rgba(58,90,120,0.18)] transition hover:-translate-y-1 hover:shadow-[0_16px_34px_rgba(58,90,120,0.26)] ${dessertChoice === dessert ? 'border-[#5b9bd5] bg-white shadow-[0_14px_30px_rgba(58,90,120,0.28)]' : 'border-[#a9c3da] bg-white/40'}`}>{dessert}</button>)}</div>}</div><div className="relative mt-8 flex flex-wrap items-center justify-between gap-4 sm:mt-12"><span className="text-sm text-[#5c708b]">Plato {courseIndex + 1} de {selectedMenu.courses.length}</span><div className="menu-cta-row flex gap-2"><Button disabled={started && (remaining > 0 || (courseIndex === 3 && !dessertChoice))} className="rounded-full bg-[#2d2522] text-white shadow-[0_12px_28px_rgba(45,37,34,0.32)] hover:bg-[#4b3b35] hover:shadow-[0_16px_34px_rgba(45,37,34,0.4)]" onClick={() => { if (!started) { setStarted(true); return } if (remaining > 0) return; if (courseIndex === 3) setAccepted(true); else { const next = courseIndex + 1; setCourseIndex(next); setStarted(false); setRemaining(courseDurations[next] ?? 120) } }}>{!started ? (courseIndex === 3 ? 'Empezar postre' : 'Empezar plato') : courseIndex === 3 ? 'Confirmar elección' : 'Siguiente plato'} <ArrowRight data-icon="inline-end" /></Button></div></div></div>{accepted && <div className="mt-5 rounded-2xl border border-white/15 bg-white/10 p-5 text-center backdrop-blur-sm"><p className="font-serif text-2xl text-[#fdf5ff]">Has elegido: {dessertChoice}</p><p className="mt-2 text-sm text-[#ded3f3]">Carlos ya sabe cómo continuar.</p><a href="/seguir" className="mt-4 inline-flex items-center gap-2 rounded-full bg-[#fdf5ff] px-6 py-3 text-sm font-semibold text-[#241c46] shadow-[0_12px_28px_rgba(6,4,20,0.45)] transition hover:bg-[#9fe3ff]">Seguir patinando <ArrowRight className="size-4" /></a></div>}</section>}
  </div></main>
}
