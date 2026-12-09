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

No es una web al uso: es **una sorpresa interactiva**. Empieza como una portada de invierno, continúa como un pequeño juego 3D en el que patinas sobre un río helado durante 850 metros y termina en un **menú de restaurante privado** que hay que desbloquear con un código. Y si te quedas con ganas de más, el **modo infinito** deja el río abierto para seguir patinando sin final.

Todo está pensado como un recorrido emocional: la estela luminosa marca el camino, las fotos personales aparecen como carteles sobre el hielo y el premio final es una mesa para dos.

- **Recorrido**: patina, gira, frena, salta y encadena trucos sobre el hielo.
- **Coleccionables**: 13 corazones azules y las letras **B E S O** repartidas por el río.
- **Recuerdos**: carteles con fotos reales que se pueden "ver" con una pequeña cinemática.
- **Final**: al llegar a la puerta del restaurante, la cámara entra en un menú privado.
- **Mundo infinito / abierto**: un segundo recorrido sin meta (`/seguir`) con biomas, misiones, turbo, guardado y un skatepark low-poly para hacer grinds.
- **Multijugador**: salas privadas con contraseña en el mundo infinito para patinar acompañado en tiempo real.

## Capturas del juego

| Patinando entre carteles | Coleccionables y HUD |
| :---: | :---: |
| <img src="public/capts%20(1).png" alt="Patinadora junto a un cartel con fotos sobre el hielo" width="100%" /> | <img src="public/capts%20(2).png" alt="Vista del río helado con corazones y contador de progreso" width="100%" /> |

### El mundo infinito y su skatepark

<p align="center">
  <img src="public/infinito%20(2).png" alt="Skatepark del mundo infinito con barras de grind, quarters y el río helado sin final" width="100%" />
</p>
<p align="center"><em>El modo infinito: barras de grind, quarters y un río abierto sin meta que no termina nunca.</em></p>

| Río sin final |
| :---: |
| <img src="public/infinito%20(1).png" alt="Vista del río del mundo infinito entre biomas de invierno" width="100%" /> |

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
- Avatar 3D alternativo (Quaternius *Animated Woman*, CC0) con esqueleto animado mediante código.
- HUD con distancia, corazones, letras BESO, progreso y contador de FPS.

### 3. El mundo infinito / abierto (Río sin final)
Se entra desde el menú del juego (**Mundo infinito**) o directamente en `/seguir`. El río continúa más allá del restaurante, se juega sobre un mundo abierto por chunks y **no hay meta**:

- **Biomas por distancia**: cada 500 m cambia el ambiente entre *Bosque helado*, *Cañón de hielo*, *Cielo de aurora*, *Niebla densa*, *Atardecer* y *Ventisca*. La niebla, el sol y la exposición se adaptan suavemente al bioma.
- **Misiones encadenadas**: recorrer metros y hacer trucos (5, 15, 30…). El HUD muestra la misión actual y su barra de progreso.
- **Guardado local**: pausa con `Esc` o el botón **Menú** para continuar, guardar, cargar, reiniciar o volver al inicio. La partida se conserva en `localStorage`.
- **Turbo**: seis clics rápidos sobre el hielo activan o desactivan una aceleración extra con estela de nieve. Solo acelera mientras impulses y se apaga solo al dejar de hacerlo (o al frenar), volviendo al ritmo normal y frenando poco a poco.
- **Skatepark low-poly**: barras de grind y quarters generados en los laterales del río (al principio aparece una única barra centrada, lejos del punto de salida). También se pueden colocar delante de la patinadora desde el menú de trucos (clic derecho → **Barra de grind** / **Quarter**).
- **Grinds**: al pasar por encima de una barra (o caer cerca de ella) la patinadora se engancha, desliza con chispas de nieve, suma puntos y trucos, y puede saltar con `Espacio`. Sobre el raíl, **mover el ratón** cambia el estilo: arriba *a una pierna*, abajo *de lado* y al volver al punto inicial *normal*.
- **Quarters**: se suben completos siguiendo la curva (los patines se mantienen pegados y el cuerpo se inclina con el ángulo real de la rampa) y se sale por el labio con un mini salto para enlazar trucos aéreos.

### 4. Multijugador (salas con contraseña)

El modo infinito puede jugarse acompañado. Desde **Menú → Multijugador** se crea una sala protegida por contraseña o se entra con un código de 6 caracteres:

- **Salas privadas**: código corto y contraseña obligatoria (4–32 caracteres), plazas configurables (2–12) y anfitrión con traspaso automático.
- **Patinaje compartido**: cada jugador ve al resto con su avatar animado, nombre y anilla de color. Al entrar apareces junto al anfitrión para patinar en el mismo tramo del río.
- **Tiempo real**: posición, saltos, altura y grinds se sincronizan a ~16 Hz con interpolación suave. La interfaz muestra latencia, jugadores en línea y estado de la conexión.
- **Reconexión**: si se corta la red, el cliente reintenta solo y recupera su sitio durante 30 s; las desconexiones se detectan al instante.
- **Servidor propio**: WebSocket en JavaScript sin dependencias (`server/multiplayer-server.mjs`), con validación de todos los mensajes y límites anti-abuso.

Configuración y operación: [docs/multijugador.md](docs/multijugador.md) · Informe de validación: [docs/validacion-multijugador.md](docs/validacion-multijugador.md).

### 5. El menú (después del río)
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
| Saltar / salir del raíl | `Espacio` |
| Trucos en el aire | `Q` · `E` · `R` · `F` · `↑` |
| Piruetas de suelo (camel / sentada) | `C` / `X` |
| Menú de trucos | Clic derecho (rueda radial) |
| Colocar barra o quarter (modo infinito) | Clic derecho → **Barra de grind** / **Quarter** |
| Cambiar estilo de grind | Mover el ratón arriba/abajo sobre el raíl |
| Turbo (modo infinito) | 6 clics rápidos seguidos |
| Pausa y partida (modo infinito) | `Esc` o botón **Menú** |
| Salas multijugador (modo infinito) | **Menú → Multijugador** |
| Ver una foto | Clic en el botón **VER** del cartel |

El **menú del juego** (arriba a la derecha) aparece al pasar el ratón por esa esquina: personaje, atmósfera, color del río, salto al restaurante, acceso al **Mundo infinito** y controles de música (pausar, reiniciar y volumen).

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
| Tiempo real | **WebSocket nativo** en un servidor Node.js propio (sin dependencias), mensajes JSON y reconexión con token |
| Persistencia | **localStorage** para menús, volumen, ajustes de niebla, profundidad de campo, color del río y guardado del modo infinito |
| Analítica | **Vercel Analytics** (solo en producción) |
| Tipografía | **Cormorant Garamond** desde Google Fonts |
| Gestor de paquetes | **pnpm 12** |

Además se usan recursos generados en tiempo real: texturas de hielo, niebla, resplandores y estelas creadas con **Canvas 2D** y shaders, en lugar de imágenes pesadas. El skatepark (raíles de grind y quarters) es geometría **low-poly generada en código** con `BoxGeometry`, `CylinderGeometry` y `ExtrudeGeometry`, para mantener la estética y no depender de modelos externos.

## Estructura del proyecto

```text
instrumentation.ts    Arranque automático del servidor de salas con el juego
Dockerfile.multiplayer  Imagen del servidor de salas para Railway/Render/Fly/VPS
app/                  Layout, metadatos y estilos globales
  seguir/page.tsx     Modo infinito: monta el juego sin meta
components/
  experience.tsx      Orquesta las fases: portada → juego → menú
  blade-intro.tsx     Animación de la cuchilla luminosa
  game-stage.tsx      HUD, menú de trucos y menú de partida
  multiplayer-panel.tsx  Panel de crear y unirse a salas
  game/               Motor 3D (mundo, hielo, personaje, audio, efectos…)
    endless.ts        Curvas del río infinito, biomas, misiones y guardado
    multiplayer.ts    Cliente de salas, reconexión y sincronización
    remote-skaters.ts Avatares remotos interpolados
    skatepark.ts      Barras de grind y quarters low-poly, detección y piezas
    world.ts          Generación de chunks y unión del decorado
  menu-experience.tsx Menú del restaurante y panel de administración
  ui/                 Componentes base de shadcn/ui
lib/
  soundtrack.ts       Música, fundidos y controles de volumen
server/
  multiplayer-server.mjs  Servidor WebSocket de salas (sin dependencias)
  test-multiplayer.mjs    Pruebas de integración de salas y sincronización
docs/
  multijugador.md         Configuración y operación del servidor
  despliegue-vercel.md    Guía de despliegue en Vercel + servidor de salas
  validacion-multijugador.md  Informe de compatibilidad y estabilidad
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

El servidor de salas del multijugador **se inicia automáticamente** al arrancar el juego: no hay que abrir nada más. El cliente se conecta por defecto a `ws://<host del juego>:8787`. En red local, abre el juego desde el móvil con la IP del PC y escribe esa misma IP en el panel de multijugador si hace falta. Toda la configuración y el diagnóstico están en [docs/multijugador.md](docs/multijugador.md).

Si prefieres ejecutar las salas por separado (o en otra máquina), usa `pnpm multiplayer`.

Pruebas del servidor de salas:

```bash
pnpm test:multiplayer
```

## Despliegue

La web puede desplegarse en **Vercel** sin configuración especial. El servidor de salas necesita un proceso Node persistente (Railway, Render, Fly.io o un VPS), porque mantiene conexiones WebSocket y las salas en memoria.

1. Importa el repositorio en Vercel (Next.js) y despliega.
2. Despliega `Dockerfile.multiplayer` en un host Node y anota su URL pública.
3. En Vercel define `NEXT_PUBLIC_MULTIPLAYER_URL=wss://tu-servicio` y vuelve a desplegar.
4. En el host de salas define `MP_ALLOWED_ORIGINS=https://tu-app.vercel.app`.

Guía paso a paso, límites y verificación: [docs/despliegue-vercel.md](docs/despliegue-vercel.md).

## Privacidad

La experiencia guarda los menús, códigos, volumen, ajustes visuales y la partida del modo infinito únicamente en tu navegador. La única excepción es el multijugador: al crear o unirse a una sala, tu nombre y la posición de tu patinadora se envían a tu propio servidor de salas para sincronizar la partida; no se envían a terceros. Esa es también la razón de que todo sea tan personal.

---

<p align="center"><em>Hecho con cariño, nieve y un poco de WebGL.</em></p>
