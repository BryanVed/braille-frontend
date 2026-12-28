// RF-18 y RF-04: si la persona pide algo mientras la celda se mueve, vale lo último que pidió. La
// letra que no se alcanzó a narrar no cuenta como presentada, repetir la misma orden suena una sola
// vez y un roce de los pulsadores durante una presentación no es un pedido. Los nombres U son los de
// los casos aprobados.
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { FirmwareFalso } from '@braille/device/pruebas';
import { App } from '../src/App';
import {
  ESPERA,
  adelantar,
  conElRelojQuieto,
  NOMBRE_BOTON_CONECTAR,
  conectarDispositivo,
  emitirAcorde,
  presentarLetrasConfirmando,
  presionarPunto,
  puertoFalso,
  registrarCadaAnuncio,
  simularSerial,
  soltarPunto,
  usarRelojSimulado,
} from './ayudas';
import { tecla } from './ayudas-escritura';
import {
  PRESENTAR,
  SIGUIENTE,
  boton,
  cerrarLetra,
  escritura,
  hayAreaDeEscritura,
  pausa,
} from './ayudas-modulo';

vi.setConfig({ testTimeout: 20_000 });
usarRelojSimulado();

const A = 1; // punto 1
const B = 3; // puntos 1 y 2
const C = 9; // puntos 1 y 4
const LETRA_A = 'Letra 1 de 10. Toque la celda. Esta es la a.';
const INVITA_A_TOCAR = /t[oó](c|qu)/i;
const FALTAN_10 = /Faltan 10 letras por presentar\.$/;
const FALTAN_9 = /Faltan 9 letras por presentar\. La primera que falta es la be\.$/;
/** Más que los 60 ms que tarda un anuncio en llegar a la región. */
const REPOSO_MS = 200;

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

/** Conecta un firmware que no confirma los movimientos: cada `ack` se envía a mano. */
async function montar({ presentadas = 0 } = {}) {
  const usuario = userEvent.setup();
  const { falso, puerto } = puertoFalso({ responderAck: false });
  simularSerial(() => Promise.resolve(puerto));
  render(<App />);
  await conectarDispositivo(usuario);
  if (presentadas > 0) {
    await presentarLetrasConfirmando(usuario, falso, presentadas);
    falso.recibidos.length = 0;
  }
  return { usuario, falso, anuncios: registrarCadaAnuncio(screen.getByRole('status')) };
}

const mascaras = (falso: FirmwareFalso) =>
  falso.recibidos.flatMap((m) => (m.t === 'cell' ? [m.m] : []));

/** Espera la orden `cell` con esa máscara y devuelve su `id`. */
const esperarCelda = (falso: FirmwareFalso, mascara: number) =>
  vi.waitFor(() => {
    const orden = falso.recibidos.findLast((m) => m.t === 'cell' && m.m === mascara);
    if (!orden) throw new Error(`Todavía no llega el cell de ${mascara}.`);
    return orden.id;
  }, ESPERA);

async function confirmar(falso: FirmwareFalso, mascara: number) {
  falso.emitir({ t: 'ack', id: await esperarCelda(falso, mascara), ms: 5 });
}

/** Confirma y vuelve apenas la app sabe que la celda quedó quieta: la narración aún no suena. */
async function confirmarSinQueSuene(falso: FirmwareFalso, mascara: number, celda: RegExp) {
  const id = await esperarCelda(falso, mascara);
  await conElRelojQuieto(async () => {
    falso.emitir({ t: 'ack', id, ms: 5 });
    await adelantar(0);
    screen.getByText(celda);
  });
}

const esperarAnuncios = (anuncios: string[], esperados: string[]) =>
  vi.waitFor(() => expect(anuncios).toEqual(esperados), ESPERA);

describe('RF-18: pedir otra cosa mientras sube una letra', () => {
  it('U1: «Siguiente letra» calla la letra anterior, que no cuenta como presentada', async () => {
    const { usuario, falso, anuncios } = await montar();
    await usuario.click(boton(PRESENTAR));
    await esperarCelda(falso, A);

    await usuario.click(boton(SIGUIENTE));
    await esperarAnuncios(anuncios, ['Letra 2 de 10.']);
    await confirmar(falso, A);
    await pausa(REPOSO_MS);

    expect(anuncios).toEqual(['Letra 2 de 10.']);
    expect(escritura().getByText(FALTAN_10)).toBeTruthy();
  });

  it('U2: presentar la siguiente solo narra la siguiente, tras su propio ack', async () => {
    const { usuario, falso, anuncios } = await montar();
    await usuario.click(boton(PRESENTAR));
    await esperarCelda(falso, A);
    await usuario.click(boton(SIGUIENTE));
    await esperarAnuncios(anuncios, ['Letra 2 de 10.']);
    await usuario.click(boton(PRESENTAR));

    await confirmar(falso, A);
    await esperarCelda(falso, B);
    await pausa(REPOSO_MS);
    expect(anuncios).toEqual(['Letra 2 de 10.']);
    await confirmar(falso, B);

    await esperarAnuncios(anuncios, [
      'Letra 2 de 10.',
      'Letra 2 de 10. Toque la celda. Esta es la be.',
    ]);
    expect(mascaras(falso)).toEqual([A, B]);
    expect(
      escritura().getByText(/Faltan 9 letras por presentar\. La primera que falta es la a\.$/),
    ).toBeTruthy();
  });

  it('U5: una presentación que quedó vieja en la espera no se envía', async () => {
    const { usuario, falso, anuncios } = await montar();
    await usuario.click(boton(PRESENTAR));
    await esperarCelda(falso, A);
    await usuario.click(boton(SIGUIENTE));
    await usuario.click(boton(PRESENTAR));
    await usuario.click(boton(SIGUIENTE));
    await usuario.click(boton(PRESENTAR));

    await confirmar(falso, A);
    await confirmar(falso, C);

    await vi.waitFor(
      () => expect(anuncios.at(-1)).toBe('Letra 3 de 10. Toque la celda. Esta es la ce.'),
      ESPERA,
    );
    expect(mascaras(falso)).toEqual([A, C]);
    expect(anuncios.filter((a) => INVITA_A_TOCAR.test(a))).toHaveLength(1);
    expect(escritura().getByText(/^.*Faltan 9 letras por presentar\./)).toBeTruthy();
  });

  it('U6: un módulo cerrado también es un pedido', async () => {
    const { usuario, falso, anuncios } = await montar();
    await usuario.click(boton(PRESENTAR));
    await esperarCelda(falso, A);

    await usuario.click(boton(/^Módulo 2/));
    await esperarAnuncios(anuncios, ['Módulo 2 cerrado. Se abre al aprobar el módulo 1.']);
    await confirmar(falso, A);
    await pausa(REPOSO_MS);

    expect(anuncios).toHaveLength(1);
    expect(escritura().getByText(FALTAN_10)).toBeTruthy();
  });

  it('U8: no se anuncia la falla de una orden que ya no se pide', async () => {
    const { usuario, falso, anuncios } = await montar();
    await usuario.click(boton(PRESENTAR));
    const id = await esperarCelda(falso, A);
    await usuario.click(boton(SIGUIENTE));
    await esperarAnuncios(anuncios, ['Letra 2 de 10.']);

    falso.emitir({ t: 'err', id, code: 'SERVO_TIMEOUT' });
    await pausa(REPOSO_MS);

    expect(anuncios).toEqual(['Letra 2 de 10.']);
  });

  it('U9: si era la última letra del módulo, la escritura no se abre', async () => {
    const { usuario, falso, anuncios } = await montar({ presentadas: 9 });
    await usuario.click(boton(SIGUIENTE));
    await usuario.click(boton(PRESENTAR));
    await esperarCelda(falso, 26); // la jota

    await usuario.click(boton(SIGUIENTE));
    await confirmar(falso, 26);
    await pausa(REPOSO_MS);

    expect(anuncios.at(-1)).toBe('Volvió a la primera letra del módulo. Letra 1 de 10.');
    expect(hayAreaDeEscritura()).toBe(false);
    expect(escritura().getByText(/Falta presentar la jota\.$/)).toBeTruthy();
  });

  it('U11: con el ack ya recibido, lo que no llegó a sonar tampoco cuenta', async () => {
    const { usuario, falso, anuncios } = await montar();
    await usuario.click(boton(PRESENTAR));
    await confirmarSinQueSuene(falso, A, /^En la celda: punto 1, la a\./);

    fireEvent.click(boton(SIGUIENTE));
    await pausa(REPOSO_MS);

    expect(anuncios).toEqual(['Letra 2 de 10.']);
    expect(escritura().getByText(FALTAN_10)).toBeTruthy();
  });

  it('si se desconecta apenas llega el ack, la letra no suena ni cuenta', async () => {
    const { usuario, falso, anuncios } = await montar();
    await usuario.click(boton(PRESENTAR));
    await confirmarSinQueSuene(falso, A, /^En la celda: punto 1, la a\./);

    falso.desconectarCable();
    await vi.waitFor(() => expect(anuncios.at(-1)).toMatch(/^Se desconectó/), ESPERA);
    expect(anuncios).not.toContain(LETRA_A);
    await usuario.click(boton('Reconectar'));

    await vi.waitFor(() => expect(anuncios.at(-1)).toMatch(FALTAN_10), ESPERA);
  });

  it('si se cambia de dispositivo apenas se movió la celda, tampoco suena ni cuenta', async () => {
    const usuario = userEvent.setup();
    const { puerto } = puertoFalso();
    simularSerial(() => Promise.resolve(puerto));
    render(<App />);
    await screen.findByText(/^Simulador listo\./, {}, ESPERA);
    const anuncios = registrarCadaAnuncio(screen.getByRole('status'));
    await usuario.click(boton(PRESENTAR));
    await vi.waitFor(() => screen.getByText(/^En la celda: punto 1, la a\./), {
      timeout: 1_000,
      interval: 2,
    });

    fireEvent.click(boton(NOMBRE_BOTON_CONECTAR));
    await vi.waitFor(() => expect(anuncios.at(-1)).toMatch(/^Dispositivo listo\./), ESPERA);

    expect(anuncios).toHaveLength(1);
    expect(anuncios[0]).toMatch(FALTAN_10);
  });
});

describe('RF-18 y RF-07: repetir la misma orden', () => {
  it.each(['botón', 'tecla Repetir'])(
    'U3: durante el movimiento, con el %s, hay una sola orden y una sola narración',
    async (medio) => {
      const { usuario, falso, anuncios } = await montar();
      await usuario.click(boton(PRESENTAR));
      await esperarCelda(falso, A);

      if (medio === 'botón') await usuario.click(boton(PRESENTAR));
      else falso.emitir({ t: 'key', k: 'repeat' });
      await pausa(50);
      await confirmar(falso, A);

      await esperarAnuncios(anuncios, [LETRA_A]);
      await pausa(REPOSO_MS);
      expect(anuncios).toEqual([LETRA_A]);
      expect(mascaras(falso)).toEqual([A]);
      expect(escritura().getByText(FALTAN_9)).toBeTruthy();
    },
  );

  it('U3: si la orden falla, la falla se dice una vez y se puede volver a pedir', async () => {
    const { usuario, falso, anuncios } = await montar();
    await usuario.click(boton(PRESENTAR));
    const id = await esperarCelda(falso, A);
    await usuario.click(boton(PRESENTAR));

    falso.emitir({ t: 'err', id, code: 'SERVO_TIMEOUT' });
    await vi.waitFor(() => expect(anuncios[0]).toMatch(/^La celda no respondió:/), ESPERA);
    await pausa(REPOSO_MS);
    expect(anuncios).toHaveLength(1);

    falso.recibidos.length = 0;
    await usuario.click(boton(PRESENTAR));
    await confirmar(falso, A);
    await vi.waitFor(() => expect(anuncios.at(-1)).toBe(LETRA_A), ESPERA);
  });

  it('U4: cuando ya se narró, presentar otra vez la levanta y la narra de nuevo', async () => {
    const { usuario, falso, anuncios } = await montar();
    await usuario.click(boton(PRESENTAR));
    await confirmar(falso, A);
    await esperarAnuncios(anuncios, [LETRA_A]);
    falso.recibidos.length = 0;

    await usuario.click(boton(PRESENTAR));
    await confirmar(falso, A);

    await esperarAnuncios(anuncios, [LETRA_A, LETRA_A]);
  });

  it('U10: «Repetir instrucción» deja sin narrar lo que se estaba mostrando', async () => {
    const { usuario, falso, anuncios } = await montar({ presentadas: 10 });
    await usuario.click(boton('Mostrar en la celda'));
    await esperarCelda(falso, A);

    await usuario.click(boton('Repetir instrucción'));
    await confirmar(falso, A);
    await pausa(REPOSO_MS);

    expect(anuncios).toEqual(['Escriba la a.']);
  });

  it('«Mostrar en la celda» dos veces invita a tocar una sola vez', async () => {
    const { usuario, falso, anuncios } = await montar({ presentadas: 10 });
    await usuario.click(boton('Mostrar en la celda'));
    const primera = await esperarCelda(falso, A);
    await usuario.click(boton('Mostrar en la celda'));

    falso.emitir({ t: 'ack', id: primera, ms: 5 });
    await vi.waitFor(() => expect(mascaras(falso)).toEqual([A, A]), ESPERA);
    await pausa(REPOSO_MS);
    expect(anuncios).toEqual([]);
    await confirmar(falso, A);

    await esperarAnuncios(anuncios, ['La a: punto 1. Tóquela y luego escríbala.']);
  });
});

describe('RF-18: un roce de los pulsadores durante la presentación', () => {
  it('U7: se ignora: no suena nada antes y la letra se narra y cuenta', async () => {
    const { usuario, falso, anuncios } = await montar();
    await usuario.click(boton(PRESENTAR));
    await esperarCelda(falso, A);

    presionarPunto(falso, 2);
    soltarPunto(falso, 2);
    await pausa(REPOSO_MS);
    expect(anuncios).toEqual([]);
    await confirmar(falso, A);

    await esperarAnuncios(anuncios, [LETRA_A]);
    expect(escritura().getByText(FALTAN_9)).toBeTruthy();
    // Tampoco cambia lo que repite la tecla Repetir: la presentación.
    falso.recibidos.length = 0;
    falso.emitir({ t: 'key', k: 'repeat' });
    await esperarCelda(falso, A);
  });

  it('U7: también si el dedo se levanta cuando la celda ya está quieta', async () => {
    const { usuario, falso, anuncios } = await montar();
    await usuario.click(boton(PRESENTAR));
    await esperarCelda(falso, A);
    presionarPunto(falso, 2);
    await confirmar(falso, A);
    await esperarAnuncios(anuncios, [LETRA_A]);

    soltarPunto(falso, 2);
    await pausa(REPOSO_MS);

    expect(anuncios).toEqual([LETRA_A]);
  });

  it('U7: también entre el ack y la narración', async () => {
    const { usuario, falso, anuncios } = await montar();
    await usuario.click(boton(PRESENTAR));
    await confirmarSinQueSuene(falso, A, /^En la celda: punto 1, la a\./);

    emitirAcorde(falso, 2);
    await esperarAnuncios(anuncios, [LETRA_A]);
    await pausa(REPOSO_MS);

    expect(anuncios).toEqual([LETRA_A]);
  });

  it('U7: con la escritura abierta no se evalúa ni mueve la celda', async () => {
    const { usuario, falso, anuncios } = await montar({ presentadas: 10 });
    await usuario.click(boton(PRESENTAR));
    await esperarCelda(falso, 26); // la jota, la última que se presentó

    presionarPunto(falso, 1); // la letra que se pide escribir es la a
    soltarPunto(falso, 1);
    await pausa(REPOSO_MS);
    expect(anuncios).toEqual([]);
    await confirmar(falso, 26);
    await cerrarLetra(); // tampoco después

    await vi.waitFor(() => expect(anuncios[0]).toMatch(/^Letra 10 de 10\. Toque/), ESPERA);
    expect(mascaras(falso)).toEqual([26]);
    expect(escritura().getByText('Faltan 10 letras por escribir.')).toBeTruthy();
  });

  it('U7: con la presentación ya cancelada, lo que se escribe es una respuesta', async () => {
    const { usuario, falso, anuncios } = await montar({ presentadas: 10 });
    await usuario.click(boton(PRESENTAR));
    await esperarCelda(falso, 26);
    await usuario.click(boton('Repetir instrucción'));
    await esperarAnuncios(anuncios, ['Escriba la a.']);

    presionarPunto(falso, 1);
    await confirmar(falso, 26); // la celda se detiene con el dedo todavía apoyado
    await pausa(50);
    soltarPunto(falso, 1);
    await cerrarLetra();

    await esperarAnuncios(anuncios, ['Escriba la a.', 'Correcto: la a. Ahora escriba la be.']);
  });

  it('U7: escribir en pantalla no convierte en respuesta un roce de antes', async () => {
    const { usuario, falso, anuncios } = await montar({ presentadas: 10 });
    await usuario.click(boton(PRESENTAR));
    await esperarCelda(falso, 26);
    presionarPunto(falso, 1);

    await usuario.click(boton('2'));
    await usuario.click(boton('Enviar celda'));
    await vi.waitFor(() => expect(anuncios.at(-1)).toMatch(/^Escribió el coma\./), ESPERA);
    await confirmar(falso, 26);
    await adelantar(0);
    falso.emitir({ t: 'ack', id: falso.recibidos.findLast((m) => m.t === 'clear')!.id, ms: 5 });
    await confirmar(falso, A); // la letra correcta (RF-16)
    await pausa(REPOSO_MS);
    soltarPunto(falso, 1);
    await cerrarLetra();

    expect(anuncios).toHaveLength(2); // el error y la invitación a comparar
    expect(escritura().getByText('Faltan 10 letras por escribir.')).toBeTruthy();
  });

  it('U7: con la celda quieta, el aviso suena como siempre', async () => {
    const { usuario, falso, anuncios } = await montar();
    await usuario.click(boton(PRESENTAR));
    await confirmar(falso, A);
    await esperarAnuncios(anuncios, [LETRA_A]);

    presionarPunto(falso, 2);
    soltarPunto(falso, 2);

    await vi.waitFor(() => expect(anuncios.at(-1)).toMatch(/^Todavía no se puede escribir\./));
  });

  it('U7: una presentación que falla no deja los pulsadores sordos', async () => {
    const { usuario, falso, anuncios } = await montar();
    await usuario.click(boton(PRESENTAR));
    falso.emitir({ t: 'err', id: await esperarCelda(falso, A), code: 'SERVO_TIMEOUT' });
    await vi.waitFor(() => expect(anuncios[0]).toMatch(/^La celda no respondió:/), ESPERA);

    presionarPunto(falso, 2);
    soltarPunto(falso, 2);

    await vi.waitFor(() => expect(anuncios.at(-1)).toMatch(/^Todavía no se puede escribir\./));
  });
});

describe('RF-04: una invitación a tocar vale solo con la celda quieta', () => {
  it('si la celda se vuelve a mover antes de que suene, no suena', async () => {
    const { usuario, falso, anuncios } = await montar();
    await usuario.click(boton('Levantar el punto 4'));
    await confirmarSinQueSuene(falso, 8, /^En la celda: punto 4/);

    fireEvent.click(boton(PRESENTAR));
    await pausa(REPOSO_MS);

    expect(anuncios).toEqual([]);
  });

  it('la invitación que ya sonó se retira de la región cuando la celda se vuelve a mover', async () => {
    const { usuario, falso, anuncios } = await montar();
    await usuario.click(boton(PRESENTAR));
    await confirmar(falso, A);
    await esperarAnuncios(anuncios, [LETRA_A]);

    await usuario.click(boton('Levantar el punto 4'));
    await esperarCelda(falso, 8);

    expect(screen.getByRole('status').textContent).toBe('');
  });

  it('las órdenes de las herramientas de prueba también son pedidos', async () => {
    const { usuario, falso, anuncios } = await montar();
    await usuario.click(boton(PRESENTAR));
    await esperarCelda(falso, A);

    await usuario.click(boton('Levantar el punto 4'));
    await confirmar(falso, A);
    await confirmar(falso, 8);

    await esperarAnuncios(anuncios, ['Punto 4. Ya puede tocar la celda.']);
    expect(escritura().getByText(FALTAN_10)).toBeTruthy();
  });

  it('un error de escritura mientras se muestra la letra calla la invitación: la celda se mueve', async () => {
    const { usuario, falso, anuncios } = await montar({ presentadas: 10 });
    await usuario.click(boton('Mostrar en la celda'));
    await esperarCelda(falso, A);

    // Con el teclado: mientras la letra sube, los botones se ignoran (F5, caso 86).
    tecla('keyDown', 'd');
    tecla('keyUp', 'd');
    await vi.waitFor(() => expect(anuncios[0]).toMatch(/^Escribió el coma\./), ESPERA);
    await confirmar(falso, A);
    await pausa(REPOSO_MS);

    expect(anuncios).toHaveLength(1);
  });
});
