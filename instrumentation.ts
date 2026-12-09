// Arranca el servidor de salas multijugador junto con Next.js.
// Así `pnpm dev` y `pnpm start` levantan el juego y las salas en un solo paso.
// El comando `pnpm multiplayer` sigue disponible para ejecutarlo por separado.
export async function register() {
  if (process.env.NEXT_RUNTIME !== 'nodejs') return;
  if (process.env.NEXT_PHASE === 'phase-production-build') return;
  // en plataformas serverless (Vercel, Lambda…) no se puede escuchar un puerto
  if (process.env.VERCEL || process.env.AWS_LAMBDA_FUNCTION_NAME) return;
  if (process.env.MP_AUTOSTART === '0') return;

  const g = globalThis as any;
  const KEY = Symbol.for('ca-multiplayer-server');
  if (g[KEY]) return;
  g[KEY] = { starting: true };

  try {
    const { createMultiplayerServer } = await import('./server/multiplayer-server.mjs');
    const instance = createMultiplayerServer();
    let port: number;
    try {
      port = await instance.listen();
    } catch (err) {
      await instance.close();
      throw err;
    }
    g[KEY] = instance;
    console.log(`[mp] servidor de salas listo en ws://0.0.0.0:${port} (iniciado con el juego)`);

    const close = () => {
      try {
        void instance.close();
      } catch {}
    };
    process.once('SIGINT', close);
    process.once('SIGTERM', close);
  } catch (err: any) {
    if (err && err.code === 'EADDRINUSE') {
      g[KEY] = null;
      console.log('[mp] el puerto de salas ya está en uso; se mantiene el servidor existente');
      return;
    }
    g[KEY] = null;
    console.warn('[mp] no se pudo iniciar el servidor de salas automáticamente:', err);
  }
}
