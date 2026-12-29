import {
  CELDA_VACIA,
  describirPuntos,
  espejo,
  mascaraAPuntos,
  type Mascara,
  type Punto,
} from './celda';
import { esLetra, nombreConArticulo, signoPorMascara, type Signo } from './tabla';

/**
 * - acierto: escribió exactamente lo esperado.
 * - espejo: escribió la celda reflejada (1↔4, 2↔5, 3↔6), p. ej. f en vez de d.
 * - faltante: le faltan puntos y no sobra ninguno.
 * - sobrante: le sobran puntos y no falta ninguno.
 * - mixto: faltan y sobran puntos a la vez.
 */
export type TipoEvaluacion = 'acierto' | 'espejo' | 'faltante' | 'sobrante' | 'mixto';

export interface Evaluacion {
  tipo: TipoEvaluacion;
  esperada: Mascara;
  recibida: Mascara;
  faltantes: Punto[];
  sobrantes: Punto[];
  /** Signo de la tabla que corresponde a lo que escribió, si existe. */
  signoRecibido: Signo | undefined;
}

export function evaluar(esperada: Mascara, recibida: Mascara): Evaluacion {
  const faltantes = mascaraAPuntos(esperada & ~recibida & 0b111111);
  const sobrantes = mascaraAPuntos(recibida & ~esperada & 0b111111);
  const base = {
    esperada,
    recibida,
    faltantes,
    sobrantes,
    signoRecibido: signoPorMascara(recibida),
  };

  if (esperada === recibida) return { ...base, tipo: 'acierto' };
  if (espejo(esperada) === recibida) return { ...base, tipo: 'espejo' };
  if (sobrantes.length === 0) return { ...base, tipo: 'faltante' };
  if (faltantes.length === 0) return { ...base, tipo: 'sobrante' };
  return { ...base, tipo: 'mixto' };
}

/**
 * Confirma lo que se marcó: la letra o, si no es ninguna, los puntos (RF-11). Un signo que no es letra se
 * dice por sus puntos: al dictar letras no se nombra lo que todavía no se enseña (F7, P35).
 */
function describirRecibida({ recibida, signoRecibido }: Evaluacion): string {
  if (signoRecibido && esLetra(signoRecibido)) {
    return `Escribió ${nombreConArticulo(signoRecibido)}. `;
  }
  if (recibida === CELDA_VACIA) return '';
  const puntos = describirPuntos(recibida);
  return `Marcó ${puntos.startsWith('puntos') ? 'los' : 'el'} ${puntos}. `;
}

function lista(puntos: readonly Punto[]): string {
  if (puntos.length === 1) return `${puntos[0]}`;
  return `${puntos.slice(0, -1).join(', ')} y ${puntos.at(-1)}`;
}

function frasePuntos(verboSingular: string, verboPlural: string, puntos: readonly Punto[]): string {
  return puntos.length === 1
    ? `${verboSingular} el punto ${lista(puntos)}`
    : `${verboPlural} los puntos ${lista(puntos)}`;
}

/**
 * Mensaje breve en español para la retroalimentación por voz o ARIA live.
 * Ejemplo: "Escribió la efe. Es la de, pero invertida."
 *
 * Los puntos van en pasado («Faltó») porque ese intento ya terminó: en presente se entiende como una
 * orden de agregar el punto, y el siguiente botón solo baja la celda (F7, P33).
 */
export function describirEvaluacion(evaluacion: Evaluacion, esperado: Signo): string {
  const { tipo, faltantes, sobrantes } = evaluacion;
  const escribio = describirRecibida(evaluacion);

  switch (tipo) {
    case 'acierto':
      return `Correcto: ${nombreConArticulo(esperado)}.`;
    // «Invertida» y no «en espejo»: en pizarra se escribe en espejo a propósito (RF-13, RF-15).
    case 'espejo':
      return `${escribio}Es ${nombreConArticulo(esperado)}, pero invertida.`;
    case 'faltante':
      return `${escribio}${frasePuntos('Faltó', 'Faltaron', faltantes)}.`;
    case 'sobrante':
      return `${escribio}${frasePuntos('Sobró', 'Sobraron', sobrantes)}.`;
    case 'mixto':
      return `${escribio}${frasePuntos('Faltó', 'Faltaron', faltantes)} y ${frasePuntos('sobró', 'sobraron', sobrantes)}.`;
  }
}
