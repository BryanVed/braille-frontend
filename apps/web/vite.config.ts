import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

/**
 * La API solo acepta el sitio desde un origen conocido (`ORIGENES_WEB`). Si el puerto está ocupado, Vite se
 * detiene en vez de pasar a otro, donde entrar fallaría sin que el navegador diga por qué (ADR-0027).
 */
const PUERTO = { port: 5173, strictPort: true };

// Web Serial exige contexto seguro: localhost sirve en desarrollo; en producción, HTTPS.
export default defineConfig({
  plugins: [react()],
  server: PUERTO,
  preview: PUERTO,
});
