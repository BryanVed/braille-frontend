// RF-44: el módulo 0 en el sitio: conocer los puntos, probar los botones y los dos sonidos. Los números son los
// de los casos aprobados. Las reglas están probadas en `braille-core`: aquí, lo que se oye, lo que se ve y lo
// que se le ordena a la celda.
import { cleanup, fireEvent, screen, within } from '@testing-library/react';
import axe from 'axe-core';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { usarRelojSimulado } from './ayudas';
import * as t from './ayudas-cajetin';
import { enElCajetin, enElCajetinConVoz, usar } from './ayudas-cajetin';
import {
  cambiarOpciones,
  confirmar,
  fallar,
  ordenes,
  pasar,
  presionar,
  pulsar,
  soltar,
} from './ayudas-escritura';
import { boton, esperarAnuncio, montar } from './ayudas-modulo';
import { conDispositivo } from './ayudas-sesion';

usarRelojSimulado();
vi.setConfig({ testTimeout: 20_000 });

afterEach(() => {
  cleanup();
  localStorage.clear();
  vi.unstubAllGlobals();
});

const SIN_CONFIRMAR = { responderAck: false };

describe('RF-44: elegir el módulo 0', () => {
  it('416: como en producción, todavía no está disponible y se empieza en el módulo 1', async () => {
    const { usuario } = await montar({}, false, false);
    const cero = boton('Módulo 0, Conocer el cajetín, todavía no disponible');
    expect(cero.getAttribute('aria-disabled')).toBe('true');
    expect(boton(/^Módulo 1/).getAttribute('aria-current')).toBe('true');
    await usuario.click(cero);
    await esperarAnuncio('Módulo 0, Conocer el cajetín: todavía no está disponible.');
    expect(t.cuatroBotones()).toEqual([]);
    expect(boton(/^Módulo 1/).getAttribute('aria-current')).toBe('true');
  });

  it('416: en desarrollo está abierto, y se sigue empezando en el módulo 1', async () => {
    await conDispositivo(); // no le dice a `App` si se puede elegir: cuenta su valor por defecto
    const cero = boton('Módulo 0, Conocer el cajetín, abierto');
    expect(cero.getAttribute('aria-disabled')).toBeNull();
    expect(cero.getAttribute('aria-current')).toBeNull();
    expect(boton(/^Módulo 1/).getAttribute('aria-current')).toBe('true');
    expect(t.cuatroBotones()).toEqual([]);
  });

  it('418, 431: al elegirlo se oye T1, el foco va a su encabezado y solo se ven sus cuatro botones', async () => {
    const { usuario, falso, anuncios } = await montar();
    await usuario.click(boton(/^Módulo 0/));
    await pasar(400);
    expect(anuncios.at(-1)).toBe(t.T1);
    expect(ordenes(falso)).toEqual([]);
    expect(document.activeElement).toBe(t.encabezado());
    expect(t.encabezado().textContent).toBe('Módulo 0: conocer los puntos');
    expect(boton(/^Módulo 0/).getAttribute('aria-current')).toBe('true');
    expect(boton(/^Módulo 1/).getAttribute('aria-current')).toBeNull();
    expect(screen.queryByRole('region', { name: 'Escritura' })).toBeNull();
    expect(screen.queryByRole('region', { name: 'Presentación de letras' })).toBeNull();
    for (const nombre of t.CUATRO) {
      await usuario.tab();
      expect(document.activeElement).toBe(boton(nombre));
    }
    expect(t.cuatroBotones()).toEqual(t.CUATRO);
  });

  it('418: Tabulador con Enter y con Espacio, sin ratón', async () => {
    const { usuario, falso, anuncios } = await enElCajetin();
    await usuario.tab();
    await usuario.tab();
    await usuario.tab();
    await usuario.keyboard('{Enter}');
    await pasar(400);
    expect(ordenes(falso)).toEqual([0b111111]);
    expect(anuncios).toEqual([t.T36]);
    await usuario.tab({ shift: true });
    await usuario.keyboard(' ');
    await pasar(400);
    expect(anuncios).toEqual([t.T36, t.T37]);
    expect(document.activeElement).toBe(boton('Siguiente'));
  });

  it('si había una letra arriba, la celda baja al entrar, y si no confirma se avisa después de T1', async () => {
    const { usuario, falso, anuncios } = await montar();
    await usuario.click(boton('Presentar la letra'));
    await pasar(1_000);
    cambiarOpciones(falso, SIN_CONFIRMAR);
    await usuario.click(boton(/^Módulo 0/));
    await pasar(100);
    expect(ordenes(falso)).toEqual([1, 0]);
    await fallar(falso);
    await pasar(1_000);
    expect(anuncios.slice(-2)).toEqual([t.T1, t.NO_BAJO]);
  });
});

describe('RF-44: conocer los puntos', () => {
  it('320 y 447: los seis juntos se preguntan solo tras el ack, y Siguiente los describe sin mover la celda', async () => {
    const { usuario, falso, anuncios } = await enElCajetin('entrada', SIN_CONFIRMAR);
    await usar(usuario, 'Confirmar');
    expect(ordenes(falso)).toEqual([0b111111]);
    expect(anuncios).toEqual([]);
    await confirmar(falso);
    await pasar(300);
    expect(anuncios).toEqual([t.T36]);
    await usar(usuario, 'Siguiente');
    expect(anuncios).toEqual([t.T36, t.T37]);
    expect(ordenes(falso)).toEqual([0b111111]);
  });

  it('321 y 322: Siguiente presenta los puntos del 1 al 6, en orden y tras cada ack', async () => {
    const { usuario, falso, anuncios } = await enElCajetin('los seis, descritos');
    for (let n = 1; n <= 6; n += 1) await usar(usuario, 'Siguiente');
    expect(ordenes(falso)).toEqual([1, 2, 4, 8, 16, 32]);
    expect(anuncios).toEqual([t.T2, t.PUNTO_2, t.PUNTO_3, t.PUNTO_4, t.PUNTO_5, t.T4]);
  });

  it('323 y 421: Siguiente y Confirmar con la celda en movimiento no se guardan ni dan T33', async () => {
    const { usuario, falso, anuncios } = await enElCajetin('punto 1');
    cambiarOpciones(falso, SIN_CONFIRMAR);
    // Antes de 1,5 s: después, el cliente del dispositivo repite solo la misma orden.
    for (const nombre of ['Siguiente', 'Siguiente', 'Confirmar', 'Repetir']) {
      await usuario.click(boton(nombre));
      await pasar(100);
    }
    expect(ordenes(falso)).toEqual([2]);
    expect(anuncios).toEqual([]);
    await confirmar(falso);
    await pasar(1_500);
    expect(anuncios).toEqual([t.PUNTO_2]);
    expect(ordenes(falso)).toEqual([2]);
  });

  it('324: Enter mantenido actúa una sola vez', async () => {
    const { falso, anuncios } = await enElCajetin('los seis, descritos');
    const siguiente = boton('Siguiente');
    siguiente.focus();
    /** El navegador activa el botón con cada `keydown` de Enter, si nadie lo evita. */
    const enter = (repeat: boolean) => {
      if (fireEvent.keyDown(siguiente, { key: 'Enter', repeat })) fireEvent.click(siguiente);
    };
    enter(false);
    await pasar(500);
    enter(true);
    await pasar(500);
    enter(true);
    await pasar(500);
    expect(ordenes(falso)).toEqual([1]);
    expect(anuncios).toEqual([t.T2]);
  });

  it('325: Siguiente mientras se oye la frase la corta y levanta el siguiente', async () => {
    const { usuario, falso, sintesis } = await enElCajetinConVoz('punto 1');
    cambiarOpciones(falso, SIN_CONFIRMAR);
    await usar(usuario, 'Siguiente');
    await confirmar(falso);
    await pasar(100);
    expect(sintesis.sonando).toBe(t.PUNTO_2);
    await usar(usuario, 'Siguiente');
    expect(sintesis.sonando).toBe('');
    expect(ordenes(falso)).toEqual([2, 4]);
    await confirmar(falso);
    await pasar(100);
    expect(sintesis.sonando).toBe(t.PUNTO_3);
  });

  it('325: con el lector, se borra de la región la frase anterior', async () => {
    const { usuario, falso } = await enElCajetin('punto 1');
    cambiarOpciones(falso, SIN_CONFIRMAR);
    await usar(usuario, 'Siguiente');
    expect(t.region()).toBe('');
  });

  it('326: un roce no marca, no suena y no corta la frase; cuando termina, se oye T34', async () => {
    const { usuario, falso, sintesis, audio } = await enElCajetinConVoz(
      'los seis, descritos',
      {},
      { audio: true },
    );
    await usar(usuario, 'Siguiente');
    expect(sintesis.sonando).toBe(t.T2);
    await pulsar(falso, 5);
    await pasar(100);
    expect(sintesis.sonando).toBe(t.T2);
    sintesis.terminar();
    await pulsar(falso, 5);
    await pasar(100);
    expect(sintesis.dichas).toEqual([t.T2, t.t34('Para seguir, pulse Siguiente.')]);
    expect(audio.sonidos).toEqual([]);
    expect(ordenes(falso)).toEqual([1]);
  });

  it('326: con el lector, T34 espera a que se haya podido leer la frase: 70 ms por letra', async () => {
    const { usuario, falso, anuncios } = await enElCajetin('los seis, descritos');
    await usar(usuario, 'Siguiente'); // sale unos 65 ms después del clic
    await pasar(70 * t.T2.length - 600);
    await pulsar(falso, 5);
    await pasar(100);
    expect(anuncios).toEqual([t.T2]);
    await pasar(400);
    await pulsar(falso, 5);
    await pasar(100);
    expect(anuncios).toEqual([t.T2, t.t34('Para seguir, pulse Siguiente.')]);
  });

  it('326: el grupo que se empezó sin contar dice T34 una sola vez, aunque se sumen botones', async () => {
    const { falso, anuncios } = await enElCajetin('punto 1');
    await pasar(10_000);
    await presionar(falso, 1);
    await pasar(100);
    expect(anuncios).toHaveLength(1);
    await pasar(20_000);
    await presionar(falso, 2, 3);
    await soltar(falso, 1, 2, 3);
    await pasar(100);
    expect(anuncios).toHaveLength(1);
  });

  it.each([
    ['entrada', 'Para levantar los seis puntos, pulse Confirmar.'],
    ['los seis', 'Para seguir, pulse Siguiente.'],
    [
      'punto 6',
      'Si quiere tocar tres formas, pulse Siguiente. Para probar los botones, pulse Confirmar.',
    ],
    [
      'primera forma',
      'Para oír cómo es, pulse Siguiente. Para probar los botones, pulse Confirmar.',
    ],
    ['última forma, descrita', 'Para probar los botones, pulse Confirmar.'],
    ['explicación', 'Para probarlos, pulse Confirmar.'],
  ] as const)('326 y 439: T34 en «%s» dice qué botón sirve', async (paso, queHacer) => {
    const { falso, anuncios } = await enElCajetin(paso);
    await pasar(20_000);
    await pulsar(falso, 2);
    await pasar(200);
    expect(anuncios).toEqual([t.t34(queHacer)]);
    expect(ordenes(falso)).toEqual([]);
  });

  it('327: si la celda no confirma, no invita a tocar; Repetir lo intenta y Siguiente sigue', async () => {
    const { usuario, falso, anuncios } = await enElCajetin('punto 1');
    cambiarOpciones(falso, SIN_CONFIRMAR);
    await usar(usuario, 'Siguiente');
    await fallar(falso);
    await pasar(300);
    expect(anuncios).toEqual([t.NO_RESPONDIO]);
    expect(within(t.seccion()).queryByText(/en el medio/)).toBeNull();
    await usar(usuario, 'Repetir');
    expect(ordenes(falso)).toEqual([2, 2]);
    await fallar(falso);
    await pasar(300);
    await usar(usuario, 'Siguiente');
    await confirmar(falso);
    await pasar(300);
    expect(ordenes(falso)).toEqual([2, 2, 4]);
    expect(anuncios).toEqual([t.NO_RESPONDIO, t.NO_RESPONDIO, t.PUNTO_3]);
  });

  it('328 y 451: en pantalla, primero la pregunta, después cómo son y, de cada punto, su número y su lugar', async () => {
    const { usuario } = await enElCajetin();
    const seVe = () => t.seccion().querySelector('.en-la-celda')?.textContent ?? null;
    expect(seVe()).toBeNull();
    await usar(usuario, 'Confirmar');
    expect(seVe()).toBe('¿Dónde siente puntos?');
    await usar(usuario, 'Siguiente');
    expect(seVe()).toBe('Son los seis puntos: dos columnas, de tres puntos cada una.');
    await usar(usuario, 'Siguiente');
    expect(seVe()).toBe('Punto 1: arriba, en la columna izquierda.');
    await usar(usuario, ...Array<'Siguiente'>(5).fill('Siguiente'));
    expect(seVe()).toBe('Punto 6: abajo, en la columna derecha.');
    await usar(usuario, 'Siguiente');
    expect(seVe()).toBe('¿Dónde siente puntos y dónde hay un vacío?');
    await usar(usuario, 'Siguiente');
    expect(seVe()).toBe('La columna izquierda está llena y la derecha está vacía.');
    await usar(usuario, 'Confirmar');
    expect(seVe()).toBeNull();
  });

  it('407 y 462: Repetir levanta otra vez y dice completo el punto, sin preguntar de nuevo lo ya descrito', async () => {
    const { usuario, falso, anuncios } = await enElCajetin('punto 3');
    await usar(usuario, 'Repetir');
    expect(ordenes(falso)).toEqual([4]);
    expect(anuncios).toEqual([t.PUNTO_3_COMPLETO]);
    cleanup();
    const seis = await enElCajetin('los seis, descritos');
    await usar(seis.usuario, 'Repetir');
    expect(ordenes(seis.falso)).toEqual([0b111111]);
    expect(seis.anuncios).toEqual([t.T37]);
    cleanup();
    const ultimo = await enElCajetin('punto 6');
    await usar(ultimo.usuario, 'Repetir');
    expect(ultimo.anuncios).toEqual([t.T4_COMPLETO]);
  });

  it('407: en la entrada, Repetir relee sin mover la celda', async () => {
    const { usuario, falso, anuncios } = await enElCajetin();
    await usar(usuario, 'Repetir');
    expect(anuncios).toEqual([t.T1]);
    expect(ordenes(falso)).toEqual([]);
  });

  it('407: la tecla Repetir del dispositivo hace lo mismo que el botón', async () => {
    const { falso, anuncios } = await enElCajetin('punto 3');
    falso.emitir({ t: 'key', k: 'repeat' });
    await pasar(400);
    expect(ordenes(falso)).toEqual([4]);
    expect(anuncios).toEqual([t.PUNTO_3_COMPLETO]);
  });

  it('448 y 449: las tres formas, cada una con su pregunta y su descripción', async () => {
    const { usuario, falso, anuncios } = await enElCajetin('punto 6');
    for (let n = 1; n <= 6; n += 1) await usar(usuario, 'Siguiente');
    expect(ordenes(falso)).toEqual([0b111, 0b101, 0b101101]);
    expect(anuncios).toEqual([t.T38, t.FORMA_123, t.T40, t.FORMA_13, t.T40, t.FORMA_1346]);
    await usar(usuario, 'Siguiente');
    expect(anuncios.at(-1)).toBe(t.T33);
    expect(ordenes(falso)).toHaveLength(3);
  });

  it.each(['primera forma', 'última forma, descrita'] as const)(
    '450: Confirmar en «%s» pasa a los botones',
    async (paso) => {
      const { usuario, falso, anuncios } = await enElCajetin(paso);
      await usar(usuario, 'Confirmar');
      expect(ordenes(falso)).toEqual([0]);
      expect(anuncios).toEqual([t.T5]);
    },
  );

  it('451: las formas no se nombran como letras, tampoco en las herramientas de prueba', async () => {
    const { usuario, falso } = await enElCajetin('primera forma', {}, { conHerramientas: true });
    expect(document.body.textContent).not.toMatch(/\bla ele\b|letra l\b/i);
    expect(screen.queryByRole('region', { name: 'Herramientas de prueba' })).toBeNull();
    await usar(usuario, 'Siguiente');
    expect(t.seccion().innerHTML).not.toMatch(/letra/i);
    cambiarOpciones(falso, SIN_CONFIRMAR);
    await usuario.click(boton(/^Módulo 1/));
    await pasar(300);
    const herramientas = screen.getByRole('region', { name: 'Herramientas de prueba' });
    expect(herramientas.textContent).not.toMatch(/En la celda: puntos 1, 2 y 3/);
    await fallar(falso);
    await pasar(300);
    expect(herramientas.textContent).not.toMatch(/En la celda: puntos 1, 2 y 3/);
  });

  it('452: si fallan los seis o una forma, no pregunta ni describe; Siguiente pasa a lo que sigue', async () => {
    const { usuario, falso, anuncios } = await enElCajetin('entrada', SIN_CONFIRMAR);
    await usar(usuario, 'Confirmar');
    await fallar(falso);
    await pasar(300);
    expect(anuncios).toEqual([t.NO_RESPONDIO]);
    expect(t.seccion().querySelector('.en-la-celda')).toBeNull();
    await usar(usuario, 'Siguiente');
    await confirmar(falso);
    await pasar(300);
    expect(ordenes(falso)).toEqual([0b111111, 1]);
    expect(anuncios).toEqual([t.NO_RESPONDIO, t.T2]);
  });

  it('452: si falla una forma, tampoco: Siguiente pasa a la que sigue y Repetir la vuelve a levantar', async () => {
    const { usuario, falso, anuncios } = await enElCajetin('punto 6');
    cambiarOpciones(falso, SIN_CONFIRMAR);
    await usar(usuario, 'Siguiente');
    await fallar(falso);
    await pasar(300);
    expect(anuncios).toEqual([t.NO_RESPONDIO]);
    expect(t.seccion().querySelector('.en-la-celda')).toBeNull();
    await usar(usuario, 'Repetir');
    await fallar(falso);
    await pasar(300);
    await usar(usuario, 'Siguiente');
    await confirmar(falso);
    await pasar(300);
    expect(ordenes(falso)).toEqual([0b111, 0b111, 0b101]);
    expect(anuncios).toEqual([t.NO_RESPONDIO, t.NO_RESPONDIO, t.T40]);
  });

  it('326: si la celda falló, un roce repite el aviso de falla', async () => {
    const { usuario, falso, anuncios } = await enElCajetin('entrada', SIN_CONFIRMAR);
    await usar(usuario, 'Confirmar');
    await fallar(falso);
    await pasar(10_000);
    await pulsar(falso, 1);
    await pasar(200);
    expect(anuncios).toEqual([t.NO_RESPONDIO, t.NO_RESPONDIO]);
  });

  it('419 y 420: donde no hay nada más, T33 sin mover la celda', async () => {
    const { usuario, falso, anuncios } = await enElCajetin();
    await usar(usuario, 'Siguiente');
    expect(anuncios).toEqual([t.T33]);
    await usar(usuario, 'Confirmar', 'Confirmar');
    expect(anuncios).toEqual([t.T33, t.T36, t.T33]);
    await usar(usuario, 'Siguiente', 'Siguiente', 'Confirmar');
    expect(anuncios.slice(3)).toEqual([t.T37, t.T2, t.T33]);
    expect(ordenes(falso)).toEqual([0b111111, 1]);
  });
});

describe('RF-44: probar los botones', () => {
  it('329, 431 y 432: en pizarra la celda baja y se oye T5; Confirmar, T7. El foco va a la parte nueva', async () => {
    const { usuario, falso, anuncios } = await enElCajetin('punto 6');
    await usar(usuario, 'Confirmar');
    expect(ordenes(falso)).toEqual([0]);
    expect(anuncios).toEqual([t.T5]);
    expect(t.encabezado().textContent).toBe('Módulo 0: probar los botones');
    expect(document.activeElement).toBe(t.encabezado());
    await usar(usuario, 'Confirmar');
    expect(anuncios).toEqual([t.T5, t.T7]);
    expect(document.activeElement).toBe(boton('Confirmar'));
  });

  it('330 y 331: en directa se oye T6, y cada botón dice el número de ese orden', async () => {
    const { usuario, falso } = await montar();
    await usuario.click(boton('Directa, sin espejo'));
    await usuario.click(boton(/^Módulo 0/));
    await pasar(300);
    await usar(usuario, ...t.HASTA['punto 6']);
    await usar(usuario, 'Confirmar');
    expect(t.region()).toBe(t.T6);
    await usar(usuario, 'Confirmar');
    await pasar(8_000);
    await pulsar(falso, 5); // el que en pizarra marca el 5; en directa, el 2
    await pasar(100);
    expect(t.region()).toBe('Dos');
  });

  it('331 y 334: cada botón suena y dice su número al presionar, sin tonos ni avance', async () => {
    const { falso, audio, anuncios } = await enElCajetin('prueba', {}, { audio: true });
    await pasar(8_000);
    await presionar(falso, 5);
    expect(audio.sonidos).toEqual(['clic']);
    await pasar(100);
    expect(anuncios).toEqual(['Cinco']);
    await soltar(falso, 5);
    await pasar(5_000);
    expect(anuncios).toEqual(['Cinco']);
    expect(audio.sonidos).toEqual(['clic']);
    expect(ordenes(falso)).toEqual([]);
  });

  it('332: el mismo botón otra vez dice «Cinco», no que ya está marcado', async () => {
    const { falso, audio, sintesis } = await enElCajetinConVoz('prueba', {}, { audio: true });
    for (let n = 1; n <= 2; n += 1) {
      await pulsar(falso, 5);
      await pasar(200);
      sintesis.terminar();
    }
    // También con otro todavía presionado, que es el mismo grupo.
    await presionar(falso, 1);
    await pasar(200);
    sintesis.terminar();
    for (let n = 1; n <= 2; n += 1) {
      await pulsar(falso, 5);
      await pasar(200);
      sintesis.terminar();
    }
    expect(sintesis.dichas).toEqual(['Cinco', 'Cinco', 'Uno', 'Cinco', 'Cinco']);
    expect(audio.sonidos).toEqual(Array(5).fill('clic'));
  });

  it('333: varios a la vez dicen todos sus números', async () => {
    const { falso, sintesis } = await enElCajetinConVoz('prueba');
    await presionar(falso, 1, 2, 3);
    await pasar(100);
    sintesis.terminar();
    await pasar(100);
    expect(sintesis.dichas.join(' ')).toMatch(/uno.*dos.*tres/i);
    expect(sintesis.dichas.join(' ')).not.toMatch(/ya est/);
  });

  it('331: si se pierde el aviso de presionar, el número sale al soltar', async () => {
    const { falso, anuncios } = await enElCajetin('prueba');
    await pasar(8_000);
    falso.emitir({ t: 'chord', m: 0b10 }); // el botón que en pizarra marca el 5
    await pasar(200);
    expect(anuncios).toEqual(['Cinco']);
  });

  it('335: con los números y los sonidos desactivados, los números se dicen igual y el clic no suena', async () => {
    const { usuario, falso, audio, anuncios } = await enElCajetin('prueba', {}, { audio: true });
    await usuario.click(screen.getByRole('checkbox', { name: 'Decir el número de cada punto' }));
    await usuario.click(screen.getByRole('checkbox', { name: 'Reproducir clics y tonos' }));
    await pasar(8_000);
    await pulsar(falso, 4);
    await pasar(200);
    expect(anuncios.at(-1)).toBe('Cuatro');
    expect(audio.sonidos).toEqual([]);
  });

  it('336 y 337: Confirmar termina cuando quiera, y el botón presionado se ignora hasta soltarlo', async () => {
    const { usuario, falso, audio, anuncios } = await enElCajetin('prueba', {}, { audio: true });
    await pasar(8_000);
    await presionar(falso, 5);
    await usar(usuario, 'Confirmar');
    await presionar(falso, 6);
    await soltar(falso, 5, 6);
    await pasar(20_000);
    expect(audio.sonidos).toEqual(['clic', 'acierto']);
    expect(anuncios.at(-1)).toBe(t.T8);
    expect(anuncios).not.toContain('Seis');
  });

  it('338: si la celda no confirma que bajó, se avisa después de la explicación y se puede probar igual', async () => {
    const { usuario, falso, sintesis } = await enElCajetinConVoz('punto 6');
    cambiarOpciones(falso, SIN_CONFIRMAR);
    await usar(usuario, 'Confirmar');
    await fallar(falso);
    await pasar(100);
    expect(t.T5.startsWith(sintesis.sonando)).toBe(true); // la voz la dice en dos partes
    sintesis.terminar();
    await pasar(100);
    sintesis.terminar();
    await pasar(100);
    expect(sintesis.dichas.join(' ')).toBe(`${t.T5} ${t.NO_BAJO}`);
    sintesis.dichas.length = 0;
    await usar(usuario, 'Confirmar');
    sintesis.terminar();
    await pulsar(falso, 2);
    await pasar(100);
    expect(sintesis.dichas).toEqual([t.T7, 'Dos']);
  });

  it('339: las teclas F D S J K L no se capturan: no hay área de escritura', async () => {
    const { anuncios } = await enElCajetin('prueba');
    expect(screen.queryByRole('application')).toBeNull();
    const evento = fireEvent.keyDown(boton('Confirmar'), { key: 'f', code: 'KeyF' });
    await pasar(200);
    expect(evento).toBe(true); // nadie la evitó
    expect(anuncios).toEqual([]);
  });

  it('419: Siguiente en la explicación y en la prueba da T33', async () => {
    const { usuario, anuncios } = await enElCajetin('explicación');
    await usar(usuario, 'Siguiente', 'Confirmar', 'Siguiente', 'Repetir');
    expect(anuncios).toEqual([t.T33, t.T7, t.T33, t.T7]);
  });
});

describe('RF-44: los dos sonidos', () => {
  it('340 y 341: cada tono suena antes que su texto, y el foco se queda en el botón', async () => {
    const { usuario, audio, anuncios } = await enElCajetin('prueba', {}, { audio: true });
    await usuario.click(boton('Confirmar'));
    expect(audio.sonidos).toEqual(['acierto']);
    await pasar(200);
    expect(anuncios).toEqual([]);
    await pasar(200);
    expect(anuncios).toEqual([t.T8]);
    expect(document.activeElement).toBe(boton('Confirmar'));
    await usar(usuario, 'Siguiente');
    expect(audio.sonidos).toEqual(['acierto', 'otra vez']);
    expect(anuncios).toEqual([t.T8, t.T9]);
    expect(document.activeElement).toBe(boton('Siguiente'));
  });

  it('341: mientras buscar no exista, el último Confirmar vuelve al principio del módulo', async () => {
    const { usuario, falso, anuncios } = await enElCajetin('segundo sonido');
    await usar(usuario, 'Confirmar');
    expect(anuncios).toEqual([t.T1]);
    expect(t.encabezado().textContent).toBe('Módulo 0: conocer los puntos');
    expect(document.activeElement).toBe(t.encabezado());
    await usar(usuario, 'Confirmar');
    expect(ordenes(falso)).toEqual([0b111111]);
  });

  it('342: sin sonidos se omiten los dos pasos', async () => {
    const { usuario, audio, anuncios } = await enElCajetin('prueba', {}, { audio: true });
    await usuario.click(screen.getByRole('checkbox', { name: 'Reproducir clics y tonos' }));
    await usar(usuario, 'Confirmar');
    expect(anuncios).toEqual([t.VUELVE_AL_PRINCIPIO]);
    expect(audio.sonidos).toEqual([]);
    cleanup();
    vi.unstubAllGlobals();
    const sinAudio = await enElCajetin('prueba');
    await usar(sinAudio.usuario, 'Confirmar');
    expect(sinAudio.anuncios).toEqual([t.VUELVE_AL_PRINCIPIO]);
  });

  it('343: los botones de puntos no suenan ni dicen nada', async () => {
    const { falso, audio, anuncios } = await enElCajetin('primer sonido');
    await pasar(20_000);
    await pulsar(falso, 1, 5);
    await pasar(500);
    expect(audio.sonidos).toEqual([]);
    expect(anuncios).toEqual([]);
  });

  it('407: Repetir vuelve a tocar el tono con su texto', async () => {
    const { usuario, audio, anuncios } = await enElCajetin('segundo sonido');
    await usar(usuario, 'Repetir');
    expect(audio.sonidos).toEqual(['otra vez']);
    expect(anuncios).toEqual([t.T9]);
  });

  it('419 y 420: Confirmar en el primer sonido y Siguiente en el segundo dan T33, sin tono', async () => {
    const { usuario, audio, anuncios } = await enElCajetin('primer sonido');
    await usar(usuario, 'Confirmar', 'Siguiente', 'Siguiente');
    expect(anuncios).toEqual([t.T33, t.T9, t.T33]);
    expect(audio.sonidos).toEqual(['otra vez']);
  });
});

describe('RF-44 y RNF-01: revisión con axe', () => {
  it.each(['entrada', 'los seis', 'punto 3', 'explicación', 'prueba', 'primer sonido'] as const)(
    '409: «%s» no tiene fallos',
    async (paso) => {
      await enElCajetin(paso);
      vi.useRealTimers();
      const { violations } = await axe.run(document.body, {
        rules: { 'color-contrast': { enabled: false } },
      });
      expect(violations.map((v) => v.id)).toEqual([]);
    },
  );
});
