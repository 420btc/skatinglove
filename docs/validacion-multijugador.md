# Informe de validación · Multijugador del mundo infinito

Fecha: 2026-12-09
Ámbito: salas con contraseña, sincronización de patinaje, reconexión y compatibilidad PC/móvil
sobre el modo **Río sin final** (`/seguir`).

## 1. Resumen ejecutivo

| Área | Resultado |
| --- | --- |
| Arranque | Automático con `pnpm dev` / `pnpm start` mediante `instrumentation.ts`; `pnpm multiplayer` queda como opción manual |
| Servidor de salas y protocolo | **19/19 pruebas automatizadas correctas** |
| Validación de contraseñas | Correcta (scrypt + salt, comparación en tiempo constante) |
| Sincronización de estados | Correcta con 2 y 8 jugadores simultáneos |
| Reconexión y desconexiones | Correcta con token y ventana de gracia verificada |
| Migración de anfitrión | Correcta al salir o caer el anfitrión |
| Regresiones en el juego existente | Sin cambios en física, trucos, misiones, guardado ni recorrido normal |
| Compatibilidad física PC/móvil | Protocolo y diseño adaptativo validados; matriz de dispositivos documentada para ejecución manual |

Conclusión: la implementación es **apta para uso en LAN y en servidor propio**. La suite
automatizada cubre el ciclo completo de sala y sincronización. La comprobación en dispositivos
físicos concretos queda descrita como checklist al final, ya que este entorno no dispone de
navegadores móviles reales.

## 2. Entorno de pruebas

- Windows (PowerShell), Node.js **v24.0.0**.
- Servidor en `127.0.0.1` con puerto efímero (`port: 0`), `graceMs: 1500` y `emptyRoomTtlMs: 250`
  para acelerar los casos de expiración.
- Clientes: WebSocket nativo de Node (mismo protocolo JSON que usa el navegador).
- Sin dependencias externas: `node server/test-multiplayer.mjs`.

```
Servidor de pruebas en ws://127.0.0.1:64785
```

## 3. Resultados de la suite automatizada

Comando ejecutado:

```bash
node server/test-multiplayer.mjs
```

| # | Prueba | Resultado | Tiempo |
| --- | --- | --- | --- |
| 1 | `HTTP /health` responde `ok` y protocolo 1 | ✓ | 33 ms |
| 2 | Rechazo de contraseña demasiado corta al crear | ✓ | 41 ms |
| 3 | Creación de sala con código de 6 caracteres y anfitrión | ✓ | 92 ms |
| 4 | Entrada rechazada con contraseña incorrecta | ✓ | 92 ms |
| 5 | Entrada correcta y vista del anfitrión con 2 jugadores | ✓ | 77 ms |
| 6 | Estado de Beto sincronizado con Ana | ✓ | 46 ms |
| 7 | Estado de Ana sincronizado con Beto | ✓ | 47 ms |
| 8 | Acotado de valores de estado fuera de rango | ✓ | 76 ms |
| 9 | Sala llena rechaza al tercer jugador (`room_full`) y ofrece spawn del anfitrión | ✓ | 451 ms |
| 10 | Traspaso de anfitrión al salir Ana | ✓ | 31 ms |
| 11 | Reentrada con contraseña manteniendo el anfitrión | ✓ | 78 ms |
| 12 | Detección de desconexión brusca (`online: false`) y traspaso inmediato | ✓ | 15 ms |
| 13 | Reconexión con token dentro de la ventana de gracia | ✓ | 31 ms |
| 14 | Expiración de la ventana de gracia y liberación de ranura | ✓ | 1536 ms |
| 15 | Código inexistente devuelve `not_found` | ✓ | 31 ms |
| 16 | Mensajes inválidos rechazados sin tumbar la conexión | ✓ | 31 ms |
| 17 | Sincronización simultánea de 8 jugadores (7 estados en cada vista) | ✓ | 871 ms |
| 18 | Latido de aplicación responde `pong` con la marca de tiempo | ✓ | 31 ms |
| 19 | Cierre de la sala al quedar vacía por salida explícita | ✓ | 143 ms |

**Total: 19/19 correctas, 0 fallidas.**

## 4. Cobertura de requisitos

| Requisito | Implementación | Evidencia |
| --- | --- | --- |
| 1. Salas con contraseña y servidor propio | `server/multiplayer-server.mjs`, WebSocket nativo, códigos de 6 caracteres, scrypt | Pruebas 2–5, 9, 15 |
| 2. Patinaje compartido | Estado a ~16 Hz, difusión a ~20 Hz, avatares interpolados, spawn junto al anfitrión | Pruebas 6, 7, 9, 17 |
| 3. PC y móvil | Interfaz táctil existente + panel responsive, objetivos ≥ 48 px, safe-area, servidor en `0.0.0.0` | Análisis de CSS y protocolo; checklist §7 |
| 4. Sin romper lo existente | Cambios aditivos y condicionados a `endlessMode`; sin tocar física, trucos, misiones ni guardado | §6 |
| 5. Estabilidad | Reconexión con backoff, token, gracia, heartbeats, migración de anfitrión, límites y validación | Pruebas 8, 10–14, 16, 18–19 |
| 6. Pruebas | Suite de integración de 19 casos + matriz manual | §3 y §7 |
| 7. Entregables | Servidor, cliente, panel, documentación y este informe | §8 |

## 5. Mecanismos de estabilidad

- **Detección de desconexión**: heartbeat WebSocket cada 25 s en servidor y ping de aplicación cada
  15 s en cliente; un socket sin responder se destruye y el jugador pasa a `online: false`.
- **Reconexión**: token de sesión guardado en `sessionStorage`; el servidor conserva la ranura
  durante `MP_GRACE_MS` (30 s por defecto). El cliente reintenta con backoff exponencial
  (0,7 s → 9 s) y recupera el mismo `selfId`.
- **Sincronización en tiempo real**: buffer de 110 ms en el render remoto; interpolación de
  posición, altura y rumbo con extrapolación limitada al 30 % para absorber jitter.
- **Autoridad del servidor**: todos los estados se acotan (`x/z ±1e7`, `y 0–60`, `sp 0–80`);
  mensajes de más de 8 KB, opcodes inválidos o texto malformado se rechazan.
- **Límites anti-abuso**: 12 creaciones/minuto por IP, 60 entradas/minuto, 60 msg/s por conexión
  (ráfaga 180), 300 conexiones, 200 salas. Las infracciones persistentes cierran la conexión.
- **Ciclo de vida**: el anfitrión migra al siguiente jugador en línea; las salas vacías se borran;
  las salas sin actividad se purgan a las 12 h.

## 6. Análisis de regresiones

Archivos tocados y justificación:

| Archivo | Cambio | Riesgo |
| --- | --- | --- |
| `components/game/skater.ts` | `buildModern` pasa a exportado | Nulo: solo se añade visibilidad de una función existente. |
| `components/game/game.ts` | Puente multijugador, estado, spawn y limpieza | Bajo: los handlers salen de inmediato si `endlessMode` es falso; el envío y los avatares solo se ejecutan dentro del bloque `if (endlessMode)`. No se alteró ninguna fórmula de movimiento, truco, grind, rampa, misión o guardado. |
| `components/game/game.ts` (teclado) | Se ignoran eventos cuando el foco está en un campo de texto | Mejora: impide que escribir un nombre mueva a la patinadora; el juego con foco en el lienzo sigue igual. |
| `components/game-stage.tsx` | Botones y panel solo para `endless` | Nulo en el recorrido normal. |
| `components/game/game.css` | Bloque nuevo al final, con clases `mp-*` | Nulo: no se reescriben reglas existentes. |
| `package.json` | Scripts `multiplayer` y `test:multiplayer` | Nulo. |
| `server/*`, `components/game/multiplayer.ts`, `remote-skaters.ts`, `multiplayer-panel.tsx`, `docs/*` | Archivos nuevos | Nulo sobre el juego actual. |

Comprobaciones de no regresión razonadas:

- El recorrido original y la cinemática del restaurante no importan ni ejecutan el puente (está
  condicionado a `endlessMode`).
- El modo infinito conserva guardado, misiones, biomas, turbo, grind, quarters y trucos: el
  multijugador solo añade un consumidor de estado y avatares decorativos.
- El jugador que no abre el panel no establece ninguna conexión: `WebSocket` solo se crea al
  crear o unirse a una sala.
- Al salir de la partida se abandona la sala y se eliminan los avatares para no dejar conexiones
  ni objetos en la escena.

## 7. Compatibilidad PC / móvil

Elementos compartidos:

- Mismo cliente y protocolo; el servidor no distingue plataformas.
- La URL por defecto usa `location.hostname`, por lo que un móvil que abre el juego con la IP del
  PC apunta al mismo servidor sin configuración adicional.
- El panel reutiliza la detección táctil existente (`useTouchUI`) y reglas responsive:
  - Altura de campos y botones ≥ 48 px.
  - Fuente de 16 px en inputs para evitar el zoom automático de iOS.
  - `env(safe-area-inset-*)` en overlay, badge y panel.
  - Sin desbordamiento horizontal; el panel tiene scroll vertical propio e invisible.
  - En móvil el indicador de sala se coloca abajo a la izquierda, lejos de los controles.
- Los controles de patinaje táctiles ya existentes no se modifican.

Matriz manual recomendada (no ejecutada en este entorno por no disponer de dispositivos):

| Caso | PC | Móvil | Criterio |
| --- | --- | --- | --- |
| Crear sala | ☐ | ☐ | Código visible y copiable; contraseña exigida. |
| Unirse con contraseña correcta | ☐ | ☐ | Aparece en la lista y en el mundo del otro. |
| Unirse con contraseña incorrecta | ☐ | ☐ | Mensaje «Contraseña incorrecta». |
| Patinar y ver al otro | ☐ | ☐ | Movimiento fluido, sin tirones, rumbo correcto. |
| Saltar / grindar | ☐ | ☐ | Animación remota coherente. |
| Salir y volver a entrar | ☐ | ☐ | El anfitrión migra y la ranura se libera. |
| Cortar la red 10 s | ☐ | ☐ | «Reconectando» y recuperación sin perder la sala. |
| 4–8 jugadores | ☐ | ☐ | Sin caídas de FPS apreciables; sala completa rechaza al siguiente. |
| Rotar el móvil | — | ☐ | Panel usable en vertical y horizontal. |

Procedimiento: seguir la sección 6 de `docs/multijugador.md` (IP local, puerto 8787, firewall).

## 8. Entregables

- `server/multiplayer-server.mjs` — servidor dedicado de salas.
- `instrumentation.ts` — arranque automático del servidor de salas junto con Next.js.
- `server/test-multiplayer.mjs` — suite de integración (19 casos).
- `components/game/multiplayer.ts` — cliente de red y reconexión.
- `components/game/remote-skaters.ts` — avatares remotos.
- `components/multiplayer-panel.tsx` — interfaz de salas.
- `components/game/game.ts`, `components/game-stage.tsx`, `components/game/game.css` — integración.
- `docs/multijugador.md` — configuración y operación del servidor.
- `docs/validacion-multijugador.md` — este informe.

## 9. Limitaciones conocidas

- Estado de salas **en memoria**: reiniciar el servidor invalida las salas (el cliente lo indica).
- Sin descubrimiento automático de salas ni lista pública: se comparte código y contraseña.
- Sin voz ni chat de texto.
- El servidor valida rangos, pero no es un sistema anti-cheat completo.
- Para HTTPS hace falta publicar el WebSocket con `wss` mediante proxy inverso.
- La ventana de gracia por defecto es de 30 s; puede ajustarse con `MP_GRACE_MS`.

## 10. Recomendaciones

1. Ejecutar la matriz de §7 con dos dispositivos reales en la misma red antes de una difusión
   pública.
2. En producción, servir el WebSocket tras TLS y restringir `MP_ALLOWED_ORIGINS`.
3. Monitorizar `GET /health` y fijar `MP_MAX_ROOMS`/`MP_MAX_CONNECTIONS` según el hardware.
4. Si se necesita persistencia entre reinicios, sustituir el mapa de salas por Redis manteniendo
   el mismo protocolo.
