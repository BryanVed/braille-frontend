// RF-13: qué punto marca cada botón físico. La tabla está escrita a mano, no con `espejo`.
import { describe, expect, it } from 'vitest';
import {
  ORIENTACION_INICIAL,
  evaluar,
  puntosAMascara,
  puntosDeBotones,
  signoPorId,
  type Orientacion,
  type Punto,
} from '../src';

/** Botón según su cableado (1 a 3, columna izquierda; 4 a 6, derecha) → punto que marca. */
const PUNTO_DE_CADA_BOTON: Record<Orientacion, readonly Punto[]> = {
  pizarra: [4, 5, 6, 1, 2, 3],
  directa: [1, 2, 3, 4, 5, 6],
};

describe('RF-13: orientación de los botones', () => {
  it('por defecto rige la pizarra (ADR-0005)', () => {
    expect(ORIENTACION_INICIAL).toBe('pizarra');
  });

  describe.each(['pizarra', 'directa'] as const)('%s', (orientacion) => {
    const punto = PUNTO_DE_CADA_BOTON[orientacion];

    it('traduce cada botón y las 64 combinaciones', () => {
      for (let botones = 0; botones < 64; botones += 1) {
        const esperados = punto.filter((_, i) => botones & (1 << i));
        expect(puntosDeBotones(botones, orientacion)).toBe(puntosAMascara(esperados));
      }
    });

    // Caso 11. Botones de los puntos 1-4, 1-2-4-5 y 1-3-4-6.
    it.each([
      ['c', 9],
      ['g', 27],
      ['x', 45],
    ])('la %s es simétrica: acierta', (id, botones) => {
      const recibido = puntosDeBotones(botones, orientacion);
      expect(evaluar(signoPorId(id)!.mascara, recibido).tipo).toBe('acierto');
    });

    it.each([-1, 64, 1.5])('rechaza la máscara %s', (m) => {
      expect(() => puntosDeBotones(m, orientacion)).toThrow(RangeError);
    });
  });
});
