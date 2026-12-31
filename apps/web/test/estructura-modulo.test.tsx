// RF-48: los módulos se ofrecen en orden, la escritura se abre al terminar la lectura y el módulo
// siguiente, al aprobar el anterior. Los nombres W, E y A son los de los criterios aprobados. Los
// casos E están en `errores-modulo.test.tsx` y A5 (tecla Repetir), en `repetir-presentacion.test.tsx`.
import { cleanup, screen, within } from '@testing-library/react';
import axe from 'axe-core';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  COMO_SE_CIERRA,
  ESPERA,
  MASCARAS_A_J,
  NOMBRE_BOTON_RECONECTAR,
  completarLectura,
  presentarLetras,
  usarRelojSimulado,
} from './ayudas';
import {
  MASCARAS_K_T,
  PRESENTAR,
  SIGUIENTE,
  boton,
  escribir,
  escritura,
  esperarAnuncio,
  hayAreaDeEscritura,
  montar,
  pausa,
} from './ayudas-modulo';

// Completar una fase recorre las 10 letras, una por una.
vi.setConfig({ testTimeout: 20_000 });
usarRelojSimulado();

const MASCARAS_MODULO_3 = [37, 39, 45, 61, 53, 59, 58]; // u, v, x, y, z, ñ, w
const NADA_PRESENTADO = 'Módulo 1, Serie 1. Faltan 10 letras por presentar.';

const botonesDeModulos = () =>
  within(screen.getByRole('region', { name: 'Módulos' })).getAllByRole('button');

async function sinViolacionesDeAxe() {
  // jsdom no calcula diseño: el contraste y el tamaño se revisan a mano.
  const resultado = await axe.run(document.body, {
    rules: { 'color-contrast': { enabled: false } },
  });
  expect(resultado.violations.map((v) => `${v.id}: ${v.help}`)).toEqual([]);
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('RF-48: lista de módulos', () => {
  it('W1: al conectar dice el módulo y cuántas letras faltan', async () => {
    await montar();

    expect(screen.getByRole('status').textContent).toBe(`Dispositivo listo. ${NADA_PRESENTADO}`);
  });

  it('W2, A1 y A2: ofrece los módulos 0 a 3 en orden, con su estado y sin selector de series', async () => {
    const { usuario } = await montar({}, false, false);

    expect(botonesDeModulos().map((b) => b.textContent)).toEqual([
      'Módulo 0, Conocer el cajetín, todavía no disponible',
      'Módulo 1, Serie 1, abierto',
      'Módulo 2, Serie 2, cerrado',
      'Módulo 3, Últimas letras, cerrado',
    ]);
    expect(screen.queryByRole('radio')).toBeNull();
    expect(botonesDeModulos().map((b) => b.getAttribute('aria-current'))).toEqual([
      null,
      'true',
      null,
      null,
    ]);
    expect(botonesDeModulos().map((b) => b.getAttribute('aria-disabled'))).toEqual([
      'true',
      null,
      'true',
      'true',
    ]);

    botonesDeModulos()[0]!.focus();
    for (const siguiente of botonesDeModulos().slice(1)) {
      await usuario.tab();
      expect(document.activeElement).toBe(siguiente);
    }
  });

  it('W3: un módulo cerrado explica cómo se abre y no cambia el actual', async () => {
    const { usuario } = await montar();
    boton(/^Módulo 2/).focus();

    await usuario.keyboard('{Enter}');

    await esperarAnuncio('Módulo 2 cerrado. Se abre al aprobar el módulo 1.');
    expect(boton(/^Módulo 1/).getAttribute('aria-current')).toBe('true');
    expect(document.activeElement).toBe(boton(/^Módulo 2/));
  });

  it('W4: el módulo 0 dice que todavía no está disponible', async () => {
    const { usuario } = await montar({}, false, false);

    await usuario.click(boton(/^Módulo 0/));

    await esperarAnuncio('Módulo 0, Conocer el cajetín: todavía no está disponible.');
    expect(boton(/^Módulo 1/).getAttribute('aria-current')).toBe('true');
  });
});

describe('RF-48: la lectura abre la escritura', () => {
  it('W5: con la lectura incompleta, Escritura solo dice qué falta', async () => {
    const { usuario } = await montar();
    expect(escritura().getByText(/Faltan 10 letras por presentar\.$/)).toBeTruthy();
    expect(escritura().queryAllByRole('button')).toEqual([]);
    expect(escritura().queryByRole('combobox')).toBeNull();
    expect(hayAreaDeEscritura()).toBe(false);

    await presentarLetras(usuario, 9);

    expect(escritura().getByText(/Falta presentar la jota\.$/)).toBeTruthy();
    expect(hayAreaDeEscritura()).toBe(false);
  });

  it('W6 y A3: la última letra abre la escritura con un solo anuncio y sin mover el foco', async () => {
    const { usuario, anuncios } = await montar();
    await presentarLetras(usuario, 9);
    await usuario.click(boton(SIGUIENTE));
    await esperarAnuncio('Letra 10 de 10.');
    anuncios.length = 0;

    await usuario.click(boton(PRESENTAR));

    const texto =
      'Letra 10 de 10. Toque la celda. Esta es la jota. Su forma: codo hacia abajo, a la derecha. ' +
      'Se abrió la escritura. Los botones van en espejo, como en la pizarra. ' +
      `${COMO_SE_CIERRA} Escriba la a.`;
    await esperarAnuncio(texto);
    await pausa(200);
    expect(anuncios).toEqual([texto]);
    expect(hayAreaDeEscritura()).toBe(true);
    expect(document.activeElement).toBe(boton(PRESENTAR));
  });

  it('volver a presentar con la escritura abierta no repite que se abrió', async () => {
    const { usuario } = await montar();
    await completarLectura(usuario);
    await usuario.click(boton(SIGUIENTE));

    await usuario.click(boton(PRESENTAR));

    await esperarAnuncio('Letra 1 de 10. Toque la celda. Esta es la a.');
  });

  it('W7: si se saltó la e, al llegar a la jota lo dice; al presentarla se abre', async () => {
    const { usuario } = await montar();
    await presentarLetras(usuario, 4);
    await usuario.click(boton(SIGUIENTE)); // llega a la e y no la presenta
    await usuario.click(boton(SIGUIENTE));
    await presentarLetras(usuario, 5, 6);

    await esperarAnuncio(
      'Letra 10 de 10. Toque la celda. Esta es la jota. Su forma: codo hacia abajo, a la derecha. ' +
        'Falta presentar la e.',
    );
    expect(hayAreaDeEscritura()).toBe(false);

    for (let i = 0; i < 5; i += 1) await usuario.click(boton(SIGUIENTE));
    await usuario.click(boton(PRESENTAR));
    await esperarAnuncio(
      'Letra 5 de 10. Toque la celda. Esta es la e. Se abrió la escritura. ' +
        'Los botones van en espejo, como en la pizarra. ' +
        `${COMO_SE_CIERRA} Escriba la a.`,
    );
  });

  it('"Siguiente letra" sin presentar no cuenta', async () => {
    const { usuario } = await montar();

    for (let i = 0; i < 10; i += 1) await usuario.click(boton(SIGUIENTE));

    expect(escritura().getByText(/Faltan 10 letras por presentar\.$/)).toBeTruthy();
  });
});

describe('RF-48: escritura y aprobación', () => {
  it('W9 y A3: el último acierto aprueba el módulo, abre el siguiente y no cambia de módulo', async () => {
    const { usuario, falso } = await montar();
    await completarLectura(usuario);
    screen.getByRole('application').focus();
    await escribir(falso, MASCARAS_A_J.slice(0, 9));
    await esperarAnuncio('Correcto: la i. Ahora escriba la jota.');
    expect(escritura().getByText('Falta escribir la jota.')).toBeTruthy();
    expect(boton(/^Módulo 2/).textContent).toContain('cerrado');

    await escribir(falso, [26]);

    await esperarAnuncio('Correcto: la jota. Módulo 1 aprobado. Se abrió el módulo 2, Serie 2.');
    expect(boton(/^Módulo 1/).textContent).toBe('Módulo 1, Serie 1, aprobado');
    expect(boton(/^Módulo 1/).getAttribute('aria-current')).toBe('true');
    expect(boton(/^Módulo 2/).textContent).toBe('Módulo 2, Serie 2, abierto');
    expect(boton(/^Módulo 3/).textContent).toContain('cerrado');
    expect(document.activeElement).toBe(screen.getByRole('application'));
  });

  it('W10: el módulo 2 empieza por la lectura, y el 1 sigue aprobado al volver', async () => {
    const { usuario, falso } = await montar();
    await completarLectura(usuario);
    await escribir(falso, MASCARAS_A_J);
    await esperarAnuncio('Correcto: la jota. Módulo 1 aprobado. Se abrió el módulo 2, Serie 2.');

    await usuario.click(boton(/^Módulo 2/));

    await esperarAnuncio('Módulo 2, Serie 2: de la ka a la te. Faltan 10 letras por presentar.');
    expect(boton(/^Módulo 2/).getAttribute('aria-current')).toBe('true');
    expect(hayAreaDeEscritura()).toBe(false);

    await usuario.click(boton(/^Módulo 1/));

    await esperarAnuncio('Módulo 1, Serie 1: de la a a la jota. Escriba la a.');
    expect(boton(/^Módulo 1/).textContent).toBe('Módulo 1, Serie 1, aprobado');
    expect(boton(/^Módulo 2/).textContent).toBe('Módulo 2, Serie 2, abierto');
  });

  it('W11: después de un acierto dicta la siguiente letra sin acierto', async () => {
    const { usuario, falso } = await montar();
    await completarLectura(usuario);
    await escribir(falso, [1]);
    await esperarAnuncio('Correcto: la a. Ahora escriba la be.');
    const lista = screen.getByLabelText('Letra que se dicta');
    await usuario.selectOptions(lista, 'c');
    await escribir(falso, [9]);
    await esperarAnuncio('Correcto: la ce. Ahora escriba la de.');
    await usuario.selectOptions(lista, 'e');
    await escribir(falso, MASCARAS_A_J.slice(4));
    await esperarAnuncio('Correcto: la jota. Ahora escriba la be.');

    await escribir(falso, [3]);

    await esperarAnuncio('Correcto: la be. Ahora escriba la de.');
  });

  it('"Letra que se dicta" solo ofrece las letras del módulo', async () => {
    const { usuario } = await montar();
    await completarLectura(usuario);

    const opciones = within(screen.getByLabelText('Letra que se dicta')).getAllByRole('option');

    expect(opciones.map((o) => (o as HTMLOptionElement).value).join('')).toBe('abcdefghij');
  });

  it('W8 y W12: el módulo 3 incluye la ñ y la w en la lectura y en la escritura', async () => {
    const { usuario, falso } = await montar({}, false, false);
    await completarLectura(usuario);
    await escribir(falso, MASCARAS_A_J);
    await esperarAnuncio('Correcto: la jota. Módulo 1 aprobado. Se abrió el módulo 2, Serie 2.');
    await usuario.click(boton(/^Módulo 2/));
    await presentarLetras(usuario, 10);
    await escribir(falso, MASCARAS_K_T);
    await esperarAnuncio(
      'Correcto: la te. Módulo 2 aprobado. Se abrió el módulo 3, Últimas letras.',
    );

    await usuario.click(boton(/^Módulo 3/));
    await esperarAnuncio(
      'Módulo 3, Últimas letras: de la u a la zeta, más la eñe y la uve doble. ' +
        'Faltan 7 letras por presentar.',
    );
    await presentarLetras(usuario, 5);
    expect(hayAreaDeEscritura()).toBe(false);
    await usuario.click(boton(SIGUIENTE));
    await esperarAnuncio(
      'Letra 6 de 7. Ahora vienen dos letras que no siguen la serie: la eñe y la uve doble.',
    );
    await presentarLetras(usuario, 1, 6);
    expect(escritura().getByText(/Falta presentar la uve doble\.$/)).toBeTruthy();
    await usuario.click(boton(SIGUIENTE));
    await usuario.click(boton(PRESENTAR));
    await esperarAnuncio(
      'Letra 7 de 7. Toque la celda. Esta es la uve doble. Se abrió la escritura. ' +
        'Los botones van en espejo, como en la pizarra. ' +
        `${COMO_SE_CIERRA} Escriba la u.`,
    );

    await escribir(falso, MASCARAS_MODULO_3.slice(0, 6));
    await esperarAnuncio('Correcto: la eñe. Ahora escriba la uve doble.');
    await escribir(falso, [58]);
    await esperarAnuncio('Correcto: la uve doble. Módulo 3 aprobado.');
    expect(boton(/^Módulo 0/).textContent).toContain('todavía no disponible');
  }, 60_000);
});

describe('RF-48: accesibilidad', () => {
  it('A4: con la escritura abierta, al reconectar el foco va al área', async () => {
    const { usuario, falso } = await montar();
    await completarLectura(usuario);
    await escribir(falso, [1]);
    await esperarAnuncio('Correcto: la a. Ahora escriba la be.');
    falso.desconectarCable();
    await screen.findByText(/^Se desconectó el dispositivo\./, {}, ESPERA);

    await usuario.click(boton(NOMBRE_BOTON_RECONECTAR));

    await esperarAnuncio('Dispositivo listo. Escriba la be.');
    expect(document.activeElement).toBe(screen.getByRole('application'));
    expect(escritura().getByText('Faltan 9 letras por escribir.')).toBeTruthy();
  });

  it('A6: sin violaciones de axe con la escritura cerrada, abierta y el módulo aprobado', async () => {
    const { usuario, falso } = await montar();
    await sinViolacionesDeAxe();

    await completarLectura(usuario);
    await sinViolacionesDeAxe();

    await escribir(falso, MASCARAS_A_J);
    await esperarAnuncio('Correcto: la jota. Módulo 1 aprobado. Se abrió el módulo 2, Serie 2.');
    await sinViolacionesDeAxe();
    const niveles = screen.getAllByRole('heading').map((h) => Number(h.tagName.slice(1)));
    niveles.slice(1).forEach((n, i) => expect(n).toBeLessThanOrEqual(niveles[i]! + 1));
  }, 30_000);
});
