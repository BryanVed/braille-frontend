// Caso 230 (RF-56): el navegador recupera la página guardada y no se puede comprobar la sesión.
import { cleanup, fireEvent, screen } from '@testing-library/react';
import axe from 'axe-core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Narrador } from '../src/narracion/narrador';
import {
  DETALLE_429,
  ID_LUIS,
  json,
  pendiente,
  problema,
  sesionDe,
  sinRed,
  sinSesion,
  type ApiFalsa,
} from './api-falsa';
import { adelantar, usarRelojSimulado } from './ayudas';
import { pasar, pulsar } from './ayudas-escritura';
import { PRESENTAR, boton } from './ayudas-modulo';
import {
  conAna,
  conDispositivo,
  conSesion,
  consultarOtraVez,
  escribiendoAna,
  hayPractica,
  titulo,
} from './ayudas-sesion';
import { instalarAudio } from './audio-falso';
import { SintesisFalsa, instalarSintesis } from './sintesis-falsa';

vi.setConfig({ testTimeout: 40_000 });
usarRelojSimulado();
beforeEach(() => void instalarAudio());
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const AVISO =
  'No se pudo comprobar su sesión. Puede seguir practicando. Para cerrar la sesión, vuelva a comprobarla.';
const VENCIO = /^Su sesión ya no está abierta/;
const comprobar = () => screen.getByRole('button', { name: 'Volver a comprobar' });
const hayAviso = () => screen.queryByRole('button', { name: 'Volver a comprobar' }) !== null;
const hayCerrarSesion = () => screen.queryByRole('button', { name: 'Cerrar sesión' }) !== null;
const veces = (textos: readonly string[]) => textos.filter((t) => t === AVISO).length;
const transicion = (tipo: 'pagehide' | 'pageshow') =>
  fireEvent(window, new PageTransitionEvent(tipo, { persisted: true }));

/** El navegador guarda la página, la recupera y la consulta responde así. */
async function recuperar(api: ApiFalsa, responder: ApiFalsa['responde']['GET']) {
  api.responde.GET = responder;
  transicion('pagehide');
  transicion('pageshow');
  await adelantar(200);
}
async function conAnaQuieta(opciones: Parameters<typeof conAna>[0] = {}) {
  const todo = await conAna(opciones);
  await pasar(3_000); // ya salió el aviso inicial del dispositivo
  todo.anuncios.length = 0;
  return todo;
}

describe('230: si la consulta falla', () => {
  it.each([
    ['sin red', sinRed],
    ['con un 500', () => problema(500)],
    ['con un 429', () => problema(429, { detail: DETALLE_429 })],
    ['con una respuesta que no se entiende', () => json(200, { usuario: {} })],
  ])(
    '%s, lo escribe y lo dice una vez, sin nombre y sin mover el foco',
    async (_caso, responder) => {
      const { api, anuncios, container } = await conAnaQuieta();
      await recuperar(api, responder);
      expect(screen.getAllByText(AVISO).length).toBeGreaterThan(0);
      expect(comprobar()).toBeTruthy();
      expect(container.textContent).not.toMatch(/Ana Ruiz/);
      expect(hayCerrarSesion()).toBe(false);
      expect(hayPractica()).toBe(true);
      expect(document.activeElement).toBe(document.body);
      await pasar(12_000);
      expect(anuncios).toEqual([AVISO]);
    },
  );

  it('por tiempo agotado: calla mientras espera y después avisa', async () => {
    const { api, anuncios } = await conAnaQuieta();
    await recuperar(api, () => pendiente().promesa);
    expect(hayAviso()).toBe(false);
    expect(hayCerrarSesion()).toBe(false);
    await pasar(5_000);
    expect(anuncios).toEqual([]);
    await pasar(15_000);
    expect(hayAviso()).toBe(true);
    expect(anuncios).toEqual([AVISO]);
  });

  it('la letra que se escribe mientras tanto se evalúa igual, y el puerto sigue abierto', async () => {
    const { api, falso, anuncios, cerrarPuerto } = await escribiendoAna();
    await pasar(3_000);
    anuncios.length = 0;
    const lenta = pendiente();
    api.responde.GET = () => lenta.promesa;
    transicion('pagehide');
    transicion('pageshow');
    await pulsar(falso, 2);
    lenta.resolver(problema(500));
    await adelantar(200);
    expect(hayAviso()).toBe(true);
    await pasar(8_000);
    expect(anuncios.filter((a) => /Correcto|Escribió|Marcó/.test(a))).toHaveLength(1);
    expect(veces(anuncios)).toBe(1);
    expect(cerrarPuerto).not.toHaveBeenCalled();
  });

  it('una consulta automática que vuelve a fallar no lo repite', async () => {
    const { api, anuncios } = await conAnaQuieta();
    await recuperar(api, sinRed);
    await pasar(2_000);
    api.responde.GET = () => problema(500);
    await consultarOtraVez();
    await pasar(5_000);
    expect(hayAviso()).toBe(true);
    expect(veces(anuncios)).toBe(1);
  });

  it('con StrictMode sale una sola vez, y axe no reporta fallas', async () => {
    const { api, anuncios } = await conAnaQuieta({ estricto: true });
    await recuperar(api, sinRed);
    await pasar(8_000);
    expect(veces(anuncios)).toBe(1);
    const { violations } = await axe.run(document.body, {
      rules: { 'color-contrast': { enabled: false } },
    });
    expect(violations.map((v) => v.id)).toEqual([]);
  });
});

describe('230: «Volver a comprobar»', () => {
  it('dos clics hacen una sola consulta; si falla, lo dice otra vez y conserva el foco', async () => {
    const { api, usuario, anuncios } = await conAnaQuieta();
    await recuperar(api, sinRed);
    await pasar(2_000);
    const antes = api.veces('GET');
    const lenta = pendiente();
    api.responde.GET = () => lenta.promesa;
    const control = comprobar();
    await usuario.click(control);
    await pasar(1_500); // más de lo que se comparte una consulta
    expect(control.getAttribute('aria-disabled')).toBe('true');
    await usuario.click(control);
    expect(api.veces('GET')).toBe(antes + 1);
    lenta.resolver(problema(500));
    await pasar(1_000);
    expect(comprobar()).toBe(control);
    expect(control.getAttribute('aria-disabled')).toBe('false');
    expect(document.activeElement).toBe(control);
    await pasar(5_000);
    expect(veces(anuncios)).toBe(2);
  });

  it('un doble clic hace una sola consulta aunque la primera falle en el acto', async () => {
    const { api, usuario, anuncios } = await conAnaQuieta();
    await recuperar(api, sinRed);
    await pasar(2_000);
    const antes = api.veces('GET');
    await usuario.click(comprobar());
    await adelantar(150);
    await usuario.click(comprobar());
    await pasar(3_000);
    expect(api.veces('GET')).toBe(antes + 1);
    expect(veces(anuncios)).toBe(2);
    await usuario.click(comprobar()); // ya no es el mismo gesto
    await pasar(3_000);
    expect(api.veces('GET')).toBe(antes + 2);
    expect(veces(anuncios)).toBe(3);
  });

  it('también lo dice si una consulta automática reemplaza a la que se pidió', async () => {
    const { api, usuario, anuncios } = await conAnaQuieta();
    await recuperar(api, sinRed);
    await pasar(2_000);
    api.responde.GET = () => pendiente().promesa;
    await usuario.click(comprobar());
    await pasar(1_500);
    api.responde.GET = sinRed;
    await consultarOtraVez();
    await pasar(3_000);
    expect(veces(anuncios)).toBe(2);
    expect(comprobar().getAttribute('aria-disabled')).toBe('false');
  });

  it('si es la misma persona vuelve la barra, en silencio, y el foco va al título', async () => {
    const { api, usuario, anuncios } = await conAnaQuieta();
    await recuperar(api, sinRed);
    await pasar(2_000);
    anuncios.length = 0;
    conSesion()(api);
    await usuario.click(comprobar());
    await pasar(3_000);
    expect(screen.getByText('Ana Ruiz')).toBeTruthy();
    expect(hayCerrarSesion()).toBe(true);
    expect(screen.queryByText(AVISO)).toBeNull();
    expect(document.activeElement).toBe(titulo());
    expect(anuncios.filter((a) => a !== '')).toEqual([]);
  });

  it('con 401 dice que la sesión se cerró y el foco va a «Entrar otra vez» (190 y 229)', async () => {
    const { api, usuario, anuncios } = await conAnaQuieta();
    await recuperar(api, sinRed);
    await pasar(2_000);
    api.responde.GET = sinSesion;
    await usuario.click(comprobar());
    await pasar(3_000);
    expect(hayAviso()).toBe(false);
    expect(document.activeElement).toBe(screen.getByRole('heading', { name: 'Entrar otra vez' }));
    expect(anuncios.filter((a) => VENCIO.test(a))).toHaveLength(1);
    expect(hayPractica()).toBe(true);
  });

  it('si es otra persona, empieza su práctica (196)', async () => {
    const { api, usuario, anuncios } = await conAnaQuieta();
    await recuperar(api, sinRed);
    await pasar(2_000);
    conSesion('Luis Peña', ID_LUIS)(api);
    await usuario.click(comprobar());
    await pasar(1_000);
    expect(screen.getByText('Luis Peña')).toBeTruthy();
    expect(hayAviso()).toBe(false);
    expect(document.activeElement).toBe(titulo());
    expect(anuncios.at(-1)).toBe('Entró como Luis Peña.');
  });
});

describe('230: cuándo se oye el aviso', () => {
  it('con la voz espera a lo que suena, no lo corta y sale una vez', async () => {
    const sintesis = instalarSintesis(new SintesisFalsa());
    const { api, usuario } = await conDispositivo({ modo: 'voz' });
    await pasar(1_600);
    sintesis.terminar();
    api.responde.GET = () => pendiente().promesa;
    transicion('pagehide');
    const lenta = pendiente();
    api.responde.GET = () => lenta.promesa;
    transicion('pageshow');
    await usuario.click(boton(PRESENTAR));
    await pasar(1_000);
    const antes = sintesis.sonando;
    expect(antes).toBeTruthy();
    lenta.resolver(problema(500));
    await adelantar(200);
    expect(sintesis.sonando).toBe(antes);
    expect(hayAviso()).toBe(true);
    for (let i = 0; i < 6 && sintesis.sonando !== AVISO; i += 1) {
      sintesis.terminar();
      await pasar(1_000);
    }
    expect(sintesis.sonando).toBe(AVISO);
    sintesis.terminar();
    await pasar(8_000);
    expect(veces(sintesis.pedidas)).toBe(1);
  });

  it('si algo más urgente lo calla antes de oírse, se dice después', async () => {
    const { api, usuario, anuncios } = await conDispositivo();
    api.responde.GET = sinRed;
    transicion('pagehide');
    transicion('pageshow');
    await adelantar(0);
    await usuario.click(boton(PRESENTAR));
    await pasar(6_000);
    expect(veces(anuncios)).toBe(1);
  });

  it('si la sesión se confirma antes de que se oiga, ya no sale', async () => {
    const sintesis = instalarSintesis(new SintesisFalsa());
    const { api, usuario } = await conDispositivo({ modo: 'voz' });
    await pasar(1_600);
    sintesis.terminar();
    const lenta = pendiente();
    api.responde.GET = () => lenta.promesa;
    transicion('pagehide');
    transicion('pageshow');
    await usuario.click(boton(PRESENTAR));
    await pasar(1_100);
    expect(sintesis.sonando).toBeTruthy();
    lenta.resolver(problema(500));
    await adelantar(200);
    expect(hayAviso()).toBe(true);
    conSesion()(api);
    await consultarOtraVez();
    for (let i = 0; i < 4; i += 1) {
      if (sintesis.sonando) sintesis.terminar();
      await pasar(2_500);
    }
    expect(veces(sintesis.pedidas)).toBe(0);
    expect(screen.queryByText(AVISO)).toBeNull();
    expect(hayCerrarSesion()).toBe(true);
  });

  it('al guardarse otra vez se quita y no queda nada programado; al recuperarla, se dice si falla', async () => {
    const narrar = vi.spyOn(Narrador.prototype, 'narrar');
    const dichos = () => veces(narrar.mock.calls.map(([texto]) => texto));
    const { api } = await conAnaQuieta();
    api.responde.GET = sinRed;
    transicion('pagehide');
    transicion('pageshow');
    await adelantar(0);
    expect(dichos()).toBe(1);
    transicion('pagehide');
    expect(screen.queryByText(AVISO)).toBeNull();
    await pasar(8_000);
    expect(dichos()).toBe(1);
    transicion('pageshow');
    await pasar(8_000);
    expect(hayAviso()).toBe(true);
    expect(dichos()).toBe(2);
  });
});

it('230: con la página guardada no se consulta al llegar la hora de vencer', async () => {
  const { api, anuncios } = await conAnaQuieta({
    api: (a) => (a.responde.GET = () => json(200, sesionDe('Ana Ruiz', undefined, 20))),
  });
  api.responde.GET = sinRed;
  const antes = api.veces('GET');
  transicion('pagehide');
  await pasar(40_000);
  expect(api.veces('GET')).toBe(antes);
  expect(anuncios).toEqual([]);
  transicion('pageshow');
  await pasar(3_000);
  expect(api.veces('GET')).toBe(antes + 1);
  expect(anuncios).toEqual([AVISO]);
});

it('195 y 227: sin página recuperada, una consulta que falla sigue en silencio', async () => {
  const { api, anuncios } = await conAnaQuieta();
  api.responde.GET = sinRed;
  await consultarOtraVez();
  await pasar(5_000);
  expect(screen.getByText(sesionDe().usuario.nombre)).toBeTruthy();
  expect(hayAviso()).toBe(false);
  expect(anuncios).toEqual([]);
});
