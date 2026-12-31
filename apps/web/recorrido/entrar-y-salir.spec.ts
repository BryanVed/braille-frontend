/**
 * Entrar, recargar, salir y volver atrás con el build del sitio, la API y PostgreSQL reales (RF-56). Los
 * números son los casos de E3; el 416, de F8 (RF-44), está aquí porque solo se cumple en el build. Es una sola prueba: cada paso necesita el anterior.
 *
 * Playwright desactiva la página que el navegador guarda al salir de ella: ocultar el nombre (`pagehide`) y el
 * caso 230 se siguen probando a mano.
 */
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { expect, test, type Page, type Response } from '@playwright/test';

const API_DEL_RECORRIDO = { ipAddress: '127.0.0.1', port: 3100 };
const SESION = 'http://localhost:3000/v1/sesion-acceso';
const ENTRADA = 'Entrar';
const PRACTICA = 'Práctica de lectoescritura Braille';
const CORRA = 'Corra: pnpm --filter @braille/web recorrido:api';
const SIN_API = `La API del recorrido o su base no están listas. ${CORRA}`;
/** Más que los 15 s que espera el sitio (`TIEMPO_MAXIMO_MS`): en un equipo lento, primero decide él. */
const ESPERA_MS = 20_000;
const CREAR_CUENTA_MS = 30_000;

interface Cuenta {
  nombre: string;
  correo: string;
  contrasena: string;
}

async function leerSalud(): Promise<unknown> {
  const { ipAddress, port } = API_DEL_RECORRIDO;
  try {
    const salud = await fetch(`http://${ipAddress}:${port}/v1/salud`, {
      signal: AbortSignal.timeout(ESPERA_MS),
    });
    if (salud.status !== 200) throw new Error(`Respondió con el estado ${salud.status}`);
    return await salud.json();
  } catch (causa) {
    throw new Error(SIN_API, { cause: causa });
  }
}

/** Ejecuta `crear-cuenta.mjs` dentro del contenedor de la API. La cuenta solo existe en la memoria de la prueba. */
function crearCuenta(): Cuenta {
  const ruta = (archivo: string) => fileURLToPath(new URL(archivo, import.meta.url));
  const { status, stdout, stderr, error } = spawnSync(
    'docker',
    [
      ...['compose', '-p', 'braille-recorrido', '-f', ruta('compose.yml')],
      ...['exec', '-T', 'api', 'node', '--input-type=module', '-'],
    ],
    {
      input: readFileSync(ruta('crear-cuenta.mjs')),
      encoding: 'utf8',
      // Mientras corre, el límite de Playwright no actúa.
      timeout: CREAR_CUENTA_MS,
    },
  );
  const motivo = [error?.message, stderr].filter(Boolean).join('\n');
  expect(status, `No se pudo crear la cuenta ficticia. ${CORRA}\n${motivo}`).toBe(0);
  return JSON.parse(stdout) as Cuenta;
}

/** La siguiente respuesta de la API sobre la sesión; null si no llega. Se pide antes de lo que la provoca. */
const respuestaDeSesion = (page: Page, metodo: 'GET' | 'POST' | 'DELETE') =>
  page
    .waitForResponse((r) => r.url() === SESION && r.request().method() === metodo, {
      timeout: ESPERA_MS,
    })
    .catch(() => null);

/**
 * Pone en la página una placa mínima: contesta el saludo, el latido y las órdenes de la celda (docs/PROTOCOLO.md).
 * Sin un dispositivo listo no se ve la lista de módulos (ADR-0012), y el build no ofrece el simulador. Se
 * pierde al recargar.
 */
const ponerPlacaFalsa = (page: Page) =>
  page.evaluate(() => {
    let salida: ReadableStreamDefaultController<Uint8Array>;
    let pendiente = '';
    const contestar = (linea: string) => {
      const { t, id } = JSON.parse(linea) as { t: string; id: number };
      const respuesta = {
        hello: { t: 'info', id, proto: 1, fw: '0.0.0-falso', keys: ['repeat'] },
        ping: { t: 'pong', id },
        cell: { t: 'ack', id, ms: 5 },
        clear: { t: 'ack', id, ms: 5 },
      }[t];
      salida.enqueue(new TextEncoder().encode(`${JSON.stringify(respuesta)}\n`));
    };
    const puerto = {
      readable: new ReadableStream<Uint8Array>({ start: (control) => void (salida = control) }),
      writable: new WritableStream<Uint8Array>({
        write(bytes) {
          const lineas = (pendiente + new TextDecoder().decode(bytes)).split('\n');
          pendiente = lineas.pop() ?? '';
          lineas.filter(Boolean).forEach(contestar);
        },
      }),
      open: () => Promise.resolve(),
      close: () => Promise.resolve(),
    };
    const serial = {
      requestPort: () => Promise.resolve(puerto),
      getPorts: () => Promise.resolve([puerto]),
    };
    Object.defineProperty(navigator, 'serial', { value: serial });
  });

test('entrar, recargar, salir y volver atrás', async ({ page, context, browser }) => {
  console.log(`Chrome ${browser.version()}`);
  const errores: Error[] = [];
  const deLaApi: Response[] = [];
  let falloDeRed = 'sin respuesta';
  page.on('pageerror', (error) => errores.push(error));
  page.on('requestfailed', (r) => {
    if (r.url() === SESION) falloDeRed = r.failure()?.errorText ?? falloDeRed;
  });
  page.on('response', (r) => r.url().startsWith('http://localhost:3000/') && deLaApi.push(r));

  const titulo = page.getByRole('heading', { level: 1 });
  const barra = page
    .locator('.barra-de-sesion')
    .filter({ has: page.getByRole('button', { name: 'Cerrar sesión' }) });
  const dispositivo = page.getByRole('region', { name: 'Dispositivo' });
  const cookies = () => context.cookies('http://localhost:3000');

  /** El título y la barra se dibujan aparte de la práctica: también se mira una de sus secciones. */
  const verLaPractica = async (nombre: string) => {
    await expect(titulo).toHaveText(PRACTICA);
    await expect(dispositivo, 'No se ve la práctica').toBeVisible();
    await expect(
      barra.getByText(nombre, { exact: true }),
      'No se ve el nombre en la barra',
    ).toBeVisible();
  };

  const cuenta =
    await test.step('268: la API y su base responden, y se crea la cuenta', async () => {
      expect(await leerSalud(), SIN_API).toMatchObject({ estado: 'ok', baseDeDatos: 'ok' });
      return crearCuenta();
    });

  await test.step('269: sin sesión, el sitio pide entrar', async () => {
    const consulta = respuestaDeSesion(page, 'GET');
    await page.goto('/');
    const respuesta = await consulta;
    expect(
      respuesta,
      `Chrome no recibió o no aceptó la respuesta de la API (${falloDeRed}): revise ORIGENES_WEB y --host-resolver-rules`,
    ).not.toBeNull();
    // Antes de escribir la contraseña: en el 3000 puede estar la API de desarrollo.
    expect(
      await respuesta?.serverAddr(),
      'Contestó otra API, no la del recorrido: revise --host-resolver-rules',
    ).toEqual(API_DEL_RECORRIDO);
    expect(respuesta?.status()).toBe(401);

    await page.getByRole('button', { name: 'Usar mi lector de pantalla' }).click();
    await expect(titulo, 'Sin sesión se debe pedir entrar: ¿se sirvió el build?').toHaveText(
      ENTRADA,
    );
    await expect(page).toHaveURL('/entrar');
    await expect(
      page.getByRole('button', { name: 'Intentar otra vez' }),
      'El sitio no entendió la respuesta de la API',
    ).toHaveCount(0);
    await expect(dispositivo).toHaveCount(0);
  });

  await test.step('270: entrar abre la práctica y Chrome guarda la cookie', async () => {
    await page.getByLabel('Correo').fill(cuenta.correo);
    await page.getByRole('textbox', { name: 'Contraseña' }).fill(cuenta.contrasena);
    const entrada = respuestaDeSesion(page, 'POST');
    await page.getByRole('button', { name: 'Entrar', exact: true }).click();
    expect((await entrada)?.status()).toBe(201);

    await verLaPractica(cuenta.nombre);
    await expect(page).toHaveURL('/');
    expect(await cookies(), 'Chrome no guardó la cookie de la sesión').toMatchObject([
      {
        name: '__Host-sesion_acceso',
        domain: 'localhost',
        path: '/',
        expires: -1,
        httpOnly: true,
        secure: true,
        sameSite: 'Lax',
      },
    ]);
    expect(await page.evaluate(() => document.cookie)).toBe('');
  });

  await test.step('416: en el build, el módulo 0 no se puede elegir y se empieza en el 1', async () => {
    await ponerPlacaFalsa(page);
    await page.getByRole('button', { name: 'Conectar dispositivo por USB' }).click();
    const cero = page.getByRole('button', { name: /^Módulo 0/ });
    const uno = page.getByRole('button', { name: /^Módulo 1/ });
    await expect(cero).toHaveAccessibleName('Módulo 0, Conocer el cajetín, todavía no disponible');
    await expect(uno).toHaveAttribute('aria-current', 'true');
    await cero.press('Enter');
    await expect(page.getByRole('status')).toHaveText(
      'Módulo 0, Conocer el cajetín: todavía no está disponible.',
    );
    await expect(uno).toHaveAttribute('aria-current', 'true');
    await expect(page.getByRole('button', { name: 'Menú', exact: true })).toHaveCount(0);
  });

  await test.step('271: al recargar, la sesión sigue', async () => {
    const consulta = respuestaDeSesion(page, 'GET');
    await page.reload();
    expect((await consulta)?.status(), 'La sesión se perdió al recargar').toBe(200);
    await verLaPractica(cuenta.nombre);
  });

  // Entrar y salir reemplazan la dirección: sin este otro documento, «Atrás» dejaría el sitio.
  await test.step('272: salir cierra la sesión y Chrome borra la cookie', async () => {
    await page.goto('/entrar');
    await expect(page).toHaveURL('/');
    await verLaPractica(cuenta.nombre);

    const salida = respuestaDeSesion(page, 'DELETE');
    await page.getByRole('button', { name: 'Cerrar sesión' }).click();
    // `soft`: aunque algo falle, el 273 dice si «Atrás» muestra la sesión.
    await expect.soft(titulo).toHaveText(ENTRADA);
    await expect
      .soft(page.getByRole('status'))
      .toHaveText(`Se cerró la sesión de ${cuenta.nombre} en este navegador.`);
    // Antes de esperar la respuesta: al anunciar la salida, la sesión ya debe estar cerrada.
    expect.soft(await cookies(), 'La cookie sigue en Chrome').toEqual([]);
    expect.soft((await salida)?.status(), 'La API no confirmó la salida').toBe(204);
  });

  await test.step('273: «Atrás» carga la página otra vez, sin la sesión', async () => {
    const consulta = respuestaDeSesion(page, 'GET');
    await page.goBack();
    const llegada = await page.evaluate(
      () => performance.getEntriesByType('navigation').map((n) => n.toJSON().type as string)[0],
    );
    expect(llegada, '«Atrás» no cargó otro documento').toBe('back_forward');
    expect.soft((await consulta)?.status(), '«Atrás» recuperó la sesión').toBe(401);
    // Antes que el nombre: mientras el sitio consulta, el nombre tampoco está.
    await expect.soft(titulo, '«Atrás» no pide entrar').toHaveText(ENTRADA);
    await expect
      .soft(page.getByText(cuenta.nombre), '«Atrás» muestra el nombre de quien salió')
      .toHaveCount(0);
  });

  await test.step('274: sin errores, y siempre con la API del recorrido', async () => {
    expect(errores, 'Hubo errores sin atrapar en la página').toEqual([]);
    const servidores = await Promise.all(deLaApi.map((r) => r.serverAddr()));
    expect(servidores.length).toBeGreaterThan(0);
    for (const servidor of servidores) expect(servidor).toEqual(API_DEL_RECORRIDO);
  });
});
