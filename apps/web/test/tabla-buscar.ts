// RF-44: la tabla de cruces, al buscar el punto y en el descanso. Usa los eventos de `tabla-modulo-cero.ts`. Es otra
// tabla porque aquí un paso puede seguir solo: después de T10a, T11 y T17 la celda se mueve sin que la persona pida
// nada. Por eso cada fila dice todo lo que debe oírse después del evento, hasta la última instrucción. Los textos se
// copian de los casos aprobados. Van aparte los grupos de botones, la protección y las parejas: dependen de tiempos
// exactos (`modulo-cero-responder`, `modulo-cero-oferta` y `modulo-cero-parejas`).
import { screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { adelantar } from './ayudas';
import * as t from './ayudas-cajetin';
import { HASTA, type AccionDeLaPagina } from './ayudas-cajetin';
import { cambiarOpciones, ordenes, pasar, pulsar } from './ayudas-escritura';
import {
  EVENTOS,
  FALLA_LA_VOZ,
  INVITA,
  OTRO_Y_VOLVER,
  SE_CERRO,
  clic,
  crearCelda,
  cuantas,
  loQueFaltaba,
  loQueSeDebeOir,
  noGuardarPilasDeReact,
  preparar,
  principioDe,
  type Cruce,
  type Evento,
  type Modo,
  type Momento,
} from './tabla-modulo-cero';

/** Qué le hace el evento a lo que se está diciendo. */
type Clase =
  | 'ajeno' // se responde aparte, y el paso sigue igual
  | 'explica' // cambió la orientación: se dice otra vez qué hacer, sin mover la celda (caso 462)
  | 'repite'
  | 'menu'
  | 'vuelve' // desde otro módulo
  | 'reconecta'
  | 'botones'; // Siguiente y Confirmar, que todavía no pueden hacer nada (caso 421)

export interface PasoDeEjercicio {
  hasta: readonly AccionDeLaPagina[];
  /** Lo que se hace antes, con la celda confirmando y la voz terminando sola. */
  antes?: (cruce: Cruce) => Promise<unknown>;
  /** El aviso que se queda oyendo antes de este paso: al terminar de oírse, empieza. */
  tras?: {
    hacer: (cruce: Cruce) => unknown;
    aviso: string;
    /** Este paso no ordena nada a la celda: empieza cuando aparece en la página lo que dice este selector. */
    sinOrden?: string;
  };
  /** Lo que lleva a este paso, si no es terminar de oír un aviso. */
  ir?: (cruce: Cruce) => unknown;
  instruccion: string;
  /** Trae una orden a la celda. La instrucción espera a que la confirme, salvo que `enseguida`. */
  mueve: number | null;
  enseguida?: boolean;
  tono?: 'acierto' | 'otra vez';
  /**
   * Cuando se termina de oír, sigue algo solo. Casi siempre es un aviso, y otro mensaje hace que se diga otra vez;
   * `sinEspera`: es un resultado, que no se repite.
   */
  sigue?: { ordenes: readonly number[]; dice: string; sinEspera?: true };
  /** Lo que debe oírse después del evento, además de su respuesta. Sin la clase: la instrucción otra vez. */
  dice?: Partial<Record<Clase, readonly string[] | ((oida: boolean) => readonly string[])>>;
  /** Lo que se dice si la celda falla y el ejercicio sigue desde ahí. Sin esto, que no respondió. */
  siFalla?: string;
  /** El botón que vuelve a levantar el punto tras la falla. Sin esto ni `siFalla`, Repetir. */
  reintenta?: AccionDeLaPagina;
  /** Qué queda levantado al final. */
  queda: number;
  /** Lo que pide funciona: un punto que se pulsa, o algo que se hace, y lo que debe oírse. */
  comprueba: {
    pulsa: number | (() => void);
    dice: string | ((directa: boolean) => string);
    /** Con la voz, lo que sigue solo: la frase termina en el acto. Con el lector todavía no sale. */
    sigue?: string;
  };
  /** Cómo nombra la voz este ejercicio al volver; null si no dice «Volvió…» (P77). */
  parte: string | null;
  /** Lo que marcó, si no llegó a oírse: sale delante de la pregunta de Menú (P73). */
  conMenu?: string;
  /** Lo que se oye al levantar otra vez el punto tras la falla. Sin esto, la instrucción. */
  alReintentar?: string;
  momentos: readonly Momento[];
  /** Solo los eventos de los que depende su texto: los demás se prueban en los otros pasos. */
  solo?: readonly string[];
}

const mascara = (punto: number) => 1 << (punto - 1);
const LO_DICE = 'Marcó el punto cinco. El que está levantado es el dos.';

const AL_AVISO: readonly Momento[] = ['antes de publicarse', 'mientras se oye'];
const AL_RESPONDER: readonly Momento[] = ['entre el tono y su texto', 'mientras se oye'];
const AL_INVITAR: readonly Momento[] = ['antes del ack', 'antes de publicarse', 'mientras se oye'];

const errar = async ({ falso }: Cruce, veces: number) => {
  for (let i = 0; i < veces; i += 1) {
    await pulsar(falso, 5);
    await adelantar(900); // el resultado salió, y pasó la protección
  }
};
/** Responde bien y deja pasar la espera de lectura, con cualquiera de los dos modos. */
const acertar = async ({ falso }: Cruce, ...puntos: number[]) => {
  for (const punto of puntos) {
    await pulsar(falso, punto);
    await adelantar(700);
    await adelantar(t.loQueTardaEnLeerse(t.t11(punto)) + 300);
  }
};
const dejarlo = async () => {
  clic('Siguiente');
  await adelantar(900);
  clic('Confirmar');
};
const A_BUSCAR = HASTA['segundo sonido'];
/** Ya se oyó T10a y T10b: el primer punto, el 2, está levantado. */
export const enElPrimero = () => adelantar(t.loQueTardaEnLeerse(t.T10A) + 300);

/** Queda levantado ese punto, y con su botón se acierta. */
const alBuscar = (punto: number) => ({
  queda: mascara(punto),
  comprueba: { pulsa: punto, dice: t.t11(punto), sigue: punto === 1 ? t.T41 : t.T12 },
  parte: 'buscar el punto',
});
const repetidas = (...frases: string[]) => ({
  repite: frases,
  menu: frases,
  vuelve: frases,
  reconecta: frases,
});
/** Después de oír la consigna, al repetir sale la corta (P71). */
const deLaConsigna = (completa: string) => {
  const dice = (oida: boolean) => [oida ? t.T10B_CORTO : completa];
  return { explica: dice, repite: dice, menu: dice, vuelve: dice, reconecta: dice };
};

const BOTONES = 'pulsar Siguiente y Confirmar';
/** Los que cambian qué se dice. */
export const POCOS: readonly string[] = [
  'cambiar de modo',
  'cambiar la orientación',
  'elegir el módulo 0 otra vez',
].concat(['abrir Menú y seguir', OTRO_Y_VOLVER, 'retirar el cable y reconectar', BOTONES]);
/** Sin Menú ni volver a elegir el módulo 0. */
export const MINIMOS = POCOS.filter((que) => !/Menú|otra vez/.test(que));

const PASOS_AL_BUSCAR: Record<string, PasoDeEjercicio> = {
  'el aviso de buscar': {
    hasta: A_BUSCAR,
    ir: () => clic('Confirmar'),
    instruccion: t.T10A,
    mueve: null,
    sigue: { ordenes: [mascara(2)], dice: t.T10B },
    ...alBuscar(2),
    momentos: AL_AVISO,
  },
  'el primer punto': {
    hasta: A_BUSCAR,
    tras: { hacer: () => clic('Confirmar'), aviso: t.T10A },
    instruccion: t.T10B,
    mueve: mascara(2),
    dice: deLaConsigna(t.T10B),
    ...alBuscar(2),
    momentos: ['antes del ack', 'antes de que falle', 'antes de publicarse', 'mientras se oye'],
  },
  'el acierto': {
    hasta: HASTA['aviso de buscar'],
    antes: enElPrimero,
    ir: ({ falso }) => pulsar(falso, 2),
    instruccion: t.t11(2),
    mueve: null,
    tono: 'acierto',
    sigue: { ordenes: [mascara(3)], dice: t.T12 },
    dice: { vuelve: [t.T12], reconecta: [t.T12] }, // ya lo acertó: no se repite (caso 399)
    ...alBuscar(3),
    momentos: AL_RESPONDER,
  },
  'otro punto': {
    hasta: HASTA['aviso de buscar'],
    antes: enElPrimero,
    tras: { hacer: ({ falso }) => pulsar(falso, 2), aviso: t.t11(2) },
    instruccion: t.T12,
    mueve: mascara(3),
    dice: deLaConsigna(t.T12),
    ...alBuscar(3),
    momentos: AL_INVITAR,
    solo: POCOS,
  },
  'el primer error': {
    hasta: HASTA['aviso de buscar'],
    antes: enElPrimero,
    ir: ({ falso }) => pulsar(falso, 5),
    instruccion: t.t42(5),
    conMenu: 'Marcó el punto cinco. No es ese.',
    mueve: null,
    tono: 'otra vez',
    dice: {
      explica: (oida) => [oida ? t.T10B_CORTO : t.t42(5)],
      repite: (oida) => [oida ? t.T10B_CORTO : t.t42(5)], // a diferencia del botón Repetir, no mueve la celda
      menu: [t.T10B_CORTO],
      vuelve: [t.T10B_CORTO],
      reconecta: [t.T10B_CORTO],
      botones: [t.t42(5), t.T33],
    },
    ...alBuscar(2),
    momentos: AL_RESPONDER,
  },
  'el segundo error': {
    hasta: HASTA['aviso de buscar'],
    antes: async (cruce) => {
      await enElPrimero();
      await errar(cruce, 1);
    },
    ir: ({ falso }) => pulsar(falso, 5),
    instruccion: t.t13(5, 2),
    conMenu: 'Marcó el punto cinco. El que buscamos es el dos.',
    mueve: null,
    tono: 'otra vez',
    dice: {
      explica: (oida) => [oida ? t.seDijo(2) : t.t13(5, 2)],
      repite: (oida) => [oida ? t.seDijo(2) : t.t13(5, 2)],
      menu: [t.seDijo(2)],
      vuelve: [t.seDijo(2)],
      reconecta: [t.seDijo(2)],
      botones: [t.t13(5, 2), t.T33],
    },
    ...alBuscar(2),
    momentos: AL_RESPONDER,
    solo: POCOS,
  },
  'el tercer error, con las opciones': {
    hasta: HASTA['aviso de buscar'],
    antes: async (cruce) => {
      await enElPrimero();
      await errar(cruce, 2);
    },
    ir: ({ falso }) => pulsar(falso, 5),
    instruccion: `${LO_DICE} ${t.T16}`,
    conMenu: 'Marcó el punto cinco. El que buscamos es el dos.',
    mueve: null,
    tono: 'otra vez',
    dice: {
      explica: (oida) => [oida ? t.T16 : `${LO_DICE} ${t.T16}`],
      repite: (oida) => [oida ? t.T16 : `${LO_DICE} ${t.T16}`], // relee: no mueve la celda (caso 434)
      menu: [t.T16],
      vuelve: [t.T16],
      reconecta: [t.T16],
    },
    ...alBuscar(2),
    momentos: AL_RESPONDER,
  },
  'la opción de dejarlo': {
    hasta: HASTA['aviso de buscar'],
    antes: async (cruce) => {
      await enElPrimero();
      await errar(cruce, 3);
    },
    ir: () => clic('Siguiente'),
    instruccion: t.T16_DEJAR,
    mueve: null,
    dice: { menu: [t.T16], vuelve: [t.T16], reconecta: [t.T16] },
    ...alBuscar(2),
    momentos: AL_AVISO,
    solo: POCOS,
  },
  'las opciones, al seguir desde Menú': {
    hasta: HASTA['aviso de buscar'],
    antes: async (cruce) => {
      await enElPrimero();
      await errar(cruce, 3);
      clic('Menú');
      await adelantar(900);
    },
    ir: () => clic('Confirmar'),
    instruccion: t.T16,
    mueve: mascara(2),
    dice: { botones: [t.T16] },
    siFalla: `La celda no respondió. ${t.T16}`,
    reintenta: 'Confirmar',
    alReintentar: t.seDijo(2),
    ...alBuscar(2),
    momentos: ['antes del ack', 'antes de que falle'],
    solo: POCOS,
  },
  'el punto dejado': {
    hasta: HASTA['aviso de buscar'],
    antes: async (cruce) => {
      await enElPrimero();
      await errar(cruce, 3);
      clic('Siguiente');
      await adelantar(900);
    },
    ir: () => clic('Confirmar'),
    instruccion: t.t17(2),
    mueve: null,
    sigue: { ordenes: [mascara(3)], dice: t.T12 },
    dice: { vuelve: [t.T12], reconecta: [t.T12] },
    ...alBuscar(3),
    momentos: AL_AVISO,
    solo: POCOS,
  },
  // Es el mismo punto: la celda baja y vuelve a subir, con una sola consigna al final (caso 363).
  'el mismo punto, en la vuelta final': {
    hasta: HASTA['aviso de buscar'],
    antes: async (cruce) => {
      await enElPrimero();
      await acertar(cruce, 2, 3, 4, 5, 6);
      await errar(cruce, 3);
    },
    tras: { hacer: dejarlo, aviso: t.t17(1) },
    instruccion: t.T15_UNO,
    mueve: 0,
    dice: deLaConsigna(t.T15_UNO),
    ...alBuscar(1),
    momentos: ['antes del ack', 'mientras se oye'],
    solo: POCOS,
  },
  'el descanso': {
    hasta: HASTA['aviso de buscar'],
    antes: async (cruce) => {
      await enElPrimero();
      await acertar(cruce, 2, 3, 4, 5, 6);
    },
    tras: { hacer: ({ falso }) => pulsar(falso, 1), aviso: t.t11(1) },
    instruccion: t.T41,
    mueve: 0,
    enseguida: true,
    dice: repetidas(t.T41),
    queda: 0,
    // Del descanso se sigue al dictado, que se explica según la orientación.
    comprueba: { pulsa: 2, dice: (directa) => (directa ? t.T19 : t.T18), sigue: t.t23(3) },
    parte: 'buscar el punto',
    momentos: ['antes del ack', 'antes de que falle', 'antes de publicarse', 'mientras se oye'],
  },
};

const DE_LA_TABLA: Record<string, Clase> = {
  'apagar los números': 'ajeno',
  'apagar los sonidos': 'ajeno',
  'cambiar de modo': 'ajeno',
  'elegir un módulo cerrado': 'ajeno',
  'que venza la sesión': 'ajeno',
  [FALLA_LA_VOZ]: 'ajeno',
  'cambiar la orientación': 'explica',
  'elegir el módulo 0 otra vez': 'repite',
  'abrir Menú y seguir': 'menu',
  [OTRO_Y_VOLVER]: 'vuelve',
  'que la placa se reinicie': 'reconecta',
  'retirar el cable y reconectar': 'reconecta',
};
/** Siguiente y Confirmar, mientras falte oír qué hay que hacer o mientras dura la espera de lectura. */
const PULSAR_LOS_DOS: Evento = {
  hacer: async () => {
    clic('Siguiente');
    await adelantar(20);
    clic('Confirmar');
  },
  dice: () => null,
};

function eventosDe(paso: PasoDeEjercicio, momento: Momento, modo: Modo) {
  const eventos = Object.entries(DE_LA_TABLA).map(
    ([que, clase]) => [que, clase, EVENTOS[que]!] as const,
  );
  return [...eventos, [BOTONES, 'botones', PULSAR_LOS_DOS] as const].filter(([que, clase]) => {
    if (paso.solo && !paso.solo.includes(que)) return false;
    // Cuando ya se oyó, sí hacen algo, salvo en la espera de lectura.
    if (clase === 'botones') {
      const yaSeOyo = paso.enseguida
        ? momento !== 'antes de publicarse'
        : momento === 'mientras se oye';
      return paso.sigue !== undefined || !yaSeOyo;
    }
    // Solo puede fallar si hay algo sonando o por sonar.
    if (que === FALLA_LA_VOZ) {
      const calla = paso.mueve !== null && !paso.enseguida && /^antes de(l ack| que)/.test(momento);
      return modo === 'voz' && !calla && momento !== 'entre el tono y su texto';
    }
    return true;
  });
}

/** Termina de oírse el aviso anterior, y se detiene en cuanto empieza el paso. */
async function terminarDeOir(
  { modo, falso, sintesis }: Cruce,
  { aviso, sinOrden }: NonNullable<PasoDeEjercicio['tras']>,
) {
  const habia = ordenes(falso).length;
  const empezo = () =>
    sinOrden ? document.querySelector(sinOrden) !== null : ordenes(falso).length > habia;
  if (modo === 'voz') {
    // Parte por parte: lo que empiece después tiene que quedar sonando.
    while (sintesis.sonando && !empezo()) {
      sintesis.terminar();
      await adelantar(0);
    }
  } else await adelantar(t.loQueTardaEnLeerse(aviso) - 800);
  for (let i = 0; i < 200 && !empezo(); i += 1) await adelantar(10);
  expect(ordenes(falso).length).toBe(habia + (sinOrden ? 0 : 1));
}

async function cruzar(
  paso: PasoDeEjercicio,
  modo: Modo,
  nombre: string,
  momento: Momento,
  clase: Clase,
  evento: Evento,
) {
  const cruce = await preparar(modo, paso, false);
  const { falso, audio, sintesis, linea } = cruce;
  const conVoz = modo === 'voz';
  const como = momento === 'antes de que falle' ? 'falla' : 'confirma';
  const aMano = como === 'falla' || momento === 'antes del ack';
  const celda = crearCelda(cruce, aMano);

  await paso.antes?.(cruce);
  sintesis.terminaSola = false;
  if (paso.tras) {
    await paso.tras.hacer(cruce);
    await adelantar(700);
  }
  falso.recibidos.length = 0;
  audio.notas.length = 0;
  linea.length = 0;
  if (aMano) cambiarOpciones(falso, { responderAck: false });
  if (momento === 'antes de publicarse') sintesis.empiezaSola = false;
  if (paso.tras) await terminarDeOir(cruce, paso.tras);
  else await paso.ir!(cruce);
  if (momento === 'antes de publicarse') await adelantar(conVoz ? 100 : 10);
  else await pasar(momento === 'mientras se oye' ? 500 : 100);

  const oida = cuantas(linea, principioDe(paso.instruccion)) > 0;
  const enseguida = paso.enseguida === true && aMano;
  expect(oida, linea.join(' ')).toBe(momento === 'mientras se oye' || enseguida);
  const sonidosAntes = paso.tono ? ['clic', paso.tono] : [];
  expect(audio.sonidos).toEqual(sonidosAntes);
  const ordenesAntes = ordenes(falso).length;
  const frasesAntes = linea.length;

  await evento.hacer(cruce);
  await pasar(100);
  sintesis.empiezaSola = true;
  if (sintesis.sonando && !linea.at(-1)?.endsWith(sintesis.sonando)) sintesis.empezar();
  for (let vuelta = 0; vuelta < 4 && (await celda.atender(como)); vuelta += 1) await pasar(100);

  // Lo que debe oírse después, en orden.
  const fallaLaVoz = evento === EVENTOS[FALLA_LA_VOZ];
  const cambiaDeModo = evento === EVENTOS['cambiar de modo'];
  const final = paso.sigue ? [paso.sigue.dice] : [];
  const seLevanto = como === 'confirma' || (paso.mueve === 0 && !paso.siFalla);
  const loSuyo = paso.dice?.[clase];
  let cola: readonly string[];
  if (!seLevanto) {
    cola = [paso.siFalla ?? t.NO_RESPONDIO];
  } else if (loSuyo) cola = typeof loSuyo === 'function' ? loSuyo(oida) : loSuyo;
  else if (clase === 'ajeno' || clase === 'botones') {
    // Una confirmación corta con la voz el aviso que se oye: se dice otra vez, y la espera empieza de nuevo.
    // Al cambiar de modo, el aviso sale en el nuevo, también del lector a la voz (caso 393).
    const conEspera = paso.sigue !== undefined && !paso.sigue.sinEspera;
    const laCorta = (conVoz || cambiaDeModo) && conEspera && clase === 'ajeno' && !fallaLaVoz;
    const llego = (oida && !(laCorta && evento !== EVENTOS['que venza la sesión'])) || fallaLaVoz;
    cola = llego ? final : [paso.instruccion, ...final];
  } else cola = [paso.instruccion, ...final];
  const esperado = cola.join(' ');

  // Con la voz recién puesta, la celda espera a que termine el aviso, no el tiempo que tardaría el lector.
  if (cambiaDeModo && !conVoz && paso.sigue && !paso.sigue.sinEspera) {
    const loUltimo = () => paso.instruccion.endsWith(sintesis.sonando) && sintesis.sonando !== '';
    for (let parte = 0; parte < 10 && !loUltimo(); parte += 1) {
      if (sintesis.sonando) sintesis.terminar();
      await pasar(100);
    }
    expect(loUltimo(), linea.join(' ')).toBe(true);
    await pasar(t.loQueTardaEnLeerse(paso.instruccion) + 1_000);
    expect(ordenes(falso).slice(ordenesAntes), linea.join(' ')).toEqual([]);
  }

  sintesis.terminaSola = true;
  if (sintesis.sonando) sintesis.terminar();
  const despues = () => linea.slice(frasesAntes).filter((frase) => frase !== SE_CERRO);
  for (let vuelta = 0; vuelta < 40; vuelta += 1) {
    await pasar(500);
    await celda.atender(como);
    if (esperado !== '' && despues().join(' ').endsWith(esperado)) break;
    if (esperado === '' && vuelta === 3) break;
  }
  await pasar(1_500);
  const dicho = linea.join(' ');

  // 1 y 2. Se oye exactamente la respuesta a lo que ocurrió y todo lo que sigue, una vez, en orden y sin nada de más.
  const conResultado = paso.sigue?.sinEspera === true;
  const esLaSesion = evento === EVENTOS['que venza la sesión'];
  const callada = momento === 'antes de publicarse';
  const esperaAlAck = /^antes de(l ack| que)/.test(momento) && !paso.enseguida;
  const faltaba = conVoz && oida ? loQueFaltaba(linea.slice(0, frasesAntes), paso.instruccion) : '';
  // Un resultado se termina de oír; una confirmación o una instrucción se corta.
  const terminaLoQueSuena = paso.tono !== undefined && (esLaSesion || clase === 'explica');
  const conMenu = clase === 'menu' && !oida && paso.conMenu ? `${paso.conMenu} ` : '';
  const respuesta = evento.dice({
    modo,
    callada,
    parte: paso.parte,
    presentaUnSonido: false,
    siguenOtras: false,
  });
  const [primera = '', ...resto] = cola;
  const debido = loQueSeDebeOir({
    respuesta: respuesta === null ? null : `${conMenu}${respuesta}`,
    instruccion: oida && esLaSesion ? '' : primera,
    antesDeResponder: terminaLoQueSuena ? faltaba : '',
    despues: (oida && esLaSesion ? cola : resto).join(' '),
    esLaSesion,
    laSesionEspera: !esperaAlAck,
  });
  const nuevas = linea.slice(frasesAntes);
  expect(nuevas.join(' '), dicho).toBe(debido);
  if (fallaLaVoz && !paso.sigue) {
    expect(document.querySelector('p.anuncio')?.textContent).toBe(paso.instruccion);
  }

  // 3. Nada salió de más.
  const veces = (frase: string) => cola.join(' ').split(frase).length - 1;
  for (const frase of new Set(linea)) {
    const debidas = veces(frase) + (linea.slice(0, frasesAntes).includes(frase) ? 1 : 0);
    const otras = linea.filter((otra) => otra === frase).length;
    expect(otras, `«${frase}» en ${dicho}`).toBeLessThanOrEqual(Math.max(1, debidas));
  }

  // 4. Nunca se repite el tono de una respuesta (caso 412).
  expect(audio.sonidos, dicho).toEqual(sonidosAntes);

  // 5. La celda queda donde debe. Tras un aviso se mueve una sola vez.
  const pedidas = ordenes(falso).slice(ordenesAntes);
  const levantada = paso.queda;
  const todas = ordenes(falso);
  // Si el punto ya estaba arriba y el paso no lo mueve, no hay ninguna orden.
  const debeOrdenar = levantada !== 0 && (paso.sigue !== undefined || paso.mueve !== null);
  if (todas.length > 0 || debeOrdenar) expect(todas.at(-1), dicho).toBe(levantada);
  if (paso.sigue) {
    // Tras un resultado no hay un aviso por repetir: al seguir desde Menú se da la orden otra vez.
    const seReordena = ['vuelve', 'reconecta', ...(conResultado ? ['menu'] : [])];
    const enElPaso = !seReordena.includes(clase);
    if (enElPaso) expect(pedidas, dicho).toEqual(paso.sigue.ordenes);
    else if (levantada !== 0)
      expect(
        pedidas.filter((orden) => orden === levantada),
        dicho,
      ).toHaveLength(1);
  }
  if (clase === 'botones' && paso.mueve === null && !paso.sigue) expect(pedidas).toEqual([]);

  // 6. No se invitó a tocar tras una falla.
  if (!seLevanto) expect(linea.filter((frase) => INVITA.test(frase))).toEqual([]);

  // 7. Lo que pide funciona.
  cambiarOpciones(falso, { responderAck: true });
  linea.length = 0;
  const reintenta = paso.reintenta ?? (paso.siFalla ? null : 'Repetir');
  if (!seLevanto && reintenta) {
    clic(reintenta);
    await pasar(1_500);
    expect(linea.join(' '), dicho).toBe(paso.alReintentar ?? paso.instruccion);
    linea.length = 0;
  }
  const { pulsa, dice } = paso.comprueba;
  const directa = evento.directa === true;
  if (typeof pulsa === 'function') pulsa();
  else if (directa) {
    falso.presionarPunto(pulsa);
    falso.soltarPunto(pulsa);
  } else await pulsar(falso, pulsa);
  await pasar(1_500);
  const porVoz = conVoz !== cambiaDeModo;
  // La bajada que falló sin decirse va con la primera consigna (casos 369 y 374).
  const noBajo = como === 'falla' && paso.enseguida ? `${t.PUEDE_RESPONDER} ` : '';
  const sigue = porVoz && paso.comprueba.sigue ? ` ${noBajo}${paso.comprueba.sigue}` : '';
  expect(linea.join(' '), dicho).toBe(
    `${typeof dice === 'function' ? dice(directa) : dice}${sigue}`,
  );
  expect(screen.queryByText(t.T33)).toBeNull();
}

/** Cruza cada paso con cada evento. Va en un archivo por modo para que corran a la vez. */
export function probarPasos(
  donde: string,
  pasos: Readonly<Record<string, PasoDeEjercicio>>,
  modo: Modo,
) {
  noGuardarPilasDeReact();
  const cruces = Object.entries(pasos).flatMap(([nombre, paso]) =>
    paso.momentos.flatMap((momento) =>
      eventosDe(paso, momento, modo).map(
        ([que, clase, evento]) => [nombre, momento, que, clase, evento] as const,
      ),
    ),
  );
  describe(`RF-44: tabla de cruces ${donde}, con ${modo}`, () => {
    it.each(cruces)('en %s, %s: %s', async (nombre, momento, _que, clase, evento) => {
      await cruzar(pasos[nombre]!, modo, nombre, momento, clase, evento);
    });
  });
}

export const probarLaTablaAlBuscar = (modo: Modo) =>
  probarPasos('al buscar el punto', PASOS_AL_BUSCAR, modo);
