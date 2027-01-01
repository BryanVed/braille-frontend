// RF-44: los textos de buscar el punto, del descanso, del dictado y del final. Los números son los de los casos aprobados de F8 (sitio).
import { describe, expect, it } from 'vitest';
import {
  mascaraDesdeCadena as m,
  type EstadoCajetin,
  type MensajeCajetin,
  type OpcionDeOferta,
  type Punto,
} from '@braille/core';
import {
  OPCIONES,
  consignaEscrita,
  decirDelCajetin,
  hayArea,
  opcionesEscritas,
  resultadoEscrito,
  resultadoEscritoAlDictar,
  tituloDelCajetin,
  volvioAlCajetin,
} from '../src/narracion/guion-cajetin';

type Celda = EstadoCajetin['celda']['estado'];
type Marcas = ('respuesta' | 'celda')[];

const error = (recibida: string, punto: Punto | null): MensajeCajetin => ({
  tipo: 'errorAlBuscar',
  recibida: m(recibida),
  punto,
});
const opcion = (n: OpcionDeOferta, oferta: 'buscar' | 'menu' = 'buscar'): MensajeCajetin => ({
  tipo: 'opcion',
  oferta,
  opcion: n,
});
const NO_RESPONDIO: MensajeCajetin = { tipo: 'noRespondio' };
const buscar = (
  invitacion: 'primero' | 'otro' | 'vueltaFinal' | 'repetir',
  punto: Punto | null = null,
  cuantos?: number,
): MensajeCajetin => ({
  tipo: 'buscar',
  invitacion,
  punto,
  ...(cuantos !== undefined && { cuantos }),
});

const T16 =
  'Opción 1 de 2: seguir intentando. También puede pulsar un botón de puntos. Siguiente cambia de opción y Confirmar elige.';
const T16_CORTA = 'Opción 1 de 2: seguir intentando. Siguiente cambia de opción y Confirmar elige.';
const T31 =
  '¿Quiere salir del módulo 0? Opción 1 de 2: seguir practicando. Siguiente cambia de opción y Confirmar elige.';
const LO_LEVANTADO = 'El punto levantado es el cinco. Tóquelo y pulse su botón.';
const SI_NO_RESPONDE = 'La celda no respondió. Pulse Repetir para intentarlo otra vez.';

describe('lo que se oye al buscar', () => {
  it.each<[string, MensajeCajetin[], Celda, string, Marcas]>([
    [
      'T10a',
      [{ tipo: 'avisoDeBuscar' }],
      'confirmada',
      'Ahora, buscar el punto. Se le dirá si acertó. La celda se va a mover.',
      [],
    ],
    [
      'T10a sin los sonidos (342)',
      [{ tipo: 'avisoDeBuscar', trasLaPrueba: true }],
      'confirmada',
      'Terminó la prueba. Ahora, buscar el punto. Se le dirá si acertó. La celda se va a mover.',
      [],
    ],
    [
      'T10b',
      [buscar('primero')],
      'confirmada',
      'Toque la celda y pulse el botón de ese punto. Para oírlo otra vez, pulse Repetir.',
      ['celda'],
    ],
    [
      'T12',
      [buscar('otro')],
      'confirmada',
      'Otro punto. Toque la celda y pulse el botón de ese punto.',
      ['celda'],
    ],
    [
      'T15',
      [buscar('vueltaFinal', null, 2)],
      'confirmada',
      'Ahora, otra vez los puntos que costaron: son dos. Toque la celda y pulse el botón de ese punto.',
      ['celda'],
    ],
    [
      'T15 con uno solo',
      [buscar('vueltaFinal', null, 1)],
      'confirmada',
      'Ahora, otra vez el punto que costó. Toque la celda y pulse el botón de ese punto.',
      ['celda'],
    ],
    [
      'P71',
      [buscar('repetir')],
      'confirmada',
      'Toque la celda y pulse el botón de ese punto.',
      ['celda'],
    ],
    ...(['primero', 'otro', 'vueltaFinal', 'repetir'] as const).map(
      (invitacion): [string, MensajeCajetin[], Celda, string, Marcas] => [
        `367, cuando la invitación es «${invitacion}»`,
        [buscar(invitacion, 5, invitacion === 'vueltaFinal' ? 2 : undefined)],
        'confirmada',
        LO_LEVANTADO,
        ['respuesta', 'celda'],
      ],
    ),
    [
      'T11',
      [{ tipo: 'aciertoAlBuscar', punto: 5 }],
      'confirmada',
      'Correcto, es el punto cinco. La celda se va a mover.',
      ['respuesta'],
    ],
    [
      'T17',
      [{ tipo: 'dejado', punto: 5 }],
      'confirmada',
      'El punto cinco queda para después. La celda se va a mover.',
      ['respuesta'],
    ],
    [
      'T41',
      [{ tipo: 'descanso' }],
      'pendiente',
      'Terminó de buscar. Si quiere, descanse las manos. Para seguir, pulse cualquier botón de puntos o Confirmar.',
      [],
    ],
    [
      'T42',
      [error('2', null)],
      'confirmada',
      'Marcó el punto dos. No es ese. Toque otra vez la celda y vuelva a intentarlo.',
      ['celda'],
    ],
    [
      'T43',
      [error('25', null)],
      'confirmada',
      'Marcó los puntos dos y cinco. Pulse un solo botón. Toque otra vez la celda y vuelva a intentarlo.',
      ['celda'],
    ],
    [
      'T13',
      [error('2', 5)],
      'confirmada',
      'Marcó el punto dos. El que está levantado es el cinco. Tóquelo y pulse su botón.',
      ['respuesta', 'celda'],
    ],
    [
      'T14',
      [error('25', 5)],
      'confirmada',
      'Marcó los puntos dos y cinco. El que está levantado es el cinco. Tóquelo y pulse solo su botón.',
      ['respuesta', 'celda'],
    ],
    [
      'T13 y T16',
      [error('2', 5), opcion(1)],
      'confirmada',
      `Marcó el punto dos. El que está levantado es el cinco. ${T16}`,
      ['respuesta', 'celda'],
    ],
    [
      'T14 y T16',
      [error('25', 5), opcion(1)],
      'confirmada',
      `Marcó los puntos dos y cinco. El que está levantado es el cinco. ${T16}`,
      ['respuesta', 'celda'],
    ],
    ['T16', [opcion(1)], 'confirmada', T16, []],
    ['T16 si la celda no levantó el punto', [opcion(1)], 'fallida', T16, []],
    ['T16 con la celda en movimiento (P73)', [opcion(1)], 'pendiente', T16_CORTA, []],
    ['la opción 2', [opcion(2)], 'pendiente', 'Opción 2 de 2: dejar este punto para después.', []],
    ['T31', [opcion(1, 'menu')], 'pendiente', T31, []],
    ['T31, la opción 2', [opcion(2, 'menu')], 'confirmada', 'Opción 2 de 2: salir.', []],
    ['365', [NO_RESPONDIO], 'fallida', SI_NO_RESPONDE, []],
    ['461', [NO_RESPONDIO, opcion(1)], 'fallida', `La celda no respondió. ${T16}`, []],
  ])('%s', (_cual, mensajes, celda, texto, marcas) => {
    expect(decirDelCajetin(mensajes, celda)).toEqual({
      texto,
      daLaRespuesta: marcas.includes('respuesta'),
      sobreLaCelda: marcas.includes('celda'),
    });
  });
});

describe('P73: el resultado cuando la celda no está quieta con el punto arriba', () => {
  const casos: [string, MensajeCajetin, string, Marcas][] = [
    ['uno', error('2', null), 'Marcó el punto dos. No es ese.', []],
    ['varios', error('25', null), 'Marcó los puntos dos y cinco.', []],
    [
      'uno, y se dice cuál es',
      error('2', 5),
      'Marcó el punto dos. El que buscamos es el cinco.',
      ['respuesta'],
    ],
    [
      'varios, y se dice cuál es',
      error('25', 5),
      'Marcó los puntos dos y cinco. El que buscamos es el cinco.',
      ['respuesta'],
    ],
  ];
  const resultado = (marcas: Marcas, texto: string) => ({
    texto,
    daLaRespuesta: marcas.includes('respuesta'),
    sobreLaCelda: false,
  });

  it.each(casos)('marcó %s', (_cuantos, mensaje, texto, marcas) => {
    const dicho = (celda: Celda, ...otros: MensajeCajetin[]) =>
      decirDelCajetin([mensaje, ...otros], celda);
    expect(dicho('pendiente')).toEqual(resultado(marcas, texto));
    expect(dicho('pendiente', opcion(1))).toEqual(resultado(marcas, `${texto} ${T16_CORTA}`));
    expect(dicho('fallida', NO_RESPONDIO)).toEqual(resultado(marcas, `${texto} ${SI_NO_RESPONDE}`));
    expect(dicho('fallida', NO_RESPONDIO, opcion(1))).toEqual(
      resultado(marcas, `${texto} La celda no respondió. ${T16}`),
    );
    // Abrió Menú antes de oír el resultado: salen los dos, y no se invita a tocar.
    for (const celda of ['confirmada', 'pendiente', 'fallida'] as const)
      expect(dicho(celda, opcion(1, 'menu'))).toEqual(resultado(marcas, `${texto} ${T31}`));
  });
});

describe('lo que se ve escrito al buscar', () => {
  it.each<[string, string, Punto | null, Celda, string]>([
    [
      'un error, antes de decir cuál es',
      '2',
      null,
      'confirmada',
      'Marcó el punto dos. No es ese. Toque otra vez la celda y vuelva a intentarlo.',
    ],
    [
      'lo mismo, con la celda en movimiento',
      '2',
      null,
      'pendiente',
      'Marcó el punto dos. No es ese.',
    ],
    [
      'varios: no se dice cuáles sobran',
      '25',
      null,
      'confirmada',
      'Marcó los puntos dos y cinco. Pulse un solo botón. Toque otra vez la celda y vuelva a intentarlo.',
    ],
    ['P76: uno', '2', 5, 'confirmada', 'Marcó el punto dos. El que buscamos es el cinco.'],
    [
      'P76: sobra uno',
      '25',
      5,
      'pendiente',
      'Marcó los puntos dos y cinco. El que buscamos es el cinco. Sobra el dos.',
    ],
    [
      'P76: sobran todos',
      '23',
      5,
      'confirmada',
      'Marcó los puntos dos y tres. El que buscamos es el cinco. Sobran el dos y el tres.',
    ],
  ])('413: %s', (_cual, recibida, punto, celda, texto) => {
    expect(resultadoEscrito({ recibida: m(recibida), punto }, celda)).toBe(texto);
  });

  it('357: las dos opciones, con las palabras que se oyen', () => {
    expect(OPCIONES.buscar).toEqual([
      'Opción 1 de 2: seguir intentando.',
      'Opción 2 de 2: dejar este punto para después.',
    ]);
  });
});

it.each(['buscar', 'descanso'])('P70: el nombre de la parte vale en «%s»', (tipo) => {
  const estado = { momento: { tipo } } as EstadoCajetin;
  expect(tituloDelCajetin(estado)).toBe('Módulo 0: buscar el punto');
  expect(volvioAlCajetin(estado)).toBe('Volvió al módulo 0: buscar el punto.');
});

// Dictado y final. Los textos están copiados de la sección 2 de los casos aprobados.

type OfertaNueva = 'dictado' | 'repasar' | 'otraVuelta' | 'practicar';
const COMO = 'Siguiente cambia de opción y Confirmar elige.';
const ofrecer = (oferta: OfertaNueva, n: OpcionDeOferta = 1): MensajeCajetin => ({
  tipo: 'opcion',
  oferta,
  opcion: n,
});
const falla = (recibida: string, punto: Punto): MensajeCajetin => ({
  tipo: 'errorAlDictar',
  recibida: m(recibida),
  punto,
});
const dictar = (punto: Punto): MensajeCajetin => ({ tipo: 'dictar', punto });
const acierto = (punto: Punto): MensajeCajetin => ({ tipo: 'aciertoAlDictar', punto });
const comparar = (enEspejo: boolean): MensajeCajetin => ({ tipo: 'comparar', punto: 5, enEspejo });
const faltan = (...puntos: Punto[]): MensajeCajetin => ({ tipo: 'faltan', puntos });
const repasar = (...puntos: Punto[]): MensajeCajetin => ({ tipo: 'porRepasar', puntos });
const terminado = (...puntos: Punto[]): MensajeCajetin => ({ tipo: 'terminado', faltan: puntos });
const NO_BAJO: MensajeCajetin = { tipo: 'noBajo', puedeResponder: true };
const NO_MOSTRO: MensajeCajetin = { tipo: 'noPudoMostrar', punto: 5 };
const IR_AL_1: MensajeCajetin = { tipo: 'irAlModulo1' };
const APROBADO: MensajeCajetin = { tipo: 'aprobado' };
const YA_APROBADO: MensajeCajetin = { tipo: 'yaAprobado' };
const REPASO_TERMINADO: MensajeCajetin = { tipo: 'repasoTerminado' };

const T16_DICTADO = `Opción 1 de 2: seguir intentando. Un botón de puntos solo baja la celda para volver a intentarlo. ${COMO}`;
const OFRECE_REPASAR = `Opción 1 de 2: repasar. ${COMO}`;
const AL_MODULO_1 = 'Para ir al módulo 1, pulse Confirmar.';
const DICE_QUE_APROBO = 'Módulo 0 aprobado. Ya conoce el cajetín.';
const DICE_QUE_NO_BAJO = 'La celda no confirmó que bajó. Puede responder igual.';

describe('lo que se oye en el dictado y en el final', () => {
  it.each<[string, MensajeCajetin[], string, Marcas?]>([
    [
      'T18',
      [{ tipo: 'explicacionDelDictado', orientacion: 'pizarra' }],
      'Ahora oirá un punto y pulsará su botón. Recuerde: los botones del dispositivo van en espejo.',
    ],
    [
      'T19',
      [{ tipo: 'explicacionDelDictado', orientacion: 'directa' }],
      'Ahora oirá un punto y pulsará su botón.',
    ],
    ['T23', [dictar(5)], 'Marque el punto cinco.'],
    ['369 y 374', [NO_BAJO, dictar(5)], `${DICE_QUE_NO_BAJO} Marque el punto cinco.`],
    ['T20', [acierto(5), dictar(3)], 'Correcto, es el punto cinco. Ahora marque el punto tres.'],
    ['T21', [falla('2', 5)], 'Marcó el punto dos. El que buscamos es el cinco.'],
    [
      'T21 con varios',
      [falla('25', 5)],
      'Marcó los puntos dos y cinco. El que buscamos es solo el cinco.',
    ],
    [
      'T22',
      [comparar(true)],
      'Toque la celda y compare. En los botones va en espejo. Para intentarlo otra vez, presione cualquier botón de puntos y espere.',
      ['celda'],
    ],
    [
      'T22 sin espejo',
      [comparar(false)],
      'Toque la celda y compare. Para intentarlo otra vez, presione cualquier botón de puntos y espere.',
      ['celda'],
    ],
    [
      'T22 y T16',
      [comparar(true), ofrecer('dictado')],
      `Toque la celda y compare. En los botones va en espejo. ${T16_DICTADO}`,
      ['celda'],
    ],
    [
      '375',
      [NO_MOSTRO],
      'La celda no pudo mostrar el punto cinco. Para intentarlo otra vez, presione cualquier botón de puntos y espere.',
      ['celda'],
    ],
    [
      '460',
      [NO_MOSTRO, ofrecer('dictado')],
      `La celda no pudo mostrar el punto cinco. ${T16_DICTADO}`,
      ['celda'],
    ],
    ['T16', [ofrecer('dictado')], T16_DICTADO],
    ['T16, opción 2', [ofrecer('dictado', 2)], 'Opción 2 de 2: dejar este punto para después.'],
    ['T17', [{ tipo: 'dejadoAlDictar', punto: 5 }], 'El punto cinco queda para después.'],
    [
      'T26',
      [acierto(5), faltan(2), dictar(2)],
      'Correcto, es el punto cinco. Para aprobar falta marcar el punto dos. Marque el punto dos.',
    ],
    [
      'T26 con varios',
      [faltan(2, 5), dictar(5)],
      'Para aprobar falta marcar el dos y el cinco. Marque el punto cinco.',
    ],
    [
      'T27',
      [faltan(2), ofrecer('otraVuelta')],
      `Para aprobar falta marcar el punto dos. Opción 1 de 2: intentarlo otra vez. ${COMO}`,
    ],
    ['T27, opción 2', [ofrecer('otraVuelta', 2)], 'Opción 2 de 2: terminar por ahora.'],
    [
      'T24',
      [acierto(6), APROBADO, IR_AL_1],
      `Correcto, es el punto seis. ${DICE_QUE_APROBO} ${AL_MODULO_1}`,
    ],
    [
      'T25',
      [acierto(6), APROBADO, repasar(2, 5), ofrecer('repasar')],
      `Correcto, es el punto seis. ${DICE_QUE_APROBO} Puede repasar el dos y el cinco. ${OFRECE_REPASAR}`,
    ],
    [
      'T25 con uno solo',
      [repasar(2), ofrecer('repasar')],
      `Puede repasar el punto dos. ${OFRECE_REPASAR}`,
    ],
    ['T25, opción 2', [ofrecer('repasar', 2)], 'Opción 2 de 2: terminar.'],
    [
      'T28',
      [acierto(2), REPASO_TERMINADO, IR_AL_1],
      `Correcto, es el punto dos. Terminó el repaso. ${AL_MODULO_1}`,
    ],
    [
      'T29',
      [YA_APROBADO, ofrecer('practicar')],
      `Módulo 0, Conocer el cajetín. Ya está aprobado. Opción 1 de 2: practicarlo desde el principio. ${COMO}`,
    ],
    [
      'T29 con puntos por repasar',
      [YA_APROBADO, repasar(2, 5), ofrecer('repasar')],
      `Módulo 0, Conocer el cajetín. Ya está aprobado. Puede repasar el dos y el cinco. ${OFRECE_REPASAR}`,
    ],
    ['T29, opción 2', [ofrecer('practicar', 2)], 'Opción 2 de 2: ir al módulo 1.'],
    ['T30', [terminado(), IR_AL_1], `Terminó el módulo 0. ${AL_MODULO_1}`],
    [
      'T30 sin aprobar',
      [terminado(2), IR_AL_1],
      `Falta marcar el punto dos para aprobar. ${AL_MODULO_1}`,
    ],
    [
      'T30 sin aprobar, con varios',
      [terminado(2, 5), IR_AL_1],
      `Falta marcar el dos y el cinco para aprobar. ${AL_MODULO_1}`,
    ],
    ['439, sin oferta', [IR_AL_1], AL_MODULO_1],
  ])('%s', (_cual, mensajes, texto, marcas = []) => {
    expect(decirDelCajetin(mensajes, 'confirmada')).toEqual({
      texto,
      daLaRespuesta: false,
      sobreLaCelda: marcas.includes('celda'),
    });
  });
});

/** Un estado con lo que mira el guion. `aprobado`: acertó los seis. */
const en = (momento: object, aprobado = false) =>
  ({
    momento,
    enPausa: false,
    menu: null,
    acertados: aprobado ? [1, 2, 3, 4, 5, 6] : [1, 2],
  }) as unknown as EstadoCajetin;
const dictado = (cambios: object = {}) => ({
  tipo: 'dictado',
  fase: 'responder',
  cola: [5, 3],
  oferta: null,
  ...cambios,
});
const final = (cierre: string, cual: OfertaNueva | null, n: OpcionDeOferta = 1) => ({
  tipo: 'final',
  cierre,
  oferta: cual && { cual, opcion: n },
});

describe('la pantalla en el dictado y en el final', () => {
  it.each<[string, string, string]>([
    [
      'varios, con el correcto',
      '25',
      'Marcó los puntos dos y cinco. El que buscamos es el cinco: en el medio, en la columna derecha. Sobra el dos.',
    ],
    [
      'uno',
      '2',
      'Marcó el punto dos. El que buscamos es el cinco: en el medio, en la columna derecha.',
    ],
    [
      'varios, sin el correcto',
      '23',
      'Marcó los puntos dos y tres. El que buscamos es el cinco: en el medio, en la columna derecha. Sobran el dos y el tres.',
    ],
  ])('414 y P79: marcó %s', (_cual, recibida, texto) => {
    expect(resultadoEscritoAlDictar({ recibida: m(recibida), punto: 5 })).toBe(texto);
  });

  it('384: la consigna se ve solo al responder, sin su lugar', () => {
    expect(consignaEscrita(en(dictado()))).toBe('Marque el punto cinco.');
    for (const fase of ['bajar', 'mostrar', 'comparar'])
      expect(consignaEscrita(en(dictado({ fase })))).toBeNull();
    expect(consignaEscrita(en({ tipo: 'buscar', fase: 'responder', cola: [5] }))).toBeNull();
  });

  it('las opciones se ven con las palabras que se oyen, y solo cuando se ofrecen', () => {
    const buscar = { tipo: 'buscar', fase: 'responder', oferta: 2, siguiendo: false };
    expect(opcionesEscritas(en(buscar))).toEqual({ textos: OPCIONES.buscar, actual: 2 });
    expect(opcionesEscritas(en({ ...buscar, siguiendo: true }))).toBeNull();
    expect(opcionesEscritas(en(dictado({ fase: 'comparar', oferta: 1 })))).toEqual({
      textos: [
        'Opción 1 de 2: seguir intentando.',
        'Opción 2 de 2: dejar este punto para después.',
      ],
      actual: 1,
    });
    // Al levantar otra vez el punto la oferta todavía no se abre.
    expect(opcionesEscritas(en(dictado({ fase: 'mostrar', oferta: 1 })))).toBeNull();
    expect(opcionesEscritas(en(final('aprobado', 'repasar'), true))?.textos).toEqual([
      'Opción 1 de 2: repasar.',
      'Opción 2 de 2: terminar.',
    ]);
    expect(opcionesEscritas(en(final('faltan', 'otraVuelta', 2)))).toEqual({
      textos: ['Opción 1 de 2: intentarlo otra vez.', 'Opción 2 de 2: terminar por ahora.'],
      actual: 2,
    });
    expect(opcionesEscritas(en(final('yaAprobado', 'practicar'), true))?.textos).toEqual([
      'Opción 1 de 2: practicarlo desde el principio.',
      'Opción 2 de 2: ir al módulo 1.',
    ]);
    expect(opcionesEscritas(en(final('terminado', null)))).toBeNull();
    expect(opcionesEscritas(en({ tipo: 'descanso' }))).toBeNull();
    // En pausa o con la pregunta de Menú no queda nada del ejercicio a la vista.
    for (const tapada of [{ menu: 1 as const }, { enPausa: true }]) {
      expect(opcionesEscritas({ ...en(buscar), ...tapada })).toBeNull();
      expect(consignaEscrita({ ...en(dictado()), ...tapada })).toBeNull();
    }
  });

  it('P77 y P78: el título y la frase de volver', () => {
    const DICTADO = 'Módulo 0: dictado de puntos';
    const VOLVIO = 'Volvió al módulo 0: dictado de puntos.';
    for (const estado of [
      en(dictado()),
      en(dictado({ modo: 'repaso' }), true),
      en(final('faltan', 'otraVuelta')),
      en(final('terminado', null)),
    ]) {
      expect(tituloDelCajetin(estado)).toBe(DICTADO);
      expect(volvioAlCajetin(estado)).toBe(VOLVIO);
    }
    for (const cierre of ['aprobado', 'repasoTerminado', 'terminado', 'yaAprobado']) {
      const estado = en(final(cierre, null), true);
      expect(tituloDelCajetin(estado)).toBe('Módulo 0: aprobado');
      expect(volvioAlCajetin(estado)).toBe(''); // T29 ya nombra el módulo
    }
    expect(volvioAlCajetin(en({ tipo: 'entrada' }))).toBe(''); // y T1
  });

  it('433: el área está donde se responde, y en T27', () => {
    const hay = [
      en({ tipo: 'buscar' }),
      en({ tipo: 'descanso' }),
      en(dictado()),
      en(dictado({ modo: 'repaso' }), true),
      en(final('faltan', 'otraVuelta')),
    ];
    for (const estado of hay) {
      expect(hayArea(estado)).toBe(true);
      expect(hayArea({ ...estado, enPausa: true })).toBe(false);
    }
    expect(hayArea(en(final('terminado', null)))).toBe(false);
    expect(hayArea(en(final('aprobado', 'repasar'), true))).toBe(false);
    expect(hayArea(en({ tipo: 'sonido' }))).toBe(false);
  });
});
