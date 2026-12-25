// RF-04 y ADR-0019, sección 2 (B17): si la celda tarda, el reintento recibe BUSY y la confirmación
// llega con el `id` del primer envío. La persona oye una sola invitación, después del `ack`.
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { App } from '../src/App';
import {
  ESPERA,
  conectarDispositivo,
  esperarOrdenCell,
  puertoFalso,
  registrarCadaAnuncio,
  simularSerial,
} from './ayudas';

vi.setConfig({ testTimeout: 20_000 });

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const esperarMs = (ms: number) => new Promise((r) => setTimeout(r, ms));

describe('RF-04: confirmación lenta', () => {
  it.each([
    ['Presentar la letra', 'Letra 1 de 10. Toque la celda. Esta es la a.'],
    ['Levantar el punto 4', 'Punto 4. Ya puedes tocar la celda.'],
  ])('«%s»: no anuncia una falla e invita a tocar una vez, tras el ack', async (nombre, aviso) => {
    const usuario = userEvent.setup();
    const { falso, puerto } = puertoFalso({ responderAck: false });
    simularSerial(() => Promise.resolve(puerto));
    render(<App />);
    await conectarDispositivo(usuario);
    const anuncios = registrarCadaAnuncio(screen.getByRole('status'));

    await usuario.click(screen.getByRole('button', { name: nombre }));
    const primero = await esperarOrdenCell(falso, 1);
    const reintento = await esperarOrdenCell(falso, 2); // a los 1,5 s
    falso.emitir({ t: 'err', id: reintento.id, code: 'BUSY' });
    await esperarMs(300);
    expect(anuncios).toEqual([]);

    falso.emitir({ t: 'ack', id: primero.id, ms: 1_800 });
    await vi.waitFor(() => expect(anuncios).toEqual([aviso]), ESPERA);
    await esperarMs(1_500); // pasa el final de la ventana: nada más que decir
    expect(anuncios).toEqual([aviso]);
  });
});
