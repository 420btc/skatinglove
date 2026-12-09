# Multijugador del mundo infinito

Sistema de salas con contraseña para patinar acompañado en **Río sin final** (`/seguir`).
Incluye un servidor WebSocket propio, sin dependencias externas, y la integración completa en
el cliente (avatares remotos, sincronización y reconexión).

## 1. Arquitectura

```
Navegador (PC o móvil) ──WebSocket──► server/multiplayer-server.mjs
        │                                   │
        │  estado a ~16 Hz                  │  salas en memoria, contraseñas scrypt
        ▼                                   ▼
components/game/multiplayer.ts        estados a ~20 Hz por sala
components/game/remote-skaters.ts     (máx. 12 jugadores por sala)
```

- **Servidor dedicado**: HTTP + WebSocket nativo (RFC 6455) escrito en JavaScript, sin `ws` ni
  otras librerías. Implementa handshake, tramas, fragmentación, ping/pong y cierre.
- **Salas**: código de 6 caracteres, contraseña obligatoria (4–32), anfitrión con migración
  automática, límite de plazas y cierre al quedar vacías.
- **Sincronización**: el cliente envía posición, altura, rumbo, velocidad y flags de salto/grind.
  El servidor valida y difunde el estado del resto de jugadores.
- **Reconexión**: token de sesión + ventana de gracia (30 s por defecto). Si se cae la red, el
  cliente reintenta con backoff exponencial y recupera su sitio en la sala.
- **Avatares**: patinadora lowpoly animada, anilla de color y etiqueta con el nombre;
  interpolación con 110 ms de buffer para que el movimiento sea fluido.

## 2. Requisitos

- Node.js 18 o superior (probado con Node 24).
- No hay que instalar nada: el servidor solo usa módulos nativos (`http`, `crypto`).
- El servidor y los navegadores deben poder alcanzarse por red (LAN o Internet).

## 3. Arranque del servidor

El servidor de salas **se inicia solo** con el juego mediante `instrumentation.ts`. Al arrancar la app:

```bash
pnpm dev
```

se levantan a la vez la web (puerto 3000) y las salas (puerto 8787):

```
[mp] servidor de salas listo en ws://0.0.0.0:8787 (iniciado con el juego)
```

Lo mismo ocurre con `pnpm start` en producción. **No hay que abrir otra terminal ni arrancar nada antes.**

Para desactivar el arranque automático (por ejemplo si usas un servidor de salas externo):

```bash
MP_AUTOSTART=0 pnpm dev
```

En plataformas serverless (Vercel, Lambda) el arranque automático se omite porque no es posible escuchar un puerto; en ese caso configura `NEXT_PUBLIC_MULTIPLAYER_URL` apuntando a un servidor de salas propio.

### Arranque manual (opcional)

Si prefieres ejecutar las salas por separado, en otra máquina o con otra configuración:

```bash
node server/multiplayer-server.mjs
# o
pnpm multiplayer
```

Si ya están iniciadas con el juego, el comando avisa de que el puerto está ocupado; no hay que hacer nada.

Comprobación rápida:

```bash
curl http://localhost:8787/health
# {"ok":true,"protocol":1,"rooms":0,"connections":0,"players":0,"online":0,"uptimeMs":...}
```

## 4. Configuración del servidor

Todas las opciones se leen de variables de entorno (o del objeto que recibe
`createMultiplayerServer()` si se embebe en otro proceso).

| Variable | Por defecto | Descripción |
| --- | --- | --- |
| `MP_PORT` / `PORT` | `8787` | Puerto de escucha. |
| `MP_HOST` | `0.0.0.0` | Interfaz de red. `0.0.0.0` permite LAN. |
| `MP_MAX_ROOMS` | `200` | Salas simultáneas. |
| `MP_MAX_CONNECTIONS` | `300` | Conexiones WebSocket simultáneas. |
| `MP_MAX_PLAYERS` | `8` | Plazas por defecto al crear una sala (2–12). |
| `MP_GRACE_MS` | `30000` | Ventana de reconexión antes de liberar la ranura. |
| `MP_EMPTY_TTL_MS` | `60000` | Vida de una sala vacía tras una desconexión (0 = no borrar). |
| `MP_ROOM_TTL_MS` | `43200000` | Vida máxima de una sala vacía (12 h). |
| `MP_ALLOWED_ORIGINS` | `*` | Lista separada por comas de orígenes permitidos. |
| `MP_QUIET` | `0` | `1` silencia los logs de actividad. |
| `MP_AUTOSTART` | `1` | `0` desactiva el arranque automático de las salas con Next.js. |

Ejemplo para producción:

```bash
MP_PORT=8787 MP_ALLOWED_ORIGINS=https://mi-juego.com node server/multiplayer-server.mjs
```

También se puede importar el servidor desde otro proceso Node:

```js
import { createMultiplayerServer } from './server/multiplayer-server.mjs';

const mp = createMultiplayerServer({ port: 8787, graceMs: 45000 });
const port = await mp.listen();
// ...
await mp.close();
```

## 5. Configuración del cliente

El cliente calcula por defecto `ws://<mismo-host-del-juego>:8787`:

- PC en local: `ws://localhost:8787`.
- Móvil en la misma red: si abres el juego en `http://192.168.1.40:3000/seguir`, se conectará a
  `ws://192.168.1.40:8787` automáticamente.

Se puede cambiar de tres formas:

1. **Panel de multijugador** del propio juego → apartado «Servidor». La dirección se guarda en
   `localStorage` para la próxima vez.
2. Variable de entorno en el build de Next.js:

   ```bash
   NEXT_PUBLIC_MULTIPLAYER_URL=ws://192.168.1.40:8787 pnpm build
   ```

3. Editando el campo «Servidor» antes de crear o unirse a una sala.

> Si el juego se sirve por HTTPS, el navegador exige `wss://`. Usa un proxy inverso con TLS
> (sección 7).

## 6. Jugar entre PC y móvil en la misma red

1. Arranca el servidor: `node server/multiplayer-server.mjs`.
2. Averigua la IP local del PC (`ipconfig` en Windows, `ip a` en Linux/macOS).
3. Arranca el juego escuchando en la red, por ejemplo `pnpm dev -- -H 0.0.0.0`.
4. En el PC abre `http://localhost:3000/seguir`; en el móvil, `http://IP-DEL-PC:3000/seguir`.
5. En el PC: Menú → Multijugador → crea la sala con una contraseña.
6. En el móvil: Menú → Multijugador → escribe el código y la contraseña.
7. Permite el puerto `8787/TCP` en el firewall de Windows si el móvil no conecta.

Al entrar, el nuevo jugador aparece unos metros detrás del anfitrión para patinar juntos.

## 7. Publicación con HTTPS (wss)

El servidor no gestiona TLS: colócalo detrás de un proxy inverso. Ejemplo con Caddy:

```
juego.mi-dominio.com {
  reverse_proxy /ws* localhost:8787
}
```

Nginx equivalente:

```nginx
location /ws {
  proxy_pass http://127.0.0.1:8787;
  proxy_http_version 1.1;
  proxy_set_header Upgrade $http_upgrade;
  proxy_set_header Connection "upgrade";
  proxy_read_timeout 75s;
}
```

En ese caso configura el cliente con `NEXT_PUBLIC_MULTIPLAYER_URL=wss://juego.mi-dominio.com/ws`
o escríbelo en el panel.

Para desplegar la web en **Vercel** con el servidor de salas en un host aparte, sigue la guía
paso a paso: [despliegue-vercel.md](despliegue-vercel.md).

## 8. Protocolo (resumen)

Todos los mensajes son JSON de texto. El servidor limita cada mensaje a 8 KB.

### Cliente → servidor

| `t` | Campos | Descripción |
| --- | --- | --- |
| `create` | `name`, `roomName`, `password`, `maxPlayers` | Crea la sala y une al jugador como anfitrión. |
| `join` | `code`, `password`, `name`, `token?` | Entra o se reconecta (si envía `token`). |
| `leave` | — | Sale de la sala. |
| `state` | `s: {x, y, z, h, sp, a, g}` | Estado de patinaje propio. |
| `ping` | `ts` | Latido de la aplicación. |

### Servidor → cliente

| `t` | Contenido |
| --- | --- |
| `joined` | `selfId`, `token`, `room`, `players`, `spawn`, `snapshot`, `rejoined`. |
| `room` | `room` y `players` actualizados (entradas, salidas, anfitrión, conexión). |
| `states` | `list: [[id, estado], ...]` del resto de jugadores. |
| `error` | `code` y `message` (contraseña, sala llena, etc.). |
| `left` | Confirmación de salida. |
| `pong` | Respuesta al latido con la marca de tiempo. |

### Códigos de error relevantes

`bad_password`, `not_found`, `room_full`, `server_full`, `invalid_password`, `already_in_room`,
`rate_limited`, `bad_message`, `not_in_room`.

## 9. Seguridad y estabilidad

- Contraseñas con **scrypt + salt** y comparación en tiempo constante; nunca se guardan en claro
  ni se envían a otros jugadores. El cliente conserva la contraseña solo en `sessionStorage`
  (se borra al salir de la sala o cerrar la pestaña) para poder reconectar.
- Validación estricta de todos los campos: nombres sin caracteres de control ni `<>`, estados
  numéricos acotados (`x/z ±1e7`, `y 0–60`, `sp 0–80`), códigos normalizados.
- Límites: 12 creaciones/minuto por IP, 60 intentos de entrada/minuto, 60 mensajes/s por conexión
  (ráfaga 180), 8 KB por mensaje, 300 conexiones.
- Latido WebSocket cada 25 s; los sockets mudos se destruyen.
- Al desconectarse el anfitrión, el rol pasa al siguiente jugador en línea.
- Las salas vacías se cierran; las salas sin actividad se purgan.
- Estado en memoria: si reinicias el servidor, las salas desaparecen y los clientes muestran
  «La sala no existe o ha caducado».

## 10. Diagnóstico

| Síntoma | Causa probable | Solución |
| --- | --- | --- |
| El log no muestra `[mp] servidor de salas listo…` | `MP_AUTOSTART=0`, puerto ocupado o entorno serverless | Quita la variable, libera el puerto 8787 o arranca `pnpm multiplayer`. |
| «No se puede conectar…» | Servidor apagado o URL incorrecta | Arranca el servidor y revisa la dirección en el panel. |
| Funciona en PC pero no en móvil | Firewall o `localhost` en el móvil | Usa la IP del PC y abre el puerto 8787. |
| «Contraseña incorrecta» | Mayúsculas/errores al teclear | Vuelve a escribir la contraseña exacta (4–32). |
| «La sala no existe o ha caducado» | Reinicio del servidor o sala purgada | Crea una sala nueva. |
| Se queda en «Reconectando» | Red inestable | El cliente reintenta solo; revisa `/health`. |
| En HTTPS no conecta | Mezcla de `https` y `ws` | Publica el servidor con `wss` (sección 7). |

## 11. Archivos implicados

- `server/multiplayer-server.mjs`: servidor dedicado.
- `server/test-multiplayer.mjs`: pruebas de integración (`pnpm test:multiplayer`).
- `components/game/multiplayer.ts`: conexión, reconexión y estado de la sala.
- `components/game/remote-skaters.ts`: avatares remotos e interpolación.
- `components/multiplayer-panel.tsx`: interfaz de salas.
- `components/game/game.ts`: envío de estado, spawn junto al anfitrión y ciclo de vida.
- `components/game/game.css`: estilos del panel y del indicador de sala.
