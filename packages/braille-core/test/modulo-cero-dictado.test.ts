// RF-44: dictado de puntos, vueltas, aprobación y final. Los números son los de los casos aprobados de F8
// (sitio). Los puntos se dictan en el orden 4, 1, 3, 6, 2, 5.
import { describe, expect, it } from 'vitest';
import {
  instruccionDelPaso,
  mascaraDesdeCadena as m,
  seOyo,
  siRozaLosBotones,
  type MensajeCajetin,
  type Punto,
} from '../src';
import {
  DICTADO,
  PracticaCajetin,
  dejar,
  dictarBien,
  dictarMal,
  enParte,
  veces,
} from './practica-cajetin';

const dictar = (punto: Punto): MensajeCajetin => ({ tipo: 'dictar', punto });
const acierto = (punto: Punto): MensajeCajetin => ({ tipo: 'aciertoAlDictar', punto });
const error = (recibida: string, punto: Punto): MensajeCajetin => ({
  tipo: 'errorAlDictar',
  recibida: m(recibida),
  punto,
});
const comparar = (punto: Punto, enEspejo = false): MensajeCajetin => ({
  tipo: 'comparar',
  punto,
  enEspejo,
});
const noPudoMostrar = (punto: Punto): MensajeCajetin => ({ tipo: 'noPudoMostrar', punto });
const dejado = (punto: Punto): MensajeCajetin => ({ tipo: 'dejadoAlDictar', punto });
const opcion = (
  n: 1 | 2,
  oferta: 'dictado' | 'repasar' | 'otraVuelta' | 'practicar' | 'menu' = 'dictado',
): MensajeCajetin => ({ tipo: 'opcion', oferta, opcion: n });
const faltan = (...puntos: Punto[]): MensajeCajetin => ({ tipo: 'faltan', puntos });
const porRepasar = (...puntos: Punto[]): MensajeCajetin => ({ tipo: 'porRepasar', puntos });
const terminado = (...puntos: Punto[]): MensajeCajetin => ({ tipo: 'terminado', faltan: puntos });
const NO_BAJO: MensajeCajetin = { tipo: 'noBajo', puedeResponder: true };
const APROBADO: MensajeCajetin = { tipo: 'aprobado' };
const YA_APROBADO: MensajeCajetin = { tipo: 'yaAprobado' };
const REPASO_TERMINADO: MensajeCajetin = { tipo: 'repasoTerminado' };
const IR_AL_1: MensajeCajetin = { tipo: 'irAlModulo1' };
const PAUSA: MensajeCajetin = { tipo: 'pausa' };
const EXPLICACION: MensajeCajetin = { tipo: 'explicacionDelDictado', orientacion: 'directa' };

/** Tercer error seguido, con el punto 4 levantado y la oferta puesta. */
const conOferta = () => {
  const p = enParte.dictado();
  veces(2, () => dictarMal(p));
  return p.pulsar('456').ack();
};
/** Aprobó con un error en el 4 y otro en el 3. */
const aprobadoConFallados = () => {
  const p = dictarBien(dictarMal(enParte.dictado()), 4, 1);
  return dictarBien(dictarMal(p), 3, 6, 2, 5);
};
/** Terminó la segunda vuelta y falta el 4. */
const faltaUno = () => dejar(dictarBien(dejar(enParte.dictado()), 1, 3, 6, 2, 5));

describe('la primera consigna', () => {
  it('sale cuando pasó la espera y la celda bajó, en cualquier orden', () => {
    const p = enParte.descanso().confirmar();
    p.pulsar('4').nada();
    p.siguiente().nada();
    p.confirmar().nada();
    p.repetir().espero([EXPLICACION], null, true);
    p.espera().espero([dictar(4)]);
    p.espera().nada();

    const q = enParte.buscar();
    for (const punto of [5, 2, 6, 1, 4]) q.pulsar(String(punto)).espera().ack();
    q.pulsar('3').espera().confirmar().espero([EXPLICACION], null, true);
    q.espera().nada();
    q.repetir().nada();
    q.ack().espero([dictar(4)]);
  });

  it('si la celda no confirmó que bajó, lo dice con la consigna y una sola vez', () => {
    const p = enParte.buscar();
    for (const punto of [5, 2, 6, 1, 4]) p.pulsar(String(punto)).espera().ack();
    p.pulsar('3').espera().falla().nada();
    p.confirmar()
      .espera()
      .espero([NO_BAJO, dictar(4)]);
    p.repetir().espero([dictar(4)]);
    p.pulsar('4').espero([acierto(4), dictar(1)]);
  });
});

describe('responder', () => {
  it('370: el acierto trae el punto siguiente y la celda no se mueve', () => {
    const p = enParte
      .dictado()
      .pulsar('4')
      .espero([acierto(4), dictar(1)]);
    expect(p.paso.acierto).toBe(4);
    p.repetir().espero([dictar(1)]);
    expect(p.paso.acierto).toBeNull();
    p.siguiente().noHayMas();
    p.confirmar().noHayMas();
  });

  it('372: tras un error levanta el pedido, invita con el ack y el primer botón solo baja', () => {
    const p = enParte
      .dictado()
      .pulsar('25')
      .espero([error('25', 4)], '4');
    p.pulsar('4').nada();
    for (const accion of ['siguiente', 'confirmar', 'repetir'] as const) p.accion(accion).nada();
    p.ack().espero([comparar(4)]);
    p.siguiente().noHayMas();
    p.confirmar().noHayMas();
    p.repetir()
      .espero([], '4')
      .ack()
      .espero([comparar(4)]);
    p.presionar('4', 'botones', true).soltar('4').nada();
    p.presionar('1').espero([], '');
    p.ack().espero([dictar(4)]);
    // El grupo se consume entero, aunque la celda ya haya bajado.
    p.presionar('14').soltar('14').nada();
    p.pulsar('4').espero([acierto(4), dictar(1)]);
  });

  it('464: un chord sin press baja la celda una sola vez y no es una respuesta', () => {
    const p = enParte.dictado().pulsar('1').ack().soltar('4').espero([], '');
    p.soltar('4').nada();
    p.ack().espero([dictar(4)]);
    p.soltar('4').espero([acierto(4), dictar(1)]);
  });

  it('la celda no baja o no muestra el punto: se avisa y se puede seguir', () => {
    const p = enParte
      .dictado()
      .pulsar('1')
      .falla()
      .espero([noPudoMostrar(4)]);
    p.repetir()
      .espero([], '4')
      .falla()
      .espero([noPudoMostrar(4)]);
    p.presionar('4').espero([], '').soltar('4').nada();
    p.falla().espero([NO_BAJO, dictar(4)]);
    p.pulsar('4').espero([acierto(4), dictar(1)]);
  });

  it('la frase del espejo es solo para los botones en pizarra', () => {
    enParte
      .dictado('pizarra')
      .pulsar('1')
      .ack()
      .espero([comparar(4, true)]);
    enParte
      .dictado('pizarra')
      .pulsar('1', 'teclado')
      .ack()
      .espero([comparar(4)]);
    enParte
      .dictado('directa')
      .pulsar('1')
      .ack()
      .espero([comparar(4)]);
  });

  it('410, 446 y 463: la unión, el teclado sin espejo y la última entrada', () => {
    const p = enParte.dictado('pizarra').presionar('12').presionar('2').presionar('23');
    p.soltar('23').espero([error('123', 4)], '4');
    const q = enParte
      .dictado('pizarra')
      .presionar('1')
      .presionar('4', 'teclado')
      .soltar('1')
      .nada();
    q.soltar('4', 'teclado').espero([acierto(4), dictar(1)]);
  });

  it('408 y 442: Repetir, Siguiente y Confirmar conservan lo marcado; Menú lo descarta', () => {
    const p = enParte.dictado().presionar('4');
    p.repetir().espero([dictar(4)]);
    p.siguiente().confirmar().noHayMas();
    p.soltar('4').espero([acierto(4), dictar(1)]);
    p.presionar('1').menu().soltar('1').nada();
    p.confirmar()
      .espero([], '')
      .ack()
      .espero([dictar(1)]);
  });
});

describe('tres errores en el dictado', () => {
  it('378, 421 y 434: la oferta se abre al invitar a comparar', () => {
    const p = enParte.dictado();
    veces(2, () => dictarMal(p));
    p.pulsar('1').espero([error('1', 4)], '4');
    p.siguiente().nada();
    p.ack().espero([comparar(4), opcion(1)]);
    p.siguiente().espero([opcion(2)]);
    p.repetir().espero([opcion(2)]);
    p.siguiente().espero([opcion(1)]);
  });

  it('435 y 445: seguir baja la celda y la cuenta empieza de nuevo', () => {
    for (const seguir of ['confirmar', 'boton'] as const) {
      const p = conOferta();
      if (seguir === 'confirmar') p.confirmar();
      else p.presionar('4');
      p.espero([], '')
        .soltar('4')
        .ack()
        .espero([dictar(4)]);
      veces(2, () =>
        p
          .pulsar('1')
          .ack()
          .espero([comparar(4)])
          .pulsar('1')
          .ack(),
      );
      p.pulsar('1')
        .ack()
        .espero([comparar(4), opcion(1)]);
    }
  });

  it('378 y 436: dejarlo baja la celda y, cuando se resuelve, sigue otro punto', () => {
    const p = conOferta()
      .siguiente()
      .confirmar()
      .espero([dejado(4)], '');
    p.siguiente().nada();
    p.ack().espero([dictar(1)]);
    expect(p.estado).toMatchObject({ porRepasar: [4], acertados: [] });
    // La oferta no sigue puesta: Confirmar no deja también este.
    for (const accion of ['siguiente', 'confirmar'] as const) {
      p.accion(accion).espero([{ tipo: 'noHayMas' }]);
    }
    conOferta()
      .siguiente()
      .confirmar()
      .falla()
      .espero([NO_BAJO, dictar(1)]);
  });

  it('460: con dos reinicios la oferta no se pierde ni se insiste', () => {
    const p = enParte.dictado();
    veces(2, () => dictarMal(p));
    p.pulsar('1').reiniciar().espero([], '4').reiniciar();
    p.espero([noPudoMostrar(4), opcion(1)]);
    p.siguiente().espero([opcion(2)]);
    p.repetir().espero([opcion(2)]);
    p.siguiente()
      .confirmar()
      .espero([], '')
      .ack()
      .espero([dictar(4)]);
  });

  it.each([
    ['375: con una falla', (p: PracticaCajetin) => p.falla()],
    ['460: con dos reinicios', (p: PracticaCajetin) => p.reiniciar().reiniciar()],
  ])('%s, un botón de puntos solo baja la celda', (_, fallar) => {
    const p = enParte.dictado();
    veces(2, () => dictarMal(p));
    fallar(p.pulsar('1')).espero([noPudoMostrar(4), opcion(1)]);
    p.presionar('4').espero([], '');
    p.soltar('4').nada();
    p.ack().espero([dictar(4)]);
  });

  it('464: con la oferta puesta, un chord sin press solo baja la celda, una vez', () => {
    const p = conOferta().soltar('4').espero([], '');
    p.soltar('4').nada();
    p.ack().espero([dictar(4)]);
    // Vale como seguir intentando: la cuenta empezó de nuevo.
    p.pulsar('1')
      .ack()
      .espero([comparar(4)]);
  });
});

describe('369 y 374: cada falla al bajar se avisa una sola vez', () => {
  /** Falla el 4 y la celda no confirma que bajó. */
  const sinBajar = () =>
    enParte
      .dictado()
      .pulsar('1')
      .ack()
      .pulsar('1')
      .falla()
      .espero([NO_BAJO, dictar(4)]);
  /** Deja el punto y la celda no confirma que bajó. */
  const dejarSinBajar = (p: PracticaCajetin) => {
    veces(2, () => dictarMal(p));
    return p.pulsar('456').ack().siguiente().confirmar().falla();
  };

  it('si ya se avisó, el repaso no lo repite', () => {
    const p = dictarBien(sinBajar(), ...DICTADO);
    p.confirmar().espero([dictar(4)]);
    // Otra orden que falla se avisa otra vez.
    p.pulsar('1')
      .ack()
      .pulsar('1')
      .falla()
      .espero([NO_BAJO, dictar(4)]);
  });

  it('si ya se avisó, tampoco lo repiten otra vuelta ni el repaso que le sigue', () => {
    const p = dictarBien(dejar(enParte.dictado()), 1, 3, 6, 2, 5);
    dejarSinBajar(p).espero([NO_BAJO, faltan(4), opcion(1, 'otraVuelta')]);
    p.confirmar().espero([dictar(4)]);
    p.pulsar('4').espero([acierto(4), APROBADO, porRepasar(4), opcion(1, 'repasar')]);
    p.confirmar().espero([dictar(4)]);
  });

  it('si falló mientras se oía la oferta, se avisa con la consigna, una vez', () => {
    const p = aprobadoConFallados().menu().ack().volver().falla().nada();
    p.confirmar().espero([NO_BAJO, dictar(4)]);
    p.pulsar('4').pulsar('1').ack().pulsar('1').ack();
    p.pulsar('3').espero([acierto(3), REPASO_TERMINADO, IR_AL_1]);
  });
});

describe('Menú y seguir con la orden en camino (408, 424 y 462)', () => {
  it('al mostrar el punto para comparar no manda otra', () => {
    const p = enParte.dictado().pulsar('1').menu().confirmar().nada();
    p.ack().espero([comparar(4)]);
    const q = enParte.dictado().pulsar('1').menu().confirmar().nada();
    q.falla().espero([noPudoMostrar(4)]);
  });

  it('al bajar para dictar otra vez, tampoco', () => {
    const bajando = () => enParte.dictado().pulsar('1').ack().pulsar('1').menu().confirmar().nada();
    bajando()
      .ack()
      .espero([dictar(4)]);
    bajando()
      .falla()
      .espero([NO_BAJO, dictar(4)]);
  });

  it('456 y 459: ni al bajar en el descanso o en la explicación, que se repiten de una vez', () => {
    const p = enParte.buscar();
    for (const punto of [5, 2, 6, 1, 4]) p.pulsar(String(punto)).espera().ack();
    p.pulsar('3').espera().menu().confirmar();
    p.espero([{ tipo: 'descanso' }]);
    p.confirmar().menu().confirmar().espero([EXPLICACION], null, true);
    p.espera()
      .nada()
      .ack()
      .espero([dictar(4)]);
  });
});

describe('las vueltas', () => {
  it('379: con pendientes, la segunda vuelta empieza sola y solo con ellos', () => {
    const p = dejar(enParte.dictado()).pulsar('1');
    dejar(p);
    dictarBien(p, 6, 2).pulsar('5');
    // Se nombran del 1 al 6 y se dictan en el orden de la vuelta.
    p.espero([acierto(5), faltan(3, 4), dictar(4)]);
    p.pulsar('4').espero([acierto(4), dictar(3)]);
    p.pulsar('3').espero([acierto(3), APROBADO, porRepasar(3, 4), opcion(1, 'repasar')]);
  });

  it('377: acertar después de fallar cuenta para aprobar y queda por repasar', () => {
    const p = dictarMal(enParte.dictado());
    expect(p.estado).toMatchObject({ acertados: [], porRepasar: [4] });
    p.pulsar('4');
    expect(p.paso.acierto).toBe(4);
    expect(p.estado).toMatchObject({ acertados: [4], porRepasar: [4] });
  });

  it('361: mantener presionado no tiene un significado especial', () => {
    const p = enParte.dictado();
    veces(3, () => p.presionar('1').nada());
    p.soltar('1')
      .espero([error('1', 4)], '4')
      .ack();
    p.presionar('4').espero([], '');
    veces(3, () => p.presionar('4').nada());
    p.ack().espero([dictar(4)]);
    veces(3, () => p.presionar('4').nada());
    p.soltar('4').nada();
    p.pulsar('4').espero([acierto(4), dictar(1)]);
  });

  it('379: fallar y acertar después no lo deja pendiente', () => {
    const p = dictarBien(dictarMal(enParte.dictado()), 4, 1, 3, 6, 2);
    p.pulsar('5');
    expect(p.dicho).toContain('aprobado');
  });

  it('383: después de la segunda vuelta se ofrece otra, también tras dejar el último', () => {
    const p = faltaUno().espero([faltan(4), opcion(1, 'otraVuelta')]);
    p.siguiente().espero([opcion(2, 'otraVuelta')]);
    p.siguiente()
      .confirmar()
      .espero([dictar(4)]);
    dejar(p).espero([faltan(4), opcion(1, 'otraVuelta')]);
    p.confirmar().pulsar('4');
    p.espero([acierto(4), APROBADO, porRepasar(4), opcion(1, 'repasar')]);
    expect(p.paso.acierto).toBe(4);
  });

  it('440: terminar por ahora dice qué falta y ofrece ir al módulo 1', () => {
    const p = faltaUno()
      .siguiente()
      .confirmar()
      .espero([terminado(4), IR_AL_1]);
    p.repetir().espero([terminado(4), IR_AL_1]);
    p.siguiente().noHayMas();
    p.menu().espero([PAUSA], '');
    p.volver().espero([faltan(4), opcion(1, 'otraVuelta')], '');
  });
});

describe('aprobar', () => {
  it('380: sin fallados, el sexto acierto aprueba y Confirmar va al módulo 1', () => {
    const p = dictarBien(enParte.dictado(), 4, 1, 3, 6, 2);
    p.pulsar('5').espero([acierto(5), APROBADO, IR_AL_1]);
    p.repetir().espero([APROBADO, IR_AL_1]);
    p.siguiente().noHayMas();
    p.pulsar('5').nada();
    p.confirmar().nada();
    expect(p.paso.irAlModulo1).toBe(true);
    p.volver();
    expect(p.dicho).toEqual(['yaAprobado', 'opcion']);
  });

  it('381 y 440: con fallados ofrece repasarlos o terminar', () => {
    const p = aprobadoConFallados();
    p.espero([acierto(5), APROBADO, porRepasar(3, 4), opcion(1, 'repasar')]);
    p.repetir().espero([opcion(1, 'repasar')]);
    p.siguiente().espero([opcion(2, 'repasar')]);
    p.confirmar().espero([terminado(), IR_AL_1]);
    p.confirmar();
    expect(p.paso.irAlModulo1).toBe(true);
  });

  it('440: el repaso dicta solo esos puntos y termina', () => {
    const p = aprobadoConFallados()
      .confirmar()
      .espero([dictar(4)]);
    p.pulsar('4').espero([acierto(4), dictar(3)]);
    p.pulsar('3').espero([acierto(3), REPASO_TERMINADO, IR_AL_1]);
    p.repetir().espero([REPASO_TERMINADO, IR_AL_1]);
  });

  it('382: fallar o dejar en el repaso no quita la aprobación; vuelve la oferta', () => {
    const p = dejar(aprobadoConFallados().confirmar());
    p.pulsar('3').espero([acierto(3), porRepasar(4), opcion(1, 'repasar')]);
    expect(p.estado.acertados).toHaveLength(6);
  });

  it('437 y 438: al volver sigue aprobado, con lo que falta repasar', () => {
    const p = aprobadoConFallados().confirmar().pulsar('4').menu().siguiente().confirmar();
    p.espero([PAUSA], '');
    p.volver().espero([YA_APROBADO, porRepasar(3), opcion(1, 'repasar')], '');
    p.ack()
      .confirmar()
      .espero([dictar(3)]);
  });

  it('374 y 437: al volver, la consigna del repaso espera a que la celda baje', () => {
    const p = aprobadoConFallados().menu().ack().volver();
    p.confirmar().nada();
    p.pulsar('4').nada();
    p.ack().espero([dictar(4)]);
    const q = aprobadoConFallados().menu().ack().volver().confirmar();
    q.falla().espero([NO_BAJO, dictar(4)]);
  });

  it('437: sin nada por repasar, practicar desde el principio o ir al módulo 1', () => {
    const p = enParte.aprobado().menu().volver();
    p.espero([YA_APROBADO, opcion(1, 'practicar')], '');
    p.siguiente().confirmar();
    expect(p.paso.irAlModulo1).toBe(true);
    p.volver()
      .confirmar()
      .espero([{ tipo: 'entrada' }]);
  });

  it('437: practicar otra vez dicta los seis, y fallar no quita la aprobación', () => {
    const p = enParte.aprobado().menu().volver().confirmar();
    p.confirmar().ack().siguiente().siguiente().ack();
    veces(5, () => p.siguiente().ack());
    p.confirmar().ack().confirmar().confirmar().siguiente().confirmar().espera().ack();
    for (const punto of [5, 2, 6, 1, 4, 3]) p.pulsar(String(punto)).espera().ack();
    p.confirmar()
      .espera()
      .espero([dictar(4)]);
    dictarMal(p);
    dictarBien(p, 4, 1, 3, 6, 2);
    p.pulsar('5').espero([acierto(5), porRepasar(4), opcion(1, 'repasar')]);
    expect(p.estado.acertados).toHaveLength(6);
  });

  it('415 y 346: el dictado no repite el orden con el que se buscó, aunque se haya corregido', () => {
    const p = new PracticaCajetin('directa', {
      buscar: [1, 2, 3, 4, 5, 6],
      dictado: [2, 3, 4, 5, 6, 1],
    });
    p.confirmar().ack().siguiente().siguiente().ack();
    veces(5, () => p.siguiente().ack());
    p.confirmar().ack().confirmar().confirmar().siguiente().confirmar().espera().ack();
    for (const punto of [2, 3, 4, 5, 6, 1]) {
      p.pulsar(String(punto));
      expect(p.dicho).toEqual(['aciertoAlBuscar']);
      p.espera().ack();
    }
    p.confirmar()
      .espera()
      .espero([dictar(3)]);
    dictarBien(p, 3, 4, 5, 6, 1).espero([acierto(1), dictar(2)]);
  });

  it('415: el orden del dictado se corrige si no sirve', () => {
    const p = enParte.descanso();
    p.paso = {
      ...p.paso,
      estado: { ...p.estado, ordenes: { buscar: DICTADO, dictado: DICTADO } },
    };
    p.confirmar()
      .espera()
      .espero([dictar(1)]);
  });
});

describe('interrupciones en el dictado', () => {
  it('antes de responder, asegura que la celda baje y repite el punto', () => {
    const p = enParte.dictado().presionar('4').retirarCable().espero([], '');
    p.soltar('4').nada();
    p.ack().espero([dictar(4)]);
    p.retirarCable()
      .falla()
      .espero([NO_BAJO, dictar(4)]);
  });

  it('durante la explicación, la repite con su espera', () => {
    const p = enParte.descanso().confirmar().reiniciar().espero([EXPLICACION], '', true);
    p.ack().nada();
    p.espera().espero([dictar(4)]);
  });

  it('453: al comparar lo levanta una vez más; al segundo reinicio repite la consigna', () => {
    const p = enParte.dictado().pulsar('1').reiniciar().espero([], '4');
    p.ack().espero([comparar(4)]);
    p.reiniciar()
      .espero([], '')
      .ack()
      .espero([dictar(4)]);
    // Otro error es otra comparación.
    p.pulsar('1').reiniciar().espero([], '4');
  });

  it('453: retirar el cable no cuenta, y la oferta vuelve a la opción 1', () => {
    const p = conOferta().siguiente();
    veces(3, () =>
      p
        .retirarCable()
        .espero([], '4')
        .ack()
        .espero([comparar(4), opcion(1)]),
    );
  });

  it('317, 434 y 462: elegir el módulo con una oferta del final relee la opción puesta', () => {
    const casos = [
      ['repasar', aprobadoConFallados()],
      ['otraVuelta', faltaUno()],
      ['practicar', enParte.aprobado().menu().volver().ack()],
    ] as const;
    for (const [oferta, p] of casos) {
      p.siguiente()
        .volver()
        .espero([opcion(2, oferta)]);
      p.repetir().espero([opcion(2, oferta)]);
      // Tras la reconexión y la pausa, otra vez la primera (443).
      p.retirarCable();
      expect(p.paso.dice.at(-1)).toEqual(opcion(1, oferta));
      p.siguiente().menu().volver();
      expect(p.paso.dice.at(-1)).toEqual(opcion(1, oferta));
    }
  });

  it('las ofertas del final vuelven en la opción 1 y con la celda abajo', () => {
    const p = aprobadoConFallados().siguiente().retirarCable();
    p.espero([APROBADO, porRepasar(3, 4), opcion(1, 'repasar')], '');
    const q = faltaUno().siguiente().reiniciar();
    q.espero([faltan(4), opcion(1, 'otraVuelta')], '');
  });
});

describe('462: cambiar la orientación en el dictado', () => {
  const ORIENTACION: MensajeCajetin = { tipo: 'orientacion', orientacion: 'pizarra' };

  it('con la celda en movimiento espera; comparando, repite la invitación nueva', () => {
    const p = enParte.dictado().pulsar('1').orientar('pizarra').espero([ORIENTACION]);
    p.ack().espero([comparar(4, true)]);
    p.orientar('directa');
    p.espero([{ tipo: 'orientacion', orientacion: 'directa' }, comparar(4)]);
    p.pulsar('1')
      .orientar('pizarra')
      .espero([ORIENTACION])
      .ack()
      .espero([dictar(4)]);
  });

  it('si la celda falló repite la falla; antes de responder, la consigna', () => {
    const p = enParte.dictado().pulsar('1').falla().orientar('pizarra');
    p.espero([ORIENTACION, noPudoMostrar(4)]);
    conOferta()
      .orientar('pizarra')
      .espero([ORIENTACION, opcion(1)]);
    enParte
      .dictado()
      .orientar('pizarra')
      .espero([ORIENTACION, dictar(4)]);
    enParte
      .descanso()
      .confirmar()
      .orientar('pizarra')
      .espero([ORIENTACION, { tipo: 'explicacionDelDictado', orientacion: 'pizarra' }], null, true);
  });
});

describe('lo que no se alcanzó a oír se dice otra vez completo', () => {
  /** Lo que se arma con el estado, como si otro mensaje hubiera quitado el del paso. */
  const falta = (p: PracticaCajetin) => instruccionDelPaso(p.estado);
  const orientacion: MensajeCajetin = { tipo: 'orientacion', orientacion: 'pizarra' };
  /** Terminó la primera vuelta y queda el 4. T26 no se oyó. */
  const segundaVueltaSinOir = () => {
    const p = dictarBien(dejar(enParte.dictado()), 1, 3, 6, 2).sinOir().pulsar('5');
    return p.espero([acierto(5), faltan(4), dictar(4)]);
  };

  it('tercer error: invita a comparar con la oferta hasta que se oye; después solo relee la opción', () => {
    const p = enParte.dictado('pizarra');
    veces(2, () => dictarMal(p));
    p.pulsar('456').sinOir().ack();
    expect(falta(p)).toEqual([comparar(4, true), opcion(1)]);
    // Oír el resultado o la explicación de un ajuste no cuenta como haberla oído.
    for (const otro of [error('456', 4), orientacion, opcion(1, 'menu')]) {
      p.paso = { ...p.paso, estado: seOyo(p.estado, [otro]) };
      expect(falta(p)).toEqual([comparar(4, true), opcion(1)]);
    }
    p.orientar('directa');
    expect(p.paso.dice.slice(1)).toEqual([comparar(4), opcion(1)]);
    p.oir();
    expect(falta(p)).toEqual([opcion(1)]);
  });

  it('460: si la celda no lo mostró, se dice una vez con la oferta; repetir y volver a ella, no', () => {
    const p = enParte.dictado();
    veces(2, () => dictarMal(p));
    p.pulsar('1').sinOir().falla();
    expect(falta(p)).toEqual([noPudoMostrar(4), opcion(1)]);
    p.oir()
      .repetir()
      .espero([opcion(1)]);
    p.siguiente()
      .siguiente()
      .repetir()
      .espero([opcion(1)]);
  });

  it.each<[string, (p: PracticaCajetin) => unknown]>([
    ['Menú y seguir', (p) => p.menu().confirmar().ack()],
    ['otro módulo', (p) => p.pausar().ack().volver().ack()],
    ['el cable', (p) => p.retirarCable().ack()],
    ['dos reinicios', (p) => p.reiniciar().reiniciar().ack()],
    ['Repetir', (p) => p.repetir()],
  ])('379: T26 sigue pendiente después de %s', (_, interrumpir) => {
    const p = segundaVueltaSinOir();
    interrumpir(p);
    p.espero([faltan(4), dictar(4)]);
    interrumpir(p);
    p.espero([faltan(4), dictar(4)]);
    p.oir();
    interrumpir(p);
    p.espero([dictar(4)]);
  });

  it('379 y 436: oír solo que el punto queda para después no cuenta como haber oído T26', () => {
    // La celda puede confirmar antes de que salga T17: el estado ya es el de la segunda vuelta.
    const { estado } = segundaVueltaSinOir();
    for (const otro of [dejado(5), acierto(5), dictar(4)]) {
      expect(instruccionDelPaso(seOyo(estado, [otro]))).toEqual([faltan(4), dictar(4)]);
    }
  });

  it('379 y 462: otra orientación tampoco la quita, ni lo que se oiga con Menú o en pausa', () => {
    const p = segundaVueltaSinOir().orientar('pizarra');
    p.espero([orientacion, faltan(4), dictar(4)]);
    p.menu().oir().sinOir().confirmar().ack();
    p.espero([faltan(4), dictar(4)]);
    const conMenu = p.menu().estado;
    expect(seOyo(conMenu, [faltan(4), dictar(4)])).toBe(conMenu);
  });

  it('374: que la celda no bajó se repite hasta que se oye, y otra orden lo invalida', () => {
    const sinBajar = () =>
      enParte
        .dictado()
        .pulsar('1')
        .ack()
        .pulsar('1')
        .sinOir()
        .falla()
        .espero([NO_BAJO, dictar(4)]);
    const p = sinBajar();
    p.repetir().espero([NO_BAJO, dictar(4)]);
    p.menu()
      .confirmar()
      .ack()
      .espero([dictar(4)]);
    const q = sinBajar().oir();
    expect(falta(q)).toEqual([dictar(4)]);
    // Lo que falló fue levantar el punto: no es lo mismo.
    const r = enParte.dictado().pulsar('1').falla();
    expect(falta(r)).toEqual([noPudoMostrar(4)]);
    expect(r.estado.celda.fallaAvisada).toBe(false);
  });

  it('380, 381 y 383: los finales dicen todo hasta que se oyen', () => {
    const aprobado = dictarBien(enParte.dictado(), 4, 1, 3, 6, 2).sinOir().pulsar('5');
    expect(falta(aprobado)).toEqual([APROBADO, IR_AL_1]);
    const conFallados = dictarBien(dictarMal(enParte.dictado()), 4, 1, 3, 6, 2);
    conFallados.sinOir().pulsar('5');
    const t25 = [APROBADO, porRepasar(4), opcion(1, 'repasar')];
    expect(falta(conFallados)).toEqual(t25);
    conFallados.repetir().espero(t25);
    conFallados.oir();
    expect(falta(conFallados)).toEqual([opcion(1, 'repasar')]);

    const pendiente = dictarBien(dejar(enParte.dictado()), 1, 3, 6, 2, 5);
    veces(2, () => dictarMal(pendiente));
    pendiente.pulsar('456').ack().siguiente().confirmar().sinOir().ack();
    expect(falta(pendiente)).toEqual([faltan(4), opcion(1, 'otraVuelta')]);
  });

  it('437: volver ya aprobado dice que lo está hasta que se oye', () => {
    const p = enParte.aprobado().pausar().ack().sinOir().volver();
    expect(falta(p)).toEqual([YA_APROBADO, opcion(1, 'practicar')]);
    p.oir()
      .ack()
      .repetir()
      .espero([opcion(1, 'practicar')]);
  });

  it('382: al dejar el último del repaso vuelve la oferta, y que no bajó se dice con ella', () => {
    const enElUltimo = () => {
      const p = aprobadoConFallados().confirmar().pulsar('4');
      veces(2, () => dictarMal(p));
      return p
        .pulsar('456')
        .ack()
        .siguiente()
        .confirmar()
        .espero([dejado(3)], '')
        .sinOir();
    };
    const oferta = [porRepasar(3), opcion(1, 'repasar')];
    const p = enElUltimo().ack().espero(oferta);
    expect(falta(p)).toEqual(oferta);
    const q = enElUltimo()
      .falla()
      .espero([NO_BAJO, ...oferta]);
    expect(falta(q)).toEqual([NO_BAJO, ...oferta]);
    q.oir();
    expect(falta(q)).toEqual([opcion(1, 'repasar')]);
    // Otra orden, al volver, invalida la falla anterior.
    const r = enElUltimo().falla().pausar().volver();
    r.espero([YA_APROBADO, ...oferta], '');
  });
});

describe('439: los botones de puntos en el final', () => {
  it('releen la opción puesta o, sin oferta, cómo ir al módulo 1', () => {
    expect(siRozaLosBotones(aprobadoConFallados().siguiente().estado)).toEqual(
      opcion(2, 'repasar'),
    );
    expect(siRozaLosBotones(faltaUno().estado)).toEqual(opcion(1, 'otraVuelta'));
    expect(siRozaLosBotones(enParte.aprobado().estado)).toEqual(IR_AL_1);
    expect(siRozaLosBotones(faltaUno().siguiente().confirmar().estado)).toEqual(IR_AL_1);
    expect(siRozaLosBotones(enParte.aprobado().menu().estado)).toBeNull();
    expect(siRozaLosBotones(enParte.dictado().estado)).toBeNull();
  });
});

describe('441: la bajada que falla al volver ya aprobado', () => {
  const NO_BAJO_SOLO: MensajeCajetin = { tipo: 'noBajo', puedeResponder: false };
  const volviendo = () => enParte.aprobado().pausar().ack().volver();

  it('al practicar desde el principio se dice después de la entrada, una vez', () => {
    const p = volviendo().falla().nada();
    p.confirmar().espero([{ tipo: 'entrada' }, NO_BAJO_SOLO]);
    p.repetir().espero([{ tipo: 'entrada' }]);
    volviendo()
      .confirmar()
      .espero([{ tipo: 'entrada' }])
      .falla()
      .espero([NO_BAJO_SOLO]);
    volviendo()
      .ack()
      .confirmar()
      .espero([{ tipo: 'entrada' }]);
  });

  it('al ir al módulo 1 queda anotado que nadie la avisó', () => {
    const p = volviendo().falla().siguiente().confirmar();
    expect(p.paso.irAlModulo1).toBe(true);
    expect(p.estado.celda).toMatchObject({ puntos: 0, estado: 'fallida', fallaAvisada: false });
  });
});
