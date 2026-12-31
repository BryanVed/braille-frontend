/**
 * Guion del módulo 0, «Conocer el cajetín» (RF-44): convierte en frases lo que decide `cajetin.ts`, de
 * `@braille/core`. Los textos son los de los casos aprobados. Las formas que se tocan también son letras,
 * pero nunca se nombran (caso 451).
 */
import type {
  AccionDeControl,
  EstadoCajetin,
  Mascara,
  MensajeCajetin,
  Orientacion,
  Punto,
  QueHacer,
} from '@braille/core';
import { NUMEROS, noConfirmoQueBajo, orientacionElegida } from './guion';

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

/** Las partes del módulo: al pasar de una a otra, el foco va al encabezado (caso 431). */
export const parteDe = ({ momento }: EstadoCajetin): 'conocer' | 'botones' =>
  momento.tipo === 'entrada' || momento.tipo === 'conocer' ? 'conocer' : 'botones';
const NOMBRE_DE_LA_PARTE = { conocer: 'conocer los puntos', botones: 'probar los botones' };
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
export const TERMINO_LA_PRUEBA = 'Terminó la prueba.';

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

/** Lo que se dice. Los mensajes de los ejercicios y del final llegan con ellos. */
export function decirDelCajetin(mensaje: MensajeCajetin): string {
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
    case 'opcion':
      return mensaje.opcion === 1
        ? '¿Quiere salir del módulo 0? Opción 1 de 2: seguir practicando. Siguiente cambia de opción y Confirmar elige.'
        : 'Opción 2 de 2: salir.';
    case 'pausa':
      return PAUSA;
    case 'noHayMas':
      return 'Aquí no hay más opciones. Pulse Repetir para oír la instrucción.';
    case 'botonesDespues':
      return `Los botones de puntos se usan después. ${QUE_HACER[mensaje.queHacer]}`;
    case 'noRespondio':
      return 'La celda no respondió. Pulse Repetir para intentarlo otra vez.';
    case 'noBajo':
      return noConfirmoQueBajo(false);
    default:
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
