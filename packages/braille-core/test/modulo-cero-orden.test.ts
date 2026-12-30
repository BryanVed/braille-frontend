// RF-44: en qué orden salen los puntos. Los números son los de los casos aprobados de F8 (sitio).
import { describe, expect, it } from 'vitest';
import { PUNTOS, ordenDeBuscar, ordenDeDictado, type Punto } from '../src';

/** Las 720 maneras de ordenar los seis puntos. */
function permutaciones(puntos: readonly Punto[]): Punto[][] {
  if (puntos.length === 0) return [[]];
  return puntos.flatMap((p) =>
    permutaciones(puntos.filter((otro) => otro !== p)).map((resto) => [p, ...resto]),
  );
}
const TODAS = permutaciones(PUNTOS);
const cadena = (puntos: readonly Punto[]) => puntos.join('');
const ordenados = (puntos: readonly Punto[]) => cadena([...puntos].sort());

describe('346: orden al buscar', () => {
  it('se respeta el orden que se pasa, para poder fijarlo', () => {
    expect(ordenDeBuscar([5, 2, 6, 1, 4, 3])).toEqual([5, 2, 6, 1, 4, 3]);
  });

  it('nunca es del 1 al 6, y salen los seis una vez', () => {
    expect(TODAS).toHaveLength(720);
    for (const propuesto of TODAS) {
      const orden = ordenDeBuscar(propuesto);
      expect(cadena(orden)).not.toBe('123456');
      expect(ordenados(orden)).toBe('123456');
    }
  });

  it.each([[[1, 2, 3, 4, 5]], [[1, 2, 3, 4, 5, 5]], [[1, 2, 3, 4, 5, 6, 6]]])(
    'rechaza %j: no son los seis puntos una vez',
    (propuesto) => {
      expect(() => ordenDeBuscar(propuesto as Punto[])).toThrow(RangeError);
      expect(() => ordenDeDictado(propuesto as Punto[], [2, 1, 3, 4, 5, 6], 6)).toThrow(RangeError);
    },
  );
});

describe('415: orden del dictado', () => {
  const BUSCAR: Punto[] = [5, 2, 6, 1, 4, 3];

  it('se respeta el orden que se pasa si cumple las reglas', () => {
    expect(ordenDeDictado([4, 1, 3, 6, 2, 5], BUSCAR, 3)).toEqual([4, 1, 3, 6, 2, 5]);
  });

  it('es distinto del de buscar, no va del 1 al 6 y no empieza en el último que se buscó', () => {
    for (const ultimo of PUNTOS) {
      for (const propuesto of TODAS) {
        const orden = ordenDeDictado(propuesto, BUSCAR, ultimo);
        expect(orden[0]).not.toBe(ultimo);
        expect(cadena(orden)).not.toBe(cadena(BUSCAR));
        expect(cadena(orden)).not.toBe('123456');
        expect(ordenados(orden)).toBe('123456');
      }
    }
  });
});
