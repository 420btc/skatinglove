# Multijugador P2P del mundo infinito

Sistema de salas para patinar acompañado en **Río sin final** (`/seguir`) usando **WebRTC
directo entre navegadores**. No hay servidor de juego, ni base de datos, ni backend: **PeerJS
1.5.4** (cargado por CDN desde el cliente) solo actúa como broker de señalización para
emparejar los navegadores.

## 1. Arquitectura

```
Anfitrión (listen server)                 Invitados
  ├─ PeerJS ID determinista  ◄─señalización─►  PeerJS público
  ├─ valida hello/welcome        WebRTC         solo envían su estado
  ├─ difunde estados ~30 Hz   ◄──────────────►  interpolan posiciones
  └─ sala, plazas, chat, kick
```

- **Host autoritativo de sala**: mantiene la lista de jugadores, las plazas (máximo 4:
  anfitrión + 3), la contraseña y la difusión de estados. El mundo sigue siendo procedural y
  determinista, así que cada navegador simula a su propia patinadora; el host centraliza la
  validación y el reparto.
- **Sin servidor propio**: PeerJS solo hace de señalización. Los datos viajan directos por el
  canal de datos WebRTC (`reliable: true`).
- **Sala determinista**: el nombre normalizado + la contraseña se hashean con **FNV-1a** en un
  peer ID tipo `m3d-xxxxxx` (`peerIdFor`). La contraseña nunca viaja dentro del ID; se valida en
  el handshake.
- **Handshake**: el invitado abre el canal y envía `hello` (nombre, sala, contraseña y `sid`).
  El host valida, asigna una plaza 2–4 y responde `welcome` con la sala, la lista de jugadores
  y una instantánea del estado actual. Si la partida ya está en marcha también envía `spawn`
  para aparecer junto al anfitrión.
- **Sincronización**: los invitados envían su estado a ~30 Hz (cada 33 ms). El host hace
  **fan-out inmediato** de cada estado al resto (sin esperar al siguiente ciclo), manda su
  propio estado al momento y cada 200 ms difunde además una instantánea completa de
  reconciliación. El cliente interpola los avatares remotos con un búfer de 80 ms.
- **Extras**: ping/pong cada 1,1 s con latencia visible, reconexión automática con la plaza
  reservada 60 s, chat con burbujas sobre los avatares y expulsión de jugadores por el
  anfitrión.
- **Estelas remotas**: cada cliente dibuja las huellas de los demás patinadores a partir de
  los estados recibidos, con un anillo de cintas propio y sin generar mensajes de red
  adicionales. Solo se marcan en el suelo, en marcha o girando, cada 0,16 m.

## 2. Uso

1. Anfitrión: menú de partida → **Multijugador** → nombre de sala + contraseña (4–32) →
   **Crear sala P2P**.
2. Invitados: **Multijugador** → el mismo nombre de sala y la misma contraseña → **Entrar**.
3. Comparte el nombre y la contraseña por donde quieras; no hace falta abrir puertos ni
   arrancar otro proceso.

El panel muestra el ID P2P de la sala (`m3d-xxxxxx`), las plazas, la latencia y el chat. El
anfitrión puede expulsar a un invitado con el botón de la lista.

## 3. Requisitos y límites

- Navegadores modernos con **WebRTC** (Chrome, Edge, Firefox, Safari recientes).
- El broker público de PeerJS y el CDN deben estar accesibles desde ambos navegadores.
- Se usan servidores **STUN** públicos; sin TURN, algunas redes simétricas muy restrictivas
  pueden no conseguir conexión directa.
- Si el anfitrión sale o cierra la pestaña, la sala se cierra: no hay migración de anfitrión
  (el estado vive en su navegador).
- La plaza de un invitado que se cae se guarda 60 s; si vuelve con la misma pestaña recupera su
  sitio sin reaparecer al lado del anfitrión.

## 4. Protocolo (resumen)

Mensajes de objetos por el canal de datos. El host limita a ~60 mensajes/s por invitado.

### Invitado → anfitrión

| `t` | Campos | Descripción |
| --- | --- | --- |
| `hello` | `name`, `room`, `password`, `sid` | Handshake inicial o reconexión. |
| `state` | `s: {x, y, z, h, sp, a, g, r}` | Estado propio a ~30 Hz. |
| `chat` | `text` | Mensaje de sala (máx. 140, 1/s). |
| `ping` / `pong` | `ts` | Latido y medición de latencia. |
| `bye` | — | Salida voluntaria. |

### Anfitrión → invitado

| `t` | Contenido |
| --- | --- |
| `welcome` | `selfId`, `room`, `players`, `snapshot`, `spawn`, `resumed`. |
| `room` | Lista de jugadores y sala actualizada (entradas, salidas, kick). |
| `states` | `list: [[id, estado], ...]` de todos los demás. |
| `chat` | Mensaje de otro jugador. |
| `kicked` / `closed` | Expulsión o cierre de la sala. |
| `error` | `code` (`room_full`, `bad_password`, `not_found`…). |
| `ping` / `pong` | Latencia. |

## 5. Archivos implicados

- `components/game/multiplayer.ts`: PeerJS, sala determinista, handshake, host, reconexión,
  ping, chat y kick.
- `components/game/remote-skaters.ts`: avatares interpolados y burbujas de chat.
- `components/multiplayer-panel.tsx`: interfaz de salas.
- `components/game/game.ts`: envío de estado, spawn junto al anfitrión y puente de chat.
- `components/game/game.css`: estilos del panel, badge y chat.

## 6. Diagnóstico

| Síntoma | Causa probable | Solución |
| --- | --- | --- |
| «No se pudo cargar PeerJS desde el CDN» | CDN bloqueado | Permite `unpkg.com` / `cdn.jsdelivr.net` o revisa la red. |
| «No se encontró la sala» | Nombre o contraseña distintos | Copia exactamente el nombre y la contraseña. |
| «La sala está completa» | 4 plazas ocupadas o reservadas | Espera a que expire una reserva (60 s). |
| «No se pudo conectar con el servicio de emparejamiento» | Broker PeerJS caído o red restrictiva | Reintenta; si persiste, prueba otra red. |
| Conecta en la misma red pero no entre redes | NAT simétrica sin TURN | Usa una red menos restrictiva o añade un TURN propio. |
| Se queda en «Reconectando» | Corte de red o anfitrión cerrando | Espera unos segundos; la plaza se reserva 60 s. |
