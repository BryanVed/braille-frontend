// RF-04: nada que suponga la letra levantada se narra antes del `ack` del dispositivo a `cell`.
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { App } from '../src/App';
import {
  ESPERA,
  conectarDispositivo,
  emitirAcorde,
  esperarOrdenCell,
  presentarLetrasConfirmando,
  puertoFalso,
  registrarAnuncios,
  simularSerial,
  usarRelojSimulado,
  type Usuario,
} from './ayudas';
import { cerrarLetra } from './ayudas-modulo';

// Hasta terminar la lectura del módulo no hay escritura (RF-48): estas pruebas la recorren antes.
vi.setConfig({ testTimeout: 20_000 });
usarRelojSimulado();

/**
 * Tiempo que tarda el firmware falso en confirmar con `ack`: lento de verdad, pero menor que el
 * timeout de 1,5 s de la app. Con poco margen, las pruebas fallaban de forma intermitente cuando
 * la máquina iba cargada (el clic tardaba más que la mitad del `ack`).
 */
const RETARDO_ACK_MS = 1_000;
/** Lo que no debe oírse antes del `ack`: cualquier invitación a tocar la celda. */
const INVITA_A_TOCAR = /t[oó](c|qu)/i;

/** Las tres órdenes de la sección Lectura que narran algo sobre la celda levantada. */
const ORDENES = [
  {
    nombre: 'Levantar en la celda',
    boton: 'Levantar en la celda',
    aviso: /Ya puede tocar la celda\.$/,
    enEscritura: false,
  },
  {
    nombre: 'Mostrar en la celda',
    boton: 'Mostrar en la celda',
    aviso: /Tóquela y luego escríbala\.$/,
    enEscritura: true,
  },
  {
    nombre: 'Levantar el punto 4',
    boton: 'Levantar el punto 4',
    aviso: /^Punto 4\. Ya puede tocar la celda\./,
    enEscritura: false,
  },
] as const;

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

/** Con `enEscritura` recorre antes la lectura: exige `responderAck: false`. */
async function montarYConectar(
  opciones: Parameters<typeof puertoFalso>[0],
  usuario: Usuario,
  enEscritura = false,
) {
  const { falso, puerto } = puertoFalso(opciones);
  simularSerial(() => Promise.resolve(puerto));
  render(<App />);
  await conectarDispositivo(usuario);
  if (enEscritura) {
    await presentarLetrasConfirmando(usuario, falso, 10);
    falso.recibidos.length = 0;
  }
  return { falso, anuncios: registrarAnuncios(screen.getByRole('status')) };
}

const esperarMs = (ms: number) => new Promise((r) => setTimeout(r, ms));
const celdaEsperada = () =>
  screen.getByText(/^Todavía no se ha levantado nada con este dispositivo\./);

describe.each(ORDENES)('RF-04: $nombre', ({ boton, aviso, enEscritura }) => {
  it('no invita a tocar antes del ack y sí después', async () => {
    const usuario = userEvent.setup();
    const { falso, anuncios } = await montarYConectar(
      enEscritura ? { responderAck: false } : { retardoAckMs: RETARDO_ACK_MS },
      usuario,
      enEscritura,
    );

    await usuario.click(screen.getByRole('button', { name: boton }));
    await esperarMs(RETARDO_ACK_MS / 2);
    expect(anuncios.filter((a) => INVITA_A_TOCAR.test(a))).toEqual([]);
    if (enEscritura) falso.emitir({ t: 'ack', id: (await esperarOrdenCell(falso, 1)).id, ms: 5 });

    await screen.findByText(aviso, {}, ESPERA);
  });

  it('si el firmware nunca confirma, no invita a tocar y explica el fallo', async () => {
    const usuario = userEvent.setup();
    const { anuncios } = await montarYConectar({ responderAck: false }, usuario, enEscritura);

    await usuario.click(screen.getByRole('button', { name: boton }));

    // Reintento a los 1,5 s; la ventana de confirmación se cierra a los 3 s.
    const fallo = await screen.findByText(/^La celda no respondió:/, {}, { timeout: 6_000 });
    expect(fallo.textContent).toContain('no confirmó a tiempo');
    expect(anuncios.filter((a) => INVITA_A_TOCAR.test(a))).toEqual([]);
  }, 20_000);

  it('si el firmware responde con un error, no invita a tocar y lo explica', async () => {
    const usuario = userEvent.setup();
    const { falso, anuncios } = await montarYConectar(
      { responderAck: false },
      usuario,
      enEscritura,
    );

    await usuario.click(screen.getByRole('button', { name: boton }));
    const orden = await vi.waitFor(() => {
      const cell = falso.recibidos.find((m) => m.t === 'cell');
      if (!cell) throw new Error('Todavía no llega el cell.');
      return cell;
    });
    falso.emitir({ t: 'err', id: orden.id, code: 'SERVO_TIMEOUT' });

    const fallo = await screen.findByText(/^La celda no respondió:/, {}, ESPERA);
    expect(fallo.textContent).toContain('Los servos no llegaron a su posición a tiempo.');
    expect(anuncios.filter((a) => INVITA_A_TOCAR.test(a))).toEqual([]);
  });
});

describe('RF-04: texto de la celda', () => {
  it('dice que no hay nada levantado hasta el ack y luego qué hay', async () => {
    const usuario = userEvent.setup();
    await montarYConectar({ retardoAckMs: RETARDO_ACK_MS }, usuario);

    await usuario.click(screen.getByRole('button', { name: 'Levantar en la celda' }));
    await esperarMs(RETARDO_ACK_MS / 2);
    expect(celdaEsperada()).toBeTruthy();

    await screen.findByText(/^En la celda: /, {}, ESPERA);
    expect(screen.queryByText(/^Todavía no se ha levantado nada/)).toBeNull();
  });
});

describe('RF-04: retroalimentación al escribir', () => {
  it('no espera al ack de la celda; solo la invitación a comparar lo espera', async () => {
    const usuario = userEvent.setup();
    // El `ack` de la letra correcta se envía a mano: el resultado tiene que salir antes.
    const { falso, anuncios } = await montarYConectar({ responderAck: false }, usuario, true);

    emitirAcorde(falso, 2); // la letra pedida es la a (punto 1): se escribe mal
    await cerrarLetra();
    await screen.findByText(/^Marcó el punto 2\./, {}, ESPERA);

    const correcta = await esperarOrdenCell(falso, 1);
    expect(correcta).toMatchObject({ m: 1 }); // la pedida, no la escrita (ADR-0019)
    expect(anuncios.filter((a) => INVITA_A_TOCAR.test(a))).toEqual([]);
    falso.emitir({ t: 'ack', id: correcta.id, ms: 5 });
    await screen.findByText(/^Esta es la a\. Toque la celda y compare\./, {}, ESPERA);
    expect(anuncios.filter((a) => INVITA_A_TOCAR.test(a))).toHaveLength(1);
  });
});

describe('RF-04: accesibilidad mientras se espera el ack', () => {
  it('el botón conserva el foco y sigue habilitado antes y después del ack', async () => {
    const usuario = userEvent.setup();
    await montarYConectar({ retardoAckMs: RETARDO_ACK_MS }, usuario);
    const boton = screen.getByRole('button', { name: 'Levantar en la celda' });

    await usuario.click(boton);
    await esperarMs(RETARDO_ACK_MS / 2);
    expect(document.activeElement).toBe(boton);
    expect((boton as HTMLButtonElement).disabled).toBe(false);

    await screen.findByText(/Ya puede tocar la celda\.$/, {}, ESPERA);
    expect(document.activeElement).toBe(boton);
    expect((boton as HTMLButtonElement).disabled).toBe(false);
  });
});
