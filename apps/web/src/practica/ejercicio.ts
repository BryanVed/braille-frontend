import {
  MODULOS,
  PROGRESO_INICIAL,
  letrasDeModulo,
  pendientesDeEscribir,
  pendientesDePresentar,
  type Modulo,
  type Progreso,
  type Signo,
} from '@braille/core';
import type { SituacionDelEjercicio } from '../narracion/guion';

/**
 * Módulos que ya se pueden practicar. El 0 no tiene contenido hasta RF-44: se ofrece como «todavía
 * no disponible», no cuenta como aprobado y no bloquea el 1. Al construirlo, esta lista pasa a ser
 * `MODULOS`.
 */
export const MODULOS_DISPONIBLES: readonly Modulo[] = MODULOS.filter((m) => m.tipo === 'nucleo');

/** Módulo en curso y lo avanzado en él. Vive solo en memoria: recargar la página lo reinicia. */
export interface Ejercicio extends SituacionDelEjercicio {
  /** Posición, dentro del módulo, de la letra que se presenta (RF-06). */
  indicePresentacion: number;
}

/** Al entrar a un módulo se sigue en la primera letra pendiente de cada fase. */
export function ejercicioDe(modulo: Modulo, progreso: Progreso): Ejercicio {
  const letras = letrasDeModulo(modulo);
  const sinPresentar = pendientesDePresentar(progreso, modulo)[0] ?? letras[0]!;
  return {
    modulo,
    progreso,
    objetivo: pendientesDeEscribir(progreso, modulo)[0] ?? letras[0]!,
    indicePresentacion: letras.indexOf(sinPresentar),
  };
}

export const EJERCICIO_INICIAL = ejercicioDe(MODULOS_DISPONIBLES[0]!, PROGRESO_INICIAL);

/** El módulo que se abre al aprobar este, si hay. */
export const moduloSiguiente = (modulo: Modulo): Modulo | undefined =>
  MODULOS_DISPONIBLES[MODULOS_DISPONIBLES.indexOf(modulo) + 1];

/** La siguiente letra sin acierto, en orden y volviendo al principio; si no quedan, la que sigue. */
export function siguienteObjetivo(modulo: Modulo, progreso: Progreso, actual: Signo): Signo {
  const letras = letrasDeModulo(modulo);
  const desde = letras.indexOf(actual) + 1;
  const enOrden = [...letras.slice(desde), ...letras.slice(0, desde)];
  const pendientes = pendientesDeEscribir(progreso, modulo);
  return enOrden.find((s) => pendientes.includes(s)) ?? enOrden[0]!;
}
