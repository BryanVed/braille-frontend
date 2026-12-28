// F5, caso 32: si empiezan los botones con teclas apoyadas, esas teclas se ignoran hasta soltarlas.
import { describe, expect, it } from 'vitest';
import { crearLectorSeisTeclas, type AcordeEnCurso } from '../src';

function montar() {
  const acordes: number[] = [];
  const enCurso: AcordeEnCurso[] = [];
  const lector = crearLectorSeisTeclas(
    (m) => acordes.push(m),
    (e) => enCurso.push(e),
  );
  return { lector, acordes, enCurso };
}

describe('descartar lo que se escribe con las teclas', () => {
  it('ignora las que siguen apoyadas y las que se sumen, hasta soltarlas todas', () => {
    const { lector, acordes, enCurso } = montar();
    lector.teclaAbajo('KeyF');
    lector.descartar();
    expect(enCurso.at(-1)).toEqual({ presionados: 0, acorde: 0 });
    enCurso.length = 0;
    expect(lector.teclaAbajo('KeyD')).toBe(true); // sigue siendo una tecla de puntos
    lector.teclaArriba('KeyF');
    lector.teclaArriba('KeyD');
    expect(acordes).toEqual([]);
    expect(enCurso.every((e) => e.acorde === 0 && e.presionados === 0)).toBe(true);

    lector.teclaAbajo('KeyJ');
    lector.teclaArriba('KeyJ');
    expect(acordes).toEqual([8]);
  });

  it('sin teclas apoyadas no ignora la siguiente', () => {
    const { lector, acordes } = montar();
    lector.descartar();
    lector.teclaAbajo('KeyF');
    lector.teclaArriba('KeyF');
    expect(acordes).toEqual([1]);
  });

  it('reiniciar olvida que se ignoraban', () => {
    const { lector, acordes } = montar();
    lector.teclaAbajo('KeyF');
    lector.descartar();
    lector.reiniciar(); // se perdió el foco: el teclaArriba no va a llegar
    lector.teclaAbajo('KeyD');
    lector.teclaArriba('KeyD');
    expect(acordes).toEqual([2]);
  });
});

it('dice si quedan teclas descartadas sin soltar', () => {
  const { lector } = montar();
  lector.teclaAbajo('KeyF');
  expect(lector.sinSoltar).toBe(false);
  lector.descartar();
  expect(lector.sinSoltar).toBe(true);
  lector.teclaArriba('KeyF');
  expect(lector.sinSoltar).toBe(false);
});
