import { CELDA_VACIA, type Mascara } from './celda';
import {
  accionarAlBuscar,
  cerrarOfertaAlBuscar,
  levantarParaSeguir,
  repetirAlBuscar,
  resolverAlBuscar,
  responderAlBuscar,
  seOyoLaInvitacion,
  seguirBuscando,
  usoAlBuscar,
  volverABuscar,
} from './cajetin-buscar';
import {
  accionarAlConocer,
  avanzarEnLosSonidos,
  decirElSonido,
  decirLoConocido,
  empezarAConocer,
  empezarPrueba,
  queHacerAlConocer,
  terminarPrueba,
  volverAConocer,
} from './cajetin-conocer';
import {
  accionarAlDictar,
  accionarAlFinal,
  empezarDictado,
  queHacerAlFinal,
  repetirAlDictar,
  regresarAlFinal,
  repetirAlFinal,
  resolverAlDictar,
  responderAlDictar,
  seOyoAlDictar,
  seOyoAlFinal,
  terminarEsperaAlDictar,
  usoAlDictar,
  volverAIntentar,
  volverAlDictado,
  volverAlFinal,
} from './cajetin-dictado';
import {
  asegurarAbajo,
  conFallaAvisada,
  estadoInicial,
  faltaAvisarQueNoBajo,
  noHayMas,
  ordenar,
  otraOpcion,
  paso,
  type AccionDeControl,
  type EstadoCajetin,
  type MensajeCajetin,
  type MotivoDeVuelta,
  type OrdenesDelCajetin,
  type PasoCajetin,
  type QueHacer,
} from './cajetin-estado';
import { puntosDeBotones, type Orientacion } from './orientacion';
import {
  GRUPOS_SUELTOS,
  descartarGrupos,
  presionarGrupo,
  soltarGrupo,
  type CambioDeGrupo,
  type EntradaDePuntos,
  type UsoDeLosPuntos,
} from './respuesta-por-grupo';

/**
 * Práctica del módulo 0, «Conocer el cajetín» (RF-44). Cada función recibe el estado y lo que pasó, y
 * devuelve el paso: el estado nuevo, qué se dice y qué se ordena a la celda.
 *
 * Quien llama:
 * - publica lo que se dice y, si el paso trae `espera`, llama a `terminarEspera` al cumplirse. Un mensaje
 *   nuevo reemplaza la espera anterior;
 * - al publicar algo llama a `seOyo` con lo que dijo, y guarda el estado que devuelve: lo que no se oyó se
 *   vuelve a decir completo;
 * - manda cada orden cuando termina la anterior y llama a `resolverCelda` solo con el resultado de la
 *   última;
 * - dice si los botones de puntos están protegidos: el resultado o la consigna no se han publicado, o no
 *   han pasado los 400 ms del caso 356;
 * - en pausa y con la pregunta de Menú puesta sigue pasando cada `press`, cada `chord` y los cambios del
 *   teclado. No cuentan, pero así se sabe cuándo se soltó todo: si no, un botón presionado al pausar
 *   haría que se ignorara la primera respuesta al volver;
 * - si el área del teclado pierde el foco o se desmonta con teclas presionadas, llama a `presionarPuntos`
 *   con `presionados: 0` y `acorde: 0`: descarta lo que hubiera a medias (caso 446);
 * - llama a `reconectar` cada vez que el dispositivo vuelve o se reinicia, también con este módulo en
 *   pausa mientras se practica otro: el `chord` de lo que estaba presionado no llega nunca. En ese caso
 *   guarda solo el estado y descarta lo que dice y lo que ordena, porque la voz y la celda son del otro
 *   módulo.
 */

export function empezarCajetin({
  orientacion,
  ordenes,
  suenan = true,
}: {
  orientacion: Orientacion;
  ordenes: OrdenesDelCajetin;
  /** Los tonos se pueden oír. Si cambia después, se avisa con `cambiarSonidos`. */
  suenan?: boolean;
}): PasoCajetin {
  return paso(estadoInicial(orientacion, ordenes, suenan), [{ tipo: 'entrada' }]);
}

/** Usó uno de los cuatro botones de control. */
export function accionar(estado: EstadoCajetin, accion: AccionDeControl): PasoCajetin {
  if (estado.enPausa)
    return accion === 'repetir' ? paso(estado, [{ tipo: 'pausa' }]) : paso(estado);
  if (estado.menu !== null) return elegirEnMenu(estado, estado.menu, accion);
  if (accion === 'menu') return abrirMenu(estado);

  const { momento } = estado;
  switch (momento.tipo) {
    case 'conocer':
      return accionarAlConocer(estado, momento, accion);
    case 'buscar':
      return accionarAlBuscar(estado, momento, accion);
    case 'dictado':
      return accionarAlDictar(estado, momento, accion);
    case 'final':
      return accionarAlFinal(estado, momento, accion);
    case 'sonido':
      if (accion === 'repetir') return repetirPaso(estado);
      return avanzarEnLosSonidos(estado, momento.cual, accion);
    default:
      if (accion === 'repetir') return repetirPaso(estado);
      return accion === 'siguiente' ? noHayMas(estado) : confirmarParte(estado);
  }
}

/** Confirmar donde es lo único que avanza. */
function confirmarParte(estado: EstadoCajetin): PasoCajetin {
  const { momento } = estado;
  switch (momento.tipo) {
    case 'entrada':
      return empezarAConocer(estado);
    case 'explicacion':
      return empezarPrueba(estado);
    case 'prueba':
      return terminarPrueba(estado);
    case 'descanso':
      return empezarDictado(estado, momento.ultimoBuscado);
    default:
      return noHayMas(estado);
  }
}

const preguntarSiSale = (opcion: 1 | 2): MensajeCajetin => ({
  tipo: 'opcion',
  oferta: 'menu',
  opcion,
});

function abrirMenu(estado: EstadoCajetin): PasoCajetin {
  // En la entrada y en el final no hay práctica en curso: sale sin preguntar (caso 426).
  if (estado.momento.tipo === 'entrada' || estado.momento.tipo === 'final') return salir(estado);
  return paso({ ...estado, menu: 1, grupos: descartarGrupos(estado.grupos) }, [preguntarSiSale(1)]);
}

function elegirEnMenu(estado: EstadoCajetin, opcion: 1 | 2, accion: AccionDeControl): PasoCajetin {
  switch (accion) {
    case 'repetir':
      return paso(estado, [preguntarSiSale(opcion)]);
    case 'siguiente': {
      const menu = otraOpcion(opcion);
      return paso({ ...estado, menu }, [preguntarSiSale(menu)]);
    }
    case 'confirmar':
      return opcion === 1 ? volverAlPaso({ ...estado, menu: null }, 'menu') : salir(estado);
    case 'menu':
      return noHayMas(estado);
  }
}

const salir = (estado: EstadoCajetin): PasoCajetin => ({
  ...pausarCajetin(estado),
  dice: [{ tipo: 'pausa' }],
});

/** Deja el módulo en pausa, con su avance, y baja la celda. También al elegir otro módulo (caso 405). */
export const pausarCajetin = (estado: EstadoCajetin): PasoCajetin =>
  ordenar(
    { ...estado, enPausa: true, menu: null, grupos: descartarGrupos(estado.grupos) },
    CELDA_VACIA,
  );

/** Eligió el módulo 0 en la lista. Si ya lo está practicando, solo se repite dónde va (caso 317). */
export function volverAlCajetin(estado: EstadoCajetin): PasoCajetin {
  if (!estado.enPausa) {
    return estado.menu === null
      ? repetirPaso(estado)
      : paso(estado, [preguntarSiSale(estado.menu)]);
  }
  return volverAlPaso({ ...estado, enPausa: false }, 'regreso');
}

/** Volvió el dispositivo. Lo que hubiera presionado se olvida: su `chord` puede no llegar nunca. */
export function reconectar(
  anterior: EstadoCajetin,
  motivo: 'desconexion' | 'reinicio',
): PasoCajetin {
  const estado: EstadoCajetin = { ...anterior, menu: null, grupos: GRUPOS_SUELTOS };
  if (estado.enPausa) return asegurarAbajo(estado, motivo, [{ tipo: 'pausa' }]);
  return volverAlPaso(estado, motivo);
}

/** Rehace el paso una sola vez: da la orden que necesite y lo dice cuando la celda confirma. */
function volverAlPaso(estado: EstadoCajetin, motivo: MotivoDeVuelta): PasoCajetin {
  const { momento } = estado;
  if (motivo === 'regreso') {
    const alFinal = regresarAlFinal(estado);
    if (alFinal !== null) return alFinal;
  }
  switch (momento.tipo) {
    case 'conocer':
      return volverAConocer(estado, momento, motivo);
    case 'buscar':
      return volverABuscar(estado, momento, motivo);
    case 'dictado':
      return volverAlDictado(estado, momento, motivo);
    case 'final':
      return volverAlFinal(estado, momento, motivo);
    default: {
      const { estado: mismo, dice } = repetirPaso(estado);
      return asegurarAbajo(mismo, motivo, dice);
    }
  }
}

/** Dice otra vez dónde va, sin mover la celda. Nada que invite a tocar sale antes de su `ack`. */
function repetirPaso(estado: EstadoCajetin): PasoCajetin {
  const { momento, orientacion } = estado;
  switch (momento.tipo) {
    case 'conocer':
      if (estado.celda.estado === 'pendiente') return paso(estado);
      return decirCompleto({ ...estado, momento: { ...momento, completo: true } });
    case 'buscar':
      return repetirAlBuscar(estado, momento);
    case 'dictado':
      return repetirAlDictar(estado, momento);
    case 'final':
      return repetirAlFinal(estado, momento);
    case 'explicacion':
      return paso(estado, [{ tipo: 'explicacion', orientacion }]);
    case 'sonido':
      return paso(estado, [decirElSonido(estado, momento.cual)]);
    default:
      return paso(estado, [{ tipo: momento.tipo }]);
  }
}

/** Queda en el estado que se dice completo: si algo lo quita antes de oírse, se dice igual. */
const decirCompleto = (
  estado: EstadoCajetin & { momento: Extract<EstadoCajetin['momento'], { tipo: 'conocer' }> },
): PasoCajetin => paso(estado, [decirLoConocido(estado, estado.momento)]);

/**
 * Qué hacer en el paso, como está ahora: para decirlo otra vez si algo lo quitó antes de publicarse. Vacío si
 * lo dirá la celda cuando se resuelva: nada que invite a tocar sale antes (caso 462).
 */
export function instruccionDelPaso(estado: EstadoCajetin): readonly MensajeCajetin[] {
  const { momento, menu, enPausa, celda } = estado;
  if (enPausa) return [{ tipo: 'pausa' }];
  if (menu !== null) return [preguntarSiSale(menu)];
  if (momento.tipo !== 'conocer') return repetirPaso(estado).dice;
  return celda.estado === 'pendiente' ? [] : [decirLoConocido(estado, momento)];
}

/**
 * Se publicó `dicho`. Lo que se dice una sola vez (cómo terminó, por qué empezó una vuelta, que la celda no bajó)
 * ya no se repite, y las invitaciones pasan a su forma corta. Con la pregunta de Menú o en pausa no cuenta nada.
 */
export function seOyo(anterior: EstadoCajetin, dicho: readonly MensajeCajetin[]): EstadoCajetin {
  if (anterior.enPausa || anterior.menu !== null) return anterior;
  const seDijo = (tipo: MensajeCajetin['tipo']) => dicho.some((mensaje) => mensaje.tipo === tipo);
  const estado =
    seDijo('noBajo') && faltaAvisarQueNoBajo(anterior) ? conFallaAvisada(anterior) : anterior;
  const { momento } = estado;
  switch (momento.tipo) {
    case 'buscar':
      return seDijo('buscar') ? seOyoLaInvitacion(estado, momento) : estado;
    case 'dictado':
      return seOyoAlDictar(estado, momento, seDijo);
    case 'final':
      return seOyoAlFinal(estado, momento, seDijo);
    default:
      return estado;
  }
}

/** Partes en las que, después de explicar la orientación nueva, se repite qué hacer (caso 462). */
const REPITEN_QUE_HACER: readonly EstadoCajetin['momento']['tipo'][] = [
  'conocer',
  'explicacion',
  'prueba',
  'buscar',
  'descanso',
  'dictado',
];

/** Lo que se tenga presionado se descarta entero. Los aciertos y los errores se conservan (caso 389). */
export function cambiarOrientacion(anterior: EstadoCajetin, orientacion: Orientacion): PasoCajetin {
  if (anterior.orientacion === orientacion) return paso(anterior);
  const estado = { ...anterior, orientacion, grupos: descartarGrupos(anterior.grupos) };
  const cambio: MensajeCajetin = { tipo: 'orientacion', orientacion };
  if (estado.enPausa) return paso(estado);
  if (estado.menu !== null) return paso(estado, [cambio, preguntarSiSale(estado.menu)]);
  if (!REPITEN_QUE_HACER.includes(estado.momento.tipo)) return paso(estado, [cambio]);
  const repetido = repetirPaso(estado);
  return { ...repetido, dice: [cambio, ...repetido.dice] };
}

/**
 * Se apagaron o se activaron los sonidos, o el navegador dejó de poder reproducirlos. Solo se dice algo si
 * se apagan mientras se presentan: el paso no avanza solo (caso 465).
 */
export function cambiarSonidos(anterior: EstadoCajetin, suenan: boolean): PasoCajetin {
  if (anterior.suenan === suenan) return paso(anterior);
  const estado = { ...anterior, suenan };
  const seCalla = estado.enPausa || estado.menu !== null || estado.momento.tipo !== 'sonido';
  return suenan || seCalla ? paso(estado) : repetirPaso(estado);
}

/** Terminó la espera de lectura. Sin una espera en curso no hace nada. */
export function terminarEspera(estado: EstadoCajetin): PasoCajetin {
  const { momento } = estado;
  if (estado.enPausa || estado.menu !== null) return paso(estado);
  if (momento.tipo === 'buscar' && momento.fase === 'aviso') return seguirBuscando(estado, momento);
  if (momento.tipo === 'dictado') return terminarEsperaAlDictar(estado, momento);
  return paso(estado);
}

/** La celda terminó la última orden: confirmó o falló. */
export function resolverCelda(anterior: EstadoCajetin, confirmo: boolean): PasoCajetin {
  if (anterior.celda.estado !== 'pendiente') return paso(anterior);
  const celda = { ...anterior.celda, estado: confirmo ? 'confirmada' : 'fallida' } as const;
  const estado: EstadoCajetin = { ...anterior, celda };
  const { momento } = estado;
  if (estado.enPausa) {
    return paso(estado, confirmo ? [] : [{ tipo: 'noBajo', puedeResponder: false }]);
  }
  // Con la pregunta de Menú puesta no se publica nada ni se reanuda el ejercicio (caso 422).
  if (estado.menu !== null) return paso(estado);
  switch (momento.tipo) {
    case 'conocer':
      return paso(estado, [decirLoConocido(estado, momento)]);
    case 'buscar':
      return resolverAlBuscar(estado, momento);
    case 'dictado':
      return resolverAlDictar(estado, momento);
    // Lo dice la consigna del dictado que siga (casos 369 y 374).
    case 'descanso':
    case 'final':
      return paso(estado);
    default:
      return paso(estado, confirmo ? [] : [{ tipo: 'noBajo', puedeResponder: false }]);
  }
}

/** Lo que se puede ver escrito de lo que está arriba al conocer los puntos, o null (casos 328 y 451). */
export function queSeVeDeLoConocido(estado: EstadoCajetin): MensajeCajetin | null {
  const { momento, celda, enPausa, menu } = estado;
  if (enPausa || menu !== null || momento.tipo !== 'conocer' || celda.estado !== 'confirmada') {
    return null;
  }
  return decirLoConocido(estado, { ...momento, completo: true });
}

/**
 * Qué decir si roza los botones de puntos donde no se usan, o null si no se dice nada. Quien llama lo usa
 * solo si ya no se oye nada: nunca corta una frase (casos 326 y 439).
 */
export function siRozaLosBotones(estado: EstadoCajetin): MensajeCajetin | null {
  const { momento, celda, enPausa, menu } = estado;
  const despues = (queHacer: QueHacer) => ({ tipo: 'botonesDespues', queHacer }) as const;
  if (enPausa) return null;
  if (menu !== null) return preguntarSiSale(menu);
  switch (momento.tipo) {
    case 'entrada':
      return despues('levantar');
    case 'explicacion':
      return despues('probarlos');
    case 'conocer':
      if (celda.estado === 'pendiente') return null;
      return celda.estado === 'fallida'
        ? { tipo: 'noRespondio' }
        : despues(queHacerAlConocer(momento));
    case 'final':
      return queHacerAlFinal(momento);
    default:
      return null;
  }
}

function usoDeLosPuntos(estado: EstadoCajetin): UsoDeLosPuntos {
  const { momento } = estado;
  if (estado.enPausa || estado.menu !== null) return 'nada';
  switch (momento.tipo) {
    case 'prueba':
      return 'probar';
    case 'descanso':
      return 'seguir';
    case 'buscar':
      return usoAlBuscar(estado, momento);
    case 'dictado':
      return usoAlDictar(momento);
    default:
      return 'nada';
  }
}

/** Una pulsación que no es una respuesta y hace que el ejercicio continúe (ADR-0028, regla 3). */
function seguirConUnBoton(estado: EstadoCajetin): PasoCajetin {
  const { momento } = estado;
  if (momento.tipo === 'descanso') return empezarDictado(estado, momento.ultimoBuscado);
  if (momento.tipo === 'buscar') return levantarParaSeguir(estado, momento);
  if (momento.tipo === 'dictado') return volverAIntentar(estado, momento);
  return paso(estado);
}

function aplicarGrupo(
  anterior: EstadoCajetin,
  entrada: EntradaDePuntos,
  uso: UsoDeLosPuntos,
  { grupos, empieza, respuesta }: CambioDeGrupo,
): PasoCajetin {
  let estado: EstadoCajetin = { ...anterior, grupos };
  if (empieza && uso === 'seguir') return seguirConUnBoton(estado);
  if (empieza && estado.momento.tipo === 'buscar') {
    estado = cerrarOfertaAlBuscar(estado, estado.momento);
  }
  const { momento } = estado;
  if (respuesta === null) return paso(estado);
  if (momento.tipo === 'buscar') return responderAlBuscar(estado, momento, respuesta);
  if (momento.tipo === 'dictado') return responderAlDictar(estado, momento, respuesta, entrada);
  return paso(estado);
}

const aPuntos = (estado: EstadoCajetin, entrada: EntradaDePuntos, pulsado: Mascara): Mascara =>
  entrada === 'botones' ? puntosDeBotones(pulsado, estado.orientacion) : pulsado;

/** Cambió lo presionado (`press`, o `onCambio` del teclado). Los botones llegan según su cableado. */
export function presionarPuntos(
  estado: EstadoCajetin,
  entrada: EntradaDePuntos,
  { presionados, acorde }: { presionados: Mascara; acorde: Mascara },
  protegido = false,
): PasoCajetin {
  const uso = protegido ? 'nada' : usoDeLosPuntos(estado);
  const puntos = aPuntos(estado, entrada, presionados | acorde);
  return aplicarGrupo(estado, entrada, uso, presionarGrupo(estado.grupos, entrada, puntos, uso));
}

/** Se soltó todo (`chord`, o el acorde del teclado): se toma la respuesta (ADR-0028). */
export function soltarPuntos(
  estado: EstadoCajetin,
  entrada: EntradaDePuntos,
  acorde: Mascara,
  protegido = false,
): PasoCajetin {
  const uso = protegido ? 'nada' : usoDeLosPuntos(estado);
  const puntos = aPuntos(estado, entrada, acorde);
  return aplicarGrupo(estado, entrada, uso, soltarGrupo(estado.grupos, entrada, puntos, uso));
}
