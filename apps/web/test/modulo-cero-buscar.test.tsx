// RF-44: módulo 0, «Buscar el punto» y el descanso. Los números son los de los casos aprobados de F8 (sitio).
import { cleanup, screen } from '@testing-library/react';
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
} from './ayudas-escritura';
import * as t from './ayudas-cajetin';
import {
  enElCajetin,
  enElCajetinConVoz,
  loQueTardaEnLeerse,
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

/** El punto 2, que es el primero que sale con el orden fijo. */
const PUNTO_2 = 0b000010;
const ESPERA_T10A = loQueTardaEnLeerse(t.T10A);

/** Con el lector, recién pulsado el Confirmar que empieza a buscar: T10a todavía no se publica. */
async function empezarABuscar() {
  const todo = await enElCajetin('segundo sonido');
  await todo.usuario.click(boton('Confirmar'));
  await adelantar(0);
  return todo;
}

/** Igual, con la voz del sitio: suena T10a, y termina cuando la prueba lo ordena. */
async function empezarABuscarConVoz() {
  const todo = await enElCajetinConVoz('segundo sonido');
  await todo.usuario.click(boton('Confirmar'));
  await pasar(100);
  return todo;
}

describe('RF-44, casos 344 y 412: el aviso, la espera de lectura y el primer punto', () => {
  it('344: con el lector, la celda se mueve al terminar la espera y T10b sale tras el `ack`', async () => {
    const { falso, anuncios } = await empezarABuscar();
    cambiarOpciones(falso, { responderAck: false });
    await pasar(60);
    expect(anuncios).toEqual([t.T10A]);
    await pasar(ESPERA_T10A - 100);
    expect(ordenes(falso)).toEqual([]);
    await pasar(200);
    expect(ordenes(falso)).toEqual([PUNTO_2]);
    await pasar(1_000);
    expect(anuncios).toEqual([t.T10A]);
    await confirmar(falso);
    await pasar(100);
    expect(anuncios).toEqual([t.T10A, t.T10B]);
    await pasar(10_000);
    expect(anuncios).toEqual([t.T10A, t.T10B]);
    expect(ordenes(falso)).toEqual([PUNTO_2]);
  });

  it('344: con la voz, la celda se mueve cuando la frase termina', async () => {
    const { falso, sintesis } = await empezarABuscarConVoz();
    expect(sintesis.sonando).toBe(t.T10A);
    await pasar(6_000);
    expect(ordenes(falso)).toEqual([]);
    sintesis.terminar();
    await pasar(300);
    expect(ordenes(falso)).toEqual([PUNTO_2]);
    expect(sintesis.dichas).toEqual([t.T10A, t.T10B]);
  });

  it('342 y 344: sin los sonidos, T10a empieza diciendo que terminó la prueba', async () => {
    const { usuario, falso, anuncios } = await enElCajetin('prueba');
    await usar(usuario, 'Confirmar');
    expect(anuncios).toEqual([t.T10A_TRAS_LA_PRUEBA]);
    await pasar(loQueTardaEnLeerse(t.T10A_TRAS_LA_PRUEBA));
    expect(anuncios).toEqual([t.T10A_TRAS_LA_PRUEBA, t.T10B]);
    expect(ordenes(falso)).toEqual([PUNTO_2]);
  });

  it('412: Repetir en la espera publica el mismo aviso y la espera empieza de nuevo', async () => {
    const { usuario, falso, anuncios } = await empezarABuscar();
    await pasar(3_000);
    await usuario.click(boton('Repetir'));
    await pasar(ESPERA_T10A - 200);
    expect(anuncios).toEqual([t.T10A, t.T10A]);
    expect(ordenes(falso)).toEqual([]);
    await pasar(600);
    expect(ordenes(falso)).toEqual([PUNTO_2]);
    expect(anuncios).toEqual([t.T10A, t.T10A, t.T10B]);
  });

  it('412: con la voz, el aviso que se corta no termina la espera', async () => {
    const { usuario, falso, sintesis } = await empezarABuscarConVoz();
    await usuario.click(boton('Repetir'));
    await pasar(500);
    expect(sintesis.dichas).toEqual([t.T10A, t.T10A]);
    expect(ordenes(falso)).toEqual([]);
    sintesis.terminaSola = true;
    sintesis.terminar();
    await pasar(300);
    expect(sintesis.dichas).toEqual([t.T10A, t.T10A, t.T10B]);
    expect(ordenes(falso)).toEqual([PUNTO_2]);
  });

  it('412: Repetir antes de que salga el aviso no lo dice dos veces', async () => {
    const { anuncios } = await enElCajetin('segundo sonido');
    usarEnseguida(boton('Confirmar'));
    usarEnseguida(boton('Repetir'));
    await pasar(3_000);
    expect(anuncios).toEqual([t.T10A]);
  });

  it('351: con la celda en camino, Repetir no se adelanta; y después, la frase corta', async () => {
    const { usuario, falso, anuncios } = await empezarABuscar();
    cambiarOpciones(falso, { responderAck: false });
    await pasar(ESPERA_T10A + 200);
    await usar(usuario, 'Repetir');
    expect(anuncios).toEqual([t.T10A]);
    await confirmar(falso);
    await pasar(100);
    expect(anuncios).toEqual([t.T10A, t.T10B]);
    cambiarOpciones(falso, { responderAck: true });
    await usar(usuario, 'Repetir');
    expect(ordenes(falso)).toEqual([PUNTO_2, PUNTO_2]);
    expect(anuncios).toEqual([t.T10A, t.T10B, t.T10B_CORTO]);
  });

  it('365: si la celda no levanta el punto, lo dice, y Repetir lo intenta otra vez', async () => {
    const { usuario, falso, anuncios } = await empezarABuscar();
    cambiarOpciones(falso, { responderAck: false });
    await pasar(ESPERA_T10A + 200);
    await fallar(falso);
    await pasar(300);
    expect(anuncios).toEqual([t.T10A, t.NO_RESPONDIO]);
    cambiarOpciones(falso, { responderAck: true });
    await usar(usuario, 'Repetir');
    expect(anuncios).toEqual([t.T10A, t.NO_RESPONDIO, t.T10B]);
  });
});

describe('RF-44, caso 352: la voz que falla no detiene el ejercicio', () => {
  it('si falla, el aviso queda escrito y rige la espera del lector', async () => {
    const { falso, sintesis } = await empezarABuscarConVoz();
    sintesis.fallar();
    await pasar(ESPERA_T10A - 100);
    expect(ordenes(falso)).toEqual([]);
    await pasar(300);
    expect(ordenes(falso)).toEqual([PUNTO_2]);
    expect(sintesis.dichas).toEqual([t.T10A, t.T10B]);
  });

  it('si nunca empieza, tampoco', async () => {
    const { usuario, falso, sintesis } = await enElCajetinConVoz('segundo sonido');
    sintesis.empiezaSola = false;
    await usuario.click(boton('Confirmar'));
    await pasar(6_000 + ESPERA_T10A);
    expect(ordenes(falso)).toEqual([PUNTO_2]);
  });

  it('si no avisa que terminó, rige su límite de seguridad', async () => {
    const { falso } = await empezarABuscarConVoz();
    await pasar(3_000 + 150 * t.T10A.length + 500);
    expect(ordenes(falso)).toEqual([PUNTO_2]);
  });
});

describe('RF-44, casos 345 y 421: antes de que se publique la consigna', () => {
  it('345: un grupo que empieza antes de T10b se ignora entero, y no suena', async () => {
    const { falso, audio, anuncios } = await empezarABuscar();
    await pasar(500);
    await pulsar(falso, 3);
    await presionar(falso, 5);
    await pasar(ESPERA_T10A + 200);
    expect(anuncios).toEqual([t.T10A, t.T10B]);
    await soltar(falso, 5);
    await pasar(1_000);
    expect(anuncios).toEqual([t.T10A, t.T10B]);
    expect(audio.sonidos).toEqual([]);
  });

  it.each(['Siguiente', 'Confirmar'] as const)(
    '421: %s no hace nada ni deja T33 esperando, antes de T10a, en su espera y con la celda en camino',
    async (accion) => {
      const { usuario, falso, anuncios } = await empezarABuscar();
      cambiarOpciones(falso, { responderAck: false });
      await usuario.click(boton(accion));
      await pasar(1_000);
      expect(anuncios).toEqual([t.T10A]);
      await usuario.click(boton(accion));
      await pasar(ESPERA_T10A - 800);
      expect(ordenes(falso)).toEqual([PUNTO_2]);
      await usuario.click(boton(accion));
      await pasar(400);
      await confirmar(falso);
      await pasar(600);
      expect(anuncios).toEqual([t.T10A, t.T10B]);
      await usar(usuario, accion);
      expect(anuncios).toEqual([t.T10A, t.T10B, t.T33]);
      expect(ordenes(falso)).toEqual([PUNTO_2]);
    },
  );
});

describe('RF-44, caso 338: la celda no confirmó que bajó', () => {
  /** La celda baja al explicar los botones. Aquí esa orden sigue en camino cuando empieza a buscar. */
  async function empezarConLaCeldaBajando<T extends Awaited<ReturnType<typeof enElCajetin>>>(
    todo: T,
  ) {
    cambiarOpciones(todo.falso, { responderAck: false });
    await usar(todo.usuario, 'Confirmar', 'Confirmar');
    await todo.usuario.click(boton('Confirmar'));
    await adelantar(0);
    todo.anuncios.length = 0;
    return todo;
  }

  const conElLector = async () => empezarConLaCeldaBajando(await enElCajetin('punto 6'));

  it('si falla durante la espera, se dice una vez, después de T10a y antes de mover la celda', async () => {
    const { falso, anuncios } = await conElLector();
    await pasar(500);
    await fallar(falso);
    const espera = loQueTardaEnLeerse(t.T10A_TRAS_LA_PRUEBA);
    await pasar(espera - 300);
    expect(anuncios).toEqual([t.T10A_TRAS_LA_PRUEBA, t.NO_BAJO]);
    expect(ordenes(falso)).toEqual([0]);
    await pasar(loQueTardaEnLeerse(t.NO_BAJO) + 100);
    expect(ordenes(falso)).toEqual([0, PUNTO_2]);
    await confirmar(falso);
    await pasar(3_000);
    expect(anuncios).toEqual([t.T10A_TRAS_LA_PRUEBA, t.NO_BAJO, t.T10B]);
  });

  it('si falló justo antes de empezar y no se alcanzó a decir, lo dice el mismo lugar', async () => {
    const { usuario, falso, anuncios } = await enElCajetin('punto 6');
    cambiarOpciones(falso, { responderAck: false });
    await usar(usuario, 'Confirmar', 'Confirmar');
    await fallar(falso);
    cambiarOpciones(falso, { responderAck: true });
    await usuario.click(boton('Confirmar'));
    anuncios.length = 0;
    await pasar(loQueTardaEnLeerse(t.T10A_TRAS_LA_PRUEBA) + 400);
    expect(anuncios).toEqual([t.T10A_TRAS_LA_PRUEBA, t.NO_BAJO]);
    await pasar(loQueTardaEnLeerse(t.NO_BAJO));
    expect(ordenes(falso)).toEqual([0, PUNTO_2]);
    await pasar(3_000);
    expect(anuncios).toEqual([t.T10A_TRAS_LA_PRUEBA, t.NO_BAJO, t.T10B]);
  });

  it('si ya se ordenó levantar, no se dice', async () => {
    const todo = await enElCajetinConVoz('punto 6');
    todo.sintesis.terminaSola = true;
    const { falso, sintesis } = await empezarConLaCeldaBajando(todo);
    await pasar(300); // la espera ya terminó: levantar el punto solo aguarda a que la otra orden se resuelva
    expect(ordenes(falso)).toEqual([0]);
    await fallar(falso);
    expect(ordenes(falso)).toEqual([0, PUNTO_2]);
    await confirmar(falso);
    await pasar(2_000);
    expect(sintesis.dichas.slice(-2)).toEqual([t.T10A_TRAS_LA_PRUEBA, t.T10B]);
    expect(sintesis.dichas).not.toContain(t.NO_BAJO);
  });

  it('con Menú abierto durante la espera, se dice después de la pregunta', async () => {
    const { usuario, falso, anuncios } = await conElLector();
    await pasar(500);
    await fallar(falso);
    await usar(usuario, 'Menú');
    await pasar(1_000);
    expect(anuncios).toEqual([t.T10A_TRAS_LA_PRUEBA, t.T31, t.NO_BAJO]);
  });
});

describe('RF-44, casos 346 y 347: los seis puntos salen desordenados y ocultos', () => {
  it('347: el punto levantado no aparece en ningún lugar de la página', async () => {
    const { falso } = await enElCajetin('aviso de buscar', {}, { audio: true });
    await pasar(ESPERA_T10A);
    expect(ordenes(falso)).toEqual([PUNTO_2]);
    expect(t.region()).toBe(t.T10B);
    const visto = [
      t.seccion().textContent,
      ...[...document.querySelectorAll('[aria-label], [title]')].map(
        (e) => `${e.getAttribute('aria-label')} ${e.getAttribute('title')}`,
      ),
    ].join(' ');
    // Lo único que nombra puntos es el área, que los nombra todos.
    expect(visto.replaceAll(t.AREA, '')).not.toMatch(/punto \d|puntos \d|punto dos|columna/i);
  });
});

describe('RF-44, casos 418, 431 y 432: el área de práctica y el foco', () => {
  it('418 y P72: tiene el nombre aprobado, también a la vista, y va antes de los cuatro botones', async () => {
    const { usuario } = await empezarABuscar();
    expect(t.encabezado().textContent).toBe('Módulo 0: buscar el punto');
    expect(screen.getByRole('application', { name: t.AREA }).textContent).toBe(t.AREA);
    expect(document.activeElement).toBe(t.area());
    for (const nombre of t.CUATRO) {
      await usuario.tab();
      expect(document.activeElement).toBe(boton(nombre));
    }
  });

  it('431: el foco llega al área antes de que se publique T10a', async () => {
    const { anuncios } = await empezarABuscar();
    expect(document.activeElement).toBe(t.area());
    expect(anuncios).toEqual([]);
    await pasar(100);
    expect(anuncios).toEqual([t.T10A]);
  });

  it('431: si la persona tenía el foco fuera del módulo, no se mueve', async () => {
    const { falso, anuncios } = await enElCajetin('segundo sonido');
    const ajuste = screen.getByRole('checkbox', { name: 'Reproducir clics y tonos' });
    ajuste.focus();
    boton('Confirmar').click(); // sin llevar el foco, como un lector de pantalla
    await pasar(300);
    expect(anuncios).toEqual([t.T10A]);
    expect(document.activeElement).toBe(ajuste);
    expect(ordenes(falso)).toEqual([]);
  });

  it('407: la tecla Espacio, dentro del área, es Repetir', async () => {
    const { usuario, anuncios } = await empezarABuscar();
    await pasar(1_000);
    await usuario.keyboard(' ');
    await pasar(100);
    expect(anuncios).toEqual([t.T10A, t.T10A]);
  });

  it('418: el área no está al conocer los puntos ni en la pausa', async () => {
    const { usuario } = await enElCajetin('segundo sonido');
    expect(screen.queryByRole('application')).toBeNull();
    await usar(usuario, 'Confirmar', 'Menú');
    expect(t.area()).toBeTruthy(); // sigue durante la pregunta (433)
    await usar(usuario, 'Siguiente', 'Confirmar');
    expect(screen.queryByRole('application')).toBeNull();
  });

  it('409: el área, sin fallas de axe', async () => {
    await empezarABuscar();
    vi.useRealTimers();
    const { violations } = await axe.run(document.body, {
      rules: { 'color-contrast': { enabled: false } },
    });
    expect(violations).toEqual([]);
  });
});
