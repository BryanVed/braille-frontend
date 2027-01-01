import { CELDA_VACIA, puntosAMascara, type Mascara, type Punto } from './celda';
import {
  CELDA_ABAJO,
  alVolver,
  asegurarAbajo,
  conPunto,
  noHayMas,
  ordenar,
  otraOpcion,
  paso,
  sigueEnCamino,
  type AccionDeControl,
  type EstadoCajetin,
  type MensajeCajetin,
  type MomentoBuscar,
  type MotivoDeVuelta,
  type PasoCajetin,
} from './cajetin-estado';
import { evaluar } from './evaluacion';
import { ordenDeBuscar } from './orden-de-puntos';
import { descartarGrupos, type UsoDeLosPuntos } from './respuesta-por-grupo';

/** «Buscar el punto» (RF-44): la celda levanta uno y la persona pulsa su botón. */

/** Errores seguidos en el mismo punto con los que se ofrece dejarlo (P53). */
export const ERRORES_PARA_OFRECER = 3;
/** Errores seguidos con los que se dice cuál es el punto levantado (P51). */
const ERRORES_PARA_REVELAR = 2;

const SIN_ERRORES = { errores: 0, revelado: false, oferta: null, siguiendo: false } as const;
const LA_CELDA_NO_RESPONDIO: MensajeCajetin = { tipo: 'noRespondio' };

const con = (
  estado: EstadoCajetin,
  momento: MomentoBuscar,
  cambios: Partial<MomentoBuscar>,
): EstadoCajetin => ({ ...estado, momento: { ...momento, ...cambios } });

/** El punto que se pide. Fuera de un aviso siempre hay uno. */
const pedido = (momento: MomentoBuscar): Punto => momento.cola[0]!;
const celdaPedida = (momento: MomentoBuscar): Mascara => puntosAMascara([pedido(momento)]);

export function empezarABuscar(estado: EstadoCajetin): PasoCajetin {
  const aviso: MensajeCajetin = estado.suenan
    ? { tipo: 'avisoDeBuscar' }
    : { tipo: 'avisoDeBuscar', trasLaPrueba: true };
  // Se guarda el corregido: el del dictado tiene que ser distinto de este (caso 415).
  const buscar = ordenDeBuscar(estado.ordenes.buscar);
  const momento: MomentoBuscar = {
    tipo: 'buscar',
    fase: 'aviso',
    aviso,
    cola: buscar,
    ultimo: null,
    esVueltaFinal: false,
    fallados: [],
    invitacion: 'primero',
    ...SIN_ERRORES,
  };
  const ordenes = { ...estado.ordenes, buscar };
  return paso({ ...estado, ordenes, momento }, [aviso], { espera: true });
}

/** Pasó la espera del aviso: levanta el punto que sigue o, si no quedan, baja la celda y descansa. */
export function seguirBuscando(estado: EstadoCajetin, momento: MomentoBuscar): PasoCajetin {
  if (momento.cola.length > 0) {
    // Es otra aparición del punto: empieza sin decir cuál es, aunque sea el que acaba de salir (455).
    const siguiente = { ...momento, ...SIN_ERRORES };
    const yaEstaArriba = estado.celda.puntos === celdaPedida(momento);
    return yaEstaArriba ? bajarAntes(estado, siguiente) : levantarNuevo(estado, siguiente);
  }
  if (!momento.esVueltaFinal && momento.fallados.length > 0) {
    return seguirBuscando(estado, {
      ...momento,
      cola: momento.fallados,
      esVueltaFinal: true,
      invitacion: 'vueltaFinal',
    });
  }
  const descanso = { tipo: 'descanso', ultimoBuscado: momento.ultimo! } as const;
  return ordenar({ ...estado, momento: descanso }, CELDA_VACIA, [{ tipo: 'descanso' }], {
    esNuevo: true,
  });
}

const levantarNuevo = (estado: EstadoCajetin, momento: MomentoBuscar): PasoCajetin =>
  ordenar(con(estado, momento, { fase: 'levantar' }), celdaPedida(momento), [], { esNuevo: true });

/** Sin este movimiento no se notaría que es otra aparición del punto (caso 363). */
const bajarAntes = (estado: EstadoCajetin, momento: MomentoBuscar): PasoCajetin =>
  ordenar(con(estado, momento, { fase: 'bajar' }), CELDA_VACIA, [], { esNuevo: true });

/** El punto pedido se acertó o se dejó. Lo que sigue llega al terminar la espera de lectura. */
function terminarPunto(
  estado: EstadoCajetin,
  momento: MomentoBuscar,
  aviso: MensajeCajetin,
): PasoCajetin {
  const terminado = con(estado, momento, {
    fase: 'aviso',
    aviso,
    cola: momento.cola.slice(1),
    ultimo: pedido(momento),
    invitacion: 'otro',
    ...SIN_ERRORES,
  });
  return paso(terminado, [aviso], { espera: true });
}

/** Lo que se dice al invitar a tocar. Solo nombra el punto si ya se había dicho cuál es. */
function invitar(momento: MomentoBuscar): MensajeCajetin {
  const { invitacion, revelado, cola } = momento;
  const mensaje = { tipo: 'buscar', invitacion, punto: revelado ? pedido(momento) : null } as const;
  return invitacion === 'vueltaFinal' ? { ...mensaje, cuantos: cola.length } : mensaje;
}

const ofrecer = (opcion: 1 | 2): MensajeCajetin => ({ tipo: 'opcion', oferta: 'buscar', opcion });

const levantar = (
  estado: EstadoCajetin,
  momento: MomentoBuscar,
  cambios: Partial<MomentoBuscar> = {},
): PasoCajetin =>
  ordenar(con(estado, momento, { fase: 'levantar', ...cambios }), celdaPedida(momento));

/** Durante un aviso solo importa la orden de bajar: el punto que no se levantó ya no se pide (338). */
const noConfirmoQueBajo = ({ celda }: EstadoCajetin): MensajeCajetin[] =>
  celda.estado === 'fallida' && celda.puntos === CELDA_VACIA
    ? [{ tipo: 'noBajo', puedeResponder: false }]
    : [];

/** La celda confirmó, o no, la última orden. `estado` ya lo trae anotado. */
export function resolverAlBuscar(estado: EstadoCajetin, momento: MomentoBuscar): PasoCajetin {
  if (momento.fase === 'aviso') return paso(estado, noConfirmoQueBajo(estado));
  // Aunque no confirme que bajó, se intenta levantar (caso 363).
  if (momento.fase === 'bajar') return levantarNuevo(estado, momento);
  if (estado.celda.estado === 'fallida') {
    // Lo que siga presionado no se evalúa: no se sabe qué hay arriba (caso 408).
    return noLevanto({ ...estado, grupos: descartarGrupos(estado.grupos) }, momento);
  }
  // La oferta ya se dijo con el resultado, que llegó mientras la celda se movía.
  if (momento.fase === 'responder') return paso(estado);
  if (momento.oferta !== null && !momento.siguiendo) {
    return paso(con(estado, momento, { fase: 'responder' }), [ofrecer(momento.oferta)]);
  }
  return invitarAResponder(estado, momento);
}

function invitarAResponder(estado: EstadoCajetin, momento: MomentoBuscar): PasoCajetin {
  const seguido = momento.siguiendo ? { errores: 0, oferta: null, siguiendo: false } : {};
  const listo = con(estado, momento, { fase: 'responder', ...seguido });
  return paso(listo, [invitar(momento)]);
}

/** La invitación se alcanzó a oír: desde ahí, Repetir y lo que vuelva a decirla usan la frase corta (P75). */
export function seOyoLaInvitacion(estado: EstadoCajetin): EstadoCajetin {
  const { momento } = estado;
  // En un aviso, la invitación guardada es la del punto que sigue: esa todavía no se dice.
  if (momento.tipo !== 'buscar' || momento.fase !== 'responder') return estado;
  return con(estado, momento, { invitacion: 'repetir' });
}

/** Una oferta puesta no se pierde: sale otra vez, con la opción 1 (caso 461). */
function noLevanto(estado: EstadoCajetin, momento: MomentoBuscar): PasoCajetin {
  const oferta = momento.oferta === null ? null : 1;
  return paso(con(estado, momento, { fase: 'responder', oferta, siguiendo: false }), [
    LA_CELDA_NO_RESPONDIO,
    ...(oferta === null ? [] : [ofrecer(oferta)]),
  ]);
}

export function usoAlBuscar({ celda }: EstadoCajetin, momento: MomentoBuscar): UsoDeLosPuntos {
  // Tras el tercer error la oferta se abre aunque la celda se mueva: ahí un botón todavía no cuenta.
  if (momento.fase !== 'responder' || celda.estado === 'pendiente') return 'nada';
  if (celda.estado === 'confirmada') return 'responder';
  return momento.oferta === null ? 'nada' : 'seguir';
}

/** Un botón que cuenta vale como «seguir intentando», y cierra la oferta al presionar (caso 360). */
export const cerrarOfertaAlBuscar = (
  estado: EstadoCajetin,
  momento: MomentoBuscar,
): EstadoCajetin =>
  momento.oferta === null ? estado : con(estado, momento, { errores: 0, oferta: null });

/** Eligió seguir y la celda no había levantado el punto: lo intenta otra vez (caso 461). */
export const levantarParaSeguir = (estado: EstadoCajetin, momento: MomentoBuscar): PasoCajetin =>
  levantar(estado, momento, { siguiendo: true });

export function responderAlBuscar(
  estado: EstadoCajetin,
  momento: MomentoBuscar,
  recibida: Mascara,
): PasoCajetin {
  const punto = pedido(momento);
  if (evaluar(celdaPedida(momento), recibida).tipo === 'acierto') {
    return terminarPunto(estado, momento, { tipo: 'aciertoAlBuscar', punto });
  }
  const errores = momento.errores + 1;
  const revelado = momento.revelado || errores >= ERRORES_PARA_REVELAR;
  const oferta = errores >= ERRORES_PARA_OFRECER ? 1 : null;
  const fallado = con(estado, momento, {
    errores,
    revelado,
    oferta,
    // Si se pidió repetir con el botón presionado, falta la invitación, que sale con el `ack`.
    fase: oferta === null ? momento.fase : 'responder',
    fallados: conPunto(momento.fallados, punto),
  });
  return paso(fallado, [
    { tipo: 'errorAlBuscar', recibida, punto: revelado ? punto : null },
    ...(oferta === null ? [] : [ofrecer(oferta)]),
  ]);
}

export function accionarAlBuscar(
  estado: EstadoCajetin,
  momento: MomentoBuscar,
  accion: Exclude<AccionDeControl, 'menu'>,
): PasoCajetin {
  if (momento.fase === 'aviso') {
    return accion === 'repetir' ? paso(estado, [momento.aviso], { espera: true }) : paso(estado);
  }
  if (momento.fase !== 'responder') return paso(estado);
  if (momento.oferta !== null) return elegirAlBuscar(estado, momento, momento.oferta, accion);
  return accion === 'repetir' ? levantar(estado, momento) : noHayMas(estado);
}

function elegirAlBuscar(
  estado: EstadoCajetin,
  momento: MomentoBuscar,
  opcion: 1 | 2,
  accion: Exclude<AccionDeControl, 'menu'>,
): PasoCajetin {
  if (accion === 'repetir') return paso(estado, [ofrecer(opcion)]);
  if (accion === 'siguiente') {
    const oferta = otraOpcion(opcion);
    return paso(con(estado, momento, { oferta }), [ofrecer(oferta)]);
  }
  if (opcion === 2) {
    const punto = pedido(momento);
    const fallados = conPunto(momento.fallados, punto);
    return terminarPunto(estado, { ...momento, fallados }, { tipo: 'dejado', punto });
  }
  const seguir = { ...momento, siguiendo: true };
  if (estado.celda.estado === 'fallida') return levantarParaSeguir(estado, momento);
  if (estado.celda.estado === 'pendiente') return paso(con(estado, seguir, { fase: 'levantar' }));
  return invitarAResponder(estado, seguir);
}

/** Repite dónde va, sin mover la celda ni adelantarse a su confirmación (caso 462). */
export function repetirAlBuscar(estado: EstadoCajetin, momento: MomentoBuscar): PasoCajetin {
  if (momento.fase === 'aviso') return paso(estado, [momento.aviso], { espera: true });
  if (momento.fase !== 'responder') return paso(estado);
  const fallo = estado.celda.estado === 'fallida';
  if (momento.oferta === null) {
    return paso(estado, [fallo ? LA_CELDA_NO_RESPONDIO : invitar(momento)]);
  }
  return paso(estado, [...(fallo ? [LA_CELDA_NO_RESPONDIO] : []), ofrecer(momento.oferta)]);
}

export function volverABuscar(
  anterior: EstadoCajetin,
  momento: MomentoBuscar,
  motivo: MotivoDeVuelta,
): PasoCajetin {
  if (momento.fase === 'aviso') {
    // El acierto o el punto dejado ya se contaron: sale lo que sigue (caso 399).
    if (motivo !== 'menu' && momento.ultimo !== null) {
      // Un reinicio baja la celda: el punto que sigue ya no puede estar arriba.
      const celda = motivo === 'reinicio' ? CELDA_ABAJO : anterior.celda;
      return seguirBuscando({ ...anterior, celda }, momento);
    }
    if (momento.ultimo === null) return asegurarAbajo(anterior, motivo, [momento.aviso], true);
    return paso(anterior, [momento.aviso], { espera: true });
  }
  if (momento.fase === 'bajar') return volverABajar(anterior, momento, motivo);
  // La oferta vuelve a la opción 1. Si ya se había elegido seguir, `siguiendo` se conserva (caso 461).
  const oferta = momento.oferta === null ? null : 1;
  if (sigueEnCamino(anterior, motivo)) {
    return paso(con(anterior, momento, { fase: 'levantar', oferta }));
  }
  const { estado, insiste } = alVolver(anterior, motivo);
  if (insiste) return levantar(estado, momento, { oferta });
  return noLevanto({ ...estado, celda: { ...estado.celda, estado: 'fallida' } }, momento);
}

/** Vuelve mientras la celda bajaba para levantar otra vez el mismo punto (caso 363). */
function volverABajar(
  estado: EstadoCajetin,
  momento: MomentoBuscar,
  motivo: MotivoDeVuelta,
): PasoCajetin {
  // Al resolverse la orden de bajar, lo levanta.
  if (sigueEnCamino(estado, motivo)) return paso(estado);
  // Sin el cable no se supo si bajó. La pausa y el reinicio ya la bajan.
  if (motivo === 'desconexion' && estado.celda.estado !== 'confirmada')
    return bajarAntes(estado, momento);
  return levantarNuevo(estado, momento);
}
