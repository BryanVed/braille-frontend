// Ayudas compartidas por las pruebas de interfaz del dispositivo (RF-01, RF-02).
import { screen } from '@testing-library/react';
import type userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, vi } from 'vitest';
import { FirmwareFalso } from '@braille/device/pruebas';
import { esNumero } from './numeros';

export const NOMBRE_BOTON_CONECTAR = 'Conectar dispositivo por USB';
export const NOMBRE_BOTON_RECONECTAR = 'Reconectar';
/** Tiempo para esperar conexiones y avisos, más largo que el de `findBy` por defecto. */
export const ESPERA = { timeout: 3_000 };

export type Usuario = ReturnType<typeof userEvent.setup>;

/** Tiempo para cerrar una letra escrita con los botones, sin tocar el ajuste (RF-10). */
export const CIERRE_MS = 3_000;

/** Lo más que avanza de una vez: con un salto grande, dos cambios de pantalla se verían como uno. */
const PASO_MAXIMO_MS = 20;
let relojQuieto = false;

/**
 * Reloj simulado para las pruebas que escriben con los botones: cada letra se cierra a los 3 s. Avanza
 * solo, como el real, y `adelantar` salta el resto. No usa `shouldAdvanceTime`, que suma un valor fijo
 * por turno: en Windows los turnos tardan el triple y una espera de 3 s duraba 10.
 */
export function usarRelojSimulado() {
  const { setInterval: cada, clearInterval: parar, performance: reloj } = globalThis;
  let avance: ReturnType<typeof setInterval>;
  beforeEach(() => {
    relojQuieto = false;
    const ahoraReal = reloj.now.bind(reloj);
    let anterior = ahoraReal();
    vi.useFakeTimers();
    avance = cada(() => {
      const ahora = ahoraReal();
      if (vi.isFakeTimers() && !relojQuieto) {
        vi.advanceTimersByTime(Math.min(ahora - anterior, PASO_MAXIMO_MS));
      }
      anterior = ahora;
    }, 5);
  });
  afterEach(() => {
    parar(avance);
    vi.useRealTimers();
  });
}

/** Hace algo sin que pase el tiempo: para llegar a un instante que dura muy poco. */
export async function conElRelojQuieto(hacer: () => Promise<void>) {
  const anterior = relojQuieto;
  relojQuieto = true;
  try {
    await hacer();
  } finally {
    relojQuieto = anterior;
  }
}

const turnoReal = globalThis.setImmediate;
/**
 * Adelanta el reloj simulado y deja correr los flujos del puerto y la pantalla. Sin `act`, que junta
 * los cambios de pantalla y esconde un anuncio que se borra y se repite. Mientras tanto el reloj no avanza
 * solo: con el equipo cargado, los dos avances se sumaban y la pantalla no alcanzaba a dibujarse.
 */
export async function adelantar(ms: number) {
  const entorno = globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean };
  const anterior = entorno.IS_REACT_ACT_ENVIRONMENT;
  entorno.IS_REACT_ACT_ENVIRONMENT = false;
  try {
    await conElRelojQuieto(async () => {
      await vi.advanceTimersByTimeAsync(ms);
      for (let i = 0; i < 3; i += 1) await new Promise((r) => turnoReal(r));
    });
  } finally {
    entorno.IS_REACT_ACT_ENVIRONMENT = anterior;
  }
}

/** Instala un `navigator.serial` falso y devuelve sus espías. */
export function simularSerial(
  requestPort: () => Promise<unknown>,
  puertosAutorizados: readonly unknown[] = [],
) {
  const solicitar = vi.fn(requestPort);
  const autorizados = vi.fn(() => Promise.resolve([...puertosAutorizados]));
  vi.stubGlobal('navigator', { serial: { requestPort: solicitar, getPorts: autorizados } });
  return { solicitar, autorizados };
}

/** Puerto de un ESP32 falso, con su espía de `open`. */
export function puertoFalso(opciones: ConstructorParameters<typeof FirmwareFalso>[0] = {}) {
  const falso = new FirmwareFalso(opciones);
  const puerto = falso.crearPuerto();
  const abrir = vi.spyOn(puerto, 'open');
  return { falso, puerto, abrir };
}

/** Todos los textos no vacíos que toma la región `role="status"`, en orden y sin los números (RF-50). */
export function registrarAnuncios(region: HTMLElement): string[] {
  const textos: string[] = [];
  new MutationObserver(() => {
    const texto = region.textContent ?? '';
    if (texto !== '' && !esNumero(texto) && textos.at(-1) !== texto) textos.push(texto);
  }).observe(region, { childList: true, characterData: true, subtree: true });
  return textos;
}

/**
 * Cada anuncio, aunque repita el texto del anterior. `registrarAnuncios` junta los iguales
 * seguidos; aquí se cuentan, para ver un aviso dicho dos veces. `conNumeros`: también los de RF-50.
 */
export function registrarCadaAnuncio(region: HTMLElement, conNumeros = false): string[] {
  const textos: string[] = [];
  let anterior = region.textContent ?? '';
  new MutationObserver(() => {
    const texto = region.textContent ?? '';
    const cuenta = conNumeros || !esNumero(texto);
    if (texto !== '' && texto !== anterior && cuenta) textos.push(texto);
    anterior = texto;
  }).observe(region, { childList: true, characterData: true, subtree: true });
  return textos;
}

/** Espera ese texto; con el reloj simulado, adelantándolo en vez de esperar de verdad. */
async function esperarTexto(texto: RegExp) {
  if (vi.isFakeTimers()) {
    for (let i = 0; i < 60 && !screen.queryByText(texto); i += 1) await adelantar(50);
  }
  await screen.findByText(texto, {}, ESPERA);
}

/**
 * Deja pasar el tiempo en que un botón se toma por apoyado desde antes de conectar (F5, P9). Solo con
 * el reloj simulado, que es el que usan las pruebas que escriben con los botones.
 */
export async function pasarVentana() {
  if (vi.isFakeTimers()) await adelantar(350);
}

/** Lo que se agrega al abrirse la escritura, para saber cómo se cierra una letra (F5, P6). */
export const COMO_SE_CIERRA =
  'Marque los puntos uno por uno; la letra se cierra 3 segundos después de soltar.';

/** Conecta el dispositivo con un clic y espera a que quede listo. */
export async function conectarDispositivo(usuario: Usuario) {
  await usuario.click(screen.getByRole('button', { name: NOMBRE_BOTON_CONECTAR }));
  await screen.findByText(/^Dispositivo listo\./, {}, ESPERA);
  await pasarVentana();
}

/** Máscaras del módulo 1 escritas a mano, en orden de enseñanza (a–j). */
export const MASCARAS_A_J = [1, 3, 9, 25, 17, 11, 27, 19, 10, 26];

/**
 * Presenta `cuantas` letras seguidas desde la actual, que es la número `desde`, y espera la
 * narración de cada una. Queda en la última que presentó.
 */
export async function presentarLetras(usuario: Usuario, cuantas: number, desde = 1) {
  for (let i = 0; i < cuantas; i += 1) {
    if (i > 0) await usuario.click(screen.getByRole('button', { name: 'Siguiente letra' }));
    await usuario.click(screen.getByRole('button', { name: 'Presentar la letra' }));
    await esperarTexto(new RegExp(`^Letra ${desde + i} de \\d+\\. Toque`));
  }
}

/** Espera a que el firmware falso reciba la orden `cell` número `n` (desde 1) y la devuelve. */
export async function esperarOrdenCell(falso: FirmwareFalso, n: number) {
  return vi.waitFor(() => {
    const orden = falso.recibidos.filter((m) => m.t === 'cell')[n - 1];
    if (!orden) throw new Error(`Todavía no llega el cell ${n}.`);
    return orden;
  }, ESPERA);
}

/** Como `presentarLetras`, con un firmware que no confirma: el `ack` de cada letra va a mano. */
export async function presentarLetrasConfirmando(
  usuario: Usuario,
  falso: FirmwareFalso,
  cuantas: number,
) {
  for (let n = 1; n <= cuantas; n += 1) {
    if (n > 1) await usuario.click(screen.getByRole('button', { name: 'Siguiente letra' }));
    await usuario.click(screen.getByRole('button', { name: 'Presentar la letra' }));
    falso.emitir({ t: 'ack', id: (await esperarOrdenCell(falso, n)).id, ms: 5 });
    await esperarTexto(new RegExp(`^Letra ${n} de \\d+\\. Toque`));
  }
}

/** Presenta las 10 letras del módulo 1: hasta entonces no hay escritura (RF-48). */
export async function completarLectura(usuario: Usuario) {
  await presentarLetras(usuario, 10);
  await screen.findByRole('application', {}, ESPERA);
}

/**
 * Pulsador que marca cada punto en pizarra, la orientación con que abre el sitio (RF-13). Los
 * pulsadores se numeran por su cableado: 1, 2 y 3 en la columna izquierda, y 4, 5 y 6 en la derecha.
 * Está escrito a mano para no comprobar la traducción con ella misma.
 */
const PULSADOR_EN_PIZARRA = [4, 5, 6, 1, 2, 3];
const pulsadorDe = (punto: number) => PULSADOR_EN_PIZARRA[punto - 1]!;

/** Presiona el pulsador de ese punto, con el sitio en pizarra. */
export const presionarPunto = (falso: FirmwareFalso, punto: number) =>
  falso.presionarPunto(pulsadorDe(punto));
export const soltarPunto = (falso: FirmwareFalso, punto: number) =>
  falso.soltarPunto(pulsadorDe(punto));

/** Escribe de una vez los puntos de `mascara`, con el sitio en pizarra y sin `press` previo. */
export function emitirAcorde(falso: FirmwareFalso, mascara: number) {
  const pulsadores = [1, 2, 3, 4, 5, 6]
    .filter((punto) => mascara & (1 << (punto - 1)))
    .map(pulsadorDe);
  falso.emitir({ t: 'chord', m: pulsadores.reduce((m, p) => m | (1 << (p - 1)), 0) });
}
