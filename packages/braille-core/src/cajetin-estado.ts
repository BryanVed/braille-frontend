import { CELDA_VACIA, type Mascara, type Punto } from './celda';
import type { OrdenDePuntos } from './orden-de-puntos';
import type { Orientacion } from './orientacion';
import { GRUPOS_SUELTOS, type EntradaDePuntos, type Grupos } from './respuesta-por-grupo';

/**
 * Estado y salidas de la práctica del módulo 0 (RF-44). Aquí no hay textos, reloj ni azar: qué se dice
 * sale como dato (`MensajeCajetin`), y quien llama lo convierte en frases, lo publica, mide la espera y
 * mueve la celda.
 */

/** Los cuatro botones de control. La regla no sabe si vienen de la pantalla o del dispositivo. */
export type AccionDeControl = 'repetir' | 'siguiente' | 'confirmar' | 'menu';

/** Toda oferta tiene dos opciones; en todas, la primera es la que se propone. */
export type OpcionDeOferta = 1 | 2;

/**
 * - `buscar` y `dictado`: tras tres errores, seguir intentando o dejar el punto.
 * - `repasar`: repasar o terminar.
 * - `otraVuelta`: intentarlo otra vez o terminar por ahora.
 * - `practicar`: practicar desde el principio o ir al módulo 1.
 * - `menu`: seguir practicando o salir.
 */
export type OfertaCajetin = 'buscar' | 'dictado' | 'repasar' | 'otraVuelta' | 'practicar' | 'menu';

/** Lo que toca decir. Un paso puede traer varios: se dicen en orden, como un solo mensaje. */
export type MensajeCajetin =
  | { readonly tipo: 'entrada' | 'prueba' | 'descanso' | 'pausa' }
  /** Los seis juntos o una forma: primero se pregunta y después se describe. */
  | { readonly tipo: 'preguntar' | 'describir'; readonly puntos: Mascara }
  | { readonly tipo: 'presentar'; readonly punto: Punto; readonly completo: boolean }
  | { readonly tipo: 'explicacion' | 'orientacion'; readonly orientacion: Orientacion }
  | { readonly tipo: 'sonido'; readonly cual: 'acierto' | 'otraVez' }
  /** Se apagaron los sonidos mientras se presentaban: cómo seguir, sin hablar de ellos (caso 465). */
  | { readonly tipo: 'seguirSinSonidos' }
  /** `trasLaPrueba`: se omitieron los sonidos, y empieza diciendo que terminó la prueba (caso 342). */
  | { readonly tipo: 'avisoDeBuscar'; readonly trasLaPrueba?: true }
  /** Invita a tocar. `punto` solo viene si ya se dijo cuál es; `cuantos`, solo en la vuelta final. */
  | {
      readonly tipo: 'buscar';
      readonly invitacion: InvitacionABuscar;
      readonly punto: Punto | null;
      readonly cuantos?: number;
    }
  | { readonly tipo: 'aciertoAlBuscar' | 'aciertoAlDictar'; readonly punto: Punto }
  /** `punto` es null mientras no se deba decir cuál es. */
  | { readonly tipo: 'errorAlBuscar'; readonly recibida: Mascara; readonly punto: Punto | null }
  | { readonly tipo: 'errorAlDictar'; readonly recibida: Mascara; readonly punto: Punto }
  /** Al buscar, la celda se mueve después de oírlo; en el dictado baja enseguida. */
  | { readonly tipo: 'dejado' | 'dejadoAlDictar'; readonly punto: Punto }
  | { readonly tipo: 'explicacionDelDictado'; readonly orientacion: Orientacion }
  | { readonly tipo: 'dictar'; readonly punto: Punto }
  | { readonly tipo: 'comparar'; readonly punto: Punto; readonly enEspejo: boolean }
  /** La celda no levantó lo que se iba a tocar; en el dictado se dice qué punto era. */
  | { readonly tipo: 'noRespondio' }
  | { readonly tipo: 'noPudoMostrar'; readonly punto: Punto }
  | { readonly tipo: 'noBajo'; readonly puedeResponder: boolean }
  | { readonly tipo: 'faltan' | 'porRepasar'; readonly puntos: readonly Punto[] }
  | { readonly tipo: 'aprobado' | 'yaAprobado' | 'repasoTerminado' }
  /** Eligió terminar. `faltan` queda vacío si el módulo está aprobado. */
  | { readonly tipo: 'terminado'; readonly faltan: readonly Punto[] }
  /** Confirmar lleva al módulo 1. */
  | { readonly tipo: 'irAlModulo1' }
  | { readonly tipo: 'opcion'; readonly oferta: OfertaCajetin; readonly opcion: OpcionDeOferta }
  /** El botón de control no hace nada aquí. */
  | { readonly tipo: 'noHayMas' }
  /** Rozó los botones de puntos cuando todavía no se usan: qué botón sirve en ese paso (T34). */
  | { readonly tipo: 'botonesDespues'; readonly queHacer: QueHacer };

/** Los caminos de cada paso en el que los botones de puntos no se usan. */
export type QueHacer =
  | 'levantar'
  | 'seguir'
  | 'formasOProbar'
  | 'describirOProbar'
  | 'otraFormaOProbar'
  | 'probar'
  /** Como `probar`, cuando se acaba de hablar de los botones. */
  | 'probarlos';

export type InvitacionABuscar = 'primero' | 'otro' | 'vueltaFinal' | 'repetir';

interface MomentoConocer {
  readonly tipo: 'conocer';
  /** Posición en `LO_QUE_SE_CONOCE`. */
  readonly elemento: number;
  /** Ya se oyó cómo son los seis juntos o la forma. */
  readonly descrito: boolean;
  /** El punto se presenta con la frase completa, porque se pidió repetir o se volvió a él. */
  readonly completo: boolean;
}

export interface MomentoBuscar {
  readonly tipo: 'buscar';
  /**
   * `aviso`: corre la espera de lectura. `bajar`: el punto que sigue ya estaba arriba y la celda baja
   * antes de levantarlo otra vez (caso 363). `levantar`: falta que la celda confirme.
   */
  readonly fase: 'aviso' | 'bajar' | 'levantar' | 'responder';
  /** Lo que se dijo antes de la espera, para repetirlo. */
  readonly aviso: MensajeCajetin;
  /** Puntos que faltan en esta vuelta. El primero es el que se pide, o el que sigue durante un aviso. */
  readonly cola: readonly Punto[];
  /** El último que se acertó o se dejó. */
  readonly ultimo: Punto | null;
  readonly esVueltaFinal: boolean;
  /** Fallados o dejados en la primera vuelta. */
  readonly fallados: readonly Punto[];
  readonly errores: number;
  /** Ya se dijo cuál es, en esta aparición del punto. */
  readonly revelado: boolean;
  readonly oferta: OpcionDeOferta | null;
  /** Se conserva hasta que se oye (`seOyo`); después es `repetir`. */
  readonly invitacion: InvitacionABuscar;
  /** Se está levantando el punto porque la persona eligió seguir: si confirma, la oferta se cierra. */
  readonly siguiendo: boolean;
}

export interface MomentoDictado {
  readonly tipo: 'dictado';
  /**
   * `bajar`: falta que la celda se resuelva, o que pase la espera, para dar la consigna. `mostrar`: la
   * celda levanta el punto tras un error. `comparar`: ya lo levantó, o falló.
   */
  readonly fase: 'bajar' | 'responder' | 'mostrar' | 'comparar';
  /** Corre la espera de lectura de la explicación. */
  readonly enEspera: boolean;
  readonly cola: readonly Punto[];
  /** Si la primera deja pendientes, la segunda empieza sola; después se pregunta. */
  readonly esPrimera: boolean;
  /** `practica`: el módulo ya estaba aprobado y se hace desde el principio. */
  readonly modo: 'aprobar' | 'repaso' | 'practica';
  readonly errores: number;
  readonly oferta: OpcionDeOferta | null;
  /** Con qué se respondió: el teclado no va en espejo. */
  readonly origen: EntradaDePuntos;
  /** La vuelta empezó porque faltan puntos para aprobar, y todavía no se oye (T26). */
  readonly porAnunciar: boolean;
  /** Ya se oyó la invitación a comparar, o que no se pudo mostrar: con la oferta puesta, solo se relee la opción. */
  readonly invitado: boolean;
}

export interface MomentoFinal {
  readonly tipo: 'final';
  readonly cierre: 'aprobado' | 'repasoTerminado' | 'faltan' | 'terminado' | 'yaAprobado';
  readonly oferta: {
    readonly cual: 'repasar' | 'otraVuelta' | 'practicar';
    readonly opcion: OpcionDeOferta;
  } | null;
  /** Llegó con una bajada que falló: se avisa en el mismo mensaje (caso 374). */
  readonly trasLaFalla: boolean;
  /** Ya se oyó cómo terminó: con una oferta puesta, solo se relee la opción. */
  readonly oido: boolean;
}

export type MomentoCajetin =
  | { readonly tipo: 'entrada' | 'explicacion' | 'prueba' }
  | { readonly tipo: 'descanso'; readonly ultimoBuscado: Punto }
  | { readonly tipo: 'sonido'; readonly cual: 'acierto' | 'otraVez' }
  | MomentoConocer
  | MomentoBuscar
  | MomentoDictado
  | MomentoFinal;

interface CeldaOrdenada {
  readonly puntos: Mascara;
  readonly estado: 'pendiente' | 'confirmada' | 'fallida';
  /** Veces que la placa se reinició con esto por levantar (caso 453). */
  readonly reinicios: number;
  /** Ya se oyó que esta bajada falló: se avisa una sola vez (casos 369 y 374). */
  readonly fallaAvisada: boolean;
}

/** Orden de los puntos en cada ejercicio. Al practicar de nuevo se pueden poner otros en el estado. */
export interface OrdenesDelCajetin {
  readonly buscar: OrdenDePuntos;
  readonly dictado: OrdenDePuntos;
}

export interface EstadoCajetin {
  readonly momento: MomentoCajetin;
  readonly orientacion: Orientacion;
  /** Los tonos se pueden oír: están activados y el navegador los reproduce. */
  readonly suenan: boolean;
  readonly ordenes: OrdenesDelCajetin;
  /** La última orden a la celda. */
  readonly celda: CeldaOrdenada;
  readonly grupos: Grupos;
  /** Opción puesta en la pregunta de Menú, si está abierta. */
  readonly menu: OpcionDeOferta | null;
  readonly enPausa: boolean;
  /** Puntos con algún acierto en el dictado: son los que aprueban el módulo. */
  readonly acertados: readonly Punto[];
  /** Puntos que se fallaron o se dejaron en el dictado, aunque después se acertaran. */
  readonly porRepasar: readonly Punto[];
}

export interface PasoCajetin {
  readonly estado: EstadoCajetin;
  readonly dice: readonly MensajeCajetin[];
  /** Puntos que se ordenan a la celda, o null si no se mueve. */
  readonly celda: Mascara | null;
  /** Al publicarse lo que se dice empieza la espera de lectura. Reemplaza a la que corriera. */
  readonly espera: boolean;
  /** Punto que se acaba de acertar en el dictado, para `registrarPuntoDictado`. */
  readonly acierto: Punto | null;
  readonly irAlModulo1: boolean;
}

export const CELDA_ABAJO: CeldaOrdenada = {
  puntos: CELDA_VACIA,
  estado: 'confirmada',
  reinicios: 0,
  fallaAvisada: false,
};

export const paso = (
  estado: EstadoCajetin,
  dice: readonly MensajeCajetin[] = [],
  otros: Partial<Pick<PasoCajetin, 'celda' | 'espera' | 'acierto' | 'irAlModulo1'>> = {},
): PasoCajetin => ({
  estado,
  dice,
  celda: null,
  espera: false,
  acierto: null,
  irAlModulo1: false,
  ...otros,
});

/** La celda no confirmó que bajó, y todavía no se oye. Levantar un punto y que falle no es lo mismo. */
export const faltaAvisarQueNoBajo = ({ celda }: EstadoCajetin): boolean =>
  celda.estado === 'fallida' && celda.puntos === CELDA_VACIA && !celda.fallaAvisada;

export const conFallaAvisada = (estado: EstadoCajetin): EstadoCajetin => ({
  ...estado,
  celda: { ...estado.celda, fallaAvisada: true },
});

export const noHayMas = (estado: EstadoCajetin): PasoCajetin =>
  paso(estado, [{ tipo: 'noHayMas' }]);

/** Ordena otra vez lo mismo, o algo distinto con `esNuevo`: entonces la cuenta de reinicios empieza de cero. */
export function ordenar(
  estado: EstadoCajetin,
  puntos: Mascara,
  dice: readonly MensajeCajetin[] = [],
  { esNuevo = false, espera = false }: { esNuevo?: boolean; espera?: boolean } = {},
): PasoCajetin {
  const reinicios = esNuevo ? 0 : estado.celda.reinicios;
  const celda = { puntos, estado: 'pendiente', reinicios, fallaAvisada: false } as const;
  return paso({ ...estado, celda }, dice, { celda: puntos, espera });
}

export const otraOpcion = (opcion: OpcionDeOferta): OpcionDeOferta => (opcion === 1 ? 2 : 1);

export const conPunto = (puntos: readonly Punto[], punto: Punto): readonly Punto[] =>
  puntos.includes(punto) ? puntos : [...puntos, punto];

export const sinPunto = (puntos: readonly Punto[], punto: Punto): readonly Punto[] =>
  puntos.filter((otro) => otro !== punto);

/**
 * Por qué se vuelve al paso: se siguió desde la pregunta de Menú, se regresó al módulo o volvió el
 * dispositivo. Un `reinicio` es el único que cuenta para el límite del caso 453.
 */
export type MotivoDeVuelta = 'menu' | 'regreso' | 'desconexion' | 'reinicio';

/** Reinicios seguidos con lo mismo por levantar desde los que ya no se insiste (caso 453). */
const REINICIOS_PARA_NO_INSISTIR = 2;

/** Cuenta el reinicio, si lo fue, y dice si se puede volver a levantar lo mismo sin que lo pidan. */
export function alVolver(
  estado: EstadoCajetin,
  motivo: MotivoDeVuelta,
): { estado: EstadoCajetin; insiste: boolean } {
  if (motivo !== 'reinicio') return { estado, insiste: true };
  const reinicios = estado.celda.reinicios + 1;
  return {
    estado: { ...estado, celda: { ...estado.celda, reinicios } },
    insiste: reinicios < REINICIOS_PARA_NO_INSISTIR,
  };
}

/**
 * Se sigue desde Menú antes de que la celda termine: la orden que va en camino es la que el paso necesita,
 * y no se manda otra (caso 408). Lo que invita a tocar o a marcar sale cuando se resuelva.
 */
export const sigueEnCamino = ({ celda }: EstadoCajetin, motivo: MotivoDeVuelta): boolean =>
  motivo === 'menu' && celda.estado === 'pendiente';

/** Repite un paso que necesita la celda abajo. Tras Menú solo la mueve si no bajó. */
export function asegurarAbajo(
  estado: EstadoCajetin,
  motivo: MotivoDeVuelta,
  dice: readonly MensajeCajetin[],
  espera = false,
): PasoCajetin {
  const { puntos, estado: como } = estado.celda;
  if (motivo === 'menu' && puntos === CELDA_VACIA && como !== 'fallida') {
    return paso(estado, dice, { espera });
  }
  return ordenar(estado, CELDA_VACIA, dice, { espera });
}

export const estadoInicial = (
  orientacion: Orientacion,
  ordenes: OrdenesDelCajetin,
  suenan: boolean,
): EstadoCajetin => ({
  momento: { tipo: 'entrada' },
  orientacion,
  suenan,
  ordenes,
  celda: CELDA_ABAJO,
  grupos: GRUPOS_SUELTOS,
  menu: null,
  enPausa: false,
  acertados: [],
  porRepasar: [],
});
