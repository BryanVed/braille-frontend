/**
 * Guion del módulo 0, «Conocer el cajetín» (RF-44): convierte en frases lo que decide `cajetin.ts`, de
 * `@braille/core`. Los textos son los de los casos aprobados. Las formas que se tocan también son letras,
 * pero nunca se nombran (caso 451).
 */
import {
  mascaraAPuntos,
  type AccionDeControl,
  type EstadoCajetin,
  type Mascara,
  type MensajeCajetin,
  type Orientacion,
  type Punto,
  type QueHacer,
} from '@braille/core';
import {
  NUMEROS,
  cualesPuntos,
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

type Parte = 'conocer' | 'botones' | 'buscar';
/** Las partes del módulo: al pasar de una a otra se mueve el foco (caso 431). El descanso es de «buscar». */
export function parteDe({ momento }: EstadoCajetin): Parte {
  switch (momento.tipo) {
    case 'entrada':
    case 'conocer':
      return 'conocer';
    case 'explicacion':
    case 'prueba':
    case 'sonido':
      return 'botones';
    // El dictado y el final todavía no se construyen: antes se vuelve al principio (P74).
    default:
      return 'buscar';
  }
}
const NOMBRE_DE_LA_PARTE: Record<Parte, string> = {
  conocer: 'conocer los puntos',
  botones: 'probar los botones',
  buscar: 'buscar el punto',
};
export const tituloDelCajetin = (estado: EstadoCajetin) =>
  `Módulo 0: ${NOMBRE_DE_LA_PARTE[parteDe(estado)]}`;
/** Al volver desde otro módulo o desde la pausa: con la voz, nadie más lee el encabezado (caso 317, P68). */
export const volvioAlCajetin = (estado: EstadoCajetin) =>
  `Volvió al módulo 0: ${NOMBRE_DE_LA_PARTE[parteDe(estado)]}.`;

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

/** Seguir intentando o dejar el punto (casos 357 y 434): también se ven escritas. */
export const OPCIONES_AL_BUSCAR = [
  'Opción 1 de 2: seguir intentando.',
  'Opción 2 de 2: dejar este punto para después.',
] as const;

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
      if (opcion === 2) return OPCIONES_AL_BUSCAR[1];
      // Mientras la celda se mueve, un botón de puntos todavía no cuenta (P73).
      return unir(
        OPCIONES_AL_BUSCAR[0],
        celda === 'pendiente' ? '' : 'También puede pulsar un botón de puntos.',
        COMO_SE_ELIGE,
      );
    // Llegan con el dictado y el final.
    case 'dictado':
    case 'repasar':
    case 'otraVuelta':
    case 'practicar':
      return '';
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
  const quietaTras = (i: number) => celda === 'confirmada' && !preguntaSiSale(sigue(i));
  return {
    texto: unir(
      ...mensajes.map((mensaje, i) => frase(mensaje, sigue(i), { celda, quieta: quietaTras(i) })),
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
]);
/** Con la pregunta de Menú puesta no se invita a tocar: la práctica está detenida. */
const preguntaSiSale = (mensaje: MensajeCajetin | undefined) =>
  mensaje?.tipo === 'opcion' && mensaje.oferta === 'menu';

function frase(
  mensaje: MensajeCajetin,
  sigue: MensajeCajetin | undefined,
  { celda, quieta }: { celda: CeldaAlDecirlo; quieta: boolean },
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
      return noConfirmoQueBajo(false);
    // Los del dictado y del final, que todavía no se construyen. Van nombrados para que TypeScript obligue a
    // escribir el texto de uno nuevo.
    case 'aciertoAlDictar':
    case 'errorAlDictar':
    case 'dejadoAlDictar':
    case 'explicacionDelDictado':
    case 'dictar':
    case 'comparar':
    case 'noPudoMostrar':
    case 'faltan':
    case 'porRepasar':
    case 'aprobado':
    case 'yaAprobado':
    case 'repasoTerminado':
    case 'terminado':
    case 'irAlModulo1':
      return '';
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
