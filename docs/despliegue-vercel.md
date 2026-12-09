# Despliegue en Vercel + servidor de salas

La web (Next.js) puede vivir en **Vercel**. Las salas multijugador necesitan un proceso Node
persistente, porque guardan el estado en memoria y mantienen conexiones WebSocket abiertas.
Por eso se despliegan en **dos sitios**:

```
Vercel  ──►  https://tu-app.vercel.app      (juego, páginas y assets)
Servidor de salas  ──►  wss://tu-salas...   (WebSocket + /health)
```

No hace falta base de datos ni dependencias npm: el servidor solo usa módulos nativos de Node.

## 1. Desplegar la web en Vercel

1. Sube el repositorio a GitHub/GitLab/Bitbucket.
2. En Vercel: **Add New → Project → Import** y selecciona el repositorio.
3. Framework: **Next.js** (se detecta solo). Build: `pnpm build`. Install: `pnpm install`.
4. Añade la variable `NEXT_PUBLIC_MULTIPLAYER_URL` cuando tengas la URL del servidor de salas
   (paso 3). Es una variable de build: si la cambias, hay que **redesplegar**.
5. Deploy.

El archivo `instrumentation.ts` detecta Vercel y **no intenta abrir el puerto 8787** en las
funciones serverless, así que no hay errores en el arranque.

## 2. Desplegar el servidor de salas

Se incluye `Dockerfile.multiplayer` (contexto: raíz del repo). No instala dependencias.

### Opción A · Railway (recomendada)

1. Crea una cuenta en [railway.com](https://railway.com) (puedes entrar con GitHub).
2. **New Project → Deploy from GitHub repo** y elige este repositorio.
3. En el servicio, abre **Variables** y añade:
   - `RAILWAY_DOCKERFILE_PATH=Dockerfile.multiplayer` — el archivo no se llama `Dockerfile`, así que hay que indicarle la ruta.
   - `MP_ALLOWED_ORIGINS=https://tu-app.vercel.app`
   - No añadas `MP_PORT`: Railway inyecta `PORT` y el servidor lo usa automáticamente.
4. **Settings → Build**: comprueba que el builder sea **Dockerfile** y la ruta `Dockerfile.multiplayer`.
5. **Settings → Networking → Generate Domain**. Obtendrás una URL tipo
   `https://invierno-salas-production.up.railway.app`; para el juego será la misma con `wss://`.
6. **Deploy** y revisa los logs: `[mp] servidor multijugador escuchando en ws://0.0.0.0:…`.
7. Abre `https://TU-DOMINIO/health` y comprueba que responde `{"ok":true,...}`.
8. Réplicas: **1**. Las salas viven en memoria; no escales horizontalmente sin Redis.

#### ¿Queda siempre abierto en Railway?

- **Trial de 30 días**: sí, el servicio corre siempre encendido.
- **Plan Free**: el servicio es *serverless* y se duerme tras 5–10 minutos **sin tráfico de
  salida**. Mientras haya jugadores conectados, el WebSocket genera tráfico (estados y latidos) y
  permanece despierto. Cuando todos salen, se duerme y la siguiente conexión lo despierta en unos
  segundos. Como las salas vacías se borran solas, dormir sin jugadores no rompe nada.
- **Plan Hobby (de pago)**: siempre encendido, sin depender del tráfico.
- Si Railway reinicia el servicio (deploy, mantenimiento) mientras hay partida, las salas en
  memoria se pierden y los clientes deben crear o unirse de nuevo; el cliente detecta la
  desconexión y lo avisa.

Referencia oficial: [Dockerfiles en Railway](https://docs.railway.com/builds/dockerfiles).

### Opción B · Render

1. **New → Web Service → Docker**.
2. Dockerfile Path: `./Dockerfile.multiplayer` · Context Directory: `.`.
3. Health Check Path: `/health`.
4. Variables: `MP_ALLOWED_ORIGINS=https://tu-app.vercel.app`.
5. Plan: el gratuito se suspende por inactividad (las salas en memoria se pierden). Para
   partidas estables, usa un plan siempre activo o un VPS pequeño.

### Opción C · Fly.io o VPS

- Fly.io: `fly launch` con el Dockerfile y `internal_port = 8787`; Fly termina TLS y expone
  `wss://…`.
- VPS: `docker build -f Dockerfile.multiplayer -t invierno-salas .` y ejecuta el contenedor
  detrás de Caddy/Nginx con TLS (ver `docs/multijugador.md`, sección 7).

### Probar la imagen en local

```bash
docker build -f Dockerfile.multiplayer -t invierno-salas .
docker run --rm -p 8787:8787 -e MP_ALLOWED_ORIGINS='*' invierno-salas
curl http://localhost:8787/health
```

## 3. Conectar Vercel con el servidor de salas

En Vercel: **Project → Settings → Environment Variables**:

| Variable | Valor |
| --- | --- |
| `NEXT_PUBLIC_MULTIPLAYER_URL` | `wss://TU-SERVICIO` (sin barra final) |

Marca Production (y Preview/Development si quieres el mismo servidor) y **redeploy**.
El cliente usa esa URL y el panel la muestra en «Servidor».

En el host de salas:

| Variable | Valor |
| --- | --- |
| `MP_ALLOWED_ORIGINS` | `https://tu-app.vercel.app` (o `*` mientras pruebas) |

Orígenes múltiples separados por comas. Los dominios de *preview* de Vercel cambian en cada
despliegue: para probarlos, añádelos a la lista o usa `*` temporalmente. Si pruebas desde local
contra el servidor desplegado, añade también `http://localhost:3000`.

## 4. Verificar

1. Abre `https://tu-app.vercel.app/seguir`.
2. **Menú → Multijugador → Crear sala protegida**.
3. Comprueba en los logs del host de salas: `sala XXXXXX creada por …`.
4. Abre la misma URL desde el móvil, entra con el código y la contraseña y patina junto al
   anfitrión.
5. `https://TU-SERVICIO/health` debe responder `{"ok":true,...}`.

Si falla:

- **Mezcla de protocolos**: la página es `https`, así que la URL debe ser `wss://`.
- **Origen bloqueado**: revisa `MP_ALLOWED_ORIGINS` y los logs del servidor.
- **Servicio dormido**: el primer intento puede tardar unos segundos; el cliente reintenta solo.
- **Más de una réplica**: las salas no se comparten entre instancias.
- **Variable sin redesplegar**: `NEXT_PUBLIC_*` se incrusta en el build.

## 5. Decisiones y límites

- **Una instancia**: el estado de salas, anfitrión y posiciones está en memoria. Si el host
  reinicia o se suspende, las salas desaparecen; los clientes lo detectan y muestran el aviso.
- **Sin base de datos**: no hay que contratar Redis para este diseño de una sola instancia.
- **WebSockets nativos de Vercel**: desde 2026 Vercel Functions admite WebSockets (GA en octubre
  de 2026) mediante `upgradeWebSocket()` de `@vercel/functions`, pero cada conexión queda atada a
  una instancia, se cierra al alcanzar la duración máxima de la función y las salas en memoria no
  se comparten entre instancias. Para este multijugador haría falta Redis y adaptar el servidor;
  por eso se recomienda el proceso Node persistente.
  Documentación: <https://vercel.com/docs/functions/websockets>.
- **Coste**: Vercel para la web y un servicio pequeño para las salas. Los planes gratuitos de
  Railway/Render pueden suspenderse; un VPS de gama baja o un plan siempre activo evita cortes.

## 6. Alternativa: todo en Vercel con WebSockets nativos

Solo tiene sentido si aceptas añadir `@vercel/functions` y un almacén compartido (por ejemplo
Redis del Marketplace). Habría que:

1. Crear una Route Handler en `app/api/mp/route.ts` con `upgradeWebSocket()`.
2. Mover salas, anfitrión y estados a Redis (o pub/sub) para que sobrevivan entre instancias.
3. Aceptar que la conexión se corta al llegar a la duración máxima de la función y que el cliente
   reconecte (ya está implementado).

Es más trabajo y más piezas que el servidor propio; para una experiencia estable de patinaje se
recomienda la arquitectura de dos despliegues descrita arriba.
