// Ayudas de las pruebas del módulo 0, «Conocer el cajetín» (RF-44). Los textos están copiados de los casos
// aprobados, no del guion: así una prueba no se comprueba con lo mismo que revisa.
import { act, fireEvent, screen, within } from '@testing-library/react';
import { vi } from 'vitest';
import type { FirmwareFalso } from '@braille/device/pruebas';
import { AudioFalso, instalarAudio } from './audio-falso';
import { adelantar, registrarCadaAnuncio, type Usuario } from './ayudas';
import { cambiarOpciones, ordenes, pasar, pulsar } from './ayudas-escritura';
import { boton, montar } from './ayudas-modulo';
import { SintesisFalsa, instalarSintesis } from './sintesis-falsa';

export const T1 =
  'Módulo 0, Conocer el cajetín. En la página hay cuatro botones: Repetir, Siguiente, Confirmar y Menú. Se llega con Tabulador y se activan con Enter. Para levantar los seis puntos, pulse Confirmar.';
export const T36 =
  'La celda es como un cajetín: tóquela toda. ¿Dónde siente puntos? Después, pulse Siguiente.';
export const T37 =
  'Son los seis puntos: dos columnas, de tres puntos cada una. Ahora, uno por uno. Para empezar, pulse Siguiente.';
export const T2 =
  'Toque la celda. Este es el punto uno: arriba, en la columna izquierda. Después, pulse Siguiente.';
/** T3, para los puntos 2 a 5. */
export const PUNTO_2 =
  'Toque la celda. Este es el punto dos: en el medio, en la columna izquierda. Después, Siguiente.';
export const PUNTO_3 = 'Punto tres: abajo, en la columna izquierda.';
export const PUNTO_4 = 'Punto cuatro: arriba, en la columna derecha.';
export const PUNTO_5 = 'Punto cinco: en el medio, en la columna derecha.';
export const PUNTO_3_COMPLETO =
  'Toque la celda. Este es el punto tres: abajo, en la columna izquierda. Después, Siguiente.';
const CAMINOS_DEL_6 =
  'Es el último. Si quiere tocar tres formas, pulse Siguiente. Para probar los botones, pulse Confirmar.';
export const T4 = `Punto seis: abajo, en la columna derecha. ${CAMINOS_DEL_6}`;
export const T4_COMPLETO = `Toque la celda. Este es el punto seis: abajo, en la columna derecha. ${CAMINOS_DEL_6}`;
export const T38 =
  'Toque la celda. ¿Dónde siente puntos y dónde hay un vacío? Para oír cómo es, pulse Siguiente. Para probar los botones, pulse Confirmar.';
export const T40 =
  'Otra forma. Toque la celda. ¿Dónde siente puntos y dónde hay un vacío? Siguiente dice cómo es. Confirmar pasa a los botones.';
const OTRA_FORMA_O_PROBAR =
  'Para otra forma, pulse Siguiente. Para probar los botones, pulse Confirmar.';
/** T39, por los puntos de cada forma. */
export const FORMA_123 = `La columna izquierda está llena y la derecha está vacía. ${OTRA_FORMA_O_PROBAR}`;
export const FORMA_13 = `En la columna izquierda hay un punto arriba y otro abajo. En el medio hay un vacío. La columna derecha está vacía. ${OTRA_FORMA_O_PROBAR}`;
export const FORMA_1346 =
  'Hay dos puntos arriba y dos abajo. En el medio hay un vacío. Fue la última forma. Para probar los botones, pulse Confirmar.';
export const T5 =
  'Ahora, los botones de puntos del dispositivo. Van en espejo, como en la pizarra. La columna izquierda, puntos 1, 2 y 3, se marca con los botones de la derecha. La columna derecha, con los de la izquierda. Para probarlos, pulse Confirmar.';
export const T6 =
  'Ahora, los botones de puntos del dispositivo. Están en el mismo orden que la celda. Para probarlos, pulse Confirmar.';
export const T7 =
  'Pulse un botón de puntos y oirá su número. Es solo una prueba. Para terminar, pulse Confirmar.';
export const T8 =
  'Terminó la prueba. Este sonido dice que acertó. Para oír el otro, pulse Siguiente.';
export const T9 =
  'Este dice que hay que intentarlo otra vez. Para empezar a buscar puntos, pulse Confirmar.';
export const T31 =
  '¿Quiere salir del módulo 0? Opción 1 de 2: seguir practicando. Siguiente cambia de opción y Confirmar elige.';
export const T31_SALIR = 'Opción 2 de 2: salir.';
export const T32 =
  'Módulo 0 en pausa. Elija un módulo de la lista: se recorre con Tabulador y se elige con Enter.';
export const T33 = 'Aquí no hay más opciones. Pulse Repetir para oír la instrucción.';
/** T34, con lo que hay que hacer en cada paso. */
export const t34 = (queHacer: string) => `Los botones de puntos se usan después. ${queHacer}`;
export const NO_RESPONDIO = 'La celda no respondió. Pulse Repetir para intentarlo otra vez.';
export const NO_BAJO = 'La celda no confirmó que bajó.';
export const T10A = 'Ahora, buscar el punto. Se le dirá si acertó. La celda se va a mover.';
/** T10a, si se omitieron los sonidos. */
export const T10A_TRAS_LA_PRUEBA = `Terminó la prueba. ${T10A}`;
export const T10B =
  'Toque la celda y pulse el botón de ese punto. Para oírlo otra vez, pulse Repetir.';
/** P71: T10b cuando ya se alcanzó a oír. */
export const T10B_CORTO = 'Toque la celda y pulse el botón de ese punto.';
/** P72: el nombre del área de práctica, que también se ve. */
export const AREA =
  'Área de práctica. F, D y S: puntos 1, 2 y 3. J, K y L: puntos 4, 5 y 6. Espacio repite.';
export const T12 = 'Otro punto. Toque la celda y pulse el botón de ese punto.';
const PUNTO_ES = ['', 'uno', 'dos', 'tres', 'cuatro', 'cinco', 'seis'];
/** T11, tras acertar. */
export const t11 = (punto: number) =>
  `Correcto, es el punto ${PUNTO_ES[punto]}. La celda se va a mover.`;
/** T42: el primer error, con un botón. */
export const t42 = (marcado: number) =>
  `Marcó el punto ${PUNTO_ES[marcado]}. No es ese. Toque otra vez la celda y vuelva a intentarlo.`;
/** T13: desde el segundo error seguido, con un botón. */
export const t13 = (marcado: number, levantado: number) =>
  `Marcó el punto ${PUNTO_ES[marcado]}. El que está levantado es el ${PUNTO_ES[levantado]}. Tóquelo y pulse su botón.`;
/** Cuando ya se dijo cuál es, lo que se dice al repetir o al elegir seguir. */
export const seDijo = (punto: number) =>
  `El punto levantado es el ${PUNTO_ES[punto]}. Tóquelo y pulse su botón.`;
const COMO_SE_ELIGE = 'Siguiente cambia de opción y Confirmar elige.';
/** T16: las dos opciones tras tres errores seguidos. */
export const T16 = `Opción 1 de 2: seguir intentando. También puede pulsar un botón de puntos. ${COMO_SE_ELIGE}`;
/** P73: con la celda en camino, un botón de puntos todavía no cuenta. */
export const T16_EN_CAMINO = `Opción 1 de 2: seguir intentando. ${COMO_SE_ELIGE}`;
export const T16_DEJAR = 'Opción 2 de 2: dejar este punto para después.';
/** T17, tras dejar un punto. */
export const t17 = (punto: number) =>
  `El punto ${PUNTO_ES[punto]} queda para después. La celda se va a mover.`;
/** T15, con un solo punto fallado o dejado. */
export const T15_UNO =
  'Ahora, otra vez el punto que costó. Toque la celda y pulse el botón de ese punto.';
export const T41 =
  'Terminó de buscar. Si quiere, descanse las manos. Para seguir, pulse cualquier botón de puntos o Confirmar.';
/** T18 y T19: la explicación del dictado, en pizarra y en directa. */
export const T18 =
  'Ahora oirá un punto y pulsará su botón. Recuerde: los botones del dispositivo van en espejo.';
export const T19 = 'Ahora oirá un punto y pulsará su botón.';
/** T23: la consigna del dictado. */
export const t23 = (punto: number) => `Marque el punto ${PUNTO_ES[punto]}.`;
/** T20: acertó, y sigue otro punto. */
export const t20 = (punto: number, siguiente: number) =>
  `${correcto(punto)} Ahora marque el punto ${PUNTO_ES[siguiente]}.`;
/** Con lo que empieza el último acierto de una vuelta. */
export const correcto = (punto: number) => `Correcto, es el punto ${PUNTO_ES[punto]}.`;
/** T21: el error en el dictado, con un botón. */
export const t21 = (marcado: number, pedido: number) =>
  `Marcó el punto ${PUNTO_ES[marcado]}. El que buscamos es el ${PUNTO_ES[pedido]}.`;
/** Casos 369 y 374: va delante de la consigna, en el mismo mensaje. */
export const PUEDE_RESPONDER = `${NO_BAJO} Puede responder igual.`;
/** T22, sin decir cómo intentarlo otra vez: respondió con los botones en pizarra, o de otra forma. */
export const COMPARE = 'Toque la celda y compare. En los botones va en espejo.';
export const COMPARE_SIN_ESPEJO = 'Toque la celda y compare.';
/** Caso 375: en lugar de T22. */
export const noPudoMostrar = (punto: number) =>
  `La celda no pudo mostrar el punto ${PUNTO_ES[punto]}.`;
/** T16, en el dictado. */
export const T16_AL_DICTAR = `Opción 1 de 2: seguir intentando. Un botón de puntos solo baja la celda para volver a intentarlo. ${COMO_SE_ELIGE}`;
/** T17, en el dictado: la celda baja enseguida, y no se avisa. */
export const t17AlDictar = (punto: number) => `El punto ${PUNTO_ES[punto]} queda para después.`;
export const ENTRADA_AL_1 = 'Módulo 1, Serie 1: de la a a la jota. Faltan 10 letras por presentar.';

export type AccionDeLaPagina = 'Repetir' | 'Siguiente' | 'Confirmar' | 'Menú';
export const CUATRO: readonly AccionDeLaPagina[] = ['Repetir', 'Siguiente', 'Confirmar', 'Menú'];

export const seccion = () => screen.getByRole('region', { name: /^Módulo 0: / });
export const encabezado = () => within(seccion()).getByRole('heading', { level: 2 });
export const cuatroBotones = () =>
  screen
    .queryAllByRole('button')
    .map((b) => b.textContent)
    .filter((nombre) => CUATRO.includes(nombre as AccionDeLaPagina));

/** Usa los botones de la página uno tras otro, y deja que la celda y el aviso terminen. */
export async function usar(usuario: Usuario, ...acciones: AccionDeLaPagina[]) {
  for (const accion of acciones) {
    await usuario.click(boton(accion));
    await pasar(400);
  }
}

/**
 * Lo mismo, sin esperar más que a que empiece a oírse lo que cada uno dice: con Menú, lo que no salió no se elige (caso
 * 421). Cabe antes de que venza la orden que espera la celda.
 */
export async function usarOyendo(usuario: Usuario, ...acciones: AccionDeLaPagina[]) {
  for (const accion of acciones) {
    await usuario.click(boton(accion));
    await pasar(100);
  }
}

/** Los botones que hay que usar desde la entrada hasta cada paso. */
export const HASTA = {
  entrada: [],
  'los seis': ['Confirmar'],
  'los seis, descritos': ['Confirmar', 'Siguiente'],
  'punto 1': ['Confirmar', 'Siguiente', 'Siguiente'],
  'punto 3': ['Confirmar', ...Array<AccionDeLaPagina>(4).fill('Siguiente')],
  'punto 6': ['Confirmar', ...Array<AccionDeLaPagina>(7).fill('Siguiente')],
  'primera forma': ['Confirmar', ...Array<AccionDeLaPagina>(8).fill('Siguiente')],
  'última forma': ['Confirmar', ...Array<AccionDeLaPagina>(12).fill('Siguiente')],
  'última forma, descrita': ['Confirmar', ...Array<AccionDeLaPagina>(13).fill('Siguiente')],
  explicación: ['Confirmar', ...Array<AccionDeLaPagina>(7).fill('Siguiente'), 'Confirmar'],
  prueba: ['Confirmar', ...Array<AccionDeLaPagina>(7).fill('Siguiente'), 'Confirmar', 'Confirmar'],
  'primer sonido': [
    'Confirmar',
    ...Array<AccionDeLaPagina>(7).fill('Siguiente'),
    ...Array<AccionDeLaPagina>(3).fill('Confirmar'),
  ],
  'segundo sonido': [
    'Confirmar',
    ...Array<AccionDeLaPagina>(7).fill('Siguiente'),
    ...Array<AccionDeLaPagina>(3).fill('Confirmar'),
    'Siguiente',
  ],
  /** T10a: al usar los botones empieza la espera de lectura, que sigue corriendo. */
  'aviso de buscar': [
    'Confirmar',
    ...Array<AccionDeLaPagina>(7).fill('Siguiente'),
    ...Array<AccionDeLaPagina>(3).fill('Confirmar'),
    'Siguiente',
    'Confirmar',
  ],
} satisfies Record<string, readonly AccionDeLaPagina[]>;
export type PasoDelCajetin = keyof typeof HASTA;

/** Los pasos de los sonidos, y los que siguen, necesitan un navegador con audio. */
const conAudio = (paso: PasoDelCajetin) => /sonido|buscar/.test(paso);

/**
 * Lo que dura la espera de lectura con el lector: 70 ms por letra y mínimo 700. Va escrito aquí, no tomado del
 * narrador.
 */
export const loQueTardaEnLeerse = (texto: string) => Math.max(700, 70 * texto.length);

/** Los seis puntos salen en el orden 2, 3, 4, 5, 6 y 1: con el azar fijo, el 1 al 6 se corrige (caso 346). */
export const conElOrdenFijo = () => vi.spyOn(Math, 'random').mockReturnValue(0.5);

type Montar = Parameters<typeof montar>[0];
type Extra = { audio?: boolean; conHerramientas?: boolean };

/**
 * Con el lector de pantalla, en ese paso del módulo 0. Los avisos, también los números, y las órdenes a la
 * celda se cuentan desde aquí.
 */
export async function enElCajetin(
  paso: PasoDelCajetin = 'entrada',
  opciones: Parameters<typeof montar>[0] = {},
  { audio = conAudio(paso), conHerramientas = false } = {},
) {
  const sonido = audio ? instalarAudio() : new AudioFalso();
  const todo = await montar(opciones, conHerramientas);
  await todo.usuario.click(boton(/^Módulo 0/));
  await pasar(400);
  await usar(todo.usuario, ...HASTA[paso]);
  await pasar(1_000);
  todo.falso.recibidos.length = 0;
  sonido.notas.length = 0;
  return {
    ...todo,
    audio: sonido,
    anuncios: registrarCadaAnuncio(screen.getByRole('status'), true),
  };
}

/** Lo mismo con la voz del sitio: cada frase termina sola hasta aquí; desde aquí, cuando se ordena. */
export async function enElCajetinConVoz(...argumentos: Parameters<typeof enElCajetin>) {
  localStorage.setItem('braille.narracion', 'voz');
  const sintesis = instalarSintesis(new SintesisFalsa());
  sintesis.terminaSola = true;
  const todo = await enElCajetin(...argumentos);
  sintesis.terminaSola = false;
  sintesis.numerosAparte = false;
  sintesis.dichas.length = 0;
  sintesis.pedidas.length = 0;
  return { ...todo, sintesis };
}

/** Usa un botón sin que pase el tiempo: para llegar antes de que salga un mensaje, aunque el equipo esté cargado. */
export function usarEnseguida(control: HTMLElement) {
  act(() => control.focus());
  fireEvent.click(control);
}

/** Con el lector de pantalla, esperando la respuesta del primer punto, que es el 2: ver `conElOrdenFijo`. */
export async function enElPrimerPunto(...[opciones, extra]: [Montar?, Extra?]) {
  const todo = await enElCajetin('aviso de buscar', opciones, extra);
  await pasar(loQueTardaEnLeerse(T10A));
  return empezarAContar(todo);
}

/** Lo mismo con la voz del sitio. */
export async function enElPrimerPuntoConVoz(...[opciones, extra]: [Montar?, Extra?]) {
  const todo = await enElCajetinConVoz('aviso de buscar', opciones, extra);
  todo.sintesis.dichas.length = 0;
  return empezarAContar(todo);
}

function empezarAContar<T extends Awaited<ReturnType<typeof enElCajetin>>>(todo: T): T {
  todo.falso.recibidos.length = 0;
  todo.anuncios.length = 0;
  todo.audio.notas.length = 0;
  return todo;
}

/** Pulsa el 5, que no es el que está levantado, hasta que se ofrece dejar el punto. */
export async function fallarHastaLaOferta(falso: FirmwareFalso) {
  for (let i = 0; i < 3; i += 1) {
    await pulsar(falso, 5);
    await pasar(450);
  }
}

/** Acierta y espera a que la celda levante el siguiente. */
export async function acertar(falso: FirmwareFalso, punto: number) {
  await pulsar(falso, punto);
  await pasar(300 + loQueTardaEnLeerse(t11(punto)) + 300);
}

/** Con el lector, en el descanso: acertó los seis, en el orden de `conElOrdenFijo`. */
export async function enElDescanso(...[opciones, extra]: [Montar?, Extra?]) {
  const todo = await enElPrimerPunto(opciones, extra);
  for (const punto of [2, 3, 4, 5, 6, 1]) await acertar(todo.falso, punto);
  return empezarAContar(todo);
}

export const area = () => screen.getByRole('application');
export const region = () => screen.getByRole('status').textContent;

/** Con el azar fijo, el dictado sale en este orden: ver `conElOrdenFijo`. */
export const ORDEN_DEL_DICTADO = [3, 4, 5, 6, 1, 2];

/** Acierta esos puntos al buscar, o los seis, y deja pasar cada aviso. De salto en salto: no mira nada. */
export async function buscar(falso: FirmwareFalso, puntos = [2, 3, 4, 5, 6, 1]) {
  for (const punto of puntos) {
    await pulsar(falso, punto);
    await pasarDeUnaVez(700, loQueTardaEnLeerse(t11(punto)) + 300);
  }
  await pasarDeUnaVez(300);
}

/** En el descanso, con la bajada de la celda todavía sin confirmar. Con la voz, las frases las termina la prueba. */
export async function conLaCeldaBajando(conVoz = false) {
  const todo = conVoz
    ? await enElPrimerPuntoConVoz()
    : { ...(await enElPrimerPunto()), sintesis: new SintesisFalsa() };
  const { falso, sintesis } = todo;
  sintesis.terminaSola = true;
  if (sintesis.sonando) sintesis.terminar();
  await buscar(falso, [2, 3, 4, 5, 6]);
  cambiarOpciones(falso, { responderAck: false });
  falso.recibidos.length = 0;
  await pulsar(falso, 1);
  // La orden se da sola al leerse el acierto, y solo espera 3 s su respuesta: se para apenas sale.
  for (let i = 0; i < 100 && ordenes(falso).length === 0; i += 1) await adelantar(100);
  await pasarDeUnaVez(300);
  sintesis.terminaSola = false;
  sintesis.dichas.length = 0;
  todo.anuncios.length = 0;
  todo.audio.notas.length = 0;
  return todo;
}

/** Con el lector, recién dictado el primer punto, que es el 3. */
export async function enElDictado(...[opciones, extra]: [Montar?, Extra?]) {
  const todo = await enElPrimerPunto(opciones, extra);
  await buscar(todo.falso);
  await pulsar(todo.falso, 2); // termina el descanso
  await pasarDeUnaVez(300, loQueTardaEnLeerse(T18) + 300, 300);
  return empezarAContar(todo);
}

/** Lo mismo con la voz del sitio. */
export async function enElDictadoConVoz(...[opciones, extra]: [Montar?, Extra?]) {
  const todo = await enElPrimerPuntoConVoz(opciones, extra);
  todo.sintesis.terminaSola = true;
  if (todo.sintesis.sonando) todo.sintesis.terminar();
  await buscar(todo.falso);
  await pulsar(todo.falso, 2);
  await pasarDeUnaVez(300, 300, 300);
  todo.sintesis.terminaSola = false;
  todo.sintesis.dichas.length = 0;
  todo.sintesis.pedidas.length = 0;
  return empezarAContar(todo);
}

/** Responde a cada punto del dictado y deja que salga lo que sigue. */
export async function responder(falso: FirmwareFalso, ...puntos: number[]) {
  for (const punto of puntos) {
    await pulsar(falso, punto);
    await pasar(500);
  }
}

/** En el dictado, pulsa el 2, que no es el que se pide, y espera a que se invite a comparar. */
export async function equivocarse(falso: FirmwareFalso) {
  await pulsar(falso, 2);
  await pasar(1_200);
}

/** Se equivoca tres veces seguidas: quedan puestas las dos opciones. */
export async function hastaLaOfertaDelDictado(falso: FirmwareFalso) {
  for (let i = 0; i < 3; i += 1) {
    await equivocarse(falso);
    if (i === 2) return;
    await pulsar(falso, 1); // baja la celda para el nuevo intento
    await pasar(500);
  }
}

/** Deja para después el punto que se dicta, y espera a que se dicte el siguiente. */
export async function dejarAlDictar(usuario: Usuario, falso: FirmwareFalso) {
  await hastaLaOfertaDelDictado(falso);
  await usar(usuario, 'Siguiente', 'Confirmar');
  await pasar(1_000);
}

async function pasarDeUnaVez(...ratos: number[]) {
  for (const ms of ratos) await adelantar(ms);
}
