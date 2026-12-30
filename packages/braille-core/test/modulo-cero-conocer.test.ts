// RF-44: conocer los puntos y las formas, probar los botones y oír los sonidos, con las cuatro acciones.
// Los números son los de los casos aprobados de F8 (sitio).
import { describe, expect, it } from 'vitest';
import { mascaraDesdeCadena as m, type MensajeCajetin } from '../src';
import { enParte, PracticaCajetin } from './practica-cajetin';

describe('conocer los puntos', () => {
  it('419 y 407: en la entrada, Siguiente no hace nada y Repetir relee', () => {
    const p = new PracticaCajetin().espero([{ tipo: 'entrada' }]);
    p.siguiente().noHayMas();
    p.repetir().espero([{ tipo: 'entrada' }]);
  });

  it('447: Siguiente describe los seis sin mover la celda y después pasa al punto 1', () => {
    const p = new PracticaCajetin();
    p.confirmar().espero([], '123456');
    p.ack().espero([{ tipo: 'preguntar', puntos: m('123456') }]);
    p.siguiente().espero([{ tipo: 'describir', puntos: m('123456') }]);
    p.repetir().espero([], '123456');
    p.ack().espero([{ tipo: 'describir', puntos: m('123456') }]);
    p.siguiente().espero([], '1');
    p.ack().espero([{ tipo: 'presentar', punto: 1, completo: false }]);
  });

  it('420: Confirmar no hace nada en los seis juntos ni en los puntos 1 a 5', () => {
    const p = enParte.seis();
    p.confirmar().noHayMas();
    p.siguiente().confirmar().noHayMas();
    p.siguiente().ack();
    for (const punto of [2, 3, 4, 5, 6]) {
      p.confirmar().noHayMas();
      p.siguiente().espero([], String(punto)).ack();
    }
    p.confirmar().espero([{ tipo: 'explicacion', orientacion: 'directa' }], '');
  });

  it('407: Repetir levanta el punto y lo dice completo', () => {
    enParte
      .punto1()
      .repetir()
      .espero([], '1')
      .ack()
      .espero([{ tipo: 'presentar', punto: 1, completo: true }]);
  });

  it('421: con la celda en movimiento, Siguiente, Confirmar y Repetir no se guardan', () => {
    const p = new PracticaCajetin().confirmar();
    for (const accion of ['siguiente', 'confirmar', 'repetir'] as const) p.accion(accion).nada();
    p.ack().espero([{ tipo: 'preguntar', puntos: 63 }]);
  });

  it('327: si la celda falla no se invita; se puede intentar otra vez o seguir', () => {
    const p = enParte.punto1().siguiente();
    p.falla().espero([{ tipo: 'noRespondio' }]);
    p.confirmar().noHayMas();
    p.repetir().espero([], '2').falla();
    p.siguiente().espero([], '3');
  });

  it('un ack que no se esperaba no dice nada', () => {
    enParte.punto1().ack().nada();
  });
});

describe('las tres formas', () => {
  it('448 y 449: 1-2-3, 1-3 y 1-3-4-6, cada una con dos pulsaciones', () => {
    const p = enParte.punto6();
    for (const forma of ['123', '13', '1346']) {
      p.siguiente().espero([], forma);
      p.ack().espero([{ tipo: 'preguntar', puntos: m(forma) }]);
      p.siguiente().espero([{ tipo: 'describir', puntos: m(forma) }]);
    }
    p.siguiente().noHayMas();
    p.repetir()
      .espero([], '1346')
      .ack()
      .espero([{ tipo: 'describir', puntos: m('1346') }]);
    p.confirmar().espero([{ tipo: 'explicacion', orientacion: 'directa' }], '');
  });

  it('450: Confirmar pasa a los botones antes de oír cómo es y mientras se describe', () => {
    enParte
      .forma1()
      .confirmar()
      .espero([{ tipo: 'explicacion', orientacion: 'directa' }], '');
    const p = enParte.forma1().siguiente();
    p.confirmar().espero([{ tipo: 'explicacion', orientacion: 'directa' }], '');
    enParte.punto6().siguiente().confirmar().nada();
  });

  it('452: si la celda no la levanta, Siguiente pasa a la que sigue sin describir', () => {
    const p = enParte.punto6();
    p.siguiente()
      .falla()
      .espero([{ tipo: 'noRespondio' }]);
    p.siguiente().espero([], '13').falla();
    p.siguiente().espero([], '1346').falla();
    p.siguiente().noHayMas();
    p.confirmar().espero([{ tipo: 'explicacion', orientacion: 'directa' }], '');
  });

  it('452: lo mismo con los seis juntos', () => {
    const p = new PracticaCajetin()
      .confirmar()
      .falla()
      .espero([{ tipo: 'noRespondio' }]);
    p.confirmar().noHayMas();
    p.siguiente().espero([], '1');
  });

  it('451: ningún paso cuenta como acierto', () => {
    const p = enParte.forma1().siguiente();
    expect(p.paso.acierto).toBeNull();
    expect(p.estado.acertados).toEqual([]);
  });
});

describe('probar los botones y oír los sonidos', () => {
  it('la explicación sigue la orientación y sirve aunque la celda todavía baje', () => {
    const p = enParte.punto6('pizarra').confirmar();
    p.espero([{ tipo: 'explicacion', orientacion: 'pizarra' }], '');
    p.siguiente().noHayMas();
    p.repetir().espero([{ tipo: 'explicacion', orientacion: 'pizarra' }]);
    p.confirmar().espero([{ tipo: 'prueba' }]);
  });

  it('la prueba no evalúa nada y termina con Confirmar', () => {
    const p = enParte.prueba();
    p.pulsar('5').nada();
    p.pulsar('12').nada();
    p.siguiente().noHayMas();
    p.repetir().espero([{ tipo: 'prueba' }]);
    p.confirmar().espero([{ tipo: 'sonido', cual: 'acierto' }]);
  });

  it('los sonidos: cada acción de la sección 13', () => {
    const p = enParte.sonido1();
    p.confirmar().noHayMas();
    p.repetir().espero([{ tipo: 'sonido', cual: 'acierto' }]);
    p.siguiente().espero([{ tipo: 'sonido', cual: 'otraVez' }]);
    p.siguiente().noHayMas();
    p.repetir().espero([{ tipo: 'sonido', cual: 'otraVez' }]);
    p.confirmar().espero([{ tipo: 'avisoDeBuscar' }], null, true);
  });

  it('411: un botón presionado desde la prueba no llega a los pasos siguientes', () => {
    const p = enParte.prueba().presionar('5').confirmar().siguiente().confirmar().espera().ack();
    p.soltar('5').nada();
    p.pulsar('5');
    expect(p.dicho).toEqual(['aciertoAlBuscar']);
  });

  it('los botones de puntos no hacen nada donde no se usan', () => {
    for (const parte of [
      'entrada',
      'seis',
      'punto1',
      'explicacion',
      'sonido1',
      'sonido2',
    ] as const) {
      enParte[parte]().pulsar('5').nada();
    }
  });
});

describe('interrupciones al conocer los puntos', () => {
  it('453: tras un reinicio se levanta una vez más; al segundo no insiste', () => {
    const p = enParte.punto1().siguiente();
    p.reiniciar().espero([], '2');
    p.reiniciar().espero([{ tipo: 'noRespondio' }]);
    p.repetir().espero([], '2');
    p.reiniciar().espero([{ tipo: 'noRespondio' }]);
    // La cuenta empieza de nuevo con otro punto.
    p.siguiente().espero([], '3');
    p.reiniciar().espero([], '3');
  });

  it('453: retirar el cable no cuenta', () => {
    const p = enParte.punto1();
    for (let i = 0; i < 4; i += 1) p.retirarCable().espero([], '1');
    p.ack().espero([{ tipo: 'presentar', punto: 1, completo: true }]);
  });

  describe('462: cambiar la orientación explica la nueva sin mover la celda', () => {
    const PIZARRA: MensajeCajetin = { tipo: 'orientacion', orientacion: 'pizarra' };

    it('con la celda en movimiento, lo demás se dice con el ack', () => {
      const p = enParte.punto1().siguiente().orientar('pizarra').espero([PIZARRA]);
      p.ack().espero([{ tipo: 'presentar', punto: 2, completo: false }]);
      // Elegir la misma orientación no repite nada.
      p.orientar('pizarra').nada();
    });

    it('con la celda confirmada, repite la pregunta, la descripción o la presentación', () => {
      const puntos = m('123456');
      enParte
        .seis()
        .orientar('pizarra')
        .espero([PIZARRA, { tipo: 'preguntar', puntos }]);
      enParte
        .seis()
        .siguiente()
        .orientar('pizarra')
        .espero([PIZARRA, { tipo: 'describir', puntos }]);
      enParte
        .punto1()
        .orientar('pizarra')
        .espero([PIZARRA, { tipo: 'presentar', punto: 1, completo: true }]);
    });

    it('si la celda falló, repite la falla', () => {
      const p = enParte.punto1().siguiente().falla();
      p.orientar('pizarra').espero([PIZARRA, { tipo: 'noRespondio' }]);
    });
  });

  it('las partes sin puntos arriba aseguran que la celda baje y repiten', () => {
    enParte
      .entrada()
      .retirarCable()
      .espero([{ tipo: 'entrada' }], '');
    enParte
      .explicacion()
      .retirarCable()
      .espero([{ tipo: 'explicacion', orientacion: 'directa' }], '');
    enParte
      .prueba()
      .presionar('1')
      .reiniciar()
      .espero([{ tipo: 'prueba' }], '');
    enParte
      .sonido2()
      .reiniciar()
      .espero([{ tipo: 'sonido', cual: 'otraVez' }], '');
  });
});
