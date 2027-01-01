// Ayudas de las pruebas del módulo 0, «Conocer el cajetín» (RF-44). Los textos están copiados de los casos
// aprobados, no del guion: así una prueba no se comprueba con lo mismo que revisa.
import { screen, within } from '@testing-library/react';
import { vi } from 'vitest';
import { AudioFalso, instalarAudio } from './audio-falso';
import { registrarCadaAnuncio, type Usuario } from './ayudas';
import { pasar } from './ayudas-escritura';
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

export const area = () => screen.getByRole('application');
export const region = () => screen.getByRole('status').textContent;
