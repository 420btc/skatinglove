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
- **Final**: al llegar a la puerta del restaurante, un golden retriever espera en la entrada y la cámara entra en un menú privado.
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
- **Alejandra 3D**, el avatar único del juego: modelo GLB hecho con **Meshy**, con rig propio y clips de animación para patinar, frenar, saltar, hacer trucos, caer y montar en trineo.
- Fauna viva: ciervos pastando en las orillas y un oso polar entre los árboles. Si te acercas mucho a un ciervo, se detiene, te mira de frente y suelta corazones rojos como si estuviera enamorado. Al alejarte, se queda pensando con una nube de pensamiento y frases dulces.
- **Hanna, la golden retriever**: el modelo GLB `hanna1k.glb` (3k triángulos, hecho con Meshy) con sus animaciones `dog_idle`, `dog_walk` y `dog_run`. Al llegar al restaurante sale del pasillo andando con calma, sube el escalón del porche y espera de frente; en el mundo infinito nos acompaña corriendo por la orilla. La altura de las patas se mide por clip para que queden exactamente sobre la nieve, el hielo y la madera.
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
- **Trineo**: se puede coger o dejar desde el menú del infinito. Alejandra usa su variante con clips `sled_*` y el trineo deja dos huellas de listones; también se puede bajar en multijugador y compartir el trineo con otro jugador sentado detrás.
- **El golden compañero**: el mismo perro de la puerta corre por la nieve, por fuera del hielo, a la derecha y de vez en cuando cruza el río para seguirte por la izquierda. Su velocidad mueve los clips `dog_walk`/`dog_run` a la cadencia real medida (1,12 y 2,90 m/s) y, al pararse, reproduce `dog_idle`. Si te paras cerca y lo miras, se gira hacia ti y suelta corazones; de vez en cuando sus pensamientos de amor aparecen flotando delante del camino.

### 4. Multijugador (salas con contraseña)

El modo infinito puede jugarse acompañado. Desde **Menú → Multijugador** se crea una sala protegida por contraseña o se entra con el mismo nombre de sala y la misma contraseña:

- **Salas privadas P2P**: nombre de sala + contraseña obligatoria (4–32 caracteres) y hasta 4 patinadores (anfitrión + 3). La sala vive en el navegador del anfitrión.
- **Patinaje compartido**: cada jugador ve al resto con su avatar de Alejandra 3D, sus huellas en el hielo y su nombre. Cada plaza tiñe el modelo con su color (verde, azul, violeta y ámbar) para distinguirse. Al entrar apareces junto al anfitrión para patinar en el mismo tramo del río.
- **Trineo compartido**: si solo uno lleva trineo, el aviso circular permite invitar al otro a subir; el pasajero se sienta detrás manteniendo su color de plaza y el conductor sigue pilotando.
- **Tiempo real**: posición, saltos, altura y grinds se sincronizan a ~30 Hz con reenvío inmediato en el host e interpolación suave (80 ms). La interfaz muestra latencia, jugadores en línea y estado de la conexión.
- **Reconexión**: si se corta la red, el cliente reintenta solo y recupera su plaza durante 60 s; el anfitrión puede expulsar jugadores.
- **Sin backend**: WebRTC directo con PeerJS 1.5.4 (CDN) solo como broker de señalización. Chat con burbujas sobre los avatares incluido.

Arquitectura, protocolo y diagnóstico: [docs/multijugador.md](docs/multijugador.md).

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

El **menú del juego** (arriba a la derecha) aparece al pasar el ratón por esa esquina: atmósfera, color del río, salto al restaurante, acceso al **Mundo infinito**, trineo (solo en el infinito) y controles de música (pausar, reiniciar y volumen).

---

## Tecnologías utilizadas

| Área | Herramientas |
| --- | --- |
| Framework | **Next.js 16.4** (App Router) y **React 19** |
| Lenguaje | **TypeScript 5.7** |
| 3D / WebGL | **Three.js 0.128**, shaders personalizados, `BufferGeometry`, `InstancedMesh`, postprocesado *Bokeh* |
| Modelos 3D | **Meshy** (Alejandra 3D y Hanna) exportados como GLB; animaciones reproducidas con `AnimationMixer` de Three.js |
| Estilos | **Tailwind CSS 4**, `tw-animate-css`, CSS propio con *glassmorphism*, animaciones y transiciones |
| Componentes UI | **shadcn/ui** (estilo *base-nova*), `@base-ui/react`, `class-variance-authority`, `clsx`, `tailwind-merge` |
| Iconografía | **Lucide React** |
| Audio | **Web Audio API** (detección de pasos sobre `sound1.mp3`) y reproducción de la banda sonora *Copos de Nieve* |
| Tiempo real | **WebRTC P2P** con **PeerJS 1.5.4** (CDN): host autoritativo, estados a ~30 Hz con fan-out inmediato, ping y reconexión sin servidor propio |
| Persistencia | **localStorage** para menús, volumen, ajustes de niebla, profundidad de campo, color del río y guardado del modo infinito |
| Analítica | **Vercel Analytics** (solo en producción) |
| Tipografía | **Cormorant Garamond** desde Google Fonts |
| Gestor de paquetes | **pnpm 12** |

Además se usan recursos generados en tiempo real: texturas de hielo, niebla, resplandores y estelas creadas con **Canvas 2D** y shaders, en lugar de imágenes pesadas. El skatepark (raíles de grind y quarters) es geometría **low-poly generada en código** con `BoxGeometry`, `CylinderGeometry` y `ExtrudeGeometry`, para mantener la estética y no depender de modelos externos.

Los modelos 3D principales se generaron con **Meshy** y se exportaron como GLB: **Alejandra 3D** (`models/AlejandraRig1.glb`, con clips de animación propios y la variante `patinadora-trineo.glb` que añade los clips `sled_*`) y **Hanna** (`models/animals/hanna1k.glb`). El trineo (`trineo-listones.glb`) es una malla GLB aparte que se clona para cada jugador.

## Estructura del proyecto

```text
app/                  Layout, metadatos y estilos globales
  seguir/page.tsx     Modo infinito: monta el juego sin meta
components/
  experience.tsx      Orquesta las fases: portada → juego → menú
  blade-intro.tsx     Animación de la cuchilla luminosa
  game-stage.tsx      HUD, menú de trucos y menú de partida
  multiplayer-panel.tsx  Panel de crear y unirse a salas
  game/               Motor 3D (mundo, hielo, personaje, audio, efectos…)
    endless.ts        Curvas del río infinito, biomas, misiones y guardado
    multiplayer.ts    Salas P2P, handshake, host y sincronización
    remote-skaters.ts Avatares remotos interpolados y burbujas de chat
    skatepark.ts      Barras de grind y quarters low-poly, detección y piezas
    world.ts          Generación de chunks y unión del decorado
  menu-experience.tsx Menú del restaurante y panel de administración
  ui/                 Componentes base de shadcn/ui
lib/
  soundtrack.ts       Música, fundidos y controles de volumen
docs/
  multijugador.md     Arquitectura P2P, protocolo y diagnóstico
public/
  images/             Fotos de los carteles y del menú
  models/             GLB de Alejandra, Hanna, fauna y vegetación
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

El multijugador funciona sin backend: PeerJS (CDN) solo empareja los navegadores y las
posiciones viajan directas por WebRTC. Crea una sala desde **Menú → Multijugador** y comparte
el nombre y la contraseña. Toda la arquitectura, el protocolo y el diagnóstico están en
[docs/multijugador.md](docs/multijugador.md).

## Despliegue

La web puede desplegarse en **Vercel** sin configuración especial, porque no hay servidor de
salas que mantener. Al no haber backend propio, el multijugador depende del broker público de
PeerJS y de los servidores STUN públicos para establecer la conexión directa.

## Privacidad

La experiencia guarda los menús, códigos, volumen, ajustes visuales y la partida del modo infinito únicamente en tu navegador. La única excepción es el multijugador: al crear o unirse a una sala, tu nombre y la posición de tu patinadora viajan directos a los demás navegadores de la sala (y pasan por el broker público de PeerJS solo para el emparejamiento); no se envían a terceros. Esa es también la razón de que todo sea tan personal.

---

<p align="center"><em>Hecho con cariño, nieve y un poco de WebGL.</em></p>
