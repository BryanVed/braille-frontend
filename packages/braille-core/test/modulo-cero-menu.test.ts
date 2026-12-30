// RF-44: Menú, la pausa y volver al módulo. La regla es la de la matriz de acciones de F8 (sección 13); los
// casos 422 a 426 se prueban con la pantalla en otro PR.
import { describe, expect, it } from 'vitest';
import { espejo, type MensajeCajetin } from '../src';
import { enParte, PracticaCajetin } from './practica-cajetin';

const opcion = (n: 1 | 2): MensajeCajetin => ({ tipo: 'opcion', oferta: 'menu', opcion: n });
const PAUSA: MensajeCajetin = { tipo: 'pausa' };

describe('Menú', () => {
  it('en la entrada y en el final sale sin preguntar', () => {
    const p = new PracticaCajetin().menu().espero([PAUSA], '');
    p.volver().espero([{ tipo: 'entrada' }], '');
    enParte.aprobado().menu().espero([PAUSA], '');
  });

  it.each([
    'seis',
    'punto1',
    'forma1',
    'explicacion',
    'prueba',
    'sonido1',
    'buscar',
    'descanso',
    'dictado',
  ] as const)('en %s pregunta, y seguir vuelve a lo mismo', (parte) => {
    const p = enParte[parte]();
    const { momento } = p.estado;
    p.menu().espero([opcion(1)]);
    p.siguiente().espero([opcion(2)]);
    p.repetir().espero([opcion(2)]);
    p.menu().noHayMas();
    p.pulsar('5').nada();
    p.siguiente().espero([opcion(1)]);
    p.confirmar();
    expect(p.estado.momento.tipo).toBe(momento.tipo);
    if (p.paso.celda !== null) p.ack();
    expect(p.estado.menu).toBeNull();
  });

  it('422: la celda que se movía termina sin publicar nada; al seguir se rehace el paso', () => {
    const p = new PracticaCajetin().confirmar().menu();
    p.ack().nada();
    p.confirmar().espero([], '123456');
    p.ack().espero([{ tipo: 'preguntar', puntos: 63 }]);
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
