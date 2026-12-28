// RF-10 y RF-11: la letra se escribe punto por punto con los botones y se cierra sola. Los números
// son los de los casos aprobados de F5. El reloj es un número que da la prueba.
import { describe, expect, it } from 'vitest';
import {
  LETRA_SIN_EMPEZAR,
  SEGUNDOS_DE_CIERRE,
  cambiarContexto,
  descartarLetra,
  mascaraDesdeCadena as m,
  presionarBotones,
  puntosPulsados,
  puntosRecienMarcados,
  reiniciarCuenta,
  signoPorId,
  soltarBotones,
  vencio,
  type LetraEnCurso,
  type Mascara,
  type MomentoDeEscritura,
} from '../src';

const DE_LA_D: MomentoDeEscritura = {
  contexto: { letra: signoPorId('d')!, orientacion: 'directa' },
  acepta: true,
  segundos: 3,
};
const con = (cambio: Partial<MomentoDeEscritura['contexto']>): MomentoDeEscritura => ({
  ...DE_LA_D,
  contexto: { ...DE_LA_D.contexto, ...cambio },
});
const OTRA_LETRA = con({ letra: signoPorId('f')! });

/** Un `press` con los botones presionados y el acorde del grupo; por defecto, los mismos. */
const press = (letra: LetraEnCurso, p: string, acorde = p, momento = DE_LA_D): LetraEnCurso =>
  presionarBotones(letra, { presionados: m(p), acorde: m(acorde) }, momento);
const chord = (letra: LetraEnCurso, acorde: string, ahora = 0, momento = DE_LA_D): LetraEnCurso =>
  soltarBotones(letra, m(acorde), momento, ahora);
/** Presiona y suelta un solo botón. */
const pulsar = (letra: LetraEnCurso, punto: string, ahora = 0, momento = DE_LA_D) =>
  chord(press(letra, punto, punto, momento), punto, ahora, momento);

const marcados = (letra: LetraEnCurso): Mascara => letra.marcados;

describe('marcar los puntos', () => {
  it('1: se acumulan aunque se suelten entre uno y otro', () => {
    const letra = pulsar(pulsar(pulsar(LETRA_SIN_EMPEZAR, '1'), '4', 500), '5', 900);
    expect(marcados(letra)).toBe(m('145'));
    expect(letra.cierraEn).toBe(3_900);
  });

  it('2 y 3: un solo press con varios puntos los marca todos', () => {
    const letra = press(LETRA_SIN_EMPEZAR, '145');
    expect(marcados(letra)).toBe(m('145'));
    expect(letra.presionados).toBe(m('145'));
  });

  it('4: «1, 2, suelta 1, 3» deja los tres, aunque el chord solo traiga 2 y 3', () => {
    let letra = press(LETRA_SIN_EMPEZAR, '1');
    letra = press(letra, '12');
    letra = press(letra, '2', '12');
    letra = press(letra, '23');
    letra = press(letra, '3', '23');
    expect(marcados(chord(letra, '23'))).toBe(m('123'));
  });

  it('5: repetir un punto no lo quita, y detiene la cuenta', () => {
    const letra = press(pulsar(LETRA_SIN_EMPEZAR, '1', 100), '1');
    expect(marcados(letra)).toBe(m('1'));
    expect(letra.cierraEn).toBeNull();
    expect(chord(letra, '1', 1_000).cierraEn).toBe(4_000);
  });

  it('7: un press perdido se recupera con el acorde del siguiente', () => {
    expect(marcados(press(LETRA_SIN_EMPEZAR, '4', '14'))).toBe(m('14'));
  });

  it('8: con todos los press perdidos, el chord marca y empieza la cuenta', () => {
    const letra = chord(LETRA_SIN_EMPEZAR, '14', 50);
    expect(marcados(letra)).toBe(m('14'));
    expect(letra.cierraEn).toBe(3_050);
  });

  it('9: sin chord no hay cuenta; el siguiente botón sigue marcando', () => {
    const sinChord = press(LETRA_SIN_EMPEZAR, '1');
    expect(vencio(sinChord, 1e9)).toBe(false);
    expect(reiniciarCuenta(sinChord, 10)).toEqual(sinChord);
    const letra = pulsar(sinChord, '4', 20);
    expect(marcados(letra)).toBe(m('14'));
    expect(letra.cierraEn).toBe(3_020);
  });

  it('10: en pizarra se traduce una vez, también lo recuperado con el acorde', () => {
    const pizarra = con({ orientacion: 'pizarra' });
    expect(marcados(press(LETRA_SIN_EMPEZAR, '4', '4', pizarra))).toBe(m('1'));
    const letra = press(LETRA_SIN_EMPEZAR, '1', '14', pizarra);
    expect(marcados(letra)).toBe(m('14'));
    expect(letra.presionados).toBe(m('4'));
    expect(marcados(chord(LETRA_SIN_EMPEZAR, '42', 0, pizarra))).toBe(m('15'));
  });
});

describe('la cuenta para cerrar', () => {
  it.each([1, 3, 30])('13: con %i s no vence un instante antes', (segundos) => {
    const letra = pulsar(LETRA_SIN_EMPEZAR, '1', 100, { ...DE_LA_D, segundos });
    expect(vencio(letra, 100 + segundos * 1_000 - 1)).toBe(false);
    expect(vencio(letra, 100 + segundos * 1_000)).toBe(true);
  });

  it('15 y 16: con algún botón presionado no hay cuenta', () => {
    const letra = press(press(LETRA_SIN_EMPEZAR, '14'), '4', '14');
    expect(vencio(letra, 1e9)).toBe(false);
  });

  it('24: el tiempo queda fijo desde el primer punto; la letra siguiente toma el nuevo', () => {
    const conOtro = { ...DE_LA_D, segundos: 1 };
    const letra = pulsar(pulsar(LETRA_SIN_EMPEZAR, '1'), '4', 500, conOtro);
    expect(letra.cierraEn).toBe(3_500);
    expect(pulsar(LETRA_SIN_EMPEZAR, '1', 500, conOtro).cierraEn).toBe(1_500);
    expect(chord(LETRA_SIN_EMPEZAR, '1', 500, conOtro).cierraEn).toBe(1_500);
  });

  it.each([0, 31, -1, 2.5, Number.NaN, Number.POSITIVE_INFINITY])(
    '27: %s segundos se rechazan',
    (segundos) => {
      const momento = { ...DE_LA_D, segundos };
      expect(() => press(LETRA_SIN_EMPEZAR, '1', '1', momento)).toThrow(RangeError);
      expect(() => chord(LETRA_SIN_EMPEZAR, '1', 0, momento)).toThrow(RangeError);
    },
  );

  it('21: el rango es de 1 a 30 y empieza en 3', () => {
    expect(SEGUNDOS_DE_CIERRE).toEqual({ minimo: 1, maximo: 30, inicial: 3 });
  });

  it('60: repetir empieza la cuenta de nuevo y conserva los puntos', () => {
    const letra = reiniciarCuenta(pulsar(LETRA_SIN_EMPEZAR, '1'), 2_000);
    expect(marcados(letra)).toBe(m('1'));
    expect(letra.cierraEn).toBe(5_000);
    expect(reiniciarCuenta(LETRA_SIN_EMPEZAR, 5)).toEqual(LETRA_SIN_EMPEZAR);
  });
});

describe('lo que se ignora', () => {
  const NO_ACEPTA = { ...DE_LA_D, acepta: false };

  it('un grupo que empezó sin aceptarse se ignora hasta soltarlo todo', () => {
    let letra = press(LETRA_SIN_EMPEZAR, '1', '1', NO_ACEPTA);
    expect(letra.ignorado).toBe(true);
    letra = press(letra, '14');
    letra = press(letra, '4', '14');
    expect(letra).toMatchObject({ ignorado: true, marcados: 0, presionados: 0 });
    letra = chord(letra, '14', 10);
    expect(letra).toEqual(LETRA_SIN_EMPEZAR);
    expect(marcados(pulsar(letra, '5'))).toBe(m('5'));
  });

  it('un chord sin press que no se acepta no marca ni deja nada ignorado', () => {
    expect(chord(LETRA_SIN_EMPEZAR, '1', 0, NO_ACEPTA)).toEqual(LETRA_SIN_EMPEZAR);
  });

  it('descartar sin botones presionados deja todo como al principio', () => {
    expect(descartarLetra(pulsar(LETRA_SIN_EMPEZAR, '1'))).toEqual(LETRA_SIN_EMPEZAR);
  });

  it('descartar con uno presionado ignora ese grupo, y descartar otra vez no lo libera', () => {
    const letra = descartarLetra(descartarLetra(press(LETRA_SIN_EMPEZAR, '1')));
    expect(letra).toMatchObject({ ignorado: true, marcados: 0, cierraEn: null });
    expect(chord(letra, '1')).toEqual(LETRA_SIN_EMPEZAR);
  });
});

describe('54 y 55: cambia la letra o la orientación', () => {
  const CAMBIOS = [
    ['la letra', OTRA_LETRA],
    ['la orientación', con({ orientacion: 'pizarra' })],
  ] as const;

  it.each(CAMBIOS)('sin botones presionados, cambiar %s descarta', () => {
    expect(cambiarContexto(pulsar(LETRA_SIN_EMPEZAR, '1'))).toEqual(LETRA_SIN_EMPEZAR);
  });

  it.each(CAMBIOS)('con uno presionado queda en pausa, y al regresar sigue intacto', () => {
    const antes = press(pulsar(pulsar(LETRA_SIN_EMPEZAR, '1'), '4'), '5');
    const enPausa = cambiarContexto(cambiarContexto(antes));
    expect(enPausa).toEqual(antes);
    expect(marcados(chord(enPausa, '5'))).toBe(m('145'));
  });

  it.each(CAMBIOS)('si tras cambiar %s llega un press, se descarta e ignora', (_que, otro) => {
    const enPausa = cambiarContexto(press(pulsar(LETRA_SIN_EMPEZAR, '1'), '4'));
    const letra = press(enPausa, '45', '45', otro);
    expect(letra).toMatchObject({ ignorado: true, marcados: 0 });
    // Regresar después ya no lo recupera.
    expect(chord(letra, '45')).toEqual(LETRA_SIN_EMPEZAR);
  });

  it.each(CAMBIOS)(
    'si tras cambiar %s llega el chord, se descarta y ya se acepta',
    (_que, otro) => {
      const letra = chord(cambiarContexto(press(LETRA_SIN_EMPEZAR, '1')), '1', 0, otro);
      expect(letra).toEqual(LETRA_SIN_EMPEZAR);
      expect(pulsar(letra, '1', 0, otro).marcados).not.toBe(0);
    },
  );

  it('un grupo ignorado sigue ignorado al cambiar la letra', () => {
    const letra = cambiarContexto(descartarLetra(press(LETRA_SIN_EMPEZAR, '1')));
    expect(letra.ignorado).toBe(true);
  });

  it('un botón con otra letra dictada no se suma a lo marcado antes', () => {
    const letra = press(pulsar(LETRA_SIN_EMPEZAR, '1'), '4', '4', OTRA_LETRA);
    expect(letra).toMatchObject({ marcados: m('4'), ignorado: false });
  });
});

describe('RF-36: qué puntos se acaban de pulsar', () => {
  /** Lo que se pulsó con este `press`: puntos nuevos y puntos que ya estaban marcados. */
  const pulsados = (
    antes: LetraEnCurso,
    p: string,
    acorde = p,
    momento: MomentoDeEscritura = DE_LA_D,
  ) => puntosPulsados(antes, press(antes, p, acorde, momento));
  const NADA = { nuevos: 0, repetidos: 0 };

  it('92: el punto ya está traducido según la orientación', () => {
    const PIZARRA = con({ orientacion: 'pizarra' });
    for (const [boton, punto] of ['14', '25', '36', '41', '52', '63'].map((par) => [...par])) {
      const directa = pulsados(LETRA_SIN_EMPEZAR, boton!);
      expect(directa).toEqual({ nuevos: m(boton!), repetidos: 0 });
      const pizarra = pulsados(LETRA_SIN_EMPEZAR, boton!, boton!, PIZARRA);
      expect(pizarra).toEqual({ nuevos: m(punto!), repetidos: 0 });
    }
  });

  it('94: un mismo press puede traer varios', () => {
    expect(pulsados(LETRA_SIN_EMPEZAR, '14')).toEqual({ nuevos: m('14'), repetidos: 0 });
  });

  it('97: un punto que ya estaba marcado es repetido', () => {
    expect(pulsados(pulsar(LETRA_SIN_EMPEZAR, '4'), '4')).toEqual({
      nuevos: 0,
      repetidos: m('4'),
    });
  });

  it('99: en un mismo press puede haber uno nuevo y uno repetido', () => {
    expect(pulsados(pulsar(LETRA_SIN_EMPEZAR, '4'), '45')).toEqual({
      nuevos: m('5'),
      repetidos: m('4'),
    });
  });

  it('104: un botón sostenido no se vuelve a pulsar cuando cambian los demás', () => {
    const sosteniendo = press(LETRA_SIN_EMPEZAR, '1');
    expect(pulsados(sosteniendo, '12')).toEqual({ nuevos: m('2'), repetidos: 0 });
    expect(pulsados(press(sosteniendo, '12'), '1', '12')).toEqual(NADA);
  });

  it('104: soltar y volver a pulsar sin soltar los demás sí es otra pulsación', () => {
    const suelto = press(press(LETRA_SIN_EMPEZAR, '12'), '1', '12');
    expect(pulsados(suelto, '12')).toEqual({ nuevos: 0, repetidos: m('2') });
  });

  it('101: un punto recuperado del acorde no se acaba de pulsar', () => {
    expect(pulsados(LETRA_SIN_EMPEZAR, '4', '14')).toEqual({ nuevos: m('4'), repetidos: 0 });
    expect(puntosPulsados(LETRA_SIN_EMPEZAR, chord(LETRA_SIN_EMPEZAR, '1'))).toEqual(NADA);
  });

  it('107: un botón que se ignora no se pulsó', () => {
    const roce = { ...DE_LA_D, acepta: false };
    expect(pulsados(LETRA_SIN_EMPEZAR, '1', '1', roce)).toEqual(NADA);
    const ignorado = press(LETRA_SIN_EMPEZAR, '1', '1', roce);
    expect(pulsados(ignorado, '12')).toEqual(NADA);
    const enPausa = cambiarContexto(press(LETRA_SIN_EMPEZAR, '1'));
    expect(pulsados(enPausa, '12', '12', OTRA_LETRA)).toEqual(NADA);
  });

  it('lo marcado para otra letra no cuenta como repetido', () => {
    expect(pulsados(pulsar(LETRA_SIN_EMPEZAR, '1'), '1', '1', OTRA_LETRA)).toEqual({
      nuevos: m('1'),
      repetidos: 0,
    });
  });

  it('103: al volver a la letra con el botón sostenido, solo cuenta el que llega', () => {
    const enPausa = cambiarContexto(press(LETRA_SIN_EMPEZAR, '1'));
    expect(pulsados(enPausa, '12')).toEqual({ nuevos: m('2'), repetidos: 0 });
  });
});

describe('RF-50: qué puntos acaban de quedar marcados', () => {
  const recien = (antes: LetraEnCurso, despues: LetraEnCurso) =>
    puntosRecienMarcados(antes, despues);

  it('93 y 94: los que se pulsan, uno o varios', () => {
    const uno = press(LETRA_SIN_EMPEZAR, '1');
    expect(recien(LETRA_SIN_EMPEZAR, uno)).toBe(m('1'));
    expect(recien(uno, press(uno, '145'))).toBe(m('45'));
  });

  it('97 y 104: ni uno repetido, ni uno sostenido, ni uno que se suelta', () => {
    const letra = pulsar(LETRA_SIN_EMPEZAR, '4');
    expect(recien(letra, press(letra, '4'))).toBe(0);
    const sosteniendo = press(LETRA_SIN_EMPEZAR, '14');
    expect(recien(sosteniendo, press(sosteniendo, '1', '14'))).toBe(0);
    expect(recien(sosteniendo, chord(sosteniendo, '14'))).toBe(0);
  });

  it('101: también los que se recuperan del acorde, con un press o con el chord', () => {
    expect(recien(LETRA_SIN_EMPEZAR, press(LETRA_SIN_EMPEZAR, '4', '14'))).toBe(m('14'));
    expect(recien(LETRA_SIN_EMPEZAR, chord(LETRA_SIN_EMPEZAR, '1'))).toBe(m('1'));
  });

  it('103: al volver a la letra con el botón sostenido, no se repite', () => {
    const enPausa = cambiarContexto(press(LETRA_SIN_EMPEZAR, '1'));
    expect(recien(enPausa, press(enPausa, '12'))).toBe(m('2'));
  });

  it('107: un botón que se ignora no marca nada', () => {
    const roce = { ...DE_LA_D, acepta: false };
    expect(recien(LETRA_SIN_EMPEZAR, press(LETRA_SIN_EMPEZAR, '1', '1', roce))).toBe(0);
  });

  it('lo marcado para otra letra no cuenta', () => {
    const antes = pulsar(LETRA_SIN_EMPEZAR, '1');
    expect(recien(antes, press(antes, '1', '1', OTRA_LETRA))).toBe(m('1'));
  });
});
