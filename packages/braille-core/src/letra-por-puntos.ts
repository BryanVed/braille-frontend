import { CELDA_VACIA, type Mascara } from './celda';
import { puntosDeBotones, type Orientacion } from './orientacion';
import type { Signo } from './tabla';

/**
 * Modo formación (RF-11, ADR-0019): con los botones, la letra se escribe punto por punto y se cierra
 * sola cuando pasan unos segundos sin ningún botón presionado. Este módulo lleva los puntos marcados
 * y la hora límite; quien lo usa pone el reloj, el temporizador y la evaluación.
 */

/** Segundos después de soltar el último botón (RF-10). */
export const SEGUNDOS_DE_CIERRE = { minimo: 1, maximo: 30, inicial: 3 } as const;

/** Lo que se pide escribir y cómo: lo marcado para una letra no responde a otra. */
export interface ContextoDeEscritura {
  letra: Signo;
  orientacion: Orientacion;
}

/** Cómo están las cosas cuando llega un botón. */
export interface MomentoDeEscritura {
  contexto: ContextoDeEscritura;
  /** false si ahora no se aceptan los botones (p. ej. se está presentando una letra). */
  acepta: boolean;
  /** Tiempo elegido para cerrar; queda fijo desde el primer punto de la letra. */
  segundos: number;
}

export interface LetraEnCurso {
  /** null si no hay nada marcado. */
  readonly contexto: ContextoDeEscritura | null;
  /** Puntos marcados desde que empezó la letra. Un punto marcado no se quita. */
  readonly marcados: Mascara;
  /** Puntos cuyos botones siguen presionados. */
  readonly presionados: Mascara;
  /** true si los botones presionados se ignoran hasta soltarlos todos. */
  readonly ignorado: boolean;
  readonly segundos: number;
  /** Hora límite, en milisegundos del reloj de quien llama; null si la cuenta no corre. */
  readonly cierraEn: number | null;
}

export const LETRA_SIN_EMPEZAR: LetraEnCurso = {
  contexto: null,
  marcados: CELDA_VACIA,
  presionados: CELDA_VACIA,
  ignorado: false,
  segundos: SEGUNDOS_DE_CIERRE.inicial,
  cierraEn: null,
};
const GRUPO_IGNORADO: LetraEnCurso = { ...LETRA_SIN_EMPEZAR, ignorado: true };

function exigirSegundosValidos(segundos: number): void {
  const { minimo, maximo } = SEGUNDOS_DE_CIERRE;
  if (!Number.isInteger(segundos) || segundos < minimo || segundos > maximo) {
    throw new RangeError(
      `Tiempo inválido: ${segundos}. Debe ser un entero de ${minimo} a ${maximo}.`,
    );
  }
}

const mismoContexto = (a: ContextoDeEscritura, b: ContextoDeEscritura) =>
  a.letra === b.letra && a.orientacion === b.orientacion;

/** La letra a la que se suma lo que llega ahora: la misma, una nueva o un grupo ignorado. */
function alLlegarUnBoton(letra: LetraEnCurso, momento: MomentoDeEscritura): LetraEnCurso {
  if (letra.ignorado) return letra;
  if (!momento.acepta) return GRUPO_IGNORADO;
  if (letra.contexto && !mismoContexto(letra.contexto, momento.contexto)) {
    return descartarLetra(letra);
  }
  return letra;
}

/** `botones`: según su cableado. Se traducen aquí, una sola vez. */
function marcar(letra: LetraEnCurso, botones: Mascara, momento: MomentoDeEscritura): LetraEnCurso {
  if (!letra.contexto) exigirSegundosValidos(momento.segundos);
  return {
    ...letra,
    contexto: momento.contexto,
    segundos: letra.contexto ? letra.segundos : momento.segundos,
    marcados: letra.marcados | puntosDeBotones(botones, momento.contexto.orientacion),
  };
}

/**
 * Cambiaron los botones presionados (`press` del protocolo): marca los nuevos y detiene la cuenta. El
 * acorde del grupo recupera un botón cuyo aviso se perdió.
 */
export function presionarBotones(
  letra: LetraEnCurso,
  { presionados, acorde }: { presionados: Mascara; acorde: Mascara },
  momento: MomentoDeEscritura,
): LetraEnCurso {
  const base = alLlegarUnBoton(letra, momento);
  if (base.ignorado) return base;
  return {
    ...marcar(base, presionados | acorde, momento),
    presionados: puntosDeBotones(presionados, momento.contexto.orientacion),
    cierraEn: null,
  };
}

/** Los puntos que se acaban de pulsar: los que no estaban marcados y los que ya lo estaban. */
export interface Pulsacion {
  readonly nuevos: Mascara;
  readonly repetidos: Mascara;
}

/** Lo que ya estaba marcado, si sigue siendo la misma letra. */
function yaMarcados(antes: LetraEnCurso, despues: LetraEnCurso): Mascara {
  const esOtraLetra =
    antes.contexto && despues.contexto && !mismoContexto(antes.contexto, despues.contexto);
  return esOtraLetra ? CELDA_VACIA : antes.marcados;
}

/**
 * Qué se pulsó entre la letra de `antes` y la que devolvió `presionarBotones` (RF-36, ADR-0019): los
 * puntos presionados que no lo estaban. Un botón sostenido, uno que se ignora o uno recuperado del
 * acorde no se acaba de pulsar.
 */
export function puntosPulsados(antes: LetraEnCurso, despues: LetraEnCurso): Pulsacion {
  const pulsados = despues.presionados & ~antes.presionados;
  const marcados = yaMarcados(antes, despues);
  return { nuevos: pulsados & ~marcados, repetidos: pulsados & marcados };
}

/**
 * Puntos que quedaron marcados entre `antes` y `despues`: los que se pulsaron y también los que se
 * recuperaron de un mensaje perdido, que no suenan pero sí se dicen (RF-50).
 */
export const puntosRecienMarcados = (antes: LetraEnCurso, despues: LetraEnCurso): Mascara =>
  despues.marcados & ~yaMarcados(antes, despues);

/** Se soltaron todos los botones (`chord` del protocolo): empieza la cuenta para cerrar la letra. */
export function soltarBotones(
  letra: LetraEnCurso,
  acorde: Mascara,
  momento: MomentoDeEscritura,
  ahora: number,
): LetraEnCurso {
  const base = alLlegarUnBoton(letra, momento);
  if (base.ignorado) return LETRA_SIN_EMPEZAR;
  const marcada = marcar(base, acorde, momento);
  return { ...marcada, presionados: CELDA_VACIA, cierraEn: ahora + marcada.segundos * 1_000 };
}

/**
 * Se pidió otra letra o se cambió la orientación. Con algún botón presionado, lo marcado queda en
 * pausa: vale si se regresa antes de que llegue otro botón (decisión de Bryan Vera, 2026-12-26).
 */
export const cambiarContexto = (letra: LetraEnCurso): LetraEnCurso =>
  letra.ignorado || letra.presionados !== CELDA_VACIA ? letra : LETRA_SIN_EMPEZAR;

/** Olvida lo marcado. Los botones que sigan presionados se ignoran hasta soltarlos. */
export const descartarLetra = (letra: LetraEnCurso): LetraEnCurso =>
  letra.ignorado || letra.presionados !== CELDA_VACIA ? GRUPO_IGNORADO : LETRA_SIN_EMPEZAR;

/** Vuelve a dar el tiempo completo. No empieza una cuenta que no corría. */
export const reiniciarCuenta = (letra: LetraEnCurso, ahora: number): LetraEnCurso =>
  letra.cierraEn === null ? letra : { ...letra, cierraEn: ahora + letra.segundos * 1_000 };

/** true si ya se cumplió la hora límite: la letra se cierra y se evalúa. */
export const vencio = (letra: LetraEnCurso, ahora: number): boolean =>
  letra.cierraEn !== null && ahora >= letra.cierraEn;
