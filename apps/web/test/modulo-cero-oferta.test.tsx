// RF-44: dejar un punto o seguir intentándolo, y la vuelta final. Los números son los de los casos aprobados
// de F8 (sitio).
import { act, cleanup, fireEvent, within } from '@testing-library/react';
import axe from 'axe-core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { usarRelojSimulado } from './ayudas';
import {
  cambiarOpciones,
  confirmar,
  fallar,
  ordenes,
  pasar,
  presionar,
  pulsar,
  soltar,
  tecla,
} from './ayudas-escritura';
import * as t from './ayudas-cajetin';
import {
  acertar,
  enElPrimerPunto,
  enElPrimerPuntoConVoz,
  fallarHastaLaOferta,
  loQueTardaEnLeerse,
  t11,
  t13,
  t17,
  t42,
  usar,
  usarEnseguida,
} from './ayudas-cajetin';
import { boton } from './ayudas-modulo';

usarRelojSimulado();
vi.setConfig({ testTimeout: 30_000 });
beforeEach(() => void t.conElOrdenFijo());
afterEach(() => {
  cleanup();
  localStorage.clear();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

/** Con el orden fijo salen el 2, el 3, el 4, el 5, el 6 y el 1. */
const PUNTO_1 = 0b000001;
const PUNTO_2 = 0b000010;
const PUNTO_3 = 0b000100;
const TERCER_ERROR = `Marcó el punto cinco. El que está levantado es el dos. ${t.T16}`;
const ESPERA_T17 = loQueTardaEnLeerse(t17(2)) + 300;

/** Las dos opciones, como se ven escritas; null si no hay una oferta. */
const opcionesEscritas = () =>
  within(t.seccion())
    .queryByRole('list', { name: 'Opciones' })
    ?.textContent?.match(/Opción \d de 2: [^.]+\./g) ?? null;
const opcionActual = () =>
  t.seccion().querySelector('.opciones-al-buscar [aria-current="true"]')?.textContent ?? null;

/** Ya se ofreció dejar el primer punto, que sigue arriba. */
async function conLaOferta() {
  const todo = await enElPrimerPunto();
  await fallarHastaLaOferta(todo.falso);
  await pasar(300);
  return todo;
}

/** La oferta está puesta, y la celda no levantó el punto al volver a conectar (caso 461). */
async function conLaOfertaYSinElPunto() {
  const todo = await conLaOferta();
  cambiarOpciones(todo.falso, { responderAck: false });
  todo.falso.reiniciar();
  await pasar(1_200);
  await fallar(todo.falso);
  await pasar(1_500);
  expect(todo.anuncios.at(-1)).toBe(`La celda no respondió. ${t.T16}`);
  todo.anuncios.length = 0;
  todo.falso.recibidos.length = 0;
  todo.audio.notas.length = 0;
  return todo;
}

describe('RF-44, casos 357, 433 y 434: la oferta', () => {
  it('357: el tercer error seguido dice cuál es y ofrece dejarlo, sin mover la celda', async () => {
    const { falso, anuncios } = await enElPrimerPunto();
    expect(opcionesEscritas()).toBeNull();
    await fallarHastaLaOferta(falso);
    expect(anuncios).toEqual([t42(5), t13(5, 2), TERCER_ERROR]);
    expect(ordenes(falso)).toEqual([]);
    expect(t.cuatroBotones()).toEqual([...t.CUATRO]);
    expect(opcionesEscritas()).toEqual([
      'Opción 1 de 2: seguir intentando.',
      'Opción 2 de 2: dejar este punto para después.',
    ]);
    expect(opcionActual()).toMatch(/^Opción 1/);
    const { violations } = await axe.run(t.seccion());
    expect(violations).toEqual([]);
  });

  it('433: el foco se queda donde esté, y las teclas siguen respondiendo', async () => {
    const { falso, anuncios } = await enElPrimerPunto();
    act(() => t.area().focus());
    await fallarHastaLaOferta(falso);
    expect(document.activeElement).toBe(t.area());
    tecla('keyDown', 'd');
    tecla('keyUp', 'd');
    await pasar(400);
    expect(anuncios.at(-1)).toBe(t11(2));
  });

  it('434: Siguiente alterna y Repetir relee, sin mover la celda', async () => {
    const { usuario, falso, anuncios } = await conLaOferta();
    anuncios.length = 0;
    await usar(usuario, 'Siguiente');
    expect(opcionActual()).toMatch(/^Opción 2/);
    await usar(usuario, 'Repetir', 'Siguiente', 'Repetir');
    expect(anuncios).toEqual([t.T16_DEJAR, t.T16_DEJAR, t.T16, t.T16]);
    expect(ordenes(falso)).toEqual([]);
  });

  it('434: con la voz, alternar corta la opción que se oía', async () => {
    const { usuario, falso, sintesis } = await enElPrimerPuntoConVoz();
    await fallarHastaLaOferta(falso);
    expect(TERCER_ERROR.startsWith(sintesis.sonando!)).toBe(true); // un texto largo se dice por frases
    await usar(usuario, 'Siguiente');
    expect(sintesis.sonando).toBe(t.T16_DEJAR);
  });

  it('421: antes de que salga la oferta no se elige nada', async () => {
    const { falso, anuncios } = await enElPrimerPunto();
    await pulsar(falso, 5);
    await pasar(450);
    await pulsar(falso, 5);
    await pasar(450);
    await pulsar(falso, 5);
    usarEnseguida(boton('Siguiente'));
    usarEnseguida(boton('Confirmar'));
    await pasar(1_000);
    expect(anuncios.slice(2)).toEqual([TERCER_ERROR]);
  });

  it('las opciones escritas se ocultan con la pregunta de Menú y vuelven al seguir', async () => {
    const { usuario, anuncios } = await conLaOferta();
    await usar(usuario, 'Menú');
    expect(opcionesEscritas()).toBeNull();
    await usar(usuario, 'Confirmar');
    expect(opcionesEscritas()).not.toBeNull();
    expect(anuncios.at(-1)).toBe(t.T16);
  });

  it('445: la cuenta no cambia con Repetir, Menú ni otra orientación', async () => {
    const { usuario, falso, anuncios } = await enElPrimerPunto();
    await pulsar(falso, 5);
    await pasar(450);
    await usar(usuario, 'Repetir', 'Menú', 'Confirmar');
    await pulsar(falso, 5);
    await pasar(450);
    await usuario.click(boton('Directa, sin espejo'));
    await usuario.click(boton('Pizarra, en espejo'));
    await pasar(3_000);
    await pulsar(falso, 5);
    await pasar(450);
    expect(anuncios.at(-1)).toBe(TERCER_ERROR);
  });
});

describe('RF-44, caso 357 y P73: la oferta con la celda en camino', () => {
  async function tercerErrorEnCamino() {
    const todo = await enElPrimerPunto();
    await pulsar(todo.falso, 5);
    await pasar(450);
    await pulsar(todo.falso, 5);
    await pasar(450);
    cambiarOpciones(todo.falso, { responderAck: false });
    todo.anuncios.length = 0;
    await presionar(todo.falso, 5);
    usarEnseguida(boton('Repetir'));
    await pasar(50);
    await soltar(todo.falso, 5);
    await pasar(500);
    expect(todo.anuncios).toEqual([
      `Marcó el punto cinco. El que buscamos es el dos. ${t.T16_EN_CAMINO}`,
    ]);
    return todo;
  }

  it('dice la oferta corta, y tras el `ack` no la repite: los botones ya cuentan', async () => {
    const { usuario, falso, anuncios } = await tercerErrorEnCamino();
    await usar(usuario, 'Repetir');
    expect(anuncios.slice(1)).toEqual([t.T16_EN_CAMINO]);
    await pulsar(falso, 2);
    await confirmar(falso);
    await pasar(1_000);
    expect(anuncios).toHaveLength(2);
    await pulsar(falso, 2);
    await pasar(400);
    expect(anuncios.at(-1)).toBe(t11(2));
  });

  it('435: la opción 1 espera al `ack` para decir cuál está levantado', async () => {
    const { usuario, falso, anuncios } = await tercerErrorEnCamino();
    await usar(usuario, 'Confirmar');
    expect(anuncios).toHaveLength(1);
    expect(opcionesEscritas()).toBeNull();
    await confirmar(falso);
    await pasar(300);
    expect(anuncios.slice(1)).toEqual([t.seDijo(2)]);
  });

  it('si la celda falla, la oferta sale otra vez, con el aviso', async () => {
    const { falso, anuncios } = await tercerErrorEnCamino();
    await fallar(falso);
    await pasar(1_000);
    expect(anuncios.slice(1)).toEqual([`La celda no respondió. ${t.T16}`]);
  });
});

describe('RF-44, casos 359, 360, 432, 435 y 455: elegir', () => {
  it('435: la opción 1 cierra la oferta y dice cuál está levantado, sin mover la celda', async () => {
    const { usuario, falso, anuncios } = await conLaOferta();
    await usar(usuario, 'Confirmar');
    expect(anuncios.at(-1)).toBe(t.seDijo(2));
    expect(ordenes(falso)).toEqual([]);
    expect(opcionesEscritas()).toBeNull();
  });

  it('455 y 445: después de cerrarla, sigue diciendo cuál es, y se ofrece cada tres errores', async () => {
    const { usuario, falso, anuncios } = await conLaOferta();
    await usar(usuario, 'Confirmar');
    anuncios.length = 0;
    await fallarHastaLaOferta(falso);
    expect(anuncios).toEqual([t13(5, 2), t13(5, 2), TERCER_ERROR]);
  });

  it('432: el foco va al área antes de que salga el texto, solo si estaba en los cuatro botones', async () => {
    const { usuario, anuncios, falso } = await conLaOferta();
    anuncios.length = 0;
    usarEnseguida(boton('Siguiente'));
    await pasar(400);
    expect(document.activeElement).toBe(boton('Siguiente'));
    await usar(usuario, 'Siguiente');
    anuncios.length = 0;
    usarEnseguida(boton('Confirmar'));
    expect(document.activeElement).toBe(t.area());
    expect(anuncios).toEqual([]);
    await pasar(400);
    await fallarHastaLaOferta(falso);
    act(() => boton(/^Módulo 1/).focus());
    fireEvent.click(boton('Confirmar')); // sin mover el foco, como un lector de pantalla
    await pasar(400);
    expect(document.activeElement).toBe(boton(/^Módulo 1/));
  });

  it('432: también al dejar el punto, y al seguir practicando desde Menú', async () => {
    const { usuario } = await conLaOferta();
    await usar(usuario, 'Menú', 'Confirmar');
    expect(document.activeElement).toBe(t.area());
    await usar(usuario, 'Siguiente');
    usarEnseguida(boton('Confirmar'));
    expect(document.activeElement).toBe(t.area());
  });

  it('359: la opción 2 deja el punto: T17 sin tono y, tras la espera, el siguiente', async () => {
    const { usuario, falso, anuncios, audio } = await conLaOferta();
    await usar(usuario, 'Siguiente');
    anuncios.length = 0;
    audio.notas.length = 0;
    await usar(usuario, 'Confirmar');
    expect(anuncios).toEqual([t17(2)]);
    expect(ordenes(falso)).toEqual([]);
    expect(opcionesEscritas()).toBeNull();
    await pasar(ESPERA_T17);
    expect(anuncios).toEqual([t17(2), t.T12]);
    expect(ordenes(falso)).toEqual([PUNTO_3]);
    expect(audio.sonidos).toEqual([]);
  });

  it('360: un botón que cuenta cierra la oferta al presionar, sin decir nada, y es una respuesta', async () => {
    const { falso, anuncios } = await conLaOferta();
    anuncios.length = 0;
    await presionar(falso, 6);
    await pasar(1_000);
    expect(opcionesEscritas()).toBeNull();
    expect(anuncios).toEqual([]);
    await soltar(falso, 6);
    await pasar(450);
    expect(anuncios).toEqual([t13(6, 2)]);
  });

  it('360: si la protección lo ignora, la oferta sigue puesta', async () => {
    const { falso, anuncios } = await enElPrimerPunto();
    await pulsar(falso, 5);
    await pasar(450);
    await pulsar(falso, 5);
    await pasar(450);
    await pulsar(falso, 5);
    await pasar(100);
    await pulsar(falso, 2); // todavía no sale el texto del tercer error
    await pasar(600);
    expect(opcionesEscritas()).not.toBeNull();
    expect(anuncios.slice(2)).toEqual([TERCER_ERROR]);
  });
});

describe('RF-44, caso 461: la oferta cuando la celda no levantó el punto', () => {
  it('Repetir relee la opción y Siguiente alterna, sin «no respondió»', async () => {
    const { usuario, falso, anuncios } = await conLaOfertaYSinElPunto();
    await usar(usuario, 'Repetir', 'Siguiente', 'Siguiente');
    expect(anuncios).toEqual([t.T16, t.T16_DEJAR, t.T16]);
    expect(ordenes(falso)).toEqual([]);
  });

  it('la opción 1 intenta levantarlo: si confirma, dice cuál es', async () => {
    const { usuario, falso, anuncios } = await conLaOfertaYSinElPunto();
    await usar(usuario, 'Confirmar');
    expect(ordenes(falso)).toEqual([PUNTO_2]);
    expect(anuncios).toEqual([]);
    await confirmar(falso);
    await pasar(300);
    expect(anuncios).toEqual([t.seDijo(2)]);
  });

  it('si otra vez no confirma, la oferta sale de nuevo con el aviso', async () => {
    const { usuario, falso, anuncios } = await conLaOfertaYSinElPunto();
    await usar(usuario, 'Confirmar');
    await fallar(falso);
    await pasar(300);
    expect(anuncios).toEqual([`La celda no respondió. ${t.T16}`]);
    expect(opcionesEscritas()).not.toBeNull();
  });

  it('un botón de puntos hace lo mismo que la opción 1: no suena ni es una respuesta', async () => {
    const { falso, anuncios, audio } = await conLaOfertaYSinElPunto();
    await presionar(falso, 2);
    await pasar(100);
    expect(ordenes(falso)).toEqual([PUNTO_2]);
    await confirmar(falso);
    await soltar(falso, 2);
    await pasar(500);
    expect(anuncios).toEqual([t.seDijo(2)]);
    expect(audio.sonidos).toEqual([]);
  });

  it('la opción 2 lo deja', async () => {
    const { usuario, falso, anuncios } = await conLaOfertaYSinElPunto();
    cambiarOpciones(falso, { responderAck: true });
    await usar(usuario, 'Siguiente', 'Confirmar');
    await pasar(ESPERA_T17);
    expect(anuncios).toEqual([t.T16_DEJAR, t17(2), t.T12]);
    expect(ordenes(falso)).toEqual([PUNTO_3]);
  });
});

describe('RF-44, casos 362 a 364 y 455: la vuelta final', () => {
  const salirDeLaPagina = () => act(() => void window.dispatchEvent(new Event('pagehide')));

  /** Deja solo el punto 1, el último: la vuelta final empieza con el que ya está arriba (caso 363). */
  async function dejarElUltimo() {
    const todo = await enElPrimerPunto();
    for (const punto of [2, 3, 4, 5, 6]) await acertar(todo.falso, punto);
    await fallarHastaLaOferta(todo.falso);
    await usar(todo.usuario, 'Siguiente');
    todo.falso.recibidos.length = 0;
    todo.anuncios.length = 0;
    cambiarOpciones(todo.falso, { responderAck: false });
    await usar(todo.usuario, 'Confirmar');
    await pasar(ESPERA_T17);
    expect(todo.anuncios).toEqual([t17(1)]);
    expect(ordenes(todo.falso)).toEqual([0]);
    return todo;
  }

  it('362 y 455: el que se dejó sale una vez más, sin nombrarlo y con la cuenta en cero', async () => {
    const { usuario, falso, anuncios } = await conLaOferta();
    await usar(usuario, 'Siguiente', 'Confirmar');
    await pasar(ESPERA_T17);
    for (const punto of [3, 4, 5, 6]) await acertar(falso, punto);
    falso.recibidos.length = 0;
    await acertar(falso, 1);
    expect(ordenes(falso)).toEqual([PUNTO_2]);
    expect(anuncios.at(-1)).toBe(t.T15_UNO);
    await pulsar(falso, 5);
    await pasar(450);
    expect(anuncios.at(-1)).toBe(t42(5));
    await usar(usuario, 'Repetir');
    expect(anuncios.at(-1)).toBe(t.T10B_CORTO);
  });

  it('363: el que ya está arriba baja y vuelve a subir; se invita tras el segundo `ack`', async () => {
    const { falso, anuncios } = await dejarElUltimo();
    await confirmar(falso);
    await pasar(300);
    expect(ordenes(falso)).toEqual([0, PUNTO_1]);
    expect(anuncios).toEqual([t17(1)]);
    await confirmar(falso);
    await pasar(300);
    expect(anuncios).toEqual([t17(1), t.T15_UNO]);
  });

  it('363: si no confirma que bajó, se levanta igual y no se avisa', async () => {
    const { falso, anuncios } = await dejarElUltimo();
    await fallar(falso);
    await pasar(300);
    expect(ordenes(falso)).toEqual([0, PUNTO_1]);
    await confirmar(falso);
    await pasar(1_000);
    expect(anuncios).toEqual([t17(1), t.T15_UNO]);
  });

  it('363: si se calló todo con la bajada en camino, lo levanta igual, callado; Repetir lo retoma', async () => {
    const { usuario, falso, anuncios } = await dejarElUltimo();
    salirDeLaPagina();
    await confirmar(falso);
    await pasar(300);
    expect(ordenes(falso)).toEqual([0, PUNTO_1]);
    await confirmar(falso);
    await pasar(1_000);
    expect(anuncios).toEqual([t17(1)]);
    cambiarOpciones(falso, { responderAck: true });
    await usar(usuario, 'Repetir');
    expect(ordenes(falso)).toEqual([0, PUNTO_1, PUNTO_1]);
    expect(anuncios.at(-1)).toBe(t.T15_UNO);
  });

  it('363: si se pide Repetir con la subida callada en camino, la consigna sale con su `ack`', async () => {
    const { usuario, falso, anuncios } = await dejarElUltimo();
    salirDeLaPagina();
    await confirmar(falso);
    await pasar(100);
    await usar(usuario, 'Repetir');
    await confirmar(falso);
    await pasar(300);
    expect(ordenes(falso)).toEqual([0, PUNTO_1]);
    expect(anuncios).toEqual([t17(1), t.T15_UNO]);
  });
});
