import { defineConfig } from '@playwright/test';

/** Otro puerto que `pnpm dev` y `vite preview`, para usarlos a la vez. La API del recorrido permite este origen. */
const SITIO = 'http://localhost:4273';

/** El recorrido de la entrada con el sitio, la API y PostgreSQL reales (RF-56). */
export default defineConfig({
  testDir: './recorrido',
  // Alcanza para que un recorrido dañado agote varias esperas y las informe todas.
  timeout: 180_000,
  // Igual que `ESPERA_MS` de la prueba: más que los 15 s que espera el sitio.
  expect: { timeout: 20_000 },
  workers: 1,
  // Una prueba que falla a ratos no se esconde con un reintento.
  retries: 0,
  failOnFlakyTests: true,
  forbidOnly: Boolean(process.env.CI),
  reporter: 'list',
  use: {
    channel: 'chrome',
    baseURL: SITIO,
    // El sitio siempre llama a localhost:3000 (ADR-0027): Chrome lo lleva a la API del recorrido.
    launchOptions: { args: ['--host-resolver-rules=MAP localhost:3000 127.0.0.1:3100'] },
    // Contiene la contraseña y la cookie, y en la CI cualquiera la descarga: nunca usar cuentas reales.
    trace: 'retain-on-failure',
  },
  // El build, no `pnpm dev`: ahí se practica sin entrar.
  webServer: {
    command: 'vite preview --port 4273 --strictPort',
    url: SITIO,
    reuseExistingServer: false,
  },
});
