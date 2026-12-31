// RF-44: tabla de cruces del módulo 0. Cada paso × lo que la persona o el sistema hace entretanto × el momento en
// que ocurre, con la voz del sitio y con el lector de pantalla. Al final de cada cruce se comprueba lo mismo: la
// última frase es la instrucción de ese paso, lo que pide funciona, nada salió dos veces y no se invitó a tocar
// antes de que la celda confirmara. Los textos se copian de los casos aprobados.
import { fireEvent, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { FirmwareFalso } from '@braille/device/pruebas';
import { instalarAudio, type AudioFalso } from './audio-falso';
import { adelantar, registrarCadaAnuncio } from './ayudas';
import * as t from './ayudas-cajetin';
import { HASTA, type AccionDeLaPagina } from './ayudas-cajetin';
import { cambiarOpciones, listaDeTiempo, pasar } from './ayudas-escritura';
import { conDispositivo, vencer } from './ayudas-sesion';
import { SintesisFalsa, instalarSintesis } from './sintesis-falsa';

type Modo = 'voz' | 'lector';
type Momento =
  | 'antes del ack'
  | 'antes de que falle'
  | 'antes de publicarse'
  | 'entre el tono y su texto'
  | 'mientras se oye';

interface Cruce {
  modo: Modo;
  api: Awaited<ReturnType<typeof conDispositivo>>['api'];
  falso: FirmwareFalso;
  audio: AudioFalso;
  sintesis: SintesisFalsa;
  /** Todo lo que llegó a la persona, por la voz o por la región, en orden. */
  linea: string[];
}

const PARA_SEGUIR = 'Para continuar, pulse Confirmar.';
/** Mientras los ejercicios no existan, después de los sonidos se vuelve a la entrada. */
const AL_PRINCIPIO = t.T1;
const INVITA = /Toque la celda|tóquela/;
const SESION = /[Ss]esión/;

const casilla = (name: string) => screen.getByRole<HTMLInputElement>('checkbox', { name });
/** Por su texto y no por su rol: son miles de clics, y así la tabla tarda la mitad. Los roles se prueban aparte. */
function clic(nombre: string | RegExp) {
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
}

const pulsar = (accion: AccionDeLaPagina) => async () => void clic(accion);
const desdeOtro = async () => {
  clic(/^Módulo 1/);
  await adelantar(1_000);
  clic(/^Módulo 0/);
};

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
    hasta: HASTA.entrada,
    ir: pulsar('Confirmar'),
    instruccion: t.T36,
    usa: 'Siguiente',
    da: t.T37,
    mueve: 0b111111,
  },
  'un punto': {
    hasta: HASTA['los seis, descritos'],
    ir: pulsar('Siguiente'),
    instruccion: t.T2,
    usa: 'Siguiente',
    da: t.PUNTO_2,
    mueve: 1,
  },
  'una forma': {
    hasta: HASTA['punto 6'],
    ir: pulsar('Siguiente'),
    instruccion: t.T38,
    usa: 'Siguiente',
    da: t.FORMA_123,
    mueve: 0b111,
  },
  'la explicación': {
    hasta: HASTA['punto 6'],
    ir: pulsar('Confirmar'),
    instruccion: t.T5,
    enDirecta: t.T6,
    usa: 'Confirmar',
    da: t.T7,
    mueve: 0,
  },
  'la prueba': {
    hasta: HASTA['explicación'],
    ir: pulsar('Confirmar'),
    instruccion: t.T7,
    usa: 'Confirmar',
    da: t.T8,
    mueve: null,
  },
  'el primer sonido': {
    hasta: HASTA.prueba,
    ir: pulsar('Confirmar'),
    instruccion: t.T8,
    usa: 'Siguiente',
    da: t.T9,
    mueve: null,
    tono: 'acierto',
  },
  'el segundo sonido': {
    hasta: HASTA['primer sonido'],
    ir: pulsar('Siguiente'),
    instruccion: t.T9,
    usa: 'Confirmar',
    da: AL_PRINCIPIO,
    mueve: null,
    tono: 'otra vez',
  },
  'volver a un punto': {
    hasta: HASTA['punto 1'],
    ir: desdeOtro,
    instruccion: t.T2,
    usa: 'Siguiente',
    da: t.PUNTO_2,
    mueve: 1,
    alVolver: true,
  },
  'volver a la explicación': {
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

interface Evento {
  hacer: (cruce: Cruce) => Promise<unknown> | void;
  /** El paso se rehace, o se pidió repetirlo: la instrucción y el tono pueden salir otra vez. */
  rehace?: boolean;
  /** Se repite qué hacer sin rehacer el paso (caso 462), salvo en los sonidos y en la entrada. */
  repite?: boolean;
  directa?: boolean;
  sinSonidos?: boolean;
  /** Lo que se prende y se apaga: cada vez que se activan, el sonido se presenta otra vez. */
  reactiva?: boolean;
  /** No aplica en estos pasos. */
  no?: (paso: string, modo: Modo) => boolean;
}

const OTRO_Y_VOLVER = 'ir a otro módulo y volver';
const apagarLosSonidos = () => void fireEvent.click(casillaDeSonidos());

const EVENTOS: Record<string, Evento> = {
  'apagar los números': {
    hacer: () => void fireEvent.click(casilla('Decir el número de cada punto')),
  },
  'cambiar el tiempo': {
    hacer: () => void fireEvent.change(listaDeTiempo(), { target: { value: '5' } }),
  },
  'cambiar la orientación': {
    hacer: () => clic('Directa, sin espejo'),
    directa: true,
    repite: true,
  },
  'elegir la misma orientación': { hacer: () => clic('Pizarra, en espejo') },
  'apagar los sonidos': { hacer: apagarLosSonidos, sinSonidos: true },
  'apagar y encender enseguida los sonidos': {
    hacer: () => {
      apagarLosSonidos();
      apagarLosSonidos();
    },
    reactiva: true,
  },
  'apagar los sonidos y encenderlos después': {
    hacer: async () => {
      apagarLosSonidos();
      await pasar(700);
      apagarLosSonidos();
    },
    reactiva: true,
  },
  'cambiar de modo': {
    hacer: ({ modo }) =>
      clic(modo === 'voz' ? 'Usar mi lector de pantalla' : 'Usar la voz del sitio'),
  },
  'cambiar la orientación y elegir un módulo cerrado': {
    hacer: () => {
      clic('Directa, sin espejo');
      clic(/^Módulo 2/);
    },
    directa: true,
    repite: true,
  },
  'elegir un módulo cerrado': { hacer: () => clic(/^Módulo 2/) },
  'elegir el módulo 0 otra vez': { hacer: () => clic(/^Módulo 0/), rehace: true },
  [OTRO_Y_VOLVER]: {
    hacer: async () => {
      clic(/^Módulo 1/);
      await pasar(300);
      clic(/^Módulo 0/);
    },
    rehace: true,
  },
  'abrir Menú y seguir': {
    hacer: async () => {
      clic('Menú');
      await pasar(100);
      clic('Confirmar');
    },
    rehace: true,
    no: (paso) => paso === 'la entrada', // allí Menú sale sin preguntar (caso 426)
  },
  'que la placa se reinicie': {
    hacer: async ({ falso }) => {
      falso.reiniciar();
      await pasar(500);
    },
    rehace: true,
  },
  'retirar el cable y reconectar': {
    hacer: async ({ falso }) => {
      falso.desconectarCable();
      await pasar(1_200);
      clic('Reconectar');
      await pasar(1_000);
    },
    rehace: true,
  },
  'que venza la sesión': { hacer: ({ api }) => vencer(api) },
  'que falle la voz': {
    hacer: ({ sintesis }) => {
      if (sintesis.sonando) sintesis.fallar();
    },
    no: (_paso, modo) => modo === 'lector',
  },
};

/** Los momentos que existen en cada paso. */
function momentosDe({ mueve, tono, alVolver }: Paso, modo: Modo): Momento[] {
  return [
    ...(mueve !== null ? (['antes del ack'] as const) : []),
    ...(mueve ? (['antes de que falle'] as const) : []),
    'antes de publicarse',
    ...(tono && !alVolver ? (['entre el tono y su texto'] as const) : []),
    ...(tono && alVolver && modo === 'voz' ? (['entre el tono y su texto'] as const) : []),
    'mientras se oye',
  ];
}

async function preparar(modo: Modo, { hasta }: Paso, esLaEntrada: boolean): Promise<Cruce> {
  const audio = instalarAudio();
  const sintesis = instalarSintesis(new SintesisFalsa());
  sintesis.terminaSola = true;
  sintesis.numerosAparte = false;
  const { api, falso } = await conDispositivo({ modo });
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
function crearCelda({ falso, linea }: Cruce, aMano: boolean) {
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
const principioDe = (texto: string) => texto.slice(0, 60);
const cuantas = (linea: readonly string[], texto: string) =>
  linea.join(' ').split(texto).length - 1;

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
    momento === 'mientras se oye' || (momento === 'antes del ack' && noEsperaAlAck),
  );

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
  const alFinal = oido.filter((frase) => frase !== t.NO_BAJO && !SESION.test(frase));

  // 1. La última frase es la instrucción del paso como quedó.
  const fallo = como === 'falla' && paso.mueve;
  const calladoAqui = paso.tono !== undefined && evento.sinSonidos === true;
  let esperada = (evento.directa && paso.enDirecta) || paso.instruccion;
  if (calladoAqui) esperada = PARA_SEGUIR;
  if (fallo) esperada = t.NO_RESPONDIO;
  const dicho = alFinal.join(' ');
  const empieza = principioDe(esperada);
  expect(cuantas(alFinal, empieza), `«${esperada}» en ${dicho}`).toBeGreaterThan(0);
  const desdeLaUltima = dicho.slice(dicho.lastIndexOf(empieza));
  // Una confirmación pedida mientras se oye la instrucción la corta y queda al final: la instrucción ya llegó.
  const cambiaElSonido = paso.tono && (evento.reactiva === true || evento.sinSonidos === true);
  const laCorta = yaSeOyo && !evento.rehace && !cambiaElSonido;
  if (!laCorta) expect(desdeLaUltima, dicho).toBe(esperada);
  else expect(desdeLaUltima.replace(esperada, '')).not.toMatch(/pulse (Siguiente|Confirmar)/);
  if (paso.tono && !calladoAqui) expect(alFinal.at(-1)).not.toContain(PARA_SEGUIR);

  // 2. Nada salió dos veces sin que se pidiera o el paso se rehiciera.
  const otraVez = evento.rehace === true || evento.repite === true || evento.reactiva === true;
  expect(cuantas(linea, empieza), dicho).toBeLessThanOrEqual(yaSeOyo && otraVez ? 2 : 1);
  // Al volver desde otro módulo ya se había ido y vuelto una vez: lo que se dice al hacerlo sale otra vez.
  const vaDosVeces = paso.alVolver === true && evento === EVENTOS[OTRO_Y_VOLVER];
  const sueltas = linea.filter((frase) => !esperada.includes(frase));
  for (const frase of new Set(sueltas)) {
    const suVez = vaDosVeces && /^(Módulo 1|Volvió)/.test(frase) ? 2 : 1;
    expect(sueltas.filter((otra) => otra === frase).length, dicho).toBeLessThanOrEqual(suVez);
  }
  if (paso.tono) {
    const suenaOtraVez = evento.rehace === true || evento.reactiva === true;
    expect(audio.sonidos.length).toBeLessThanOrEqual(suenaOtraVez ? 2 : 1);
    if (!calladoAqui) expect(audio.sonidos.length).toBeGreaterThan(0);
    expect(new Set(audio.sonidos).size).toBeLessThanOrEqual(1);
  } else expect(audio.sonidos).toEqual([]);

  // 3. No se invitó a tocar tras una falla.
  if (fallo) expect(linea.filter((frase) => INVITA.test(frase))).toEqual([]);

  // 4. Lo que pide funciona: el botón que nombra hace lo que dice.
  cambiarOpciones(falso, { responderAck: true });
  linea.length = 0;
  clic(fallo ? 'Repetir' : calladoAqui ? 'Confirmar' : paso.usa);
  await pasar(1_500);
  const tras = [...linea, document.querySelector('p.anuncio')?.textContent ?? ''].join(' ');
  const sinOtroSonido = evento.sinSonidos === true && [t.T8, t.T9].includes(paso.da);
  let da = calladoAqui || sinOtroSonido ? AL_PRINCIPIO : paso.da;
  if (fallo) da = paso.instruccion;
  expect(tras).toContain(da);
  expect(tras).not.toContain(t.T33);
}

/** Va en un archivo por modo para que corran a la vez. */
export function probarLaTabla(modo: Modo) {
  const cruces = Object.entries(PASOS).flatMap(([nombre, paso]) =>
    momentosDe(paso, modo).flatMap((momento) =>
      Object.entries(EVENTOS)
        .filter(([, evento]) => !evento.no?.(nombre, modo))
        .map(([que, evento]) => [nombre, momento, que, evento] as const),
    ),
  );
  describe(`RF-44: tabla de cruces del módulo 0, con ${modo}`, () => {
    it.each(cruces)('en %s, %s: %s', async (nombre, momento, _que, evento) => {
      await cruzar(modo, nombre, momento, evento);
    });
  });
}
