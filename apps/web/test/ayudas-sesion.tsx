// Ayudas de las pruebas de entrar, salir y navegar (RF-56): el sitio como en el build, con la API falsa.
import { StrictMode } from 'react';
import { fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { vi } from 'vitest';
import { App } from '../src/App';
import type { ModoNarracion } from '../src/narracion/preferencia';
import { ApiFalsa, instalarApi, json, sesionDe, sinSesion } from './api-falsa';
import {
  adelantar,
  completarLectura,
  conectarDispositivo,
  puertoFalso,
  registrarCadaAnuncio,
  simularSerial,
  type Usuario,
} from './ayudas';

export const CORREO = 'ana@ejemplo.test';
export const CONTRASENA = ' clave con espacios ';
export const TITULO_PRACTICA = 'Práctica de lectoescritura Braille';

interface Opciones {
  api?: (api: ApiFalsa) => void;
  modo?: ModoNarracion | null;
  ruta?: string;
  /** Como con `pnpm dev`: se practica sin entrar. */
  desarrollo?: boolean;
  estricto?: boolean;
  firmware?: Parameters<typeof puertoFalso>[0];
}

export function abrir({
  api: preparar,
  modo = 'lector',
  ruta = '/',
  desarrollo = false,
  estricto = false,
  firmware = {},
}: Opciones = {}) {
  const api = new ApiFalsa();
  preparar?.(api);
  instalarApi(api);
  if (modo === null) localStorage.removeItem('braille.narracion');
  else localStorage.setItem('braille.narracion', modo);
  window.history.replaceState(null, '', ruta);
  const usuario = userEvent.setup();
  const { falso, puerto, abrir: abrirPuerto } = puertoFalso(firmware);
  const cerrarPuerto = vi.spyOn(puerto, 'close');
  simularSerial(() => Promise.resolve(puerto), [puerto]);
  const app = <App permitirSimulador={false} permitirSinEntrar={desarrollo} />;
  const { container } = render(estricto ? <StrictMode>{app}</StrictMode> : app);
  const anuncios = registrarCadaAnuncio(screen.getByRole('status'));
  return { api, usuario, falso, abrirPuerto, cerrarPuerto, anuncios, container };
}

export const conSesion =
  (...datos: Parameters<typeof sesionDe>) =>
  (api: ApiFalsa) => {
    api.responde.GET = () => json(200, sesionDe(...datos));
  };

/** El sitio con la sesión de Ana abierta y la primera consulta respondida. */
export async function conAna(opciones: Opciones = {}) {
  const todo = abrir({ api: conSesion(), ...opciones });
  await adelantar(0);
  return todo;
}
export async function conDispositivo(opciones: Opciones = {}) {
  const todo = await conAna(opciones);
  await conectarDispositivo(todo.usuario);
  return todo;
}
/** Con la escritura abierta y una letra levantada. */
export async function escribiendoAna(opciones: Opciones = {}) {
  const todo = await conDispositivo(opciones);
  await completarLectura(todo.usuario);
  await adelantar(100);
  todo.falso.recibidos.length = 0;
  return todo;
}

/** Vence la sesión: la consulta que sigue dice que no hay. */
export async function vencer(api: ApiFalsa) {
  api.responde.GET = sinSesion;
  await consultarOtraVez();
}
export async function consultarOtraVez() {
  fireEvent(window, new Event('online'));
  await adelantar(200);
}

export const correo = () => screen.getByLabelText<HTMLInputElement>('Correo');
export const contrasena = () => screen.getByLabelText<HTMLInputElement>('Contraseña');
export const titulo = () => screen.getByRole('heading', { level: 1 });
export const resumen = () => screen.getByRole('group', { name: 'No se pudo entrar' });
export const enResumen = () => within(resumen());
export const enlacesDelResumen = () =>
  enResumen()
    .queryAllByRole('link')
    .map((e) => e.textContent);
export const botonEntrar = () => screen.getByRole('button', { name: 'Entrar' });
export const hayPractica = () => screen.queryByRole('region', { name: 'Dispositivo' }) !== null;

export async function llenarYEnviar(usuario: Usuario, clave = CONTRASENA) {
  await usuario.clear(correo());
  await usuario.type(correo(), CORREO);
  await usuario.clear(contrasena());
  await usuario.type(contrasena(), clave);
  await usuario.click(botonEntrar());
  await adelantar(0);
}
