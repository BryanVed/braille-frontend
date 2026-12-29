// RF-15: qué se ve y qué se oye al dictar una letra y al responderla (F7). La clasificación de cada
// respuesta se prueba en `packages/braille-core/test/evaluacion.test.ts`. Los números son los de los casos
// aprobados.
import { cleanup, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { pasarVentana, usarRelojSimulado } from './ayudas';
import {
  dictar,
  enviarVirtual,
  escribiendo,
  listaDeLetras,
  pulsar,
  tecla,
} from './ayudas-escritura';
import { boton, cerrarLetra, escritura } from './ayudas-modulo';

vi.setConfig({ testTimeout: 20_000 });
usarRelojSimulado();

afterEach(() => {
  cleanup();
  localStorage.clear();
  vi.unstubAllGlobals();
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
