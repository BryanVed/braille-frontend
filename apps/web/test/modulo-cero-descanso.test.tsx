// RF-44: el descanso al terminar de buscar, y cómo se sigue con el dictado. Los números son los de los casos
// aprobados de F8 (sitio).
import { act, cleanup, screen } from '@testing-library/react';
import axe from 'axe-core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ESPERA, NOMBRE_BOTON_RECONECTAR, usarRelojSimulado } from './ayudas';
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
  enElDescanso,
  enElPrimerPunto,
  fallarHastaLaOferta,
  loQueTardaEnLeerse,
  t11,
  t17,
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

const LISTO = 'Dispositivo listo.';

/** Falta acertar el último punto, el 1, y la celda ya no confirma sola. */
async function enElUltimoPunto() {
  const todo = await enElPrimerPunto();
  for (const punto of [2, 3, 4, 5, 6]) await acertar(todo.falso, punto);
  cambiarOpciones(todo.falso, { responderAck: false });
  todo.falso.recibidos.length = 0;
  todo.anuncios.length = 0;
  todo.audio.notas.length = 0;
  return todo;
}

describe('RF-44, casos 351, 364, 369 y 456: empezar el descanso', () => {
  it('456: tras la espera del último acierto baja la celda una vez y, a la vez, lo dice', async () => {
    const { falso, anuncios } = await enElUltimoPunto();
    await acertar(falso, 1);
    expect(ordenes(falso)).toEqual([0]);
    expect(anuncios).toEqual([t11(1), t.T41]); // sin esperar el `ack`
    expect(t.region()).toBe(t.T41);
    await confirmar(falso);
    await pasar(120_000);
    expect(ordenes(falso)).toEqual([0]);
    expect(anuncios).toHaveLength(2);
    expect(t.encabezado().textContent).toBe('Módulo 0: buscar el punto');
    expect(t.cuatroBotones()).toEqual([...t.CUATRO]);
    expect(t.area()).toBeTruthy();
    const { violations } = await axe.run(t.seccion());
    expect(violations).toEqual([]);
  });

  it('456: el foco no se mueve', async () => {
    const { falso } = await enElUltimoPunto();
    act(() => boton('Repetir').focus());
    await acertar(falso, 1);
    expect(document.activeElement).toBe(boton('Repetir'));
  });

  it('369: si la celda no confirma que bajó, no se dice en el descanso', async () => {
    const { usuario, falso, anuncios } = await enElUltimoPunto();
    await acertar(falso, 1);
    await fallar(falso);
    await pasar(5_000);
    await usar(usuario, 'Repetir');
    expect(anuncios).toEqual([t11(1), t.T41, t.T41]);
    expect(ordenes(falso)).toEqual([0]);
  });

  it('364: si en la vuelta final lo deja otra vez, también termina en el descanso', async () => {
    const { usuario, falso, anuncios } = await enElPrimerPunto();
    const dejarlo = async () => {
      await fallarHastaLaOferta(falso);
      await usar(usuario, 'Siguiente', 'Confirmar');
      await pasar(loQueTardaEnLeerse(t17(2)) + 300);
    };
    await dejarlo();
    for (const punto of [3, 4, 5, 6, 1]) await acertar(falso, punto);
    expect(anuncios.at(-1)).toBe(t.T15_UNO);
    await dejarlo();
    expect(anuncios.slice(-2)).toEqual([t17(2), t.T41]);
    expect(ordenes(falso).at(-1)).toBe(0);
  });
});

describe('RF-44, casos 421, 457, 458 y 464: terminar el descanso', () => {
  /** Empezó el dictado, que primero se explica: sin mover la celda, sin sonar y con el foco en el área. */
  function empezoElDictado({ falso, anuncios, audio }: Awaited<ReturnType<typeof enElDescanso>>) {
    expect(anuncios).toEqual([t.T18]);
    expect(ordenes(falso)).toEqual([]);
    expect(audio.sonidos).toEqual([]);
    expect(t.encabezado().textContent).toBe('Módulo 0: dictado de puntos');
  }

  it('458: con Confirmar empieza el dictado, con el foco en el área', async () => {
    const todo = await enElDescanso();
    await usar(todo.usuario, 'Confirmar');
    empezoElDictado(todo);
    expect(document.activeElement).toBe(t.area());
    await pasar(loQueTardaEnLeerse(t.T18));
    expect(todo.anuncios.at(-1)).toBe(t.t23(3));
    await pulsar(todo.falso, 3);
    await pasar(400);
    expect(todo.anuncios.at(-1)).toBe(t.t20(3, 4));
  });

  it('457: con un botón de puntos termina al presionar; lo demás de ese grupo no cuenta ni se responde', async () => {
    const todo = await enElDescanso();
    await presionar(todo.falso, 3);
    await pasar(300);
    empezoElDictado(todo);
    await pasar(loQueTardaEnLeerse(t.T18));
    expect(todo.anuncios).toEqual([t.T18, t.t23(3)]);
    // Ya se dictó el 3, pero ese botón es el que terminó el descanso: ni él ni los que se sumen responden.
    await presionar(todo.falso, 3, 5);
    await soltar(todo.falso, 3, 5);
    await pasar(1_000);
    expect(todo.anuncios).toEqual([t.T18, t.t23(3)]);
    expect(ordenes(todo.falso)).toEqual([]);
    expect(todo.audio.sonidos).toEqual([]);
    await pulsar(todo.falso, 3);
    await pasar(400);
    expect(todo.anuncios.at(-1)).toBe(t.t20(3, 4));
  });

  it('457: con una tecla dentro del área, también; soltarla no responde', async () => {
    const todo = await enElDescanso();
    act(() => t.area().focus());
    tecla('keyDown', 's');
    await pasar(300);
    empezoElDictado(todo);
    expect(document.activeElement).toBe(t.area());
    await pasar(loQueTardaEnLeerse(t.T18));
    tecla('keyUp', 's');
    await pasar(400);
    expect(todo.anuncios).toEqual([t.T18, t.t23(3)]);
  });

  it('464: un `chord` sin `press` lo termina una sola vez', async () => {
    const todo = await enElDescanso();
    todo.falso.emitir({ t: 'chord', m: 0b010000 });
    await pasar(300);
    empezoElDictado(todo);
  });

  it('457: un grupo que empezó antes de que se dijera se ignora hasta soltarlo entero', async () => {
    const todo = await enElUltimoPunto();
    const { falso, anuncios, audio } = todo;
    await pulsar(falso, 1);
    await pasar(1_000);
    await presionar(falso, 2); // durante la espera del acierto
    await pasar(300 + loQueTardaEnLeerse(t11(1)));
    expect(anuncios).toEqual([t11(1), t.T41]);
    audio.notas.length = 0;
    await presionar(falso, 2, 5);
    await pasar(100);
    await soltar(falso, 2, 5);
    await pasar(1_000);
    expect(anuncios).toHaveLength(2);
    expect(audio.sonidos).toEqual([]);
    await pulsar(falso, 2);
    await pasar(300);
    expect(anuncios.at(-1)).toBe(t.T18);
  });

  it('421: antes de que salga T41 no lo terminan ni Confirmar ni un botón', async () => {
    const { falso, anuncios } = await enElUltimoPunto();
    await pulsar(falso, 1);
    // La lectura se pasa de una vez: de 5 en 5 ms tardaría más que el límite en un equipo ocupado.
    await pasar(loQueTardaEnLeerse(t11(1)));
    await vi.waitFor(() => expect(ordenes(falso)).toEqual([0]), { ...ESPERA, interval: 5 });
    expect(anuncios).toEqual([t11(1)]);
    usarEnseguida(boton('Confirmar'));
    await pulsar(falso, 3);
    await pasar(1_000);
    expect(anuncios).toEqual([t11(1), t.T41]);
  });
});

describe('RF-44, casos 419 y 459: lo que no termina el descanso', () => {
  it('Repetir, también con Espacio en el área, lo dice otra vez; Siguiente no hace nada', async () => {
    const { usuario, falso, anuncios } = await enElDescanso();
    await usar(usuario, 'Repetir');
    act(() => t.area().focus());
    await usuario.keyboard(' ');
    await pasar(400);
    await usar(usuario, 'Siguiente');
    expect(anuncios).toEqual([t.T41, t.T41, t.T33]);
    expect(ordenes(falso)).toEqual([]);
  });

  it('Menú y seguir vuelve a T41; los botones cuentan otra vez', async () => {
    const { usuario, falso, anuncios } = await enElDescanso();
    await usar(usuario, 'Menú');
    await pulsar(falso, 2);
    await pasar(100);
    await usar(usuario, 'Confirmar');
    expect(anuncios.at(-1)).toBe(t.T41);
    expect(anuncios).not.toContain(t.T18);
    await pulsar(falso, 2);
    await pasar(300);
    expect(anuncios.at(-1)).toBe(t.T18);
  });

  it('317: al salir y volver, sigue en el descanso', async () => {
    const { usuario, anuncios } = await enElDescanso();
    await usar(usuario, 'Menú', 'Siguiente', 'Confirmar');
    expect(anuncios.at(-1)).toBe(t.T32);
    await usuario.click(boton(/^Módulo 0/));
    await pasar(1_000);
    expect(anuncios.at(-1)).toBe(t.T41);
    expect(document.activeElement).toBe(t.encabezado());
    expect(t.encabezado().textContent).toBe('Módulo 0: buscar el punto');
  });

  it('otra orientación se explica y después se repite T41', async () => {
    const { usuario, falso, anuncios } = await enElDescanso();
    await usuario.click(boton('Directa, sin espejo'));
    await pasar(5_000);
    expect(anuncios.join(' ')).toMatch(/Los botones van sin espejo.*Terminó de buscar\./);
    expect(anuncios.join(' ').match(/Terminó de buscar/g)).toHaveLength(1);
    expect(ordenes(falso)).toEqual([]);
  });

  it('un reinicio deja T41 puesto, y el botón que se pide soltar no lo termina', async () => {
    const { falso, anuncios } = await enElDescanso();
    falso.reiniciar();
    await presionar(falso, 2);
    await pasar(1_500);
    await soltar(falso, 2);
    await pasar(4_000);
    expect(anuncios.join(' ')).toMatch(/Suelte todos los botones/);
    expect(anuncios.at(-1)).toBe(t.T41);
    expect(anuncios).not.toContain(t.T18);
  });

  it('al volver a conectar asegura que la celda esté abajo; el foco va al encabezado si no estaba en nada', async () => {
    const { usuario, falso, anuncios } = await enElUltimoPunto();
    await acertar(falso, 1); // la bajada queda sin confirmar
    act(() => (document.activeElement as HTMLElement).blur());
    falso.recibidos.length = 0;
    anuncios.length = 0;
    falso.desconectarCable();
    await pasar(1_200);
    expect(screen.queryByRole('application')).toBeNull();
    cambiarOpciones(falso, { responderAck: true });
    await usuario.click(boton(NOMBRE_BOTON_RECONECTAR));
    await pasar(2_500);
    expect(anuncios.slice(-2)).toEqual([LISTO, t.T41]);
    expect(ordenes(falso)).toEqual([0]);
    expect(document.activeElement).toBe(t.encabezado());
  });
});
