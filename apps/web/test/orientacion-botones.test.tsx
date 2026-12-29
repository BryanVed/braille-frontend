// RF-13: orientación de los seis botones de escritura, pizarra (en espejo) o directa (sin espejo).
// Los números de las pruebas son los de los casos aprobados. Con la voz del sitio:
// `modo-narracion.test.tsx`. Aquí los pulsadores se nombran por su cableado, como los reporta la
// placa: 1, 2 y 3 en la columna izquierda, de arriba abajo, y 4, 5 y 6 en la derecha.
import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import axe from 'axe-core';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { FirmwareFalso } from '@braille/device/pruebas';
import { App } from '../src/App';
import {
  COMO_SE_CIERRA,
  ESPERA,
  MASCARAS_A_J,
  NOMBRE_BOTON_RECONECTAR,
  completarLectura,
  conectarDispositivo,
  presentarLetras,
  puertoFalso,
  registrarCadaAnuncio,
  pasarVentana,
  simularSerial,
  usarRelojSimulado,
  type Usuario,
} from './ayudas';
import {
  PRESENTAR,
  SIGUIENTE,
  boton,
  celdas,
  cerrarLetra,
  escritura,
  esperarAnuncio,
  montar,
  pausa,
} from './ayudas-modulo';

vi.setConfig({ testTimeout: 20_000 });
usarRelojSimulado();

type Orientacion = 'pizarra' | 'directa';
const OPCION: Record<Orientacion, string> = {
  pizarra: 'Pizarra, en espejo',
  directa: 'Directa, sin espejo',
};
const CONFIRMACION: Record<Orientacion, string> = {
  pizarra:
    'Listo. Los botones van en espejo, como en la pizarra: los puntos 1, 2 y 3 se marcan con los de la derecha, y los puntos 4, 5 y 6, con los de la izquierda.',
  directa:
    'Listo. Los botones van sin espejo, en el mismo orden que la celda: los puntos 1, 2 y 3 se marcan con los de la izquierda, y los puntos 4, 5 y 6, con los de la derecha.',
};
const ORIENTACIONES = ['pizarra', 'directa'] as const;
const EN_CURSO = /^Marcados con el dispositivo:/;
const REPOSO_MS = 200;

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

async function elegir(usuario: Usuario, orientacion: Orientacion) {
  await usuario.click(boton(OPCION[orientacion]));
  await esperarAnuncio(CONFIRMACION[orientacion]);
}
/** El resultado de un error sale primero; después llega la invitación a comparar (RF-16). */
const esperarQueDijo = (anuncios: string[], texto: string) =>
  vi.waitFor(() => expect(anuncios).toContain(texto), ESPERA);
const dictar = (usuario: Usuario, letra: string) =>
  usuario.selectOptions(screen.getByLabelText('Letra que se dicta'), letra);

async function presionar(falso: FirmwareFalso, ...pulsadores: number[]) {
  pulsadores.forEach((p) => falso.presionarPunto(p));
  await screen.findByText(EN_CURSO, {}, ESPERA);
}
/** Suelta y espera a que la letra se cierre sola. */
async function soltar(falso: FirmwareFalso, ...pulsadores: number[]) {
  pulsadores.forEach((p) => falso.soltarPunto(p));
  await cerrarLetra();
  expect(screen.queryByText(EN_CURSO)).toBeNull();
}
async function pulsar(falso: FirmwareFalso, ...pulsadores: number[]) {
  await presionar(falso, ...pulsadores);
  await soltar(falso, ...pulsadores);
}

/** Conecta la placa, abre la escritura del módulo 1 y deja la orientación pedida. */
async function escribiendo(orientacion: Orientacion = 'pizarra') {
  const { usuario, falso } = await montar();
  await completarLectura(usuario);
  if (orientacion === 'directa') await elegir(usuario, 'directa');
  falso.recibidos.length = 0;
  return { usuario, falso, anuncios: registrarCadaAnuncio(screen.getByRole('status')) };
}
const ultimo = () => screen.getByText(/^Últim[ao] (letra|acorde)/).textContent;
/** Lo que la celda de lectura tuvo que levantar, en orden. */
const levantadas = (falso: FirmwareFalso) => celdas(falso).map((c) => (c.t === 'cell' ? c.m : 0));

describe('RF-13: qué punto marca cada botón', () => {
  it.each([
    ['pizarra', [4, 5, 6, 1, 2, 3]],
    ['directa', [1, 2, 3, 4, 5, 6]],
  ] as const)('1: en %s, los pulsadores 1 a 6 marcan %j', async (orientacion, puntos) => {
    const { usuario, falso } = await escribiendo(orientacion);
    for (const [i, punto] of puntos.entries()) {
      // Otra letra termina la comparación del error anterior (RF-16), y se vuelve a pedir la a.
      await dictar(usuario, 'c');
      await dictar(usuario, 'a');
      await presionar(falso, i + 1);
      expect(screen.getByText(EN_CURSO).textContent).toBe(
        `Marcados con el dispositivo: punto ${punto}.`,
      );
      await soltar(falso, i + 1);
      expect(ultimo()).toMatch(
        `Última letra con el dispositivo, en ${orientacion}: punto ${punto}`,
      );
      // Sube la letra pedida, no lo escrito; con el acierto no sube nada (ADR-0019).
      await vi.waitFor(() => expect(falso.celda).toBe(punto === 1 ? 0 : 1), ESPERA);
    }
  });

  it('2: sin tocar el ajuste rige la pizarra: la a es el botón de arriba a la derecha', async () => {
    const { falso } = await escribiendo();
    await pulsar(falso, 4);
    await esperarAnuncio('Correcto: la a. Ahora escriba la be.');
  });

  it('3 y 23: en pizarra, la e se evalúa y queda escrita con sus puntos', async () => {
    const { usuario, falso } = await escribiendo();
    await dictar(usuario, 'e');
    await pulsar(falso, 4, 2);
    await esperarAnuncio('Correcto: la e. Ahora escriba la efe.');
    expect(ultimo()).toBe('Última letra con el dispositivo, en pizarra: puntos 1 y 5, la e.');
    expect(levantadas(falso)).toEqual([]); // tras un acierto la celda no se mueve
  });

  it('4: lo que falta se dice por el número del punto, no del botón', async () => {
    const { usuario, falso, anuncios } = await escribiendo();
    await dictar(usuario, 'e');
    await pulsar(falso, 4);
    await esperarQueDijo(anuncios, 'Escribió la a. Faltó el punto 5.');
  });

  it('5: el visor dibuja y dice los puntos traducidos, también los que ya se soltaron', async () => {
    const { falso } = await escribiendo();
    await presionar(falso, 4, 2);
    falso.soltarPunto(2);
    await pausa(REPOSO_MS);
    await screen.findByText('Marcados con el dispositivo: puntos 1 y 5.', {}, ESPERA);
    const visor = screen.getByRole('region', { name: 'Visor de la celda' });
    const estados = [...visor.querySelectorAll('.punto')].map((p) => p.getAttribute('data-estado'));
    expect(estados).toEqual(['presionado', 'vacio', 'vacio', 'vacio', 'soltado', 'vacio']);
  });

  it.each(ORIENTACIONES)('6 y 23: en %s, el teclado y la celda virtual van directas', async (o) => {
    const { usuario } = await escribiendo(o);
    screen.getByRole('application').focus();
    await usuario.keyboard('{f>}');
    expect(screen.getByText('Escribiendo con el teclado: punto 1.')).toBeTruthy();
    await usuario.keyboard('{/f}');
    await esperarAnuncio('Correcto: la a. Ahora escriba la be.');
    expect(ultimo()).toBe('Último acorde con el teclado: punto 1, la a.');

    const celdaVirtual = within(screen.getByRole('region', { name: 'Celda virtual' }));
    await usuario.click(celdaVirtual.getByRole('button', { name: '1' }));
    await usuario.click(celdaVirtual.getByRole('button', { name: '2' }));
    await usuario.click(boton('Enviar celda'));
    await esperarAnuncio('Correcto: la be. Ahora escriba la ce.');
    expect(ultimo()).toBe('Último acorde con la celda virtual: puntos 1 y 2, la be.');
  });

  it.each(ORIENTACIONES)('7: en %s, la celda de lectura recibe las mismas órdenes', async (o) => {
    const usuario = userEvent.setup();
    const { falso, puerto } = puertoFalso();
    simularSerial(() => Promise.resolve(puerto));
    render(<App permitirSimulador />);
    await conectarDispositivo(usuario);
    await elegir(usuario, o);
    await completarLectura(usuario);
    expect(levantadas(falso)).toEqual([1, 3, 9, 25, 17, 11, 27, 19, 10, 26]);
    falso.recibidos.length = 0;

    await dictar(usuario, 'd');
    await usuario.click(boton('Mostrar en la celda'));
    await esperarAnuncio(
      'La de: puntos 1, 4 y 5. Figura: codo a la derecha. Tóquela y luego escríbala.',
    );
    await usuario.click(boton('Levantar el punto 1'));
    await esperarAnuncio('Punto 1. Ya puede tocar la celda.');
    expect(levantadas(falso)).toEqual([25, 1]);
  });

  it.each(ORIENTACIONES)('8: el simulador, en %s, no cambia', async (orientacion) => {
    const usuario = userEvent.setup();
    vi.stubGlobal('navigator', {});
    render(<App permitirSimulador />);
    await screen.findByText(/^Simulador listo\./, {}, ESPERA);
    await completarLectura(usuario);
    await elegir(usuario, orientacion);
    screen.getByRole('application').focus();
    await usuario.keyboard('f');
    await esperarAnuncio('Correcto: la a. Ahora escriba la be.');
    expect(ultimo()).toBe('Último acorde con el teclado: punto 1, la a.');
  });
});

describe('RF-13: error en espejo', () => {
  it.each([
    ['pizarra', 'como se lee', [1, 4, 5]],
    ['directa', 'como en la pizarra', [4, 1, 2]],
  ] as const)('9 y 10: en %s, la d marcada %s queda invertida', async (o, _como, pulsadores) => {
    const { usuario, falso, anuncios } = await escribiendo(o);
    await dictar(usuario, 'd');
    await pulsar(falso, ...pulsadores);
    await esperarQueDijo(anuncios, 'Escribió la efe. Es la de, pero invertida.');
  });

  it('9: sin letra reconocida, no la nombra: dice los puntos', async () => {
    const { falso, anuncios } = await escribiendo();
    await pulsar(falso, 1);
    await esperarQueDijo(anuncios, 'Marcó el punto 4. Es la a, pero invertida.');
  });

  it.each(ORIENTACIONES)('11: en %s, la c y la g aciertan: son simétricas', async (o) => {
    const { usuario, falso } = await escribiendo(o);
    await dictar(usuario, 'c');
    await pulsar(falso, 1, 4);
    await esperarAnuncio('Correcto: la ce. Ahora escriba la de.');
    await dictar(usuario, 'g');
    await pulsar(falso, 1, 2, 4, 5);
    await esperarAnuncio('Correcto: la ge. Ahora escriba la hache.');
  });
});

describe('RF-13: cambiar la orientación durante la práctica', () => {
  it('12: el acorde que ya se había empezado se descarta en silencio', async () => {
    const { usuario, falso, anuncios } = await escribiendo();
    await presionar(falso, 4);
    await elegir(usuario, 'directa');
    // Lo que se ve sigue siendo lo que se empezó a escribir, no otra letra.
    expect(screen.getByText('Marcados con el dispositivo: punto 1.')).toBeTruthy();
    // Otro botón ya es de la orientación nueva: lo marcado se descarta (F5, caso 55).
    falso.presionarPunto(5);
    await pausa(REPOSO_MS);
    expect(screen.queryByText(EN_CURSO)).toBeNull();
    await soltar(falso, 4, 5);
    await pausa(REPOSO_MS);

    expect(anuncios).toEqual([CONFIRMACION.directa]);
    expect(levantadas(falso)).toEqual([]);
    expect(escritura().getByText('Todavía no ha presionado ningún punto.')).toBeTruthy();
    expect(escritura().getByText('Faltan 10 letras por escribir.')).toBeTruthy();

    await pulsar(falso, 1);
    await esperarAnuncio('Correcto: la a. Ahora escriba la be.');
  });

  it('12: también con la escritura cerrada', async () => {
    const { usuario, falso, anuncios } = await montar();
    falso.presionarPunto(4);
    await pausa(REPOSO_MS);
    await elegir(usuario, 'directa');
    falso.soltarPunto(4);
    await pausa(REPOSO_MS);
    expect(anuncios.at(-1)).toBe(CONFIRMACION.directa);
  });

  it('13: si se vuelve a la inicial antes de soltar, el acorde vale', async () => {
    const { usuario, falso } = await escribiendo();
    await presionar(falso, 4);
    await elegir(usuario, 'directa');
    await elegir(usuario, 'pizarra');
    await soltar(falso, 4);
    await esperarAnuncio('Correcto: la a. Ahora escriba la be.');
  });

  it('14: la letra que estaba subiendo ni se narra ni cuenta', async () => {
    const { usuario, falso, anuncios } = await montar({ retardoAckMs: 400 });
    await usuario.click(boton(PRESENTAR));
    await vi.waitFor(() => expect(levantadas(falso)).toEqual([1]), ESPERA);
    anuncios.length = 0;
    await elegir(usuario, 'directa');
    await vi.waitFor(() => expect(falso.celda).toBe(1), ESPERA);
    await pausa(REPOSO_MS);
    expect(anuncios).toEqual([CONFIRMACION.directa]);
    expect(escritura().getByText(/Faltan 10 letras por presentar\.$/)).toBeTruthy();
  });

  it('16: «Última letra» conserva la orientación y los puntos con que se escribió', async () => {
    const { usuario, falso } = await escribiendo();
    await pulsar(falso, 4);
    await elegir(usuario, 'directa');
    expect(ultimo()).toBe('Última letra con el dispositivo, en pizarra: punto 1, la a.');
    await pulsar(falso, 1);
    expect(ultimo()).toBe('Última letra con el dispositivo, en directa: punto 1, la a.');
  });

  it.each([
    ['pizarra', 4],
    ['directa', 1],
  ] as const)(
    '17: %s sigue al reiniciar la placa, reconectar y cambiar de módulo',
    async (o, a) => {
      const { usuario, falso, anuncios } = await escribiendo(o);
      falso.reiniciar();
      await esperarAnuncio('Dispositivo listo. Escriba la a.');
      await usuario.click(boton(/^Módulo 1/));
      await esperarAnuncio('Módulo 1, Serie 1: de la a a la jota. Escriba la a.');
      falso.desconectarCable();
      await vi.waitFor(() => expect(anuncios.at(-1)).toMatch(/^Se desconectó/), ESPERA);
      expect(boton(OPCION[o]).getAttribute('aria-pressed')).toBe('true');
      await usuario.click(boton(NOMBRE_BOTON_RECONECTAR));
      await esperarAnuncio('Dispositivo listo. Escriba la a.');

      await pasarVentana();
      await pulsar(falso, a);
      await esperarAnuncio('Correcto: la a. Ahora escriba la be.');
    },
  );

  it('17: directa sigue al pasar al módulo 2', async () => {
    const { usuario, falso } = await escribiendo('directa');
    for (const m of MASCARAS_A_J) {
      falso.emitir({ t: 'chord', m });
      await cerrarLetra();
    }
    await esperarAnuncio('Correcto: la jota. Módulo 1 aprobado. Se abrió el módulo 2, Serie 2.');
    await usuario.click(boton(/^Módulo 2/));
    expect(boton(OPCION.directa).getAttribute('aria-pressed')).toBe('true');
    await completarLectura(usuario);
    await pulsar(falso, 1, 3);
    await esperarAnuncio('Correcto: la ka. Ahora escriba la ele.');
  });

  it('17: un acorde que cortó la desconexión no invalida el primero al volver', async () => {
    const { usuario, falso, anuncios } = await escribiendo();
    await presionar(falso, 4);
    falso.desconectarCable();
    await vi.waitFor(() => expect(anuncios.at(-1)).toMatch(/^Se desconectó/), ESPERA);
    falso.soltarPunto(4); // sin cable: la app no se entera
    await elegir(usuario, 'directa');
    await usuario.click(boton(NOMBRE_BOTON_RECONECTAR));
    await esperarAnuncio(
      'Dispositivo listo. Los puntos que había marcado se borraron. Escriba otra vez la a.',
    );
    falso.emitir({ t: 'chord', m: 1 }); // sin su `press`
    await cerrarLetra();
    await esperarAnuncio('Correcto: la a. Ahora escriba la be.');
  });

  it('17: se puede elegir antes de conectar', async () => {
    const usuario = userEvent.setup();
    const { falso, puerto } = puertoFalso();
    simularSerial(() => Promise.resolve(puerto));
    render(<App permitirSimulador={false} />);
    await elegir(usuario, 'directa');
    await conectarDispositivo(usuario);
    await completarLectura(usuario);
    await pulsar(falso, 1);
    await esperarAnuncio('Correcto: la a. Ahora escriba la be.');
  });

  it('la tecla Repetir sigue repitiendo la letra, no el ajuste', async () => {
    const { usuario, falso } = await montar();
    await presentarLetras(usuario, 1);
    await elegir(usuario, 'directa');
    falso.emitir({ t: 'key', k: 'repeat' });
    await esperarAnuncio('Letra 1 de 10. Toque la celda. Esta es la a.');
  });
});

describe('RF-13: el control en «Ajustes»', () => {
  const grupo = () => screen.getByRole('group', { name: 'Botones de escritura del dispositivo' });
  const presionados = () =>
    within(grupo())
      .getAllByRole('button')
      .map((b) => [b.textContent, b.getAttribute('aria-pressed')]);

  it('18: un grupo después de la narración, con la pizarra activa y su nota', async () => {
    await montar();
    const ajustes = within(screen.getByRole('region', { name: 'Ajustes' }));
    expect(ajustes.getAllByRole('heading', { level: 3 }).map((h) => h.textContent)).toEqual([
      'Cómo quiere oír el sitio',
      'Botones de escritura del dispositivo',
      'Tiempo para cerrar la letra',
      'Qué se oye al escribir',
    ]);
    expect(presionados()).toEqual([
      [OPCION.pizarra, 'true'],
      [OPCION.directa, 'false'],
    ]);
    const nota = ajustes.getByText(
      'Ajuste provisional: cuando haya cuentas, lo elegirá el tutor. El teclado y la celda virtual siempre van sin espejo.',
    );
    // Se lee antes que las opciones.
    expect(nota.compareDocumentPosition(grupo())).toBe(Node.DOCUMENT_POSITION_FOLLOWING);

    const resultado = await axe.run(document.body, {
      rules: { 'color-contrast': { enabled: false } },
    });
    expect(resultado.violations.map((v) => `${v.id}: ${v.help}`)).toEqual([]);
  });

  it('19: con el teclado confirma una vez, y activar la que ya estaba la repite', async () => {
    const { usuario, anuncios } = await montar();
    anuncios.length = 0;
    const cadaUno = registrarCadaAnuncio(screen.getByRole('status'));
    boton(OPCION.pizarra).focus();
    await usuario.tab();
    await usuario.keyboard('{Enter}');
    await esperarAnuncio(CONFIRMACION.directa);
    await pausa(REPOSO_MS);
    expect(cadaUno).toEqual([CONFIRMACION.directa]);
    expect(document.activeElement).toBe(boton(OPCION.directa));

    await usuario.keyboard(' ');
    await vi.waitFor(() => expect(cadaUno).toHaveLength(2), ESPERA);
    expect(cadaUno).toEqual([CONFIRMACION.directa, CONFIRMACION.directa]);
    expect(presionados()).toEqual([
      [OPCION.pizarra, 'false'],
      [OPCION.directa, 'true'],
    ]);
  });

  it('20: no se guarda ni se busca: al recargar vuelve la pizarra', async () => {
    const leer = vi.spyOn(Storage.prototype, 'getItem');
    const { usuario } = await montar();
    const guardar = vi.spyOn(Storage.prototype, 'setItem');
    await elegir(usuario, 'directa');
    expect(guardar).not.toHaveBeenCalled();
    cleanup();
    await montar();
    expect(presionados()).toEqual([
      [OPCION.pizarra, 'true'],
      [OPCION.directa, 'false'],
    ]);
    // Lo único que el sitio busca en el navegador es el modo de narración.
    expect(new Set(leer.mock.calls.map(([clave]) => clave))).toEqual(
      new Set(['braille.narracion']),
    );
    leer.mockRestore();
    guardar.mockRestore();
  });

  it('22: en directa, el mensaje que abre la escritura también dice cuál rige', async () => {
    const { usuario } = await montar();
    await elegir(usuario, 'directa');
    await presentarLetras(usuario, 9);
    await usuario.click(boton(SIGUIENTE));
    await usuario.click(boton(PRESENTAR));
    await esperarAnuncio(
      'Letra 10 de 10. Toque la celda. Esta es la jota. Su forma: codo hacia abajo, a la derecha. ' +
        'Se abrió la escritura. Los botones están en el mismo orden que la celda. ' +
        `${COMO_SE_CIERRA} Escriba la a.`,
    );
  });
});
