import { PUNTOS, type Punto } from './celda';
import { signoPorId, signosDeSerie, type Signo } from './tabla';

/** Módulo 0: enseña los puntos de la celda, no letras. */
export interface ModuloCajetin {
  readonly tipo: 'cajetin';
  readonly numero: 0;
  readonly nombre: string;
  readonly puntos: readonly Punto[];
}

/** Módulo de letras del núcleo. */
export interface ModuloNucleo {
  readonly tipo: 'nucleo';
  readonly numero: 1 | 2 | 3;
  readonly nombre: string;
  /** Letras en orden de enseñanza, separadas en bloques cuando cambia la regla que siguen. */
  readonly bloques: readonly (readonly Signo[])[];
}

export type Modulo = ModuloCajetin | ModuloNucleo;

/**
 * Secuencia por defecto de la metodología por series (RF-08): los seis puntos y las 27 letras del
 * núcleo. La ñ y la w cierran el módulo 3 en un bloque aparte porque no son de la serie 3: son la
 * g y la j más el punto 6.
 */
export const MODULOS: readonly Modulo[] = [
  { tipo: 'cajetin', numero: 0, nombre: 'Conocer el cajetín', puntos: PUNTOS },
  { tipo: 'nucleo', numero: 1, nombre: 'Serie 1', bloques: [signosDeSerie(1)] },
  { tipo: 'nucleo', numero: 2, nombre: 'Serie 2', bloques: [signosDeSerie(2)] },
  {
    tipo: 'nucleo',
    numero: 3,
    nombre: 'Últimas letras',
    bloques: [signosDeSerie(3), [signoPorId('ñ')!, signoPorId('w')!]],
  },
];
