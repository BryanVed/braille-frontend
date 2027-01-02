// RF-44: la tabla de cruces, en el dictado de puntos. Los pasos van aquí; cómo se cruza y qué se comprueba, en
// `tabla-buscar.ts`. Los textos se copian de los casos aprobados. Lo que no depende del paso se prueba una sola vez,
// en el acierto: los demás usan solo los eventos que cambian qué se dice. T24 y T27 a T30 van en `modulo-cero-final`.
import { fireEvent } from '@testing-library/react';
import { adelantar } from './ayudas';
import * as t from './ayudas-cajetin';
import { HASTA } from './ayudas-cajetin';
import { pulsar } from './ayudas-escritura';
import { MINIMOS, POCOS, enElPrimero, probarPasos, type PasoDeEjercicio } from './tabla-buscar';
import { clic, type Cruce, type Modo } from './tabla-modulo-cero';

const PUNTO_3 = 0b000100;
const OTRO_INTENTO = 'Para intentarlo otra vez, presione cualquier botón de puntos y espere.';
const COMPARAR = `${t.COMPARE} ${OTRO_INTENTO}`;
const COMPARAR_SIN_ESPEJO = `${t.COMPARE_SIN_ESPEJO} ${OTRO_INTENTO}`;
const CON_OPCIONES = `${t.COMPARE} ${t.T16_AL_DICTAR}`;
const APROBADO = 'Módulo 0 aprobado. Ya conoce el cajetín.';
const REPASAR =
  'Puede repasar el punto tres. Opción 1 de 2: repasar. Siguiente cambia de opción y Confirmar elige.';
const FALTA = 'Para aprobar falta marcar el punto tres.';

const enElDescanso = async ({ falso }: Cruce) => {
  await enElPrimero();
  await t.buscar(falso);
};
/** Ya se oyó la consigna del primer punto, el 3. */
const dictado = async (cruce: Cruce) => {
  await enElDescanso(cruce);
  await pulsar(cruce.falso, 2);
  await adelantar(700);
  await adelantar(t.loQueTardaEnLeerse(t.T18) + 300);
  await adelantar(300);
};
const responder = async ({ falso }: Cruce, ...puntos: number[]) => {
  for (const punto of puntos) {
    await pulsar(falso, punto);
    await adelantar(900);
  }
};
/** Se equivoca y queda comparando. */
const errar = async ({ falso }: Cruce) => {
  await pulsar(falso, 2);
  await adelantar(700);
  await adelantar(900);
};
const otroIntento = async ({ falso }: Cruce) => {
  await pulsar(falso, 1);
  await adelantar(700);
};
const errarTresVeces = async (cruce: Cruce) => {
  for (let i = 0; i < 3; i += 1) {
    if (i > 0) await otroIntento(cruce);
    await errar(cruce);
  }
};
const dejarElTres = async (cruce: Cruce) => {
  await errarTresVeces(cruce);
  for (const accion of ['Siguiente', 'Confirmar']) {
    clic(accion);
    await adelantar(900);
  }
  await adelantar(700);
};

const todas = (frase: string) => ({
  explica: [frase],
  repite: [frase],
  menu: [frase],
  vuelve: [frase],
  reconecta: [frase],
});
const siSeOyo = (oido: string, entero: string) => (oida: boolean) => [oida ? oido : entero];

const PARTE = 'dictado de puntos';
const hasta = HASTA['aviso de buscar'];
const EL_TRES = { pulsa: 3, dice: t.t20(3, 4) };
const EL_CUATRO = { pulsa: 4, dice: t.t20(4, 5) };
/** Al comparar, cualquier botón solo baja la celda, y se dicta otra vez. */
const BAJARLA = { pulsa: 5, dice: t.t23(3) };

const PASOS: Record<string, PasoDeEjercicio> = {
  'la explicación': {
    parte: PARTE,
    hasta,
    antes: enElDescanso,
    ir: ({ falso }) => pulsar(falso, 2),
    instruccion: t.T18,
    mueve: null,
    sigue: { ordenes: [], dice: t.t23(3) },
    dice: { explica: [t.T19, t.t23(3)] },
    queda: 0,
    comprueba: EL_TRES,
    momentos: ['antes de publicarse', 'mientras se oye'],
    solo: POCOS,
  },
  'la primera consigna': {
    parte: PARTE,
    hasta,
    antes: enElDescanso,
    tras: {
      hacer: ({ falso }) => pulsar(falso, 2),
      aviso: t.T18,
      sinOrden: '.consigna-del-dictado',
    },
    instruccion: t.t23(3),
    mueve: null,
    queda: 0,
    comprueba: EL_TRES,
    momentos: ['antes de publicarse', 'mientras se oye'],
    solo: POCOS,
  },
  'el acierto': {
    parte: PARTE,
    hasta,
    antes: dictado,
    ir: ({ falso }) => pulsar(falso, 3),
    instruccion: t.t20(3, 4),
    conMenu: t.correcto(3),
    mueve: null,
    tono: 'acierto',
    dice: {
      ...todas(t.t23(4)),
      explica: siSeOyo(t.t23(4), t.t20(3, 4)),
      repite: siSeOyo(t.t23(4), t.t20(3, 4)),
    },
    queda: 0,
    comprueba: EL_CUATRO,
    momentos: ['entre el tono y su texto', 'mientras se oye'],
  },
  'el error': {
    parte: PARTE,
    hasta,
    antes: dictado,
    ir: ({ falso }) => pulsar(falso, 2),
    instruccion: t.t21(2, 3),
    conMenu: t.t21(2, 3),
    mueve: null,
    tono: 'otra vez',
    sigue: { ordenes: [], dice: COMPARAR, sinEspera: true },
    dice: {
      ...todas(COMPARAR),
      explica: (oida) => [...(oida ? [] : [t.t21(2, 3)]), COMPARAR_SIN_ESPEJO],
      repite: (oida) => [...(oida ? [] : [t.t21(2, 3)]), COMPARAR],
    },
    queda: PUNTO_3,
    comprueba: BAJARLA,
    momentos: ['entre el tono y su texto', 'mientras se oye'],
    solo: POCOS,
  },
  comparar: {
    parte: PARTE,
    hasta,
    antes: async (cruce) => {
      await dictado(cruce);
      await errar(cruce);
    },
    ir: () => clic('Repetir'),
    instruccion: COMPARAR,
    mueve: PUNTO_3,
    dice: { explica: [COMPARAR_SIN_ESPEJO] },
    siFalla: `${t.noPudoMostrar(3)} ${OTRO_INTENTO}`,
    queda: PUNTO_3,
    comprueba: BAJARLA,
    momentos: ['antes del ack', 'antes de que falle', 'antes de publicarse'],
    solo: POCOS,
  },
  'comparar, con las opciones': {
    parte: PARTE,
    hasta,
    antes: async (cruce) => {
      await dictado(cruce);
      await errarTresVeces(cruce);
      clic('Menú');
      await adelantar(900);
    },
    ir: () => clic('Confirmar'),
    instruccion: CON_OPCIONES,
    mueve: PUNTO_3,
    dice: { explica: [`${t.COMPARE_SIN_ESPEJO} ${t.T16_AL_DICTAR}`] },
    queda: PUNTO_3,
    comprueba: BAJARLA,
    momentos: ['antes del ack', 'antes de publicarse'],
    solo: POCOS,
  },
  'el punto dejado': {
    parte: PARTE,
    hasta,
    antes: async (cruce) => {
      await dictado(cruce);
      await errarTresVeces(cruce);
      clic('Siguiente');
      await adelantar(900);
    },
    ir: () => clic('Confirmar'),
    instruccion: t.t17AlDictar(3),
    mueve: null,
    sigue: { ordenes: [], dice: t.t23(4), sinEspera: true },
    dice: todas(t.t23(4)),
    queda: 0,
    comprueba: EL_CUATRO,
    momentos: ['mientras se oye'],
    solo: POCOS,
  },
  'la consigna, tras comparar': {
    parte: PARTE,
    hasta,
    antes: async (cruce) => {
      await dictado(cruce);
      await errar(cruce);
    },
    ir: ({ falso }) => pulsar(falso, 5),
    instruccion: t.t23(3),
    mueve: 0,
    siFalla: `${t.PUEDE_RESPONDER} ${t.t23(3)}`,
    queda: 0,
    comprueba: EL_TRES,
    momentos: ['antes del ack', 'antes de que falle'],
    solo: POCOS,
  },
  'la segunda vuelta': {
    parte: PARTE,
    hasta,
    antes: async (cruce) => {
      await dictado(cruce);
      await dejarElTres(cruce);
      await responder(cruce, 4, 5, 6, 1);
    },
    ir: ({ falso }) => pulsar(falso, 2),
    instruccion: `${t.correcto(2)} ${FALTA} ${t.t23(3)}`,
    mueve: null,
    tono: 'acierto',
    dice: {
      explica: siSeOyo(t.t23(3), `${t.correcto(2)} ${FALTA} ${t.t23(3)}`),
      vuelve: siSeOyo(t.t23(3), `${FALTA} ${t.t23(3)}`),
      reconecta: siSeOyo(t.t23(3), `${FALTA} ${t.t23(3)}`),
    },
    queda: 0,
    comprueba: { pulsa: 3, dice: `${t.correcto(3)} ${APROBADO} ${REPASAR}` },
    momentos: ['entre el tono y su texto', 'mientras se oye'],
    solo: MINIMOS,
  },
  'aprobar, con uno por repasar': {
    hasta,
    antes: async (cruce) => {
      await dictado(cruce);
      await errar(cruce);
      await otroIntento(cruce);
      await responder(cruce, 3, 4, 5, 6, 1);
    },
    ir: ({ falso }) => pulsar(falso, 2),
    instruccion: `${t.correcto(2)} ${APROBADO} ${REPASAR}`,
    mueve: null,
    tono: 'acierto',
    dice: {
      explica: (oida) => (oida ? [] : [`${t.correcto(2)} ${APROBADO} ${REPASAR}`]),
      vuelve: [`Módulo 0, Conocer el cajetín. Ya está aprobado. ${REPASAR}`],
      reconecta: [`${APROBADO} ${REPASAR}`],
    },
    parte: null,
    queda: 0,
    comprueba: {
      pulsa: () => void fireEvent.click(document.getElementById('cajetin-confirmar')!),
      dice: t.t23(3),
    },
    momentos: ['entre el tono y su texto', 'mientras se oye'],
    solo: MINIMOS,
  },
};

/** Va en un archivo por modo para que corran a la vez. */
export const probarLaTablaDelDictado = (modo: Modo) =>
  probarPasos('en el dictado de puntos', PASOS, modo);
