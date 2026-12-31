// RF-44: qué se dice al rozar los botones de puntos cuando todavía no se usan (T34, casos 326 y 439) y qué se
// puede ver escrito de lo que está arriba (328 y 451).
import { describe, expect, it } from 'vitest';
import {
  instruccionDelPaso,
  mascaraDesdeCadena as m,
  queSeVeDeLoConocido,
  siRozaLosBotones,
  type MensajeCajetin,
  type QueHacer,
} from '../src';
import { enParte, type PracticaCajetin } from './practica-cajetin';

const despues = (queHacer: QueHacer): MensajeCajetin => ({ tipo: 'botonesDespues', queHacer });
const alRozar = (p: PracticaCajetin) => siRozaLosBotones(p.estado);
const seVe = (p: PracticaCajetin) => queSeVeDeLoConocido(p.estado);

describe('326 y 439: rozar los botones de puntos', () => {
  it('al conocer los puntos dice qué botón sirve en ese paso', () => {
    const p = enParte.seis();
    expect(alRozar(p)).toEqual(despues('seguir'));
    expect(alRozar(p.siguiente())).toEqual(despues('seguir'));
    p.siguiente().ack();
    for (const punto of [1, 2, 3, 4, 5]) {
      expect(alRozar(p), `punto ${punto}`).toEqual(despues('seguir'));
      p.siguiente().ack();
    }
    expect(alRozar(p)).toEqual(despues('formasOProbar'));
  });

  it('en las formas, los dos caminos; ya descrita la última, solo Confirmar', () => {
    const p = enParte.forma1();
    for (let forma = 1; forma <= 2; forma += 1) {
      expect(alRozar(p)).toEqual(despues('describirOProbar'));
      expect(alRozar(p.siguiente())).toEqual(despues('otraFormaOProbar'));
      p.siguiente().ack();
    }
    expect(alRozar(p)).toEqual(despues('describirOProbar'));
    expect(alRozar(p.siguiente())).toEqual(despues('probar'));
  });

  it('en la entrada y en la explicación', () => {
    expect(alRozar(enParte.entrada())).toEqual(despues('levantar'));
    expect(alRozar(enParte.explicacion())).toEqual(despues('probarlos'));
  });

  it('si la celda falló repite el aviso, y si se mueve no dice nada', () => {
    const p = enParte.punto1().siguiente();
    expect(alRozar(p)).toBeNull();
    expect(alRozar(p.falla())).toEqual({ tipo: 'noRespondio' });
  });

  it('con la pregunta de Menú relee la opción puesta', () => {
    const p = enParte.punto1().menu().siguiente();
    expect(alRozar(p)).toEqual({ tipo: 'opcion', oferta: 'menu', opcion: 2 });
  });

  it('343 y 425: en los sonidos, en la prueba y en pausa no dice nada', () => {
    for (const parte of ['prueba', 'sonido1', 'sonido2'] as const) {
      expect(alRozar(enParte[parte]()), parte).toBeNull();
    }
    expect(alRozar(enParte.punto1().pausar())).toBeNull();
  });
});

describe('328 y 451: qué se ve de lo que está arriba', () => {
  it('328: el punto, solo cuando la celda confirma', () => {
    const p = enParte.punto1();
    expect(seVe(p)).toEqual({ tipo: 'presentar', punto: 1, completo: true });
    expect(seVe(p.siguiente())).toBeNull();
    expect(seVe(p.falla())).toBeNull();
    expect(seVe(p.repetir().ack())).toEqual({ tipo: 'presentar', punto: 2, completo: true });
  });

  it('451: los seis y las formas, primero la pregunta y después la descripción', () => {
    for (const [parte, puntos] of [
      ['seis', '123456'],
      ['forma1', '123'],
    ] as const) {
      const p = enParte[parte]();
      expect(seVe(p)).toEqual({ tipo: 'preguntar', puntos: m(puntos) });
      expect(seVe(p.siguiente())).toEqual({ tipo: 'describir', puntos: m(puntos) });
    }
  });

  it('422 y 425: nada con la pregunta de Menú, en pausa ni en las otras partes', () => {
    expect(seVe(enParte.punto1().siguiente().menu().ack())).toBeNull();
    expect(seVe(enParte.punto1().pausar().ack())).toBeNull();
    for (const parte of ['entrada', 'explicacion', 'prueba', 'sonido1'] as const) {
      expect(seVe(enParte[parte]()), parte).toBeNull();
    }
  });
});

describe('421: la instrucción del paso, para decirla otra vez si algo la quitó', () => {
  const instruccion = (p: PracticaCajetin) => instruccionDelPaso(p.estado);

  it('en cada parte es la misma que se dio al llegar, y pedirla no cambia nada', () => {
    const partes = ['entrada', 'seis', 'punto1', 'punto6', 'forma1', 'prueba', 'sonido1'] as const;
    for (const parte of [...partes, 'sonido2'] as const) {
      const p = enParte[parte]();
      const antes = p.estado;
      expect(instruccion(p), parte).toEqual(p.paso.dice);
      expect(p.estado).toBe(antes);
    }
  });

  it('462: con la celda en movimiento no hay nada que decir; al resolverse, lo que corresponda', () => {
    const p = enParte.punto1().siguiente();
    expect(instruccion(p)).toEqual([]);
    expect(instruccion(p.ack())).toEqual([{ tipo: 'presentar', punto: 2, completo: false }]);
    expect(instruccion(enParte.punto1().siguiente().falla())).toEqual([{ tipo: 'noRespondio' }]);
  });

  it('la explicación no espera a la celda', () => {
    const p = enParte.punto6().confirmar();
    expect(instruccion(p)).toEqual([{ tipo: 'explicacion', orientacion: 'directa' }]);
  });

  it('407: tras Repetir sigue siendo la forma completa, y el punto siguiente vuelve a la corta', () => {
    const p = enParte.punto1().siguiente().ack().repetir().ack();
    expect(instruccion(p)).toEqual([{ tipo: 'presentar', punto: 2, completo: true }]);
    p.siguiente().ack();
    expect(instruccion(p)).toEqual([{ tipo: 'presentar', punto: 3, completo: false }]);
  });

  it('465: es la del estado de ahora, no la de cuando se llegó', () => {
    const p = enParte.sonido1();
    const conSonido = p.paso.dice;
    p.conSonidos(false);
    expect(instruccion(p)).toEqual(p.paso.dice);
    expect(instruccion(p)).not.toEqual(conSonido);
    expect(instruccion(p.conSonidos(true))).toEqual(conSonido);
    const q = enParte.explicacion().orientar('pizarra');
    expect(instruccion(q)).toEqual([{ tipo: 'explicacion', orientacion: 'pizarra' }]);
  });

  it('422 y 425: con la pregunta de Menú es la opción puesta, y en pausa, cómo seguir', () => {
    const p = enParte.prueba().menu();
    expect(instruccion(p)).toEqual(p.paso.dice);
    p.siguiente();
    expect(instruccion(p)).toEqual(p.paso.dice);
    expect(instruccion(enParte.prueba().pausar())).toEqual([{ tipo: 'pausa' }]);
  });
});
