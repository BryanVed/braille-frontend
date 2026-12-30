// RF-44, ADR-0028: la respuesta es la unión de lo pulsado y se toma al soltar. Los números son los de
// los casos aprobados de F8 (sitio).
import { describe, expect, it } from 'vitest';
import {
  GRUPOS_SUELTOS,
  descartarGrupos,
  mascaraDesdeCadena as m,
  olvidarGrupo,
  presionarGrupo,
  soltarGrupo,
  type EntradaDePuntos,
  type Grupos,
  type UsoDeLosPuntos,
} from '../src';

const press = (
  grupos: Grupos,
  puntos: string,
  uso: UsoDeLosPuntos = 'responder',
  entrada: EntradaDePuntos = 'botones',
) => presionarGrupo(grupos, entrada, m(puntos), uso);
const chord = (
  grupos: Grupos,
  puntos: string,
  uso: UsoDeLosPuntos = 'responder',
  entrada: EntradaDePuntos = 'botones',
) => soltarGrupo(grupos, entrada, m(puntos), uso);

describe('la respuesta es la unión del grupo', () => {
  it('387 y 410: 1 y 2, se suelta el 1, se presiona el 3: la respuesta es 1, 2 y 3', () => {
    let { grupos } = press(GRUPOS_SUELTOS, '1');
    ({ grupos } = press(grupos, '12'));
    ({ grupos } = press(grupos, '2'));
    ({ grupos } = press(grupos, '23'));
    const final = chord(grupos, '23');
    expect(final).toEqual({ grupos: GRUPOS_SUELTOS, empieza: false, respuesta: m('123') });
  });

  it('solo el primer press empieza el grupo', () => {
    const primero = press(GRUPOS_SUELTOS, '1');
    expect(primero).toMatchObject({ empieza: true, respuesta: null });
    expect(press(primero.grupos, '12').empieza).toBe(false);
  });

  it('404: un chord sin press cuenta si se admiten respuestas', () => {
    expect(chord(GRUPOS_SUELTOS, '5')).toEqual({
      grupos: GRUPOS_SUELTOS,
      empieza: true,
      respuesta: m('5'),
    });
    for (const uso of ['nada', 'probar'] as const) {
      expect(chord(GRUPOS_SUELTOS, '5', uso)).toMatchObject({ empieza: false, respuesta: null });
    }
  });

  it('417: si se pierde el chord, el grupo sigue abierto y se suma lo siguiente', () => {
    const abierto = press(GRUPOS_SUELTOS, '1').grupos;
    const siguiente = press(abierto, '2');
    expect(siguiente).toMatchObject({ empieza: false, respuesta: null });
    expect(chord(siguiente.grupos, '2').respuesta).toBe(m('12'));
  });

  it('417: una unión vacía no se evalúa ni empieza un grupo', () => {
    expect(chord(GRUPOS_SUELTOS, '')).toMatchObject({ empieza: false, respuesta: null });
    expect(press(GRUPOS_SUELTOS, '')).toMatchObject({ grupos: GRUPOS_SUELTOS, empieza: false });
  });

  it('un aviso vacío antes del chord no pierde la respuesta', () => {
    const grupos = press(press(GRUPOS_SUELTOS, '5').grupos, '').grupos;
    expect(chord(grupos, '5').respuesta).toBe(m('5'));
  });
});

describe('411: un grupo que empezó cuando no contaba se ignora entero', () => {
  it('aunque se suelte o se le sume otro cuando ya cuenta; el siguiente cuenta', () => {
    let { grupos, empieza } = press(GRUPOS_SUELTOS, '1', 'nada');
    expect(empieza).toBe(false);
    ({ grupos, empieza } = press(grupos, '12'));
    expect(empieza).toBe(false);
    const final = chord(grupos, '12');
    expect(final).toEqual({ grupos: GRUPOS_SUELTOS, empieza: false, respuesta: null });
    expect(chord(press(final.grupos, '5').grupos, '5').respuesta).toBe(m('5'));
  });

  it('372 y 457: el que solo sirve para seguir se consume entero', () => {
    const primero = press(GRUPOS_SUELTOS, '1', 'seguir');
    expect(primero).toMatchObject({ empieza: true, respuesta: null });
    const segundo = press(primero.grupos, '12');
    expect(segundo.empieza).toBe(false);
    expect(chord(segundo.grupos, '12')).toMatchObject({ empieza: false, respuesta: null });
  });

  it('464: si se perdió el press, el chord sirve para seguir, sin ser una respuesta', () => {
    expect(chord(GRUPOS_SUELTOS, '1', 'seguir')).toEqual({
      grupos: GRUPOS_SUELTOS,
      empieza: true,
      respuesta: null,
    });
  });

  it('la prueba libre no tiene respuestas (ADR-0028, regla 5)', () => {
    const { grupos } = press(GRUPOS_SUELTOS, '1', 'probar');
    expect(chord(grupos, '1', 'probar')).toMatchObject({ grupos: GRUPOS_SUELTOS, respuesta: null });
  });

  it('descartar ignora lo presionado hasta soltarlo; olvidar no espera nada', () => {
    const { grupos } = press(GRUPOS_SUELTOS, '1');
    expect(chord(press(descartarGrupos(grupos), '12').grupos, '12').respuesta).toBeNull();
    expect(descartarGrupos(GRUPOS_SUELTOS)).toEqual(GRUPOS_SUELTOS);
    expect(olvidarGrupo(grupos, 'botones')).toEqual(GRUPOS_SUELTOS);
  });
});

it('446: el teclado avisa que descartó sin dar respuesta: el grupo termina y el siguiente cuenta', () => {
  const abierto = press(GRUPOS_SUELTOS, '1', 'responder', 'teclado').grupos;
  expect(press(abierto, '', 'responder', 'teclado')).toMatchObject({
    grupos: GRUPOS_SUELTOS,
    respuesta: null,
  });
  const ignorado = press(GRUPOS_SUELTOS, '1', 'nada', 'teclado').grupos;
  expect(press(ignorado, '', 'responder', 'teclado').grupos).toEqual(GRUPOS_SUELTOS);
});

it('408 y 442: la respuesta abierta se conserva aunque al soltar ya no cuenten los botones', () => {
  expect(chord(press(GRUPOS_SUELTOS, '5').grupos, '5', 'nada').respuesta).toBe(m('5'));
});

describe('463: botones y teclado a la vez', () => {
  it.each([
    ['botones', 'teclado'],
    ['teclado', 'botones'],
  ] as const)('primero %s y después %s: responde solo la última', (primera, ultima) => {
    const { grupos } = press(
      press(GRUPOS_SUELTOS, '1', 'responder', primera).grupos,
      '2',
      'responder',
      ultima,
    );
    // Se suelte primero la que se suelte, hay una sola respuesta.
    const a = chord(grupos, '1', 'responder', primera);
    expect(a.respuesta).toBeNull();
    expect(chord(a.grupos, '2', 'responder', ultima)).toMatchObject({
      grupos: GRUPOS_SUELTOS,
      respuesta: m('2'),
    });
    const b = chord(grupos, '2', 'responder', ultima);
    expect(b.respuesta).toBe(m('2'));
    expect(chord(b.grupos, '1', 'responder', primera)).toMatchObject({
      grupos: GRUPOS_SUELTOS,
      respuesta: null,
    });
  });

  it('lo descartado sigue ignorado aunque se le sume otro botón', () => {
    let { grupos } = press(GRUPOS_SUELTOS, '1');
    ({ grupos } = press(grupos, '2', 'responder', 'teclado'));
    ({ grupos } = press(grupos, '13'));
    expect(chord(grupos, '2', 'responder', 'teclado').respuesta).toBe(m('2'));
  });

  it('un grupo que ya se ignoraba, o que empieza ignorado, no descarta al otro', () => {
    let { grupos } = press(GRUPOS_SUELTOS, '1', 'nada');
    ({ grupos } = press(grupos, '2', 'responder', 'teclado'));
    ({ grupos } = press(grupos, '13'));
    expect(chord(grupos, '2', 'responder', 'teclado').respuesta).toBe(m('2'));

    ({ grupos } = press(GRUPOS_SUELTOS, '2', 'responder', 'teclado'));
    ({ grupos } = press(grupos, '1', 'nada'));
    expect(chord(grupos, '2', 'responder', 'teclado').respuesta).toBe(m('2'));
  });

  it('un chord sin press también es la última entrada', () => {
    const { grupos } = press(GRUPOS_SUELTOS, '1', 'responder', 'teclado');
    const final = chord(grupos, '2');
    expect(final.respuesta).toBe(m('2'));
    expect(chord(final.grupos, '1', 'responder', 'teclado').respuesta).toBeNull();
  });
});
