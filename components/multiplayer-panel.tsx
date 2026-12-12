'use client'

// Panel de salas multijugador P2P del mundo infinito y la Plaza.
// Misma interfaz para escritorio y móvil, sin pestañas: crear y unirse a la vista.
// En la Plaza el emparejamiento es automático; aquí solo se muestra la sala.
import { useEffect, useState, type FormEvent } from 'react'
import { Check, Copy, LogOut, Send, UserX, X } from 'lucide-react'
import { mp, useMultiplayer } from '@/components/game/multiplayer'

export default function MultiplayerPanel({
  onClose,
  plaza = false,
}: {
  onClose: () => void
  plaza?: boolean
}) {
  const st = useMultiplayer()
  const inRoom = !!st.room && (st.status === 'joined' || st.status === 'reconnecting')
  const busy = st.status === 'connecting' || st.status === 'reconnecting'
  const isHost = !!(st.selfId && st.room && st.selfId === st.room.hostId)
  const [name, setName] = useState(st.name)
  const [roomName, setRoomName] = useState('')
  const [password, setPassword] = useState('')
  const [joinRoomName, setJoinRoomName] = useState('')
  const [joinPassword, setJoinPassword] = useState('')
  const [chatText, setChatText] = useState('')
  const [copied, setCopied] = useState(false)

  useEffect(() => {
    if (!copied) return
    const id = window.setTimeout(() => setCopied(false), 1800)
    return () => window.clearTimeout(id)
  }, [copied])

  function submitCreate() {
    mp.setName(name)
    mp.createRoom({ name, roomName, password })
  }

  function submitJoin() {
    mp.setName(name)
    mp.joinRoom({ roomName: joinRoomName, password: joinPassword, name })
  }

  async function copyRoom() {
    const value = st.room?.name || ''
    if (!value) return
    try {
      await navigator.clipboard.writeText(value)
      setCopied(true)
      return
    } catch {}
    try {
      const area = document.createElement('textarea')
      area.value = value
      area.setAttribute('readonly', '')
      area.style.position = 'fixed'
      area.style.opacity = '0'
      document.body.appendChild(area)
      area.select()
      document.execCommand('copy')
      document.body.removeChild(area)
      setCopied(true)
    } catch {}
  }

  function submitChat(event: FormEvent) {
    event.preventDefault()
    const text = chatText.trim()
    if (!text) return
    mp.sendChat(text)
    setChatText('')
  }

  const online = st.players.filter((p) => p.online).length
  const hostName = st.players.find((p) => p.host)?.name

  return (
    <div id="mp-overlay" role="dialog" aria-modal="true" aria-labelledby="mp-title" onClick={onClose}>
      <div className="mp-panel" onClick={(event) => event.stopPropagation()}>
        <div className="mp-head">
          <div>
            <p className="mp-eyebrow">{plaza ? 'Plaza siempre online' : 'Multijugador P2P'}</p>
            <h2 id="mp-title" className="mp-title">
              {inRoom ? (plaza ? 'La Plaza' : 'Sala compartida') : 'Patinar juntos'}
            </h2>
          </div>
          <button type="button" className="mp-close" onClick={onClose} aria-label="Cerrar multijugador">
            <X aria-hidden="true" />
          </button>
        </div>

        {inRoom && st.room ? (
          <>
            <div className="mp-room-card">
              <span className="mp-room-label">{plaza ? 'Canal de la Plaza' : 'Nombre de la sala'}</span>
              <div className="mp-code-row">
                <strong className="mp-code mp-room-title">{st.room.name}</strong>
                {!plaza && (
                  <button type="button" className="mp-copy" onClick={copyRoom} aria-label="Copiar nombre de la sala">
                    {copied ? <Check aria-hidden="true" /> : <Copy aria-hidden="true" />}
                    <span>{copied ? 'Copiado' : 'Copiar'}</span>
                  </button>
                )}
              </div>
              <span className="mp-room-name">ID P2P · {st.room.code}</span>
              <span className="mp-room-meta">
                {online} en línea · {st.players.length}/{st.room.maxPlayers} plazas
                {hostName ? ` · Anfitrión: ${hostName}` : ''}
              </span>
            </div>

            <ul className="mp-players" aria-label="Jugadores de la sala">
              {st.players.map((p) => (
                <li key={p.id} className={p.online ? '' : 'offline'}>
                  <span className="mp-dot" style={{ color: p.color }} />
                  <span className="mp-player-name">
                    {p.name}
                    {p.id === st.selfId ? ' (tú)' : ''}
                  </span>
                  {p.host && <span className="mp-tag">Anfitrión</span>}
                  {!p.online && <span className="mp-tag offline">Reconectando…</span>}
                  {isHost && !p.host && p.online && !plaza && (
                    <button
                      type="button"
                      className="mp-kick"
                      onClick={() => mp.kick(p.id)}
                      aria-label={`Expulsar a ${p.name}`}
                      title="Expulsar de la sala"
                    >
                      <UserX aria-hidden="true" />
                    </button>
                  )}
                </li>
              ))}
            </ul>

            <p className="mp-hint">
              {plaza
                ? 'La Plaza es siempre online: al entrar te unimos automáticamente a una pista con hasta 3 patinadores más. Si el anfitrión sale, se vuelve a emparejar solo.'
                : 'Los datos viajan directos entre navegadores. Comparte el nombre y la contraseña: quien entre aparecerá patinando a tu lado. Si se corta la conexión, la plaza se guarda 60 segundos.'}
            </p>

            <div className="mp-chat" aria-label="Chat de la sala">
              {st.chat.length === 0 ? (
                <p className="mp-hint">Aún no hay mensajes. Saluda a la sala.</p>
              ) : (
                st.chat.map((m, i) => (
                  <p key={`${m.at}-${i}`} className={`mp-chat-line${m.self ? ' self' : ''}`}>
                    <strong>{m.self ? 'Tú' : m.name}</strong> {m.text}
                  </p>
                ))
              )}
            </div>
            <form className="mp-chat-form" onSubmit={submitChat}>
              <input
                type="text"
                value={chatText}
                maxLength={140}
                onChange={(event) => setChatText(event.target.value)}
                placeholder="Mensaje para la sala"
                autoComplete="off"
                spellCheck={false}
                aria-label="Mensaje de chat"
              />
              <button type="submit" className="mp-chat-send" aria-label="Enviar mensaje" disabled={!chatText.trim()}>
                <Send aria-hidden="true" />
              </button>
            </form>

            <div className="mp-status">
              <span className={`mp-live-dot${st.status === 'reconnecting' ? ' waiting' : ''}`} />
              {st.status === 'reconnecting'
                ? 'Reconectando con la sala…'
                : `P2P directo · ${st.latency ? `${st.latency} ms` : 'midiendo latencia'}`}
            </div>

            {st.error && (
              <p className="mp-error" role="alert">
                {st.error}
              </p>
            )}

            <div className="mp-actions">
              {plaza ? (
                <button
                  type="button"
                  className="mp-btn mp-ghost"
                  onClick={() => {
                    mp.leave()
                    window.setTimeout(() => mp.autoJoinPlaza(), 400)
                  }}
                >
                  Volver a emparejar
                </button>
              ) : (
                <button type="button" className="mp-btn mp-danger" onClick={() => mp.leave()}>
                  <LogOut aria-hidden="true" />
                  Salir de la sala
                </button>
              )}
            </div>
          </>
        ) : (
          <>
            <label className="mp-field">
              <span>Tu nombre</span>
              <input
                type="text"
                value={name}
                maxLength={16}
                onChange={(event) => setName(event.target.value)}
                placeholder="Patinador"
                autoComplete="nickname"
                spellCheck={false}
              />
            </label>

            {plaza ? (
              <>
                <div className="mp-status">
                  <span className={`mp-live-dot${busy ? ' waiting' : ''}`} />
                  {busy ? 'Emparejando con la Plaza…' : 'Sin sala por ahora'}
                </div>
                {st.error && (
                  <p className="mp-error" role="alert">
                    {st.error}
                  </p>
                )}
                <p className="mp-hint">
                  La Plaza es solo online: te unimos a una pista con hasta 3 patinadores más. Si no hay
                  ninguna sala abierta, se crea al momento.
                </p>
                <button
                  type="button"
                  className="mp-btn mp-primary"
                  onClick={() => mp.autoJoinPlaza({ name })}
                  disabled={busy}
                >
                  Buscar partida
                </button>
              </>
            ) : (
              <>
                {busy && (
                  <div className="mp-status">
                    <span className="mp-live-dot waiting" />
                    {st.status === 'reconnecting'
                      ? 'Reconectando con la sala…'
                      : 'Emparejando navegadores (PeerJS)…'}
                  </div>
                )}

                {busy && (
                  <button type="button" className="mp-btn mp-ghost" onClick={() => mp.leave()}>
                    Cancelar
                  </button>
                )}

                {st.error && (
                  <p className="mp-error" role="alert">
                    {st.error}
                  </p>
                )}

                <section className="mp-card">
                  <h3>Crear una sala</h3>
                  <p className="mp-hint">
                    Hasta 4 patinadores (tú + 3). La sala vive en tu navegador y se cierra al salir.
                  </p>
                  <label className="mp-field">
                    <span>Nombre de la sala</span>
                    <input
                      type="text"
                      value={roomName}
                      maxLength={24}
                      onChange={(event) => setRoomName(event.target.value)}
                      placeholder="Nieve compartida"
                      spellCheck={false}
                    />
                  </label>
                  <label className="mp-field">
                    <span>Contraseña</span>
                    <input
                      type="password"
                      value={password}
                      maxLength={32}
                      onChange={(event) => setPassword(event.target.value)}
                      placeholder="4–32 caracteres"
                      autoComplete="new-password"
                    />
                  </label>
                  <button type="button" className="mp-btn mp-primary" onClick={submitCreate} disabled={busy}>
                    Crear sala P2P
                  </button>
                </section>

                <section className="mp-card">
                  <h3>Unirse a una sala</h3>
                  <p className="mp-hint">Escribe el mismo nombre de sala y la contraseña que te compartan.</p>
                  <label className="mp-field">
                    <span>Nombre de la sala</span>
                    <input
                      type="text"
                      value={joinRoomName}
                      maxLength={24}
                      onChange={(event) => setJoinRoomName(event.target.value)}
                      placeholder="Nieve compartida"
                      autoComplete="off"
                      spellCheck={false}
                    />
                  </label>
                  <label className="mp-field">
                    <span>Contraseña</span>
                    <input
                      type="password"
                      value={joinPassword}
                      maxLength={32}
                      onChange={(event) => setJoinPassword(event.target.value)}
                      placeholder="••••"
                      autoComplete="current-password"
                    />
                  </label>
                  <button type="button" className="mp-btn mp-primary" onClick={submitJoin} disabled={busy}>
                    Entrar en la sala
                  </button>
                </section>

                <p className="mp-hint mp-server-line">
                  WebRTC directo · PeerJS 1.5.4 solo empareja · sin servidor de juego ni base de datos
                </p>
              </>
            )}
          </>
        )}
      </div>
    </div>
  )
}
