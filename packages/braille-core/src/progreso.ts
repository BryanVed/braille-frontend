import type { Modulo } from './modulos';
import type { Signo } from './tabla';

/** Ids de las letras de un módulo que ya se presentaron y de las que ya tienen un acierto. */
interface ProgresoModulo {
  readonly presentados: ReadonlySet<string>;
  readonly acertados: ReadonlySet<string>;
}

/** Progreso por número de módulo (RF-48). Un módulo sin entrada no ha empezado. */
export type Progreso = ReadonlyMap<number, ProgresoModulo>;

export const PROGRESO_INICIAL: Progreso = new Map();

const SIN_EMPEZAR: ProgresoModulo = { presentados: new Set(), acertados: new Set() };

const progresoDe = (progreso: Progreso, modulo: Modulo) =>
  progreso.get(modulo.numero) ?? SIN_EMPEZAR;

/** Letras del módulo en orden de enseñanza, con todos sus bloques. El módulo 0 no tiene letras. */
export function letrasDeModulo(modulo: Modulo): readonly Signo[] {
  return modulo.tipo === 'nucleo' ? modulo.bloques.flat() : [];
}

export function pendientesDePresentar(progreso: Progreso, modulo: Modulo): Signo[] {
  const { presentados } = progresoDe(progreso, modulo);
  return letrasDeModulo(modulo).filter((s) => !presentados.has(s.id));
}

export function pendientesDeEscribir(progreso: Progreso, modulo: Modulo): Signo[] {
  const { acertados } = progresoDe(progreso, modulo);
  return letrasDeModulo(modulo).filter((s) => !acertados.has(s.id));
}

/** La escritura se habilita cuando se presentaron todas las letras del módulo. */
export function escrituraHabilitada(progreso: Progreso, modulo: Modulo): boolean {
  return modulo.tipo === 'nucleo' && pendientesDePresentar(progreso, modulo).length === 0;
}

/**
 * El módulo se aprueba con las dos fases completas: todas las letras presentadas y al menos un
 * acierto en cada una. El módulo 0 tiene su propia regla y todavía no se puede aprobar (RF-44).
 */
export function moduloAprobado(progreso: Progreso, modulo: Modulo): boolean {
  return (
    escrituraHabilitada(progreso, modulo) && pendientesDeEscribir(progreso, modulo).length === 0
  );
}

/**
 * Un módulo se abre al aprobar el anterior. `disponibles` son los módulos que ya se pueden
 * practicar, en orden de enseñanza: uno sin contenido no bloquea al que sigue ni cuenta como
 * aprobado.
 */
export function moduloAbierto(
  progreso: Progreso,
  modulo: Modulo,
  disponibles: readonly Modulo[],
): boolean {
  const posicion = disponibles.indexOf(modulo);
  if (posicion <= 0) return posicion === 0;
  return moduloAprobado(progreso, disponibles[posicion - 1]!);
}

/** Cuenta la letra como presentada. Una letra que no es del módulo no cambia nada. */
export function registrarPresentacion(progreso: Progreso, modulo: Modulo, signo: Signo): Progreso {
  if (!letrasDeModulo(modulo).includes(signo)) return progreso;
  const actual = progresoDe(progreso, modulo);
  return new Map(progreso).set(modulo.numero, {
    ...actual,
    presentados: new Set(actual.presentados).add(signo.id),
  });
}

/** Cuenta un acierto de escritura. Antes de terminar la lectura del módulo no cuenta. */
export function registrarAcierto(progreso: Progreso, modulo: Modulo, signo: Signo): Progreso {
  if (!escrituraHabilitada(progreso, modulo) || !letrasDeModulo(modulo).includes(signo)) {
    return progreso;
  }
  const actual = progresoDe(progreso, modulo);
  return new Map(progreso).set(modulo.numero, {
    ...actual,
    acertados: new Set(actual.acertados).add(signo.id),
  });
}
