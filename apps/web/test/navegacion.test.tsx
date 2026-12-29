// Direcciones, Atrás y Adelante: casos 208, 211 a 213, 216, 223 y 226 (RF-56, ADR-0027).
import { cleanup, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { pendiente, sinRed, type ApiFalsa } from './api-falsa';
import { NOMBRE_BOTON_CONECTAR, adelantar, conectarDispositivo, usarRelojSimulado } from './ayudas';
import { pasar } from './ayudas-escritura';
import { PRESENTAR, boton } from './ayudas-modulo';
import {
  TITULO_PRACTICA,
  abrir,
  conAna,
  conDispositivo,
  conSesion,
  correo,
  hayPractica,
  llenarYEnviar,
  titulo,
  vencer,
} from './ayudas-sesion';

vi.setConfig({ testTimeout: 30_000 });
usarRelojSimulado();
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const direccion = () => window.location.pathname;
/** jsdom cambia de paso en una tarea aparte. */
async function mover(pasos: number) {
  const llego = new Promise((r) => window.addEventListener('popstate', r, { once: true }));
  window.history.go(pasos);
  await pasar(50);
  await llego;
  await pasar(50);
}
/** Deja un paso en el historial, como quien escribe la dirección o sigue un enlace viejo. */
const agregarPaso = (ruta: string) => window.history.pushState(null, '', ruta);

it.each([
  ['/entrar', conSesion(), '/', TITULO_PRACTICA],
  ['/no-existe', conSesion(), '/', TITULO_PRACTICA],
  ['/', undefined, '/entrar', 'Entrar'],
  ['/no-existe', undefined, '/entrar', 'Entrar'],
])('213: al abrir %s, la dirección se corrige según la sesión', async (ruta, api, queda, h1) => {
  abrir({ ruta, ...(api && { api }) });
  await adelantar(0);
  expect(direccion()).toBe(queda);
  expect(titulo().textContent).toBe(h1);
});

it('212: entrar reemplaza la dirección: Atrás no vuelve al formulario', async () => {
  const antes = window.history.length;
  const { usuario } = abrir({ ruta: '/entrar' });
  await adelantar(0);
  await llenarYEnviar(usuario);
  expect(direccion()).toBe('/');
  expect(window.history.length).toBe(antes);
});

it.each(['abierta', 'vencida'])(
  '223: con la sesión %s, Atrás hacia /entrar no desmonta la práctica ni mueve el foco',
  async (sesion) => {
    const { api, abrirPuerto, cerrarPuerto } = await conDispositivo({ ruta: '/entrar' });
    if (sesion === 'vencida') await vencer(api);
    window.history.replaceState(window.history.state, '', '/entrar');
    agregarPaso('/');
    const dispositivo = screen.getByRole('region', { name: 'Dispositivo' });
    boton(PRESENTAR).focus();
    await mover(-1);
    expect(direccion()).toBe('/');
    expect(screen.getByRole('region', { name: 'Dispositivo' })).toBe(dispositivo);
    expect(document.activeElement).toBe(boton(PRESENTAR));
    expect(abrirPuerto).toHaveBeenCalledTimes(1);
    expect(cerrarPuerto).not.toHaveBeenCalled();
  },
);

it('208: después de salir, Atrás no trae la práctica ni el nombre', async () => {
  const { usuario } = await conAna();
  window.history.replaceState(window.history.state, '', '/');
  agregarPaso('/');
  await usuario.click(boton('Cerrar sesión'));
  await adelantar(0);
  await mover(-1);
  expect(hayPractica()).toBe(false);
  expect(screen.queryByText('Ana Ruiz')).toBeNull();
  expect(direccion()).toBe('/entrar');
  expect(document.activeElement).toBe(titulo());
});

it('211: hay un solo encabezado principal en cada pantalla', async () => {
  const { usuario } = await conAna();
  expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
  await usuario.click(boton('Cerrar sesión'));
  await adelantar(0);
  expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
});

describe('en desarrollo, sin entrar', () => {
  it.each([
    ['no responde', (api: ApiFalsa) => (api.responde.GET = () => pendiente().promesa)],
    ['está apagada', (api: ApiFalsa) => (api.responde.GET = sinRed)],
  ])('216: la práctica se abre aunque la API %s, sin avisos de la sesión', async (_, api) => {
    const { anuncios } = abrir({ desarrollo: true, api: (a) => void api(a) });
    expect(hayPractica()).toBe(true);
    expect(screen.getByRole('link', { name: 'Entrar' })).toBeTruthy();
    await pasar(3_000);
    expect(anuncios.some((a) => /sesión/.test(a))).toBe(false);
  });

  it('en el build no hay cómo practicar sin entrar', async () => {
    abrir();
    await adelantar(0);
    expect(hayPractica()).toBe(false);
    expect(screen.queryByRole('link', { name: 'Entrar' })).toBeNull();
  });

  it('216: al abrir /entrar se ve la entrada', async () => {
    abrir({ desarrollo: true, ruta: '/entrar' });
    await adelantar(0);
    expect(correo()).toBeTruthy();
    expect(hayPractica()).toBe(false);
  });

  it('226: «Entrar» cierra la práctica y el puerto; Atrás abre una nueva y Adelante no la quita', async () => {
    const { api, usuario, abrirPuerto, cerrarPuerto, anuncios } = abrir({ desarrollo: true });
    await adelantar(0);
    await conectarDispositivo(usuario);
    anuncios.length = 0;
    await usuario.click(screen.getByRole('link', { name: 'Entrar' }));
    await pasar(500);
    expect(direccion()).toBe('/entrar');
    expect(titulo().textContent).toBe('Entrar');
    expect(document.activeElement).toBe(titulo());
    expect(cerrarPuerto).toHaveBeenCalledTimes(1);
    expect(api.veces('DELETE')).toBe(0);
    expect(anuncios).toEqual([]);

    await mover(-1);
    expect(direccion()).toBe('/');
    expect(boton(NOMBRE_BOTON_CONECTAR)).toBeTruthy(); // es otra práctica: hay que conectar
    await conectarDispositivo(usuario);
    expect(abrirPuerto).toHaveBeenCalledTimes(2);
    await mover(1);
    expect(direccion()).toBe('/');
    expect(boton(PRESENTAR)).toBeTruthy();
    expect(cerrarPuerto).toHaveBeenCalledTimes(1);
  });

  it('al salir va a la entrada y no abre otra práctica', async () => {
    const { usuario } = await conAna({ desarrollo: true });
    expect(screen.queryByRole('link', { name: 'Entrar' })).toBeNull();
    await usuario.click(boton('Cerrar sesión'));
    await pasar(300);
    expect(hayPractica()).toBe(false);
    expect(direccion()).toBe('/entrar');
  });
});
