// RF-16: tras un error, la celda levanta la letra correcta, el sitio invita a compararla y el siguiente
// botón empieza un nuevo intento. Los números son los de los casos aprobados de F5.
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { FirmwareFalso } from '@braille/device/pruebas';
import { App } from '../src/App';
import {
  ESPERA,
  NOMBRE_BOTON_RECONECTAR,
  adelantar,
  completarLectura,
  conElRelojQuieto,
  pasarVentana,
  registrarCadaAnuncio,
  usarRelojSimulado,
  type Usuario,
} from './ayudas';
import {
  MARCADOS,
  cambiarOpciones,
  confirmar,
  dictar,
  elegirTiempo,
  enviarVirtual,
  escribiendo,
  escribiendoConVoz,
  fallar,
  listaDeLetras,
  ordenes,
  pasar,
  presionar,
  pulsar,
  soltar,
  tecla,
} from './ayudas-escritura';
import { PRESENTAR, SIGUIENTE, boton, cerrarLetra, escribir, escritura } from './ayudas-modulo';
import { SintesisFalsa, instalarSintesis } from './sintesis-falsa';

vi.setConfig({ testTimeout: 20_000 });
usarRelojSimulado();

const ERROR = 'Escribió la be. Sobró el punto 2.';
const COMPARE = 'Esta es la a. Toque la celda y compare.';
const CON_BOTONES =
  'Para intentarlo otra vez, presione cualquier botón de puntos y espere a que le pida escribir.';
const INVITACION = `${COMPARE} En la celda está como se lee; en los botones va en espejo. ${CON_BOTONES}`;
const INVITACION_DIRECTA = `${COMPARE} ${CON_BOTONES}`;
const INVITACION_TECLADO = `${COMPARE} Para intentarlo otra vez, presione cualquier tecla de puntos y espere a que le pida escribir.`;
const INVITACION_VIRTUAL = `${COMPARE} Para intentarlo otra vez, marque un punto en la celda virtual.`;
const OTRA_VEZ =
  'Para intentar otra vez la a, presione cualquier botón de puntos y espere a que le pida escribir.';
const ACIERTO = 'Correcto: la a. Ahora escriba la be.';
const SOLTAR = 'Suelte todos los botones y luego escriba la a.';
const NO_BAJO = 'La celda no confirmó que bajó. Puede seguir escribiendo.';
const DESCONEXION = /^Se desconectó el dispositivo\./;

afterEach(() => {
  cleanup();
  localStorage.clear();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

/** Confirma sola, pero no antes de que la prueba suelte el botón. */
const LENTA = { responderAck: true, retardoAckMs: 200 };

type Contexto = Awaited<ReturnType<typeof escribiendo>>;

/** Se pide la a y se escribe la be. Desde aquí, la celda solo confirma cuando la prueba lo ordena. */
async function equivocarse<T extends Contexto>(contexto: T): Promise<T> {
  const { falso } = contexto;
  await pulsar(falso, 1, 2);
  await adelantar(200); // termina lo que el primer botón haya movido
  falso.recibidos.length = 0;
  cambiarOpciones(falso, { responderAck: false });
  await cerrarLetra();
  return contexto;
}
/** Y la celda ya muestra la a, con la invitación hecha. */
async function comparando(...opciones: Parameters<typeof escribiendo>) {
  const contexto = await equivocarse(await escribiendo(...opciones));
  await confirmar(contexto.falso);
  await pasar(700);
  return contexto;
}
const virtual = () => within(screen.getByRole('region', { name: 'Celda virtual' }));
const repetirConLaTecla = (falso: FirmwareFalso) => falso.emitir({ t: 'key', k: 'repeat' });
async function escribirLaA(falso: FirmwareFalso) {
  await pulsar(falso, 1);
  await cerrarLetra();
}

describe('RF-16: respuesta y celda', () => {
  it('34 y 35: tras un acierto la celda no recibe ninguna orden, tampoco al aprobar', async () => {
    const { falso, anuncios } = await escribiendo();
    await pulsar(falso, 1);
    await cerrarLetra();
    await pasar(500);
    expect(anuncios).toEqual([ACIERTO]);
    falso.recibidos.length = 0;
    for (const puntos of [
      [1, 2],
      [1, 4],
      [1, 4, 5],
      [1, 5],
      [1, 2, 4],
      [1, 2, 4, 5],
      [1, 2, 5],
    ]) {
      await pulsar(falso, ...puntos);
      await cerrarLetra();
    }
    await pulsar(falso, 2, 4);
    await cerrarLetra();
    await pulsar(falso, 2, 4, 5);
    await cerrarLetra();
    await pasar(500);
    expect(anuncios.at(-1)).toMatch(/Módulo 1 aprobado/);
    expect(ordenes(falso)).toEqual([]);
  });

  it.each([
    ['espejo', [4], 'Marcó el punto 4. Es la a, pero invertida.', 'a', 1],
    ['faltante', [1], 'Escribió la a. Faltó el punto 4.', 'c', 9],
    ['sobrante', [1, 2], ERROR, 'a', 1],
    ['mixto', [1, 2], 'Escribió la be. Faltó el punto 4 y sobró el punto 2.', 'c', 9],
  ] as const)(
    '36: con un error de %s sube la letra pedida',
    async (_tipo, puntos, texto, id, m) => {
      const { usuario, falso, anuncios } = await escribiendo();
      if (id !== 'a') await dictar(usuario, id);
      await pulsar(falso, ...puntos);
      await adelantar(200);
      falso.recibidos.length = 0;
      cambiarOpciones(falso, { responderAck: false });
      await cerrarLetra();
      expect(anuncios).toEqual([texto]); // sin esperar a la celda
      expect(ordenes(falso)).toEqual([m]);
    },
  );

  it('37 y 38: la invitación suena una vez, después del ack, y aclara el espejo', async () => {
    const { falso, anuncios } = await equivocarse(await escribiendo());
    await pasar(1_000);
    expect(anuncios).toEqual([ERROR]);
    await confirmar(falso);
    await pasar(3_000);
    expect(anuncios).toEqual([ERROR, INVITACION]);
    expect(ordenes(falso)).toEqual([1]);
  });

  it('38: con los botones en directa no lo aclara', async () => {
    const contexto = await escribiendo();
    await contexto.usuario.click(boton('Directa, sin espejo'));
    await adelantar(100);
    contexto.falso.presionarPunto(1);
    contexto.falso.presionarPunto(2);
    contexto.falso.soltarPunto(1);
    contexto.falso.soltarPunto(2);
    await adelantar(200);
    cambiarOpciones(contexto.falso, { responderAck: false });
    await cerrarLetra();
    await confirmar(contexto.falso);
    await pasar(500);
    expect(contexto.anuncios.slice(-2)).toEqual([ERROR, INVITACION_DIRECTA]);
  });

  it.each([
    ['31: el teclado', INVITACION_TECLADO],
    ['31: la celda virtual', INVITACION_VIRTUAL],
  ])('%s levanta la letra correcta e invita sin aclarar el espejo', async (entrada, invitacion) => {
    const { usuario, falso, anuncios } = await escribiendo();
    if (/teclado/.test(entrada)) {
      for (const letra of ['f', 'd']) tecla('keyDown', letra);
      for (const letra of ['f', 'd']) tecla('keyUp', letra);
    } else await enviarVirtual(usuario, 1, 2);
    await pasar(1_000);
    expect(anuncios).toEqual([ERROR, invitacion]);
    expect(ordenes(falso).at(-1)).toBe(1);
  });

  it('39: si el ack tarda más que el reintento, la invitación suena una vez', async () => {
    const { falso, anuncios } = await equivocarse(await escribiendo());
    await pasar(1_700);
    expect(ordenes(falso)).toEqual([1, 1]);
    falso.emitir({ t: 'err', id: falso.recibidos.at(-1)!.id, code: 'BUSY' });
    await pasar(500);
    expect(anuncios).toEqual([ERROR]);
    falso.emitir({ t: 'ack', id: falso.recibidos.find((m) => m.t === 'cell')!.id, ms: 5 });
    await pasar(3_000);
    expect(anuncios).toEqual([ERROR, INVITACION]);
  });

  it('40: si la celda falla no invita a tocar, y se puede volver a intentar', async () => {
    const { falso, anuncios } = await equivocarse(await escribiendo());
    await fallar(falso);
    await pasar(700);
    expect(anuncios).toEqual([
      ERROR,
      'La celda no pudo mostrar la a: Los servos no llegaron a su posición a tiempo. Para intentarlo otra vez, presione cualquier botón de puntos.',
    ]);
    await pulsar(falso, 3);
    expect(ordenes(falso)).toEqual([1, 0]);
    await confirmar(falso);
    await adelantar(100);
    expect(anuncios.at(-1)).toBe('Escriba la a.');
    await escribirLaA(falso);
    expect(anuncios.at(-1)).toBe(ACIERTO);
  });

  it('40: también si nunca confirma, y Repetir la vuelve a levantar (61)', async () => {
    const { falso, anuncios } = await equivocarse(await escribiendo());
    await pasar(3_500);
    expect(anuncios.at(-1)).toMatch(/^La celda no pudo mostrar la a: .*no confirmó a tiempo/);
    falso.recibidos.length = 0;
    repetirConLaTecla(falso);
    await adelantar(100);
    expect(ordenes(falso)).toEqual([1]);
    await confirmar(falso);
    await adelantar(100);
    expect(anuncios.at(-1)).toBe(INVITACION);
  });

  it('41: si la letra correcta ya estaba arriba, se envía igual', async () => {
    const { usuario, falso, anuncios } = await escribiendo();
    await usuario.click(boton('Mostrar en la celda'));
    await pasar(300);
    cambiarOpciones(falso, { responderAck: false });
    await pulsar(falso, 1, 2);
    await fallar(falso); // no bajó: la a sigue arriba
    falso.recibidos.length = 0;
    await cerrarLetra();
    expect(ordenes(falso)).toEqual([1]);
    expect(anuncios.at(-1)).toBe(ERROR);
    await confirmar(falso);
    await adelantar(100);
    expect(anuncios.at(-1)).toBe(INVITACION);
  });
});

describe('RF-16: volver a intentar', () => {
  it('42: el primer botón baja la celda y no marca; al confirmar se pide escribir', async () => {
    const { falso, anuncios } = await comparando();
    await pulsar(falso, 1);
    expect(ordenes(falso)).toEqual([1, 0]);
    expect(screen.getByRole('status').textContent).toBe('');
    await pasar(1_000);
    expect(anuncios).toHaveLength(2);
    await confirmar(falso);
    await pasar(5_000);
    expect(anuncios.slice(2)).toEqual(['Escriba la a.']);

    await escribirLaA(falso);
    expect(anuncios.slice(3)).toEqual([ACIERTO]);
    expect(ordenes(falso)).toEqual([1, 0]);
  });

  it('42: si sigue apoyado, se pide soltarlo y todo el grupo se ignora', async () => {
    const { falso, anuncios } = await comparando();
    await presionar(falso, 1);
    await confirmar(falso);
    await adelantar(100);
    expect(anuncios.at(-1)).toBe(SOLTAR);
    await presionar(falso, 2);
    await soltar(falso, 1, 2);
    await pasar(5_000);
    expect(anuncios).toHaveLength(3);
    await escribirLaA(falso);
    expect(anuncios.at(-1)).toBe(ACIERTO);
  });

  it('42: vale también si se pierde el press y solo llega el chord', async () => {
    const { falso, anuncios } = await comparando();
    falso.emitir({ t: 'chord', m: 8 });
    await adelantar(0);
    expect(ordenes(falso)).toEqual([1, 0]);
    await confirmar(falso);
    await pasar(5_000);
    expect(anuncios.slice(2)).toEqual(['Escriba la a.']);
  });

  it('43: los botones que se presionan mientras baja se ignoran hasta soltarlos', async () => {
    const { falso, anuncios } = await comparando();
    await pulsar(falso, 1);
    await pulsar(falso, 2);
    await presionar(falso, 3);
    await confirmar(falso);
    await adelantar(100);
    expect(anuncios.at(-1)).toBe(SOLTAR);
    await soltar(falso, 3);
    await pasar(5_000);
    expect(anuncios).toHaveLength(3);
    expect(ordenes(falso)).toEqual([1, 0]);
  });

  it.each(['antes', 'después'])(
    '19 y 44: un botón anterior a la invitación, soltado %s, se ignora',
    async (cuando) => {
      const { falso, anuncios } = await equivocarse(await escribiendo());
      await presionar(falso, 1);
      if (cuando === 'antes') await soltar(falso, 1);
      await confirmar(falso);
      await pasar(700);
      expect(anuncios).toEqual([ERROR, INVITACION]);
      if (cuando === 'después') {
        await presionar(falso, 2); // del mismo grupo
        await soltar(falso, 1, 2);
      }
      await pasar(5_000);
      expect(ordenes(falso)).toEqual([1]);
      expect(screen.getByRole('status').textContent).toBe(INVITACION);
      await pulsar(falso, 1);
      expect(ordenes(falso)).toEqual([1, 0]);
    },
  );

  it('45 y 48d: si otro pedido calla la invitación, dice cómo volver a intentar', async () => {
    const { usuario, falso, anuncios } = await equivocarse(await escribiendo());
    await usuario.click(boton('Directa, sin espejo'));
    await confirmar(falso);
    await pasar(1_000);
    expect(anuncios).toEqual([
      ERROR,
      expect.stringMatching(
        /^Listo\. Los botones van sin espejo.*derecha\. Para intentar otra vez/,
      ),
    ]);
    expect(anuncios.at(-1)!.endsWith(OTRA_VEZ)).toBe(true);
    await presionar(falso, 6);
    await soltar(falso, 6);
    await confirmar(falso);
    await adelantar(100);
    expect(anuncios.at(-1)).toBe('Escriba la a.');
  });

  it('46: si no confirma que bajó, lo dice y se puede escribir igual', async () => {
    const { falso, anuncios } = await comparando();
    await pulsar(falso, 1);
    await fallar(falso);
    await adelantar(100);
    expect(anuncios.at(-1)).toBe(
      'La celda no confirmó que bajó: Los servos no llegaron a su posición a tiempo. Puede escribir igual. Escriba la a.',
    );
    await escribirLaA(falso);
    await pasar(1_000);
    expect(anuncios.at(-1)).toBe(ACIERTO);
    expect(ordenes(falso)).toEqual([1, 0]);
  });

  it('46: con un botón apoyado, pide soltarlo', async () => {
    const { falso, anuncios } = await comparando();
    await presionar(falso, 1);
    await fallar(falso);
    await adelantar(100);
    expect(anuncios.at(-1)).toMatch(/Puede escribir igual\. Suelte todos los botones y luego/);
  });

  it('47 y 48c: con el teclado, la primera tecla baja la celda y no se evalúa', async () => {
    const { falso, anuncios } = await escribiendo();
    for (const letra of ['f', 'd']) tecla('keyDown', letra);
    for (const letra of ['f', 'd']) tecla('keyUp', letra);
    await pasar(1_000);
    falso.recibidos.length = 0;
    cambiarOpciones(falso, { responderAck: false });
    tecla('keyDown', 'f');
    tecla('keyUp', 'f');
    await adelantar(0);
    expect(ordenes(falso)).toEqual([0]);
    tecla('keyDown', 'd'); // mientras baja tampoco cuenta
    await confirmar(falso);
    await adelantar(100);
    expect(anuncios.at(-1)).toBe('Suelte todas las teclas y luego escriba la a.');
    tecla('keyUp', 'd');
    await pasar(1_000);
    expect(anuncios).toHaveLength(3);
    tecla('keyDown', 'f');
    tecla('keyUp', 'f');
    await adelantar(100);
    expect(anuncios.at(-1)).toBe(ACIERTO);
  });

  it('47: tampoco se evalúa en el simulador, donde la celda baja al instante', async () => {
    const usuario = userEvent.setup();
    vi.stubGlobal('navigator', {});
    render(<App permitirSimulador />);
    await screen.findByText(/^Simulador listo\./, {}, ESPERA);
    await completarLectura(usuario);
    await adelantar(100);
    const anuncios = registrarCadaAnuncio(screen.getByRole('status'));
    tecla('keyDown', 'd');
    tecla('keyUp', 'd');
    await pasar(1_000);
    expect(anuncios.at(-1)).toBe(INVITACION_TECLADO);
    tecla('keyDown', 'f');
    await adelantar(200);
    tecla('keyUp', 'f');
    await adelantar(200);
    expect(anuncios.slice(2)).toEqual(['Suelte todas las teclas y luego escriba la a.']);
    tecla('keyDown', 'f');
    tecla('keyUp', 'f');
    await adelantar(100);
    expect(anuncios.at(-1)).toBe(ACIERTO);
  });

  it('48: en la celda virtual el punto queda marcado, y enviar espera a la celda', async () => {
    const { usuario, falso, anuncios } = await comparando();
    await usuario.click(virtual().getByRole('button', { name: '1' }));
    await adelantar(0);
    expect(ordenes(falso)).toEqual([1, 0]);
    expect(virtual().getByRole('button', { name: '1' }).getAttribute('aria-pressed')).toBe('true');
    await usuario.click(boton('Enviar celda'));
    await pasar(500);
    expect(anuncios).toHaveLength(2);
    await confirmar(falso);
    await pasar(1_000);
    expect(anuncios.slice(2)).toEqual([ACIERTO]);
    expect(escritura().getByText('Marcados: ninguno')).toBeTruthy();
  });

  it('48 y 48h: si la celda falla al bajar, lo enviado se evalúa igual, y se avisa después', async () => {
    const { usuario, falso, anuncios } = await comparando();
    await enviarVirtual(usuario, 1);
    await adelantar(0);
    await fallar(falso);
    await pasar(1_000);
    expect(anuncios.slice(2)).toEqual([ACIERTO, NO_BAJO]);
  });

  it('48e: enviar antes de la invitación no se pierde', async () => {
    const { usuario, falso, anuncios } = await equivocarse(await escribiendo());
    await usuario.click(virtual().getByRole('button', { name: '1' }));
    await adelantar(0);
    expect(ordenes(falso)).toEqual([1]); // la invitación todavía no se oye
    await usuario.click(boton('Enviar celda'));
    await confirmar(falso); // la letra correcta
    await adelantar(0);
    expect(ordenes(falso)).toEqual([1, 0]);
    await confirmar(falso);
    await pasar(1_000);
    expect(anuncios).toEqual([ERROR, ACIERTO]);
  });

  it('48e: también se evalúa si la celda no confirma que bajó', async () => {
    const { usuario, falso, anuncios } = await equivocarse(await escribiendo());
    await enviarVirtual(usuario, 1);
    await confirmar(falso);
    await adelantar(0);
    await fallar(falso);
    await pasar(1_000);
    expect(anuncios).toEqual([ERROR, ACIERTO, NO_BAJO]);
  });

  it('48e: una tecla antes de la invitación se ignora', async () => {
    const { falso, anuncios } = await equivocarse(await escribiendo());
    tecla('keyDown', 'f');
    await confirmar(falso);
    await pasar(700);
    tecla('keyUp', 'f');
    await pasar(300);
    expect(anuncios).toEqual([ERROR, INVITACION]);
    expect(ordenes(falso)).toEqual([1]);
  });

  it('48h: sin enviar, al bajar no se dice nada: ya se está escribiendo', async () => {
    const { usuario, falso, anuncios } = await comparando();
    await usuario.click(virtual().getByRole('button', { name: '1' }));
    await confirmar(falso);
    await pasar(1_000);
    expect(anuncios).toHaveLength(2);
    expect(virtual().getByRole('button', { name: '1' }).getAttribute('aria-pressed')).toBe('true');
    await usuario.click(boton('Enviar celda'));
    await pasar(300);
    expect(anuncios.slice(2)).toEqual([ACIERTO]);
  });

  it.each([
    ['un acierto', [], [ACIERTO, NO_BAJO]],
    ['un error', [2], [ERROR, INVITACION_VIRTUAL]],
  ] as const)(
    '48h: si no baja, se avisa después de %s o no hace falta',
    async (_q, mas, dichos) => {
      const { usuario, falso, anuncios } = await comparando();
      await usuario.click(virtual().getByRole('button', { name: '1' }));
      await fallar(falso);
      await pasar(500);
      expect(anuncios).toHaveLength(2);
      cambiarOpciones(falso, LENTA);
      await enviarVirtual(usuario, ...mas);
      await pasar(1_500);
      expect(anuncios.slice(2)).toEqual(dichos);
    },
  );

  it.each(['confirma', 'falla'])(
    '48h: si hay un botón apoyado que no cuenta, se pide soltarlo cuando la celda %s',
    async (como) => {
      const { usuario, falso, anuncios } = await comparando();
      await usuario.click(virtual().getByRole('button', { name: '1' }));
      await presionar(falso, 3);
      await (como === 'confirma' ? confirmar(falso) : fallar(falso));
      await pasar(500);
      expect(anuncios.slice(2)).toEqual([SOLTAR]);
    },
  );
});

describe('RF-16: botones o teclas apoyados al evaluar lo enviado (48h)', () => {
  it.each([
    [
      'botones',
      (f: FirmwareFalso) => presionar(f, 3),
      'Suelte todos los botones y luego escriba la be.',
    ],
    [
      'teclas',
      async () => void tecla('keyDown', 's'),
      'Suelte todas las teclas y luego escriba la be.',
    ],
  ] as const)('tras el acierto se pide soltar: %s', async (_que, apoyar, soltarlos) => {
    const { usuario, falso, anuncios } = await comparando();
    await enviarVirtual(usuario, 1);
    await apoyar(falso);
    await confirmar(falso);
    await pasar(1_500);
    expect(anuncios.slice(2)).toEqual([ACIERTO, soltarlos]);
  });

  it.each(['enviada', 'sin enviar'])(
    'si además la celda no baja, se dicen las dos cosas una vez: %s',
    async (como) => {
      const { usuario, falso, anuncios } = await comparando();
      await usuario.click(virtual().getByRole('button', { name: '1' }));
      if (como === 'enviada') await usuario.click(boton('Enviar celda'));
      else await usuario.click(virtual().getByRole('button', { name: '1' })); // la desmarca
      await presionar(falso, 3);
      await fallar(falso);
      await pasar(2_500);
      expect(anuncios.slice(2)).toEqual(
        como === 'enviada'
          ? [ACIERTO, 'Suelte todos los botones y luego escriba la be.', NO_BAJO]
          : [SOLTAR, NO_BAJO],
      );
    },
  );

  it('con un error no: todavía no se pide escribir', async () => {
    const { usuario, falso, anuncios } = await comparando();
    await enviarVirtual(usuario, 1, 2);
    await presionar(falso, 3);
    await confirmar(falso);
    await pasar(1_200); // la letra correcta todavía sube
    expect(anuncios.slice(2)).toEqual([ERROR]);
    await confirmar(falso);
    await pasar(1_000);
    expect(anuncios.slice(2)).toEqual([ERROR, INVITACION_VIRTUAL]);
  });
});

describe('RF-16: siempre hay salida mientras la celda baja (48a)', () => {
  /** Ya se presionó un botón y la celda está bajando. */
  async function bajando() {
    const contexto = await comparando();
    await pulsar(contexto.falso, 1);
    contexto.falso.recibidos.length = 0;
    cambiarOpciones(contexto.falso, LENTA);
    return contexto;
  }
  /** La orden de bajar que quedó sin confirmar vence a los 3 s, como con un servo atascado. */
  const VENCE_MS = 3_200;

  it('Repetir: es la misma espera, y se pide escribir una vez', async () => {
    const { falso, anuncios } = await comparando();
    await pulsar(falso, 1);
    repetirConLaTecla(falso);
    fireEvent.click(boton('Repetir instrucción'));
    await confirmar(falso);
    await pasar(1_000);
    expect(anuncios.slice(2)).toEqual(['Escriba la a.']);
    expect(ordenes(falso)).toEqual([1, 0]);
  });

  it('«Mostrar en la celda» vuelve a levantar la letra e invita', async () => {
    const { usuario, falso, anuncios } = await bajando();
    await usuario.click(boton('Mostrar en la celda'));
    await pasar(VENCE_MS);
    expect(ordenes(falso).at(-1)).toBe(1);
    expect(anuncios.at(-1)).toBe(INVITACION);
  });

  it('48f: Repetir tampoco presenta otra letra, aunque eso fuera lo último pedido', async () => {
    const { usuario, falso, anuncios } = await comparando();
    await usuario.click(boton(PRESENTAR));
    await confirmar(falso);
    await adelantar(100);
    await pulsar(falso, 1);
    repetirConLaTecla(falso);
    await adelantar(100);
    expect(ordenes(falso)).toEqual([1, 26, 0]);
    await confirmar(falso);
    await adelantar(100);
    expect(anuncios.at(-1)).toBe('Escriba la a.');
  });

  it('48f: tampoco si «Siguiente letra» se pidió mientras baja, ni se pierde lo enviado', async () => {
    const { usuario, falso, anuncios } = await comparando();
    await enviarVirtual(usuario, 1);
    await usuario.click(boton(SIGUIENTE));
    repetirConLaTecla(falso);
    await adelantar(100);
    expect(ordenes(falso)).toEqual([1, 0]);
    await confirmar(falso);
    await pasar(1_500);
    expect(anuncios.at(-1)).toBe(ACIERTO);
  });

  it('48f: después de pedir escribir, Repetir relee la consigna y no presenta', async () => {
    const { usuario, falso, anuncios } = await comparando();
    await pulsar(falso, 1);
    await usuario.click(boton(SIGUIENTE));
    await confirmar(falso);
    await pasar(1_500);
    repetirConLaTecla(falso);
    await pasar(500);
    expect(ordenes(falso)).toEqual([1, 0]);
    expect(anuncios.slice(3)).toEqual(['Escriba la a.', 'Escriba la a.']);
  });

  /** Avisos que no mueven la celda: se oyen, y la bajada sigue. */
  const AVISOS = [
    [
      'la orientación',
      (u: Usuario) => u.click(boton('Directa, sin espejo')),
      /^Listo\. Los botones van sin espejo.*derecha\.$/,
    ],
    ['un módulo cerrado', (u: Usuario) => u.click(boton(/^Módulo 2/)), /^Módulo 2 cerrado\..*1\.$/],
    [
      'un módulo no disponible',
      (u: Usuario) => u.click(boton(/^Módulo 0/)),
      /todavía no está disponible\.$/,
    ],
    [
      'el mismo módulo',
      (u: Usuario) => u.click(boton(/^Módulo 1/)),
      /^Módulo 1, Serie 1: de la a a la jota\.$/,
    ],
    ['«Siguiente letra»', (u: Usuario) => u.click(boton(SIGUIENTE)), /primera letra.*de 10\.$/],
    [
      '«Enviar celda» sin puntos',
      (u: Usuario) => u.click(boton('Enviar celda')),
      /^La celda está vacía: marque al menos un punto\.$/,
    ],
  ] as const;

  it.each(AVISOS)(
    '48f: %s no detiene la bajada, y después se pide escribir',
    async (_que, pedir, aviso) => {
      const { usuario, falso, anuncios } = await comparando({}, false, false);
      await pulsar(falso, 1);
      await pedir(usuario);
      await confirmar(falso);
      await pasar(1_500);
      expect(anuncios.slice(2)).toEqual([expect.stringMatching(aviso), 'Escriba la a.']);
      expect(ordenes(falso)).toEqual([1, 0]);
    },
  );

  it('48f: con la voz, el aviso termina antes de lo que sigue', async () => {
    const { usuario, falso, sintesis } = await equivocarse(await escribiendoConVoz());
    sintesis.terminar();
    await confirmar(falso);
    await adelantar(100);
    await pulsar(falso, 1);
    await elegirTiempo(usuario, 5);
    await confirmar(falso);
    await pasar(1_000);
    expect(sintesis.sonando).toMatch(/^Listo\. La letra se cierra 5 segundos/);
    sintesis.terminar();
    await adelantar(100);
    expect(sintesis.sonando).toBe('Escriba la a.');
  });

  it.each([
    ['confirma', [ACIERTO]],
    ['falla', [ACIERTO, NO_BAJO]],
  ] as const)(
    '48f: no borra lo enviado, y si la celda %s el resultado sale después del aviso',
    async (como, dichos) => {
      const { usuario, falso, sintesis } = await equivocarse(await escribiendoConVoz());
      sintesis.terminar();
      await confirmar(falso);
      await adelantar(100);
      await enviarVirtual(usuario, 1);
      await usuario.click(boton('Directa, sin espejo'));
      await (como === 'confirma' ? confirmar(falso) : fallar(falso));
      await pasar(500);
      expect(sintesis.sonando).toMatch(/^Listo\./);
      sintesis.dichas.length = 0;
      while (sintesis.sonando !== '') {
        sintesis.terminar();
        await adelantar(100);
      }
      expect(sintesis.dichas.slice(1)).toEqual(dichos); // antes, la segunda parte del aviso
    },
  );

  it('48f: cambiar de modo de narración tampoco pierde el resultado ni lo adelanta', async () => {
    const { usuario, falso, anuncios } = await comparando();
    await enviarVirtual(usuario, 1);
    const sintesis = new SintesisFalsa();
    instalarSintesis(sintesis);
    await usuario.click(boton('Usar la voz del sitio'));
    await adelantar(100);
    await confirmar(falso);
    await pasar(500);
    expect(sintesis.sonando).toMatch(/^La voz del sitio está activa/);
    sintesis.terminar();
    await adelantar(100);
    expect(sintesis.sonando).toBe(ACIERTO);
    expect(anuncios).toHaveLength(2);
  });

  it('48f: si no confirma que bajó, el aviso del caso 46 sale después', async () => {
    const { usuario, falso, anuncios } = await comparando();
    await pulsar(falso, 1);
    await usuario.click(boton('Directa, sin espejo'));
    await fallar(falso);
    await pasar(1_500);
    expect(anuncios.slice(2)).toEqual([
      expect.stringMatching(/^Listo\./),
      expect.stringMatching(/^La celda no confirmó que bajó: .* Escriba la a\.$/),
    ]);
  });

  it('48f: si otro pedido levanta la celda, la respuesta tardía de la bajada no vale', async () => {
    const { usuario, falso, anuncios } = await comparando();
    await pulsar(falso, 1);
    await usuario.click(boton('Mostrar en la celda'));
    await confirmar(falso); // la bajada
    await pasar(500);
    expect(anuncios).toHaveLength(2);
    await confirmar(falso);
    await pasar(500);
    expect(anuncios.slice(2)).toEqual([INVITACION]);
    expect(ordenes(falso)).toEqual([1, 0, 1]);
  });

  it('48f: «Presentar la letra» regresa a la comparación y dice cómo seguir', async () => {
    const { usuario, falso, anuncios } = await bajando();
    await usuario.click(boton(PRESENTAR));
    await pasar(VENCE_MS);
    expect(anuncios.at(-1)!.endsWith(OTRA_VEZ)).toBe(true);
    await pulsar(falso, 1);
    await pasar(500);
    expect(anuncios.at(-1)).toBe('Escriba la a.');
  });

  it('otra letra: se acepta la escritura de inmediato', async () => {
    const { usuario, falso, anuncios } = await bajando();
    await dictar(usuario, 'c');
    await pulsar(falso, 1, 4);
    await cerrarLetra();
    expect(anuncios.slice(2)).toContain('Correcto: la ce. Ahora escriba la de.');
    expect(anuncios.filter((a) => /^Escriba|no confirmó que bajó:/.test(a))).toEqual([]);
  });

  it('75: si se cambia la letra con la voz y la bajada falla, se avisa tras el resultado', async () => {
    const { usuario, falso, sintesis } = await equivocarse(await escribiendoConVoz());
    sintesis.terminar();
    await confirmar(falso);
    await adelantar(100);
    await pulsar(falso, 1);
    await dictar(usuario, 'c');
    await pasar(300); // la voz hace una pausa después de cortarse
    expect(sintesis.sonando).toBe('Escriba la ce.');
    await pulsar(falso, 1, 4);
    await fallar(falso);
    sintesis.terminaSola = true;
    sintesis.terminar();
    await cerrarLetra();
    await pasar(500);
    expect(sintesis.dichas.slice(-2)).toEqual(['Correcto: la ce. Ahora escriba la de.', NO_BAJO]);
  });

  it('48f: si después se presenta una letra, la bajada que falla no se avisa', async () => {
    const { usuario, falso, anuncios } = await comparando();
    await pulsar(falso, 1);
    await usuario.click(boton(PRESENTAR));
    await fallar(falso); // la bajada
    await pasar(500);
    await confirmar(falso); // la letra presentada
    await pasar(500);
    expect(anuncios.slice(2)).toEqual([expect.stringMatching(/^Letra 10 de 10\./)]);
  });

  it('75: si la comparación sigue, la bajada que falla no dice que se puede escribir', async () => {
    const { usuario, falso, anuncios } = await comparando();
    await pulsar(falso, 1);
    await usuario.click(boton(PRESENTAR)); // espera a que la bajada responda
    await usuario.click(boton('Directa, sin espejo')); // y esto la cancela
    await fallar(falso);
    await pasar(1_500);
    expect(anuncios.slice(2)).toEqual([expect.stringMatching(/^Listo\..* espere a que le pida/)]);
    // Con otra letra la comparación termina, y entonces sí se avisa, tras el resultado (85).
    await dictar(usuario, 'b');
    anuncios.length = 0;
    await enviarVirtual(usuario, 1, 2);
    await pasar(1_500);
    expect(anuncios).toEqual(['Correcto: la be. Ahora escriba la ce.', NO_BAJO]);
  });

  it('un boot: se pide escribir y no se vuelve a levantar la respuesta', async () => {
    const { falso, anuncios } = await bajando();
    falso.reiniciar();
    await pasar(2_000);
    expect(anuncios.slice(2)).toEqual(['Dispositivo listo. Escriba la a.']);
    await escribirLaA(falso);
    expect(anuncios.at(-1)).toBe(ACIERTO);
    expect(ordenes(falso)).toEqual([]);
  });

  it('una desconexión: al volver se pide escribir', async () => {
    const { usuario, falso, anuncios } = await bajando();
    falso.desconectarCable();
    await pasar(500);
    await usuario.click(boton(NOMBRE_BOTON_RECONECTAR));
    await pasar(1_500);
    expect(anuncios.slice(2)).toEqual([
      expect.stringMatching(DESCONEXION),
      'Dispositivo listo. Escriba la a.',
    ]);
    expect(ordenes(falso)).toEqual([]);
    await escribirLaA(falso);
    expect(anuncios.at(-1)).toBe(ACIERTO);
    expect(ordenes(falso)).toEqual([0]); // no se sabe si alcanzó a bajar
  });
});

describe('RF-16: interrupciones durante la comparación (49)', () => {
  it('tras un boot levanta otra vez la letra, una sola vez', async () => {
    const { falso, anuncios } = await comparando();
    cambiarOpciones(falso, { responderAck: true });
    falso.recibidos.length = 0;
    falso.reiniciar();
    await pasar(2_000);
    expect(anuncios.slice(2)).toEqual(['Dispositivo listo.', INVITACION]);
    expect(ordenes(falso)).toEqual([1]);

    falso.reiniciar();
    await pasar(2_000);
    expect(anuncios.slice(4)).toEqual(['Dispositivo listo. Escriba la a.']);
    expect(ordenes(falso)).toEqual([1]);
    await escribirLaA(falso);
    expect(anuncios.at(-1)).toBe(ACIERTO);
  });

  it('también tras una desconexión, antes del ack', async () => {
    const { usuario, falso, anuncios } = await equivocarse(await escribiendo());
    falso.desconectarCable();
    await pasar(500);
    cambiarOpciones(falso, LENTA);
    falso.recibidos.length = 0;
    await usuario.click(boton(NOMBRE_BOTON_RECONECTAR));
    await pasar(2_000);
    expect(anuncios).toEqual([
      ERROR,
      expect.stringMatching(DESCONEXION),
      'Dispositivo listo.',
      INVITACION,
    ]);
    await pasarVentana();
    await pulsar(falso, 1);
    await pasar(500);
    expect(anuncios.at(-1)).toBe('Escriba la a.');
  });

  it('con un botón apoyado antes de la invitación, no pide escribir antes de tiempo', async () => {
    const { falso, anuncios } = await equivocarse(await escribiendo());
    await presionar(falso, 1);
    cambiarOpciones(falso, { responderAck: true });
    falso.recibidos.length = 0;
    falso.reiniciar();
    await pasar(2_000);
    expect(anuncios).toEqual([ERROR, 'Dispositivo listo.', INVITACION]);
    expect(ordenes(falso)).toEqual([1]);
  });

  it('tampoco si se sabe que está apoyado cuando la práctica ya volvió', async () => {
    const { falso, anuncios } = await equivocarse(await escribiendo());
    cambiarOpciones(falso, { responderAck: true });
    falso.recibidos.length = 0;
    falso.reiniciar();
    for (let i = 0; i < 100 && ordenes(falso).length === 0; i += 1) await adelantar(10);
    falso.presionarPunto(1); // dentro de la ventana en que se toma por apoyado desde antes
    await pasar(2_000);
    expect(anuncios).toEqual([ERROR, 'Dispositivo listo.', INVITACION]);
    expect(ordenes(falso)).toEqual([1]);
  });

  it('con un botón apoyado después de la invitación, pide soltarlo', async () => {
    const { falso, anuncios } = await comparando();
    cambiarOpciones(falso, { responderAck: true });
    falso.presionarPunto(1);
    await pasar(500);
    anuncios.length = 0;
    // La primera pulsación empezó el nuevo intento: el reinicio llega con la celda abajo.
    falso.reiniciar();
    await pasar(2_000);
    expect(anuncios).toEqual([`Dispositivo listo. ${SOLTAR}`]);
  });
});

describe('RF-16: cambios y pedidos durante la comparación', () => {
  it.each(['antes', 'después'])(
    '57: otra letra %s del ack termina la comparación; no se invita a tocar la anterior',
    async (cuando) => {
      const { usuario, falso, anuncios } =
        cuando === 'antes' ? await equivocarse(await escribiendo()) : await comparando();
      const antes = anuncios.length;
      await dictar(usuario, 'c');
      if (cuando === 'antes') await confirmar(falso);
      cambiarOpciones(falso, { responderAck: true });
      await pasar(1_000);
      expect(anuncios).toHaveLength(antes);
      // 85: la letra correcta sigue arriba. El primer botón la baja, en silencio, y marca.
      await pulsar(falso, 1, 4);
      await cerrarLetra();
      expect(anuncios.slice(antes)).toEqual(['Correcto: la ce. Ahora escriba la de.']);
      expect(ordenes(falso)).toEqual([1, 0]);
    },
  );

  /** Con los módulos 1 y 2 abiertos, se pide la a y se escribe la be. */
  async function equivocarseConDosModulos() {
    const contexto = await escribiendo();
    await escribir(contexto.falso, [1, 3, 9, 25, 17, 11, 27, 19, 10, 26]);
    await dictar(contexto.usuario, 'a');
    contexto.anuncios.length = 0;
    return equivocarse(contexto);
  }
  const ENTRADA_AL_2 = 'Módulo 2, Serie 2: de la ka a la te. Faltan 10 letras por presentar.';

  it('57: otro módulo termina la comparación, y un ack tardío no invita a tocar', async () => {
    const { usuario, falso, anuncios } = await equivocarseConDosModulos();
    await usuario.click(boton(/^Módulo 2/));
    await confirmar(falso);
    await pasar(1_000);
    expect(anuncios).toEqual([ERROR, ENTRADA_AL_2]);
    await usuario.click(boton(/^Módulo 1/));
    await pasar(500);
    expect(anuncios.at(-1)).toMatch(/^Módulo 1.* Escriba la \S+\.$/);
    // 85: la letra correcta sigue arriba. El primer botón la baja y marca.
    await pulsar(falso, 1);
    expect(ordenes(falso)).toEqual([1, 0]);
    expect(screen.getByText(MARCADOS).textContent).toContain('punto 1');
  });

  it('48a: otro módulo mientras la celda baja tampoco deja la escritura bloqueada', async () => {
    const { usuario, falso, anuncios } = await equivocarseConDosModulos();
    await confirmar(falso);
    await pasar(700);
    await pulsar(falso, 1);
    await usuario.click(boton(/^Módulo 2/));
    await confirmar(falso);
    await pasar(1_000);
    expect(anuncios).toEqual([ERROR, INVITACION, ENTRADA_AL_2]);
    await usuario.click(boton(/^Módulo 1/));
    await pasar(500);
    await pulsar(falso, 1);
    expect(ordenes(falso)).toEqual([1, 0]);
    expect(screen.getByText(MARCADOS).textContent).toContain('punto 1');
  });

  it('75: si ya se cambió a un módulo sin la escritura abierta, no dice que se puede escribir', async () => {
    const { usuario, falso, anuncios } = await equivocarseConDosModulos();
    await confirmar(falso);
    await pasar(700);
    await pulsar(falso, 1);
    await usuario.click(boton(/^Módulo 2/));
    await fallar(falso);
    await pasar(1_500);
    expect(anuncios.slice(2)).toEqual([ENTRADA_AL_2, 'La celda no confirmó que bajó.']);
  });

  it('75: vale cómo esté la escritura al decirlo, no cuando falló la celda', async () => {
    const contexto = await escribiendoConVoz();
    const { usuario, falso, sintesis } = contexto;
    sintesis.terminaSola = true;
    await escribir(falso, [1, 3, 9, 25, 17, 11, 27, 19, 10, 26]);
    await dictar(usuario, 'a');
    await pasar(500);
    await equivocarse(contexto);
    await confirmar(falso);
    await pasar(700);
    await pulsar(falso, 1);
    sintesis.terminaSola = false;
    await usuario.click(boton(/^Módulo 2/));
    await pasar(300);
    expect(sintesis.sonando).toBe(ENTRADA_AL_2);
    await fallar(falso); // el aviso espera a que termine la entrada, con la escritura cerrada
    sintesis.terminaSola = true;
    await usuario.click(boton(/^Módulo 1/)); // y se vuelve antes de oírlo
    await dictar(usuario, 'b');
    await pasar(500);
    sintesis.dichas.length = 0;
    await pulsar(falso, 1, 2);
    await cerrarLetra();
    await pasar(1_000);
    expect(sintesis.dichas.at(-1)).toBe(NO_BAJO);
    expect(sintesis.dichas.filter((d) => d.startsWith('La celda no confirmó'))).toHaveLength(1);
  });

  it('48g: activar el mismo módulo conserva la comparación', async () => {
    const { usuario, falso, anuncios } = await comparando();
    cambiarOpciones(falso, LENTA);
    await usuario.click(boton(/^Módulo 1/));
    await adelantar(100);
    expect(anuncios.at(-1)).toBe(`Módulo 1, Serie 1: de la a a la jota. ${OTRA_VEZ}`);
    await pulsar(falso, 1); // solo baja la celda
    await pasar(5_000);
    expect(anuncios.at(-1)).toBe('Escriba la a.');
    await escribirLaA(falso);
    expect(anuncios.at(-1)).toBe(ACIERTO);
    expect(ordenes(falso)).toEqual([1, 0]);
  });

  it('85: lo marcado en la celda virtual antes de cambiar la letra también la baja', async () => {
    const { usuario, falso, anuncios } = await equivocarse(await escribiendo());
    await usuario.click(virtual().getByRole('button', { name: '1' }));
    await dictar(usuario, 'c');
    await confirmar(falso);
    await dictar(usuario, 'a');
    await usuario.click(boton('Enviar celda'));
    await pasar(500);
    expect(anuncios).toEqual([ERROR, ACIERTO]);
    expect(ordenes(falso)).toEqual([1, 0]);
  });

  it('58: tras presentar otra letra dice cómo volver a intentar la dictada', async () => {
    const { usuario, falso, anuncios } = await comparando();
    await usuario.click(boton(PRESENTAR));
    await presionar(falso, 1); // un roce mientras sube
    await confirmar(falso);
    await adelantar(100);
    await soltar(falso, 1);
    expect(anuncios.at(-1)).toMatch(/^Letra 10 de 10\. Toque la celda\. Esta es la jota\./);
    expect(anuncios.at(-1)!.endsWith(OTRA_VEZ)).toBe(true);
    expect(ordenes(falso)).toEqual([1, 26]);

    await pulsar(falso, 1); // empieza el nuevo intento: no marca
    expect(ordenes(falso)).toEqual([1, 26, 0]);
    await confirmar(falso);
    await pasar(5_000);
    expect(anuncios.at(-1)).toBe('Escriba la a.');
  });

  it('58 y 61: la tecla Repetir presenta otra vez esa letra; «Repetir instrucción», la correcta', async () => {
    const { usuario, falso, anuncios } = await comparando();
    await usuario.click(boton(PRESENTAR));
    await confirmar(falso);
    await pasar(500);
    const presentacion = anuncios.at(-1)!;
    expect(presentacion).toMatch(/^Letra 10 de 10\. .*Esta es la jota\./);

    repetirConLaTecla(falso);
    await adelantar(100);
    expect(ordenes(falso)).toEqual([1, 26, 26]);
    await confirmar(falso);
    await pasar(500);
    expect(anuncios.slice(2)).toEqual([presentacion, presentacion]);

    await usuario.click(boton('Repetir instrucción'));
    await confirmar(falso);
    await pasar(500);
    expect(ordenes(falso)).toEqual([1, 26, 26, 1]);
    expect(anuncios.at(-1)).toBe(INVITACION);
  });

  it('el área de escritura se llama igual antes de la comparación y durante ella', async () => {
    const contexto = await escribiendo();
    const nombre = () => screen.getByRole('application').getAttribute('aria-label');
    const antes = nombre();
    expect(antes).toMatch(/^Área de escritura\. .* Espacio repite qué hacer\.$/);
    await equivocarse(contexto);
    await confirmar(contexto.falso);
    await pasar(700);
    expect(nombre()).toBe(antes);
  });

  it('48d: «Enviar celda» sin puntos también lo dice', async () => {
    const { usuario, falso, anuncios } = await equivocarse(await escribiendo());
    await usuario.click(boton('Enviar celda'));
    await confirmar(falso);
    await pasar(1_000);
    expect(anuncios.at(-1)).toBe(`La celda está vacía: marque al menos un punto. ${OTRA_VEZ}`);
  });

  it('48h: si se empieza a escribir antes de oírlo, ya no dice cómo volver a intentar', async () => {
    const { usuario, falso, sintesis } = await equivocarse(await escribiendoConVoz());
    await confirmar(falso);
    await usuario.click(boton('Enviar celda')); // vacía: el aviso espera a que termine el resultado
    await usuario.click(virtual().getByRole('button', { name: '1' }));
    await confirmar(falso);
    sintesis.terminaSola = true;
    sintesis.terminar();
    await pasar(1_000);
    expect(sintesis.dichas).toEqual([ERROR]);
    await usuario.click(boton('Enviar celda'));
    await pasar(1_000);
    expect(sintesis.dichas.at(-1)).toBe(ACIERTO);
  });

  it.each([
    [
      'el teclado',
      async () => {
        tecla('keyDown', 'd');
        tecla('keyUp', 'd');
      },
      'presione cualquier tecla de puntos y espere a que le pida escribir.',
    ],
    [
      'la celda virtual',
      (u: Usuario) => enviarVirtual(u, 2),
      'marque un punto en la celda virtual.',
    ],
  ] as const)('48d: la frase cambia con la entrada usada: %s', async (_con, responder, como) => {
    const { usuario, falso, anuncios } = await escribiendo();
    cambiarOpciones(falso, LENTA);
    await responder(usuario);
    await pasar(1_500);
    await usuario.click(boton(/^Módulo 2/));
    await pasar(500);
    expect(anuncios.at(-1)!.endsWith(`Para intentar otra vez la a, ${como}`)).toBe(true);
  });

  it('45 y 48d: si la presentación falla, también dice cómo volver a intentar', async () => {
    const { usuario, falso, anuncios } = await comparando();
    await usuario.click(boton(PRESENTAR));
    await fallar(falso);
    await pasar(500);
    expect(anuncios.at(-1)).toMatch(/^La celda no respondió/);
    expect(anuncios.at(-1)!.endsWith(OTRA_VEZ)).toBe(true);
    await pulsar(falso, 1);
    await confirmar(falso);
    await pasar(500);
    expect(anuncios.at(-1)).toBe('Escriba la a.');
  });

  it.each([/^Módulo 2/, PRESENTAR])(
    '57: si se cambia la letra antes de que salga «%s», no pide volver a la anterior',
    async (nombre) => {
      const { falso, anuncios } = await comparando();
      await conElRelojQuieto(async () => {
        fireEvent.click(boton(nombre));
        await adelantar(0);
        if (nombre === PRESENTAR) await confirmar(falso);
        fireEvent.change(listaDeLetras(), { target: { value: 'c' } });
        await adelantar(0);
      });
      await pasar(1_000);
      expect(anuncios.slice(2).filter((a) => a.includes('otra vez la a'))).toEqual([]);
    },
  );

  it.each([SIGUIENTE, /^Módulo 2/, /^Módulo 0/])('48d: «%s» también lo dice', async (nombre) => {
    const { usuario, falso, anuncios } = await equivocarse(await escribiendo({}, false, false));
    await usuario.click(boton(nombre));
    await confirmar(falso);
    await pasar(1_000);
    expect(anuncios).toHaveLength(2);
    expect(anuncios.at(-1)!.endsWith(OTRA_VEZ)).toBe(true);
  });

  it.each([
    ['la tecla Repetir', (_u: Usuario, f: FirmwareFalso) => repetirConLaTecla(f)],
    ['el botón', () => fireEvent.click(boton('Repetir instrucción'))],
    [
      'Espacio',
      () => fireEvent.keyDown(screen.getByRole('application'), { key: ' ', code: 'Space' }),
    ],
    ['«Mostrar en la celda»', () => fireEvent.click(boton('Mostrar en la celda'))],
  ] as const)('58 y 61: %s levanta otra vez la letra e invita', async (_con, repetir) => {
    const { usuario, falso, anuncios } = await comparando();
    repetir(usuario, falso);
    await adelantar(100);
    expect(ordenes(falso)).toEqual([1, 1]);
    expect(anuncios).toHaveLength(2);
    await confirmar(falso);
    await pasar(1_000);
    expect(anuncios.slice(2)).toEqual([INVITACION]);
  });

  it('61: si la letra todavía sube, es la misma orden y suena una vez', async () => {
    const { falso, anuncios } = await equivocarse(await escribiendo());
    repetirConLaTecla(falso);
    fireEvent.click(boton('Mostrar en la celda'));
    await pasar(500);
    await confirmar(falso);
    await pasar(1_000);
    expect(ordenes(falso)).toEqual([1]);
    expect(anuncios).toEqual([ERROR, INVITACION]);
  });

  it('61: tras cambiar a directa, la invitación ya no habla de espejo', async () => {
    const { usuario, falso, anuncios } = await comparando();
    await usuario.click(boton('Directa, sin espejo'));
    fireEvent.click(boton('Repetir instrucción'));
    await adelantar(100);
    await confirmar(falso);
    await pasar(1_000);
    expect(anuncios.at(-1)).toBe(INVITACION_DIRECTA);
  });
});

describe('RF-16: narración', () => {
  it('66: con el lector, si la celda confirma de inmediato salen los dos, en orden', async () => {
    const { falso, anuncios } = await equivocarse(await escribiendo());
    await confirmar(falso);
    await pasar(1_000);
    expect(anuncios).toEqual([ERROR, INVITACION]);
  });

  it('66: también si confirma antes de que el resultado llegue a la región', async () => {
    const { falso, anuncios } = await escribiendo();
    await pulsar(falso, 1, 2);
    await adelantar(200);
    falso.recibidos.length = 0;
    cambiarOpciones(falso, { responderAck: false });
    await conElRelojQuieto(async () => {
      while (ordenes(falso).length === 0) await adelantar(10);
      await confirmar(falso);
      expect(anuncios).toEqual([]);
    });
    await pasar(1_000);
    expect(anuncios).toEqual([ERROR, INVITACION]);
  });

  it('66: también si confirma un instante después de escribirse el resultado', async () => {
    const { falso, anuncios } = await equivocarse(await escribiendo());
    await pasar(150);
    await confirmar(falso);
    await pasar(1_000);
    expect(anuncios).toEqual([ERROR, INVITACION]);
  });

  it('64: con la voz, el resultado termina y después suena la invitación', async () => {
    const { falso, sintesis, anuncios } = await equivocarse(await escribiendoConVoz());
    await confirmar(falso);
    await pasar(1_000);
    expect(sintesis.dichas).toEqual([ERROR]);
    await pulsar(falso, 1); // 44: todavía no suena
    sintesis.terminar();
    await adelantar(100);
    expect(sintesis.sonando).toMatch(/^Esta es la a\. Toque la celda y compare\./);
    expect(ordenes(falso)).toEqual([1]);
    expect(anuncios).toEqual([]);
  });

  it('65: con la voz, un botón corta la invitación y después se pide escribir', async () => {
    const { falso, sintesis } = await equivocarse(await escribiendoConVoz());
    sintesis.terminar();
    await confirmar(falso);
    await adelantar(100);
    expect(sintesis.sonando).toMatch(/^Esta es la a\./);
    await pulsar(falso, 1);
    expect(sintesis.sonando).toBe('');
    expect(ordenes(falso)).toEqual([1, 0]);
    await confirmar(falso);
    await adelantar(100);
    expect(sintesis.sonando).toBe('Escriba la a.');
  });

  it('45: si la voz falla, el nuevo intento queda disponible', async () => {
    const { falso, sintesis } = await equivocarse(await escribiendoConVoz());
    sintesis.terminar();
    sintesis.empiezaSola = false;
    await confirmar(falso);
    await adelantar(50);
    sintesis.fallar();
    await adelantar(50);
    await pulsar(falso, 1);
    expect(ordenes(falso)).toEqual([1, 0]);
  });

  it('48d: elegir otro tiempo con la voz calla la invitación y dice cómo seguir', async () => {
    const { usuario, falso, sintesis } = await equivocarse(await escribiendoConVoz());
    sintesis.terminar();
    await elegirTiempo(usuario, 5);
    await confirmar(falso);
    await adelantar(100);
    sintesis.terminaSola = true;
    sintesis.terminar();
    await pasar(500);
    expect(sintesis.dichas.join(' ')).toMatch(/La letra se cierra 5 segundos/);
    expect(sintesis.dichas.join(' ').endsWith(OTRA_VEZ)).toBe(true);
  });

  it('68: una desconexión corta el resultado o la invitación', async () => {
    const { falso, sintesis } = await equivocarse(await escribiendoConVoz());
    await confirmar(falso);
    falso.desconectarCable();
    await pasar(500);
    expect(sintesis.sonando).toMatch(DESCONEXION);
    sintesis.terminar();
    await pasar(500);
    expect(sintesis.dichas.filter((d) => /^Esta es la a/.test(d))).toEqual([]);
  });

  it('68: también si ya sonaba la invitación', async () => {
    const { falso, sintesis } = await equivocarse(await escribiendoConVoz());
    sintesis.terminar();
    await confirmar(falso);
    await adelantar(100);
    expect(sintesis.sonando).toMatch(/^Esta es la a\./);
    falso.desconectarCable();
    await pasar(500);
    expect(sintesis.sonando).toMatch(DESCONEXION);
  });

  it('48b y 68: sin dispositivo, cambiar el modo no invita a tocar la celda', async () => {
    const { usuario, falso, sintesis, anuncios } = await equivocarse(await escribiendoConVoz());
    await confirmar(falso); // la invitación espera a que termine el resultado
    falso.desconectarCable();
    await pasar(500);
    await usuario.click(boton('Usar mi lector de pantalla'));
    await pasar(1_500);
    expect(anuncios.filter((a) => a.includes('Toque la celda'))).toEqual([]);
    expect(sintesis.dichas.filter((d) => d.includes('Toque la celda'))).toEqual([]);
  });

  it('49: con la voz, «Dispositivo listo.» termina antes de la invitación', async () => {
    const { falso, sintesis } = await equivocarse(await escribiendoConVoz());
    cambiarOpciones(falso, { responderAck: true });
    falso.reiniciar();
    await pasar(1_500);
    expect(sintesis.sonando).toBe('Dispositivo listo.');
    sintesis.terminar();
    await adelantar(100);
    expect(sintesis.sonando).toMatch(/^Esta es la a\./);
  });
});

describe('RF-16: cambiar el modo de narración con la invitación pendiente (48b)', () => {
  it('de la voz al lector: llega una vez a la región', async () => {
    const { usuario, falso, sintesis, anuncios } = await equivocarse(await escribiendoConVoz());
    await confirmar(falso); // espera a que termine el resultado
    await usuario.click(boton('Usar mi lector de pantalla'));
    await pasar(1_500);
    expect(anuncios).toEqual(['Listo. El sitio le hablará por su lector de pantalla', INVITACION]);
    expect(sintesis.dichas).toEqual([ERROR]);
  });

  it('si la celda confirma después del cambio, también', async () => {
    const { usuario, falso, anuncios } = await equivocarse(await escribiendoConVoz());
    await usuario.click(boton('Usar mi lector de pantalla'));
    await pasar(1_000);
    await confirmar(falso);
    await pasar(1_000);
    expect(anuncios.slice(1)).toEqual([INVITACION]);
  });

  it('del lector a la voz: suena una vez, después de la confirmación', async () => {
    const contexto = await escribiendoConVoz();
    const { usuario, falso, sintesis } = contexto;
    await usuario.click(boton('Usar mi lector de pantalla'));
    await pasar(500);
    await equivocarse(contexto);
    await conElRelojQuieto(async () => {
      await confirmar(falso); // la región todavía no la escribió
      fireEvent.click(boton('Usar la voz del sitio'));
      await adelantar(0);
    });
    await pasar(500);
    expect(sintesis.sonando).toMatch(/^La voz del sitio está activa/);
    sintesis.terminar();
    await pasar(500);
    expect(sintesis.sonando).toMatch(/^Esta es la a\./);
  });

  it('44: hasta que llega por el modo nuevo, un botón se ignora', async () => {
    const { usuario, falso, sintesis } = await equivocarse(await escribiendoConVoz());
    await confirmar(falso);
    await usuario.click(boton('Usar mi lector de pantalla'));
    await usuario.click(boton('Usar la voz del sitio'));
    await pasar(500);
    expect(sintesis.sonando).toMatch(/^La voz del sitio está activa/);
    await pulsar(falso, 1);
    expect(ordenes(falso)).toEqual([1]);
    sintesis.terminar();
    await pasar(500);
    expect(sintesis.sonando).toMatch(/^Esta es la a\./);
    await pulsar(falso, 1);
    expect(ordenes(falso)).toEqual([1, 0]);
  });

  it('si ya se oyó, no se repite', async () => {
    const { usuario, falso, sintesis, anuncios } = await equivocarse(await escribiendoConVoz());
    sintesis.terminar();
    await confirmar(falso);
    await adelantar(100);
    await usuario.click(boton('Usar mi lector de pantalla'));
    await pasar(1_500);
    expect(anuncios).toEqual(['Listo. El sitio le hablará por su lector de pantalla']);
    await pulsar(falso, 1);
    expect(ordenes(falso)).toEqual([1, 0]);
  });
});
