// Arranca el servidor de salas multijugador junto con Next.js.
// `instrumentation` se compila también para Edge, así que aquí solo se hace
// el despacho; el código con APIs de Node vive en instrumentation-node.ts.
export async function register() {
  if (process.env.NEXT_RUNTIME !== 'nodejs') return;
  const { startMultiplayerServer } = await import('./instrumentation-node');
  await startMultiplayerServer();
}
