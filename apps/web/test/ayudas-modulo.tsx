// Ayudas de las pruebas de la estructura de los módulos (RF-48).
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, vi } from 'vitest';
import { App } from '../src/App';
import {
  CIERRE_MS,
  ESPERA,
  adelantar,
  conectarDispositivo,
  emitirAcorde,
  puertoFalso,
  registrarAnuncios,
  simularSerial,
} from './ayudas';

export const PRESENTAR = 'Presentar la letra';
export const SIGUIENTE = 'Siguiente letra';
export const MASCARAS_K_T = [5, 7, 13, 29, 21, 15, 31, 23, 14, 30];

type Falso = ReturnType<typeof puertoFalso>['falso'];

/**
 * Monta la app sin simulador y conecta un dispositivo con el firmware falso. `conHerramientas`: las de prueba.
 * `conModuloCero` en false es el sitio como en producción: el módulo 0 todavía no se puede elegir (caso 416).
 */
export async function montar(
  opciones: Parameters<typeof puertoFalso>[0] = {},
  conHerramientas = false,
  conModuloCero = true,
) {
  const usuario = userEvent.setup();
  const { falso, puerto } = puertoFalso(opciones);
  simularSerial(() => Promise.resolve(puerto), [puerto]);
  render(<App permitirSimulador={conHerramientas} permitirModuloCero={conModuloCero} />);
  await conectarDispositivo(usuario);
  const anuncios = registrarAnuncios(screen.getByRole('status'));
  return { usuario, falso, anuncios };
}

export const boton = (nombre: string | RegExp) => screen.getByRole('button', { name: nombre });
export const escritura = () => within(screen.getByRole('region', { name: 'Escritura' }));
export const hayAreaDeEscritura = () => screen.queryByRole('application') !== null;
export const celdas = (falso: Falso) => falso.recibidos.filter((m) => m.t === 'cell');

/** Espera a que la letra marcada con los botones se cierre sola y su resultado llegue a la región. */
export async function cerrarLetra() {
  await adelantar(0); // llega lo que envió el dispositivo
  await adelantar(CIERRE_MS + 100);
}

/** Escribe cada letra con los botones, una tras otra. Necesita `usarRelojSimulado`. */
export async function escribir(falso: Falso, mascaras: readonly number[]) {
  for (const mascara of mascaras) {
    emitirAcorde(falso, mascara);
    await cerrarLetra();
  }
}
export const pausa = (ms: number): Promise<unknown> =>
  vi.isFakeTimers() ? adelantar(ms) : new Promise((r) => setTimeout(r, ms));

/** Espera a que la región en vivo diga exactamente `texto`. */
export const esperarAnuncio = (texto: string) =>
  vi.waitFor(() => expect(screen.getByRole('status').textContent).toBe(texto), ESPERA);
