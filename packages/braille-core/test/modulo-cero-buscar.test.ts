// RF-44: buscar el punto y el descanso. Los números son los de los casos aprobados de F8 (sitio).
// Los puntos salen en el orden 5, 2, 6, 1, 4, 3.
import { describe, expect, it } from 'vitest';
import { mascaraDesdeCadena as m, type MensajeCajetin, type Punto } from '../src';
import { BUSCAR, enParte, veces, type PracticaCajetin } from './practica-cajetin';

const invitar = (
  invitacion: 'primero' | 'otro' | 'repetir',
  punto: Punto | null = null,
): MensajeCajetin => ({ tipo: 'buscar', invitacion, punto });
const vueltaFinal = (cuantos: number): MensajeCajetin => ({
  tipo: 'buscar',
  invitacion: 'vueltaFinal',
  punto: null,
  cuantos,
});
const error = (recibida: string, punto: Punto | null = null): MensajeCajetin => ({
  tipo: 'errorAlBuscar',
  recibida: m(recibida),
  punto,
});
const opcion = (n: 1 | 2): MensajeCajetin => ({ tipo: 'opcion', oferta: 'buscar', opcion: n });
const DESCANSO: MensajeCajetin = { tipo: 'descanso' };
const NO_RESPONDIO: MensajeCajetin = { tipo: 'noRespondio' };

/** Acierta los puntos que se dicen, uno tras otro, hasta que se invita al siguiente. */
const acertar = (p: PracticaCajetin, ...puntos: Punto[]) => {
  for (const punto of puntos) p.pulsar(String(punto)).espera().ack();
  return p;
};
const conOferta = () => {
  const p = enParte.buscar();
  veces(3, () => p.pulsar('2'));
  return p;
};
/** Tercer error con el botón presionado desde antes de pedir repetir: la celda todavía se mueve. */
const ofertaEnMovimiento = () => {
  const p = enParte.buscar();
  veces(2, () => p.pulsar('2'));
  return p.presionar('2').repetir().soltar('2');
};
/** Solo falló el 3, el último: es el único de la vuelta final y ya está arriba. Corre la espera. */
const quedaElMismo = () => {
  const p = acertar(enParte.buscar(), 5, 2, 6, 1, 4);
  veces(2, () => p.pulsar('1'));
  return p.pulsar('3');
};
/** La oferta está puesta y la celda no levantó el punto (461). */
const conOfertaSinPunto = () => conOferta().retirarCable().falla();

describe('qué punto sigue', () => {
  it('351 y 456: avisa, espera, levanta e invita; al final baja una sola vez y descansa', () => {
    const p = enParte.sonido2().confirmar();
    p.espero([{ tipo: 'avisoDeBuscar' }], null, true);
    p.espera().espero([], '5');
    p.ack().espero([invitar('primero')]);
    for (const [i, punto] of BUSCAR.entries()) {
      p.pulsar(String(punto)).espero([{ tipo: 'aciertoAlBuscar', punto }], null, true);
      p.espera();
      const sigue = BUSCAR[i + 1];
      if (sigue)
        p.espero([], String(sigue))
          .ack()
          .espero([invitar('otro')]);
    }
    p.espero([DESCANSO], '');
    p.ack().nada();
    p.espera().nada();
    expect(p.ordenes.slice(-2)).toEqual([m('3'), 0]);
  });

  it('421 y 411: durante la espera y el movimiento no cuenta ningún botón ni se guarda nada', () => {
    const p = enParte.buscar().pulsar('5');
    for (const accion of ['siguiente', 'confirmar'] as const) p.accion(accion).nada();
    p.presionar('2').espera().soltar('2').nada();
    p.pulsar('2').nada();
    for (const accion of ['siguiente', 'confirmar', 'repetir'] as const) p.accion(accion).nada();
    // Un grupo que empezó antes de la invitación se ignora aunque se le sume otro botón.
    p.presionar('2').ack().presionar('26').soltar('26').nada();
    p.pulsar('2');
    expect(p.dicho).toEqual(['aciertoAlBuscar']);
  });

  it('412: Repetir durante la espera repite el aviso y la espera; la celda se mueve una vez', () => {
    const p = enParte.buscar().pulsar('5');
    p.repetir().espero([{ tipo: 'aciertoAlBuscar', punto: 5 }], null, true);
    p.espera().espero([], '2');
    p.espera().nada();
  });

  it('362: los fallados y los dejados salen una vez más, sin nombrarlos', () => {
    const p = enParte.buscar();
    veces(2, () => p.pulsar('1'));
    acertar(p, 5);
    veces(3, () => p.pulsar('1'));
    p.siguiente().confirmar().espera().ack();
    acertar(p, 6, 1, 4);
    p.pulsar('3').espera().espero([], '5');
    p.ack().espero([vueltaFinal(2)]);
    p.repetir()
      .ack()
      .espero([invitar('repetir')]);
    p.pulsar('5')
      .espera()
      .espero([], '2')
      .ack()
      .espero([invitar('otro')]);
    p.pulsar('2').espera().espero([DESCANSO], '');
  });

  it('424 y P75: si no se alcanzó a oír que empezó la vuelta final, se dice al volver', () => {
    const p = enParte.buscar();
    p.pulsar('1');
    acertar(p, 5);
    p.pulsar('1');
    acertar(p, 2, 6, 1, 4);
    p.pulsar('3').espera().sinOir().ack();
    p.espero([vueltaFinal(2)]);
    p.menu().confirmar().espero([], '5').ack();
    p.espero([vueltaFinal(2)]);
    p.oir().repetir().ack();
    p.espero([invitar('repetir')]);
  });

  it('P75: oír la invitación solo cuenta cuando se está respondiendo', () => {
    const p = enParte.buscar().pulsar('5');
    p.oir().espera().oir().ack();
    p.espero([invitar('otro')]);
  });

  it('364: fallar o dejar otra vez en la vuelta final no lo vuelve a pedir', () => {
    const p = enParte.buscar().pulsar('1');
    acertar(p, 5, 2, 6, 1, 4, 3);
    veces(3, () => p.pulsar('1'));
    p.siguiente()
      .confirmar()
      .espero([{ tipo: 'dejado', punto: 5 }], null, true);
    p.espera().espero([DESCANSO], '');
  });
});

describe('363: en la vuelta final queda el punto que ya está arriba', () => {
  const ORIENTACION: MensajeCajetin = { tipo: 'orientacion', orientacion: 'pizarra' };

  it('baja, lo levanta con el primer ack e invita solo con el segundo', () => {
    const p = quedaElMismo().espera().espero([], '');
    p.ack().espero([], '3');
    p.ack().espero([vueltaFinal(1)]);
    expect(p.ordenes.slice(-3)).toEqual([m('3'), 0, m('3')]);
    p.pulsar('3').espera().espero([DESCANSO], '');
  });

  it('si no confirma que bajó, lo levanta igual; si no confirma que levantó, 365', () => {
    const p = quedaElMismo().espera().falla().espero([], '3');
    p.falla().espero([NO_RESPONDIO]);
    p.pulsar('3').nada();
    p.repetir()
      .espero([], '3')
      .ack()
      .espero([vueltaFinal(1)]);
  });

  it('421 y 411: mientras baja no cuenta ningún botón, y la orientación solo se explica', () => {
    const p = quedaElMismo().espera();
    for (const accion of ['siguiente', 'confirmar', 'repetir'] as const) p.accion(accion).nada();
    p.volver().nada();
    p.pulsar('3').nada();
    p.presionar('3').orientar('pizarra').espero([ORIENTACION]);
    p.ack().ack().soltar('3').nada();
    p.pulsar('3').espero([{ tipo: 'aciertoAlBuscar', punto: 3 }], null, true);
  });

  it('Menú y seguir: espera la bajada o, si ya terminó, lo levanta', () => {
    const p = quedaElMismo().espera().menu();
    p.confirmar().nada();
    p.ack()
      .espero([], '3')
      .ack()
      .espero([vueltaFinal(1)]);
    quedaElMismo().espera().menu().ack().nada().confirmar().espero([], '3');
    quedaElMismo().espera().menu().falla().nada().confirmar().espero([], '3');
  });

  it('408 y 424: Menú y seguir mientras lo levanta otra vez no manda otra orden', () => {
    const p = quedaElMismo().espera().ack().menu().confirmar().nada();
    expect(p.ordenes.slice(-3)).toEqual([m('3'), 0, m('3')]);
    p.ack().espero([vueltaFinal(1)]);
  });

  it('la pausa ya baja la celda: al volver solo falta levantarlo', () => {
    for (const p of [quedaElMismo(), quedaElMismo().espera()]) {
      p.menu().siguiente().confirmar().volver().espero([], '3');
      p.ack().espero([vueltaFinal(1)]);
    }
  });

  it('el cable: baja otra vez, salvo que ya se supiera abajo', () => {
    for (const p of [quedaElMismo(), quedaElMismo().espera()]) {
      p.retirarCable().espero([], '').ack().espero([], '3');
      p.ack().espero([vueltaFinal(1)]);
    }
    quedaElMismo().espera().menu().ack().retirarCable().espero([], '3');
  });

  it('el reinicio ya la bajó: lo levanta, y 453 se cuenta desde ahí', () => {
    for (const p of [quedaElMismo(), quedaElMismo().espera()]) {
      p.reiniciar().espero([], '3');
      p.reiniciar().espero([], '3');
      p.reiniciar().espero([NO_RESPONDIO]);
    }
  });
});

describe('cuándo se dice cuál es', () => {
  it('454: en el primer error no; en el segundo seguido, sí', () => {
    const p = enParte.buscar();
    p.pulsar('2').espero([error('2')]);
    p.repetir()
      .espero([], '5')
      .ack()
      .espero([invitar('repetir')]);
    p.pulsar('25').espero([error('25', 5)]);
  });

  it('454: Repetir, la orientación, Menú y el cable no cambian la cuenta de errores', () => {
    const p = enParte.buscar().pulsar('2');
    p.repetir().ack().orientar('pizarra').menu().confirmar().ack().retirarCable().ack();
    p.pulsar('2').espero([error('2', 5)]);
  });

  it('366 y 367: Repetir levanta otra vez y solo lo nombra si ya se había dicho', () => {
    const p = enParte.buscar();
    p.repetir()
      .espero([], '5')
      .ack()
      .espero([invitar('repetir')]);
    veces(2, () => p.pulsar('2'));
    p.repetir()
      .espero([], '5')
      .ack()
      .espero([invitar('repetir', 5)]);
  });

  it('455: se sigue diciendo en la misma aparición y se olvida en la siguiente', () => {
    const p = conOferta().confirmar();
    p.pulsar('1').espero([error('1', 5)]);
    acertar(p, 5);
    p.pulsar('1').espero([error('1')]);
    acertar(p, 2, 6, 1, 4);
    p.pulsar('3')
      .espera()
      .ack()
      .espero([vueltaFinal(2)]);
    p.pulsar('1').espero([error('1')]);
  });

  it('455: también si en la vuelta final sale el mismo punto que acaba de salir', () => {
    const p = quedaElMismo().espera().ack().ack();
    p.repetir()
      .ack()
      .espero([invitar('repetir')]);
    p.pulsar('1').espero([error('1')]);
  });

  it('445: la cuenta es por punto y vuelve a cero al acertarlo', () => {
    const p = enParte.buscar();
    veces(2, () => p.pulsar('1'));
    acertar(p, 5);
    p.pulsar('1').espero([error('1')]);
  });
});

describe('tres errores: seguir o dejar el punto', () => {
  it('434 y 435: Siguiente alterna, Repetir relee y Confirmar sigue', () => {
    const p = conOferta().espero([error('2', 5), opcion(1)]);
    p.siguiente().espero([opcion(2)]);
    p.repetir().espero([opcion(2)]);
    p.siguiente().espero([opcion(1)]);
    p.confirmar().espero([invitar('repetir', 5)]);
    p.siguiente().noHayMas();
    // La oferta vuelve cada tres errores.
    veces(2, () => p.pulsar('2').espero([error('2', 5)]));
    p.pulsar('2').espero([error('2', 5), opcion(1)]);
  });

  it('359: con la opción 2 el punto queda para después', () => {
    const p = conOferta().siguiente().confirmar();
    p.espero([{ tipo: 'dejado', punto: 5 }], null, true);
    p.espera()
      .espero([], '2')
      .ack()
      .espero([invitar('otro')]);
    acertar(p, 2, 6, 1, 4)
      .pulsar('3')
      .espera()
      .ack()
      .espero([vueltaFinal(1)]);
  });

  it('360: un botón de puntos cierra la oferta al presionar y es una respuesta', () => {
    const p = conOferta().presionar('2').nada();
    p.siguiente().noHayMas();
    p.confirmar().noHayMas();
    p.soltar('2').espero([error('2', 5)]);
    conOferta()
      .pulsar('5')
      .espero([{ tipo: 'aciertoAlBuscar', punto: 5 }], null, true);
  });

  it('360 y 411: un grupo ignorado por la protección no cierra la oferta ni responde', () => {
    const p = conOferta().presionar('5', 'botones', true).nada();
    p.soltar('5').nada();
    p.siguiente().espero([opcion(2)]);
    p.soltar('5', 'botones', true).nada();
    p.repetir().espero([opcion(2)]);
  });

  it('464: un chord sin press la cierra y es la respuesta', () => {
    const p = conOferta()
      .soltar('2')
      .espero([error('2', 5)]);
    p.siguiente().noHayMas();
  });
});

describe('la respuesta', () => {
  it.each(['pizarra', 'directa'] as const)('387 y 410: es la unión de lo pulsado, en %s', (o) => {
    const p = enParte.buscar(o);
    p.presionar('1').presionar('12').presionar('2').presionar('25').soltar('25');
    p.espero([error('125')]);
    p.pulsar('5').espero([{ tipo: 'aciertoAlBuscar', punto: 5 }], null, true);
  });

  it('387 y 410: suma también lo que solo llega en el acorde de un press', () => {
    const p = enParte.buscar().press('2', '12').press('23', '23');
    p.soltar('23').espero([error('123')]);
  });

  it('446: con el teclado es igual y sin espejo', () => {
    const p = enParte.buscar('pizarra');
    p.presionar('12', 'teclado').presionar('2', 'teclado').presionar('23', 'teclado');
    p.soltar('23', 'teclado').espero([error('123')]);
    p.pulsar('5', 'teclado');
    expect(p.dicho).toEqual(['aciertoAlBuscar']);
  });

  it('463: con los botones y el teclado a la vez responde solo la última entrada', () => {
    const p = enParte.buscar().presionar('5').presionar('2', 'teclado');
    p.soltar('5').nada();
    p.soltar('2', 'teclado').espero([error('2')]);
  });

  it('404 y 417: un chord sin press cuenta; si se pierde el chord, el grupo sigue abierto', () => {
    enParte
      .buscar()
      .soltar('2')
      .espero([error('2')]);
    enParte
      .buscar()
      .presionar('2')
      .presionar('5')
      .soltar('5')
      .espero([error('25')]);
  });

  it('408 y 442: Repetir conserva lo marcado y la invitación espera a la celda', () => {
    const p = enParte.buscar().presionar('2');
    p.siguiente().noHayMas();
    p.confirmar().noHayMas();
    p.repetir().espero([], '5');
    p.repetir().nada();
    p.soltar('2').espero([error('2')]);
    p.ack().espero([invitar('repetir')]);
    p.presionar('5').repetir().soltar('5');
    expect(p.dicho).toEqual(['aciertoAlBuscar']);
    p.ack().nada();
    p.espera().espero([], '2');
  });

  it('408: el tercer error con la celda en movimiento abre la oferta una sola vez', () => {
    const p = enParte.buscar();
    veces(2, () => p.pulsar('2'));
    p.presionar('2')
      .repetir()
      .soltar('2')
      .espero([error('2', 5), opcion(1)]);
    p.ack().nada();
    p.siguiente().espero([opcion(2)]);
  });

  it('411: antes de ese ack, un botón se ignora entero y no cierra la oferta', () => {
    for (const confirma of [true, false]) {
      const p = ofertaEnMovimiento().soltar('5').nada();
      p.presionar('5').nada();
      p.siguiente().espero([opcion(2)]);
      if (confirma) p.ack().nada();
      else p.falla().espero([NO_RESPONDIO, opcion(1)]);
      p.presionar('25').soltar('25').nada();
      p.repetir().espero([opcion(confirma ? 2 : 1)]);
      p.presionar('5');
      if (confirma) p.soltar('5').espero([{ tipo: 'aciertoAlBuscar', punto: 5 }], null, true);
      else p.espero([], '5');
    }
  });

  it('462: antes de ese ack, un botón seguido de otra acción no invita ni manda otra orden', () => {
    const p = ofertaEnMovimiento().pulsar('2').nada();
    p.repetir().espero([opcion(1)]);
    p.volver().espero([opcion(1)]);
    p.siguiente()
      .volver()
      .espero([opcion(2)]);
    p.orientar('pizarra').espero([{ tipo: 'orientacion', orientacion: 'pizarra' }, opcion(2)]);
    p.ack().nada();
  });

  it('434 y 435: antes de ese ack, Confirmar sigue y espera a la celda, o deja el punto', () => {
    const seguir = ofertaEnMovimiento().confirmar().nada();
    for (const accion of ['siguiente', 'confirmar', 'repetir'] as const) {
      seguir.accion(accion).nada();
    }
    seguir.volver().nada();
    seguir.orientar('pizarra').espero([{ tipo: 'orientacion', orientacion: 'pizarra' }]);
    seguir.pulsar('5').nada();
    seguir.ack().espero([invitar('repetir', 5)]);
    ofertaEnMovimiento()
      .confirmar()
      .falla()
      .espero([NO_RESPONDIO, opcion(1)]);

    const dejar = ofertaEnMovimiento().siguiente().confirmar();
    dejar.espero([{ tipo: 'dejado', punto: 5 }], null, true);
    dejar.ack().nada().espera().espero([], '2');
  });

  describe.each(['botones', 'teclado'] as const)('365 y 408: la celda falla (%s)', (entrada) => {
    it('con un botón presionado: se descarta entero, sea o no el correcto', () => {
      for (const punto of ['2', '5']) {
        const p = enParte.buscar().presionar(punto, entrada).repetir().falla();
        p.espero([NO_RESPONDIO]);
        p.presionar('25', entrada).soltar('25', entrada).nada();
        expect(p.estado.momento).toMatchObject({ errores: 0, fallados: [], cola: BUSCAR });
        p.repetir()
          .ack()
          .espero([invitar('repetir')]);
        p.pulsar('5', entrada).espero([{ tipo: 'aciertoAlBuscar', punto: 5 }], null, true);
      }
    });

    it('en el que sería el tercer error, no abre la oferta ni cambia la cuenta', () => {
      const p = enParte.buscar();
      veces(2, () => p.pulsar('2', entrada));
      p.presionar('2', entrada).repetir().falla().espero([NO_RESPONDIO]);
      p.soltar('2', entrada).nada();
      p.repetir()
        .ack()
        .espero([invitar('repetir', 5)]);
      p.pulsar('2', entrada).espero([error('2', 5), opcion(1)]);
    });

    it('después de soltarlo: la respuesta cuenta', () => {
      const p = enParte.buscar().presionar('2', entrada).repetir().soltar('2', entrada);
      p.espero([error('2')])
        .falla()
        .espero([NO_RESPONDIO]);
      expect(p.estado.momento).toMatchObject({ errores: 1, fallados: [5] });

      const tercero = enParte.buscar();
      veces(2, () => tercero.pulsar('2', entrada));
      tercero.presionar('2', entrada).repetir().soltar('2', entrada);
      tercero
        .espero([error('2', 5), opcion(1)])
        .falla()
        .espero([NO_RESPONDIO, opcion(1)]);

      // Con el acierto ya no hay nada que repetir: esa orden era del punto que terminó.
      const acierto = enParte.buscar().presionar('5', entrada).repetir().soltar('5', entrada);
      acierto.espero([{ tipo: 'aciertoAlBuscar', punto: 5 }], null, true);
      acierto.falla().nada().espera().espero([], '2');
    });
  });

  it('408 y 424: Menú y seguir antes de ese ack no manda otra orden; la oferta sale con él', () => {
    ofertaEnMovimiento()
      .siguiente()
      .menu()
      .confirmar()
      .nada()
      .ack()
      .espero([opcion(1)]);
    ofertaEnMovimiento()
      .menu()
      .confirmar()
      .nada()
      .falla()
      .espero([NO_RESPONDIO, opcion(1)]);
  });

  it('no se puede aprobar buscando', () => {
    const p = enParte.buscar().pulsar('5');
    expect(p.paso.acierto).toBeNull();
    expect(enParte.descanso().estado.acertados).toEqual([]);
  });
});

describe('338: la prueba terminó y la celda no confirma que bajó', () => {
  it('durante el aviso de buscar se dice, y la espera sigue igual', () => {
    const p = enParte.punto6().confirmar().confirmar().conSonidos(false).confirmar();
    p.espero([{ tipo: 'avisoDeBuscar', trasLaPrueba: true }], null, true);
    expect(p.estado.celda.estado).toBe('pendiente');
    p.falla().espero([{ tipo: 'noBajo', puedeResponder: false }]);
    p.espera().espero([], '5');
  });

  it('si la que falló fue una orden de levantar, el aviso del acierto no dice nada', () => {
    const p = enParte.buscar().presionar('5').repetir().soltar('5');
    expect(p.dicho).toEqual(['aciertoAlBuscar']);
    p.falla().nada();
  });
});

describe('la celda no levanta el punto', () => {
  it('365: se avisa, los botones no cuentan y Repetir lo intenta otra vez', () => {
    const p = enParte.sonido2().confirmar().espera().falla().espero([NO_RESPONDIO]);
    p.pulsar('5').nada();
    p.siguiente().noHayMas();
    p.confirmar().noHayMas();
    // La primera invitación todavía no se había dicho.
    p.repetir()
      .espero([], '5')
      .ack()
      .espero([invitar('primero')]);
  });

  it('461: la oferta se conserva, con el aviso', () => {
    const p = conOferta().siguiente().retirarCable().espero([], '5');
    p.siguiente().nada();
    p.falla().espero([NO_RESPONDIO, opcion(1)]);
    p.siguiente().espero([opcion(2)]);
    p.repetir().espero([opcion(2)]);
    p.confirmar().espero([{ tipo: 'dejado', punto: 5 }], null, true);
  });

  it('461: seguir intenta levantarlo; la oferta solo se cierra si confirma', () => {
    const p = conOfertaSinPunto().confirmar().espero([], '5');
    p.falla().espero([NO_RESPONDIO, opcion(1)]);
    p.confirmar()
      .ack()
      .espero([invitar('repetir', 5)]);
    p.siguiente().noHayMas();
    veces(2, () => p.pulsar('2').espero([error('2', 5)]));
  });

  it('461 y 464: un botón de puntos hace lo mismo, sin responder, y se consume entero', () => {
    const p = conOfertaSinPunto().presionar('5').espero([], '5');
    p.ack().espero([invitar('repetir', 5)]);
    p.presionar('25').soltar('25').nada();
    p.pulsar('5');
    expect(p.dicho).toEqual(['aciertoAlBuscar']);

    conOfertaSinPunto()
      .soltar('5')
      .espero([], '5')
      .ack()
      .espero([invitar('repetir', 5)]);
  });

  describe.each([
    ['con Confirmar', () => conOfertaSinPunto().confirmar()],
    ['con un botón de puntos', () => conOfertaSinPunto().pulsar('5')],
    ['mientras Repetir lo levanta', () => ofertaEnMovimiento().confirmar()],
  ] as const)('461: ya se eligió seguir, %s', (_, elegido) => {
    it.each<[string, (p: PracticaCajetin) => PracticaCajetin]>([
      ['Menú y seguir antes del `ack`', (p) => p.menu().confirmar().nada()],
      ['el `ack` llega mientras se pregunta', (p) => p.menu().ack().confirmar().espero([], '5')],
      ['se retira el cable', (p) => p.retirarCable().espero([], '5')],
      ['un reinicio', (p) => p.reiniciar().espero([], '5')],
      ['pausa y volver', (p) => p.pausar().ack().volver().espero([], '5')],
    ])('%s: si la celda confirma, la oferta se cierra; si falla, sale otra vez', (_, volver) => {
      const p = volver(elegido()).ack();
      p.espero([invitar('repetir', 5)]);
      expect(p.estado.momento).toMatchObject({ errores: 0, oferta: null, siguiendo: false });

      const q = volver(elegido()).falla();
      q.espero([NO_RESPONDIO, opcion(1)]);
      expect(q.estado.momento).toMatchObject({ errores: 3, oferta: 1, siguiendo: false });
    });

    it('453: con dos reinicios, la oferta sale otra vez', () => {
      const p = elegido().reiniciar().espero([], '5').reiniciar();
      p.espero([NO_RESPONDIO, opcion(1)]);
      expect(p.estado.momento).toMatchObject({ errores: 3, oferta: 1, siguiendo: false });
    });
  });

  it('424 y 443: si todavía no se había elegido, la oferta vuelve a la opción 1', () => {
    const conLaDos = () => conOferta().siguiente();
    for (const p of [
      conLaDos().menu().confirmar(),
      conLaDos().retirarCable(),
      conLaDos().reiniciar(),
      conLaDos().pausar().ack().volver(),
    ]) {
      p.espero([], '5')
        .ack()
        .espero([opcion(1)]);
    }
  });

  it('453: dos reinicios con el mismo punto: 365, o 461 si había oferta', () => {
    const p = enParte
      .buscar()
      .reiniciar()
      .espero([], '5')
      .ack()
      .espero([invitar('repetir')]);
    p.reiniciar().espero([NO_RESPONDIO]);
    p.repetir().ack();
    acertar(p, 5).reiniciar().espero([], '2');

    const q = conOferta().reiniciar().espero([], '5');
    q.ack().espero([opcion(1)]);
    q.reiniciar().espero([NO_RESPONDIO, opcion(1)]);
  });
});

describe('462: cambiar la orientación al buscar', () => {
  const ORIENTACION: MensajeCajetin = { tipo: 'orientacion', orientacion: 'pizarra' };

  it('con la celda en movimiento, la invitación espera su confirmación', () => {
    const p = enParte.sonido2().confirmar().espera().orientar('pizarra').espero([ORIENTACION]);
    p.ack().espero([invitar('primero')]);
  });

  it('con el punto arriba, repite la invitación sin mover la celda y descarta lo presionado', () => {
    const p = enParte.buscar().presionar('2').orientar('pizarra');
    p.espero([ORIENTACION, invitar('repetir')]);
    p.soltar('2').nada();
    p.pulsar('5');
    expect(p.dicho).toEqual(['aciertoAlBuscar']);
  });

  it('si la celda falló repite la falla; con una oferta, relee la opción', () => {
    const p = enParte.sonido2().confirmar().espera().falla();
    p.orientar('pizarra').espero([ORIENTACION, NO_RESPONDIO]);
    conOferta()
      .siguiente()
      .orientar('pizarra')
      .espero([ORIENTACION, opcion(2)]);
    conOfertaSinPunto()
      .orientar('pizarra')
      .espero([ORIENTACION, NO_RESPONDIO, opcion(1)]);
  });

  it('durante el aviso lo repite, con su espera', () => {
    const p = enParte.buscar().pulsar('5').orientar('pizarra');
    p.espero([ORIENTACION, { tipo: 'aciertoAlBuscar', punto: 5 }], null, true);
  });
});

describe('interrupciones al buscar', () => {
  it('entre un acierto y lo que sigue, sale el punto siguiente', () => {
    const p = enParte.buscar().pulsar('5').retirarCable().espero([], '2');
    p.ack().espero([invitar('otro')]);
    acertar(p, 2, 6, 1, 4).pulsar('3').retirarCable().espero([DESCANSO], '');
  });

  it('antes del primer punto, repite el aviso', () => {
    enParte
      .sonido2()
      .confirmar()
      .reiniciar()
      .espero([{ tipo: 'avisoDeBuscar' }], '', true)
      .espera()
      .espero([], '5');
  });
});

describe('el descanso', () => {
  const EXPLICACION: MensajeCajetin = { tipo: 'explicacionDelDictado', orientacion: 'directa' };

  it('419, 458 y 459: Siguiente no hace nada, Repetir relee y Confirmar sigue', () => {
    const p = enParte.descanso();
    p.siguiente().noHayMas();
    p.repetir().espero([DESCANSO]);
    p.confirmar().espero([EXPLICACION], null, true);
  });

  it('457: un botón o una tecla continúan al presionar, y el grupo se consume entero', () => {
    for (const entrada of ['botones', 'teclado'] as const) {
      const p = enParte.descanso().presionar('4', entrada).espero([EXPLICACION], null, true);
      p.espera().presionar('45', entrada).nada();
      p.soltar('45', entrada).nada();
      p.pulsar('4', entrada);
      expect(p.dicho[0]).toBe('aciertoAlDictar');
    }
  });

  it('457: un botón apoyado desde antes no continúa hasta soltarlo y pulsar otra vez', () => {
    const p = enParte.buscar();
    acertar(p, 5, 2, 6, 1, 4).pulsar('3').presionar('1').espera().espero([DESCANSO], '');
    p.presionar('12').nada();
    p.soltar('12').nada();
    p.presionar('1').espero([EXPLICACION], null, true);
  });

  it('464: un chord sin press también continúa, una vez, salvo si hay protección', () => {
    const p = enParte.descanso();
    p.soltar('1', 'botones', true).nada();
    p.soltar('1').espero([EXPLICACION], null, true);
    p.soltar('1').nada();
  });

  it('459: la orientación y el cable repiten el aviso y no continúan', () => {
    const p = enParte.descanso();
    p.orientar('pizarra').espero([{ tipo: 'orientacion', orientacion: 'pizarra' }, DESCANSO]);
    p.retirarCable().espero([DESCANSO], '');
    // La orden de la reconexión sigue en camino: no se manda otra (408 y 462).
    p.menu().confirmar().espero([DESCANSO]);
    p.menu().falla().nada().confirmar().espero([DESCANSO], '');
    p.ack().nada().menu().confirmar().espero([DESCANSO]);
  });
});
