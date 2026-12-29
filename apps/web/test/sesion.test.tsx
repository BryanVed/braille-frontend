// Qué sabe el sitio de la sesión, cuándo la consulta y de quién es la práctica (ADR-0027). Sin pantalla.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Sesion, type Novedad } from '../src/sesion/sesion';
import {
  DETALLE_401,
  DETALLE_429,
  ID_LUIS,
  instalarApi,
  json,
  pendiente,
  problema,
  sesionDe,
  sinRed,
  sinSesion,
  type ApiFalsa,
} from './api-falsa';

const DATOS = { correo: 'ana@ejemplo.test', contrasena: 'secreta' };
const abierta =
  (...datos: Parameters<typeof sesionDe>) =>
  () =>
    json(200, sesionDe(...datos));

let api: ApiFalsa;
let visible: DocumentVisibilityState;
beforeEach(() => {
  vi.useFakeTimers();
  api = instalarApi();
  visible = 'visible';
  vi.spyOn(document, 'visibilityState', 'get').mockImplementation(() => visible);
});
const detener: (() => void)[] = [];
afterEach(() => {
  detener.splice(0).forEach((d) => d());
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const pasar = (ms = 0) => vi.advanceTimersByTimeAsync(ms);

/** Deja la sesión escuchando, con la primera consulta ya respondida. */
async function crear(sinEntrar = false) {
  const novedades: Novedad[] = [];
  /** Lo que ya se sabía cuando se pidió cerrar la práctica. */
  const cierres: (string | null | undefined)[] = [];
  const sesion: Sesion = new Sesion({
    sinEntrar,
    cerrarPractica: () => cierres.push(sesion.instantanea.practica?.de),
    alOcurrir: (novedad) => novedades.push(novedad),
  });
  detener.push(sesion.iniciar());
  await pasar();
  return {
    sesion,
    novedades,
    cierres,
    estado: () => sesion.instantanea.estado,
    practica: () => sesion.instantanea.practica,
  };
}
async function conAna(segundos?: number) {
  api.responde.GET = abierta('Ana Ruiz', undefined, segundos);
  const todo = await crear();
  expect(todo.estado()).toMatchObject({ tipo: 'abierta', persona: { nombre: 'Ana Ruiz' } });
  return todo;
}
async function volverALaPestana() {
  visible = 'hidden';
  document.dispatchEvent(new Event('visibilitychange'));
  await pasar();
  visible = 'visible';
  document.dispatchEvent(new Event('visibilitychange'));
  await pasar();
}

describe('al abrir el sitio', () => {
  it('166: sin sesión, no hay práctica ni nada que decir', async () => {
    const { estado, practica, novedades } = await crear();
    expect(estado()).toEqual({ tipo: 'sin sesión' });
    expect(practica()).toBeNull();
    expect(novedades).toEqual([]);
  });

  it('168: con la sesión abierta, hay práctica y no se repite «Entró como…»', async () => {
    const { practica, novedades } = await conAna();
    expect(practica()).not.toBeNull();
    expect(novedades).toEqual([]);
  });

  it('170: mientras tarda, está consultando', async () => {
    api.responde.GET = () => pendiente().promesa;
    const { estado } = await crear();
    expect(estado()).toEqual({ tipo: 'consultando' });
  });

  it.each([
    ['sin red', sinRed, 'red'],
    ['500', () => problema(500), 'servidor'],
    ['429', () => problema(429, { detail: DETALLE_429 }), 'servidor'],
    ['una forma inesperada (172)', () => json(200, {}), 'servidor'],
  ] as const)('171: %s no es «sin sesión»', async (_caso, responder, motivo) => {
    api.responde.GET = responder;
    const { estado, practica } = await crear();
    expect(estado()).toEqual({ tipo: 'sin respuesta', motivo });
    expect(practica()).toBeNull();
  });

  it('171: al reintentar y encontrar la sesión, la dice', async () => {
    api.responde.GET = sinRed;
    const { sesion, estado, novedades } = await crear();
    api.responde.GET = abierta();
    await sesion.consultar();
    expect(estado().tipo).toBe('abierta');
    expect(novedades).toEqual([{ tipo: 'había', nombre: 'Ana Ruiz' }]);
  });

  it('173: con el montaje doble de StrictMode, la primera consulta se cancela y no cambia nada', async () => {
    const primera = pendiente();
    api.responde.GET = () => primera.promesa;
    const sesion = new Sesion({ sinEntrar: false, cerrarPractica: vi.fn(), alOcurrir: vi.fn() });
    sesion.iniciar()();
    expect(api.peticiones[0]!.opciones.signal!.aborted).toBe(true);
    api.responde.GET = sinSesion;
    detener.push(sesion.iniciar());
    primera.resolver(json(200, sesionDe()));
    await pasar();
    expect(sesion.instantanea.estado).toEqual({ tipo: 'sin sesión' });
    expect(api.veces('GET')).toBe(2);
  });

  it('al dejar de escuchar no queda ningún temporizador ni se consulta más', async () => {
    const { estado } = await conAna();
    detener.splice(0).forEach((d) => d());
    window.dispatchEvent(new Event('online'));
    await volverALaPestana();
    expect(api.veces('GET')).toBe(1);
    expect(vi.getTimerCount()).toBe(0);
    expect(estado().tipo).toBe('abierta');
  });
});

describe('entrar', () => {
  it('174: abre la práctica y dice quién entró', async () => {
    const { sesion, estado, practica, novedades } = await crear();
    expect(await sesion.entrar(DATOS)).toEqual({ tipo: 'entró' });
    expect(estado()).toMatchObject({ tipo: 'abierta', persona: { nombre: 'Ana Ruiz' } });
    expect(practica()).not.toBeNull();
    expect(novedades).toEqual([{ tipo: 'entró', nombre: 'Ana Ruiz' }]);
  });

  it.each([400, 401, 403, 429, 500])('%i: devuelve el rechazo y no cambia nada', async (codigo) => {
    api.responde.POST = () => problema(codigo, { detail: DETALLE_401 });
    const { sesion, estado, novedades } = await crear();
    expect(await sesion.entrar(DATOS)).toMatchObject({ tipo: 'rechazada', estado: codigo });
    expect(estado()).toEqual({ tipo: 'sin sesión' });
    expect(novedades).toEqual([]);
    expect(api.veces('GET')).toBe(1);
  });

  it('185: mientras se envía, otro intento se ignora', async () => {
    const lenta = pendiente();
    api.responde.POST = () => lenta.promesa;
    const { sesion } = await crear();
    const primero = sesion.entrar(DATOS);
    expect(await sesion.entrar(DATOS)).toEqual({ tipo: 'ignorada' });
    lenta.resolver(json(201, sesionDe()));
    expect(await primero).toEqual({ tipo: 'entró' });
    expect(api.veces('POST')).toBe(1);
  });

  it.each([
    ['se cortó', sinRed, 'sin respuesta'],
    ['llegó un 201 que no se entiende', () => json(201, {}), 'respuesta inválida'],
  ] as const)('184: si %s, consulta una vez', async (_caso, responder, tipo) => {
    api.responde.POST = responder;
    const { sesion, novedades } = await crear();
    expect(await sesion.entrar(DATOS)).toEqual({ tipo });
    expect(api.veces('GET')).toBe(2);
    expect(novedades).toEqual([]);

    api.responde.GET = abierta('Luis Mora', ID_LUIS);
    expect(await sesion.entrar(DATOS)).toEqual({ tipo: 'entró' });
    expect(novedades).toEqual([{ tipo: 'había', nombre: 'Luis Mora' }]);
  });

  it('183 y 184: a los 15 s se cancela y consulta', async () => {
    api.responde.POST = () => pendiente().promesa;
    const { sesion } = await crear();
    const resultado = sesion.entrar(DATOS);
    await pasar(15_000);
    expect(await resultado).toEqual({ tipo: 'sin respuesta' });
    expect(api.veces('GET')).toBe(2);
  });

  it('222: cancela la consulta que estaba en camino, y su respuesta tardía no cambia nada', async () => {
    const { sesion, estado } = await crear();
    const vieja = pendiente();
    api.responde.GET = () => vieja.promesa;
    void sesion.consultar();
    expect(await sesion.entrar(DATOS)).toEqual({ tipo: 'entró' });
    vieja.resolver(sinSesion());
    await pasar();
    expect(api.peticiones[1]!.opciones.signal!.aborted).toBe(true);
    expect(estado().tipo).toBe('abierta');
  });
});

describe('con la sesión abierta', () => {
  it('190: al vencer sigue la práctica y se dice una vez', async () => {
    const { estado, practica, novedades, cierres } = await conAna(60);
    const antes = practica();
    api.responde.GET = sinSesion;
    await pasar(61_000);
    expect(estado()).toEqual({ tipo: 'sin sesión' });
    expect(practica()).toBe(antes);
    expect(novedades).toEqual([{ tipo: 'venció' }]);
    expect(cierres).toEqual([]);
    await volverALaPestana();
    expect(novedades).toHaveLength(1);
  });

  it('191: si entra otra vez la misma persona, la práctica es la misma', async () => {
    const { sesion, practica, novedades, cierres } = await conAna(60);
    const antes = practica();
    api.responde.GET = sinSesion;
    await pasar(61_000);
    api.responde.POST = () => json(201, sesionDe('Ana R.')); // el mismo id con otro nombre
    await sesion.entrar(DATOS);
    expect(practica()).toBe(antes);
    expect(cierres).toEqual([]);
    expect(novedades.at(-1)).toEqual({ tipo: 'entró', nombre: 'Ana R.' });
  });

  it('192: si entra otra persona, primero se cierra la práctica y después empieza otra', async () => {
    const { sesion, practica, cierres, novedades } = await conAna(60);
    const antes = practica()!;
    api.responde.GET = sinSesion;
    await pasar(61_000);
    api.responde.POST = () => json(201, sesionDe('Ana Ruiz', ID_LUIS)); // mismo nombre, otro id
    await sesion.entrar(DATOS);
    expect(cierres).toEqual([antes.de]);
    expect(practica()!.numero).not.toBe(antes.numero);
    expect(practica()!.de).toBe(ID_LUIS);
    expect(novedades.at(-1)).toEqual({ tipo: 'entró', nombre: 'Ana Ruiz' });
  });

  it('194: al volver a la pestaña consulta una vez, y ocultarla no consulta', async () => {
    const { estado, novedades } = await conAna();
    await volverALaPestana();
    expect(api.veces('GET')).toBe(2);
    expect(estado().tipo).toBe('abierta');
    expect(novedades).toEqual([]);
  });

  it('194: si la hora de vencer, la red y la pestaña coinciden, consulta una sola vez', async () => {
    await conAna(60);
    const lenta = pendiente();
    api.responde.GET = () => lenta.promesa;
    await pasar(61_000);
    window.dispatchEvent(new Event('online'));
    await volverALaPestana();
    expect(api.veces('GET')).toBe(2);
  });

  it('si la consulta en camino se quedó sin respuesta, al volver la red se hace otra', async () => {
    const { sesion } = await conAna();
    api.responde.GET = () => pendiente().promesa;
    void sesion.consultar();
    await pasar(2_000);
    window.dispatchEvent(new Event('online'));
    await pasar();
    expect(api.veces('GET')).toBe(3);
  });

  it('195 y 220: sin red al vencer no dice nada; al volver la red, consulta una vez', async () => {
    const { estado, novedades } = await conAna(60);
    api.responde.GET = sinRed;
    await pasar(61_000);
    expect(estado().tipo).toBe('abierta');
    await pasar(600_000);
    expect(api.veces('GET')).toBe(2);
    expect(novedades).toEqual([]);

    api.responde.GET = sinSesion;
    window.dispatchEvent(new Event('online'));
    await pasar();
    expect(api.veces('GET')).toBe(3);
    expect(novedades).toEqual([{ tipo: 'venció' }]);
  });

  it('196: en otra pestaña entró otra persona', async () => {
    const { practica, cierres, novedades } = await conAna();
    const antes = practica()!;
    api.responde.GET = abierta('Luis Mora', ID_LUIS);
    await volverALaPestana();
    expect(cierres).toEqual([antes.de]);
    expect(practica()!.de).toBe(ID_LUIS);
    expect(novedades).toEqual([{ tipo: 'entró', nombre: 'Luis Mora' }]);
  });

  it('208: si el navegador recupera la página guardada, consulta; al cargarla normal, no', async () => {
    await conAna();
    window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: false }));
    await pasar();
    expect(api.veces('GET')).toBe(1);
    window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true }));
    await pasar();
    expect(api.veces('GET')).toBe(2);
  });

  it('219: con 0 segundos restantes espera 1 s entre consultas', async () => {
    await conAna(0);
    await pasar(999);
    expect(api.veces('GET')).toBe(1);
    await pasar(3_001);
    expect(api.veces('GET')).toBe(5);
  });

  it('cuenta con el primero de los dos vencimientos', async () => {
    api.responde.GET = () => json(200, { ...sesionDe(), segundosParaLimite: 30 });
    await crear();
    await pasar(31_000);
    expect(api.veces('GET')).toBe(2);
  });

  it('227: mientras se consulta no cambia nada', async () => {
    const { sesion } = await conAna();
    const antes = sesion.instantanea;
    api.responde.GET = () => pendiente().promesa;
    void sesion.consultar();
    await pasar(5_000);
    expect(sesion.instantanea).toBe(antes);
  });
});

describe('salir', () => {
  it('197: con el 204 cierra la práctica y después deja la sesión', async () => {
    const { sesion, estado, practica, cierres, novedades } = await conAna();
    const { de } = practica()!;
    expect(await sesion.salir()).toEqual({ tipo: 'salió' });
    expect(cierres).toEqual([de]); // todavía era la suya
    expect(estado()).toEqual({ tipo: 'sin sesión' });
    expect(practica()).toBeNull();
    expect(novedades).toEqual([{ tipo: 'salió', nombre: 'Ana Ruiz' }]);
  });

  it('197: antes del 204 no cambia nada', async () => {
    const lenta = pendiente();
    api.responde.DELETE = () => lenta.promesa;
    const { sesion, cierres } = await conAna();
    const antes = sesion.instantanea;
    const saliendo = sesion.salir();
    await pasar(5_000);
    expect(sesion.instantanea).toBe(antes);
    expect(cierres).toEqual([]);
    expect(await sesion.salir()).toEqual({ tipo: 'ignorada' }); // 205
    lenta.resolver(new Response(null, { status: 204 }));
    expect(await saliendo).toEqual({ tipo: 'salió' });
    expect(api.veces('DELETE')).toBe(1);
  });

  it.each([
    ['sin red', sinRed, { tipo: 'sin respuesta' }],
    ['500', () => problema(500), { tipo: 'rechazada', estado: 500 }],
    ['429', () => problema(429, { detail: DETALLE_429 }), { detalle: DETALLE_429 }],
  ])('203: %s: no cierra nada', async (_caso, responder, resultado) => {
    api.responde.DELETE = responder;
    const { sesion, cierres, novedades } = await conAna();
    const antes = sesion.instantanea;
    expect(await sesion.salir()).toMatchObject(resultado);
    expect(sesion.instantanea).toBe(antes);
    expect(cierres).toEqual([]);
    expect(novedades).toEqual([]);
  });

  it('207: una consulta que responde después de salir no trae de vuelta la cuenta', async () => {
    const { sesion, estado } = await conAna();
    const vieja = pendiente();
    api.responde.GET = () => vieja.promesa;
    void sesion.consultar();
    await sesion.salir();
    vieja.resolver(json(200, sesionDe()));
    await pasar();
    expect(estado()).toEqual({ tipo: 'sin sesión' });
  });

  it('si toca consultar mientras se sale, espera: si la salida falla, consulta después', async () => {
    const lenta = pendiente();
    api.responde.DELETE = () => lenta.promesa;
    const { sesion, novedades } = await conAna();
    const saliendo = sesion.salir();
    await volverALaPestana();
    expect(api.veces('GET')).toBe(1);
    api.responde.GET = sinSesion;
    lenta.resolver(problema(500));
    await saliendo;
    await pasar();
    expect(api.veces('GET')).toBe(2);
    expect(novedades).toEqual([{ tipo: 'venció' }]);
  });

  it('después de salir no queda programada ninguna consulta', async () => {
    const { sesion } = await conAna(60);
    await sesion.salir();
    await pasar(120_000);
    expect(api.veces('GET')).toBe(1);
  });
});

describe('practicar sin entrar, solo en desarrollo (P24)', () => {
  it('216: la práctica está desde el comienzo, sin esperar a la API', async () => {
    api.responde.GET = () => pendiente().promesa;
    const { practica } = await crear(true);
    expect(practica()).toMatchObject({ de: null });
  });

  it('216: que no haya sesión, o que la API esté apagada, no la cambia', async () => {
    for (const responder of [sinSesion, sinRed]) {
      api.responde.GET = responder;
      const { practica, novedades } = await crear(true);
      expect(practica()).toMatchObject({ de: null });
      expect(novedades).toEqual([]);
    }
  });

  it('si había una sesión abierta, la misma práctica pasa a ser de esa persona', async () => {
    api.responde.GET = abierta();
    const { practica, cierres, sesion } = await crear(true);
    expect(practica()).toMatchObject({ numero: 1, de: sesionDe().usuario.id });
    expect(cierres).toEqual([]);
    expect(sesion.instantanea.estado.tipo).toBe('abierta');
  });

  it('226: dejar la práctica la cierra, sin llamar a la API, y se puede empezar otra', async () => {
    const { sesion, practica, cierres } = await crear(true);
    sesion.dejarPractica();
    expect(cierres).toEqual([null]);
    expect(practica()).toBeNull();
    expect(api.veces('DELETE')).toBe(0);
    sesion.practicarSinEntrar();
    expect(practica()).toMatchObject({ numero: 2, de: null });
  });
});

it('avisa a quien escucha solo cuando algo cambió', async () => {
  const { sesion } = await conAna();
  const oyente = vi.fn();
  const cancelar = sesion.suscribir(oyente);
  await sesion.consultar();
  expect(oyente).not.toHaveBeenCalled();
  await sesion.salir();
  expect(oyente).toHaveBeenCalledTimes(1);
  cancelar();
  await sesion.entrar(DATOS);
  expect(oyente).toHaveBeenCalledTimes(1);
});
