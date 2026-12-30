import { CELDA_VACIA, type Mascara } from './celda';

/**
 * Respuesta del módulo 0 (ADR-0028): es la unión de lo pulsado desde el primer botón hasta soltarlos
 * todos, y se toma al soltar. Los botones y el teclado no se suman: manda la última entrada que se
 * presiona. Todo llega ya traducido a puntos; las letras se escriben con `letra-por-puntos.ts`.
 */
export type EntradaDePuntos = 'botones' | 'teclado';

/**
 * Para qué sirve un grupo que empieza ahora:
 *
 * - `responder`: es la respuesta del ejercicio.
 * - `seguir`: solo hace que el ejercicio continúe, una vez y al presionar. El grupo se consume entero.
 * - `probar`: la prueba libre; no hay respuesta.
 * - `nada`: no cuenta y se ignora entero, aunque se suelte cuando los botones ya cuentan.
 */
export type UsoDeLosPuntos = 'responder' | 'seguir' | 'probar' | 'nada';

type Grupo =
  'suelto' | 'ignorado' | { readonly puntos: Mascara; readonly uso: 'responder' | 'probar' };

export type Grupos = Readonly<Record<EntradaDePuntos, Grupo>>;

export const GRUPOS_SUELTOS: Grupos = { botones: 'suelto', teclado: 'suelto' };

export interface CambioDeGrupo {
  readonly grupos: Grupos;
  /** true si empezó un grupo que cuenta: es el momento de cerrar una oferta o de seguir. */
  readonly empieza: boolean;
  /** Los puntos de la respuesta, si con esto se cerró una. Nunca es una celda vacía. */
  readonly respuesta: Mascara | null;
}

const sinEfecto = (grupos: Grupos): CambioDeGrupo => ({ grupos, empieza: false, respuesta: null });

const ignorarSiEstaAbierto = (grupo: Grupo): Grupo => (grupo === 'suelto' ? grupo : 'ignorado');

const otraEntrada = (entrada: EntradaDePuntos): EntradaDePuntos =>
  entrada === 'botones' ? 'teclado' : 'botones';

/** Lo que la otra entrada tenía a medias se descarta (ADR-0028, regla 8). */
const conUltimaEntrada = (grupos: Grupos, entrada: EntradaDePuntos, grupo: Grupo): Grupos => {
  const otra = otraEntrada(entrada);
  return { ...grupos, [entrada]: grupo, [otra]: ignorarSiEstaAbierto(grupos[otra]) };
};

/**
 * Cambió lo presionado. `uso` solo importa si con esto empieza un grupo.
 *
 * Un cambio sin puntos no significa lo mismo en las dos entradas: el dispositivo lo avisa antes del
 * `chord`, que todavía falta; el teclado, después de la respuesta o porque descartó lo que tenía.
 */
export function presionarGrupo(
  grupos: Grupos,
  entrada: EntradaDePuntos,
  puntos: Mascara,
  uso: UsoDeLosPuntos,
): CambioDeGrupo {
  const grupo = grupos[entrada];
  if (puntos === CELDA_VACIA) {
    return sinEfecto(entrada === 'teclado' ? olvidarGrupo(grupos, entrada) : grupos);
  }
  if (grupo === 'ignorado') return sinEfecto(grupos);
  if (grupo !== 'suelto') {
    return sinEfecto({ ...grupos, [entrada]: { ...grupo, puntos: grupo.puntos | puntos } });
  }
  if (uso === 'nada') return sinEfecto({ ...grupos, [entrada]: 'ignorado' });
  return {
    grupos: conUltimaEntrada(grupos, entrada, uso === 'seguir' ? 'ignorado' : { puntos, uso }),
    empieza: true,
    respuesta: null,
  };
}

/**
 * Se soltó todo: el `chord` del dispositivo o el acorde del teclado. Sin ningún aviso antes, cuenta como
 * un grupo completo, porque el `press` pudo perderse (ADR-0028, regla 6).
 */
export function soltarGrupo(
  grupos: Grupos,
  entrada: EntradaDePuntos,
  puntos: Mascara,
  uso: UsoDeLosPuntos,
): CambioDeGrupo {
  const grupo = grupos[entrada];
  if (grupo === 'ignorado') return sinEfecto(olvidarGrupo(grupos, entrada));
  if (grupo !== 'suelto') {
    return {
      grupos: olvidarGrupo(grupos, entrada),
      empieza: false,
      respuesta: grupo.uso === 'responder' ? grupo.puntos | puntos : null,
    };
  }
  if (puntos === CELDA_VACIA || uso === 'nada' || uso === 'probar') return sinEfecto(grupos);
  return {
    grupos: conUltimaEntrada(grupos, entrada, 'suelto'),
    empieza: true,
    respuesta: uso === 'responder' ? puntos : null,
  };
}

/** Descarta lo que haya a medias en las dos entradas: se ignora hasta soltarlo todo. */
export const descartarGrupos = ({ botones, teclado }: Grupos): Grupos => ({
  botones: ignorarSiEstaAbierto(botones),
  teclado: ignorarSiEstaAbierto(teclado),
});

/** La entrada empieza de cero, sin esperar a que se suelte: tras una desconexión puede no avisarlo. */
export const olvidarGrupo = (grupos: Grupos, entrada: EntradaDePuntos): Grupos => ({
  ...grupos,
  [entrada]: 'suelto',
});
