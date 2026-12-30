// Con la sesión abierta y al salir: casos 190 a 193, 196, 197, 203 a 206, 209, 214, 218, 227, 228 y 229
// (RF-56). El cierre del puerto se detalla en `cerrar-practica.test.tsx`.
import { cleanup, fireEvent, screen, within } from '@testing-library/react';
import axe from 'axe-core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  DETALLE_401,
  DETALLE_429,
  ID_LUIS,
  json,
  pendiente,
  problema,
  sesionDe,
  sinContenido,
  sinRed,
} from './api-falsa';
import {
  CIERRE_MS,
  adelantar,
  completarLectura,
  conElRelojQuieto,
  usarRelojSimulado,
} from './ayudas';
import { pasar, pulsar } from './ayudas-escritura';
import { PRESENTAR, boton } from './ayudas-modulo';
import {
  CORREO,
  TITULO_PRACTICA,
  conAna,
  conDispositivo,
  conSesion,
  consultarOtraVez,
  contrasena,
  correo,
  enResumen,
  escribiendoAna,
  hayPractica,
  llenarYEnviar,
  resumen,
  titulo,
  vencer,
} from './ayudas-sesion';
import { Narrador } from '../src/narracion/narrador';
import { Sesion } from '../src/sesion/sesion';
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

const VENCIO =
  'Su sesión ya no está abierta. Puede seguir practicando. Para usar su cuenta, entre otra vez.';
const SALIO = 'Se cerró la sesión de Ana Ruiz en este navegador.';
const PREGUNTA = '¿Quiere cerrar la sesión? Si la cierra, perderá su avance en el ejercicio.';
const PREGUNTA_TERMINAR =
  '¿Quiere terminar la práctica? Si la termina, perderá su avance en el ejercicio.';
const cerrarSesion = () => boton('Cerrar sesión');
const otraVez = () => screen.queryByRole('region', { name: 'Entrar otra vez' });
const area = () => screen.getByRole('application');

async function sinFallasDeAxe() {
  const { violations } = await axe.run(document.body, {
    rules: { 'color-contrast': { enabled: false } },
  });
  expect(violations.map((v) => `${v.id}: ${v.help}`)).toEqual([]);
}

describe.each([false, true])('la sesión vence (StrictMode: %s)', (estricto) => {
  it('190 y 191: el ejercicio, la letra a medias y el puerto siguen, también al entrar otra vez', async () => {
    const { api, usuario, falso, abrirPuerto, cerrarPuerto, anuncios } = await escribiendoAna({
      estricto,
    });
    const dispositivo = screen.getByRole('region', { name: 'Dispositivo' });
    area().focus();
    await pulsar(falso, 1);
    anuncios.length = 0;
    await vencer(api);
    expect(document.activeElement).toBe(area());
    expect(otraVez()).toBeTruthy();
    expect(screen.queryByText('Ana Ruiz')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Cerrar sesión' })).toBeNull();
    expect(titulo().textContent).toBe(TITULO_PRACTICA);
    await adelantar(CIERRE_MS + 500); // la letra a medias se evalúa como siempre
    expect(anuncios.filter((a) => a === VENCIO)).toHaveLength(1);
    expect(anuncios.some((a) => /Correcto/i.test(a))).toBe(true);

    await pulsar(falso, 1);
    await llenarYEnviar(usuario);
    expect(otraVez()).toBeNull();
    expect(screen.getByRole('region', { name: 'Dispositivo' })).toBe(dispositivo);
    expect(document.activeElement).toBe(area());
    await adelantar(200);
    expect(anuncios).toContain('Entró como Ana Ruiz.');
    expect(abrirPuerto).toHaveBeenCalledTimes(1);
    expect(cerrarPuerto).not.toHaveBeenCalled();
  });
});

describe('con la sesión vencida', () => {
  it('191: el foco vuelve a «Presentar la letra» si no hay escritura, y a «Dispositivo» si no está', async () => {
    const { api, usuario } = await conDispositivo();
    await vencer(api);
    await llenarYEnviar(usuario);
    expect(document.activeElement).toBe(boton(PRESENTAR));
    cleanup();

    const otro = await conAna();
    await vencer(otro.api);
    await llenarYEnviar(otro.usuario);
    expect(document.activeElement).toBe(screen.getByRole('heading', { name: 'Dispositivo' }));
  });

  it('192: si entra otra persona, el ejercicio anterior se cierra y empieza otro', async () => {
    const { api, usuario, cerrarPuerto, anuncios } = await escribiendoAna();
    await vencer(api);
    api.responde.POST = () => json(201, sesionDe('Ana Ruiz', ID_LUIS)); // mismo nombre, otra persona
    await llenarYEnviar(usuario);
    expect(document.activeElement).toBe(titulo());
    expect(screen.queryByRole('application')).toBeNull();
    anuncios.length = 0;
    await pasar(3_000);
    expect(cerrarPuerto).toHaveBeenCalledTimes(1);
    expect(anuncios.some((a) => a.includes('desconectó'))).toBe(false);
  });

  it('193: F, D, S, J, K y L se escriben en el campo, y los botones siguen con el ejercicio', async () => {
    const { api, usuario, falso, anuncios } = await escribiendoAna();
    await vencer(api);
    await usuario.type(correo(), 'fdsjkl');
    expect(correo().value).toBe('fdsjkl');
    anuncios.length = 0;
    await pulsar(falso, 1);
    await adelantar(CIERRE_MS + 500);
    expect(anuncios.some((a) => /Correcto/i.test(a))).toBe(true);
    expect(document.activeElement).toBe(correo());
  });

  it.each([
    ['campos vacíos', null, /Escriba su correo/],
    ['401', () => problema(401, { detail: DETALLE_401 }), DETALLE_401],
    ['429', () => problema(429, { detail: DETALLE_429 }), DETALLE_429],
    ['sin red', sinRed, /No se pudo conectar con el servidor/],
  ])('218: si falla con %s, la práctica sigue igual', async (_, responder, texto) => {
    const { api, usuario, cerrarPuerto } = await conDispositivo();
    await vencer(api);
    if (responder) {
      api.responde.POST = responder;
      await llenarYEnviar(usuario);
    } else await usuario.click(within(otraVez()!).getByRole('button', { name: 'Entrar' }));
    await adelantar(100);
    expect(document.activeElement).toBe(resumen());
    expect(enResumen().getAllByText(texto).length).toBeGreaterThan(0);
    expect(boton(PRESENTAR)).toBeTruthy();
    expect(cerrarPuerto).not.toHaveBeenCalled();
    await sinFallasDeAxe();
  });

  it('190: con la voz, el aviso espera a que termine lo que suena', async () => {
    const sintesis = instalarSintesis(new SintesisFalsa());
    const { api } = await conAna({ modo: 'voz' });
    await pasar(1_600);
    expect(sintesis.sonando).toMatch(/dispositivo/);
    const antes = sintesis.sonando;
    await vencer(api);
    expect(sintesis.sonando).toBe(antes);
    sintesis.terminar();
    await adelantar(100);
    expect(sintesis.sonando).toBe(VENCIO);
  });

  it('190: si algo más urgente lo calla antes de oírse, se dice después', async () => {
    const { api, anuncios } = await conDispositivo();
    api.responde.GET = () => problema(401);
    await conElRelojQuieto(async () => {
      fireEvent(window, new Event('online'));
      await adelantar(0);
      fireEvent.click(boton(PRESENTAR)); // reemplaza al aviso antes de que salga
    });
    await pasar(5_000);
    expect(anuncios.filter((a) => a === VENCIO)).toHaveLength(1);
  });

  it('190: si el sitio se cierra antes de repetirlo, no queda nada programado', async () => {
    const narrar = vi.spyOn(Narrador.prototype, 'narrar');
    const { api } = await conDispositivo();
    api.responde.GET = () => problema(401);
    await conElRelojQuieto(async () => {
      fireEvent(window, new Event('online'));
      await adelantar(0);
      fireEvent.click(boton(PRESENTAR)); // también antes de que salga
    });
    await adelantar(100);
    expect(narrar.mock.calls.filter(([texto]) => texto === VENCIO)).toHaveLength(1);
    cleanup();
    await pasar(5_000);
    expect(narrar.mock.calls.filter(([texto]) => texto === VENCIO)).toHaveLength(1);
  });

  it('229: el foco que estaba en «Cerrar sesión» pasa a «Entrar otra vez»', async () => {
    const { api } = await conAna();
    cerrarSesion().focus();
    await vencer(api);
    expect(document.activeElement).toBe(screen.getByRole('heading', { name: 'Entrar otra vez' }));
  });

  it('229: también si estaba en la pregunta antes de salir', async () => {
    const { api, usuario } = await conDispositivo();
    await usuario.click(boton(PRESENTAR));
    await pasar(300);
    await usuario.click(cerrarSesion());
    await vencer(api);
    expect(document.activeElement).toBe(screen.getByRole('heading', { name: 'Entrar otra vez' }));
  });

  it('228: «Terminar la práctica» pregunta si hay avance, cierra el puerto y no llama a la API', async () => {
    const { api, usuario, cerrarPuerto, anuncios } = await escribiendoAna();
    await vencer(api);
    await usuario.type(correo(), CORREO);
    await usuario.click(boton('Terminar la práctica'));
    expect(document.activeElement?.textContent).toBe(PREGUNTA_TERMINAR);
    await sinFallasDeAxe();
    await usuario.click(boton('Seguir practicando'));
    expect(document.activeElement).toBe(boton('Terminar la práctica'));
    expect(hayPractica()).toBe(true);

    await usuario.click(boton('Terminar la práctica'));
    anuncios.length = 0;
    await usuario.click(boton('Terminar la práctica')); // el que confirma
    await pasar(2_500);
    expect(hayPractica()).toBe(false);
    expect(document.activeElement).toBe(titulo());
    expect(titulo().textContent).toBe('Entrar');
    expect(correo().value).toBe('');
    expect(window.location.pathname).toBe('/entrar');
    expect(cerrarPuerto).toHaveBeenCalledTimes(1);
    expect(api.veces('DELETE')).toBe(0);
    expect(anuncios).toEqual(['Se terminó la práctica.']);
  });

  it('228: mientras se entra otra vez no se puede terminar, y el problema no se pierde', async () => {
    const { api, usuario } = await conAna();
    await vencer(api);
    const lenta = pendiente();
    api.responde.POST = () => lenta.promesa;
    await llenarYEnviar(usuario);
    const terminar = boton('Terminar la práctica');
    expect(terminar.getAttribute('aria-disabled')).toBe('true');
    await usuario.click(terminar);
    expect(hayPractica()).toBe(true);
    lenta.resolver(problema(401, { detail: DETALLE_401 }));
    await adelantar(100);
    expect(document.activeElement).toBe(resumen());
    expect(terminar.getAttribute('aria-disabled')).toBe('false');
  });

  it('228: si la pregunta ya estaba abierta al enviar, confirmar tampoco termina', async () => {
    const { api, usuario } = await escribiendoAna();
    await vencer(api);
    await usuario.click(boton('Terminar la práctica'));
    api.responde.POST = () => pendiente().promesa;
    await llenarYEnviar(usuario);
    await usuario.click(boton('Terminar la práctica'));
    await adelantar(0);
    expect(hayPractica()).toBe(true);
  });

  it('228: sin avance no pregunta', async () => {
    const { api, usuario } = await conAna();
    await vencer(api);
    await usuario.click(boton('Terminar la práctica'));
    await adelantar(0);
    expect(titulo().textContent).toBe('Entrar');
  });
});

it('227: consultar con la práctica abierta no la reemplaza en ningún momento', async () => {
  const { api, anuncios } = await conDispositivo();
  await pasar(500);
  anuncios.length = 0;
  const dispositivo = screen.getByRole('region', { name: 'Dispositivo' });
  api.responde.GET = () => pendiente().promesa;
  await consultarOtraVez();
  await pasar(3_000);
  expect(screen.queryByText('Comprobando la sesión…')).toBeNull();
  api.responde.GET = sinRed;
  await consultarOtraVez();
  expect(screen.getByRole('region', { name: 'Dispositivo' })).toBe(dispositivo);
  expect(screen.getByText('Ana Ruiz')).toBeTruthy();
  await pasar(2_000);
  expect(anuncios).toEqual([]);
});

it('196: si en otra pestaña entró otra persona, empieza su práctica', async () => {
  const { api, anuncios } = await conAna();
  await pasar(2_000);
  anuncios.length = 0;
  conSesion('Luis Peña', ID_LUIS)(api);
  await consultarOtraVez();
  expect(screen.getByText('Luis Peña')).toBeTruthy();
  expect(document.activeElement).toBe(titulo());
  expect(anuncios).toEqual(['Entró como Luis Peña.']);
});

it('196: la pregunta que abrió una persona no sirve para cerrar la sesión de otra', async () => {
  const { api, usuario } = await conDispositivo();
  await usuario.click(boton(PRESENTAR));
  await pasar(300);
  await usuario.click(cerrarSesion());
  expect(screen.getByText(PREGUNTA)).toBeTruthy();
  conSesion('Luis Peña', ID_LUIS)(api);
  await consultarOtraVez();
  expect(screen.getByText('Luis Peña')).toBeTruthy();
  expect(screen.queryByText(PREGUNTA)).toBeNull();
  expect(cerrarSesion()).toBeTruthy();
  expect(document.activeElement).toBe(titulo());
});

describe('si el navegador guarda la página y después la recupera', () => {
  const transicion = (tipo: 'pagehide' | 'pageshow') =>
    fireEvent(window, new PageTransitionEvent(tipo, { persisted: true }));

  it.each([
    ['con el lector', 'lector' as const],
    ['con la voz', 'voz' as const],
  ])('208: %s, el nombre no se ve hasta que la API lo confirma', async (_caso, modo) => {
    instalarSintesis(new SintesisFalsa());
    const { api, usuario, container } = await conAna({ modo });
    await vencer(api);
    await llenarYEnviar(usuario); // queda escrito «Entró como Ana Ruiz.»
    await pasar(300);
    expect(container.textContent).toMatch(/Entró como Ana Ruiz/);
    const lenta = pendiente();
    api.responde.GET = () => lenta.promesa;
    transicion('pagehide');
    expect(container.textContent).not.toMatch(/Ana Ruiz/);
    transicion('pageshow');
    await pasar(300);
    expect(container.textContent).not.toMatch(/Ana Ruiz/);
    expect(hayPractica()).toBe(true);
    lenta.resolver(json(200, sesionDe()));
    await pasar(300);
    expect(screen.getByText('Ana Ruiz')).toBeTruthy();
    expect(cerrarSesion()).toBeTruthy();
  });

  it('208: sin sesión pide entrar otra vez, y sin red el nombre sigue oculto', async () => {
    const { api, container } = await conAna();
    api.responde.GET = sinRed;
    transicion('pagehide');
    transicion('pageshow');
    await pasar(300);
    expect(container.textContent).not.toMatch(/Ana Ruiz/);
    expect(hayPractica()).toBe(true);
    await vencer(api);
    expect(otraVez()).toBeTruthy();
    expect(hayPractica()).toBe(true);
  });

  it('208: una consulta anterior a guardarla no confirma el nombre', async () => {
    const { api, container } = await conAna();
    const anterior = pendiente();
    api.responde.GET = () => anterior.promesa;
    fireEvent(window, new Event('online'));
    await adelantar(0);
    transicion('pagehide');
    const nueva = pendiente();
    api.responde.GET = () => nueva.promesa;
    transicion('pageshow');
    anterior.resolver(json(200, sesionDe()));
    await pasar(300);
    expect(api.veces('GET')).toBe(3);
    expect(container.textContent).not.toMatch(/Ana Ruiz/);
    nueva.resolver(problema(401));
    await pasar(300);
    expect(otraVez()).toBeTruthy();
  });

  it('190: el aviso que faltaba espera también si otra consulta reemplaza a la primera', async () => {
    const { api, anuncios } = await conDispositivo();
    api.responde.GET = () => problema(401);
    fireEvent(window, new Event('online'));
    await adelantar(0);
    transicion('pagehide');
    const segunda = pendiente();
    api.responde.GET = () => segunda.promesa;
    transicion('pageshow');
    await pasar(1_100);
    fireEvent(window, new Event('online'));
    await pasar(5_000);
    expect(anuncios).not.toContain(VENCIO);
    segunda.resolver(json(200, sesionDe()));
    await pasar(5_000);
    expect(anuncios).not.toContain(VENCIO);
  });

  it('190: si se guarda otra vez o el sitio se cierra, el aviso no sale', async () => {
    const narrar = vi.spyOn(Narrador.prototype, 'narrar');
    const avisos = () => narrar.mock.calls.filter(([texto]) => texto === VENCIO).length;
    const { api } = await conDispositivo();
    api.responde.GET = () => problema(401);
    fireEvent(window, new Event('online'));
    await adelantar(0);
    transicion('pagehide');
    expect(avisos()).toBe(1);
    transicion('pageshow');
    transicion('pagehide');
    await pasar(5_000);
    expect(avisos()).toBe(1);
    transicion('pageshow');
    cleanup();
    await pasar(5_000);
    expect(avisos()).toBe(1);
  });

  it('190: si al recuperarla ya no hay sesión, lo dice una sola vez', async () => {
    const { api, anuncios } = await conAna();
    await pasar(2_000);
    api.responde.GET = () => problema(401);
    transicion('pagehide');
    transicion('pageshow');
    await pasar(8_000);
    expect(anuncios.filter((a) => a === VENCIO)).toHaveLength(1);
  });

  it('190: el aviso que faltaba espera a la consulta, y no sale si la sesión ya está abierta', async () => {
    const { api, usuario, anuncios } = await conDispositivo();
    api.responde.GET = () => problema(401);
    fireEvent(window, new Event('online'));
    await adelantar(0);
    transicion('pagehide'); // antes de que salga
    await pasar(5_000);
    expect(anuncios).not.toContain(VENCIO);
    const lenta = pendiente();
    api.responde.GET = () => lenta.promesa;
    transicion('pageshow');
    await pasar(5_000);
    expect(anuncios).not.toContain(VENCIO);
    lenta.resolver(problema(401));
    await pasar(5_000);
    expect(anuncios.filter((a) => a === VENCIO)).toHaveLength(1);

    await llenarYEnviar(usuario);
    await vencer(api);
    anuncios.length = 0;
    transicion('pagehide');
    conSesion()(api);
    transicion('pageshow');
    await pasar(5_000);
    expect(anuncios).not.toContain(VENCIO);
  });
});

describe('salir', () => {
  it('197: cierra la sesión, la práctica y el puerto, y muestra la entrada limpia', async () => {
    const { api, usuario, falso, cerrarPuerto, anuncios } = await escribiendoAna();
    await usuario.click(cerrarSesion());
    await usuario.click(boton('Cerrar la sesión'));
    await adelantar(0);
    expect(api.veces('DELETE')).toBe(1);
    expect(titulo().textContent).toBe('Entrar'); // sin esperar a que la celda baje
    expect(document.activeElement).toBe(titulo());
    expect(window.location.pathname).toBe('/entrar');
    expect(screen.queryByText('Ana Ruiz')).toBeNull();
    expect(correo().value + contrasena().value).toBe('');
    anuncios.length = 0;
    await pasar(3_000);
    expect(falso.celda).toBe(0);
    expect(cerrarPuerto).toHaveBeenCalledTimes(1);
    expect(anuncios).toEqual([SALIO]);
  });

  it('206: igual si la sesión ya había vencido en el servidor', async () => {
    const { usuario, anuncios } = await conAna();
    await usuario.click(cerrarSesion());
    await pasar(500);
    expect(titulo().textContent).toBe('Entrar');
    expect(anuncios.at(-1)).toBe(SALIO);
  });

  it.each([
    ['sin red', sinRed, /^No se pudo confirmar que la sesión se cerró/],
    [
      '500',
      () => problema(500, { detail: 'interno' }),
      /^El servidor tuvo un problema y la sesión/,
    ],
    ['429', () => problema(429, { detail: DETALLE_429 }), DETALLE_429],
  ])('203: con %s la práctica sigue igual y el foco no se mueve', async (_, responder, texto) => {
    const { api, usuario, cerrarPuerto, anuncios } = await conDispositivo();
    api.responde.DELETE = responder;
    await usuario.click(cerrarSesion());
    await pasar(500);
    expect(anuncios.at(-1)).toMatch(texto);
    expect(document.activeElement).toBe(cerrarSesion());
    expect(cerrarSesion().getAttribute('aria-disabled')).toBe('false');
    expect(screen.getByText('Ana Ruiz')).toBeTruthy();
    expect(boton(PRESENTAR)).toBeTruthy();
    expect(cerrarPuerto).not.toHaveBeenCalled();
    api.responde.DELETE = sinContenido;
    await usuario.click(cerrarSesion());
    await pasar(300);
    expect(titulo().textContent).toBe('Entrar');
  });

  it('204 y 205: tarda y se activa dos veces: una petición, un aviso y, a los 15 s, el problema', async () => {
    const { api, usuario, anuncios } = await conAna();
    await pasar(2_000);
    anuncios.length = 0;
    api.responde.DELETE = () => pendiente().promesa;
    await usuario.dblClick(cerrarSesion());
    await pasar(5_000);
    expect(api.veces('DELETE')).toBe(1);
    expect(anuncios).toEqual(['Cerrando la sesión…']);
    expect(document.activeElement).toBe(cerrarSesion());
    expect(cerrarSesion().getAttribute('aria-disabled')).toBe('true');
    await pasar(10_500);
    expect(anuncios.at(-1)).toMatch(/^No se pudo confirmar/);
  });

  it('203: si la API responde algo que no se entiende, no pide revisar la conexión', async () => {
    const { api, usuario, anuncios } = await conAna();
    api.responde.DELETE = () => json(200, {});
    await usuario.click(cerrarSesion());
    await pasar(500);
    expect(anuncios.at(-1)).toMatch(
      /^El servidor tuvo un problema y la sesión puede seguir abierta/,
    );
    expect(hayPractica()).toBe(true);
  });

  it('204: si el intento se ignora, no queda dicho «Cerrando la sesión…»', async () => {
    vi.spyOn(Sesion.prototype, 'salir').mockResolvedValue({ tipo: 'ignorada' });
    const sintesis = instalarSintesis(new SintesisFalsa());
    const { usuario } = await conAna({ modo: 'voz' });
    await pasar(1_600);
    sintesis.terminar();
    await usuario.click(cerrarSesion());
    await adelantar(200);
    expect(screen.queryByText('Cerrando la sesión…')).toBeNull();
    expect(sintesis.sonando).not.toBe('Cerrando la sesión…');
  });

  it('209: con avance pregunta antes, y al cancelar vuelve a «Cerrar sesión»', async () => {
    const { api, usuario, anuncios } = await conDispositivo();
    await completarLectura(usuario);
    await pasar(300);
    anuncios.length = 0;
    await usuario.click(cerrarSesion());
    expect(document.activeElement?.textContent).toBe(PREGUNTA);
    const grupo = screen.getByRole('group', { name: PREGUNTA });
    expect(
      within(grupo)
        .getAllByRole('button')
        .map((b) => b.textContent),
    ).toEqual(['Seguir practicando', 'Cerrar la sesión']);
    await sinFallasDeAxe();
    await pasar(300);
    expect(anuncios).toEqual([]); // el lector la lee al recibir el foco
    await usuario.click(boton('Seguir practicando'));
    expect(document.activeElement).toBe(cerrarSesion());
    expect(api.veces('DELETE')).toBe(0);
    expect(area()).toBeTruthy();
  });

  it('214: con la voz dice la pregunta, la salida y la entrada, en ese orden', async () => {
    const sintesis = instalarSintesis(new SintesisFalsa());
    sintesis.terminaSola = true;
    const { usuario } = await conDispositivo({ modo: 'voz' });
    await usuario.click(boton(PRESENTAR));
    await pasar(500);
    sintesis.dichas.length = 0;
    await usuario.click(cerrarSesion());
    await pasar(100);
    await usuario.click(boton('Cerrar la sesión'));
    await pasar(3_000);
    expect(sintesis.dichas.filter((d) => d !== 'Cerrando la sesión…')).toEqual([
      PREGUNTA,
      SALIO,
      'Para entrar, escriba su correo y su contraseña.',
    ]);
  });

  it('215: axe no reporta fallas con la sesión abierta ni vencida', async () => {
    const { api } = await conDispositivo();
    await sinFallasDeAxe();
    await vencer(api);
    await sinFallasDeAxe();
  });
});
