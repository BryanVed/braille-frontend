import type { Punto } from './celda';
import type { Modulo } from './modulos';
import type { Signo } from './tabla';

/**
 * Ids de las letras de un módulo que ya se presentaron y de las que ya tienen un acierto. En el módulo
 * 0, `acertados` son los puntos del dictado, por su número.
 */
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

/** Puntos del módulo 0 sin ningún acierto en el dictado, del 1 al 6. Los demás módulos no tienen puntos. */
export function pendientesDeDictar(progreso: Progreso, modulo: Modulo): Punto[] {
  if (modulo.tipo !== 'cajetin') return [];
  const { acertados } = progresoDe(progreso, modulo);
  return modulo.puntos.filter((punto) => !acertados.has(String(punto)));
}

/** La escritura se habilita cuando se presentaron todas las letras del módulo. */
export function escrituraHabilitada(progreso: Progreso, modulo: Modulo): boolean {
  return modulo.tipo === 'nucleo' && pendientesDePresentar(progreso, modulo).length === 0;
}

/**
 * Un módulo de letras se aprueba con las dos fases completas: todas las letras presentadas y al menos
 * un acierto en cada una. El módulo 0, con un acierto en cada punto dictado (RF-44, RN-31).
 */
export function moduloAprobado(progreso: Progreso, modulo: Modulo): boolean {
  if (modulo.tipo === 'cajetin') return pendientesDeDictar(progreso, modulo).length === 0;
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

/** Cuenta un acierto en el dictado de puntos. Buscar el punto no cuenta para aprobar (RN-31). */
export function registrarPuntoDictado(progreso: Progreso, modulo: Modulo, punto: Punto): Progreso {
  if (modulo.tipo !== 'cajetin') return progreso;
  const actual = progresoDe(progreso, modulo);
  return new Map(progreso).set(modulo.numero, {
    ...actual,
    acertados: new Set(actual.acertados).add(String(punto)),
  });
}
