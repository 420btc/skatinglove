<p align="center">
  <img src="public/proyecto.jpeg" alt="El invierno te espera — portada de la experiencia" width="100%" />
</p>

<h1 align="center">El invierno te espera</h1>
<p align="center"><em>Una noche para Alejandra · una experiencia privada para dos</em></p>

<p align="center">
  <img src="https://img.shields.io/badge/Next.js-16.4-000000?logo=nextdotjs&logoColor=white" alt="Next.js" />
  <img src="https://img.shields.io/badge/React-19-149eca?logo=react&logoColor=white" alt="React" />
  <img src="https://img.shields.io/badge/Three.js-0.128-000000?logo=threedotjs&logoColor=white" alt="Three.js" />
  <img src="https://img.shields.io/badge/TypeScript-5.7-3178c6?logo=typescript&logoColor=white" alt="TypeScript" />
  <img src="https://img.shields.io/badge/Tailwind_CSS-4-38bdf8?logo=tailwindcss&logoColor=white" alt="Tailwind CSS" />
  <img src="https://img.shields.io/badge/pnpm-12-f69220?logo=pnpm&logoColor=white" alt="pnpm" />
</p>

---

## ¿Qué es esto?

No es una web al uso: es **una sorpresa interactiva**. Empieza como una portada de invierno, continúa como un pequeño juego 3D en el que patinas sobre un río helado durante 850 metros y termina en un **menú de restaurante privado** que hay que desbloquear con un código.

Todo está pensado como un recorrido emocional: la estela luminosa marca el camino, las fotos personales aparecen como carteles sobre el hielo y el premio final es una mesa para dos.

- **Recorrido**: patina, gira, frena, salta y encadena trucos sobre el hielo.
- **Coleccionables**: 13 corazones azules y las letras **B E S O** repartidas por el río.
- **Recuerdos**: carteles con fotos reales que se pueden "ver" con una pequeña cinemática.
- **Final**: al llegar a la puerta del restaurante, la cámara entra en un menú privado.

## Capturas del juego

| Patinando entre carteles | Coleccionables y HUD |
| :---: | :---: |
| <img src="public/capts%20(1).png" alt="Patinadora junto a un cartel con fotos sobre el hielo" width="100%" /> | <img src="public/capts%20(2).png" alt="Vista del río helado con corazones y contador de progreso" width="100%" /> |

---

## Cómo funciona

### 1. La portada
Una imagen de invierno con nieve animada, tipografía editorial y un botón que arranca la música y dibuja una cuchilla de patín luminosa antes de entrar al hielo.

### 2. El río helado (motor 3D propio)
El escenario se genera por fragmentos (chunks) a medida que avanzas, así que el recorrido es prácticamente infinito sin cargar un mapa enorme:

- Río serpenteante con superficie de hielo texturizada por capas, reflejo simulado y color editable en vivo.
- Orillas de nieve con pinos, juncos que se mecen con el viento, rocas, islotes y un restaurante al final del camino.
- Estela de puntos luminosos que te guía durante el primer minuto.
- Atmósfera propia: niebla volumétrica simulada y **profundidad de campo** con shader *Bokeh*.
- Personaje clásico modelado con geometría procedural, animación de patinaje, frenada y trucos aéreos.

### 3. El menú (después del río)
Al pulsar **VER** en un cartel o al llegar a la puerta, la experiencia cambia de tercio:

- Tres "sorpresas" configurables, cada una protegida por un **código de 4 cifras**.
- Platos contados como momentos (beso, abrazo, caricias) y un postre a elegir.
- Panel de administración privado para editar menús, códigos y postres.
- Todo se guarda en el navegador: no hay cuentas ni base de datos.

### Controles

| Acción | Tecla / gesto |
| --- | --- |
| Empujar / acelerar | `W` · `↑` |
| Girar | `A` / `D` · `←` / `→` |
| Frenar | `S` · `↓` |
| Saltar | `Espacio` |
| Trucos en el aire | `Q` · `E` · `R` · `F` · `↑` |
| Menú de trucos | Clic derecho |
| Ver una foto | Clic en el botón **VER** del cartel |

El **menú del juego** (arriba a la derecha) aparece al pasar el ratón por esa esquina: personaje, atmósfera, color del río, salto al restaurante y controles de música (pausar, reiniciar y volumen).

---

## Tecnologías utilizadas

| Área | Herramientas |
| --- | --- |
| Framework | **Next.js 16.4** (App Router) y **React 19** |
| Lenguaje | **TypeScript 5.7** |
| 3D / WebGL | **Three.js 0.128**, shaders personalizados, `BufferGeometry`, `InstancedMesh`, postprocesado *Bokeh* |
| Estilos | **Tailwind CSS 4**, `tw-animate-css`, CSS propio con *glassmorphism*, animaciones y transiciones |
| Componentes UI | **shadcn/ui** (estilo *base-nova*), `@base-ui/react`, `class-variance-authority`, `clsx`, `tailwind-merge` |
| Iconografía | **Lucide React** |
| Audio | **Web Audio API** (detección de pasos sobre `sound1.mp3`) y reproducción de la banda sonora *Copos de Nieve* |
| Persistencia | **localStorage** para menús, volumen, ajustes de niebla, profundidad de campo y color del río |
| Analítica | **Vercel Analytics** (solo en producción) |
| Tipografía | **Cormorant Garamond** desde Google Fonts |
| Gestor de paquetes | **pnpm 12** |

Además se usan recursos generados en tiempo real: texturas de hielo, niebla, resplandores y estelas creadas con **Canvas 2D** y shaders, en lugar de imágenes pesadas.

## Estructura del proyecto

```text
app/                  Layout, metadatos y estilos globales
components/
  experience.tsx      Orquesta las fases: portada → juego → menú
  blade-intro.tsx     Animación de la cuchilla luminosa
  game-stage.tsx      HUD y controles del recorrido
  game/               Motor 3D (mundo, hielo, personaje, audio, efectos…)
  menu-experience.tsx Menú del restaurante y panel de administración
  ui/                 Componentes base de shadcn/ui
lib/
  soundtrack.ts       Música, fundidos y controles de volumen
public/
  images/             Fotos de los carteles y del menú
  models/             Recursos de audio y modelo 3D
```

## Ejecutar en local

Requisitos: **Node.js 20+** y **pnpm**.

```bash
pnpm install
pnpm dev
```

Abre `http://localhost:3000`.

Para la versión de producción:

```bash
pnpm build
pnpm start
```

## Privacidad

La experiencia no envía datos personales a ningún servidor: los menús, códigos, volumen y ajustes visuales viven únicamente en tu navegador. Esa es también la razón de que todo sea tan personal.

---

<p align="center"><em>Hecho con cariño, nieve y un poco de WebGL.</em></p>
