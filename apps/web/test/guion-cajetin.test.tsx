// RF-44: los textos de buscar el punto y del descanso. Los números son los de los casos aprobados de F8 (sitio).
import { describe, expect, it } from 'vitest';
import {
  mascaraDesdeCadena as m,
  type EstadoCajetin,
  type MensajeCajetin,
  type OpcionDeOferta,
  type Punto,
} from '@braille/core';
import {
  OPCIONES_AL_BUSCAR,
  decirDelCajetin,
  resultadoEscrito,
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
    expect(OPCIONES_AL_BUSCAR).toEqual([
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
