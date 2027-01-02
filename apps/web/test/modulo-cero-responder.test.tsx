// RF-44: responder al buscar el punto, con los botones y con el teclado. Los números son los de los casos
// aprobados de F8 (sitio).
import { cleanup, fireEvent, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { presionarPunto, soltarPunto, usarRelojSimulado } from './ayudas';
import {
  cambiarOpciones,
  confirmar,
  elegirTiempo,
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
  enElPrimerPunto,
  enElPrimerPuntoConVoz,
  loQueTardaEnLeerse,
  t11,
  t13,
  t42,
  usar,
  usarEnseguida,
} from './ayudas-cajetin';
import { boton } from './ayudas-modulo';

usarRelojSimulado();
vi.setConfig({ testTimeout: 20_000 });
beforeEach(() => void t.conElOrdenFijo());
afterEach(() => {
  cleanup();
  localStorage.clear();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

/** Con el orden fijo sale primero el punto 2 y después el 3. */
const PUNTO_2 = 0b000010;
const PUNTO_3 = 0b000100;
/** La protección corta del caso 356, con algo de margen. */
const PROTECCION = 450;
const marco = (texto: string) => `Marcó ${texto}.`;
const T14_2_Y_5 =
  'Marcó los puntos dos y cinco. El que está levantado es el dos. Tóquelo y pulse solo su botón.';
const T43_2_Y_5 =
  'Marcó los puntos dos y cinco. Pulse un solo botón. Toque otra vez la celda y vuelva a intentarlo.';
const DICHO = 'El punto levantado es el dos. Tóquelo y pulse su botón.';

describe('RF-44, casos 348 a 351 y 386: acertar', () => {
  it('348, 351, 355 y 386: clic, tono y T11; y el punto siguiente, tras la espera', async () => {
    const { falso, anuncios, audio } = await enElPrimerPunto();
    await presionar(falso, 2);
    expect(audio.sonidos).toEqual(['clic']);
    await soltar(falso, 2);
    expect(audio.sonidos).toEqual(['clic', 'acierto']);
    await pasar(200);
    expect(anuncios).toEqual([]); // el texto espera a su tono
    await pasar(100);
    expect(anuncios).toEqual([t11(2)]);
    await pasar(loQueTardaEnLeerse(t11(2)) - 200);
    expect(ordenes(falso)).toEqual([]);
    await pasar(500);
    expect(ordenes(falso)).toEqual([PUNTO_3]);
    expect(anuncios).toEqual([t11(2), t.T12]);
  });

  it('349: en directa vale el botón del mismo lado de la celda', async () => {
    const { usuario, falso, anuncios } = await enElPrimerPunto();
    await usuario.click(boton('Directa, sin espejo'));
    await pasar(3_000);
    anuncios.length = 0;
    presionarPunto(falso, 5); // en directa, el botón que en pizarra marca el 5 es el del 2
    soltarPunto(falso, 5);
    await pasar(400);
    expect(anuncios).toEqual([t11(2)]);
  });

  it('351: desde que se acierta hasta que se invita otra vez, los botones no cuentan ni suenan', async () => {
    const { falso, anuncios, audio } = await enElPrimerPunto();
    await pulsar(falso, 2);
    await pasar(500);
    audio.notas.length = 0;
    await pulsar(falso, 3);
    await presionar(falso, 3);
    await pasar(loQueTardaEnLeerse(t11(2)) + 300);
    await soltar(falso, 3);
    await pasar(1_000);
    expect(anuncios).toEqual([t11(2), t.T12]);
    expect(audio.sonidos).toEqual([]);
    await pulsar(falso, 3);
    await pasar(300);
    expect(anuncios.at(-1)).toBe(t11(3));
  });

  it('351 y RF-35: al salir del aviso se borra lo que decía cuál era', async () => {
    const { falso } = await enElPrimerPunto();
    await pulsar(falso, 2);
    cambiarOpciones(falso, { responderAck: false });
    await pasar(300 + loQueTardaEnLeerse(t11(2)) - 100);
    expect(t.region()).toBe(t11(2));
    await pasar(300);
    expect(ordenes(falso)).toEqual([PUNTO_3]);
    expect(t.region()).toBe('');
  });

  it('351: con la voz, lo mismo; y el texto escrito también se borra', async () => {
    const { falso, sintesis } = await enElPrimerPuntoConVoz();
    await pulsar(falso, 2);
    cambiarOpciones(falso, { responderAck: false });
    await pasar(300);
    expect(sintesis.sonando).toBe(t11(2));
    expect(document.body.textContent).toContain(t11(2));
    sintesis.terminar();
    await pasar(100);
    expect(ordenes(falso)).toEqual([PUNTO_3]);
    expect(document.body.textContent).not.toContain(t11(2));
  });

  it('T11 que se dice otra vez no corta un resultado ni repite el tono', async () => {
    const { usuario, falso, anuncios, audio } = await enElPrimerPunto();
    await pulsar(falso, 2);
    await pasar(1_000);
    await usar(usuario, 'Repetir');
    expect(anuncios).toEqual([t11(2), t11(2)]);
    expect(audio.sonidos).toEqual(['clic', 'acierto']);
    await pasar(loQueTardaEnLeerse(t11(2)) - 600);
    expect(ordenes(falso)).toEqual([]);
  });

  it('T11 no se dice dos veces si se pide Repetir antes de que salga', async () => {
    const { falso, anuncios } = await enElPrimerPunto();
    await pulsar(falso, 2);
    usarEnseguida(boton('Repetir'));
    await pasar(2_000);
    expect(anuncios).toEqual([t11(2)]);
  });
});

describe('RF-44, casos 353, 354, 376 y 454: equivocarse', () => {
  it('353: tono y T42, sin decir cuál es ni mover la celda; el siguiente botón ya cuenta', async () => {
    const { falso, anuncios, audio } = await enElPrimerPunto();
    await pulsar(falso, 5);
    expect(audio.sonidos).toEqual(['clic', 'otra vez']);
    await pasar(PROTECCION);
    expect(anuncios).toEqual([t42(5)]);
    expect(ordenes(falso)).toEqual([]);
    await pulsar(falso, 2);
    await pasar(300);
    expect(anuncios).toEqual([t42(5), t11(2)]);
  });

  it('354: con varios es un error aunque uno sea el correcto: T43, y después T14', async () => {
    const { falso, anuncios } = await enElPrimerPunto();
    await pulsar(falso, 2, 5);
    await pasar(PROTECCION);
    await pulsar(falso, 2, 5);
    await pasar(PROTECCION);
    expect(anuncios).toEqual([T43_2_Y_5, T14_2_Y_5]);
  });

  it('454: el segundo error seguido dice cuál está levantado, aunque entre los dos se pida repetir', async () => {
    const { usuario, falso, anuncios } = await enElPrimerPunto();
    await pulsar(falso, 5);
    await pasar(PROTECCION);
    await usar(usuario, 'Repetir');
    await pulsar(falso, 6);
    await pasar(PROTECCION);
    expect(anuncios).toEqual([t42(5), t.T10B_CORTO, t13(6, 2)]);
    await usar(usuario, 'Repetir'); // ya se dijo cuál es
    expect(anuncios.at(-1)).toBe(DICHO);
  });

  it('454: también con la pregunta de Menú, otra orientación o el dispositivo reiniciado entre los dos', async () => {
    const { usuario, falso, anuncios } = await enElPrimerPunto();
    await pulsar(falso, 5);
    await pasar(PROTECCION);
    await usar(usuario, 'Menú', 'Confirmar');
    await usuario.click(boton('Directa, sin espejo'));
    await pasar(1_000);
    falso.reiniciar();
    await pasar(4_000);
    presionarPunto(falso, 1); // en directa, el botón del 4
    soltarPunto(falso, 1);
    await pasar(PROTECCION);
    expect(anuncios.at(-1)).toBe(t13(4, 2));
  });

  it('410, 387 y 376: la respuesta es la unión de todo el grupo, aunque el `chord` traiga menos', async () => {
    const { usuario, falso, anuncios } = await enElPrimerPunto();
    await usuario.click(screen.getByRole('checkbox', { name: /número/i })); // no importa si están apagados
    await pasar(1_000);
    anuncios.length = 0;
    await presionar(falso, 1, 2);
    await soltar(falso, 1);
    await presionar(falso, 3);
    await soltar(falso, 2, 3);
    await pasar(PROTECCION);
    expect(anuncios).toEqual([
      'Marcó los puntos uno, dos y tres. Pulse un solo botón. Toque otra vez la celda y vuelva a intentarlo.',
    ]);
  });

  it('355: cada punto nuevo suena una vez; volver a pulsarlo en el mismo grupo no', async () => {
    const { falso, anuncios, audio } = await enElPrimerPunto();
    await presionar(falso, 1);
    await pasar(100);
    await presionar(falso, 3);
    await pasar(100);
    await soltar(falso, 1);
    await presionar(falso, 1);
    await pasar(100);
    expect(audio.sonidos).toEqual(['clic', 'clic']);
    expect(anuncios).toEqual([]); // el número lo dice el resultado
  });

  it('388: los segundos de cierre no cambian nada', async () => {
    const { usuario, falso, anuncios } = await enElPrimerPunto();
    await elegirTiempo(usuario, 5);
    await pasar(1_000);
    anuncios.length = 0;
    await pulsar(falso, 5);
    await pasar(300);
    expect(anuncios).toEqual([t42(5)]);
  });

  it('sin los sonidos no hay espera, y el texto sale enseguida', async () => {
    const { falso, anuncios, audio } = await enElPrimerPunto();
    audio.fallaAlSonar = true;
    await pulsar(falso, 5);
    await pasar(100);
    expect(anuncios).toEqual([t42(5)]);
  });

  it('465: si el audio falló solo en la prueba, al responder vuelve a sonar', async () => {
    const todo = await t.enElCajetin('prueba', {}, { audio: true });
    todo.audio.estado = 'suspended';
    todo.audio.reactiva = false;
    await usar(todo.usuario, 'Confirmar');
    await pasar(3_000);
    todo.audio.reactiva = true;
    await usar(todo.usuario, 'Confirmar');
    await pasar(loQueTardaEnLeerse(t.T10A_TRAS_LA_PRUEBA) + 500);
    todo.audio.notas.length = 0;
    await pulsar(todo.falso, 2);
    expect(todo.audio.sonidos).toEqual(['clic', 'acierto']);
  });
});

describe('RF-44, casos 356 y 411: la protección corta después de un error', () => {
  it('356: con los sonidos, los botones no cuentan en los 400 ms', async () => {
    const { falso, anuncios, audio } = await enElPrimerPunto();
    await pulsar(falso, 5);
    await pasar(350);
    await pulsar(falso, 2);
    await pasar(500);
    expect(anuncios).toEqual([t42(5)]);
    expect(audio.sonidos).toEqual(['clic', 'otra vez']);
    await pulsar(falso, 2);
    await pasar(300);
    expect(anuncios).toEqual([t42(5), t11(2)]);
  });

  it('356: sin los sonidos, el texto sale antes y mandan los 400 ms', async () => {
    const { falso, anuncios, audio } = await enElPrimerPunto();
    audio.fallaAlSonar = true;
    await pulsar(falso, 5);
    await pasar(300);
    expect(anuncios).toEqual([t42(5)]);
    await pulsar(falso, 2);
    await pasar(1_000);
    expect(anuncios).toEqual([t42(5)]);
  });

  it('356: mientras el resultado no se publique, tampoco cuentan, aunque pasen los 400 ms', async () => {
    const { falso, anuncios, sintesis } = await enElPrimerPuntoConVoz();
    sintesis.empiezaSola = false;
    await pulsar(falso, 5);
    await pasar(1_000);
    await pulsar(falso, 2);
    await pasar(100);
    sintesis.empezar();
    await pasar(100);
    expect(anuncios).toEqual([]);
    expect(sintesis.sonando).toBe(t42(5));
    await pulsar(falso, 2); // se está oyendo: ya cuenta, y corta el resultado
    await pasar(300);
    expect(sintesis.pedidas.at(-1)).toBe(t11(2));
  });

  it('411: un grupo que empezó en la protección se ignora entero, aunque se le sume otro botón', async () => {
    const { falso, anuncios, audio } = await enElPrimerPunto();
    await pulsar(falso, 5);
    await pasar(100);
    await presionar(falso, 2);
    await pasar(1_000);
    await presionar(falso, 3);
    await soltar(falso, 2, 3);
    await pasar(500);
    expect(anuncios).toEqual([t42(5)]);
    expect(audio.sonidos).toEqual(['clic', 'otra vez']);
    await pulsar(falso, 2);
    await pasar(300);
    expect(anuncios.at(-1)).toBe(t11(2));
  });

  it('356: un `chord` sin `press` tampoco se cuela', async () => {
    const { falso, anuncios } = await enElPrimerPunto();
    await pulsar(falso, 5);
    await pasar(100);
    falso.emitir({ t: 'chord', m: 0b010000 }); // en pizarra, el punto 2
    await pasar(1_000);
    expect(anuncios).toEqual([t42(5)]);
  });

  it('356 y 419: los cuatro botones sí responden: T33 espera al resultado', async () => {
    const { falso, anuncios } = await enElPrimerPunto();
    await pulsar(falso, 5);
    usarEnseguida(boton('Siguiente'));
    await pasar(1_500);
    expect(anuncios).toEqual([t42(5), t.T33]);
  });

  it('356: si otro mensaje quita el resultado antes de publicarse, sale después y sin tono', async () => {
    const { falso, anuncios, audio } = await enElPrimerPunto();
    await pulsar(falso, 5);
    usarEnseguida(boton(/^Módulo 2/)); // está cerrado, y lo dice
    await pasar(2_000);
    expect(anuncios).toEqual([expect.stringMatching(/^Módulo 2/), t42(5)]);
    expect(audio.sonidos).toEqual(['clic', 'otra vez']);
  });
});

describe('RF-44, caso 408 y P73: responder con la celda en camino', () => {
  /** Presionó un botón, pidió repetir y la celda todavía se mueve. */
  async function repetirConUnBotonPresionado(punto: number) {
    const todo = await enElPrimerPunto();
    cambiarOpciones(todo.falso, { responderAck: false });
    await presionar(todo.falso, punto);
    await todo.usuario.click(boton('Repetir'));
    await pasar(50);
    expect(ordenes(todo.falso)).toEqual([PUNTO_2]);
    return todo;
  }

  it('408: conserva lo marcado; el error no invita a tocar, y la consigna sale tras el `ack`', async () => {
    const { falso, anuncios } = await repetirConUnBotonPresionado(5);
    await soltar(falso, 5);
    await pasar(600);
    expect(anuncios).toEqual([`${marco('el punto cinco')} No es ese.`]);
    await pulsar(falso, 2); // todavía no cuenta
    await confirmar(falso);
    await pasar(600);
    expect(anuncios.slice(1)).toEqual([t.T10B_CORTO]);
    await pulsar(falso, 2);
    await pasar(300);
    expect(anuncios.at(-1)).toBe(t11(2));
  });

  it('408: si el `ack` llega con el resultado ya en camino, los dos salen, en orden', async () => {
    const { falso, anuncios } = await repetirConUnBotonPresionado(5);
    await soltar(falso, 5);
    await pasar(100);
    await confirmar(falso);
    await pasar(1_500);
    expect(anuncios).toEqual([`${marco('el punto cinco')} No es ese.`, t.T10B_CORTO]);
  });

  it('408: si la celda falla con el resultado en camino, dice los dos en un solo mensaje', async () => {
    const { falso, anuncios } = await repetirConUnBotonPresionado(5);
    await soltar(falso, 5);
    await pasar(100);
    await fallar(falso);
    await pasar(1_500);
    expect(anuncios).toEqual([`${marco('el punto cinco')} No es ese. ${t.NO_RESPONDIO}`]);
  });

  it('408: con la voz, la consigna tampoco corta un resultado que se dice por segunda vez', async () => {
    const { falso, sintesis } = await enElPrimerPuntoConVoz();
    cambiarOpciones(falso, { responderAck: false });
    await pulsar(falso, 5);
    usarEnseguida(boton('Repetir')); // antes de que salga: se arma otra vez, y ya no corta nada
    await pasar(100);
    const resultado = `${marco('el punto cinco')} No es ese.`;
    expect(sintesis.sonando).toBe(resultado);
    await confirmar(falso);
    await pasar(300);
    expect(sintesis.sonando).toBe(resultado);
    await pulsar(falso, 2); // falta la consigna: todavía no cuenta
    sintesis.terminar();
    await pasar(100);
    expect(sintesis.sonando).toBe(t.T10B_CORTO);
    expect(sintesis.dichas).toEqual([resultado, t.T10B_CORTO]);
  });

  it('408: con la voz, si la celda falla mientras se oye, se dice al terminar', async () => {
    const { falso, sintesis } = await enElPrimerPuntoConVoz();
    cambiarOpciones(falso, { responderAck: false });
    await pulsar(falso, 5);
    usarEnseguida(boton('Repetir'));
    await pasar(100);
    await fallar(falso);
    await pasar(300);
    sintesis.terminar();
    await pasar(100);
    expect(sintesis.dichas).toEqual([`${marco('el punto cinco')} No es ese.`, t.NO_RESPONDIO]);
  });

  it('408: el acierto con la celda en camino también cuenta, una vez', async () => {
    const { falso, anuncios } = await repetirConUnBotonPresionado(2);
    await soltar(falso, 2);
    await confirmar(falso);
    await pasar(1_000);
    expect(anuncios).toEqual([t11(2)]);
  });

  it('408: si la celda falla antes de soltar, el grupo se descarta entero', async () => {
    const { falso, anuncios, audio } = await repetirConUnBotonPresionado(5);
    await fallar(falso);
    await soltar(falso, 5);
    await pasar(600);
    expect(anuncios).toEqual([t.NO_RESPONDIO]);
    expect(audio.sonidos).toEqual(['clic']);
  });

  it('P73: Repetir antes de publicarse el error: sale sin invitar, y la consigna tras el `ack`', async () => {
    const { falso, anuncios } = await enElPrimerPunto();
    cambiarOpciones(falso, { responderAck: false });
    await pulsar(falso, 5);
    usarEnseguida(boton('Repetir'));
    await pasar(600);
    expect(anuncios).toEqual([`${marco('el punto cinco')} No es ese.`]);
    await confirmar(falso);
    await pasar(600);
    expect(anuncios.slice(1)).toEqual([t.T10B_CORTO]);
  });

  it('P73: Menú antes de publicarse el error: el resultado va delante de la pregunta', async () => {
    const { falso, anuncios } = await enElPrimerPunto();
    await pulsar(falso, 5);
    usarEnseguida(boton('Menú'));
    await pasar(1_000);
    expect(anuncios).toEqual([`${marco('el punto cinco')} No es ese. ${t.T31}`]);
  });

  it('al salir con Menú, el error que no se dijo se olvida', async () => {
    const { falso, anuncios } = await enElPrimerPunto();
    await pulsar(falso, 5);
    for (const accion of ['Menú', 'Siguiente', 'Confirmar'] as const) usarEnseguida(boton(accion));
    await pasar(1_500);
    // Seguidos no salen: el error se oye con la pregunta, una sola vez (caso 421).
    expect(anuncios).toEqual([`Marcó el punto cinco. No es ese. ${t.T31}`]);
    for (const accion of ['Siguiente', 'Confirmar'] as const) {
      usarEnseguida(boton(accion));
      await pasar(1_500);
    }
    expect(anuncios.slice(1)).toEqual([t.T31_SALIR, t.T32]);
  });
});

describe('RF-44, casos 350, 385, 446 y 463: con el teclado', () => {
  it('350: la tecla es siempre el punto, aunque los botones vayan en espejo', async () => {
    const { anuncios, audio } = await enElPrimerPunto();
    tecla('keyDown', 'k');
    tecla('keyUp', 'k');
    await pasar(PROTECCION);
    expect(anuncios).toEqual([t42(5)]);
    expect(audio.sonidos).toEqual(['clic', 'otra vez']);
    tecla('keyDown', 'd');
    tecla('keyUp', 'd');
    await pasar(300);
    expect(anuncios.at(-1)).toBe(t11(2));
  });

  it('446: une todo el grupo, también lo que se soltó antes', async () => {
    const { anuncios } = await enElPrimerPunto();
    tecla('keyDown', 'f');
    tecla('keyDown', 'd');
    tecla('keyUp', 'f');
    tecla('keyDown', 's');
    tecla('keyUp', 'd');
    tecla('keyUp', 's');
    await pasar(300);
    expect(anuncios[0]).toMatch(/^Marcó los puntos uno, dos y tres\./);
  });

  it('446: si el foco sale del área antes de soltar, el grupo se descarta', async () => {
    const { anuncios } = await enElPrimerPunto();
    t.area().focus();
    tecla('keyDown', 'f');
    boton('Repetir').focus();
    fireEvent.keyUp(boton('Repetir'), { code: 'KeyF' });
    await pasar(500);
    expect(anuncios).toEqual([]);
    tecla('keyDown', 'd');
    tecla('keyUp', 'd');
    await pasar(300);
    expect(anuncios).toEqual([t11(2)]);
  });

  it('446: Tab, Escape y Enter siguen siendo del navegador; las teclas de puntos, no', async () => {
    await enElPrimerPunto();
    const pulsada = (code: string) => fireEvent.keyDown(t.area(), { code, key: code });
    expect(['Tab', 'Escape', 'Enter', 'KeyA'].map(pulsada)).toEqual([true, true, true, true]);
    expect(['KeyF', 'Space'].map(pulsada)).toEqual([false, false]);
  });

  it('una tecla que quedó presionada al salir con Menú no responde al volver', async () => {
    const { usuario, falso, anuncios } = await enElPrimerPunto();
    tecla('keyDown', 'f');
    boton('Menú').click(); // sin mover el foco, como un lector de pantalla
    await usar(usuario, 'Siguiente', 'Confirmar');
    await usuario.click(boton(/^Módulo 0/));
    await pasar(1_000);
    anuncios.length = 0;
    falso.recibidos.length = 0;
    tecla('keyDown', 'd');
    tecla('keyUp', 'd');
    await pasar(300);
    expect(anuncios).toEqual([t11(2)]);
  });

  it('una tecla presionada mientras el dispositivo se reinicia no es una respuesta', async () => {
    const { falso, anuncios, audio } = await enElPrimerPunto();
    cambiarOpciones(falso, { retardoArranqueMs: 500 });
    falso.reiniciar();
    await pasar(50);
    tecla('keyDown', 'k');
    await pasar(6_000);
    expect(anuncios.at(-1)).toBe(t.T10B_CORTO);
    tecla('keyUp', 'k');
    await pasar(500);
    expect(anuncios.at(-1)).toBe(t.T10B_CORTO);
    expect(audio.sonidos).toEqual([]);
  });

  it('463: manda la última entrada que se presiona, en los dos órdenes', async () => {
    const { falso, anuncios } = await enElPrimerPunto();
    await presionar(falso, 1);
    tecla('keyDown', 'k');
    await soltar(falso, 1);
    tecla('keyUp', 'k');
    await pasar(PROTECCION);
    expect(anuncios).toEqual([t42(5)]);
    tecla('keyDown', 'f');
    await presionar(falso, 2);
    tecla('keyUp', 'f');
    await soltar(falso, 2);
    await pasar(500);
    expect(anuncios).toEqual([t42(5), t11(2)]);
  });

  it('385: no hay celda virtual', async () => {
    await enElPrimerPunto();
    expect(screen.queryByRole('region', { name: 'Celda virtual' })).toBeNull();
  });
});

describe('RF-44, casos 406, 413 y 464', () => {
  it('464: un `chord` sin `press` es una respuesta completa, sin clic', async () => {
    const { falso, anuncios, audio } = await enElPrimerPunto();
    falso.emitir({ t: 'chord', m: 0b010000 });
    await pasar(300);
    expect(anuncios).toEqual([t11(2)]);
    expect(audio.sonidos).toEqual(['acierto']);
  });

  /** Lo que queda escrito del último error, fuera de la región de avisos. */
  const escrito = () => t.seccion().querySelector('.resultado-al-buscar')?.textContent ?? null;

  it('413: el primer error queda escrito, sin decir cuál es', async () => {
    const { falso } = await enElPrimerPunto();
    expect(escrito()).toBeNull();
    await pulsar(falso, 5);
    await pasar(100);
    expect(escrito()).toBe(t42(5));
    expect(t.seccion().querySelector('.resultado-al-buscar')!.closest('[aria-live]')).toBeNull();
  });

  it('413 y P76: desde que se dice cuál es, queda cuál se busca y cuáles sobran', async () => {
    const { falso } = await enElPrimerPunto();
    await pulsar(falso, 5);
    await pasar(PROTECCION);
    await pulsar(falso, 5);
    await pasar(100);
    expect(escrito()).toBe('Marcó el punto cinco. El que buscamos es el dos.');
  });

  it('P76: con varios, dice cuáles sobran', async () => {
    const { falso } = await enElPrimerPunto();
    await pulsar(falso, 5);
    await pasar(PROTECCION);
    await pulsar(falso, 2, 5, 6);
    await pasar(100);
    expect(escrito()).toBe(
      'Marcó los puntos dos, cinco y seis. El que buscamos es el dos. Sobran el cinco y el seis.',
    );
  });

  it('413: con la celda en camino, lo escrito tampoco invita a tocar', async () => {
    const { falso } = await enElPrimerPunto();
    await pulsar(falso, 5);
    await pasar(PROTECCION);
    cambiarOpciones(falso, { responderAck: false });
    usarEnseguida(boton('Repetir'));
    await pasar(50);
    expect(escrito()).toBe(`${marco('el punto cinco')} No es ese.`);
    await confirmar(falso);
    await pasar(100);
    expect(escrito()).toBe(t42(5));
  });

  it('413: se borra al acertar; se oculta con la pregunta de Menú y vuelve al seguir', async () => {
    const { usuario, falso } = await enElPrimerPunto();
    await pulsar(falso, 5);
    await pasar(PROTECCION);
    await usar(usuario, 'Menú');
    expect(escrito()).toBeNull();
    await usar(usuario, 'Confirmar');
    expect(escrito()).toBe(t42(5));
    await pulsar(falso, 2);
    await pasar(50);
    expect(escrito()).toBeNull();
  });

  it('430: el foco en un botón no borra el error escrito', async () => {
    const { falso } = await enElPrimerPuntoConVoz();
    await pulsar(falso, 5);
    await pasar(PROTECCION);
    boton('Repetir').focus();
    await pasar(100);
    expect(escrito()).toBe(t42(5));
  });
});
