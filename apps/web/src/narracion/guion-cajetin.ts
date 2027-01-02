/**
 * Guion del módulo 0, «Conocer el cajetín» (RF-44): convierte en frases lo que decide `cajetin.ts`, de
 * `@braille/core`. Los textos son los de los casos aprobados. Las formas que se tocan también son letras,
 * pero nunca se nombran (caso 451).
 */
import {
  PUNTOS,
  mascaraAPuntos,
  type AccionDeControl,
  type EstadoCajetin,
  type Mascara,
  type MensajeCajetin,
  type OfertaCajetin,
  type OpcionDeOferta,
  type Orientacion,
  type Punto,
  type QueHacer,
} from '@braille/core';
import {
  NUMEROS,
  cualesPuntos,
  losPuntos,
  cualesSobran,
  noConfirmoQueBajo,
  orientacionElegida,
} from './guion';

/** Cómo está la celda cuando se dice el mensaje. */
export type CeldaAlDecirlo = EstadoCajetin['celda']['estado'];

/** Varias frases en un solo mensaje. Las vacías no cuentan. */
export const unir = (...frases: readonly string[]) =>
  frases.filter((frase) => frase !== '').join(' ');

/** Los cuatro botones de la página, en el orden en que están (caso 418). */
export const BOTONES_DEL_CAJETIN: readonly { accion: AccionDeControl; nombre: string }[] = [
  { accion: 'repetir', nombre: 'Repetir' },
  { accion: 'siguiente', nombre: 'Siguiente' },
  { accion: 'confirmar', nombre: 'Confirmar' },
  { accion: 'menu', nombre: 'Menú' },
];

type Parte = 'conocer' | 'botones' | 'buscar' | 'dictado' | 'aprobado';
/**
 * Las partes del módulo: al pasar de una a otra se mueve el foco (caso 431). El descanso es de «buscar», y el final,
 * del dictado mientras falte aprobar (P77 y P78).
 */
export function parteDe({ momento, acertados }: EstadoCajetin): Parte {
  switch (momento.tipo) {
    case 'entrada':
    case 'conocer':
      return 'conocer';
    case 'explicacion':
    case 'prueba':
    case 'sonido':
      return 'botones';
    case 'buscar':
    case 'descanso':
      return 'buscar';
    case 'dictado':
      return 'dictado';
    case 'final':
      return acertados.length === PUNTOS.length ? 'aprobado' : 'dictado';
  }
}

/** El área donde se responde está en la página: en los ejercicios, el descanso y la oferta de otra vuelta (433). */
export function hayArea(estado: EstadoCajetin): boolean {
  const { momento, enPausa } = estado;
  if (enPausa || (momento.tipo === 'final' && momento.oferta === null)) return false;
  return ['buscar', 'dictado'].includes(parteDe(estado));
}

const NOMBRE_DE_LA_PARTE: Record<Parte, string> = {
  conocer: 'conocer los puntos',
  botones: 'probar los botones',
  buscar: 'buscar el punto',
  dictado: 'dictado de puntos',
  aprobado: 'aprobado',
};
export const tituloDelCajetin = (estado: EstadoCajetin) =>
  `Módulo 0: ${NOMBRE_DE_LA_PARTE[parteDe(estado)]}`;
/**
 * Al volver desde otro módulo o desde la pausa: con la voz, nadie más lee el encabezado (caso 317, P68). Vacío si
 * lo que sigue ya nombra el módulo: T1 y T29.
 */
export const volvioAlCajetin = (estado: EstadoCajetin) =>
  estado.momento.tipo === 'entrada' || parteDe(estado) === 'aprobado'
    ? ''
    : `Volvió al módulo 0: ${NOMBRE_DE_LA_PARTE[parteDe(estado)]}.`;

const ENTRADA =
  'Módulo 0, Conocer el cajetín. En la página hay cuatro botones: Repetir, Siguiente, Confirmar y Menú. Se llega con Tabulador y se activan con Enter. Para levantar los seis puntos, pulse Confirmar.';
const PRUEBA =
  'Pulse un botón de puntos y oirá su número. Es solo una prueba. Para terminar, pulse Confirmar.';
const PAUSA =
  'Módulo 0 en pausa. Elija un módulo de la lista: se recorre con Tabulador y se elige con Enter.';
const TERMINO_LA_PRUEBA = 'Terminó la prueba.';

const PASAR_A_LOS_BOTONES = 'Para probar los botones, pulse Confirmar.';

const LUGAR: Record<Punto, string> = {
  1: 'arriba, en la columna izquierda',
  2: 'en el medio, en la columna izquierda',
  3: 'abajo, en la columna izquierda',
  4: 'arriba, en la columna derecha',
  5: 'en el medio, en la columna derecha',
  6: 'abajo, en la columna derecha',
};

/** Los seis juntos y las tres formas: qué se pregunta, cómo son y cómo se sigue (casos 447 a 450). */
interface Conjunto {
  pregunta: string;
  comoSeResponde: string;
  descripcion: string;
  comoSeSigue: string;
  /** Lo que presenta la pregunta. */
  antes: string;
}
const DONDE_HAY_PUNTOS_Y_VACIO = '¿Dónde siente puntos y dónde hay un vacío?';
const OTRA_FORMA = {
  antes: 'Otra forma. Toque la celda.',
  pregunta: DONDE_HAY_PUNTOS_Y_VACIO,
  comoSeResponde: 'Siguiente dice cómo es. Confirmar pasa a los botones.',
};
const OTRA_FORMA_O_BOTONES = `Para otra forma, pulse Siguiente. ${PASAR_A_LOS_BOTONES}`;
const CONJUNTOS: Readonly<Partial<Record<Mascara, Conjunto>>> = {
  0b111111: {
    antes: 'La celda es como un cajetín: tóquela toda.',
    pregunta: '¿Dónde siente puntos?',
    comoSeResponde: 'Después, pulse Siguiente.',
    descripcion: 'Son los seis puntos: dos columnas, de tres puntos cada una.',
    comoSeSigue: 'Ahora, uno por uno. Para empezar, pulse Siguiente.',
  },
  0b000111: {
    antes: 'Toque la celda.',
    pregunta: DONDE_HAY_PUNTOS_Y_VACIO,
    comoSeResponde: `Para oír cómo es, pulse Siguiente. ${PASAR_A_LOS_BOTONES}`,
    descripcion: 'La columna izquierda está llena y la derecha está vacía.',
    comoSeSigue: OTRA_FORMA_O_BOTONES,
  },
  0b000101: {
    ...OTRA_FORMA,
    descripcion:
      'En la columna izquierda hay un punto arriba y otro abajo. En el medio hay un vacío. La columna derecha está vacía.',
    comoSeSigue: OTRA_FORMA_O_BOTONES,
  },
  0b101101: {
    ...OTRA_FORMA,
    descripcion: 'Hay dos puntos arriba y dos abajo. En el medio hay un vacío.',
    comoSeSigue: `Fue la última forma. ${PASAR_A_LOS_BOTONES}`,
  },
};

const FORMAS_O_BOTONES = `Es el último. Si quiere tocar tres formas, pulse Siguiente. ${PASAR_A_LOS_BOTONES}`;

/** Del 3 al 5 se dice corto; al repetirlo o al volver a él, completo. */
function presentar(punto: Punto, completo: boolean): string {
  const cual = `${NUMEROS[punto]}: ${LUGAR[punto]}.`;
  const frase =
    completo || punto <= 2 ? `Toque la celda. Este es el punto ${cual}` : `Punto ${cual}`;
  if (punto === 6) return `${frase} ${FORMAS_O_BOTONES}`;
  if (punto === 1) return `${frase} Después, pulse Siguiente.`;
  return completo || punto === 2 ? `${frase} Después, Siguiente.` : frase;
}

const EXPLICACION: Record<Orientacion, string> = {
  pizarra:
    'Ahora, los botones de puntos del dispositivo. Van en espejo, como en la pizarra. La columna izquierda, puntos 1, 2 y 3, se marca con los botones de la derecha. La columna derecha, con los de la izquierda. Para probarlos, pulse Confirmar.',
  directa:
    'Ahora, los botones de puntos del dispositivo. Están en el mismo orden que la celda. Para probarlos, pulse Confirmar.',
};

const SONIDO = {
  acierto: `${TERMINO_LA_PRUEBA} Este sonido dice que acertó. Para oír el otro, pulse Siguiente.`,
  otraVez:
    'Este dice que hay que intentarlo otra vez. Para empezar a buscar puntos, pulse Confirmar.',
};

const QUE_HACER: Record<QueHacer, string> = {
  levantar: 'Para levantar los seis puntos, pulse Confirmar.',
  seguir: 'Para seguir, pulse Siguiente.',
  formasOProbar: `Si quiere tocar tres formas, pulse Siguiente. ${PASAR_A_LOS_BOTONES}`,
  describirOProbar: `Para oír cómo es, pulse Siguiente. ${PASAR_A_LOS_BOTONES}`,
  otraFormaOProbar: OTRA_FORMA_O_BOTONES,
  probar: PASAR_A_LOS_BOTONES,
  probarlos: 'Para probarlos, pulse Confirmar.',
};

// ───────────────────────── buscar el punto ─────────────────────────

const A_BUSCAR = 'Ahora, buscar el punto. Se le dirá si acertó.';
const SE_VA_A_MOVER = 'La celda se va a mover.';
const PULSE_SU_BOTON = 'Toque la celda y pulse el botón de ese punto.';
const OTRA_VEZ = 'Toque otra vez la celda y vuelva a intentarlo.';
const DESCANSO =
  'Terminó de buscar. Si quiere, descanse las manos. Para seguir, pulse cualquier botón de puntos o Confirmar.';
const NO_RESPONDIO = 'La celda no respondió.';

const COMO_SE_ELIGE = 'Siguiente cambia de opción y Confirmar elige.';
/** Nombre del área de práctica, que también se ve (P72). */
export const AREA_DEL_CAJETIN =
  'Área de práctica. F, D y S: puntos 1, 2 y 3. J, K y L: puntos 4, 5 y 6. Espacio repite.';

const opciones = (primera: string, segunda: string) =>
  [`Opción 1 de 2: ${primera}.`, `Opción 2 de 2: ${segunda}.`] as const;
const SEGUIR_O_DEJAR = opciones('seguir intentando', 'dejar este punto para después');
/** Las de los ejercicios y del final (casos 357, 434, 437 y 440): también se ven escritas. */
export const OPCIONES: Record<
  Exclude<OfertaCajetin, 'menu'>,
  readonly [primera: string, segunda: string]
> = {
  buscar: SEGUIR_O_DEJAR,
  dictado: SEGUIR_O_DEJAR,
  repasar: opciones('repasar', 'terminar'),
  otraVuelta: opciones('intentarlo otra vez', 'terminar por ahora'),
  practicar: opciones('practicarlo desde el principio', 'ir al módulo 1'),
};

type Mensaje<T extends MensajeCajetin['tipo']> = Extract<MensajeCajetin, { tipo: T }>;

/** Cuando ya se dijo cuál es, lo dice; si no, no da ninguna pista (caso 454). */
function invitarABuscar({ invitacion, punto, cuantos }: Mensaje<'buscar'>): string {
  if (punto !== null)
    return `El punto levantado es el ${NUMEROS[punto]}. Tóquelo y pulse su botón.`;
  switch (invitacion) {
    case 'primero':
      return `${PULSE_SU_BOTON} Para oírlo otra vez, pulse Repetir.`;
    case 'otro':
      return `Otro punto. ${PULSE_SU_BOTON}`;
    case 'vueltaFinal': {
      const cuales =
        cuantos === 1
          ? 'el punto que costó'
          : `los puntos que costaron: son ${NUMEROS[cuantos ?? 0]}`;
      return `Ahora, otra vez ${cuales}. ${PULSE_SU_BOTON}`;
    }
    case 'repetir':
      return PULSE_SU_BOTON;
  }
}

/**
 * Un error al buscar. `quieta`: la celda tiene el punto arriba, y se puede hablar de lo que está levantado. Si no,
 * el texto sigue siendo cierto mientras la celda se mueve (P73). `invita`: no sigue otra cosa en el mismo mensaje.
 */
function errorAlBuscar(
  { recibida, punto }: Pick<Mensaje<'errorAlBuscar'>, 'recibida' | 'punto'>,
  { quieta, invita }: { quieta: boolean; invita: boolean },
): string {
  const puntos = mascaraAPuntos(recibida);
  const marco = `Marcó ${cualesPuntos(puntos)}.`;
  const unoSolo = puntos.length === 1;
  if (punto !== null) {
    if (!quieta) return `${marco} El que buscamos es el ${NUMEROS[punto]}.`;
    const cual = `${marco} El que está levantado es el ${NUMEROS[punto]}.`;
    return invita ? `${cual} Tóquelo y pulse ${unoSolo ? '' : 'solo '}su botón.` : cual;
  }
  const resultado = unoSolo ? `${marco} No es ese.` : marco;
  if (!quieta || !invita) return resultado;
  return unir(resultado, unoSolo ? '' : 'Pulse un solo botón.', OTRA_VEZ);
}

/** El último error, escrito en la pantalla hasta que se pida otro punto (caso 413 y P76). */
export function resultadoEscrito(
  error: Pick<Mensaje<'errorAlBuscar'>, 'recibida' | 'punto'>,
  celda: CeldaAlDecirlo,
): string {
  const { recibida, punto } = error;
  if (punto === null) return errorAlBuscar(error, { quieta: celda === 'confirmada', invita: true });
  const puntos = mascaraAPuntos(recibida);
  const sobran = puntos.length === 1 ? [] : puntos.filter((marcado) => marcado !== punto);
  return unir(errorAlBuscar(error, { quieta: false, invita: false }), cualesSobran(sobran));
}

function ofrecer({ oferta, opcion }: Mensaje<'opcion'>, celda: CeldaAlDecirlo): string {
  switch (oferta) {
    case 'menu':
      return opcion === 1
        ? `¿Quiere salir del módulo 0? Opción 1 de 2: seguir practicando. ${COMO_SE_ELIGE}`
        : 'Opción 2 de 2: salir.';
    case 'buscar':
    case 'dictado':
    case 'repasar':
    case 'otraVuelta':
    case 'practicar': {
      const [primera, segunda] = OPCIONES[oferta];
      if (opcion === 2) return segunda;
      return unir(primera, conUnBoton(oferta, celda), COMO_SE_ELIGE);
    }
  }
}

/** Qué hace un botón de puntos con la oferta puesta. Mientras la celda se mueve todavía no cuenta (P73). */
function conUnBoton(oferta: OfertaCajetin, celda: CeldaAlDecirlo): string {
  if (oferta === 'dictado')
    return 'Un botón de puntos solo baja la celda para volver a intentarlo.';
  return oferta === 'buscar' && celda !== 'pendiente'
    ? 'También puede pulsar un botón de puntos.'
    : '';
}

// ───────────────────────── dictado y final ─────────────────────────

const A_DICTAR = 'Ahora oirá un punto y pulsará su botón.';
const PARA_OTRO_INTENTO = 'Para intentarlo otra vez, presione cualquier botón de puntos y espere.';
const AL_MODULO_1 = 'Para ir al módulo 1, pulse Confirmar.';

const marcoAlDictar = (recibida: Mascara) => `Marcó ${cualesPuntos(mascaraAPuntos(recibida))}.`;

/** El error del dictado, escrito en la pantalla hasta que empieza el nuevo intento (caso 414 y P79). */
export function resultadoEscritoAlDictar({
  recibida,
  punto,
}: Pick<Mensaje<'errorAlDictar'>, 'recibida' | 'punto'>): string {
  const puntos = mascaraAPuntos(recibida);
  const sobran = puntos.length === 1 ? [] : puntos.filter((marcado) => marcado !== punto);
  const buscamos = `El que buscamos es el ${NUMEROS[punto]}: ${LUGAR[punto]}.`;
  return unir(marcoAlDictar(recibida), buscamos, cualesSobran(sobran));
}

const marque = (punto: Punto) => `Marque el punto ${NUMEROS[punto]}.`;

/** El punto que se pide, mientras se responde: sin su lugar ni su patrón (caso 384). */
export const consignaEscrita = ({ momento, menu, enPausa }: EstadoCajetin): string | null =>
  menu === null && !enPausa && momento.tipo === 'dictado' && momento.fase === 'responder'
    ? marque(momento.cola[0]!)
    : null;

/** La oferta que se ve escrita ahora, y cuál es la opción puesta: ninguna en pausa ni con la pregunta de Menú. */
export function opcionesEscritas({
  momento,
  menu,
  enPausa,
}: EstadoCajetin): { textos: readonly string[]; actual: OpcionDeOferta } | null {
  if (menu !== null || enPausa) return null;
  switch (momento.tipo) {
    case 'buscar':
      // Ya elegida la de seguir, falta que la celda responda: no se ofrece otra vez.
      return momento.oferta === null || momento.siguiendo
        ? null
        : { textos: OPCIONES.buscar, actual: momento.oferta };
    case 'dictado':
      return momento.oferta === null || momento.fase !== 'comparar'
        ? null
        : { textos: OPCIONES.dictado, actual: momento.oferta };
    case 'final':
      return (
        momento.oferta && { textos: OPCIONES[momento.oferta.cual], actual: momento.oferta.opcion }
      );
    default:
      return null;
  }
}

/** Lo que se dice en un solo mensaje, con sus marcas para el aviso escrito (RF-35). */
export interface MensajeArmado {
  readonly texto: string;
  /** Dice cuál es el punto: se borra al pedir otro. */
  readonly daLaRespuesta: boolean;
  /** Habla de lo que está arriba, o invita a tocarlo: se borra cuando la celda se va a mover. */
  readonly sobreLaCelda: boolean;
}

/** Arma un mensaje con todo lo que toca decir. El texto de cada parte depende de la que sigue y de la celda. */
export function decirDelCajetin(
  mensajes: readonly MensajeCajetin[],
  celda: CeldaAlDecirlo,
): MensajeArmado {
  const sigue = (i: number) => mensajes[i + 1];
  const trasUnAcierto = (i: number) => mensajes[i - 1]?.tipo === 'aciertoAlDictar';
  const quietaTras = (i: number) => celda === 'confirmada' && !preguntaSiSale(sigue(i));
  return {
    texto: unir(
      ...mensajes.map((mensaje, i) =>
        frase(mensaje, sigue(i), {
          celda,
          quieta: quietaTras(i),
          trasUnAcierto: trasUnAcierto(i),
        }),
      ),
    ),
    daLaRespuesta: mensajes.some(
      (mensaje) =>
        mensaje.tipo === 'aciertoAlBuscar' ||
        mensaje.tipo === 'dejado' ||
        ((mensaje.tipo === 'buscar' || mensaje.tipo === 'errorAlBuscar') && mensaje.punto !== null),
    ),
    sobreLaCelda: mensajes.some(
      (mensaje, i) =>
        SOBRE_LA_CELDA.has(mensaje.tipo) || (mensaje.tipo === 'errorAlBuscar' && quietaTras(i)),
    ),
  };
}

const SOBRE_LA_CELDA: ReadonlySet<MensajeCajetin['tipo']> = new Set([
  'presentar',
  'preguntar',
  'describir',
  'buscar',
  'comparar',
  'noPudoMostrar',
]);
/** Con la pregunta de Menú puesta no se invita a tocar: la práctica está detenida. */
const preguntaSiSale = (mensaje: MensajeCajetin | undefined) =>
  mensaje?.tipo === 'opcion' && mensaje.oferta === 'menu';

function frase(
  mensaje: MensajeCajetin,
  sigue: MensajeCajetin | undefined,
  {
    celda,
    quieta,
    trasUnAcierto,
  }: { celda: CeldaAlDecirlo; quieta: boolean; trasUnAcierto: boolean },
): string {
  switch (mensaje.tipo) {
    case 'entrada':
      return ENTRADA;
    case 'preguntar': {
      const { antes, pregunta, comoSeResponde } = CONJUNTOS[mensaje.puntos]!;
      return `${antes} ${pregunta} ${comoSeResponde}`;
    }
    case 'describir': {
      const { descripcion, comoSeSigue } = CONJUNTOS[mensaje.puntos]!;
      return `${descripcion} ${comoSeSigue}`;
    }
    case 'presentar':
      return presentar(mensaje.punto, mensaje.completo);
    case 'explicacion':
      return EXPLICACION[mensaje.orientacion];
    case 'orientacion':
      return orientacionElegida(mensaje.orientacion);
    case 'prueba':
      return PRUEBA;
    case 'sonido':
      return SONIDO[mensaje.cual];
    case 'seguirSinSonidos':
      return 'Para continuar, pulse Confirmar.';
    case 'avisoDeBuscar':
      return unir(mensaje.trasLaPrueba ? TERMINO_LA_PRUEBA : '', A_BUSCAR, SE_VA_A_MOVER);
    case 'buscar':
      return invitarABuscar(mensaje);
    case 'aciertoAlBuscar':
      return `Correcto, es el punto ${NUMEROS[mensaje.punto]}. ${SE_VA_A_MOVER}`;
    case 'errorAlBuscar':
      return errorAlBuscar(mensaje, { quieta, invita: sigue === undefined });
    case 'dejado':
      return `El punto ${NUMEROS[mensaje.punto]} queda para después. ${SE_VA_A_MOVER}`;
    case 'descanso':
      return DESCANSO;
    case 'opcion':
      return ofrecer(mensaje, celda);
    case 'pausa':
      return PAUSA;
    case 'noHayMas':
      return 'Aquí no hay más opciones. Pulse Repetir para oír la instrucción.';
    case 'botonesDespues':
      return `Los botones de puntos se usan después. ${QUE_HACER[mensaje.queHacer]}`;
    case 'noRespondio':
      // Con una oferta, Repetir la relee: quien lo intenta otra vez es la opción 1 (caso 461).
      return sigue === undefined
        ? `${NO_RESPONDIO} Pulse Repetir para intentarlo otra vez.`
        : NO_RESPONDIO;
    case 'noBajo':
      return unir(noConfirmoQueBajo(false), mensaje.puedeResponder ? 'Puede responder igual.' : '');
    case 'explicacionDelDictado':
      return mensaje.orientacion === 'pizarra'
        ? `${A_DICTAR} Recuerde: los botones del dispositivo van en espejo.`
        : A_DICTAR;
    case 'dictar':
      return trasUnAcierto
        ? `Ahora marque el punto ${NUMEROS[mensaje.punto]}.`
        : marque(mensaje.punto);
    case 'aciertoAlDictar':
      return `Correcto, es el punto ${NUMEROS[mensaje.punto]}.`;
    case 'errorAlDictar': {
      const solo = mascaraAPuntos(mensaje.recibida).length === 1 ? '' : 'solo ';
      return `${marcoAlDictar(mensaje.recibida)} El que buscamos es ${solo}el ${NUMEROS[mensaje.punto]}.`;
    }
    case 'dejadoAlDictar':
      return `El punto ${NUMEROS[mensaje.punto]} queda para después.`;
    case 'comparar':
      return unir(
        'Toque la celda y compare.',
        mensaje.enEspejo ? 'En los botones va en espejo.' : '',
        sigue === undefined ? PARA_OTRO_INTENTO : '',
      );
    case 'noPudoMostrar':
      return unir(
        `La celda no pudo mostrar el punto ${NUMEROS[mensaje.punto]}.`,
        sigue === undefined ? PARA_OTRO_INTENTO : '',
      );
    case 'faltan':
      return `Para aprobar falta marcar ${losPuntos(mensaje.puntos)}.`;
    case 'porRepasar':
      return `Puede repasar ${losPuntos(mensaje.puntos)}.`;
    case 'aprobado':
      return 'Módulo 0 aprobado. Ya conoce el cajetín.';
    case 'yaAprobado':
      return 'Módulo 0, Conocer el cajetín. Ya está aprobado.';
    case 'repasoTerminado':
      return 'Terminó el repaso.';
    case 'terminado':
      return mensaje.faltan.length === 0
        ? 'Terminó el módulo 0.'
        : `Falta marcar ${losPuntos(mensaje.faltan)} para aprobar.`;
    case 'irAlModulo1':
      return AL_MODULO_1;
  }
}

/** Lo que se ve escrito de lo que está arriba (casos 328 y 451), o null si no hay nada que mostrar. */
export function verDelCajetin(mensaje: MensajeCajetin | null): string | null {
  switch (mensaje?.tipo) {
    case 'preguntar':
      return CONJUNTOS[mensaje.puntos]!.pregunta;
    case 'describir':
      return CONJUNTOS[mensaje.puntos]!.descripcion;
    case 'presentar':
      return `Punto ${mensaje.punto}: ${LUGAR[mensaje.punto]}.`;
    default:
      return null;
  }
}
