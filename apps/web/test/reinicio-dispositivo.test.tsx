// RF-02 y RF-04: el ESP32 se reinicia (`boot`) en plena práctica y se recupera solo. La celda quedó
// abajo: se avisa que el dispositivo volvió, sin anunciar una falla ni invitar a tocar.
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import axe from 'axe-core';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { FirmwareFalso, OpcionesFirmwareFalso } from '@braille/device/pruebas';
import { App } from '../src/App';
import {
  ESPERA,
  conectarDispositivo,
  emitirAcorde,
  esperarOrdenCell,
  presentarLetrasConfirmando,
  puertoFalso,
  registrarCadaAnuncio,
  simularSerial,
  usarRelojSimulado,
} from './ayudas';
import { cerrarLetra } from './ayudas-modulo';

vi.setConfig({ testTimeout: 20_000 });
usarRelojSimulado();

const INVITA_A_TOCAR = /t[oó](c|qu)/i;
const FALLA_DE_CELDA = /no respondió|no pudo mostrar|no confirmó/;
const AVISO_LECTURA = 'Dispositivo listo. Módulo 1, Serie 1. Faltan 10 letras por presentar.';
const BOOT = '{"t":"boot","fw":"0.0.0-falso"}\n';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

/** Conecta un firmware que no confirma los movimientos: cada `ack` se envía a mano. */
async function montar({ enEscritura = false, fragmentar = false } = {}) {
  const usuario = userEvent.setup();
  const { falso, puerto } = puertoFalso({ responderAck: false, fragmentar });
  simularSerial(() => Promise.resolve(puerto));
  render(<App />);
  await conectarDispositivo(usuario);
  if (enEscritura) {
    await presentarLetrasConfirmando(usuario, falso, 10);
    falso.recibidos.length = 0;
  }
  return { usuario, falso, anuncios: registrarCadaAnuncio(screen.getByRole('status')) };
}

/** Cambia el comportamiento del firmware falso a mitad de la prueba. */
const cambiarOpciones = (falso: FirmwareFalso, opciones: OpcionesFirmwareFalso) =>
  Object.assign(Reflect.get(falso, 'o') as OpcionesFirmwareFalso, opciones);
const boton = (name: string) => screen.getByRole('button', { name });
const esperarMs = (ms: number) => new Promise((r) => setTimeout(r, ms));
/** Espera el anuncio nuevo: el mismo texto puede seguir en la región desde la conexión. */
const esperarAviso = (anuncios: string[], texto: string) =>
  vi.waitFor(() => expect(anuncios.at(-1)).toBe(texto), ESPERA);
/** Espera a que llegue una orden de movimiento, `cell` o `clear`. */
const esperarMovimiento = (falso: FirmwareFalso) =>
  vi.waitFor(
    () => expect(falso.recibidos.some((m) => m.t === 'cell' || m.t === 'clear')).toBe(true),
    ESPERA,
  );

describe('RF-02: reinicio durante una orden a la celda', () => {
  it.each([
    ['Presentar la letra', false],
    ['Levantar en la celda', false],
    ['Levantar el punto 4', false],
    ['Bajar todos los puntos', false],
    ['Mostrar en la celda', true],
  ])('«%s»: avisa que volvió y no anuncia una falla', async (nombre, enEscritura) => {
    const { usuario, falso, anuncios } = await montar({ enEscritura });

    await usuario.click(boton(nombre));
    await esperarMovimiento(falso);
    falso.reiniciar();
    await esperarAviso(anuncios, enEscritura ? 'Dispositivo listo. Escriba la a.' : AVISO_LECTURA);
    await esperarMs(200);

    expect(anuncios).toHaveLength(1);
    expect(anuncios.filter((a) => FALLA_DE_CELDA.test(a) || INVITA_A_TOCAR.test(a))).toEqual([]);
  });

  it('la letra correcta tras un error tampoco anuncia una falla, y se levanta otra vez', async () => {
    const { falso, anuncios } = await montar({ enEscritura: true });

    emitirAcorde(falso, 2);
    await cerrarLetra();
    await screen.findByText(/^Escribió el coma\./, {}, ESPERA);
    await esperarMovimiento(falso);
    falso.recibidos.length = 0;
    falso.reiniciar();
    await esperarAviso(anuncios, 'Dispositivo listo.');
    await esperarMs(200);

    expect(anuncios).toHaveLength(2);
    expect(anuncios.filter((a) => FALLA_DE_CELDA.test(a) || INVITA_A_TOCAR.test(a))).toEqual([]);
    falso.emitir({ t: 'ack', id: (await esperarOrdenCell(falso, 1)).id, ms: 5 });
    await screen.findByText(/^Esta es la a\. Toque la celda y compare\./, {}, ESPERA);
  });

  it('la letra interrumpida no cuenta como presentada', async () => {
    const { usuario, falso, anuncios } = await montar();

    await usuario.click(boton('Presentar la letra'));
    await esperarMovimiento(falso);
    falso.reiniciar();

    await esperarAviso(anuncios, AVISO_LECTURA); // siguen faltando las diez
  });
});

describe('RF-04: un ack anterior al boot', () => {
  it('en el mismo bloque no invita a tocar ni cuenta la letra', async () => {
    const { usuario, falso, anuncios } = await montar();
    await usuario.click(boton('Presentar la letra'));
    const { id } = await esperarOrdenCell(falso, 1);

    falso.emitirTexto(`{"t":"ack","id":${id},"ms":5}\n${BOOT}`);
    await esperarAviso(anuncios, AVISO_LECTURA);
    await esperarMs(200);

    expect(anuncios).toEqual([AVISO_LECTURA]);
  });

  it.each([
    ['sin espera', 0],
    ['10 ms después', 10],
  ])('en otro bloque, %s, tampoco invita a tocar ni cuenta la letra', async (_caso, ms) => {
    const { usuario, falso, anuncios } = await montar();
    await usuario.click(boton('Presentar la letra'));
    const { id } = await esperarOrdenCell(falso, 1);
    cambiarOpciones(falso, { responderHello: false }); // el saludo tarda más que el anuncio

    falso.emitir({ t: 'ack', id, ms: 5 });
    if (ms > 0) await esperarMs(ms);
    falso.reiniciar();
    await esperarMs(200);
    expect(anuncios).toEqual([]);
    expect(screen.queryByText(/^En la celda:/)).toBeNull();

    cambiarOpciones(falso, { responderHello: true });
    await esperarAviso(anuncios, AVISO_LECTURA); // siguen faltando las diez
    expect(anuncios).toEqual([AVISO_LECTURA]);
  });

  it('un err en el bloque anterior al boot no anuncia una falla de la celda', async () => {
    const { usuario, falso, anuncios } = await montar();
    await usuario.click(boton('Presentar la letra'));
    const { id } = await esperarOrdenCell(falso, 1);
    cambiarOpciones(falso, { responderHello: false });

    falso.emitir({ t: 'err', id, code: 'SERVO_TIMEOUT' });
    falso.reiniciar();
    await esperarMs(200);

    expect(anuncios).toEqual([]);
  });
});

describe('RF-02: la pantalla después del reinicio', () => {
  it('deja de mostrar la letra como levantada', async () => {
    const { usuario, falso, anuncios } = await montar();
    await usuario.click(boton('Levantar el punto 4'));
    falso.emitir({ t: 'ack', id: (await esperarOrdenCell(falso, 1)).id, ms: 5 });
    await screen.findByText(/^En la celda: punto 4/, {}, ESPERA);

    falso.reiniciar();

    await esperarAviso(anuncios, AVISO_LECTURA);
    expect(screen.queryByText(/^En la celda:/)).toBeNull();
    expect(screen.getByText('Todos los puntos están abajo.')).toBeTruthy();
  });

  it('sin ninguna orden en curso también avisa, una sola vez, y sigue siendo accesible', async () => {
    const { falso, anuncios } = await montar();

    falso.reiniciar();
    await esperarAviso(anuncios, AVISO_LECTURA);
    await esperarMs(200);

    expect(anuncios).toEqual([AVISO_LECTURA]);
    const { violations } = await axe.run(document.body, {
      rules: { 'color-contrast': { enabled: false } },
    });
    expect(violations.map((v) => v.id)).toEqual([]);
  });

  it('mientras se recupera, el botón conserva el foco y activarlo no anuncia una falla', async () => {
    const { usuario, falso, anuncios } = await montar();
    await usuario.click(boton('Presentar la letra'));
    await esperarMovimiento(falso);
    cambiarOpciones(falso, { responderHello: false });
    falso.reiniciar();
    await screen.findByText('conectando…', {}, ESPERA);

    // Un botón con foco que se deshabilita deja al lector de pantalla sin foco.
    expect((boton('Presentar la letra') as HTMLButtonElement).disabled).toBe(false);
    expect(document.activeElement).toBe(boton('Presentar la letra'));
    await usuario.click(boton('Presentar la letra'));
    await esperarMs(200);
    expect(anuncios).toEqual([]);

    cambiarOpciones(falso, { responderHello: true }); // el siguiente `hello` sale en 1 s o menos
    await esperarAviso(anuncios, AVISO_LECTURA);
    expect(anuncios).toEqual([AVISO_LECTURA]);
  });

  it('la tecla Repetir repite la instrucción, que fue lo último que sonó', async () => {
    const { usuario, falso, anuncios } = await montar();
    await usuario.click(boton('Presentar la letra'));
    await esperarMovimiento(falso);
    falso.reiniciar();
    await esperarAviso(anuncios, AVISO_LECTURA);

    falso.emitir({ t: 'key', k: 'repeat' });
    await screen.findByText(AVISO_LECTURA.replace('Dispositivo listo. ', ''), {}, ESPERA);

    expect(anuncios).toHaveLength(2);
    expect(falso.recibidos.filter((m) => m.t === 'cell')).toHaveLength(1);
  });

  it('si vuelve con otra versión del protocolo, avisa la desconexión y ofrece reconectar', async () => {
    const { falso, anuncios } = await montar();
    cambiarOpciones(falso, { protocolo: 2 });

    falso.reiniciar();
    await screen.findByText(/^Se desconectó el dispositivo\./, {}, ESPERA);

    expect(anuncios).toHaveLength(1);
    expect(boton('Reconectar')).toBeTruthy();
  });
});
