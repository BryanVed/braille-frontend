// RF-44: equivocarse en el dictado del módulo 0: comparar con la celda, las opciones tras tres errores y dejar el
// punto. Los números son los de los casos aprobados de F8 (sitio). Con el azar fijo se dicta primero el 3.
import { act, cleanup } from '@testing-library/react';
import axe from 'axe-core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { adelantar, usarRelojSimulado } from './ayudas';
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
  COMPARE,
  COMPARE_SIN_ESPEJO,
  T16_AL_DICTAR,
  enElDictado,
  enElDictadoConVoz,
  equivocarse,
  hastaLaOfertaDelDictado,
  noPudoMostrar,
  t17AlDictar,
  t20,
  t21,
  t23,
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

const PUNTO_3 = 0b000100;
const OTRO_INTENTO = 'Para intentarlo otra vez, presione cualquier botón de puntos y espere.';
const escrito = () => t.seccion().textContent ?? '';
const opciones = () =>
  [...t.seccion().querySelectorAll('li')].map(
    (li) => `${li.getAttribute('aria-current') === 'true' ? '> ' : ''}${li.textContent}`,
  );

describe('RF-44, casos 371 a 375: comparar', () => {
  it('371 a 373: levanta el punto, invita tras el `ack`; el primer botón solo baja la celda', async () => {
    const { falso, anuncios, audio } = await enElDictado();
    cambiarOpciones(falso, { responderAck: false });
    await pulsar(falso, 2);
    await pasar(1_000);
    expect(anuncios).toEqual([t21(2, 3)]);
    await confirmar(falso);
    await pasar(700);
    expect(anuncios).toEqual([t21(2, 3), `${COMPARE} ${OTRO_INTENTO}`]);
    audio.notas.length = 0;
    await presionar(falso, 3);
    expect(ordenes(falso)).toEqual([PUNTO_3, 0]);
    await pasar(300);
    expect(anuncios).toHaveLength(2); // falta que confirme
    await confirmar(falso);
    await pasar(300);
    expect(anuncios.at(-1)).toBe(t23(3));
    // El grupo que la bajó se consume entero, aunque se le sumen otros.
    await presionar(falso, 5);
    await soltar(falso, 3, 5);
    await pasar(1_000);
    expect(anuncios).toHaveLength(3);
    expect(audio.sonidos).toEqual([]);
    expect(ordenes(falso)).toEqual([PUNTO_3, 0]);
    await pulsar(falso, 3);
    await pasar(400);
    expect(anuncios.at(-1)).toBe(t20(3, 4));
  });

  it('372: un grupo que empezó antes de la invitación no la baja', async () => {
    const { falso, anuncios } = await enElDictado();
    cambiarOpciones(falso, { responderAck: false });
    await pulsar(falso, 2);
    await pasar(500);
    await presionar(falso, 4);
    await confirmar(falso);
    await pasar(700);
    expect(anuncios.at(-1)).toBe(`${COMPARE} ${OTRO_INTENTO}`);
    await presionar(falso, 5);
    await soltar(falso, 4, 5);
    await pasar(300);
    expect(ordenes(falso)).toEqual([PUNTO_3]);
    await pulsar(falso, 4);
    expect(ordenes(falso)).toEqual([PUNTO_3, 0]);
  });

  it('371: con el teclado no se habla del espejo; la primera tecla solo baja la celda', async () => {
    const { falso, anuncios, audio } = await enElDictado();
    act(() => t.area().focus());
    tecla('keyDown', 'd');
    tecla('keyUp', 'd');
    await pasar(1_500);
    expect(anuncios).toEqual([t21(2, 3), `${COMPARE_SIN_ESPEJO} ${OTRO_INTENTO}`]);
    audio.notas.length = 0;
    tecla('keyDown', 's');
    await pasar(500);
    tecla('keyUp', 's');
    await pasar(500);
    expect(ordenes(falso)).toEqual([PUNTO_3, 0]);
    expect(anuncios.slice(2)).toEqual([t23(3)]);
    expect(audio.sonidos).toEqual([]);
    tecla('keyDown', 's');
    tecla('keyUp', 's');
    await pasar(400);
    expect(anuncios.at(-1)).toBe(t20(3, 4));
  });

  it('371: en directa tampoco se habla del espejo', async () => {
    const { usuario, falso, anuncios } = await enElDictado();
    await usuario.click(boton('Directa, sin espejo'));
    await pasar(6_000);
    falso.presionarPunto(2);
    falso.soltarPunto(2);
    await pasar(1_500);
    expect(anuncios.at(-1)).toBe(`${COMPARE_SIN_ESPEJO} ${OTRO_INTENTO}`);
  });

  it('464: un `chord` sin `press` baja la celda una sola vez y no responde', async () => {
    const { falso, anuncios, audio } = await enElDictado();
    await equivocarse(falso);
    audio.notas.length = 0;
    falso.emitir({ t: 'chord', m: 0b100000 });
    await pasar(1_000);
    expect(ordenes(falso)).toEqual([PUNTO_3, 0]);
    expect(anuncios.at(-1)).toBe(t23(3));
    expect(audio.sonidos).toEqual([]);
  });

  it('374: si no confirma que bajó, se dice con la consigna y se puede responder', async () => {
    const { falso, anuncios } = await enElDictado();
    await equivocarse(falso);
    cambiarOpciones(falso, { responderAck: false });
    await pulsar(falso, 3);
    await fallar(falso);
    await pasar(500);
    expect(anuncios.at(-1)).toBe(`${t.PUEDE_RESPONDER} ${t23(3)}`);
    await pulsar(falso, 3);
    await pasar(3_000);
    expect(anuncios.at(-1)).toBe(t20(3, 4));
    expect(anuncios.join(' ').match(/no confirmó/g)).toHaveLength(1);
  });

  it.each(['antes', 'después'])(
    '375: si falla %s de oírse el error, dice que no lo pudo mostrar y no invita a tocar',
    async (cuando) => {
      const { usuario, falso, anuncios, audio } = await enElDictado();
      cambiarOpciones(falso, { responderAck: false });
      await pulsar(falso, 2);
      if (cuando === 'después') await pasar(1_000);
      await fallar(falso);
      await pasar(1_000);
      expect(anuncios.join(' ')).toBe(`${t21(2, 3)} ${noPudoMostrar(3)} ${OTRO_INTENTO}`);
      expect(audio.sonidos).toEqual(['clic', 'otra vez']);
      await usar(usuario, 'Repetir'); // lo intenta otra vez, y solo invita si confirma
      expect(ordenes(falso)).toEqual([PUNTO_3, PUNTO_3]);
      expect(anuncios.join(' ')).not.toContain('Toque la celda');
      await confirmar(falso);
      await pasar(300);
      expect(anuncios.at(-1)).toBe(`${COMPARE} ${OTRO_INTENTO}`);
    },
  );

  it('375: tras la falla, el primer botón también baja la celda sin marcar', async () => {
    const { falso, anuncios, audio } = await enElDictado();
    cambiarOpciones(falso, { responderAck: false });
    await pulsar(falso, 2);
    await fallar(falso);
    await pasar(1_000);
    audio.notas.length = 0;
    await pulsar(falso, 3);
    expect(ordenes(falso)).toEqual([PUNTO_3, 0]);
    await confirmar(falso);
    await pasar(300);
    expect(anuncios.at(-1)).toBe(t23(3));
    expect(audio.sonidos).toEqual([]);
  });

  it('407, 419 a 421: Repetir levanta otra vez e invita tras el `ack`; Siguiente y Confirmar, nada', async () => {
    const { usuario, falso, anuncios } = await enElDictado();
    await equivocarse(falso);
    anuncios.length = 0;
    await usar(usuario, 'Siguiente', 'Confirmar');
    expect(anuncios).toEqual([t.T33, t.T33]);
    cambiarOpciones(falso, { responderAck: false });
    await usar(usuario, 'Repetir', 'Siguiente', 'Confirmar');
    expect(ordenes(falso)).toEqual([PUNTO_3, PUNTO_3]);
    expect(anuncios).toHaveLength(2); // con la celda en camino no adelanta el paso ni pone T33 en espera
    await confirmar(falso);
    await pasar(300);
    expect(anuncios.slice(2)).toEqual([`${COMPARE} ${OTRO_INTENTO}`]);
  });

  it('391 y 462: otra orientación al comparar la explica y repite la invitación, sin mover la celda', async () => {
    const { usuario, falso, anuncios } = await enElDictado();
    await equivocarse(falso);
    anuncios.length = 0;
    await usuario.click(boton('Directa, sin espejo'));
    await pasar(6_000);
    const dicho = anuncios.join(' ');
    expect(dicho).toContain('Los botones van sin espejo');
    expect(dicho.endsWith(`${COMPARE_SIN_ESPEJO} ${OTRO_INTENTO}`)).toBe(true);
    expect(ordenes(falso)).toEqual([PUNTO_3]);
  });

  it('433: el foco se queda donde estaba', async () => {
    const { falso } = await enElDictado();
    act(() => boton('Repetir').focus());
    await equivocarse(falso);
    await pulsar(falso, 3);
    await pasar(500);
    expect(document.activeElement).toBe(boton('Repetir'));
  });

  it('371: con la voz, la invitación espera a que termine el error', async () => {
    const { falso, sintesis } = await enElDictadoConVoz();
    await pulsar(falso, 2);
    await pasar(1_000);
    expect(t21(2, 3).startsWith(sintesis.sonando)).toBe(true);
    while (t21(2, 3).includes(sintesis.sonando)) {
      sintesis.terminar();
      await pasar(50);
    }
    expect(COMPARE.startsWith(sintesis.sonando) || sintesis.sonando.startsWith(COMPARE)).toBe(true);
    await pulsar(falso, 3);
    expect(ordenes(falso)).toEqual([PUNTO_3, 0]);
  });
});

describe('RF-44, caso 414 y P79: lo que se ve tras un error', () => {
  const UNO = 'Marcó el punto dos. El que buscamos es el tres: abajo, en la columna izquierda.';

  it('se ve qué marcó, cuál era y su lugar, hasta que empieza el nuevo intento', async () => {
    const { falso } = await enElDictado();
    await pulsar(falso, 2);
    await pasar(100);
    expect(escrito()).toContain(UNO);
    expect(escrito()).not.toContain(t23(3)); // ya no se pide responder
    await pasar(1_500);
    expect(escrito()).toContain(UNO);
    expect(escrito()).not.toContain('Sobra');
    await pulsar(falso, 3);
    await pasar(300);
    expect(escrito()).not.toContain('Marcó');
    expect(escrito()).toContain(t23(3));
  });

  it('con varios dice cuáles sobran', async () => {
    const { falso } = await enElDictado();
    await pulsar(falso, 2, 3, 5);
    await pasar(400);
    expect(escrito()).toContain(
      'Marcó los puntos dos, tres y cinco. El que buscamos es el tres: abajo, en la columna izquierda. Sobran el dos y el cinco.',
    );
  });

  it('Menú lo oculta, y al seguir se ve otra vez', async () => {
    const { usuario, falso } = await enElDictado();
    await equivocarse(falso);
    await usar(usuario, 'Menú');
    expect(escrito()).not.toContain('Marcó');
    await usar(usuario, 'Confirmar');
    expect(escrito()).toContain(UNO);
  });

  it('409: axe no encuentra fallos, con el error y las opciones a la vista', async () => {
    const { falso } = await enElDictado();
    await hastaLaOfertaDelDictado(falso);
    expect(opciones()).toHaveLength(2);
    const { violations } = await axe.run(t.seccion());
    expect(violations).toEqual([]);
  });
});

describe('RF-44, casos 378, 434, 435 y 445: tres errores seguidos', () => {
  it('378: primero se invita a comparar y, en el mismo mensaje, las opciones', async () => {
    const { falso, anuncios } = await enElDictado();
    await hastaLaOfertaDelDictado(falso);
    expect(anuncios.slice(-2)).toEqual([t21(2, 3), `${COMPARE} ${T16_AL_DICTAR}`]);
    expect(opciones()).toEqual([
      '> Opción 1 de 2: seguir intentando.',
      'Opción 2 de 2: dejar este punto para después.',
    ]);
  });

  it('378: con la celda y el resultado a destiempo, se oye lo mismo', async () => {
    const { falso, anuncios } = await enElDictado();
    for (let i = 0; i < 2; i += 1) {
      await equivocarse(falso);
      await pulsar(falso, 3);
      await pasar(500);
    }
    cambiarOpciones(falso, { responderAck: false });
    anuncios.length = 0;
    await pulsar(falso, 2);
    await confirmar(falso); // antes de que salga el error
    await pasar(1_500);
    expect(anuncios).toEqual([t21(2, 3), `${COMPARE} ${T16_AL_DICTAR}`]);
  });

  it('375 y 378: si la celda no lo muestra, lo dice y también ofrece', async () => {
    const { falso, anuncios } = await enElDictado();
    for (let i = 0; i < 2; i += 1) {
      await equivocarse(falso);
      await pulsar(falso, 3);
      await pasar(500);
    }
    cambiarOpciones(falso, { responderAck: false });
    anuncios.length = 0;
    await pulsar(falso, 2);
    await pasar(1_000);
    await fallar(falso);
    await pasar(1_000);
    expect(anuncios).toEqual([t21(2, 3), `${noPudoMostrar(3)} ${T16_AL_DICTAR}`]);
  });

  it('434: Siguiente alterna y Repetir relee, sin mover la celda; el botón siguiente cuenta', async () => {
    const { usuario, falso, anuncios } = await enElDictado();
    await hastaLaOfertaDelDictado(falso);
    falso.recibidos.length = 0;
    anuncios.length = 0;
    await usar(usuario, 'Repetir', 'Siguiente', 'Repetir', 'Siguiente');
    expect(anuncios).toEqual([T16_AL_DICTAR, t.T16_DEJAR, t.T16_DEJAR, T16_AL_DICTAR]);
    expect(ordenes(falso)).toEqual([]);
    usarEnseguida(boton('Siguiente')); // alternar no protege
    await pulsar(falso, 3);
    expect(ordenes(falso)).toEqual([0]);
  });

  it('435, 432 y 445: seguir baja la celda y dicta el mismo punto; la cuenta empieza otra vez', async () => {
    const { usuario, falso, anuncios } = await enElDictado();
    await hastaLaOfertaDelDictado(falso);
    falso.recibidos.length = 0;
    anuncios.length = 0;
    await usar(usuario, 'Confirmar');
    expect(ordenes(falso)).toEqual([0]);
    expect(anuncios).toEqual([t23(3)]);
    expect(document.activeElement).toBe(t.area());
    expect(opciones()).toEqual([]);
    expect(escrito()).not.toContain('Marcó');
    for (let i = 0; i < 2; i += 1) {
      await equivocarse(falso);
      expect(anuncios.at(-1)).toBe(`${COMPARE} ${OTRO_INTENTO}`);
      await pulsar(falso, 3);
      await pasar(500);
    }
    await equivocarse(falso);
    expect(anuncios.at(-1)).toBe(`${COMPARE} ${T16_AL_DICTAR}`);
  });

  it('360 y 372: con las opciones, un botón solo baja la celda, sin sonar', async () => {
    const { falso, anuncios, audio } = await enElDictado();
    await hastaLaOfertaDelDictado(falso);
    falso.recibidos.length = 0;
    audio.notas.length = 0;
    await pulsar(falso, 3);
    await pasar(1_000);
    expect(ordenes(falso)).toEqual([0]);
    expect(audio.sonidos).toEqual([]);
    expect(anuncios.at(-1)).toBe(t23(3));
    expect(opciones()).toEqual([]);
  });

  it('421: si se calló todo sin oír las opciones, Confirmar las dice y no elige', async () => {
    const { falso, anuncios } = await enElDictado();
    await hastaLaOfertaDelDictado(falso);
    falso.recibidos.length = 0;
    anuncios.length = 0;
    usarEnseguida(boton('Siguiente'));
    act(() => void window.dispatchEvent(new Event('pagehide')));
    await pasar(500);
    usarEnseguida(boton('Confirmar'));
    await pasar(500);
    expect(anuncios).toEqual([t.T16_DEJAR]);
    expect(ordenes(falso)).toEqual([]);
    usarEnseguida(boton('Confirmar'));
    await pasar(1_500);
    expect(anuncios.slice(1)).toEqual([t17AlDictar(3), t23(4)]);
  });
});

describe('RF-44, caso 378: dejar el punto para después', () => {
  async function aPuntoDeDejarlo() {
    const todo = await enElDictado();
    await hastaLaOfertaDelDictado(todo.falso);
    await usar(todo.usuario, 'Siguiente');
    cambiarOpciones(todo.falso, { responderAck: false });
    todo.falso.recibidos.length = 0;
    todo.anuncios.length = 0;
    todo.audio.notas.length = 0;
    return todo;
  }

  it('se dice, baja la celda y, tras el `ack`, se dicta el siguiente; el foco va al área', async () => {
    const { usuario, falso, anuncios, audio } = await aPuntoDeDejarlo();
    await usar(usuario, 'Confirmar');
    expect(ordenes(falso)).toEqual([0]);
    expect(anuncios).toEqual([t17AlDictar(3)]);
    expect(document.activeElement).toBe(t.area());
    expect(escrito()).not.toContain('Marcó'); // nunca queda con el punto siguiente
    await pasar(500);
    await pulsar(falso, 4); // todavía no se ha pedido
    await confirmar(falso);
    await pasar(700);
    expect(anuncios).toEqual([t17AlDictar(3), t23(4)]);
    expect(audio.sonidos).toEqual([]);
    await pulsar(falso, 4);
    await pasar(400);
    expect(anuncios.at(-1)).toBe(t20(4, 5));
  });

  it('374: si no confirma que bajó, se avisa una vez con el punto siguiente', async () => {
    const { usuario, falso, anuncios } = await aPuntoDeDejarlo();
    await usar(usuario, 'Confirmar');
    await pasar(500);
    await fallar(falso);
    await pasar(3_000);
    expect(anuncios).toEqual([t17AlDictar(3), `${t.PUEDE_RESPONDER} ${t23(4)}`]);
  });

  it.each(['confirma', 'falla'])(
    'si la celda %s antes de que se publique, no se pierde nada ni se repite',
    async (como) => {
      const { falso, anuncios } = await aPuntoDeDejarlo();
      usarEnseguida(boton('Confirmar'));
      await adelantar(0);
      if (como === 'confirma') await confirmar(falso);
      else await fallar(falso);
      await pasar(3_000);
      const aviso = como === 'confirma' ? '' : `${t.PUEDE_RESPONDER} `;
      expect(anuncios.join(' ')).toBe(`${t17AlDictar(3)} ${aviso}${t23(4)}`);
    },
  );

  it('378 y 428: con la voz, ni la consigna ni el nombre de un botón cortan el aviso', async () => {
    const { usuario, falso, sintesis } = await enElDictadoConVoz();
    sintesis.terminaSola = true;
    await hastaLaOfertaDelDictado(falso);
    await usar(usuario, 'Siguiente');
    sintesis.terminaSola = false;
    await usuario.click(boton('Confirmar'));
    await pasar(300); // la celda ya confirmó que bajó
    expect(sintesis.sonando).toBe(t17AlDictar(3));
    act(() => boton('Menú').focus());
    await pasar(200);
    expect(sintesis.sonando).toBe(t17AlDictar(3));
    act(() => boton('Menú').blur());
    sintesis.terminar();
    await pasar(100);
    expect(sintesis.sonando).toBe(t23(4));
  });

  it('un ajuste antes de que se oiga no lo quita', async () => {
    const { usuario, falso, anuncios } = await aPuntoDeDejarlo();
    usarEnseguida(boton('Confirmar'));
    await usuario.click(boton('Directa, sin espejo'));
    await confirmar(falso);
    await pasar(6_000);
    const dicho = anuncios.join(' ');
    expect(dicho.match(/queda para después/g)).toHaveLength(1);
    expect(dicho.match(/Marque el punto cuatro/g)).toHaveLength(1);
    expect(dicho.endsWith(t23(4))).toBe(true);
  });
});
