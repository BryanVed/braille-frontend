// RF-44: los dos sonidos cuando no se pueden oír, y la celda que no confirma que bajó (F8, casos 338, 342 y 465).
import { describe, expect, it } from 'vitest';
import { empezarCajetin, type MensajeCajetin } from '../src';
import { BUSCAR, DICTADO, enParte, PracticaCajetin } from './practica-cajetin';

const COMO_SEGUIR: MensajeCajetin = { tipo: 'seguirSinSonidos' };
const AVISO: MensajeCajetin = { tipo: 'avisoDeBuscar', trasLaPrueba: true };
const NO_BAJO: MensajeCajetin = { tipo: 'noBajo', puedeResponder: false };

describe('342: sin sonidos se omiten los dos pasos', () => {
  it('si se apagaron antes, la prueba pasa a buscar y el aviso empieza diciendo que terminó', () => {
    const p = enParte.prueba().conSonidos(false).nada();
    p.confirmar().espero([AVISO], null, true);
    // Repetir durante la espera publica el mismo texto.
    p.repetir().espero([AVISO], null, true);
    p.espera().espero([], '5');
  });

  it('también si el módulo empieza sin ellos', () => {
    const ordenes = { buscar: BUSCAR, dictado: DICTADO };
    const { estado } = empezarCajetin({ orientacion: 'directa', ordenes, suenan: false });
    expect(estado.suenan).toBe(false);
  });

  it('con sonidos, el aviso no repite que terminó la prueba', () => {
    enParte
      .sonido2()
      .confirmar()
      .espero([{ tipo: 'avisoDeBuscar' }], null, true);
  });

  it('337: el botón presionado al terminar la prueba se ignora entero', () => {
    const p = enParte.prueba().conSonidos(false).presionar('5').confirmar().espera().ack();
    p.soltar('5').nada();
    expect(p.pulsar('5').dicho).toEqual(['aciertoAlBuscar']);
  });
});

describe('465: los sonidos se apagan mientras se presentan', () => {
  describe.each(['sonido1', 'sonido2'] as const)('en %s', (parte) => {
    it('no avanza solo ni mueve la celda: dice cómo seguir', () => {
      const p = enParte[parte]();
      const { momento } = p.estado;
      p.conSonidos(false).espero([COMO_SEGUIR]);
      p.repetir().espero([COMO_SEGUIR]);
      p.siguiente().noHayMas();
      expect(p.estado.momento).toEqual(momento);
      p.confirmar().espero([AVISO], null, true);
    });

    it('si se activan otra vez, sigue en el mismo paso sin decir nada', () => {
      const p = enParte[parte]().conSonidos(false).conSonidos(true).nada();
      p.repetir().espero([{ tipo: 'sonido', cual: parte === 'sonido1' ? 'acierto' : 'otraVez' }]);
    });

    it('al volver de Menú, de otro módulo o de una desconexión tampoco habla del sonido', () => {
      const p = enParte[parte]().conSonidos(false);
      p.menu().confirmar().espero([COMO_SEGUIR]);
      p.pausar().ack().volver().espero([COMO_SEGUIR], '').ack().nada();
      p.retirarCable().espero([COMO_SEGUIR], '');
    });
  });

  it('con sonidos otra vez, cada paso conserva sus acciones', () => {
    const p = enParte.sonido1().conSonidos(false).conSonidos(true);
    p.confirmar().noHayMas();
    p.siguiente().espero([{ tipo: 'sonido', cual: 'otraVez' }]);
    p.siguiente().noHayMas();
  });

  it('con la pregunta de Menú puesta o en pausa no se dice nada, y rige al volver', () => {
    const p = enParte.sonido1().menu().conSonidos(false).nada();
    p.confirmar().espero([COMO_SEGUIR]);
    const q = enParte.sonido1().pausar().ack().conSonidos(false).nada();
    q.volver().espero([COMO_SEGUIR], '');
  });

  it('elegir lo que ya estaba no repite nada, y en las otras partes tampoco', () => {
    enParte.sonido1().conSonidos(true).nada();
    enParte.sonido1().conSonidos(false).conSonidos(false).nada();
    for (const parte of ['entrada', 'punto1', 'explicacion', 'prueba', 'buscar'] as const) {
      enParte[parte]().conSonidos(false).nada();
    }
  });
});

describe('338: la celda no confirma que bajó', () => {
  it('se avisa en la explicación, y se puede probar igual', () => {
    const p = enParte.punto6().confirmar().falla().espero([NO_BAJO]);
    p.confirmar().espero([{ tipo: 'prueba' }]);
  });

  it('se avisa en la prueba libre, y en los sonidos, si la falla llega después', () => {
    const p = enParte.punto6().confirmar().confirmar();
    p.falla().espero([NO_BAJO]);
    expect(p.presionar('5').estado.grupos.botones).toMatchObject({ uso: 'probar' });
    enParte.punto6().confirmar().confirmar().confirmar().falla().espero([NO_BAJO]);
  });

  it('se avisa al volver a la entrada', () => {
    const p = new PracticaCajetin().pausar().ack().volver();
    p.espero([{ tipo: 'entrada' }], '')
      .falla()
      .espero([NO_BAJO]);
  });

  it('369: en el descanso no se dice', () => {
    const p = enParte.buscar();
    for (const punto of BUSCAR.slice(0, 5)) p.pulsar(String(punto)).espera().ack();
    p.pulsar('3')
      .espera()
      .espero([{ tipo: 'descanso' }], '')
      .falla()
      .nada();
  });

  it('422: con la pregunta de Menú puesta no se dice; al seguir se intenta otra vez, y eso sí se avisa', () => {
    const p = enParte.punto6().confirmar().menu().falla().nada();
    p.confirmar().espero([{ tipo: 'explicacion', orientacion: 'directa' }], '');
    p.falla().espero([NO_BAJO]);
  });

  it('422: también al levantar un punto que falla antes y después de seguir', () => {
    const p = enParte.punto1().siguiente().menu().falla().nada();
    p.confirmar().espero([], '2');
    p.falla().espero([{ tipo: 'noRespondio' }]);
  });
});
