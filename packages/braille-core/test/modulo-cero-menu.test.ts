// RF-44: Menú, la pausa y volver al módulo. La regla es la de la matriz de acciones de F8 (sección 13); los
// casos 422 a 426 se prueban con la pantalla en otro PR.
import { describe, expect, it } from 'vitest';
import { espejo, mascaraDesdeCadena as m, type MensajeCajetin } from '../src';
import {
  BUSCAR,
  DICTADO,
  dictarBien,
  dictarMal,
  enParte,
  PracticaCajetin,
} from './practica-cajetin';

const opcion = (n: 1 | 2): MensajeCajetin => ({ tipo: 'opcion', oferta: 'menu', opcion: n });
const PAUSA: MensajeCajetin = { tipo: 'pausa' };

describe('Menú', () => {
  it('en la entrada y en el final sale sin preguntar', () => {
    const p = new PracticaCajetin().menu().espero([PAUSA], '');
    p.volver().espero([{ tipo: 'entrada' }], '');
    enParte.aprobado().menu().espero([PAUSA], '');
  });

  /** Qué se dice al seguir. Con una celda, se dice con su `ack`; sin ella, de una vez. */
  const AL_SEGUIR: [keyof typeof enParte, string | null, MensajeCajetin, object][] = [
    ['seis', '123456', { tipo: 'preguntar', puntos: 63 }, { tipo: 'conocer', elemento: 0 }],
    [
      'punto1',
      '1',
      { tipo: 'presentar', punto: 1, completo: true },
      { tipo: 'conocer', elemento: 1 },
    ],
    [
      'forma1',
      '123',
      { tipo: 'preguntar', puntos: m('123') },
      { tipo: 'conocer', elemento: 7, descrito: false },
    ],
    ['explicacion', null, { tipo: 'explicacion', orientacion: 'directa' }, { tipo: 'explicacion' }],
    ['prueba', null, { tipo: 'prueba' }, { tipo: 'prueba' }],
    ['sonido1', null, { tipo: 'sonido', cual: 'acierto' }, { tipo: 'sonido', cual: 'acierto' }],
    [
      'buscar',
      '5',
      { tipo: 'buscar', invitacion: 'repetir', punto: null },
      { tipo: 'buscar', fase: 'responder', cola: BUSCAR },
    ],
    ['descanso', null, { tipo: 'descanso' }, { tipo: 'descanso', ultimoBuscado: 3 }],
    [
      'dictado',
      '',
      { tipo: 'dictar', punto: 4 },
      { tipo: 'dictado', fase: 'responder', cola: DICTADO },
    ],
  ];

  it.each(AL_SEGUIR)(
    'en %s pregunta, y seguir vuelve a lo mismo',
    (parte, celda, dice, momento) => {
      const p = enParte[parte]();
      p.menu().espero([opcion(1)]);
      p.siguiente().espero([opcion(2)]);
      p.repetir().espero([opcion(2)]);
      p.menu().noHayMas();
      p.pulsar('5').nada();
      p.siguiente().espero([opcion(1)]);
      p.confirmar();
      if (celda !== null) p.espero([], celda).ack();
      p.espero([dice]);
      expect(p.estado).toMatchObject({ menu: null, momento });
    },
  );

  it('422: la celda que se movía termina sin publicar nada; al seguir se rehace el paso', () => {
    const p = new PracticaCajetin().confirmar().menu();
    p.ack().nada();
    p.confirmar().espero([], '123456');
    p.ack().espero([{ tipo: 'preguntar', puntos: 63 }]);
  });

  it('408, 424 y 462: con la orden todavía en camino, seguir no manda otra', () => {
    const NO_RESPONDIO: MensajeCajetin = { tipo: 'noRespondio' };
    const seis = () => new PracticaCajetin().confirmar().menu().confirmar().nada();
    seis()
      .ack()
      .espero([{ tipo: 'preguntar', puntos: 63 }]);
    seis().falla().espero([NO_RESPONDIO]);
    const buscar = () => enParte.sonido2().confirmar().espera().menu().confirmar().nada();
    buscar()
      .ack()
      .espero([{ tipo: 'buscar', invitacion: 'primero', punto: null }]);
    buscar().falla().espero([NO_RESPONDIO]);
  });

  it('408 y 424: la explicación de los botones se repite de una vez, sin otra orden', () => {
    const EXPLICACION: MensajeCajetin = { tipo: 'explicacion', orientacion: 'directa' };
    const p = enParte.punto6().confirmar().espero([EXPLICACION], '');
    p.menu().confirmar().espero([EXPLICACION]);
    p.menu().falla().confirmar().espero([EXPLICACION], '');
  });

  it('422: la espera que corría no mueve la celda; al seguir se repite entera', () => {
    const p = enParte.buscar().pulsar('5').menu();
    p.espera().nada();
    p.confirmar().espero([{ tipo: 'aciertoAlBuscar', punto: 5 }], null, true);
    p.espera().espero([], '2');
  });
});

describe('en pausa', () => {
  it('solo Repetir contesta, y los botones de puntos no cuentan', () => {
    const p = enParte.buscar().menu().siguiente().confirmar().espero([PAUSA], '');
    p.repetir().espero([PAUSA]);
    for (const accion of ['siguiente', 'confirmar', 'menu'] as const) p.accion(accion).nada();
    p.pulsar('5').nada();
    p.espera().nada();
    p.orientar('pizarra').nada();
    p.falla().espero([{ tipo: 'noBajo', puedeResponder: false }]);
    p.retirarCable().espero([PAUSA], '').ack().nada();
  });

  it('317: volver sigue donde iba, con una orden nueva', () => {
    const p = enParte.buscar().pulsar('2').menu().siguiente().confirmar().ack();
    p.volver().espero([], '5').ack();
    p.espero([{ tipo: 'buscar', invitacion: 'repetir', punto: null }]);
    p.pulsar('2').espero([{ tipo: 'errorAlBuscar', recibida: 2, punto: 5 }]);
  });

  it.each(['botones', 'teclado'] as const)(
    '317 y 405: lo presionado al pausar no cuenta, y la respuesta siguiente sí (%s)',
    (entrada) => {
      const acierto = ['aciertoAlBuscar'];
      const pausado = () => enParte.buscar().presionar('2', entrada).pausar().espero([], '').ack();

      const enPausa = pausado().soltar('2', entrada).nada().volver().ack();
      expect(enPausa.pulsar('5', entrada).dicho).toEqual(acierto);

      const alVolver = pausado().volver().ack().presionar('25', entrada).soltar('25', entrada);
      alVolver.nada();
      expect(alVolver.pulsar('5', entrada).dicho).toEqual(acierto);

      // También lo que se presiona con la pregunta de Menú puesta o ya en pausa.
      const enMenu = enParte.buscar().menu().presionar('2', entrada).confirmar().ack();
      enMenu.soltar('2', entrada).nada();
      expect(enMenu.pulsar('5', entrada).dicho).toEqual(acierto);
      const desdeLaPausa = pausado().soltar('2', entrada).presionar('2', entrada).volver().ack();
      desdeLaPausa.soltar('2', entrada).nada();
      expect(desdeLaPausa.pulsar('5', entrada).dicho).toEqual(acierto);
    },
  );

  it.each(['desconexion', 'reinicio'] as const)(
    '317 y 405: el dispositivo se va en otro módulo (%s) y la primera respuesta al volver cuenta',
    (motivo) => {
      const irse = (p: PracticaCajetin) =>
        motivo === 'reinicio' ? p.reiniciar() : p.retirarCable();

      // El `chord` de lo presionado no llega, y lo que ordena `reconectar` no se manda ni se resuelve.
      const p = irse(enParte.buscar().presionar('2').pausar()).volver().espero([], '5').ack();
      expect(p.pulsar('5').dicho).toEqual(['aciertoAlBuscar']);

      const q = dictarBien(dictarMal(enParte.dictado()), ...DICTADO);
      q.siguiente().confirmar().presionar('2').confirmar();
      expect(q.paso.irAlModulo1).toBe(true);
      irse(q).volver().ack().confirmar();
      expect(q.pulsar('4').dicho[0]).toBe('aciertoAlDictar');
    },
  );

  it('317: elegirlo mientras se practica solo repite dónde va', () => {
    enParte
      .punto1()
      .volver()
      .espero([{ tipo: 'presentar', punto: 1, completo: true }]);
    enParte.punto1().siguiente().volver().nada();
    enParte
      .punto1()
      .siguiente()
      .falla()
      .volver()
      .espero([{ tipo: 'noRespondio' }]);
    enParte
      .punto1()
      .menu()
      .volver()
      .espero([opcion(1)]);
  });
});

it('los botones llegan según el cableado y se traducen una sola vez', () => {
  // En pizarra, el botón cableado como punto 2 marca el punto 5.
  expect(espejo(0b010)).toBe(0b010000);
  const p = enParte.buscar('pizarra').pulsar('5');
  expect(p.dicho).toEqual(['aciertoAlBuscar']);
});
