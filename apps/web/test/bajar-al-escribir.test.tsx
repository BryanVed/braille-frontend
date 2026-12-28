// RF-16 (P8, P11 y P12): lo que está arriba para tocarlo baja, en silencio, cuando se empieza a escribir.
// Los números son los de los casos aprobados de F5.
import { cleanup, fireEvent, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { FirmwareFalso } from '@braille/device/pruebas';
import {
  NOMBRE_BOTON_RECONECTAR,
  adelantar,
  conElRelojQuieto,
  pasarVentana,
  usarRelojSimulado,
} from './ayudas';
import {
  MARCADOS,
  cambiarOpciones,
  confirmar,
  dictar,
  elegirTiempo,
  escribiendo,
  escribiendoConVoz,
  fallar,
  ordenes,
  pasar,
  presionar,
  pulsar,
  soltar,
  tecla,
} from './ayudas-escritura';
import { PRESENTAR, boton, cerrarLetra, montar } from './ayudas-modulo';

vi.setConfig({ testTimeout: 20_000 });
usarRelojSimulado();

const MOSTRAR = 'Mostrar en la celda';
const ACIERTO = 'Correcto: la a. Ahora escriba la be.';
const NO_BAJO = 'La celda no confirmó que bajó. Puede seguir escribiendo.';

afterEach(() => {
  cleanup();
  localStorage.clear();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

/** Tras la lectura, con la jota arriba y la a dictada. La celda confirma cuando la prueba lo ordena. */
async function conLaJotaArriba() {
  const contexto = await escribiendo();
  cambiarOpciones(contexto.falso, { responderAck: false });
  return contexto;
}
const marcados = () => screen.getByText(MARCADOS).textContent;
const virtual = () => within(screen.getByRole('region', { name: 'Celda virtual' }));
const tocar = (letra: string) => {
  tecla('keyDown', letra);
  tecla('keyUp', letra);
};

describe('RF-16: la celda baja al empezar a escribir', () => {
  it('71, 74 y 79: el primer botón la baja una vez, marca su punto y no suena nada', async () => {
    const { falso, anuncios } = await conLaJotaArriba();
    expect(screen.getByRole('status').textContent).toMatch(/Toque la celda/);
    await presionar(falso, 1);
    expect(ordenes(falso)).toEqual([0]);
    expect(marcados()).toBe('Marcados con el dispositivo: punto 1.');
    expect(screen.getByRole('status').textContent).toBe('');
    await confirmar(falso);
    await soltar(falso, 1);
    await cerrarLetra();
    expect(anuncios).toEqual([ACIERTO]);

    await pulsar(falso, 1, 2);
    await cerrarLetra();
    expect(anuncios.at(-1)).toMatch(/^Correcto: la be\./);
    expect(ordenes(falso)).toEqual([0]);
  });

  it('72: mientras baja, los demás puntos cuentan y el resultado no la espera', async () => {
    const { usuario, falso, anuncios } = await conLaJotaArriba();
    await dictar(usuario, 'b');
    await elegirTiempo(usuario, 2);
    await conElRelojQuieto(async () => {
      await pulsar(falso, 1);
      await pulsar(falso, 2);
      expect(ordenes(falso)).toEqual([0]);
      await pasar(1_400);
      falso.emitir({ t: 'err', id: falso.recibidos[0]!.id, code: 'BUSY' }); // la app reintenta
      await pasar(550);
      expect(anuncios).toEqual([]);
      await pasar(150); // la bajada todavía no confirma ni falla
    });
    expect(anuncios[0]).toMatch(/^Correcto: la be\./);
    expect(ordenes(falso).every((m) => m === 0)).toBe(true);
  });

  it('73: la letra correcta sube después de bajar, y la invitación espera solo su ack', async () => {
    const { falso, anuncios } = await conLaJotaArriba();
    cambiarOpciones(falso, { retardoAckMs: 1_200, responderAck: true });
    tocar('d'); // el teclado evalúa al soltar: así la celda sigue bajando
    await adelantar(100);
    expect(anuncios).toHaveLength(1);
    expect(ordenes(falso)).toEqual([0]);
    await pasar(1_600);
    expect(ordenes(falso)).toEqual([0, 1]);
    expect(anuncios).toHaveLength(1);
    await pasar(1_000);
    expect(anuncios).toHaveLength(2);
    expect(anuncios[1]).toMatch(/^Esta es la a\. Toque la celda y compare\./);
  });

  it('89: si se pierde el primer press, todos los puntos cuentan y la orden es una', async () => {
    const { usuario, falso, anuncios } = await conLaJotaArriba();
    await dictar(usuario, 'c');
    falso.emitir({ t: 'chord', m: 9 });
    await adelantar(0);
    expect(ordenes(falso)).toEqual([0]);
    expect(marcados()).toBe('Marcados con el dispositivo: puntos 1 y 4.');
    await confirmar(falso);
    await cerrarLetra();
    expect(anuncios.at(-1)).toMatch(/^Correcto: la ce\./);
    expect(ordenes(falso)).toEqual([0]);
  });

  it('81: cambiar la letra o la orientación no la mueve', async () => {
    const { usuario, falso } = await conLaJotaArriba();
    await dictar(usuario, 'c');
    await usuario.click(boton('Directa, sin espejo'));
    await pasar(500);
    expect(ordenes(falso)).toEqual([]);
    await presionar(falso, 1);
    expect(ordenes(falso)).toEqual([0]);
  });

  it('78: un botón que no se acepta no la baja', async () => {
    const { usuario, falso } = await conLaJotaArriba();
    await usuario.click(boton(PRESENTAR));
    await presionar(falso, 1); // mientras se presenta
    await confirmar(falso);
    await adelantar(200);
    await presionar(falso, 2); // del mismo grupo
    expect(ordenes(falso)).toEqual([26]);
    await soltar(falso, 1, 2);
    await presionar(falso, 1);
    expect(ordenes(falso)).toEqual([26, 0]);
  });

  it('78: con la escritura cerrada tampoco', async () => {
    const { usuario, falso } = await montar();
    await usuario.click(boton(PRESENTAR));
    await pasar(300);
    await pulsar(falso, 1);
    await pasar(300);
    expect(ordenes(falso)).toEqual([1]);
  });

  it('80: Repetir vuelve a presentar antes del primer botón, y después relee la consigna', async () => {
    const { falso, anuncios } = await conLaJotaArriba();
    falso.emitir({ t: 'key', k: 'repeat' });
    await adelantar(0);
    expect(ordenes(falso)).toEqual([26]);
    await confirmar(falso);
    await adelantar(200);
    await pulsar(falso, 1);
    await confirmar(falso);
    falso.emitir({ t: 'key', k: 'repeat' });
    await adelantar(200);
    expect(anuncios.at(-1)).toBe('Escriba la a.');
    expect(ordenes(falso)).toEqual([26, 0]);
  });

  it('82: con el teclado baja con la primera tecla, que cuenta', async () => {
    const { falso, anuncios } = await conLaJotaArriba();
    tecla('keyDown', 'f');
    await adelantar(0);
    expect(ordenes(falso)).toEqual([0]);
    tecla('keyUp', 'f');
    await adelantar(100);
    expect(anuncios).toEqual([ACIERTO]);
    await confirmar(falso);
    tocar('f');
    tocar('f');
    await adelantar(100);
    expect(ordenes(falso).filter((m) => m === 0)).toHaveLength(1);
  });

  it('83: con la celda virtual baja al marcar el primer punto, no al enviar', async () => {
    const { usuario, falso, anuncios } = await conLaJotaArriba();
    await usuario.click(virtual().getByRole('button', { name: '1' }));
    await adelantar(0);
    expect(ordenes(falso)).toEqual([0]);
    await confirmar(falso);
    await usuario.click(boton('Enviar celda'));
    await adelantar(100);
    expect(anuncios).toEqual([ACIERTO]);
    expect(ordenes(falso)).toEqual([0]);
  });

  it('83: si después se presenta otra letra, enviar lo que ya estaba marcado también la baja', async () => {
    const { usuario, falso, anuncios } = await conLaJotaArriba();
    await usuario.click(virtual().getByRole('button', { name: '1' }));
    await confirmar(falso);
    await usuario.click(boton(PRESENTAR));
    await confirmar(falso);
    await adelantar(200);
    await usuario.click(boton('Enviar celda'));
    await adelantar(200);
    expect(ordenes(falso)).toEqual([0, 26, 0]);
    expect(anuncios.at(-1)).toBe(ACIERTO);
  });

  it('84 y 86: tras «Mostrar en la celda» baja igual; mientras sube, los botones se ignoran', async () => {
    const { usuario, falso, anuncios } = await conLaJotaArriba();
    await usuario.click(boton(MOSTRAR));
    await presionar(falso, 1);
    await confirmar(falso);
    await adelantar(200);
    expect(anuncios.at(-1)).toMatch(/^La a: .*Tóquela y luego escríbala\.$/);
    await soltar(falso, 1);
    await pasar(4_000);
    expect(anuncios).toHaveLength(1);
    expect(ordenes(falso)).toEqual([1]);

    await pulsar(falso, 1);
    expect(ordenes(falso)).toEqual([1, 0]);
    await confirmar(falso);
    await cerrarLetra();
    expect(anuncios.at(-1)).toBe(ACIERTO);
  });

  it('84: tras «Mostrar en la celda», Repetir relee la consigna', async () => {
    const { usuario, falso, anuncios } = await conLaJotaArriba();
    await usuario.click(boton(MOSTRAR));
    await confirmar(falso);
    await adelantar(200);
    falso.emitir({ t: 'key', k: 'repeat' });
    await adelantar(200);
    expect(anuncios.at(-1)).toBe('Escriba la a.');
    expect(ordenes(falso)).toEqual([1]);
  });

  it('86: con la voz, los botones se ignoran hasta que termina de decir la letra mostrada', async () => {
    const { usuario, falso, sintesis } = await escribiendoConVoz();
    await usuario.click(boton(MOSTRAR));
    await adelantar(200);
    const mostrada = sintesis.sonando;
    expect(mostrada).toMatch(/^La a: /);
    await pulsar(falso, 1);
    await pasar(4_000);
    expect(sintesis.sonando).toBe(mostrada);
    expect(ordenes(falso)).toEqual([1]);
    sintesis.terminar();
    await presionar(falso, 1);
    expect(ordenes(falso)).toEqual([1, 0]);
  });

  it('86: un segundo pedido de presentar no se confunde con «Mostrar en la celda»', async () => {
    const { usuario, falso, anuncios } = await conLaJotaArriba();
    await usuario.click(boton(MOSTRAR));
    fireEvent.click(boton(PRESENTAR));
    await confirmar(falso);
    await adelantar(0);
    await confirmar(falso);
    await adelantar(200);
    expect(ordenes(falso)).toEqual([1, 26]);
    expect(anuncios).toEqual([expect.stringMatching(/^Letra 10 de 10\./)]);
  });

  it.each([PRESENTAR, MOSTRAR])(
    '88: si «%s» falla, el primer botón la manda bajar igual',
    async (nombre) => {
      const { usuario, falso } = await conLaJotaArriba();
      await presionar(falso, 1); // la baja y la deja abajo
      await confirmar(falso);
      await soltar(falso, 1);
      falso.recibidos.length = 0;
      await usuario.click(boton(nombre));
      await fallar(falso);
      await adelantar(200);
      await presionar(falso, 1);
      expect(ordenes(falso).at(-1)).toBe(0);
      expect(marcados()).toBe('Marcados con el dispositivo: punto 1.');
    },
  );

  it.each(['el teclado', 'la celda virtual'])(
    '91: escribir con %s durante una presentación la cancela, y lo escrito cuenta',
    async (entrada) => {
      const { usuario, falso, anuncios } = await conLaJotaArriba();
      await usuario.click(boton(PRESENTAR));
      await adelantar(0);
      if (entrada === 'el teclado') tocar('f');
      else {
        await usuario.click(virtual().getByRole('button', { name: '1' }));
        await usuario.click(boton('Enviar celda'));
      }
      await adelantar(100);
      await confirmar(falso); // la jota terminó de subir
      await adelantar(0);
      expect(ordenes(falso)).toEqual([26, 0]);
      await confirmar(falso);
      await pasar(1_000);
      expect(anuncios).toEqual([ACIERTO]);
    },
  );
});

describe('RF-16: la celda no confirma que bajó (75 y 90)', () => {
  it('se avisa una vez, después del resultado, y no se reintenta', async () => {
    const { falso, anuncios } = await conLaJotaArriba();
    await pulsar(falso, 1);
    await fallar(falso);
    await pasar(500);
    expect(anuncios).toEqual([]);
    expect(marcados()).toBe('Marcados con el dispositivo: punto 1.');
    await cerrarLetra();
    await pasar(1_000);
    expect(anuncios).toEqual([ACIERTO, NO_BAJO]);

    await pulsar(falso, 1, 2);
    await cerrarLetra();
    await pasar(1_000);
    expect(anuncios).toHaveLength(3);
    expect(ordenes(falso)).toEqual([0]);
  });

  it('si la falla se conoce después del resultado, sale entonces', async () => {
    const { falso, anuncios } = await conLaJotaArriba();
    tocar('f');
    await pasar(500);
    expect(anuncios).toEqual([ACIERTO]);
    await fallar(falso);
    await pasar(500);
    expect(anuncios).toEqual([ACIERTO, NO_BAJO]);
  });

  it.each(['los botones', 'el teclado', 'la celda virtual'])(
    'si ya se marca otra letra con %s, espera su resultado',
    async (entrada) => {
      const { usuario, falso, anuncios } = await conLaJotaArriba();
      tocar('f');
      await pasar(500);
      if (entrada === 'los botones') await presionar(falso, 1);
      else if (entrada === 'el teclado') tecla('keyDown', 'f');
      else await usuario.click(virtual().getByRole('button', { name: '1' }));
      await fallar(falso);
      await pasar(1_000);
      expect(anuncios).toEqual([ACIERTO]);
      if (entrada === 'los botones') {
        await pulsar(falso, 2);
        await soltar(falso, 1);
        await cerrarLetra();
      } else if (entrada === 'el teclado') {
        tocar('d');
        tecla('keyUp', 'f');
      } else {
        await usuario.click(virtual().getByRole('button', { name: '2' }));
        await usuario.click(boton('Enviar celda'));
      }
      await pasar(1_000);
      expect(anuncios).toEqual([ACIERTO, 'Correcto: la be. Ahora escriba la ce.', NO_BAJO]);
    },
  );

  it('con la voz no corta el resultado', async () => {
    const { falso, sintesis } = await escribiendoConVoz();
    cambiarOpciones(falso, { responderAck: false });
    tocar('f');
    await adelantar(100);
    await fallar(falso);
    await pasar(500);
    expect(sintesis.dichas).toEqual([ACIERTO]);
    sintesis.terminar();
    await adelantar(100);
    expect(sintesis.sonando).toBe(NO_BAJO);
  });

  it('tampoco corta lo que se haya pedido después; si no alcanza a sonar, espera otro resultado', async () => {
    const { usuario, falso, sintesis } = await escribiendoConVoz();
    cambiarOpciones(falso, { responderAck: false });
    tocar('f');
    await adelantar(100);
    sintesis.terminar();
    await usuario.click(boton('Repetir instrucción'));
    await adelantar(100);
    await fallar(falso);
    await adelantar(100);
    expect(sintesis.sonando).toBe('Escriba la be.');
    await usuario.click(boton('Repetir instrucción'));
    await adelantar(100);
    sintesis.terminar();
    await adelantar(100);
    expect(sintesis.sonando).toBe('');

    tecla('keyDown', 'f');
    tecla('keyDown', 'd');
    tecla('keyUp', 'f');
    tecla('keyUp', 'd');
    await adelantar(100);
    sintesis.terminar();
    await adelantar(100);
    expect(sintesis.dichas.slice(-2)).toEqual(['Correcto: la be. Ahora escriba la ce.', NO_BAJO]);
  });

  it('90: si la letra se cierra con error no se avisa, y la letra correcta sube igual', async () => {
    const { falso, anuncios } = await conLaJotaArriba();
    await pulsar(falso, 1, 2);
    await fallar(falso);
    await cerrarLetra();
    expect(ordenes(falso)).toEqual([0, 1]);
    await confirmar(falso);
    await pasar(2_000);
    expect(anuncios).toEqual([
      'Escribió la be. Sobra el punto 2.',
      expect.stringMatching(/^Esta es la a\./),
    ]);
  });

  it('tampoco si después falla otra orden y la bajada nueva todavía no responde', async () => {
    const { usuario, falso, anuncios } = await conLaJotaArriba();
    await presionar(falso, 1);
    await fallar(falso);
    await usuario.click(boton(MOSTRAR));
    await fallar(falso);
    await soltar(falso, 1);
    await pasar(500);
    anuncios.length = 0;
    tocar('f');
    await pasar(1_000);
    expect(ordenes(falso)).toEqual([0, 1, 0]);
    expect(anuncios).toEqual([ACIERTO]);
    await fallar(falso);
    await pasar(1_000);
    expect(anuncios).toEqual([ACIERTO, NO_BAJO]);
  });

  it('tampoco si ya se pidió presentar una letra', async () => {
    const { usuario, falso, anuncios } = await conLaJotaArriba();
    await pulsar(falso, 1);
    await usuario.click(boton(PRESENTAR));
    await fallar(falso);
    await pasar(1_000);
    expect(anuncios).toEqual([]);
    await confirmar(falso);
    await pasar(1_000);
    expect(anuncios).toEqual([expect.stringMatching(/^Letra 10 de 10\./)]);
  });

  it('90: tampoco si la falla llega con la letra correcta ya pedida', async () => {
    const { falso, anuncios } = await conLaJotaArriba();
    tocar('d');
    await adelantar(200);
    await fallar(falso);
    await adelantar(200);
    await confirmar(falso);
    await pasar(2_000);
    expect(ordenes(falso)).toEqual([0, 1]);
    expect(anuncios).toHaveLength(2);
    expect(anuncios[1]).toMatch(/^Esta es la a\./);
  });

  it('no se avisa si la celda ya se movió bien por otra orden', async () => {
    const { usuario, falso, anuncios } = await conLaJotaArriba();
    await pulsar(falso, 1);
    await fallar(falso);
    await usuario.click(boton(MOSTRAR));
    await confirmar(falso);
    await adelantar(200);
    cambiarOpciones(falso, { responderAck: true });
    await pulsar(falso, 1);
    await cerrarLetra();
    await pasar(1_000);
    expect(anuncios.slice(1)).toEqual([ACIERTO]);
  });

  it('la pantalla no afirma que la celda bajó', async () => {
    const { falso } = await conLaJotaArriba();
    await pulsar(falso, 1);
    await fallar(falso);
    await adelantar(200);
    expect(screen.queryByText('Todos los puntos están abajo.')).toBeNull();
  });
});

describe('RF-16: la placa se reinicia o se desconecta (76, 77 y 87)', () => {
  it.each(['durante la bajada', 'antes del primer botón'])(
    '76 y 87: con un boot %s no se manda otra orden',
    async (cuando) => {
      const { falso, anuncios } = await conLaJotaArriba();
      const baja = cuando === 'durante la bajada';
      if (baja) await pulsar(falso, 1);
      falso.recibidos.length = 0;
      falso.reiniciar();
      await pasar(2_000);
      expect(anuncios).toEqual([
        baja
          ? 'Dispositivo listo. Los puntos que había marcado se borraron. Escriba otra vez la a.'
          : 'Dispositivo listo. Escriba la a.',
      ]);
      await pulsar(falso, 1);
      await cerrarLetra();
      expect(anuncios.at(-1)).toBe(ACIERTO);
      expect(ordenes(falso)).toEqual([]);
    },
  );

  it.each([
    ['', () => undefined],
    [' y se pulsa Repetir', (f: FirmwareFalso) => f.emitir({ t: 'key', k: 'repeat' })],
    [' y se pide una letra', () => fireEvent.click(boton(MOSTRAR))],
  ] as const)(
    '87: tampoco si se desconecta antes de terminar de volver%s: la placa ya la bajó',
    async (_que, pedir) => {
      const { usuario, falso } = await conLaJotaArriba();
      cambiarOpciones(falso, { responderHello: false });
      falso.reiniciar();
      await adelantar(100);
      pedir(falso);
      await adelantar(100);
      falso.desconectarCable();
      await pasar(500);
      cambiarOpciones(falso, { responderHello: true });
      falso.recibidos.length = 0;
      await usuario.click(boton(NOMBRE_BOTON_RECONECTAR));
      await pasar(500);
      await pasarVentana();
      await pulsar(falso, 1);
      expect(marcados()).toBe('Marcados con el dispositivo: punto 1.');
      expect(ordenes(falso)).toEqual([]);
    },
  );

  it('Repetir mientras se reconecta no hace nada: lo explica el aviso de conexión', async () => {
    const { usuario, falso, anuncios } = await conLaJotaArriba();
    falso.desconectarCable();
    await pasar(500);
    cambiarOpciones(falso, { responderHello: false });
    falso.recibidos.length = 0;
    await usuario.click(boton(NOMBRE_BOTON_RECONECTAR));
    await pasar(100);
    falso.emitir({ t: 'key', k: 'repeat' });
    await pasar(300);
    expect(anuncios.filter((a) => a.startsWith('La celda no respondió'))).toEqual([]);
    expect(ordenes(falso)).toEqual([]);
  });

  it.each(['durante la bajada', 'antes del primer botón', 'con la celda ya abajo'])(
    '77 y 87: con una desconexión %s',
    async (cuando) => {
      const { usuario, falso } = await conLaJotaArriba();
      if (cuando !== 'antes del primer botón') await pulsar(falso, 1);
      if (cuando === 'con la celda ya abajo') await confirmar(falso);
      falso.desconectarCable();
      await pasar(500);
      falso.recibidos.length = 0;
      await usuario.click(boton(NOMBRE_BOTON_RECONECTAR));
      await pasar(500);
      await pasarVentana();
      await pulsar(falso, 1);
      expect(ordenes(falso)).toEqual(cuando === 'con la celda ya abajo' ? [] : [0]);
    },
  );
});
