/** Construye y levanta la API y la base del recorrido, y dice de qué versión de `braille-backend` salen. */
import { spawnSync } from 'node:child_process';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

// Absoluta, para que Git y Compose usen la misma. pnpm cambia de carpeta: `INIT_CWD` es la de quien escribió
// el comando. Vacía es como no definirla.
const carpeta = process.env.RECORRIDO_API
  ? resolve(process.env.INIT_CWD ?? process.cwd(), process.env.RECORRIDO_API)
  : fileURLToPath(new URL('../../../../braille-backend', import.meta.url));
const env = { ...process.env, RECORRIDO_API: carpeta };

function correr(programa, argumentos) {
  const { status, error } = spawnSync(programa, argumentos, { stdio: 'inherit', env });
  if (error) console.error(`No se pudo ejecutar ${programa}: ${error.message}`);
  if (status !== 0) process.exit(status ?? 1);
}

console.log(`API del recorrido: ${carpeta}`);
correr('git', ['-C', carpeta, 'log', '-1', '--format=%h %D · %s']);
correr('git', ['-C', carpeta, 'status', '--short']);
const compose = fileURLToPath(new URL('compose.yml', import.meta.url));
correr('docker', [
  ...['compose', '-p', 'braille-recorrido', '-f', compose],
  ...['up', '-d', '--build', '--wait'],
]);
