// RF-44, casos 338, 405, 425 y 441: un aviso que no se puede perder no se pierde al salir del módulo 0. La tabla cruza
// cada aviso, sonando y en espera, con cada forma de salir, en los dos modos. Un aviso o una salida nuevos se agregan
// aquí. Después de salir se exige exactamente lo que se debe oír: el aviso y la entrada, una vez y sin cortes.
//
// No hay filas de los cruces que no existen: la conexión es lo más urgente, así que nunca espera a otro mensaje; desde
// el final, Confirmar no sale hasta oír la instrucción, que va después del aviso de conexión (caso 421); y en el final
// no se dice que la celda no bajó: se dice al salir (caso 441, en `modulo-cero-final`). Con el lector, «en espera» es
// narrado y todavía sin llegar a la región: lo ya publicado no se puede retener.
import { cleanup, fireEvent } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { problema } from './api-falsa';
import { adelantar, usarRelojSimulado } from './ayudas';
import * as t from './ayudas-cajetin';
import { HASTA, responder, usarEnseguida } from './ayudas-cajetin';
import { cambiarOpciones, confirmar, fallar, pasar, pulsar } from './ayudas-escritura';
import { boton } from './ayudas-modulo';
import { vencer } from './ayudas-sesion';
import { clic, preparar, type Cruce, type Modo } from './tabla-modulo-cero';

usarRelojSimulado();
vi.setConfig({ testTimeout: 30_000 });
beforeEach(() => void t.conElOrdenFijo());
afterEach(() => {
  cleanup();
  localStorage.clear();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const SE_CERRO =
  'Su sesión ya no está abierta. Puede seguir practicando. Para usar su cuenta, entre otra vez.';
const SIN_COMPROBAR =
  'No se pudo comprobar su sesión. Puede seguir practicando. Para cerrar la sesión, vuelva a comprobarla.';
const LISTO = 'Dispositivo listo.';
const SIN_RESPONDER = { responderAck: false };
/** Lo que el sitio repite un aviso de la sesión si no alcanza a oírse. */
const REINTENTO_MS = 2_000;

type Salida = 'la lista' | 'el final';
type Estado = 'sonando' | 'en espera';

const SALIR: Record<Salida, () => void> = {
  'la lista': () => usarEnseguida(boton(/^Módulo 1/)),
  'el final': () => usarEnseguida(boton('Confirmar')),
};

/** Hasta donde se puede salir de esa forma, sin nada por oír. Con la voz, cada frase la termina la prueba. */
async function llegar(modo: Modo, salida: Salida): Promise<Cruce> {
  const cruce = await preparar(modo, { hasta: HASTA['aviso de buscar'] }, false);
  await pasar(4_000);
  if (salida === 'el final') {
    await t.buscar(cruce.falso);
    await pulsar(cruce.falso, 2); // termina el descanso
    await pasar(t.loQueTardaEnLeerse(t.T18) + 600);
    await responder(cruce.falso, 3, 4, 5, 6, 1, 2);
  }
  await pasar(12_000);
  cruce.sintesis.terminaSola = false;
  cruce.falso.recibidos.length = 0;
  return cruce;
}

/** Algo del módulo 0 que se está oyendo, para que el aviso espere detrás. */
const ocupar = async ({ modo }: Cruce) => {
  clic(/^Módulo 2/);
  if (modo === 'voz') await pasar(200);
};
/** Con la voz, el aviso espera detrás de lo que suena. Con el lector, se acaba de narrar y no llega a la región. */
async function hastaQueEspere({ modo, linea }: Cruce, texto: string) {
  if (modo === 'voz') {
    await pasar(300);
    return;
  }
  const publicado = () => linea.join(' ').includes(texto);
  for (let i = 0; i < 300 && !(t.region() === '' || publicado()); i += 1) await adelantar(10);
  expect(publicado(), 'el aviso ya se había publicado').toBe(false);
}
async function hastaQueSuene({ modo, sintesis, linea }: Cruce, texto: string) {
  for (let i = 0; i < 20 && modo === 'voz' && !texto.startsWith(sintesis.sonando || '·'); i += 1) {
    if (sintesis.sonando) sintesis.terminar();
    await pasar(50);
  }
  for (let i = 0; i < 300 && modo === 'lector' && !linea.join(' ').includes(texto); i += 1)
    await adelantar(10);
  const suena = modo === 'voz' ? sintesis.sonando : linea.at(-1)!;
  expect(suena !== '' && texto.startsWith(suena), suena).toBe(true);
}

interface Aviso {
  texto: string;
  /** Lo provoca: queda en espera si algo suena. */
  provocar: (cruce: Cruce) => Promise<unknown>;
  /** Solo con estas formas de salir. */
  salidas?: readonly Salida[];
  estados?: readonly Estado[];
  /** Si esperaba, sale después de la entrada: se vuelve a pedir en cuanto se sale. */
  siEsperaba?: 'después';
}

/** El navegador guarda la página y la recupera. La consulta falla, pero tarda: entretanto se pide otra cosa. */
function recuperarSinRespuesta({ api }: Cruce) {
  api.responde.GET = () =>
    new Promise((resolver) => window.setTimeout(() => resolver(problema(500)), 300));
  for (const tipo of ['pagehide', 'pageshow'])
    fireEvent(window, new PageTransitionEvent(tipo, { persisted: true }));
}

/** El aviso de la sesión se narra y otro mensaje lo quita, cuatro veces: solo queda un intento. */
async function agotarLosIntentos(cruce: Cruce) {
  await ocupar(cruce);
  await vencer(cruce.api);
  for (let intento = 1; intento < 5; intento += 1) {
    await hastaQueEspere(cruce, SE_CERRO);
    await ocupar(cruce);
    await pasar(REINTENTO_MS - (cruce.modo === 'voz' ? 200 : 100));
  }
}

/** Con la voz, termina todo lo que suena. */
async function oirlo({ sintesis }: Cruce) {
  for (let i = 0; i < 20 && sintesis.sonando; i += 1) {
    sintesis.terminar();
    await pasar(50);
  }
  await pasar(700);
}
/** Sale por Menú, y la bajada falla mientras se oye que el módulo quedó en pausa. */
async function salirPorMenuSinBajar(cruce: Cruce) {
  cambiarOpciones(cruce.falso, SIN_RESPONDER);
  for (const accion of ['Menú', 'Siguiente']) {
    clic(accion);
    await pasar(200);
    await oirlo(cruce);
  }
  clic('Confirmar');
  await pasar(300);
  await fallar(cruce.falso);
}

const AVISOS: Record<string, Aviso> = {
  'la sesión se cerró': {
    texto: SE_CERRO,
    provocar: (cruce) => ocupar(cruce).then(() => vencer(cruce.api)),
  },
  'la sesión se cerró, en el último intento': { texto: SE_CERRO, provocar: agotarLosIntentos },
  'la sesión quedó sin comprobar': {
    texto: SIN_COMPROBAR,
    // Guardar la página lo calla todo: lo que lo hace esperar se pide después.
    provocar: async (cruce) => {
      recuperarSinRespuesta(cruce);
      await ocupar(cruce);
      await pasar(250);
    },
  },
  'la celda no confirmó que bajó': {
    texto: t.NO_BAJO,
    provocar: salirPorMenuSinBajar,
    salidas: ['la lista'],
    siEsperaba: 'después',
  },
  'el dispositivo volvió': {
    texto: LISTO,
    provocar: async ({ falso }) => {
      falso.reiniciar();
      await pasar(10);
    },
    salidas: ['la lista'],
    estados: ['sonando'],
  },
};

const SALIDAS: readonly Salida[] = ['la lista', 'el final'];
const ESTADOS: readonly Estado[] = ['sonando', 'en espera'];

/** Lo que se corta mientras suena o antes de sonar. */
function anotarLoCortado({ sintesis }: Cruce): string[] {
  const cortadas: string[] = [];
  const { cancel } = sintesis;
  sintesis.cancel = () => {
    if (sintesis.sonando) cortadas.push(sintesis.sonando);
    cancel();
  };
  return cortadas;
}

/** Sale y oye todo lo que falte. Devuelve lo que se oye desde `desde`, y lo que se cortó o se pidió desde la salida. */
async function salirYOir(cruce: Cruce, salida: Salida, desde: number) {
  const { sintesis, linea } = cruce;
  const cortadas = anotarLoCortado(cruce);
  sintesis.pedidas.length = 0;
  const habia = linea.length;
  SALIR[salida]();
  await pasar(300);
  const suena = sintesis.sonando;
  sintesis.terminaSola = true;
  if (sintesis.sonando) sintesis.terminar();
  await pasar(20_000);
  const alSalir = linea.slice(habia).join(' ');
  return { dicho: linea.slice(desde).join(' '), alSalir, cortadas, suena };
}

const filas = (['voz', 'lector'] as const).flatMap((modo) =>
  Object.entries(AVISOS).flatMap(([cual, { salidas = SALIDAS, estados = ESTADOS }]) =>
    salidas.flatMap((salida) => estados.map((estado) => [modo, cual, estado, salida] as const)),
  ),
);

describe('RF-44: ningún aviso que no se puede perder se pierde al salir del módulo 0', () => {
  it.each(filas)('con %s: %s, %s, al salir por %s', async (modo, cual, estado, salida) => {
    const { texto, provocar, siEsperaba } = AVISOS[cual]!;
    const cruce = await llegar(modo, salida);
    const { linea, sintesis } = cruce;
    await provocar(cruce);
    if (estado === 'sonando') await hastaQueSuene(cruce, texto);
    else await hastaQueEspere(cruce, texto);
    const suena = estado === 'sonando';
    if (!suena) expect(linea.join(' ')).not.toContain(texto);
    const enPartes = modo === 'voz' && suena;
    if (enPartes) expect(linea.at(-1)).toBe(sintesis.sonando);

    const {
      dicho,
      cortadas,
      suena: alSalir,
    } = await salirYOir(cruce, salida, linea.length - (suena ? 1 : 0));
    // Con el lector «en espera» ya salía: es el que va primero.
    const despues = siEsperaba === 'después' && !suena && modo === 'voz';
    const entrada = t.ENTRADA_AL_1;
    expect(dicho).toBe(despues ? `${entrada} ${texto}` : `${texto} ${entrada}`);
    const importan = `${texto} ${entrada}`;
    expect(cortadas.filter((frase) => importan.includes(frase))).toEqual([]);
    expect(importan).toContain(alSalir); // lo del módulo 0 que sonaba se calló
  });

  it.each(['confirma', 'falla'])(
    'RF-04: salir baja la celda, y calla lo de la bajada anterior pero no lo de la sesión; esta vez %s',
    async (como) => {
      const cruce = await preparar('voz', { hasta: HASTA['punto 6'] }, false);
      const { falso, api, sintesis, linea } = cruce;
      sintesis.terminaSola = false;
      cambiarOpciones(falso, SIN_RESPONDER);
      clic('Confirmar'); // la explicación de los botones, que baja la celda
      await pasar(200);
      await fallar(falso);
      await hastaQueSuene(cruce, t.NO_BAJO);
      await vencer(api);
      const habia = linea.length;
      const { cancel } = sintesis;
      const cortadas = vi.fn();
      sintesis.cancel = () => {
        cortadas(sintesis.sonando);
        cancel();
      };
      SALIR['la lista']();
      await pasar(100);
      expect(cortadas).toHaveBeenCalledWith(t.NO_BAJO);
      await (como === 'confirma' ? confirmar : fallar)(falso);
      sintesis.terminaSola = true;
      if (sintesis.sonando) sintesis.terminar();
      await pasar(15_000);
      const final = como === 'confirma' ? '' : ` ${t.NO_BAJO}`;
      expect(linea.slice(habia).join(' ')).toBe(`${SE_CERRO} ${t.ENTRADA_AL_1}${final}`);
    },
  );
});

describe('RF-44, L2: cerrar el módulo 0 no vuelve a narrar lo que le faltaba', () => {
  it.each(['confirma', 'falla'])(
    'el resultado suena solo, la celda %s, y la sesión vence',
    async (como) => {
      const cruce = await llegar('voz', 'la lista');
      const { falso, api, sintesis, linea } = cruce;
      sintesis.terminaSola = true;
      await t.buscar(falso);
      await pulsar(falso, 2);
      await pasar(4_000);
      sintesis.terminaSola = false;
      cambiarOpciones(falso, SIN_RESPONDER);
      await pulsar(falso, 2); // se pedía el 3
      await pasar(100);
      clic(/^Módulo 2/);
      await pasar(200);
      for (let i = 0; i < 20 && !t.t21(2, 3).startsWith(sintesis.sonando || '·'); i += 1) {
        sintesis.terminar();
        await pasar(50);
      }
      expect(t.t21(2, 3).startsWith(sintesis.sonando)).toBe(true);
      if (como === 'confirma') await confirmar(falso);
      else await fallar(falso);
      await vencer(api);
      expect(t.t21(2, 3)).toContain(sintesis.sonando);
      cambiarOpciones(falso, { responderAck: true });
      const escrito: string[] = [];
      const parrafo = document.querySelector('p.anuncio')!;
      new MutationObserver(() => escrito.push(parrafo.textContent)).observe(parrafo, {
        childList: true,
        characterData: true,
        subtree: true,
      });
      const { alSalir, cortadas } = await salirYOir(cruce, 'la lista', linea.length);
      expect(alSalir).toBe(`${SE_CERRO} ${t.ENTRADA_AL_1}`);
      expect(sintesis.pedidas.join(' ')).toBe(alSalir);
      expect(escrito.filter((texto) => ![SE_CERRO, t.ENTRADA_AL_1, ''].includes(texto))).toEqual(
        [],
      );
      expect(cortadas.every((frase) => t.t21(2, 3).includes(frase))).toBe(true);
    },
  );
});
