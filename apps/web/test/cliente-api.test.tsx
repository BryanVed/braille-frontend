// El cliente de la API (ADR-0027): qué envía y cómo dice lo que pasó. Casos 172, 176 a 183, 187 y 189.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TIEMPO_MAXIMO_MS } from '../src/api/cliente';
import { consultarSesion, entrar, salir } from '../src/api/sesion-acceso';
import {
  DETALLE_401,
  DETALLE_429,
  ID_ANA,
  instalarApi,
  json,
  pendiente,
  problema,
  sesionDe,
  sinRed,
  type ApiFalsa,
} from './api-falsa';

const RUTA = 'http://localhost:3000/v1/sesion-acceso';
const DATOS = { correo: 'ana@ejemplo.test', contrasena: '  clave con espacios  ' };

let api: ApiFalsa;
beforeEach(() => {
  api = instalarApi();
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('lo que envía', () => {
  it('entrar: POST con la cookie y la contraseña tal como se escribió (187)', async () => {
    await entrar(DATOS);

    expect(api.peticiones).toHaveLength(1);
    expect(api.peticiones[0]).toMatchObject({ metodo: 'POST', ruta: RUTA, cuerpo: DATOS });
    expect(api.peticiones[0]!.opciones).toMatchObject({
      credentials: 'include',
      headers: { 'content-type': 'application/json' },
    });
  });

  it('consultar y salir: sin cuerpo ni tipo de contenido, y sin usar la caché', async () => {
    await consultarSesion();
    await salir();

    expect(api.peticiones.map((p) => [p.metodo, p.ruta, p.cuerpo])).toEqual([
      ['GET', RUTA, undefined],
      ['DELETE', RUTA, undefined],
    ]);
    for (const { opciones } of api.peticiones) {
      expect(opciones).toMatchObject({ credentials: 'include', cache: 'no-store' });
      expect(opciones.headers).toBeUndefined();
    }
  });
});

describe('cuando la API acepta', () => {
  it('devuelve la sesión y descarta los campos que el sitio no conoce', async () => {
    api.responde.GET = () => json(200, { ...sesionDe(), campoNuevo: 1 });
    expect(await consultarSesion()).toEqual({ tipo: 'bien', datos: sesionDe() });
  });

  it.each(['ESTUDIANTE', 'TUTOR', 'ADMINISTRADOR'])('acepta el rol %s', async (rol) => {
    api.responde.GET = () => json(200, { ...sesionDe(), roles: [rol] });
    expect((await consultarSesion()).tipo).toBe('bien');
  });

  it('salir solo está bien con 204: otra respuesta no confirma que se cerró', async () => {
    for (const estado of [200, 202]) {
      api.responde.DELETE = () => new Response(null, { status: estado });
      expect((await salir()).tipo).toBe('respuesta inválida');
    }
  });

  it('salir no espera un cuerpo', async () => {
    expect((await salir()).tipo).toBe('bien');
  });

  it.each([
    ['sin nombre', { ...sesionDe(), usuario: { id: ID_ANA } }],
    ['con un rol desconocido', { ...sesionDe(), roles: ['OTRO'] }],
    ['sin roles', { ...sesionDe(), roles: [] }],
    ['con segundos que no son un número', { ...sesionDe(), segundosParaLimite: 'mucho' }],
    ['con otra cosa', []],
  ])('una sesión %s es una respuesta inválida (172)', async (_caso, cuerpo) => {
    api.responde.GET = () => json(200, cuerpo);
    expect(await consultarSesion()).toEqual({ tipo: 'respuesta inválida' });
  });

  it('un 200 que no es JSON es una respuesta inválida (172)', async () => {
    api.responde.GET = () => new Response('<html>', { status: 200 });
    expect(await consultarSesion()).toEqual({ tipo: 'respuesta inválida' });
  });
});

describe('cuando la API rechaza', () => {
  it.each([
    [401, DETALLE_401],
    [403, 'Su cuenta espera la aprobación de un administrador.'],
    [429, DETALLE_429],
  ])('%i: trae el estado y el texto de la API', async (estado, detail) => {
    api.responde.POST = () => problema(estado, { detail });
    expect(await entrar(DATOS)).toEqual({
      tipo: 'rechazada',
      estado,
      detalle: detail,
      errores: [],
    });
  });

  it('400: trae el mensaje de cada campo (176)', async () => {
    const errores = [{ campo: 'correo', mensaje: 'Escriba un correo válido.' }];
    api.responde.POST = () => problema(400, { errores });
    expect(await entrar(DATOS)).toMatchObject({ tipo: 'rechazada', estado: 400, errores });
  });

  it.each([
    ['sin detalle', () => problema(500)],
    ['que no es Problem Details', () => new Response('<h1>502</h1>', { status: 502 })],
    ['con otra forma', () => problema(500, { detail: 7, errores: 'no' })],
  ])('un error %s no rompe nada y no inventa un texto (182)', async (_caso, responder) => {
    api.responde.POST = responder;
    expect(await entrar(DATOS)).toMatchObject({ tipo: 'rechazada', detalle: null, errores: [] });
  });
});

describe('cuando no hay respuesta', () => {
  it('sin red o con un origen no permitido (181)', async () => {
    api.responde.POST = sinRed;
    expect(await entrar(DATOS)).toEqual({ tipo: 'sin respuesta' });
  });

  it('se corta mientras llega el cuerpo (184)', async () => {
    const cortado = new ReadableStream({ start: (c) => c.error(new TypeError('network error')) });
    api.responde.POST = () => new Response(cortado, { status: 201 });
    expect(await entrar(DATOS)).toEqual({ tipo: 'sin respuesta' });
  });

  it('a los 15 s la cancela (183)', async () => {
    vi.useFakeTimers();
    api.responde.POST = () => pendiente().promesa;
    let resultado: unknown = null;
    void entrar(DATOS).then((r) => (resultado = r));

    await vi.advanceTimersByTimeAsync(TIEMPO_MAXIMO_MS - 1);
    expect(TIEMPO_MAXIMO_MS).toBe(15_000);
    expect(resultado).toBeNull();
    await vi.advanceTimersByTimeAsync(1);
    expect(resultado).toEqual({ tipo: 'sin respuesta' });
    expect(api.peticiones[0]!.opciones.signal!.aborted).toBe(true);
  });

  it('si la cancela el sitio, lo dice aparte: no es una falla (173)', async () => {
    api.responde.GET = () => pendiente().promesa;
    const control = new AbortController();
    const resultado = consultarSesion(control.signal);
    control.abort();
    expect(await resultado).toEqual({ tipo: 'cancelada' });
  });

  it('si ya estaba cancelada, no llama a la API', async () => {
    expect(await consultarSesion(AbortSignal.abort())).toEqual({ tipo: 'cancelada' });
    expect(api.peticiones).toHaveLength(0);
  });

  it('al terminar no deja un temporizador', async () => {
    vi.useFakeTimers();
    await consultarSesion();
    expect(vi.getTimerCount()).toBe(0);
  });
});

it('no escribe nada en la consola ni en el navegador, tampoco si falla (189)', async () => {
  const espias = (['log', 'warn', 'error', 'info', 'debug'] as const).map((m) =>
    vi.spyOn(console, m),
  );
  const guardado = JSON.stringify({ ...localStorage });
  for (const responder of [() => problema(500), sinRed]) {
    api.responde.POST = responder;
    await entrar(DATOS);
  }
  espias.forEach((espia) => expect(espia).not.toHaveBeenCalled());
  expect(JSON.stringify({ ...localStorage })).toBe(guardado);
});
