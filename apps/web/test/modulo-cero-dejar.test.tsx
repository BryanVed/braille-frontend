// RF-44, casos 316, 405 y 441: al elegir otro módulo en la lista no se oye nada más del módulo 0. Los números son los
// de los casos aprobados de F8 (sitio). Con el azar fijo se dicta primero el 3.
import { cleanup } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { usarRelojSimulado } from './ayudas';
import * as t from './ayudas-cajetin';
import {
  HASTA,
  enElDictado,
  enElDictadoConVoz,
  equivocarse,
  responder,
  usarEnseguida,
} from './ayudas-cajetin';
import { pasar, presionar, pulsar } from './ayudas-escritura';
import { boton } from './ayudas-modulo';
import { vencer } from './ayudas-sesion';
import type { SintesisFalsa } from './sintesis-falsa';
import { preparar } from './tabla-modulo-cero';

usarRelojSimulado();
vi.setConfig({ testTimeout: 30_000 });
beforeEach(() => void t.conElOrdenFijo());
afterEach(() => {
  cleanup();
  localStorage.clear();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const LOGRO = 'Módulo 0 aprobado. Ya conoce el cajetín.';
const LISTO = 'Dispositivo listo.';
const SE_CERRO =
  'Su sesión ya no está abierta. Puede seguir practicando. Para usar su cuenta, entre otra vez.';

/** Elige el módulo 1 y devuelve todo lo que empieza a oírse desde ahí, hasta que no queda nada. */
async function elegirElUno(sintesis: SintesisFalsa) {
  sintesis.dichas.length = 0;
  usarEnseguida(boton(/^Módulo 1/));
  await pasar(200);
  const sonaba = sintesis.sonando;
  sintesis.terminaSola = true;
  if (sintesis.sonando) sintesis.terminar();
  await pasar(12_000);
  return { sonaba, dicho: sintesis.dichas.join(' ') };
}

/** Se calla lo que sonaba, y solo se oye la entrada, una vez y completa. */
async function soloLaEntrada(sintesis: SintesisFalsa) {
  const { sonaba, dicho } = await elegirElUno(sintesis);
  expect(t.ENTRADA_AL_1.startsWith(sonaba) && sonaba !== '', sonaba).toBe(true);
  expect(dicho).toBe(t.ENTRADA_AL_1);
}

describe('RF-44, caso 405: con la voz, lo del módulo 0 se calla al elegir otro', () => {
  it('durante T25', async () => {
    const { falso, sintesis } = await enElDictadoConVoz();
    sintesis.terminaSola = true;
    await equivocarse(falso);
    await responder(falso, 1, 3, 4, 5, 6, 1);
    sintesis.terminaSola = false;
    await pulsar(falso, 2);
    await pasar(400);
    expect(sintesis.sonando).toContain(`${t.correcto(2)} ${LOGRO}`);
    expect(sintesis.sonando).not.toBe('');
    await soloLaEntrada(sintesis);
  });

  it.each([
    ['entre el tono y su texto', 100],
    ['mientras suena', 400],
  ])('T20, %s', async (_, ms) => {
    const { falso, sintesis } = await enElDictadoConVoz();
    await pulsar(falso, 3);
    await pasar(ms);
    await soloLaEntrada(sintesis);
  });

  it('T21, que es un resultado, con la invitación a comparar por decirse', async () => {
    const { falso, sintesis } = await enElDictadoConVoz();
    await pulsar(falso, 2);
    await pasar(1_000);
    expect(t.t21(2, 3)).toContain(sintesis.sonando);
    await soloLaEntrada(sintesis);
  });

  it('la pregunta de Menú', async () => {
    const { sintesis } = await enElDictadoConVoz();
    usarEnseguida(boton('Menú'));
    await pasar(200);
    expect(t.T31).toContain(sintesis.sonando);
    await soloLaEntrada(sintesis);
  });

  it('la explicación de la orientación, sonando o detrás de un resultado', async () => {
    const { falso, sintesis } = await enElDictadoConVoz();
    await pulsar(falso, 3);
    await pasar(100); // T20 espera a su tono: la explicación pasa delante, y T20 queda para después
    usarEnseguida(boton('Directa, sin espejo'));
    await pasar(300);
    expect(sintesis.sonando).toMatch(/^Listo\.|sin espejo/);
    await soloLaEntrada(sintesis);
  });

  it('un módulo cerrado, dicho mientras faltaba un resultado', async () => {
    const { falso, sintesis } = await enElDictadoConVoz();
    await pulsar(falso, 3);
    await pasar(100);
    usarEnseguida(boton(/^Módulo 2/));
    await pasar(300);
    expect(sintesis.sonando).toMatch(/^Módulo 2 cerrado/);
    await soloLaEntrada(sintesis);
  });

  it('441: al ir al módulo 1 desde el final, también lo que no es la última instrucción', async () => {
    const { falso, sintesis } = await enElDictadoConVoz();
    sintesis.terminaSola = true;
    await responder(falso, 3, 4, 5, 6, 1, 2);
    sintesis.terminaSola = false;
    await pasar(1_000);
    usarEnseguida(boton('Siguiente')); // T33
    await pasar(200);
    expect(sintesis.sonando).toBe(t.T33);
    sintesis.dichas.length = 0;
    usarEnseguida(boton('Confirmar'));
    await pasar(200);
    sintesis.terminaSola = true;
    sintesis.terminar();
    await pasar(5_000);
    expect(sintesis.dichas.join(' ')).toBe(t.ENTRADA_AL_1);
  });
});

describe('RF-44: los avisos de conexión y de sesión no se pierden al elegir otro módulo', () => {
  it('el de conexión termina, y lo que esperaba del módulo 0 no sale', async () => {
    const { falso, sintesis } = await enElDictadoConVoz();
    falso.reiniciar();
    await pasar(2_500);
    expect(sintesis.sonando).toBe(LISTO);
    const { sonaba, dicho } = await elegirElUno(sintesis);
    expect(sonaba).toBe(LISTO);
    expect(dicho).toBe(t.ENTRADA_AL_1);
  });

  it('el de conexión, con un botón apoyado', async () => {
    const { falso, sintesis } = await enElDictadoConVoz();
    falso.reiniciar();
    await presionar(falso, 2);
    await pasar(2_500);
    const antes = sintesis.sonando;
    expect(antes).toContain(LISTO);
    const { sonaba } = await elegirElUno(sintesis);
    expect(sonaba).toBe(antes);
  });

  async function alBuscarConAna() {
    const cruce = await preparar('voz', { hasta: HASTA['aviso de buscar'] }, false);
    await pasar(3_000);
    cruce.sintesis.terminaSola = false;
    return cruce;
  }
  const enOrden = [`${SE_CERRO} ${t.ENTRADA_AL_1}`, `${t.ENTRADA_AL_1} ${SE_CERRO}`];

  it('el de la sesión, si esperaba detrás de un resultado', async () => {
    const { api, falso, sintesis } = await alBuscarConAna();
    await pulsar(falso, 5);
    await pasar(400);
    expect(t.t42(5)).toContain(sintesis.sonando);
    await vencer(api);
    const { dicho } = await elegirElUno(sintesis);
    expect(enOrden).toContain(dicho);
  });

  it('el de la sesión, si ya sonaba: termina y sigue la entrada', async () => {
    const { api, sintesis } = await alBuscarConAna();
    await vencer(api);
    await pasar(300);
    expect(SE_CERRO.startsWith(sintesis.sonando) && sintesis.sonando !== '').toBe(true);
    const oido = sintesis.sonando;
    const { sonaba, dicho } = await elegirElUno(sintesis);
    expect(sonaba).toBe(oido);
    expect(`${oido} ${dicho}`).toBe(`${SE_CERRO} ${t.ENTRADA_AL_1}`);
  });
});

describe('RF-44, caso 405: con el lector, después de la entrada no sale nada del módulo 0', () => {
  it.each([
    ['entre el tono y su texto', 100],
    ['recién publicado', 400],
  ])('T20 y T21, %s', async (_, ms) => {
    for (const marcado of [3, 2]) {
      const { falso, anuncios } = await enElDictado();
      await pulsar(falso, marcado);
      await pasar(ms);
      anuncios.length = 0;
      usarEnseguida(boton(/^Módulo 1/));
      await pasar(12_000);
      expect(anuncios).toEqual([t.ENTRADA_AL_1]);
      cleanup();
      vi.unstubAllGlobals();
    }
  });
});
