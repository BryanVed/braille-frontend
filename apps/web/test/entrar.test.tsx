// Abrir el sitio y entrar con una cuenta: casos 166 a 189, 214, 215, 217, 222 y 224 (RF-56).
import { cleanup, fireEvent, screen } from '@testing-library/react';
import axe from 'axe-core';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  DETALLE_401,
  DETALLE_429,
  json,
  pendiente,
  problema,
  sesionDe,
  sinRed,
  sinSesion,
  type ApiFalsa,
} from './api-falsa';
import { adelantar, usarRelojSimulado } from './ayudas';
import { pasar } from './ayudas-escritura';
import { boton } from './ayudas-modulo';
import {
  CONTRASENA,
  CORREO,
  TITULO_PRACTICA,
  abrir,
  botonEntrar,
  conSesion,
  contrasena,
  correo,
  enResumen,
  enlacesDelResumen,
  hayPractica,
  llenarYEnviar,
  resumen,
  titulo,
} from './ayudas-sesion';
import { SintesisFalsa, instalarSintesis } from './sintesis-falsa';

vi.setConfig({ testTimeout: 30_000 });
usarRelojSimulado();
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const ENTRANDO = 'Entrando…';
const COMPROBANDO = 'Comprobando la sesión…';
const SIN_DISPOSITIVO = /^Conecte el dispositivo|^No hay un dispositivo|dispositivo/i;
const SIN_CONEXION =
  'No se pudo conectar con el servidor. Revise la conexión a internet y vuelva a intentarlo.';
const FALLO = 'El servidor tuvo un problema. Espere un momento y vuelva a intentarlo.';
const NO_SE_SABE = /No se pudo comprobar si hay una sesión abierta/;

async function sinFallasDeAxe() {
  const { violations } = await axe.run(document.body, {
    rules: { 'color-contrast': { enabled: false } },
  });
  expect(violations.map((v) => `${v.id}: ${v.help}`)).toEqual([]);
}
async function enLaEntrada(opciones: Parameters<typeof abrir>[0] = {}) {
  const todo = abrir(opciones);
  await adelantar(0);
  return todo;
}
const alEnviar = (responder: ApiFalsa['responde']['POST']) => (api: ApiFalsa) => {
  api.responde.POST = responder;
};

describe('abrir el sitio', () => {
  it('166: sin sesión muestra la entrada, sin avisos y sin mover el foco', async () => {
    const { anuncios } = await enLaEntrada();
    expect(titulo().textContent).toBe('Entrar');
    expect(document.title).toMatch(/^Entrar/);
    expect(window.location.pathname).toBe('/entrar');
    expect(correo()).toBeTruthy();
    expect(hayPractica()).toBe(false);
    expect(document.activeElement).toBe(document.body);
    await pasar(3_000);
    expect(anuncios).toEqual([]);
  });

  it.each([
    ['sin sesión', undefined, 'Entrar'],
    ['con la sesión abierta', conSesion(), TITULO_PRACTICA],
  ])('167: en la primera visita, %s, se pregunta primero el modo', async (_, api, esperado) => {
    const { usuario } = await enLaEntrada({ modo: null, ...(api && { api }) });
    expect(screen.getByRole('region', { name: 'Cómo quiere oír el sitio' })).toBeTruthy();
    expect(screen.queryByLabelText('Correo')).toBeNull();
    expect(hayPractica()).toBe(false);
    expect(screen.queryByRole('button', { name: 'Cerrar sesión' })).toBeNull();
    await usuario.click(boton('Usar mi lector de pantalla'));
    await adelantar(0);
    expect(titulo().textContent).toBe(esperado);
    expect(document.activeElement).toBe(titulo());
  });

  it('168: con la sesión abierta entra directo, con el nombre y sin «Entró como…»', async () => {
    const { anuncios } = await enLaEntrada({ api: conSesion() });
    expect(titulo().textContent).toBe(TITULO_PRACTICA);
    expect(screen.getByText('Ana Ruiz')).toBeTruthy();
    expect(boton('Cerrar sesión')).toBeTruthy();
    expect(document.activeElement).toBe(document.body);
    await pasar(2_000);
    expect(anuncios).toHaveLength(1);
    expect(anuncios[0]).toMatch(SIN_DISPOSITIVO);
  });

  it('170: mientras tarda no aparece el formulario, y a los 1,5 s lo dice una vez', async () => {
    const espera = pendiente();
    const { anuncios } = await enLaEntrada({
      api: (api) => (api.responde.GET = () => espera.promesa),
    });
    expect(screen.getByText(COMPROBANDO)).toBeTruthy();
    expect(screen.queryByLabelText('Correo')).toBeNull();
    await pasar(1_300);
    expect(anuncios).toEqual([]);
    await pasar(4_000);
    expect(anuncios).toEqual([COMPROBANDO]);
    espera.resolver(sinSesion());
    await adelantar(200);
    expect(correo()).toBeTruthy();
    expect(screen.queryByText(COMPROBANDO)).toBeNull();
    expect(document.activeElement).toBe(document.body);
  });

  it.each([
    ['171: sin red', sinRed],
    ['171: con un 500', () => problema(500)],
    ['172: con una forma inesperada', () => json(200, { usuario: {} })],
  ])('%s, no dice que no hay sesión y deja entrar o reintentar', async (_, responder) => {
    const { api, usuario, anuncios } = await enLaEntrada({
      api: (a) => (a.responde.GET = responder),
    });
    expect(screen.getByText(NO_SE_SABE)).toBeTruthy();
    expect(correo()).toBeTruthy();
    expect(document.activeElement).toBe(document.body);
    await pasar(3_000);
    expect(anuncios).toHaveLength(1);
    expect(anuncios[0]).toMatch(NO_SE_SABE);

    const reintentar = boton('Intentar otra vez');
    await usuario.click(reintentar);
    await pasar(500);
    expect(document.activeElement).toBe(reintentar);
    expect(anuncios).toHaveLength(2); // la falla otra vez; «Comprobando…» no alcanzó a salir
    api.responde.GET = sinSesion;
    await usuario.click(reintentar);
    await adelantar(200);
    expect(screen.queryByText(NO_SE_SABE)).toBeNull();
    expect(document.activeElement).toBe(titulo()); // el botón desapareció con el foco
  });

  it('173: con StrictMode hay un solo aviso', async () => {
    const { anuncios } = await enLaEntrada({
      estricto: true,
      api: (a) => (a.responde.GET = sinRed),
    });
    await pasar(4_000);
    expect(anuncios).toHaveLength(1);
  });
});

describe('entrar', () => {
  it('174: entra, borra la contraseña, lo dice y después avisa del dispositivo', async () => {
    const { api, usuario, anuncios } = await enLaEntrada();
    const campo = contrasena();
    await llenarYEnviar(usuario);
    expect(api.peticiones.at(-1)?.cuerpo).toEqual({ correo: CORREO, contrasena: CONTRASENA });
    expect(campo.value).toBe('');
    expect(titulo().textContent).toBe(TITULO_PRACTICA);
    expect(document.title).not.toMatch(/^Entrar/);
    expect(window.location.pathname).toBe('/');
    expect(document.activeElement).toBe(titulo());
    expect(screen.getByText('Ana Ruiz')).toBeTruthy();
    await pasar(3_000);
    expect(anuncios.filter((a) => a !== ENTRANDO)).toEqual([
      'Entró como Ana Ruiz.',
      expect.stringMatching(SIN_DISPOSITIVO),
    ]);
  });

  it.each([
    ['', '', ['Escriba su correo.', 'Escriba su contraseña.']],
    ['', 'x', ['Escriba su correo.']],
    [CORREO, '', ['Escriba su contraseña.']],
  ])('175: con «%s» y «%s» no envía nada', async (elCorreo, laClave, errores) => {
    const { api, usuario, anuncios } = await enLaEntrada();
    if (elCorreo) await usuario.type(correo(), elCorreo);
    if (laClave) await usuario.type(contrasena(), laClave);
    await usuario.click(botonEntrar());
    await adelantar(200);
    expect(api.veces('POST')).toBe(0);
    expect(document.activeElement).toBe(resumen());
    expect(enlacesDelResumen()).toEqual(errores);
    for (const [campo, vacio] of [
      [correo(), !elCorreo],
      [contrasena(), !laClave],
    ] as const) {
      expect(campo.getAttribute('aria-invalid')).toBe(String(vacio));
      const error = document.getElementById(campo.getAttribute('aria-describedby') ?? '');
      expect(error !== null).toBe(vacio);
      if (error) expect(errores).toContain(error.textContent?.replace('Error: ', ''));
    }
    expect(anuncios).toEqual([]); // el lector lee el resumen: por la región se oiría dos veces
    await sinFallasDeAxe();
  });

  it('176: los errores de la API van a su campo, y los desconocidos solo al resumen', async () => {
    const { usuario } = await enLaEntrada({
      api: alEnviar(() =>
        problema(400, {
          errores: [
            { campo: 'correo', mensaje: 'El correo no tiene un formato válido.' },
            { campo: 'otro', mensaje: 'Hay un dato que sobra.' },
          ],
        }),
      ),
    });
    await llenarYEnviar(usuario);
    expect(enlacesDelResumen()).toEqual(['El correo no tiene un formato válido.']);
    expect(enResumen().getByText('Hay un dato que sobra.')).toBeTruthy();
    expect(correo().getAttribute('aria-invalid')).toBe('true');
    expect(contrasena().getAttribute('aria-invalid')).toBe('false');
  });

  it.each([
    ['177: errados', 401, DETALLE_401, ''],
    ['179: pendiente de aprobación', 403, 'Su cuenta espera la aprobación.', ''],
    ['180: demasiados intentos', 429, DETALLE_429, CONTRASENA],
  ])('%s: muestra el texto de la API y no culpa a un campo', async (_, estado, detalle, queda) => {
    const { usuario } = await enLaEntrada({
      api: alEnviar(() => problema(estado, { detail: detalle })),
    });
    await llenarYEnviar(usuario);
    expect(enResumen().getByText(detalle)).toBeTruthy();
    expect(enlacesDelResumen()).toEqual([]);
    expect(document.activeElement).toBe(resumen());
    expect(correo().value).toBe(CORREO);
    expect(contrasena().value).toBe(queda);
    expect(correo().getAttribute('aria-invalid')).toBe('false');
    expect(contrasena().getAttribute('aria-invalid')).toBe('false');
    expect(botonEntrar().getAttribute('aria-disabled')).toBe('false');
    await sinFallasDeAxe();
  });

  it.each([
    ['181: sin red', sinRed, SIN_CONEXION],
    ['182: con un 500', () => problema(500, { detail: 'relation "x"' }), FALLO],
    ['182: sin Problem Details', () => new Response('<h1>502</h1>', { status: 502 }), FALLO],
    ['184: con un 201 que no se entiende', () => json(201, {}), FALLO],
  ])('%s: conserva lo escrito y no muestra detalles', async (_, responder, texto) => {
    const { usuario, anuncios } = await enLaEntrada({ api: alEnviar(responder) });
    await llenarYEnviar(usuario);
    await adelantar(300);
    expect(enResumen().getByText(texto)).toBeTruthy();
    expect(correo().value).toBe(CORREO);
    expect(contrasena().value).toBe(CONTRASENA);
    expect(anuncios).toEqual([]); // «Entrando…» se retira: ya no es cierto
  });

  it('183 y 184: tarda, y a los 15 s consulta una vez y muestra el problema', async () => {
    const { api, usuario, anuncios } = await enLaEntrada({
      api: alEnviar(() => pendiente().promesa),
    });
    await llenarYEnviar(usuario);
    await pasar(10_000);
    expect(anuncios).toEqual([ENTRANDO]);
    expect(document.activeElement).toBe(botonEntrar());
    expect(botonEntrar().getAttribute('aria-disabled')).toBe('true');
    const antes = api.veces('GET');
    await pasar(5_500);
    expect(api.veces('GET')).toBe(antes + 1);
    expect(document.activeElement).toBe(resumen());
    expect(anuncios).toEqual([ENTRANDO]);
  });

  it('184: si resulta que hay una sesión, dice de quién es', async () => {
    const { api, usuario, anuncios } = await enLaEntrada({ api: alEnviar(sinRed) });
    conSesion('Luis Peña')(api);
    await llenarYEnviar(usuario);
    await adelantar(300);
    expect(titulo().textContent).toBe(TITULO_PRACTICA);
    expect(anuncios).toEqual(['Hay una sesión abierta de Luis Peña.']);
  });

  it('185: dos veces Enter mandan una sola petición', async () => {
    const espera = pendiente();
    const { api, usuario, anuncios } = await enLaEntrada({ api: alEnviar(() => espera.promesa) });
    await usuario.type(correo(), CORREO);
    await usuario.type(contrasena(), 'x{Enter}{Enter}');
    await usuario.dblClick(botonEntrar());
    await pasar(500);
    expect(api.veces('POST')).toBe(1);
    expect(anuncios).toEqual([ENTRANDO]);
  });

  it('186: el error se quita al enviar otra vez, no mientras se escribe', async () => {
    const espera = pendiente();
    const { usuario } = await enLaEntrada({ api: alEnviar(() => espera.promesa) });
    await usuario.click(botonEntrar());
    await usuario.type(correo(), CORREO);
    expect(correo().getAttribute('aria-invalid')).toBe('true');
    await usuario.type(contrasena(), 'x{Enter}');
    expect(correo().getAttribute('aria-invalid')).toBe('false');
    expect(screen.queryByRole('group', { name: 'No se pudo entrar' })).toBeNull();
  });

  it('187: sirve con un gestor de contraseñas y con lo pegado', async () => {
    const { usuario } = await enLaEntrada();
    expect(correo().autocomplete).toBe('username');
    expect(contrasena().autocomplete).toBe('current-password');
    await usuario.click(contrasena());
    await usuario.paste(' pegada ');
    expect(contrasena().value).toBe(' pegada ');
  });

  it('188: «Mostrar la contraseña» empieza apagado y se apaga al enviar', async () => {
    const { usuario } = await enLaEntrada({
      api: alEnviar(() => problema(429, { detail: DETALLE_429 })),
    });
    const mostrar = boton('Mostrar la contraseña');
    expect(mostrar.getAttribute('aria-pressed')).toBe('false');
    expect(contrasena().type).toBe('password');
    await usuario.click(mostrar);
    expect(mostrar.getAttribute('aria-pressed')).toBe('true');
    expect(contrasena().type).toBe('text');
    expect(document.activeElement).toBe(mostrar);
    await llenarYEnviar(usuario);
    expect(contrasena().type).toBe('password');
    expect(mostrar.getAttribute('aria-pressed')).toBe('false');
  });

  it('189: lo escrito no queda en la dirección, el navegador, la consola ni la narración', async () => {
    const consola = (['log', 'warn', 'error', 'info'] as const).map((m) =>
      vi.spyOn(console, m).mockImplementation(() => undefined),
    );
    const { usuario, anuncios } = await enLaEntrada({ api: alEnviar(sinRed) });
    await llenarYEnviar(usuario);
    await pasar(1_000);
    const dicho = JSON.stringify([
      window.location.href,
      window.history.state,
      { ...localStorage },
      { ...sessionStorage },
      consola.flatMap((c) => c.mock.calls),
      anuncios,
    ]);
    expect(dicho).not.toContain(CORREO);
    expect(dicho).not.toContain(CONTRASENA.trim());
  });

  it('224: un enlace del resumen lleva al campo sin cambiar la dirección', async () => {
    const { usuario } = await enLaEntrada();
    await usuario.click(botonEntrar());
    const pasos = window.history.length;
    const direccion = window.location.href;
    await usuario.click(enResumen().getByRole('link', { name: 'Escriba su contraseña.' }));
    expect(document.activeElement).toBe(contrasena());
    expect(window.location.href).toBe(direccion);
    expect(window.history.length).toBe(pasos);
  });
});

describe('217: cambiar la narración en la entrada', () => {
  it('confirma, no mueve el foco y conserva lo escrito', async () => {
    const sintesis = instalarSintesis(new SintesisFalsa());
    const { usuario } = await enLaEntrada();
    await usuario.type(correo(), CORREO);
    await usuario.click(boton('Usar la voz del sitio'));
    await adelantar(100);
    expect(sintesis.pedidas).toHaveLength(1);
    expect(document.activeElement).toBe(boton('Usar la voz del sitio'));
    expect(correo().value).toBe(CORREO);
  });
});

describe('214: con la voz del sitio', () => {
  it('dice la pantalla, los problemas y quién entró, y no usa la región', async () => {
    const sintesis = instalarSintesis(new SintesisFalsa());
    sintesis.terminaSola = true;
    const { api, usuario, anuncios } = await enLaEntrada({
      modo: 'voz',
      api: alEnviar(() => problema(401, { detail: DETALLE_401 })),
    });
    await pasar(2_000);
    expect(sintesis.dichas).toEqual(['Para entrar, escriba su correo y su contraseña.']);
    sintesis.dichas.length = 0;
    await usuario.click(boton('Mostrar la contraseña'));
    await llenarYEnviar(usuario);
    await pasar(300);
    expect(sintesis.dichas).toEqual([
      'La contraseña se ve en la pantalla.',
      expect.stringMatching(/^(Entrando…|No se pudo entrar)/),
      ...(sintesis.dichas.length > 2 ? [`No se pudo entrar. ${DETALLE_401}`] : []),
    ]);
    expect(sintesis.dichas.at(-1)).toBe(`No se pudo entrar. ${DETALLE_401}`);
    api.responde.POST = () => json(201, sesionDe());
    await llenarYEnviar(usuario);
    await pasar(300);
    expect(sintesis.dichas).toContain('Entró como Ana Ruiz.');
    expect(sintesis.dichas.join()).not.toContain(CONTRASENA.trim());
    expect(anuncios).toEqual([]);
  });

  it('se entra solo con el teclado', async () => {
    const sintesis = instalarSintesis(new SintesisFalsa());
    sintesis.terminaSola = true;
    const { usuario } = await enLaEntrada({ modo: 'voz' });
    for (const [destino, texto] of [
      [correo(), CORREO],
      [contrasena(), 'x'],
      [botonEntrar(), '{Enter}'],
    ] as const) {
      for (let i = 0; i < 20 && document.activeElement !== destino; i += 1) await usuario.tab();
      expect(document.activeElement).toBe(destino);
      await usuario.keyboard(texto);
    }
    await adelantar(0);
    expect(document.activeElement).toBe(titulo());
    expect(titulo().textContent).toBe(TITULO_PRACTICA);
  });
});

it('222: entrar cancela la consulta en camino, y su respuesta tardía no cambia nada', async () => {
  const { api, usuario } = await enLaEntrada({ api: (a) => (a.responde.GET = sinRed) });
  const espera = pendiente();
  api.responde.GET = () => espera.promesa;
  fireEvent(window, new Event('online'));
  await llenarYEnviar(usuario);
  espera.resolver(sinSesion());
  await adelantar(200);
  expect(screen.getByText('Ana Ruiz')).toBeTruthy();
});

it('222: reintentar y enseguida entrar no repite el aviso de la consulta cancelada', async () => {
  const { api, usuario, anuncios } = await enLaEntrada({ api: (a) => (a.responde.GET = sinRed) });
  await pasar(2_000);
  await usuario.type(correo(), CORREO);
  await usuario.type(contrasena(), 'x');
  anuncios.length = 0;
  api.responde.GET = () => pendiente().promesa;
  api.responde.POST = () => pendiente().promesa;
  fireEvent.click(boton('Intentar otra vez'));
  fireEvent.click(botonEntrar());
  await pasar(1_000);
  expect(anuncios).toEqual([ENTRANDO]);
});

describe('el aviso inicial, a los 1,5 s, no sale si ya no corresponde', () => {
  it('171: la respuesta llegó antes', async () => {
    const { api, usuario, anuncios } = await enLaEntrada({ api: (a) => (a.responde.GET = sinRed) });
    api.responde.GET = sinSesion;
    await usuario.click(boton('Intentar otra vez'));
    await pasar(3_000);
    expect(anuncios).toEqual([]);
  });

  it('214: con la voz, ya se envió el formulario y se dice el problema', async () => {
    const sintesis = instalarSintesis(new SintesisFalsa());
    const { usuario } = await enLaEntrada({ modo: 'voz' });
    await usuario.click(botonEntrar());
    await pasar(3_000);
    expect(sintesis.pedidas).toEqual([
      'No se pudo entrar. Escriba su correo. Escriba su contraseña.',
    ]);
  });
});

it('215: axe no reporta fallas en la entrada, sin respuesta ni comprobando', async () => {
  const { api } = await enLaEntrada({ api: (a) => (a.responde.GET = () => pendiente().promesa) });
  await sinFallasDeAxe();
  await pasar(1_100); // antes se comparte la consulta que está en camino
  api.responde.GET = sinRed;
  fireEvent(window, new Event('online'));
  await adelantar(200);
  expect(screen.getByText(NO_SE_SABE)).toBeTruthy();
  await sinFallasDeAxe();
  api.responde.GET = sinSesion;
  fireEvent(window, new Event('online'));
  await adelantar(200);
  await sinFallasDeAxe();
});
