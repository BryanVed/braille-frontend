// RF-18, P62: la voz del sitio dice qué módulo de la lista tiene el foco, con su estado. Los números son los
// de los casos del sitio de RF-44. El orden con los demás mensajes está en `narrador.test.tsx`.
import { act, cleanup, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { MASCARAS_A_J, usarRelojSimulado } from './ayudas';
import {
  cambiarOpciones,
  confirmar,
  escribiendo,
  escribiendoConVoz,
  fallar,
  pasar,
  tecla,
} from './ayudas-escritura';
import { boton, escribir, montar, PRESENTAR, SIGUIENTE } from './ayudas-modulo';
import { instalarSintesis, SintesisFalsa } from './sintesis-falsa';

usarRelojSimulado();

afterEach(() => {
  cleanup();
  localStorage.clear();
  vi.unstubAllGlobals();
});

const enfocar = async (nombre: string | RegExp) => {
  act(() => boton(nombre).focus());
  await pasar(100);
};
const ENTRADA_AL_1 = 'Módulo 1, Serie 1: de la a a la jota. Escriba la a.';
const CERRADO_EL_2 = 'Módulo 2 cerrado. Se abre al aprobar el módulo 1.';

/** Práctica abierta con la voz, sin presentar ninguna letra. */
async function alEmpezarConVoz() {
  localStorage.setItem('braille.narracion', 'voz');
  const sintesis = instalarSintesis(new SintesisFalsa());
  const todo = await montar();
  return { ...todo, sintesis };
}

describe('RF-18, P62: qué módulo tiene el foco, con la voz del sitio', () => {
  it('427: con Tabulador se oye cada módulo con su estado, y cada uno corta al anterior', async () => {
    const { usuario, sintesis } = await escribiendoConVoz();
    await enfocar(/^Módulo 0/);
    for (let n = 1; n <= 3; n += 1) {
      await usuario.tab();
      await pasar(100);
    }
    expect(sintesis.dichas).toEqual([
      'Módulo 0, todavía no disponible',
      'Módulo 1, abierto',
      'Módulo 2, cerrado',
      'Módulo 3, cerrado',
    ]);
    expect(sintesis.sonando).toBe('Módulo 3, cerrado');
  });

  it('427: el estado es el que se ve en la lista', async () => {
    const { falso, sintesis } = await escribiendoConVoz();
    sintesis.terminaSola = true;
    await escribir(falso, MASCARAS_A_J);
    await pasar(1_000);
    sintesis.dichas.length = 0;
    await enfocar(/^Módulo 1/);
    await enfocar(/^Módulo 2/);
    expect(sintesis.dichas).toEqual(['Módulo 1, aprobado', 'Módulo 2, abierto']);
  });

  it('427: los demás controles no se dicen', async () => {
    const { usuario, sintesis } = await escribiendoConVoz();
    await enfocar(PRESENTAR);
    await enfocar(SIGUIENTE);
    await enfocar('Directa, sin espejo');
    await usuario.tab();
    await pasar(100);
    expect(sintesis.dichas).toEqual([]);
  });

  it('427: activar con Enter el módulo enfocado dice lo de hoy, y corta el nombre', async () => {
    const { usuario, sintesis } = await escribiendoConVoz();
    await enfocar(/^Módulo 1/);
    await usuario.keyboard('{Enter}');
    await pasar(100);
    expect(sintesis.dichas).toEqual(['Módulo 1, abierto', ENTRADA_AL_1]);
    expect(sintesis.sonando).toBe(ENTRADA_AL_1);
    sintesis.terminar();
    await enfocar(/^Módulo 2/);
    await usuario.keyboard(' ');
    await pasar(100);
    expect(sintesis.dichas.slice(2)).toEqual(['Módulo 2, cerrado', CERRADO_EL_2]);
  });

  it('427: con el ratón solo se oye lo de hoy, y después el Tabulador sí dice el nombre', async () => {
    const { usuario, sintesis } = await escribiendoConVoz();
    await usuario.click(boton(/^Módulo 1/));
    await pasar(100);
    await usuario.click(boton(/^Módulo 1/)); // ya tenía el foco
    await pasar(100);
    expect(sintesis.pedidas).toEqual([ENTRADA_AL_1, ENTRADA_AL_1]);
    await usuario.tab();
    await pasar(100);
    expect(sintesis.dichas.at(-1)).toBe('Módulo 2, cerrado');
  });

  it('427: si el nombre todavía esperaba, activar el módulo no lo dice antes de lo de hoy', async () => {
    const { usuario, falso, sintesis } = await escribiendoConVoz();
    await escribir(falso, [1]);
    await pasar(300);
    await enfocar(/^Módulo 2/);
    await usuario.keyboard('{Enter}');
    await pasar(100);
    sintesis.terminar();
    await pasar(100);
    expect(sintesis.dichas).toEqual(['Correcto: la a. Ahora escriba la be.', CERRADO_EL_2]);
  });

  it('428: espera al resultado; si el foco ya salió de la lista, no se dice', async () => {
    const { falso, sintesis } = await escribiendoConVoz();
    await escribir(falso, [1]);
    await pasar(300);
    const resultado = 'Correcto: la a. Ahora escriba la be.';
    expect(sintesis.sonando).toBe(resultado);
    await enfocar(/^Módulo 1/);
    await enfocar(/^Módulo 2/);
    expect(sintesis.dichas).toEqual([resultado]);
    sintesis.terminar();
    await pasar(100);
    expect(sintesis.dichas).toEqual([resultado, 'Módulo 2, cerrado']);

    sintesis.terminar();
    await escribir(falso, [3]);
    await pasar(300);
    await enfocar(/^Módulo 1/);
    await enfocar(PRESENTAR);
    sintesis.terminar();
    await pasar(100);
    expect(sintesis.dichas.slice(2)).toEqual(['Correcto: la be. Ahora escriba la ce.']);
  });

  it('428: espera a «Dispositivo listo», al conectar y al recuperarse de un reinicio', async () => {
    const { falso, sintesis } = await alEmpezarConVoz();
    const comprobar = async () => {
      await vi.waitFor(() => expect(sintesis.sonando).toMatch(/^Dispositivo listo\./));
      const aviso = sintesis.sonando;
      await enfocar(/^Módulo 1/);
      expect(sintesis.sonando).toBe(aviso);
      while (sintesis.sonando !== '' && !sintesis.sonando.startsWith('Módulo 1, ')) {
        sintesis.terminar();
        await pasar(100);
      }
      expect(sintesis.sonando).toBe('Módulo 1, abierto');
    };
    await comprobar();
    act(() => boton(/^Módulo 1/).blur());
    falso.reiniciar();
    await pasar(1_000);
    await comprobar();
  });

  it.each([
    ['sigue en la lista', /^Módulo 2/, 'Módulo 2, cerrado'],
    ['ya salió de la lista, y no se dice', PRESENTAR, ''],
  ])('428: espera a que se diga que la celda no bajó; el foco %s', async (_, foco, despues) => {
    const { falso, sintesis } = await escribiendoConVoz();
    cambiarOpciones(falso, { responderAck: false });
    tecla('keyDown', 'f');
    tecla('keyUp', 'f');
    await pasar(100);
    await fallar(falso);
    await pasar(500);
    sintesis.terminar();
    await pasar(100);
    const noBajo = 'La celda no confirmó que bajó. Puede seguir escribiendo.';
    expect(sintesis.sonando).toBe(noBajo);
    await enfocar(/^Módulo 1/);
    await enfocar(foco);
    expect(sintesis.sonando).toBe(noBajo);
    sintesis.terminar();
    await pasar(500);
    expect(sintesis.sonando).toBe(despues);
  });

  it('429: corta la presentación que ya se oye, y la letra cuenta como presentada', async () => {
    const { usuario, falso, sintesis } = await alEmpezarConVoz();
    sintesis.terminaSola = true;
    await pasar(300);
    sintesis.terminaSola = false;
    cambiarOpciones(falso, { responderAck: false });
    await usuario.click(boton(PRESENTAR));
    await confirmar(falso);
    await pasar(100);
    expect(sintesis.sonando).toMatch(/^Letra 1 de 10\./);
    await enfocar(/^Módulo 1/);
    expect(sintesis.sonando).toBe('Módulo 1, abierto');
    sintesis.terminar();
    await usuario.keyboard('{Enter}');
    await pasar(100);
    expect(sintesis.sonando).toMatch(/Faltan 9 letras por presentar\./);
  });

  it('430: no se escribe en la región ni cambia el texto que se ve', async () => {
    const { usuario, sintesis } = await escribiendoConVoz();
    await usuario.click(boton(/^Módulo 1/));
    await pasar(100);
    const seVe = () => screen.queryAllByText(ENTRADA_AL_1).length;
    expect(seVe()).toBe(1);
    await enfocar(/^Módulo 2/);
    expect(sintesis.sonando).toBe('Módulo 2, cerrado');
    expect(seVe()).toBe(1);
    expect(screen.getByRole('status').textContent).toBe('');
    expect(screen.queryByText('Módulo 2, cerrado')).toBeNull();
  });

  it('430: con el lector de pantalla no se dice nada', async () => {
    const sintesis = instalarSintesis();
    const { anuncios } = await escribiendo();
    await enfocar(/^Módulo 1/);
    await enfocar(/^Módulo 2/);
    await pasar(1_000);
    expect(anuncios).toEqual([]);
    expect(sintesis.pedidas).toEqual([]);
  });
});
