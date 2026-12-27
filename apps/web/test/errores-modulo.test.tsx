// RF-48: lo que no debe contar como avance: fallos de la celda, desconexiones, acordes fuera de tiempo
// y órdenes que cruzan un cambio de módulo o de fase. Los casos E son los de los criterios aprobados.
import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { App } from '../src/App';
import {
  ESPERA,
  adelantar,
  NOMBRE_BOTON_RECONECTAR,
  MASCARAS_A_J,
  completarLectura,
  conectarDispositivo,
  emitirAcorde,
  esperarOrdenCell,
  presentarLetras,
  presentarLetrasConfirmando,
  presionarPunto,
  puertoFalso,
  registrarAnuncios,
  simularSerial,
  soltarPunto,
  usarRelojSimulado,
} from './ayudas';
import {
  MASCARAS_K_T,
  PRESENTAR,
  SIGUIENTE,
  boton,
  celdas,
  cerrarLetra,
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

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('RF-48: errores', () => {
  /** Presenta a–i confirmando cada orden a mano y pide la j, que queda sin confirmar. */
  async function pedirLaUltimaSinConfirmar() {
    const contexto = await montar({ responderAck: false });
    const { usuario, falso } = contexto;
    await presentarLetrasConfirmando(usuario, falso, 9);
    await usuario.click(boton(SIGUIENTE));
    await usuario.click(boton(PRESENTAR));
    return { ...contexto, orden: await esperarOrdenCell(falso, 10) };
  }

  it('E1: si la celda falla en la última letra, no cuenta', async () => {
    const { falso, orden } = await pedirLaUltimaSinConfirmar();

    falso.emitir({ t: 'err', id: orden.id, code: 'SERVO_TIMEOUT' });

    await screen.findByText(/^La celda no respondió:/, {}, ESPERA);
    expect(escritura().getByText(/Falta presentar la jota\.$/)).toBeTruthy();
    expect(hayAreaDeEscritura()).toBe(false);
  });

  it('E1: si la celda nunca confirma la última letra, no cuenta', async () => {
    await pedirLaUltimaSinConfirmar();

    await screen.findByText(/^La celda no respondió:/, {}, { timeout: 6_000 });

    expect(escritura().getByText(/Falta presentar la jota\.$/)).toBeTruthy();
  }, 20_000);

  it('E2 y A4: si se desconecta antes del ack no cuenta, y al reconectar sigue con las 9', async () => {
    const { usuario, falso } = await pedirLaUltimaSinConfirmar();

    falso.desconectarCable();
    await screen.findByText(/^Se desconectó el dispositivo\./, {}, ESPERA);
    await usuario.click(boton(NOMBRE_BOTON_RECONECTAR));

    await esperarAnuncio('Dispositivo listo. Módulo 1, Serie 1. Falta presentar la jota.');
    expect(hayAreaDeEscritura()).toBe(false);
    expect(document.activeElement).toBe(boton(PRESENTAR));
  });

  it('E3: escribir con los pulsadores antes de tiempo no evalúa ni mueve la celda', async () => {
    const { usuario, falso, anuncios } = await montar();
    await presentarLetras(usuario, 2);
    anuncios.length = 0;

    await escribir(falso, [1]);

    await esperarAnuncio(
      'Todavía no se puede escribir. Faltan 8 letras por presentar. La primera que falta es la ce.',
    );
    await pausa(100);
    expect(anuncios.filter((a) => /Correcto|Escribió/.test(a))).toEqual([]);
    expect(celdas(falso)).toHaveLength(2);
  });

  it('E3: ese acorde no cuenta después como acierto', async () => {
    const { usuario, falso } = await montar();
    await escribir(falso, [1]);
    await screen.findByText(/^Todavía no se puede escribir\./, {}, ESPERA);

    await completarLectura(usuario);

    expect(escritura().getByText('Faltan 10 letras por escribir.')).toBeTruthy();
  });

  it('E4: un error no cuenta y se pide la misma letra', async () => {
    const { usuario, falso } = await montar();
    await completarLectura(usuario);

    await escribir(falso, [2]);

    await screen.findByText(/Intente de nuevo la a\.$/, {}, ESPERA);
    expect(escritura().getByText('Faltan 10 letras por escribir.')).toBeTruthy();
  });

  it('E5: levantar una letra desde las herramientas de prueba no cuenta como presentada', async () => {
    const usuario = userEvent.setup();
    vi.stubGlobal('navigator', {});
    render(<App permitirSimulador />);
    await screen.findByText(/^Simulador listo\./, {}, ESPERA);

    await usuario.click(boton('Levantar en la celda'));

    await screen.findByText(/^La a: punto 1\./, {}, ESPERA);
    expect(escritura().getByText(/Faltan 10 letras por presentar\.$/)).toBeTruthy();
  });

  it('cambiar de módulo antes del ack: esa letra no cuenta ni se narra', async () => {
    const { usuario, falso, anuncios } = await montar({ retardoAckMs: 200 });
    await completarLectura(usuario);
    await escribir(falso, MASCARAS_A_J);
    await esperarAnuncio('Correcto: la jota. Módulo 1 aprobado. Se abrió el módulo 2, Serie 2.');
    await usuario.click(boton(/^Módulo 2/));
    await esperarAnuncio('Módulo 2, Serie 2: de la ka a la te. Faltan 10 letras por presentar.');
    // Termina el eco de la jota: así la ka se empieza a mover antes de cambiar de módulo.
    await vi.waitFor(() => expect(falso.celda).toBe(26), { timeout: 10_000 });
    await pausa(300);
    anuncios.length = 0;

    await usuario.click(boton(PRESENTAR));
    await usuario.click(boton(/^Módulo 1/));
    await vi.waitFor(() => expect(falso.celda).toBe(5), { timeout: 10_000 }); // la k ya subió
    await pausa(300);

    expect(anuncios.filter((a) => /la ka/.test(a))).toEqual([]);
    await usuario.click(boton(/^Módulo 2/));
    expect(escritura().getByText(/Faltan 10 letras por presentar\.$/)).toBeTruthy();
  }, 30_000);

  it('cambiar de módulo con la letra todavía en la espera: ni sube, ni se narra, ni cuenta', async () => {
    const { usuario, falso, anuncios } = await montar({ retardoAckMs: 1_200 });
    await completarLectura(usuario);
    await escribir(falso, MASCARAS_A_J);
    await esperarAnuncio('Correcto: la jota. Módulo 1 aprobado. Se abrió el módulo 2, Serie 2.');
    await usuario.click(boton(/^Módulo 2/));
    await esperarAnuncio('Módulo 2, Serie 2: de la ka a la te. Faltan 10 letras por presentar.');
    anuncios.length = 0;

    await usuario.click(boton(PRESENTAR));
    await usuario.click(boton(/^Módulo 1/));
    expect(falso.celda).not.toBe(26); // el eco de la jota sigue: la ka está en la espera
    await pausa(3_000);
    expect(falso.celda).toBe(26);

    expect(celdas(falso).at(-1)).toMatchObject({ m: 26 }); // el eco de la jota es lo último
    expect(celdas(falso)).toHaveLength(20);
    expect(anuncios.filter((a) => /la ka/.test(a))).toEqual([]);
    await usuario.click(boton(/^Módulo 2/));
    expect(escritura().getByText(/Faltan 10 letras por presentar\.$/)).toBeTruthy();
  }, 30_000);
});

describe('RF-48: acordes y órdenes que cruzan un cambio de fase', () => {
  it('un acorde empezado durante la lectura no cuenta al soltarlo con la escritura abierta', async () => {
    const { usuario, falso, anuncios } = await montar();
    await presentarLetras(usuario, 9);
    presionarPunto(falso, 1); // un dedo apoyado mientras se lee
    await usuario.click(boton(SIGUIENTE));
    await usuario.click(boton(PRESENTAR));
    await screen.findByRole('application', {}, ESPERA);

    soltarPunto(falso, 1);

    await cerrarLetra();
    expect(anuncios.filter((a) => /Correcto/.test(a))).toEqual([]);
    expect(escritura().getByText('Faltan 10 letras por escribir.')).toBeTruthy();
    expect(celdas(falso)).toHaveLength(10);

    presionarPunto(falso, 1);
    soltarPunto(falso, 1);
    await cerrarLetra();
    await esperarAnuncio('Correcto: la a. Ahora escriba la be.');
  });

  it('un acorde empezado en un módulo no se evalúa en otro', async () => {
    const { usuario, falso, anuncios } = await montar();
    await completarLectura(usuario);
    await escribir(falso, MASCARAS_A_J);
    await esperarAnuncio('Correcto: la jota. Módulo 1 aprobado. Se abrió el módulo 2, Serie 2.');
    await usuario.click(boton(/^Módulo 2/));
    presionarPunto(falso, 1);
    await usuario.click(boton(/^Módulo 1/));
    await esperarAnuncio('Módulo 1, Serie 1: de la a a la jota. Escriba la a.');
    anuncios.length = 0;

    soltarPunto(falso, 1);

    await cerrarLetra();
    expect(anuncios).toEqual([]);
  });

  it('un acorde que llega mientras se reconecta no se evalúa ni cuenta', async () => {
    const usuario = userEvent.setup();
    const primero = puertoFalso();
    const segundo = puertoFalso({ responderHello: false });
    simularSerial(() => Promise.resolve(primero.puerto), [segundo.puerto]);
    render(<App permitirSimulador={false} />);
    await conectarDispositivo(usuario);
    await completarLectura(usuario);
    primero.falso.desconectarCable();
    await screen.findByText(/^Se desconectó el dispositivo\./, {}, ESPERA);
    await usuario.click(boton(NOMBRE_BOTON_RECONECTAR));
    await vi.waitFor(() => expect(segundo.falso.recibidos.length).toBeGreaterThan(0), ESPERA);
    const anuncios = registrarAnuncios(screen.getByRole('status'));

    await escribir(segundo.falso, [1]);

    await pausa(200);
    expect(anuncios.filter((a) => /Correcto|Escribió/.test(a))).toEqual([]);
  });

  it('"Mostrar en la celda" no narra una letra que ya no se pide', async () => {
    const { usuario, falso, anuncios } = await montar({ responderAck: false });
    await presentarLetrasConfirmando(usuario, falso, 10);
    // La letra se tiene que cerrar antes de que la orden sin confirmar se dé por fallida.
    await usuario.selectOptions(screen.getByLabelText(/^Segundos después/), '1');
    await usuario.click(boton('Mostrar en la celda'));
    const orden = await esperarOrdenCell(falso, 11);
    emitirAcorde(falso, 1);
    await adelantar(1_100);
    await esperarAnuncio('Correcto: la a. Ahora escriba la be.');
    anuncios.length = 0;

    falso.emitir({ t: 'ack', id: orden.id, ms: 5 });

    await esperarOrdenCell(falso, 12); // el eco sale cuando la orden anterior terminó
    await pausa(200);
    expect(anuncios).toEqual([]);
  });
});

describe('RF-48: la letra dictada cambia con pulsadores presionados', () => {
  const CONSIGNA_AL_ACERTAR = 'Correcto: la ce. Ahora escriba la de.';
  const listaDeLetras = () =>
    screen.getByRole<HTMLSelectElement>('combobox', { name: 'Letra que se dicta' });

  /** Con la escritura abierta y un error ya escrito, para ver si cambia «lo último escrito». */
  async function conAlgoEscrito() {
    const contexto = await montar();
    await completarLectura(contexto.usuario);
    await escribir(contexto.falso, [2]);
    await screen.findByText(/Intente de nuevo la a\.$/, {}, ESPERA);
    await vi.waitFor(() => expect(contexto.falso.celda).toBe(2), ESPERA); // el eco
    contexto.anuncios.length = 0;
    return contexto;
  }

  const EN_CURSO = /^Marcados con el dispositivo:/;
  type Falso = Awaited<ReturnType<typeof montar>>['falso'];
  /** Presiona y espera a que la app lo sepa: así el cambio de letra llega después. */
  async function presionar(falso: Falso, ...puntos: number[]) {
    puntos.forEach((p) => presionarPunto(falso, p));
    await screen.findByText(EN_CURSO, {}, ESPERA);
  }
  async function soltar(falso: Falso, ...puntos: number[]) {
    puntos.forEach((p) => soltarPunto(falso, p));
    await cerrarLetra();
    expect(screen.queryByText(EN_CURSO)).toBeNull();
  }

  it.each([
    ['la respuesta a la letra anterior', [1]],
    ['la respuesta a la letra nueva', [1, 4]],
  ])('si se elige otra letra, %s se descarta en silencio', async (_caso, puntos) => {
    const { usuario, falso, anuncios } = await conAlgoEscrito();
    await presionar(falso, ...puntos);
    await usuario.selectOptions(listaDeLetras(), 'c');

    await soltar(falso, ...puntos);

    expect(anuncios).toEqual([]);
    expect(celdas(falso)).toHaveLength(11); // las diez presentadas y el eco del error
    expect(
      escritura().getByText(/^Última letra con el dispositivo, en pizarra: punto 2/),
    ).toBeTruthy();
    expect(escritura().getByText('Faltan 10 letras por escribir.')).toBeTruthy();
    expect(listaDeLetras().value).toBe('c');
    expect(document.activeElement).toBe(listaDeLetras());

    await presionar(falso, 1, 4);
    await soltar(falso, 1, 4);
    await esperarAnuncio(CONSIGNA_AL_ACERTAR);
  });

  it('cuenta cuándo empezó el acorde, no cuándo se presionó el último punto', async () => {
    const { usuario, falso, anuncios } = await conAlgoEscrito();
    await presionar(falso, 1);
    await usuario.selectOptions(listaDeLetras(), 'c');
    presionarPunto(falso, 4);
    await pausa(100);

    await soltar(falso, 1, 4);

    expect(anuncios).toEqual([]);
    expect(celdas(falso)).toHaveLength(11);
  });

  it('si se vuelve a la letra inicial antes de soltar, el acorde vale', async () => {
    const { usuario, falso } = await conAlgoEscrito();
    await presionar(falso, 1);
    await usuario.selectOptions(listaDeLetras(), 'c');
    await usuario.selectOptions(listaDeLetras(), 'a');

    await soltar(falso, 1);

    await esperarAnuncio('Correcto: la a. Ahora escriba la be.');
  });

  it('también con varios puntos ya acumulados (F5, caso 54)', async () => {
    const { usuario, falso } = await conAlgoEscrito();
    await presionar(falso, 2);
    soltarPunto(falso, 2);
    await presionar(falso, 1);
    await usuario.selectOptions(listaDeLetras(), 'c');
    await usuario.selectOptions(listaDeLetras(), 'a');

    await soltar(falso, 1);

    await esperarAnuncio('Escribió la be. Sobra el punto 2. Intente de nuevo la a.');
  });

  it.each(['el teclado', 'la celda virtual'])(
    'si un acierto con %s pasa a la letra siguiente, también se descarta',
    async (entrada) => {
      const { usuario, falso, anuncios } = await conAlgoEscrito();
      await presionar(falso, 1);
      if (entrada === 'el teclado') {
        screen.getByRole('application').focus();
        await usuario.keyboard('f');
      } else {
        const celdaVirtual = within(screen.getByRole('region', { name: 'Celda virtual' }));
        await usuario.click(celdaVirtual.getByRole('button', { name: '1' }));
        await usuario.click(boton('Enviar celda'));
      }
      await esperarAnuncio('Correcto: la a. Ahora escriba la be.');

      await soltar(falso, 1);

      expect(anuncios).toEqual(['Correcto: la a. Ahora escriba la be.']);
      expect(celdas(falso)).toHaveLength(12); // solo se agrega el eco de la entrada de pantalla
      expect(escritura().getByText('Faltan 9 letras por escribir.')).toBeTruthy();
    },
  );

  it('el teclado sigue valiendo para la letra nueva aunque haya un dedo apoyado', async () => {
    const { usuario, falso, anuncios } = await conAlgoEscrito();
    await presionar(falso, 1);
    await usuario.selectOptions(listaDeLetras(), 'c');
    screen.getByRole('application').focus();
    await usuario.keyboard('{f>}{j>}{/f}{/j}');
    await esperarAnuncio(CONSIGNA_AL_ACERTAR);

    await soltar(falso, 1);

    expect(anuncios).toEqual([CONSIGNA_AL_ACERTAR]);
  });
});

describe('RF-48: entradas de pantalla y avance parcial', () => {
  it('con el simulador, el teclado y la celda virtual cuentan como aciertos', async () => {
    const usuario = userEvent.setup();
    vi.stubGlobal('navigator', {});
    render(<App permitirSimulador />);
    await screen.findByText(/^Simulador listo\./, {}, ESPERA);
    await completarLectura(usuario);

    screen.getByRole('application').focus();
    await usuario.keyboard('f');
    await esperarAnuncio('Correcto: la a. Ahora escriba la be.');
    const celdaVirtual = within(screen.getByRole('region', { name: 'Celda virtual' }));
    await usuario.click(celdaVirtual.getByRole('button', { name: '1' }));
    await usuario.click(celdaVirtual.getByRole('button', { name: '2' }));
    await usuario.click(boton('Enviar celda'));

    await esperarAnuncio('Correcto: la be. Ahora escriba la ce.');
    expect(escritura().getByText('Faltan 8 letras por escribir.')).toBeTruthy();
  });

  it('al salir de un módulo y volver, cada fase sigue en su primera letra pendiente', async () => {
    const { usuario, falso } = await montar();
    await completarLectura(usuario);
    await escribir(falso, MASCARAS_A_J);
    await esperarAnuncio('Correcto: la jota. Módulo 1 aprobado. Se abrió el módulo 2, Serie 2.');
    await usuario.click(boton(/^Módulo 2/));
    await presentarLetras(usuario, 3);

    await usuario.click(boton(/^Módulo 1/));
    await usuario.click(
      within(screen.getByRole('region', { name: 'Celda virtual' })).getByRole('button', {
        name: '3',
      }),
    );
    await usuario.click(boton(/^Módulo 2/));

    await esperarAnuncio(
      'Módulo 2, Serie 2: de la ka a la te. Faltan 7 letras por presentar. ' +
        'La primera que falta es la ene.',
    );
    await presentarLetras(usuario, 7, 4);
    expect(escritura().getByText('Marcados: ninguno')).toBeTruthy();
    await escribir(falso, MASCARAS_K_T.slice(0, 2));
    await esperarAnuncio('Correcto: la ele. Ahora escriba la eme.');
    await usuario.click(boton(/^Módulo 1/));
    await usuario.click(boton(/^Módulo 2/));
    await esperarAnuncio('Módulo 2, Serie 2: de la ka a la te. Escriba la eme.');
    expect(escritura().getByText('Faltan 8 letras por escribir.')).toBeTruthy();
  });
});
