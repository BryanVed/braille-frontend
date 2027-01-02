// RF-44, casos 421 a 425: con la pregunta de Menú puesta no se elige nada que no se haya oído. Los números son los de
// los casos aprobados de F8 (sitio).
import { act, cleanup } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { usarRelojSimulado } from './ayudas';
import * as t from './ayudas-cajetin';
import {
  enElCajetin,
  enElCajetinConVoz,
  enElDictado,
  enElDictadoConVoz,
  enElPrimerPunto,
  enElPrimerPuntoConVoz,
  usarEnseguida,
  type AccionDeLaPagina,
} from './ayudas-cajetin';
import { ordenes, pasar, pulsar } from './ayudas-escritura';
import { boton } from './ayudas-modulo';
import { SintesisFalsa } from './sintesis-falsa';

usarRelojSimulado();
vi.setConfig({ testTimeout: 30_000 });
beforeEach(() => void t.conElOrdenFijo());
afterEach(() => {
  cleanup();
  localStorage.clear();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

type Modo = 'lector' | 'voz';
const MODOS: readonly Modo[] = ['lector', 'voz'];
const DONDE = {
  'al conocer los puntos': {
    lector: () => enElCajetin('punto 3'),
    voz: () => enElCajetinConVoz('punto 3'),
  },
  'al buscar': { lector: enElPrimerPunto, voz: enElPrimerPuntoConVoz },
  'en el dictado': { lector: enElDictado, voz: enElDictadoConVoz },
};
type Donde = keyof typeof DONDE;

/** Lo que se oye desde aquí, en orden. Con la voz, cada frase termina sola y nada queda sonando. */
async function llegar(modo: Modo, donde: Donde) {
  const todo = { sintesis: new SintesisFalsa(), ...(await DONDE[donde][modo]()) };
  const { sintesis, falso, anuncios } = todo;
  sintesis.terminaSola = true;
  if (sintesis.sonando) sintesis.terminar();
  await pasar(3_000);
  const linea = modo === 'voz' ? sintesis.dichas : anuncios;
  const empezarAContar = () => {
    linea.length = 0;
    falso.recibidos.length = 0;
  };
  empezarAContar();
  return { ...todo, linea, empezarAContar };
}
/** Uno tras otro, sin que alcance a salir nada entre ellos. */
const seguidos = (...acciones: AccionDeLaPagina[]) =>
  acciones.forEach((accion) => usarEnseguida(boton(accion)));
const callarTodo = () => act(() => void window.dispatchEvent(new Event('pagehide')));
const veces = (linea: readonly string[], frase: string) => linea.join(' ').split(frase).length - 1;

const cruces = MODOS.flatMap((modo) =>
  (Object.keys(DONDE) as Donde[]).map((donde) => [modo, donde] as const),
);

describe.each(cruces)('con %s, %s', (modo, donde) => {
  it('421 y 423: Menú, Siguiente y Confirmar seguidos no salen del módulo', async () => {
    const { linea, falso } = await llegar(modo, donde);
    seguidos('Menú', 'Siguiente', 'Confirmar');
    await pasar(1_500);
    expect(linea.join(' ')).toBe(t.T31);
    expect(t.cuatroBotones()).toEqual(t.CUATRO);
    expect(ordenes(falso)).toEqual([]);
    // La opción 2 tampoco se elige antes de oírla; después, sí.
    seguidos('Siguiente', 'Confirmar');
    await pasar(1_500);
    expect(linea.join(' ')).toBe(`${t.T31} ${t.T31_SALIR}`);
    expect(t.cuatroBotones()).toEqual(t.CUATRO);
    seguidos('Confirmar');
    await pasar(1_500);
    expect(linea.at(-1)).toBe(t.T32);
    expect(t.cuatroBotones()).toEqual([]);
  });

  it('421 y 424: Menú y Confirmar seguidos no cierran la pregunta sin oírse', async () => {
    const { linea, empezarAContar } = await llegar(modo, donde);
    seguidos('Menú', 'Confirmar');
    await pasar(1_500);
    expect(linea.join(' ')).toBe(t.T31);
    empezarAContar();
    seguidos('Confirmar');
    await pasar(1_500);
    expect(linea.length).toBeGreaterThan(0); // siguió: repite el paso
    expect(linea.join(' ')).not.toContain('¿Quiere salir');
    expect(t.cuatroBotones()).toEqual(t.CUATRO);
  });

  it('421: Repetir y Menú siguen funcionando antes de oírla, y no la dan por oída', async () => {
    const { linea } = await llegar(modo, donde);
    seguidos('Menú', 'Repetir', 'Confirmar', 'Menú', 'Confirmar');
    await pasar(2_500);
    expect(veces(linea, t.T31)).toBe(1);
    expect(veces(linea, t.T33)).toBe(1);
    expect(linea).toHaveLength(new Set(linea).size);
  });

  it.each<AccionDeLaPagina>(['Siguiente', 'Confirmar'])(
    '421: si se calló todo antes de oírla, %s la dice y no elige',
    async (accion) => {
      const { linea, falso } = await llegar(modo, donde);
      seguidos('Menú');
      callarTodo();
      await pasar(500);
      expect(linea).toEqual([]);
      seguidos(accion);
      await pasar(1_500);
      expect(linea.join(' ')).toBe(t.T31);
      seguidos('Siguiente');
      callarTodo();
      await pasar(500);
      seguidos(accion);
      await pasar(1_500);
      expect(linea.join(' ')).toBe(`${t.T31} ${t.T31_SALIR}`);
      expect(ordenes(falso)).toEqual([]);
      expect(t.cuatroBotones()).toEqual(t.CUATRO);
    },
  );
});

describe.each(cruces.filter(([, donde]) => donde !== 'al conocer los puntos'))(
  'con %s, %s, y Menú cuando falta oír un resultado',
  (modo, donde) => {
    // Delante de la pregunta no se invita a tocar: basta con cómo empieza.
    const resultado = donde === 'al buscar' ? 'Marcó el punto cinco. No es ese.' : t.t21(5, 3);

    it.each([
      ['entre el tono y su texto', 100],
      ['mientras se oye', 400],
    ])('%s: se oye el resultado y después la pregunta, y nada se elige antes', async (_, ms) => {
      const { linea, falso, sintesis, empezarAContar } = await llegar(modo, donde);
      sintesis.terminaSola = false;
      await pulsar(falso, 5);
      await pasar(ms);
      const habia = ordenes(falso).length;
      seguidos('Menú', 'Siguiente', 'Confirmar');
      await pasar(200);
      seguidos('Siguiente', 'Confirmar'); // con el lector, lo escrito dura medio segundo antes de la pregunta
      await pasar(100);
      sintesis.terminaSola = true;
      if (sintesis.sonando) sintesis.terminar();
      await pasar(2_500);
      const dicho = linea.join(' ');
      expect(veces(linea, resultado), dicho).toBe(1);
      expect(veces(linea, '¿Quiere salir'), dicho).toBe(1);
      expect(dicho.indexOf('¿Quiere salir')).toBeGreaterThan(dicho.indexOf(resultado));
      expect(t.cuatroBotones(), dicho).toEqual(t.CUATRO);
      expect(ordenes(falso)).toHaveLength(habia);
      empezarAContar();
      seguidos('Repetir');
      await pasar(1_000);
      expect(linea.join(' ')).toMatch(/Opción [12] de 2: /); // la pregunta sigue puesta
    });
  },
);
