// Módulos 0 a 3 de la metodología por series (RF-08). Las listas esperadas están escritas a mano:
// no se calculan desde `src/` para que la prueba no repita el error del código.
import { describe, expect, it } from 'vitest';
import { MODULOS, signoPorId, signosDeSerie, type Signo } from '../src';

const PUNTO_6 = 0b100000;

const ids = (signos: readonly Signo[]) => signos.map((s) => s.id);

/** Bloques de letras de un módulo, como listas de ids. */
const bloquesDe = (numero: number) => {
  const modulo = MODULOS.find((m) => m.numero === numero);
  if (modulo?.tipo !== 'nucleo') throw new Error(`El módulo ${numero} no es de letras`);
  return modulo.bloques.map(ids);
};

const letrasDelNucleo = () => MODULOS.flatMap((m) => (m.tipo === 'nucleo' ? m.bloques.flat() : []));

describe('módulos por series (RF-08)', () => {
  it('la secuencia por defecto es 0, 1, 2 y 3, sin el módulo 4', () => {
    expect(MODULOS.map((m) => m.numero)).toEqual([0, 1, 2, 3]);
  });

  it('cada módulo lleva el nombre de la especificación', () => {
    expect(MODULOS.map((m) => m.nombre)).toEqual([
      'Conocer el cajetín',
      'Serie 1',
      'Serie 2',
      'Últimas letras',
    ]);
  });

  it('el módulo 0 tiene los seis puntos en orden y ninguna letra', () => {
    const modulo0 = MODULOS[0]!;

    expect(modulo0).toMatchObject({ tipo: 'cajetin', puntos: [1, 2, 3, 4, 5, 6] });
    expect(modulo0).not.toHaveProperty('bloques');
  });

  it('el módulo 1 tiene las letras a–j en un solo bloque', () => {
    expect(bloquesDe(1)).toEqual([['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i', 'j']]);
  });

  it('el módulo 2 tiene las letras k–t en un solo bloque, sin la ñ', () => {
    expect(bloquesDe(2)).toEqual([['k', 'l', 'm', 'n', 'o', 'p', 'q', 'r', 's', 't']]);
  });

  it('el módulo 3 separa u, v, x, y, z de ñ y w', () => {
    expect(bloquesDe(3)).toEqual([
      ['u', 'v', 'x', 'y', 'z'],
      ['ñ', 'w'],
    ]);
  });

  it('en el módulo 3 la z es la quinta letra, la ñ la sexta y la w la séptima y última', () => {
    const letras = bloquesDe(3).flat();

    expect(letras.indexOf('z')).toBe(4);
    expect(letras.indexOf('ñ')).toBe(5);
    expect(letras.indexOf('w')).toBe(6);
    expect(letras).toHaveLength(7);
  });
});

describe('núcleo de 27 letras (RF-08)', () => {
  it('están las 27 letras, sin omisiones', () => {
    const letras = ids(letrasDelNucleo());

    expect(letras).toHaveLength(27);
    expect(new Set(letras)).toEqual(new Set('abcdefghijklmnñopqrstuvwxyz'));
  });

  it('ninguna letra ni ninguna máscara se repite', () => {
    const letras = letrasDelNucleo();

    expect(new Set(ids(letras)).size).toBe(27);
    expect(new Set(letras.map((s) => s.mascara)).size).toBe(27);
  });

  it('no incluye vocales con tilde, ü, prefijos ni puntuación', () => {
    const letras = letrasDelNucleo();

    expect(letras).not.toHaveLength(0);
    expect(ids(letras).filter((id) => 'áéíóúü'.includes(id))).toEqual([]);
    expect(letras.filter((s) => s.categoria === 'prefijo' || s.categoria === 'puntuacion')).toEqual(
      [],
    );
  });

  it('los signos son los de la tabla, no copias (ADR-0006)', () => {
    const letras = letrasDelNucleo();

    expect(letras).not.toHaveLength(0);
    for (const letra of letras) expect(letra).toBe(signoPorId(letra.id));
  });

  it.each([
    ['ñ', 'g', 59],
    ['w', 'j', 58],
  ])('%s = %s + punto 6 (máscara %i)', (id, base, mascara) => {
    const letra = letrasDelNucleo().find((s) => s.id === id);

    expect(letra?.mascara).toBe(mascara);
    expect(signoPorId(base)!.mascara | PUNTO_6).toBe(mascara);
  });

  it('la ñ y la w no entran en la serie 3 del código generador', () => {
    expect(ids(signosDeSerie(3))).toEqual(['u', 'v', 'x', 'y', 'z']);
  });
});
