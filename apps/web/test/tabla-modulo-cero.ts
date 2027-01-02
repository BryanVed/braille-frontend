// RF-44: tabla de cruces del módulo 0. Cada paso × lo que la persona o el sistema hace entretanto × el momento en
// que ocurre, con la voz del sitio y con el lector de pantalla. En cada cruce se comprueba lo mismo: lo que ocurrió
// tiene su respuesta; la instrucción de ese paso sale después si faltaba o si había que repetirla, con el tono que
// le toca; lo que pide funciona; nada salió dos veces, y no se invitó a tocar antes de que la celda confirmara. Los
// textos se copian de los casos aprobados.
import * as React from 'react';
import { fireEvent, screen } from '@testing-library/react';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FirmwareFalso } from '@braille/device/pruebas';
import { instalarAudio, type AudioFalso } from './audio-falso';
import { NOMBRE_BOTON_CONECTAR, adelantar, pasarVentana, registrarCadaAnuncio } from './ayudas';
import * as t from './ayudas-cajetin';
import { HASTA, type AccionDeLaPagina } from './ayudas-cajetin';
import { cambiarOpciones, listaDeTiempo, pasar } from './ayudas-escritura';
import { conAna, vencer } from './ayudas-sesion';
import { SintesisFalsa, instalarSintesis } from './sintesis-falsa';

/**
 * En desarrollo, React guarda una pila de llamadas por cada elemento que crea, para detallar sus advertencias:
 * aquí era el 40 % del tiempo. Solo deja de hacerlo al pasar de 10 000 por segundo real, y la tabla casi nunca llega.
 * Esto le dice que ya llegó a ese tope; lo que dibuja es igual. Es una variable interna: si otra versión de React la
 * quita o no deja cambiarla, la tabla prueba lo mismo y solo tarda más.
 */
export function noGuardarPilasDeReact() {
  const interno: unknown = Reflect.get(
    React,
    '__CLIENT_INTERNALS_DO_NOT_USE_OR_WARN_USERS_THEY_CANNOT_UPGRADE',
  );
  if (typeof interno !== 'object' || interno === null) return;
  const contador = 'recentlyCreatedOwnerStacks';
  const original = Object.getOwnPropertyDescriptor(interno, contador);
  if (!original?.configurable) return;
  beforeAll(() => {
    Object.defineProperty(interno, contador, {
      configurable: true,
      get: () => Infinity,
      set: () => undefined, // React lo reinicia en cada segundo
    });
  });
  afterAll(() => {
    Object.defineProperty(interno, contador, original);
  });
}

export type Modo = 'voz' | 'lector';
export type Momento =
  | 'antes del ack'
  | 'antes de que falle'
  | 'antes de publicarse'
  | 'entre el tono y su texto'
  | 'mientras se oye';

export interface Cruce {
  modo: Modo;
  api: Awaited<ReturnType<typeof conAna>>['api'];
  falso: FirmwareFalso;
  audio: AudioFalso;
  sintesis: SintesisFalsa;
  /** Todo lo que llegó a la persona, por la voz o por la región, en orden. */
  linea: string[];
}

export const SE_CERRO =
  'Su sesión ya no está abierta. Puede seguir practicando. Para usar su cuenta, entre otra vez.';
const PARA_SEGUIR = 'Para continuar, pulse Confirmar.';
/** Lo que sigue a los sonidos: el aviso de buscar, que sin ellos empieza diciendo que terminó la prueba. */
const A_BUSCAR = t.T10A;
export const INVITA = /Toque la celda|tóquela/;

const casilla = (name: string) => screen.getByRole<HTMLInputElement>('checkbox', { name });
/** Por su texto y no por su rol: son miles de clics, y así la tabla tarda la mitad. Los roles se prueban aparte. */
export function clic(nombre: string | RegExp) {
  const elegidos = [...document.querySelectorAll('button')].filter(({ textContent }) =>
    typeof nombre === 'string' ? textContent === nombre : nombre.test(textContent),
  );
  expect(elegidos, String(nombre)).toHaveLength(1);
  fireEvent.click(elegidos[0]!);
}
const casillaDeSonidos = () => casilla('Reproducir clics y tonos');

interface Paso {
  /** Lo que se usa desde la entrada hasta el paso anterior. */
  hasta: readonly AccionDeLaPagina[];
  /** Lo que lleva a este paso. */
  ir: (cruce: Cruce) => Promise<unknown>;
  instruccion: string;
  /** La misma en directa, si cambia. */
  enDirecta?: string;
  /** Qué botón nombra y qué debe oírse al usarlo. */
  usa: AccionDeLaPagina;
  da: string;
  /** Lo que mueve en la celda; null si no la mueve. */
  mueve: number | null;
  tono?: 'acierto' | 'otra vez';
  /** Al volver, la voz dice antes que se volvió. */
  alVolver?: boolean;
  /** Cómo nombra la voz esta parte al volver desde otro módulo. En la entrada no lo dice: T1 ya la nombra (P68). */
  parte?: string;
}

const pulsar = (accion: AccionDeLaPagina) => async () => void clic(accion);
const desdeOtro = async () => {
  clic(/^Módulo 1/);
  await adelantar(1_000);
  clic(/^Módulo 0/);
};

const PUNTOS = 'conocer los puntos';
const BOTONES = 'probar los botones';

const PASOS: Record<string, Paso> = {
  'la entrada': {
    hasta: [],
    ir: async () => void clic(/^Módulo 0/),
    instruccion: t.T1,
    usa: 'Confirmar',
    da: t.T36,
    mueve: null,
  },
  'los seis juntos': {
    parte: PUNTOS,
    hasta: HASTA.entrada,
    ir: pulsar('Confirmar'),
    instruccion: t.T36,
    usa: 'Siguiente',
    da: t.T37,
    mueve: 0b111111,
  },
  'un punto': {
    parte: PUNTOS,
    hasta: HASTA['los seis, descritos'],
    ir: pulsar('Siguiente'),
    instruccion: t.T2,
    usa: 'Siguiente',
    da: t.PUNTO_2,
    mueve: 1,
  },
  'una forma': {
    parte: PUNTOS,
    hasta: HASTA['punto 6'],
    ir: pulsar('Siguiente'),
    instruccion: t.T38,
    usa: 'Siguiente',
    da: t.FORMA_123,
    mueve: 0b111,
  },
  'la explicación': {
    parte: BOTONES,
    hasta: HASTA['punto 6'],
    ir: pulsar('Confirmar'),
    instruccion: t.T5,
    enDirecta: t.T6,
    usa: 'Confirmar',
    da: t.T7,
    mueve: 0,
  },
  'la prueba': {
    parte: BOTONES,
    hasta: HASTA['explicación'],
    ir: pulsar('Confirmar'),
    instruccion: t.T7,
    usa: 'Confirmar',
    da: t.T8,
    mueve: null,
  },
  'el primer sonido': {
    parte: BOTONES,
    hasta: HASTA.prueba,
    ir: pulsar('Confirmar'),
    instruccion: t.T8,
    usa: 'Siguiente',
    da: t.T9,
    mueve: null,
    tono: 'acierto',
  },
  'el segundo sonido': {
    parte: BOTONES,
    hasta: HASTA['primer sonido'],
    ir: pulsar('Siguiente'),
    instruccion: t.T9,
    usa: 'Confirmar',
    da: A_BUSCAR,
    mueve: null,
    tono: 'otra vez',
  },
  'volver a un punto': {
    parte: PUNTOS,
    hasta: HASTA['punto 1'],
    ir: desdeOtro,
    instruccion: t.T2,
    usa: 'Siguiente',
    da: t.PUNTO_2,
    mueve: 1,
    alVolver: true,
  },
  'volver a la explicación': {
    parte: BOTONES,
    hasta: HASTA['explicación'],
    ir: desdeOtro,
    instruccion: t.T5,
    enDirecta: t.T6,
    usa: 'Confirmar',
    da: t.T7,
    mueve: 0,
    alVolver: true,
  },
  'volver al primer sonido': {
    parte: BOTONES,
    hasta: HASTA['primer sonido'],
    ir: desdeOtro,
    instruccion: t.T8,
    usa: 'Siguiente',
    da: t.T9,
    mueve: 0,
    tono: 'acierto',
    alVolver: true,
  },
};

/** De qué depende lo que se responde a un evento. */
export interface Cuando {
  modo: Modo;
  /** La voz todavía no empezaba a sonar: una frase que otra reemplaza enseguida nunca se oye. */
  callada: boolean;
  /** Cómo nombra la voz esta parte al volver; null si no lo dice. */
  parte: string | null;
  /** El paso presenta un sonido. */
  presentaUnSonido: boolean;
  /** La frase que falla no es la última que espera: la que sigue suena, y la voz sirve. */
  siguenOtras: boolean;
}

export interface Evento {
  hacer: (cruce: Cruce) => Promise<unknown> | void;
  /** Todo lo que se debe oír por haberlo hecho, completo; null si no hay nada que decir. */
  dice: (cuando: Cuando) => string | null;
  /** El paso se rehace, o se pidió repetirlo: la instrucción y el tono pueden salir otra vez. */
  rehace?: boolean;
  /** Se repite qué hacer sin rehacer el paso (caso 462), salvo en los sonidos y en la entrada. */
  repite?: boolean;
  directa?: boolean;
  sinSonidos?: boolean;
  /** Lo que se prende y se apaga: cada vez que se activan, el sonido se presenta otra vez. */
  reactiva?: boolean;
  /** No aplica en estos pasos. */
  no?: (paso: string, modo: Modo, momento: Momento) => boolean;
}

export const OTRO_Y_VOLVER = 'ir a otro módulo y volver';
export const FALLA_LA_VOZ = 'que falle la voz';
const MODULO_CERRADO = 'Módulo 2 cerrado. Se abre al aprobar el módulo 1.';
/** De una casilla o una lista, el lector de pantalla ya dice cómo quedó: solo lo confirma la voz. */
const soloLaVoz =
  (texto: string) =>
  ({ modo }: Cuando) =>
    modo === 'voz' ? texto : null;
const siempre = (texto: string) => () => texto;
const APAGADOS = 'Listo. Los clics y los tonos están apagados. La voz sigue igual.';
const ENCENDIDOS = 'Listo. Sonarán los clics al marcar y los tonos del resultado.';
const SE_DESCONECTO =
  'Se desconectó el dispositivo. Revise el cable y active «Reconectar». Su ejercicio sigue donde lo dejó.';
const LISTO = 'Dispositivo listo.';
/** Sin las partes que no se dicen. */
const juntar = (...partes: (string | null | false)[]) =>
  partes.filter((texto) => typeof texto === 'string' && texto !== '').join(' ');
const apagarLosSonidos = () => void fireEvent.click(casillaDeSonidos());

/** Con la voz, hay una frase que suena o que ya se mandó a decir: solo entonces puede fallar. */
function hayUnaFrase({ mueve, tono, alVolver }: Paso, momento: Momento): boolean {
  switch (momento) {
    case 'antes del ack':
    case 'antes de que falle':
      return alVolver === true || mueve === 0; // «Volvió al módulo 0» y la explicación no esperan a la celda
    case 'antes de publicarse':
      return alVolver === true || !tono; // entre el tono y su texto todavía no se manda a decir nada
    case 'entre el tono y su texto':
      return false;
    case 'mientras se oye':
      return true;
  }
}

const PREGUNTA = '¿Quiere salir del módulo 0?';
/** Deja terminar lo que suena hasta que se publique la pregunta: antes no se puede elegir (caso 421). */
async function esperarLaPregunta({ linea, sintesis }: Cruce) {
  const habia = cuantas(linea, PREGUNTA);
  sintesis.empiezaSola = true;
  await adelantar(0); // lo que se acaba de pedir empieza solo; a mano, solo lo que ya esperaba
  for (let i = 0; i < 100 && cuantas(linea, PREGUNTA) === habia; i += 1) {
    if (sintesis.sonando && !linea.at(-1)?.endsWith(sintesis.sonando)) sintesis.empezar();
    else if (sintesis.sonando) sintesis.terminar();
    await adelantar(20);
  }
  expect(cuantas(linea, PREGUNTA), linea.join(' ')).toBe(habia + 1);
}

export const EVENTOS: Record<string, Evento> = {
  'apagar los números': {
    hacer: () => void fireEvent.click(casilla('Decir el número de cada punto')),
    dice: soloLaVoz(
      'Listo. Ya no se dirá el número al escribir letras. En la prueba de botones sí se dirá.',
    ),
  },
  'cambiar el tiempo': {
    hacer: () => void fireEvent.change(listaDeTiempo(), { target: { value: '5' } }),
    dice: soloLaVoz('Listo. La letra se cierra 5 segundos después de soltar el último botón.'),
  },
  'cambiar la orientación': {
    hacer: () => clic('Directa, sin espejo'),
    dice: siempre(
      'Listo. Los botones van sin espejo, en el mismo orden que la celda: los puntos 1, 2 y 3 se marcan con los de la izquierda, y los puntos 4, 5 y 6, con los de la derecha.',
    ),
    directa: true,
    repite: true,
  },
  'elegir la misma orientación': {
    hacer: () => clic('Pizarra, en espejo'),
    dice: siempre(
      'Listo. Los botones van en espejo, como en la pizarra: los puntos 1, 2 y 3 se marcan con los de la derecha, y los puntos 4, 5 y 6, con los de la izquierda.',
    ),
  },
  'apagar los sonidos': { hacer: apagarLosSonidos, dice: soloLaVoz(APAGADOS), sinSonidos: true },
  'apagar y encender enseguida los sonidos': {
    hacer: () => {
      apagarLosSonidos();
      apagarLosSonidos();
    },
    dice: soloLaVoz(ENCENDIDOS),
    reactiva: true,
  },
  'apagar los sonidos y encenderlos después': {
    hacer: async () => {
      apagarLosSonidos();
      await pasar(700);
      apagarLosSonidos();
    },
    dice: ({ modo, callada, presentaUnSonido }) => {
      if (modo === 'voz') return juntar(!callada && APAGADOS, ENCENDIDOS);
      return presentaUnSonido ? PARA_SEGUIR : null;
    },
    reactiva: true,
  },
  'cambiar de modo': {
    hacer: ({ modo }) =>
      clic(modo === 'voz' ? 'Usar mi lector de pantalla' : 'Usar la voz del sitio'),
    dice: ({ modo }) =>
      modo === 'voz'
        ? 'Listo. El sitio le hablará por su lector de pantalla'
        : 'La voz del sitio está activa. Puede cambiarla en Ajustes cuando quiera',
  },
  'cambiar la orientación y elegir un módulo cerrado': {
    hacer: () => {
      clic('Directa, sin espejo');
      clic(/^Módulo 2/);
    },
    dice: siempre(MODULO_CERRADO), // reemplaza la confirmación de la orientación, que ya se ve elegida
    directa: true,
    repite: true,
  },
  'elegir un módulo cerrado': { hacer: () => clic(/^Módulo 2/), dice: siempre(MODULO_CERRADO) },
  'elegir el módulo 0 otra vez': {
    hacer: () => clic(/^Módulo 0/),
    dice: () => null, // solo se repite la instrucción
    rehace: true,
  },
  [OTRO_Y_VOLVER]: {
    hacer: async () => {
      clic(/^Módulo 1/);
      await pasar(300);
      clic(/^Módulo 0/);
    },
    dice: ({ modo, callada, parte }) =>
      modo === 'lector'
        ? t.ENTRADA_AL_1
        : juntar(!callada && t.ENTRADA_AL_1, parte !== null && `Volvió al módulo 0: ${parte}.`),
    rehace: true,
  },
  'abrir Menú y seguir': {
    hacer: async (cruce) => {
      clic('Menú');
      clic('Confirmar'); // enseguida, sin haberla oído: no la cierra
      await esperarLaPregunta(cruce);
      clic('Confirmar');
    },
    dice: siempre(t.T31),
    rehace: true,
    no: (paso) => paso === 'la entrada', // allí Menú sale sin preguntar (caso 426)
  },
  'que la placa se reinicie': {
    hacer: async ({ falso }) => {
      falso.reiniciar();
      await pasar(500);
    },
    dice: siempre(LISTO),
    rehace: true,
  },
  'retirar el cable y reconectar': {
    hacer: async ({ falso }) => {
      falso.desconectarCable();
      await pasar(1_200);
      clic('Reconectar');
      await pasar(1_000);
    },
    dice: ({ modo, callada }) => juntar(!(modo === 'voz' && callada) && SE_DESCONECTO, LISTO),
    rehace: true,
  },
  'que venza la sesión': {
    hacer: ({ api }) => vencer(api),
    dice: siempre(SE_CERRO),
  },
  [FALLA_LA_VOZ]: {
    hacer: ({ sintesis }) => {
      expect(sintesis.sonando).not.toBe('');
      sintesis.fallar();
    },
    // Si lo que esperaba detrás sí suena, la voz sirve y no hay nada que avisar.
    dice: ({ siguenOtras }) =>
      siguenOtras
        ? null
        : 'La voz del sitio no funcionó. Active «Usar la voz del sitio» para intentarlo otra vez, o «Usar mi lector de pantalla».',
    no: (paso, modo, momento) => modo === 'lector' || !hayUnaFrase(PASOS[paso]!, momento),
  },
};

/**
 * El tono del paso ya sonó en ese momento (casos 317 y 340). No espera a que la celda baje: solo, con la voz, a que
 * termine «Volvió al módulo 0…».
 */
function yaSono({ tono, alVolver }: Paso, modo: Modo, momento: Momento): boolean {
  if (!tono) return false;
  if (!alVolver || modo === 'lector') return true;
  return momento === 'entre el tono y su texto' || momento === 'mientras se oye';
}

/** Los momentos que existen en cada paso. */
function momentosDe({ mueve, tono, alVolver }: Paso, modo: Modo): Momento[] {
  return [
    ...(mueve !== null ? (['antes del ack'] as const) : []),
    ...(mueve !== null ? (['antes de que falle'] as const) : []),
    'antes de publicarse',
    ...(tono && !alVolver ? (['entre el tono y su texto'] as const) : []),
    ...(tono && alVolver && modo === 'voz' ? (['entre el tono y su texto'] as const) : []),
    'mientras se oye',
  ];
}

export async function preparar(
  modo: Modo,
  { hasta }: Pick<Paso, 'hasta'>,
  esLaEntrada: boolean,
): Promise<Cruce> {
  const audio = instalarAudio();
  const sintesis = instalarSintesis(new SintesisFalsa());
  sintesis.terminaSola = true;
  sintesis.numerosAparte = false;
  const { api, falso } = await conAna({ modo });
  // Como `conectarDispositivo`, sin `userEvent` ni `findBy`: los dos esperan de verdad, y aquí es en cada fila.
  fireEvent.click(screen.getByRole('button', { name: NOMBRE_BOTON_CONECTAR }));
  const listo = /^Dispositivo listo\./;
  // Hasta 3,5 s: el saludo puede tardar 3 (`TIEMPO_MAXIMO_SALUDO_MS`).
  for (let i = 0; i < 350 && !screen.queryByText(listo); i += 1) await adelantar(10);
  screen.getByText(listo);
  await pasarVentana();
  await adelantar(500);
  if (!esLaEntrada) {
    clic(/^Módulo 0/);
    await adelantar(400);
  }
  for (const accion of hasta) {
    clic(accion);
    await adelantar(400);
  }
  await adelantar(1_500);
  const linea = registrarCadaAnuncio(screen.getByRole('status'), true);
  Reflect.set(sintesis, 'dichas', linea);
  falso.recibidos.length = 0;
  audio.notas.length = 0;
  return { modo, api, falso, audio, sintesis, linea };
}

/** Responde a la orden que falte, una por una, y comprueba que antes no se invitó a tocar. */
export function crearCelda({ falso, linea }: Cruce, aMano: boolean) {
  const respondidas = new Set<number>();
  const ultima = () => falso.recibidos.filter((m) => m.t === 'cell' || m.t === 'clear').at(-1);
  let desde = 0;
  return {
    async atender(como: 'confirma' | 'falla') {
      const orden = ultima();
      if (!aMano || !orden || respondidas.has(orden.id)) return false;
      respondidas.add(orden.id);
      expect(linea.slice(desde).filter((frase) => INVITA.test(frase))).toEqual([]);
      if (como === 'confirma') falso.emitir({ t: 'ack', id: orden.id, ms: 5 });
      else falso.emitir({ t: 'err', id: orden.id, code: 'SERVO_TIMEOUT' });
      await adelantar(0);
      desde = linea.length;
      return true;
    },
  };
}

/** La voz dice los textos largos por partes, y otro mensaje puede cortarlos: basta con que haya empezado. */
export const principioDe = (texto: string) => texto.slice(0, 60);
export const cuantas = (linea: readonly string[], texto: string) =>
  linea.join(' ').split(texto).length - 1;

/**
 * Todo lo que se debe oír después del evento, exacto y en orden. Nadie lo compara por partes: un texto que termina o
 * empieza igual que otro no puede pasar por él.
 */
export function loQueSeDebeOir({
  respuesta,
  instruccion,
  antesDeResponder = '',
  despues = '',
  esLaSesion,
  laSesionEspera,
}: {
  respuesta: string | null;
  /** Lo que se dice otra vez o todavía faltaba. */
  instruccion: string;
  /** Lo que faltaba de la frase que sonaba, si el evento la deja terminar. */
  antesDeResponder?: string;
  /** Lo que sale solo después. */
  despues?: string;
  esLaSesion: boolean;
  /** La instrucción ya se había pedido: el aviso de la sesión sale detrás. */
  laSesionEspera: boolean;
}): string {
  return esLaSesion && laSesionEspera
    ? juntar(antesDeResponder, instruccion, respuesta, despues)
    : juntar(antesDeResponder, respuesta, instruccion, despues);
}

/** Lo que faltaba por sonar de un texto largo, que la voz dice por partes. */
export function loQueFaltaba(antes: readonly string[], texto: string): string {
  const oido = antes.join(' ');
  const desde = oido.lastIndexOf(principioDe(texto));
  return desde === -1 ? texto : texto.slice(oido.length - desde).trim();
}

async function cruzar(modo: Modo, nombre: string, momento: Momento, evento: Evento) {
  const paso = PASOS[nombre]!;
  const cruce = await preparar(modo, paso, nombre === 'la entrada');
  const { falso, audio, sintesis, linea } = cruce;
  const como = momento === 'antes de que falle' ? 'falla' : 'confirma';
  const conVoz = modo === 'voz';
  const aMano = como === 'falla' || momento === 'antes del ack';
  const celda = crearCelda(cruce, aMano);

  sintesis.terminaSola = false;
  if (aMano) cambiarOpciones(falso, { responderAck: false });
  if (momento === 'antes de publicarse' && !paso.alVolver) sintesis.empiezaSola = false;
  await paso.ir(cruce);
  switch (momento) {
    case 'antes del ack':
    case 'antes de que falle':
      await pasar(100);
      break;
    case 'antes de publicarse':
      // Con el lector, el texto llega a la región 60 ms después de narrarlo.
      await adelantar(conVoz ? 100 : 10);
      break;
    case 'entre el tono y su texto':
      if (paso.alVolver) {
        await pasar(100);
        sintesis.terminar();
      }
      await pasar(100);
      expect(audio.sonidos).toEqual([paso.tono]);
      break;
    case 'mientras se oye':
      await pasar(100);
      if (paso.alVolver && conVoz) sintesis.terminar();
      await pasar(400);
      break;
  }
  /** La instrucción ya había llegado a la persona cuando ocurrió el evento. */
  const yaSeOyo = cuantas(linea, principioDe(paso.instruccion)) > 0;
  // La explicación no invita a tocar: no espera a que la celda baje. Con la voz, al volver espera a la frase.
  const noEsperaAlAck = paso.mueve === 0 && !paso.tono && !(conVoz && paso.alVolver);
  expect(yaSeOyo).toBe(
    momento === 'mientras se oye' ||
      (['antes del ack', 'antes de que falle'].includes(momento) && noEsperaAlAck),
  );

  // De la instrucción solo se había oído el comienzo exacto, aunque el evento la corte después.
  const oidoAntes = linea.join(' ');
  if (yaSeOyo) {
    const suComienzo = oidoAntes.slice(oidoAntes.indexOf(principioDe(paso.instruccion)));
    expect(paso.instruccion.slice(0, suComienzo.length)).toBe(suComienzo);
  }
  // Y su tono había sonado una vez, o todavía no.
  const tonosAntes = yaSono(paso, modo, momento) ? 1 : 0;
  expect(audio.sonidos, oidoAntes).toEqual(Array(tonosAntes).fill(paso.tono));

  const frasesAntes = linea.length;
  await evento.hacer(cruce);
  await pasar(100);
  sintesis.empiezaSola = true;
  if (sintesis.sonando && !linea.at(-1)?.endsWith(sintesis.sonando)) sintesis.empezar();
  for (let vuelta = 0; vuelta < 4 && (await celda.atender(como)); vuelta += 1) await pasar(100);
  sintesis.terminaSola = true;
  if (sintesis.sonando) sintesis.terminar();
  for (let vuelta = 0; vuelta < 4; vuelta += 1) {
    await pasar(500);
    await celda.atender(como);
  }
  await pasar(1_000);

  // Si la voz falla, la instrucción queda escrita.
  const escrito = document.querySelector('p.anuncio')?.textContent ?? '';
  const oido = linea.join(' ').includes(escrito) ? linea : [...linea, escrito];
  const dicho = oido.join(' ');
  const despues = oido.slice(frasesAntes);

  // Cuál es la instrucción del paso, como quedó, y si se debe oír: porque faltaba o porque había que repetirla.
  const fallo = como === 'falla' && paso.mueve;
  const calladoAqui = paso.tono !== undefined && evento.sinSonidos === true;
  let esperada = (evento.directa && paso.enDirecta) || paso.instruccion;
  if (calladoAqui) esperada = PARA_SEGUIR;
  if (fallo) esperada = t.NO_RESPONDIO;
  const empieza = principioDe(esperada);
  const seRehace = evento.rehace === true || (paso.tono !== undefined && evento.reactiva === true);
  const seRepite =
    seRehace ||
    calladoAqui ||
    (evento.repite === true && nombre !== 'la entrada' && paso.tono === undefined);
  const noBajo = como === 'falla' && paso.mueve === 0;
  const fallaLaVoz = evento === EVENTOS[FALLA_LA_VOZ];

  // 1 y 2. Se oye exactamente la respuesta a lo que ocurrió y esa instrucción, y nada más.
  const callada = momento === 'antes de publicarse' && !paso.alVolver;
  const { tono } = paso;
  const esperaAlAck = /^antes de(l ack| que)/.test(momento) && paso.mueve !== 0;
  const respuesta = evento.dice({
    modo,
    callada,
    parte: paso.parte ?? null,
    presentaUnSonido: paso.tono !== undefined,
    siguenOtras: paso.alVolver === true && momento !== 'mientras se oye' && !tono && !esperaAlAck,
  });
  const faltaba = yaSeOyo && conVoz ? loQueFaltaba(linea.slice(0, frasesAntes), esperada) : '';
  const esLaSesion = evento === EVENTOS['que venza la sesión'];
  const seDice = !yaSeOyo || seRepite || (fallaLaVoz && faltaba !== '' && !noBajo); // al fallar queda escrita, entera
  const debido = loQueSeDebeOir({
    respuesta,
    instruccion: seDice ? esperada : '',
    antesDeResponder: esLaSesion ? faltaba : '',
    despues: noBajo ? t.NO_BAJO : '',
    esLaSesion,
    laSesionEspera: !esperaAlAck || (conVoz && paso.alVolver === true), // espera detrás de «Volvió…»
  });
  expect(despues.join(' '), `«${esperada}» en ${dicho}`).toBe(debido);
  // Si lo que falló fue bajarla, ese aviso es el último que queda escrito.
  if (fallaLaVoz) expect(escrito).toBe(noBajo ? t.NO_BAJO : esperada);
  if (paso.tono && !calladoAqui) expect(oido.at(-1)).not.toContain(PARA_SEGUIR);

  // 3. Nada salió dos veces sin que se pidiera o el paso se rehiciera.
  expect(cuantas(linea, empieza), dicho).toBeLessThanOrEqual(yaSeOyo && seRepite ? 2 : 1);
  // Al volver desde otro módulo ya se había ido y vuelto una vez: lo que se dice al hacerlo sale otra vez.
  const vaDosVeces = paso.alVolver === true && evento === EVENTOS[OTRO_Y_VOLVER];
  const sueltas = linea.filter((frase) => !esperada.includes(frase));
  for (const frase of new Set(sueltas)) {
    const sale2 = vaDosVeces && /^(Módulo 1|Volvió)/.test(frase);
    const suVez = sale2 || (noBajo && seRehace && frase === t.NO_BAJO) ? 2 : 1;
    expect(sueltas.filter((otra) => otra === frase).length, dicho).toBeLessThanOrEqual(suVez);
  }

  // 4. Suena el tono del paso y ningún otro: una vez y, si el paso se rehízo, otra vez después.
  const suenaDespues = paso.tono !== undefined && !calladoAqui && (seRehace || tonosAntes === 0);
  const tonos = tonosAntes + (suenaDespues ? 1 : 0);
  expect(audio.sonidos, dicho).toEqual(Array(tonos).fill(paso.tono));

  // 5. No se invitó a tocar tras una falla.
  if (fallo) expect(linea.filter((frase) => INVITA.test(frase))).toEqual([]);

  // 6. Lo que pide funciona: el botón que nombra hace lo que dice.
  cambiarOpciones(falso, { responderAck: true });
  linea.length = 0;
  clic(fallo ? 'Repetir' : calladoAqui ? 'Confirmar' : paso.usa);
  await pasar(1_500);
  const sinOtroSonido = evento.sinSonidos === true && [t.T8, t.T9].includes(paso.da);
  let da = calladoAqui || sinOtroSonido ? A_BUSCAR : paso.da;
  if (fallo) da = paso.instruccion;
  // Con los sonidos apagados, el aviso de buscar empieza diciendo que terminó la prueba (caso 342).
  const sinSonidos = evento.sinSonidos === true && da === A_BUSCAR;
  // Con la voz, cada frase termina sola: el aviso de buscar se cumple y sigue la primera consigna.
  const siguePorVoz = conVoz !== (evento === EVENTOS['cambiar de modo']) && da === A_BUSCAR;
  expect(linea.join(' ')).toBe(
    juntar(sinSonidos && 'Terminó la prueba.', da, siguePorVoz && t.T10B),
  );
}

/** Va en un archivo por modo para que corran a la vez. */
export function probarLaTabla(modo: Modo) {
  noGuardarPilasDeReact();
  const cruces = Object.entries(PASOS).flatMap(([nombre, paso]) =>
    momentosDe(paso, modo).flatMap((momento) =>
      Object.entries(EVENTOS)
        .filter(([, evento]) => !evento.no?.(nombre, modo, momento))
        .map(([que, evento]) => [nombre, momento, que, evento] as const),
    ),
  );
  describe(`RF-44: tabla de cruces del módulo 0, con ${modo}`, () => {
    it.each(cruces)('en %s, %s: %s', async (nombre, momento, _que, evento) => {
      await cruzar(modo, nombre, momento, evento);
    });
  });
}
