import { CELDA_VACIA, PUNTOS, puntosAMascara, type Mascara, type Punto } from './celda';
import { ERRORES_PARA_OFRECER } from './cajetin-buscar';
import {
  alVolver,
  asegurarAbajo,
  conFallaAvisada,
  conPunto,
  faltaAvisarQueNoBajo,
  noHayMas,
  ordenar,
  otraOpcion,
  paso,
  sigueEnCamino,
  sinPunto,
  type AccionDeControl,
  type EstadoCajetin,
  type MensajeCajetin,
  type MomentoDictado,
  type MomentoFinal,
  type MotivoDeVuelta,
  type PasoCajetin,
} from './cajetin-estado';
import { evaluar } from './evaluacion';
import { ordenDeDictado } from './orden-de-puntos';
import type { EntradaDePuntos, UsoDeLosPuntos } from './respuesta-por-grupo';

/** Dictado de puntos, vueltas y final del módulo 0 (RF-44). Es la parte que lo aprueba (RN-31). */

type AccionSinMenu = Exclude<AccionDeControl, 'menu'>;

const con = (
  estado: EstadoCajetin,
  momento: MomentoDictado,
  cambios: Partial<MomentoDictado>,
): EstadoCajetin => ({ ...estado, momento: { ...momento, ...cambios } });

/** El punto que se dicta. Al responder y al comparar siempre hay uno. */
const pedido = (momento: MomentoDictado): Punto => momento.cola[0]!;

const deMenorAMayor = (puntos: readonly Punto[]) => PUNTOS.filter((p) => puntos.includes(p));
const pendientes = ({ acertados }: EstadoCajetin) => PUNTOS.filter((p) => !acertados.includes(p));
const aprobado = (estado: EstadoCajetin) => pendientes(estado).length === 0;

type Vuelta = Pick<MomentoDictado, 'modo' | 'esPrimera'>;

/** Una vuelta solo con esos puntos, en el orden del dictado. */
const nuevaVuelta = (
  { ordenes }: EstadoCajetin,
  puntos: readonly Punto[],
  { modo, esPrimera }: Vuelta,
): MomentoDictado => ({
  tipo: 'dictado',
  fase: 'responder',
  enEspera: false,
  cola: ordenes.dictado.filter((punto) => puntos.includes(punto)),
  esPrimera,
  modo,
  errores: 0,
  oferta: null,
  origen: 'botones',
  porAnunciar: false,
  invitado: false,
});

export function empezarDictado(anterior: EstadoCajetin, ultimoBuscado: Punto): PasoCajetin {
  const { buscar, dictado } = anterior.ordenes;
  // Desde aquí el orden es el corregido: las vueltas siguientes lo respetan.
  const orden = ordenDeDictado(dictado, buscar, ultimoBuscado);
  const estado = { ...anterior, ordenes: { buscar, dictado: orden } };
  const modo = aprobado(estado) ? 'practica' : 'aprobar';
  const momento = nuevaVuelta(estado, PUNTOS, { modo, esPrimera: true });
  return explicar(con(estado, momento, { fase: 'bajar', enEspera: true }));
}

const explicar = (estado: EstadoCajetin): PasoCajetin =>
  paso(estado, [{ tipo: 'explicacionDelDictado', orientacion: estado.orientacion }], {
    espera: true,
  });

const queNoBajo = (estado: EstadoCajetin): MensajeCajetin[] =>
  faltaAvisarQueNoBajo(estado) ? [{ tipo: 'noBajo', puedeResponder: true }] : [];

/** La consigna, con lo que todavía no se oye: que la celda no bajó y por qué empezó la vuelta (T23 y T26). */
const consigna = (estado: EstadoCajetin, momento: MomentoDictado): MensajeCajetin[] => [
  ...queNoBajo(estado),
  ...(momento.porAnunciar ? [{ tipo: 'faltan', puntos: pendientes(estado) } as const] : []),
  { tipo: 'dictar', punto: pedido(momento) },
];

/** Dicta el punto que sigue o, si no quedan, termina la vuelta. Lo de `antes` se dice primero. */
function dictarSiguiente(
  estado: EstadoCajetin,
  momento: MomentoDictado,
  antes: readonly MensajeCajetin[] = [],
): PasoCajetin {
  if (momento.cola.length === 0) return terminarVuelta(estado, momento, antes);
  const dictado = { ...momento, fase: 'responder', enEspera: false } as const;
  return paso({ ...estado, momento: dictado }, [...antes, ...consigna(estado, dictado)]);
}

function terminarVuelta(
  estado: EstadoCajetin,
  { modo, esPrimera }: MomentoDictado,
  antes: readonly MensajeCajetin[],
): PasoCajetin {
  if (aprobado(estado)) {
    const cierre = modo === 'aprobar' ? 'aprobado' : 'repasoTerminado';
    return terminar(estado, cierre, antes, faltaAvisarQueNoBajo(estado));
  }
  // La segunda vuelta empieza sola; después de ella siempre se pregunta (P53).
  if (!esPrimera) return terminar(estado, 'faltan', antes, faltaAvisarQueNoBajo(estado));
  const faltan = pendientes(estado);
  const vuelta = nuevaVuelta(estado, faltan, { modo, esPrimera: false });
  return dictarSiguiente(estado, { ...vuelta, porAnunciar: true }, antes);
}

/** Se oyó esto en el dictado: no se vuelve a decir. */
export function seOyoAlDictar(
  estado: EstadoCajetin,
  momento: MomentoDictado,
  seDijo: (tipo: MensajeCajetin['tipo']) => boolean,
): EstadoCajetin {
  if (momento.porAnunciar && seDijo('faltan')) return con(estado, momento, { porAnunciar: false });
  const invito = momento.fase === 'comparar' && (seDijo('comparar') || seDijo('noPudoMostrar'));
  return invito && !momento.invitado ? con(estado, momento, { invitado: true }) : estado;
}

export function terminarEsperaAlDictar(
  anterior: EstadoCajetin,
  momento: MomentoDictado,
): PasoCajetin {
  if (!momento.enEspera) return paso(anterior);
  const estado = con(anterior, momento, { enEspera: false });
  return estado.celda.estado === 'pendiente' ? paso(estado) : dictarSiguiente(estado, momento);
}

/** La celda confirmó, o no, la última orden. `estado` ya lo trae anotado. */
export function resolverAlDictar(estado: EstadoCajetin, momento: MomentoDictado): PasoCajetin {
  // También si falló: se avisa con lo que siga (casos 369 y 374).
  if (momento.fase === 'bajar' && !momento.enEspera) return dictarSiguiente(estado, momento);
  if (momento.fase === 'mostrar') return invitarAComparar(estado, momento);
  return paso(estado);
}

const ofrecer = (opcion: 1 | 2): MensajeCajetin => ({ tipo: 'opcion', oferta: 'dictado', opcion });

/** Lo que se dice al comparar, o que la celda no pudo mostrar el punto. */
function decirAlComparar(estado: EstadoCajetin, momento: MomentoDictado): MensajeCajetin {
  const punto = pedido(momento);
  if (estado.celda.estado === 'fallida') return { tipo: 'noPudoMostrar', punto };
  const enEspejo = estado.orientacion === 'pizarra' && momento.origen === 'botones';
  return { tipo: 'comparar', punto, enEspejo };
}

/** La oferta se abre aquí, y no con el resultado del tercer error (caso 378). */
function invitarAComparar(estado: EstadoCajetin, momento: MomentoDictado): PasoCajetin {
  const oferta = momento.errores >= ERRORES_PARA_OFRECER ? 1 : null;
  return paso(con(estado, momento, { fase: 'comparar', oferta, invitado: false }), [
    decirAlComparar(estado, momento),
    ...(oferta === null ? [] : [ofrecer(oferta)]),
  ]);
}

export function usoAlDictar({ fase }: MomentoDictado): UsoDeLosPuntos {
  if (fase === 'responder') return 'responder';
  return fase === 'comparar' ? 'seguir' : 'nada';
}

/** Baja la celda para dictar otra vez el mismo punto. Con la oferta puesta, la cuenta vuelve a cero. */
export function volverAIntentar(estado: EstadoCajetin, momento: MomentoDictado): PasoCajetin {
  const errores = momento.oferta === null ? momento.errores : 0;
  return ordenar(con(estado, momento, { fase: 'bajar', errores, oferta: null }), CELDA_VACIA);
}

export function responderAlDictar(
  anterior: EstadoCajetin,
  momento: MomentoDictado,
  recibida: Mascara,
  origen: EntradaDePuntos,
): PasoCajetin {
  const punto = pedido(momento);
  const esperada = puntosAMascara([punto]);
  if (evaluar(esperada, recibida).tipo === 'acierto') {
    const { acertados, porRepasar } = anterior;
    const estado: EstadoCajetin = {
      ...anterior,
      acertados: conPunto(acertados, punto),
      // Solo el repaso los quita: acertarlo después de fallar no evita repasarlo (P50).
      porRepasar: momento.modo === 'repaso' ? sinPunto(porRepasar, punto) : porRepasar,
    };
    const siguiente = { ...momento, cola: momento.cola.slice(1), errores: 0 };
    const antes: MensajeCajetin[] = [{ tipo: 'aciertoAlDictar', punto }];
    return { ...dictarSiguiente(estado, siguiente, antes), acierto: punto };
  }
  const estado = { ...anterior, porRepasar: conPunto(anterior.porRepasar, punto) };
  const fallado = con(estado, momento, { fase: 'mostrar', errores: momento.errores + 1, origen });
  return ordenar(fallado, esperada, [{ tipo: 'errorAlDictar', recibida, punto }], {
    esNuevo: true,
  });
}

export function accionarAlDictar(
  estado: EstadoCajetin,
  momento: MomentoDictado,
  accion: AccionSinMenu,
): PasoCajetin {
  if (momento.fase === 'bajar' || momento.fase === 'mostrar') {
    return accion === 'repetir' ? repetirAlDictar(estado, momento) : paso(estado);
  }
  if (momento.oferta !== null) return elegirAlDictar(estado, momento, momento.oferta, accion);
  if (accion !== 'repetir') return noHayMas(estado);
  return momento.fase === 'comparar'
    ? mostrarOtraVez(estado, momento)
    : repetirAlDictar(estado, momento);
}

const mostrarOtraVez = (estado: EstadoCajetin, momento: MomentoDictado): PasoCajetin =>
  ordenar(con(estado, momento, { fase: 'mostrar' }), puntosAMascara([pedido(momento)]));

function elegirAlDictar(
  estado: EstadoCajetin,
  momento: MomentoDictado,
  opcion: 1 | 2,
  accion: AccionSinMenu,
): PasoCajetin {
  if (accion === 'repetir') return paso(estado, [ofrecer(opcion)]);
  if (accion === 'siguiente') {
    const oferta = otraOpcion(opcion);
    return paso(con(estado, momento, { oferta }), [ofrecer(oferta)]);
  }
  if (opcion === 1) return volverAIntentar(estado, momento);
  // Ya está por repasar, porque se falló. Sigue pendiente: dejarlo no lo aprueba (caso 379).
  const dejado = con(estado, momento, {
    fase: 'bajar',
    cola: momento.cola.slice(1),
    errores: 0,
    oferta: null,
  });
  return ordenar(dejado, CELDA_VACIA, [{ tipo: 'dejadoAlDictar', punto: pedido(momento) }]);
}

/** Repite dónde va, sin mover la celda ni adelantarse a su confirmación (caso 462). */
export function repetirAlDictar(estado: EstadoCajetin, momento: MomentoDictado): PasoCajetin {
  if (momento.enEspera) return explicar(estado);
  if (momento.fase === 'responder') return paso(estado, consigna(estado, momento));
  if (momento.fase !== 'comparar') return paso(estado);
  const { oferta, invitado } = momento;
  if (oferta === null) return paso(estado, [decirAlComparar(estado, momento)]);
  const invitacion = invitado ? [] : [decirAlComparar(estado, momento)];
  return paso(estado, [...invitacion, ofrecer(oferta)]);
}

export function volverAlDictado(
  anterior: EstadoCajetin,
  momento: MomentoDictado,
  motivo: MotivoDeVuelta,
): PasoCajetin {
  if (momento.enEspera) {
    return asegurarAbajo(anterior, motivo, explicar(anterior).dice, true);
  }
  // Baja o levanta el punto: al resolverse, sale la consigna o la invitación a comparar.
  if (sigueEnCamino(anterior, motivo)) return paso(anterior);
  if (momento.fase === 'bajar' || momento.fase === 'responder') {
    return ordenar(con(anterior, momento, { fase: 'bajar' }), CELDA_VACIA);
  }
  const { estado, insiste } = alVolver(anterior, motivo);
  if (insiste) return mostrarOtraVez(estado, momento);
  // No se insiste: repite la consigna o, si había una oferta, la conserva (casos 453 y 460).
  if (momento.errores < ERRORES_PARA_OFRECER) return volverAIntentar(estado, momento);
  return invitarAComparar({ ...estado, celda: { ...estado.celda, estado: 'fallida' } }, momento);
}

// Final del módulo.

type Cierre = MomentoFinal['cierre'];

function ofertaDelFinal({ porRepasar }: EstadoCajetin, cierre: Cierre): MomentoFinal['oferta'] {
  if (cierre === 'terminado') return null;
  if (cierre === 'faltan') return { cual: 'otraVuelta', opcion: 1 };
  if (porRepasar.length > 0) return { cual: 'repasar', opcion: 1 };
  return cierre === 'yaAprobado' ? { cual: 'practicar', opcion: 1 } : null;
}

function decirCierre(estado: EstadoCajetin, { cierre, oferta }: MomentoFinal): MensajeCajetin[] {
  switch (cierre) {
    case 'faltan':
      return [{ tipo: 'faltan', puntos: pendientes(estado) }];
    case 'terminado':
      return [{ tipo: 'terminado', faltan: pendientes(estado) }];
    case 'repasoTerminado':
      // Si quedó alguno por repasar, no terminó: solo vuelve la oferta (T28).
      return oferta === null ? [{ tipo: 'repasoTerminado' }] : [];
    default:
      return [{ tipo: cierre }];
  }
}

const decirOferta = ({ cual, opcion }: NonNullable<MomentoFinal['oferta']>): MensajeCajetin => ({
  tipo: 'opcion',
  oferta: cual,
  opcion,
});

/** La opción puesta o, sin oferta, cómo ir al módulo 1. */
export const queHacerAlFinal = ({ oferta }: MomentoFinal): MensajeCajetin =>
  oferta === null ? { tipo: 'irAlModulo1' } : decirOferta(oferta);

/** Todo lo que se oye en el final. */
const decirElFinal = (estado: EstadoCajetin, momento: MomentoFinal): MensajeCajetin[] => [
  ...(momento.trasLaFalla ? queNoBajo(estado) : []),
  ...decirCierre(estado, momento),
  ...(momento.oferta?.cual === 'repasar'
    ? [{ tipo: 'porRepasar', puntos: deMenorAMayor(estado.porRepasar) } as const]
    : []),
  queHacerAlFinal(momento),
];

/** Llega al final, con la oferta en la opción 1. */
function terminar(
  estado: EstadoCajetin,
  cierre: Cierre,
  antes: readonly MensajeCajetin[] = [],
  trasLaFalla = false,
): PasoCajetin {
  const oferta = ofertaDelFinal(estado, cierre);
  const momento: MomentoFinal = { tipo: 'final', cierre, oferta, trasLaFalla, oido: false };
  return paso({ ...estado, momento }, [...antes, ...decirElFinal(estado, momento)]);
}

/** Con una oferta puesta se relee la opción elegida, si lo demás ya se oyó (casos 434 y 462). */
export const repetirAlFinal = (estado: EstadoCajetin, momento: MomentoFinal): PasoCajetin =>
  paso(
    estado,
    momento.oido && momento.oferta !== null
      ? [queHacerAlFinal(momento)]
      : decirElFinal(estado, momento),
  );

/** Cómo terminó. Releer solo la opción no cuenta como haberlo oído. */
const COMO_TERMINO: readonly MensajeCajetin['tipo'][] = [
  'aprobado',
  'yaAprobado',
  'repasoTerminado',
  'faltan',
  'porRepasar',
  'terminado',
];

export const seOyoAlFinal = (
  estado: EstadoCajetin,
  momento: MomentoFinal,
  seDijo: (tipo: MensajeCajetin['tipo']) => boolean,
): EstadoCajetin =>
  momento.oido || !COMO_TERMINO.some(seDijo)
    ? estado
    : { ...estado, momento: { ...momento, oido: true } };

/** Volvió el dispositivo: se dice todo otra vez, con la oferta en la opción 1 (caso 443). */
export function volverAlFinal(
  anterior: EstadoCajetin,
  momento: MomentoFinal,
  motivo: MotivoDeVuelta,
): PasoCajetin {
  const { estado, dice } = terminar(anterior, momento.cierre);
  return asegurarAbajo(estado, motivo, dice);
}

/** Al regresar al módulo: si está aprobado, T29; si había terminado sin aprobar, otra vez la oferta. */
export function regresarAlFinal(anterior: EstadoCajetin): PasoCajetin | null {
  if (!aprobado(anterior) && anterior.momento.tipo !== 'final') return null;
  const cierre = aprobado(anterior) ? 'yaAprobado' : 'faltan';
  const { estado, dice } = terminar(anterior, cierre);
  return ordenar(estado, CELDA_VACIA, dice);
}

/** El módulo 0 queda en pausa: elegirlo otra vez en la lista lo retoma. */
const irAlModulo1 = (estado: EstadoCajetin): PasoCajetin =>
  paso({ ...estado, enPausa: true }, [], { irAlModulo1: true });

/** Empieza con la consigna o, si se acaba de regresar y la celda todavía baja, espera su `ack`. */
function empezarVuelta(
  estado: EstadoCajetin,
  puntos: readonly Punto[],
  vuelta: Vuelta,
): PasoCajetin {
  const momento = nuevaVuelta(estado, puntos, vuelta);
  if (estado.celda.estado === 'pendiente') return paso(con(estado, momento, { fase: 'bajar' }));
  return dictarSiguiente(estado, momento);
}

/** Si la celda no bajó, se dice después de la entrada, como cuando falla estando en ella. */
const volverALaEntrada = (estado: EstadoCajetin): PasoCajetin =>
  faltaAvisarQueNoBajo(estado)
    ? paso(conFallaAvisada(estado), [
        { tipo: 'entrada' },
        { tipo: 'noBajo', puedeResponder: false },
      ])
    : paso(estado, [{ tipo: 'entrada' }]);

export function accionarAlFinal(
  estado: EstadoCajetin,
  momento: MomentoFinal,
  accion: AccionSinMenu,
): PasoCajetin {
  const { oferta } = momento;
  if (accion === 'repetir') return repetirAlFinal(estado, momento);
  if (oferta === null) return accion === 'confirmar' ? irAlModulo1(estado) : noHayMas(estado);
  if (accion === 'siguiente') {
    const otra = { ...oferta, opcion: otraOpcion(oferta.opcion) };
    return paso({ ...estado, momento: { ...momento, oferta: otra } }, [decirOferta(otra)]);
  }
  if (oferta.opcion === 2) {
    return oferta.cual === 'practicar' ? irAlModulo1(estado) : terminar(estado, 'terminado');
  }
  switch (oferta.cual) {
    case 'repasar':
      return empezarVuelta(estado, estado.porRepasar, { modo: 'repaso', esPrimera: true });
    case 'otraVuelta':
      return empezarVuelta(estado, pendientes(estado), { modo: 'aprobar', esPrimera: false });
    case 'practicar':
      return volverALaEntrada({ ...estado, momento: { tipo: 'entrada' } });
  }
}
