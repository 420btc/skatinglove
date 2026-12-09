'use client'

// Panel de salas multijugador del mundo infinito.
// Misma interfaz para escritorio y móvil, sin pestañas: crear y unirse a la vista.
import { useEffect, useState } from 'react'
import { Check, Copy, LogOut, X } from 'lucide-react'
import { mp, useMultiplayer } from '@/components/game/multiplayer'

export default function MultiplayerPanel({ onClose }: { onClose: () => void }) {
  const st = useMultiplayer()
  const inRoom = !!st.room && (st.status === 'joined' || st.status === 'reconnecting')
  const busy = st.status === 'connecting' || st.status === 'reconnecting'
  const [name, setName] = useState(st.name)
  const [roomName, setRoomName] = useState('')
  const [password, setPassword] = useState('')
  const [maxPlayers, setMaxPlayers] = useState(8)
  const [code, setCode] = useState('')
  const [joinPassword, setJoinPassword] = useState('')
  const [server, setServer] = useState(mp.getServerUrl())
  const [copied, setCopied] = useState(false)

  useEffect(() => {
    if (!copied) return
    const id = window.setTimeout(() => setCopied(false), 1800)
    return () => window.clearTimeout(id)
  }, [copied])

  function submitCreate() {
    mp.setName(name)
    mp.createRoom({ name, roomName, password, maxPlayers })
  }

  function submitJoin() {
    mp.setName(name)
    mp.joinRoom({ code, password: joinPassword, name })
  }

  function applyServer() {
    mp.setServer(server)
    setServer(mp.getServerUrl())
  }

  async function copyCode() {
    if (!st.room) return
    const value = st.room.code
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

  const hostName = st.players.find((p) => p.host)?.name

  return (
    <div id="mp-overlay" role="dialog" aria-modal="true" aria-labelledby="mp-title" onClick={onClose}>
      <div className="mp-panel" onClick={(event) => event.stopPropagation()}>
        <div className="mp-head">
          <div>
            <p className="mp-eyebrow">Multijugador</p>
            <h2 id="mp-title" className="mp-title">
              {inRoom ? 'Sala compartida' : 'Patinar juntos'}
            </h2>
          </div>
          <button type="button" className="mp-close" onClick={onClose} aria-label="Cerrar multijugador">
            <X aria-hidden="true" />
          </button>
        </div>

        {inRoom && st.room ? (
          <>
            <div className="mp-room-card">
              <span className="mp-room-label">Código de la sala</span>
              <div className="mp-code-row">
                <strong className="mp-code">{st.room.code}</strong>
                <button type="button" className="mp-copy" onClick={copyCode} aria-label="Copiar código">
                  {copied ? <Check aria-hidden="true" /> : <Copy aria-hidden="true" />}
                  <span>{copied ? 'Copiado' : 'Copiar'}</span>
                </button>
              </div>
              <span className="mp-room-name">{st.room.name}</span>
              <span className="mp-room-meta">
                {st.players.filter((p) => p.online).length} en línea · {st.players.length}/{st.room.maxPlayers} plazas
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
                </li>
              ))}
            </ul>

            <p className="mp-hint">
              Comparte el código y la contraseña: quien entre aparecerá patinando a tu lado. Si se corta la
              conexión, la sala te guarda el sitio unos segundos.
            </p>

            <div className="mp-status">
              <span className="mp-live-dot" />
              {st.status === 'reconnecting'
                ? 'Reconectando con la sala…'
                : `Conectado · ${st.latency ? `${st.latency} ms` : 'midiendo latencia'}`}
            </div>

            {st.error && (
              <p className="mp-error" role="alert">
                {st.error}
              </p>
            )}

            <div className="mp-actions">
              <button type="button" className="mp-btn mp-danger" onClick={() => mp.leave()}>
                <LogOut aria-hidden="true" />
                Salir de la sala
              </button>
            </div>

            <p className="mp-hint mp-server-line">Servidor: {st.serverUrl || server}</p>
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

            {busy && (
              <div className="mp-status">
                <span className="mp-live-dot waiting" />
                {st.status === 'reconnecting' ? 'Reconectando con la sala…' : 'Conectando con el servidor…'}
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
              <p className="mp-hint">Tú decides la contraseña. La sala se cierra cuando todos salen.</p>
              <label className="mp-field">
                <span>Nombre de la sala (opcional)</span>
                <input
                  type="text"
                  value={roomName}
                  maxLength={24}
                  onChange={(event) => setRoomName(event.target.value)}
                  placeholder="Nieve compartida"
                  spellCheck={false}
                />
              </label>
              <div className="mp-row">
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
                <label className="mp-field mp-narrow">
                  <span>Plazas</span>
                  <input
                    type="number"
                    min={2}
                    max={12}
                    value={maxPlayers}
                    onChange={(event) => setMaxPlayers(Number(event.target.value) || 8)}
                    inputMode="numeric"
                  />
                </label>
              </div>
              <button type="button" className="mp-btn mp-primary" onClick={submitCreate} disabled={busy}>
                Crear sala protegida
              </button>
            </section>

            <section className="mp-card">
              <h3>Unirse a una sala</h3>
              <p className="mp-hint">Pide el código de 6 caracteres y la contraseña a quien la creó.</p>
              <div className="mp-row">
                <label className="mp-field">
                  <span>Código</span>
                  <input
                    type="text"
                    value={code}
                    maxLength={6}
                    onChange={(event) =>
                      setCode(event.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))
                    }
                    placeholder="ABC123"
                    autoComplete="off"
                    spellCheck={false}
                    className="mp-code-input"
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
              </div>
              <button type="button" className="mp-btn mp-primary" onClick={submitJoin} disabled={busy}>
                Entrar en la sala
              </button>
            </section>

            <details className="mp-server">
              <summary>Servidor · {st.serverUrl || server}</summary>
              <label className="mp-field">
                <span>Dirección WebSocket</span>
                <input
                  type="text"
                  value={server}
                  onChange={(event) => setServer(event.target.value)}
                  placeholder="ws://192.168.1.40:8787"
                  autoComplete="off"
                  spellCheck={false}
                />
              </label>
              <button type="button" className="mp-btn mp-ghost" onClick={applyServer}>
                Aplicar servidor
              </button>
              <p className="mp-hint">
                Por defecto se usa este mismo equipo en el puerto 8787. Para jugar entre dispositivos,
                escribe la IP del PC que ejecuta el servidor.
              </p>
            </details>
          </>
        )}
      </div>
    </div>
  )
}
