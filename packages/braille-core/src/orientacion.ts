import { esMascaraValida, espejo, type Mascara } from './celda';

/**
 * Qué punto marca cada uno de los seis botones físicos de escritura (RF-13, ADR-0005):
 *
 * - `pizarra`: en espejo. Los puntos 1, 2 y 3 se marcan en la columna derecha.
 * - `directa`: sin espejo, en el mismo orden que la celda de lectura.
 */
export type Orientacion = 'pizarra' | 'directa';

/** La que rige mientras no se elija otra (ADR-0005). */
export const ORIENTACION_INICIAL: Orientacion = 'pizarra';

/**
 * Traduce los botones que reporta la placa a los puntos que marcan. El bit i − 1 de `botones` es el
 * botón cableado como punto i: 1, 2 y 3 en la columna izquierda, de arriba abajo, y 4, 5 y 6 en la
 * derecha. Se aplica una sola vez a cada acorde: aplicarla dos veces en pizarra la deshace.
 */
export function puntosDeBotones(botones: Mascara, orientacion: Orientacion): Mascara {
  if (!esMascaraValida(botones)) throw new RangeError(`Máscara inválida: ${botones}.`);
  return orientacion === 'pizarra' ? espejo(botones) : botones;
}
