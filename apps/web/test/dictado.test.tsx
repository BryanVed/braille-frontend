// RF-15: qué se ve y qué se oye al dictar una letra y al responderla (F7). La clasificación de cada
// respuesta se prueba en `packages/braille-core/test/evaluacion.test.ts`. Los números son los de los casos
// aprobados.
import { cleanup, render, screen, within } from '@testing-library/react';
import axe from 'axe-core';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { MODULOS, letrasDeModulo } from '@braille/core';
import { OpcionesDeSignos } from '../src/practica/OpcionesDeSignos';
import { MASCARAS_A_J, completarLectura, pasarVentana, usarRelojSimulado } from './ayudas';
import {
  MARCADOS,
  dictar,
  enviarVirtual,
  escribiendo,
  listaDeLetras,
  ordenes,
  pasar,
  presionar,
  pulsar,
  soltar,
  tecla,
} from './ayudas-escritura';
import { boton, cerrarLetra, escribir, escritura, montar } from './ayudas-modulo';

vi.setConfig({ testTimeout: 20_000 });
usarRelojSimulado();

afterEach(() => {
  cleanup();
  localStorage.clear();
  vi.unstubAllGlobals();
});

const opcionesDe = (lista: HTMLElement) =>
  within(lista)
    .getAllByRole('option')
    .map((o) => o.textContent);

describe('RF-15 y RF-35: dictar no da la respuesta', () => {
  it('231 y 232: ni la consigna ni la lista «Letra que se dicta» dicen los puntos', async () => {
    const { usuario, anuncios } = await escribiendo();
    expect(opcionesDe(listaDeLetras())).toEqual([...'abcdefghij']);

    await dictar(usuario, 'c');

    expect(screen.getByRole('option', { name: 'c', selected: true })).toBeTruthy();
    const ejercicio = within(screen.getByRole('region', { name: 'Ejercicio' }));
    expect(ejercicio.getByText((_, e) => e?.textContent === 'Escriba la ce.')).toBeTruthy();
    await usuario.click(boton('Repetir instrucción'));
    await pasarVentana();
    expect(anuncios).toEqual(['Escriba la ce.']);
    const resultados = await axe.run(document.body);
    expect(resultados.violations.map((v) => v.id)).toEqual([]);
  });

  it('232: ninguna de las 27 letras de los módulos se muestra con sus puntos', () => {
    const letras = MODULOS.flatMap(letrasDeModulo);
    render(
      <select aria-label="Letras">
        <OpcionesDeSignos grupos={[{ titulo: 'Todas', signos: letras }]} />
      </select>,
    );
    expect(opcionesDe(screen.getByLabelText('Letras')).join('')).toBe(
      'abcdefghijklmnopqrstuvxyzñw',
    );
  });

  it('234: la lista «Signo» de la herramienta de prueba conserva los puntos', async () => {
    const { usuario } = await montar({}, true);
    await completarLectura(usuario);
    const opciones = opcionesDe(screen.getByLabelText('Signo'));
    expect(opciones).toContain('d: puntos 1, 4 y 5');
    expect(opciones).toContain('signo de mayúscula: puntos 4 y 6');
  });
});

describe('RF-15: la misma explicación con las cuatro entradas', () => {
  type Contexto = Awaited<ReturnType<typeof escribiendo>>;
  /** Los pulsadores de los puntos 2 y 6 con los botones sin espejo. */
  const enDirecta = async ({ usuario, falso, anuncios }: Contexto) => {
    await usuario.click(boton('Directa, sin espejo'));
    await pasarVentana();
    anuncios.length = 0;
    for (const p of [2, 6]) falso.presionarPunto(p);
    for (const p of [2, 6]) falso.soltarPunto(p);
    await cerrarLetra();
  };
  const ENTRADAS: Record<string, (contexto: Contexto) => Promise<void>> = {
    'los botones en pizarra': async ({ falso }) => {
      await pulsar(falso, 2, 6);
      await cerrarLetra();
    },
    'los botones en directa': enDirecta,
    'el teclado': async () => {
      for (const t of ['d', 'l']) tecla('keyDown', t);
      for (const t of ['d', 'l']) tecla('keyUp', t);
      await pasarVentana();
    },
    'la celda virtual': async ({ usuario }) => {
      await enviarVirtual(usuario, 2, 6);
      await pasarVentana();
    },
  };

  it.each(Object.entries(ENTRADAS))(
    '240, 244 y 255: con %s, dos puntos que no son letra se dicen como puntos',
    async (_entrada, responder) => {
      const contexto = await escribiendo();
      await dictar(contexto.usuario, 'c');

      await responder(contexto);

      expect(contexto.anuncios[0]).toBe(
        'Marcó los puntos 2 y 6. Faltaron los puntos 1 y 4 y sobraron los puntos 2 y 6.',
      );
      expect(screen.getByText(/^Últim[ao] (letra|acorde)/).textContent).toMatch(
        /: puntos 2 y 6, que no es ninguna letra\.$/,
      );
      // 253: sigue la misma letra y el error no cuenta.
      expect(listaDeLetras().value).toBe('c');
      expect(escritura().getByText('Faltan 10 letras por escribir.')).toBeTruthy();
    },
  );
});

describe('RF-35: el visor no muestra la respuesta de la letra que se dicta', () => {
  type Contexto = Awaited<ReturnType<typeof escribiendo>>;
  const VACIO = 'Sin puntos escritos para esta letra.';
  const ULTIMO = /^Últim[ao] (letra|acorde)/;
  /** Lo que se lee en el visor y los puntos que dibuja. */
  const visor = () => {
    const seccion = screen.getByRole('region', { name: 'Visor de la celda' });
    const dibujados = [...seccion.querySelectorAll('[data-estado]:not([data-estado="vacio"])')];
    return {
      texto: seccion.querySelector('.estado-celda')?.textContent,
      dibujados: dibujados.map((punto) => punto.textContent).join(''),
    };
  };
  const ENTRADAS: [string, (contexto: Contexto) => Promise<void>][] = [
    [
      'los botones',
      async ({ falso }) => {
        await pulsar(falso, 1, 4);
        await cerrarLetra();
      },
    ],
    [
      'el teclado',
      async () => {
        for (const t of ['f', 'j']) tecla('keyDown', t);
        for (const t of ['f', 'j']) tecla('keyUp', t);
        await pasarVentana();
      },
    ],
    [
      'la celda virtual',
      async ({ usuario }) => {
        await enviarVirtual(usuario, 1, 4);
        await pasarVentana();
      },
    ],
  ];
  const RESPUESTAS = ENTRADAS.flatMap(([entrada, escribirLaCe]) => [
    { entrada, escribirLaCe, resultado: 'un acierto', dictada: 'c', otra: 'c' },
    { entrada, escribirLaCe, resultado: 'un acierto', dictada: 'c', otra: 'h' },
    { entrada, escribirLaCe, resultado: 'un error', dictada: 'd', otra: 'c' },
    { entrada, escribirLaCe, resultado: 'un error', dictada: 'd', otra: 'h' },
  ]);

  it.each(RESPUESTAS)(
    '267: con $entrada, tras $resultado escribiendo la c, elegir la $otra vacía el visor',
    async ({ escribirLaCe, dictada, otra }) => {
      const contexto = await escribiendo();
      await dictar(contexto.usuario, dictada);
      await escribirLaCe(contexto);
      await cerrarLetra(); // también la invitación a comparar
      // Sin cambiar de letra, lo que se escribió se sigue viendo.
      expect(visor().texto).toMatch(ULTIMO);
      expect(visor().texto).toMatch(/: puntos 1 y 4, la ce\.$/);
      expect(visor().dibujados).toBe('14');
      const dichos = [...contexto.anuncios];
      const movidos = ordenes(contexto.falso);

      await dictar(contexto.usuario, otra);
      await pasar(1_050); // también un segundo mensaje que esperara su turno

      expect(visor()).toEqual({ texto: VACIO, dibujados: '' });
      expect(contexto.anuncios).toEqual(dichos);
      expect(ordenes(contexto.falso)).toEqual(movidos);
    },
  );

  it('267: cambiar de módulo vacía el visor, y tocar el mismo módulo no', async () => {
    const { usuario, falso, anuncios } = await escribiendo();
    await escribir(falso, MASCARAS_A_J);
    // Tras un acierto, tocar el mismo módulo conserva lo escrito.
    await usuario.click(boton(/^Módulo 1/));
    await pasarVentana();
    expect(visor()).toEqual({
      texto: 'Última letra con el dispositivo, en pizarra: puntos 2, 4 y 5, la jota.',
      dibujados: '245',
    });
    await pulsar(falso, 1, 3); // la ka, por error
    await cerrarLetra();
    await cerrarLetra();
    expect(visor().texto).toMatch(/: puntos 1 y 3, la ka\.$/);
    await usuario.click(boton(/^Módulo 1/));
    await pasarVentana();
    expect(visor().texto).toMatch(/: puntos 1 y 3, la ka\.$/);

    const dichos = [...anuncios];
    const movidos = ordenes(falso);
    await usuario.click(boton(/^Módulo 2/));
    await pasar(1_050);
    // Solo se oye la entrada al módulo, como siempre, y la celda no se mueve.
    expect(anuncios).toEqual([
      ...dichos,
      'Módulo 2, Serie 2: de la ka a la te. Faltan 10 letras por presentar.',
    ]);
    expect(ordenes(falso)).toEqual(movidos);
    await completarLectura(usuario);

    expect(listaDeLetras().value).toBe('k');
    expect(visor()).toEqual({ texto: VACIO, dibujados: '' });
  });

  it('267: lo que se está marcando al elegir otra letra se sigue viendo', async () => {
    const { usuario, falso } = await escribiendo();
    await pulsar(falso, 1);
    await cerrarLetra();
    await presionar(falso, 1, 2);
    expect(visor().texto).toMatch(MARCADOS);

    await dictar(usuario, 'f');

    expect(visor()).toEqual({
      texto: 'Marcados con el dispositivo: puntos 1 y 2.',
      dibujados: '12',
    });
    await soltar(falso, 1, 2);
    await cerrarLetra();
    expect(visor()).toEqual({ texto: VACIO, dibujados: '' });
  });
});
