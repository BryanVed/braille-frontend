// RF-11 y RF-02: qué pasa con la letra que se está marcando con los botones si el dispositivo se
// interrumpe, si se pide otra cosa o si se repite la consigna. Los números son los de los casos
// aprobados de F5.
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { FirmwareFalso } from '@braille/device/pruebas';
import { App } from '../src/App';
import {
  NOMBRE_BOTON_RECONECTAR,
  adelantar,
  completarLectura,
  conElRelojQuieto,
  conectarDispositivo,
  puertoFalso,
  registrarCadaAnuncio,
  simularSerial,
  usarRelojSimulado,
  type Usuario,
} from './ayudas';
import {
  MARCADOS,
  dictar,
  enviarVirtual,
  escribiendo,
  pasar,
  presionar,
  pulsar,
  soltar,
  tecla,
} from './ayudas-escritura';
import {
  PRESENTAR,
  SIGUIENTE,
  boton,
  celdas,
  cerrarLetra,
  escribir,
  escritura,
  esperarAnuncio,
  montar,
} from './ayudas-modulo';

vi.setConfig({ testTimeout: 20_000 });
usarRelojSimulado();

const LISTO_CON_PERDIDA =
  'Dispositivo listo. Los puntos que había marcado se borraron. Escriba otra vez la a.';
const CON_BOTONES = 'Dispositivo listo. Suelte todos los botones y luego escriba la a.';
const BOOT = '{"t":"boot","fw":"0.0.0-falso"}\n';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

/** Con la escritura abierta y un puerto que tarda 6 s en cerrarse. */
async function escribiendoConCierreLento() {
  const usuario = userEvent.setup();
  const { falso, puerto } = puertoFalso();
  const cerrar = puerto.close.bind(puerto);
  puerto.close = async () => {
    await new Promise((r) => setTimeout(r, 6_000));
    await cerrar();
  };
  simularSerial(() => Promise.resolve(puerto), [puerto]);
  render(<App permitirSimulador={false} />);
  await conectarDispositivo(usuario);
  await completarLectura(usuario);
  await adelantar(100);
  return { usuario, falso, anuncios: registrarCadaAnuncio(screen.getByRole('status')) };
}

describe('RF-02: interrupciones con la letra a medias', () => {
  it('50: al retirar el cable se cancela la cuenta aunque el puerto tarde en cerrarse', async () => {
    const { usuario, falso, anuncios } = await escribiendoConCierreLento();
    await pulsar(falso, 1);
    falso.desconectarCable();
    await adelantar(5_000);
    expect(anuncios).toEqual([]);
    expect(screen.queryByText(MARCADOS)).toBeNull();
    await adelantar(2_000);
    expect(anuncios).toEqual([expect.stringMatching(/^Se desconectó el dispositivo\./)]);

    await usuario.click(boton(NOMBRE_BOTON_RECONECTAR));
    await esperarAnuncio(LISTO_CON_PERDIDA);
    expect(escritura().getByText('Faltan 10 letras por escribir.')).toBeTruthy();
  });

  it.each(['el teclado', 'la celda virtual', 'Repetir'])(
    '50: mientras el puerto se cierra, %s no evalúa, no cuenta ni dice nada',
    async (entrada) => {
      const { usuario, falso, anuncios } = await escribiendoConCierreLento();
      falso.desconectarCable();
      await adelantar(500);
      if (entrada === 'el teclado') {
        tecla('keyDown', 'f');
        tecla('keyUp', 'f');
      } else if (entrada === 'la celda virtual') await enviarVirtual(usuario, 1);
      else fireEvent.click(boton('Repetir instrucción'));
      await adelantar(1_000);
      expect(anuncios).toEqual([]);
      expect(escritura().getByText('Faltan 10 letras por escribir.')).toBeTruthy();
      await adelantar(6_000);
      expect(anuncios).toEqual([expect.stringMatching(/^Se desconectó el dispositivo\./)]);
    },
  );

  it('50: una tecla apoyada al desconectarse no bloquea el teclado al volver', async () => {
    const { usuario, falso, anuncios } = await escribiendo();
    tecla('keyDown', 'f');
    await presionar(falso, 2); // la tecla se descarta: se ignora hasta soltarla
    falso.desconectarCable();
    await adelantar(500);
    expect(screen.queryByRole('application')).toBeNull(); // la tecla se suelta donde nadie la oye
    falso.soltarPunto(5);
    await usuario.click(boton(NOMBRE_BOTON_RECONECTAR));
    await esperarAnuncio(LISTO_CON_PERDIDA);
    tecla('keyDown', 'd');
    tecla('keyUp', 'd');
    await adelantar(100);
    expect(anuncios.at(-1)).toMatch(/^Marcó el punto 2\.|^Escribió el coma\./);
  });

  it.each([
    ['un boot', BOOT],
    ['un chord y un boot en el mismo bloque', `{"t":"chord","m":8}\n${BOOT}`],
    ['un boot y un chord en el mismo bloque', `${BOOT}{"t":"chord","m":8}\n`],
  ])('51: con %s no hay resultado y se pide escribir otra vez', async (_caso, texto) => {
    const { falso, anuncios } = await escribiendo({ fragmentar: false });
    await pulsar(falso, 1);
    falso.emitirTexto(texto);
    await adelantar(5_000);
    expect(anuncios).toEqual([LISTO_CON_PERDIDA]);
    expect(escritura().getByText('Faltan 10 letras por escribir.')).toBeTruthy();

    falso.emitirTexto(BOOT); // 52: ahora no había nada marcado
    await adelantar(1_000);
    expect(anuncios.at(-1)).toBe('Dispositivo listo. Escriba la a.');
  });

  it('51: si la placa se reinicia otra vez antes de oírse el aviso, no se pierde lo borrado', async () => {
    const { falso, anuncios } = await escribiendo({ fragmentar: false });
    await pulsar(falso, 1);
    await conElRelojQuieto(async () => {
      falso.emitirTexto(BOOT);
      await adelantar(20); // ya volvió, pero el aviso todavía no llega a la región
      expect(anuncios).toEqual([]);
      falso.emitirTexto(BOOT);
      await adelantar(0);
    });
    await adelantar(1_000);
    expect(anuncios).toEqual([LISTO_CON_PERDIDA]);
  });

  it('52 y 60: Repetir mientras la placa se recupera no pide escribir antes de tiempo', async () => {
    const { falso, anuncios } = await escribiendo({ fragmentar: false });
    fireEvent.click(boton('Repetir instrucción')); // lo último ya no es una presentación
    await adelantar(100);
    anuncios.length = 0;
    const emitir = falso.emitir.bind(falso);
    falso.emitir = (m) => {
      if (m.t === 'info') setTimeout(() => emitir(m), 900);
      else emitir(m);
    };
    falso.emitirTexto(`${BOOT}{"t":"key","k":"repeat"}\n`);
    await adelantar(500);
    expect(anuncios).toEqual([]);
    await adelantar(1_000);
    expect(anuncios).toEqual(['Dispositivo listo. Escriba la a.']);
  });

  it('53: si el botón apoyado se conoce después del aviso, solo se agrega que hay que soltarlo', async () => {
    const { falso, anuncios } = await escribiendo({ fragmentar: false });
    await pulsar(falso, 2);
    falso.emitirTexto(BOOT);
    await adelantar(150);
    expect(anuncios).toEqual([LISTO_CON_PERDIDA]);
    falso.emitirTexto('{"t":"press","p":8,"m":8}\n');
    await adelantar(1_000);
    expect(anuncios).toEqual([LISTO_CON_PERDIDA, 'Suelte todos los botones y luego escriba la a.']);
  });

  it('53: dos botones apoyados durante el reinicio se ignoran, y se pide soltarlos una vez', async () => {
    const { falso, anuncios } = await escribiendo();
    await adelantar(500);
    await presionar(falso, 4, 5);
    tecla('keyDown', 'f'); // lo descarta: así no hay puntos perdidos que avisar
    fireEvent.blur(screen.getByRole('application'));
    anuncios.length = 0;
    falso.reiniciar();
    await adelantar(2_000);
    expect(anuncios).toEqual([CON_BOTONES]);

    fireEvent.click(boton('Repetir instrucción'));
    await adelantar(100);
    expect(anuncios.at(-1)).toBe('Suelte todos los botones y luego escriba la a.');
    await soltar(falso, 4);
    await soltar(falso, 5);
    const antes = anuncios.length;
    await adelantar(5_000);
    expect(anuncios).toHaveLength(antes);

    await escribir(falso, [1]);
    expect(anuncios.at(-1)).toBe('Correcto: la a. Ahora escriba la be.');
  });

  it('53: si además había puntos marcados, dice las dos cosas', async () => {
    const { falso, anuncios } = await escribiendo();
    await presionar(falso, 1);
    falso.reiniciar();
    await adelantar(2_000);
    expect(anuncios.at(-1)).toBe(
      'Dispositivo listo. Los puntos que había marcado se borraron. Suelte todos los botones y luego escriba la a.',
    );
  });

  it('con la escritura cerrada, un botón apoyado no cambia el aviso', async () => {
    const { falso } = await montar();
    await adelantar(500);
    const anuncios = registrarCadaAnuncio(screen.getByRole('status'));
    await presionar(falso, 1);
    falso.reiniciar();
    await adelantar(2_000);
    expect(anuncios).toEqual([
      'Dispositivo listo. Módulo 1, Serie 1. Faltan 10 letras por presentar.',
    ]);
  });

  it('desconectar por decisión propia no anuncia una desconexión', async () => {
    const usuario = userEvent.setup();
    const { puerto } = puertoFalso();
    simularSerial(() => Promise.resolve(puerto));
    render(<App permitirSimulador />);
    await conectarDispositivo(usuario);
    const anuncios = registrarCadaAnuncio(screen.getByRole('status'));
    await usuario.click(boton('Volver al simulador'));
    await adelantar(1_000);
    expect(anuncios.filter((a) => /desconectó/.test(a))).toEqual([]);
  });

  it('50: tampoco si antes hubo una desconexión y no se pudo reconectar', async () => {
    const usuario = userEvent.setup();
    const { falso, puerto, abrir } = puertoFalso();
    simularSerial(() => Promise.resolve(puerto), [puerto]);
    render(<App permitirSimulador />);
    await conectarDispositivo(usuario);
    falso.desconectarCable();
    await adelantar(500);
    abrir.mockRejectedValueOnce(new DOMException('Failed to open serial port.', 'NetworkError'));
    await usuario.click(boton(NOMBRE_BOTON_RECONECTAR));
    await adelantar(500);
    const anuncios = registrarCadaAnuncio(screen.getByRole('status'));
    await usuario.click(boton('Volver al simulador'));
    await adelantar(1_000);
    expect(anuncios.filter((a) => /desconectó/.test(a))).toEqual([]);
  });

  it('53: un botón apoyado durante la primera conexión se avisa una vez, al quedar listo', async () => {
    const usuario = userEvent.setup();
    const { falso, puerto } = puertoFalso({ fragmentar: false });
    simularSerial(() => Promise.resolve(puerto));
    render(<App permitirSimulador />);
    await completarLectura(usuario); // con el simulador
    await adelantar(100);
    const emitir = falso.emitir.bind(falso);
    falso.emitir = (m) => {
      if (m.t === 'info') setTimeout(() => emitir(m), 900);
      else emitir(m);
    };
    const anuncios = registrarCadaAnuncio(screen.getByRole('status'));
    await usuario.click(boton('Conectar dispositivo por USB'));
    await adelantar(300);
    falso.emitirTexto('{"t":"press","p":8,"m":8}\n');
    await adelantar(500);
    expect(anuncios).toEqual([]);
    await adelantar(1_500);
    expect(anuncios).toEqual([CON_BOTONES]);
  });

  it('63: si se cierra la página con la letra a medias no se evalúa', async () => {
    const { falso, anuncios } = await escribiendo();
    await pulsar(falso, 2);
    fireEvent(window, new Event('pagehide'));
    await adelantar(5_000);
    expect(anuncios).toEqual([]);
    expect(celdas(falso)).toEqual([]);
  });
});

describe('RF-11: cambios con la letra a medias', () => {
  const CAMBIOS = [
    ['la letra', (u: Usuario) => dictar(u, 'c'), (u: Usuario) => dictar(u, 'a')],
    [
      'la orientación',
      (u: Usuario) => u.click(boton('Directa, sin espejo')),
      (u: Usuario) => u.click(boton('Pizarra, en espejo')),
    ],
  ] as const;
  const RESULTADO = /Correcto|Escribió|Marcó/;

  it.each(CAMBIOS)(
    '54 y 55: sin botones presionados, cambiar %s descarta aunque se regrese',
    async (_que, ir, volver) => {
      const { usuario, falso, anuncios } = await escribiendo();
      await pulsar(falso, 1);
      await ir(usuario);
      expect(screen.queryByText(MARCADOS)).toBeNull();
      await volver(usuario);
      await adelantar(5_000);
      expect(anuncios.filter((a) => RESULTADO.test(a))).toEqual([]);
    },
  );

  it.each(CAMBIOS)(
    '54 y 55: con uno presionado, al regresar a %s sigue todo lo acumulado',
    async (_que, ir, volver) => {
      const { usuario, falso, anuncios } = await escribiendo();
      await pulsar(falso, 2);
      await pulsar(falso, 3);
      await presionar(falso, 1);
      await ir(usuario);
      await volver(usuario);
      await soltar(falso, 1);
      await cerrarLetra();
      expect(anuncios.at(-1)).toMatch(/^Escribió la ele\. Sobraron los puntos 2 y 3\./);
    },
  );

  it.each(CAMBIOS)(
    '54 y 55: si tras cambiar %s se presiona otro, se descarta aunque se regrese',
    async (_que, ir, volver) => {
      const { usuario, falso, anuncios } = await escribiendo();
      await presionar(falso, 1);
      await ir(usuario);
      await presionar(falso, 2);
      expect(screen.queryByText(MARCADOS)).toBeNull();
      await volver(usuario);
      await soltar(falso, 1, 2);
      await adelantar(5_000);
      expect(anuncios.filter((a) => RESULTADO.test(a))).toEqual([]);
    },
  );

  it('9 y 54: tras perderse un chord, el mismo botón presionado con otra letra descarta', async () => {
    const { usuario, falso, anuncios } = await escribiendo();
    const press = { t: 'press', p: 8, m: 8 } as const;
    falso.emitir(press); // y se pierde su `chord`
    await adelantar(0);
    await dictar(usuario, 'b');
    falso.emitir(press);
    await adelantar(0);
    await dictar(usuario, 'a');
    falso.emitir({ t: 'chord', m: 8 });
    await adelantar(5_000);
    expect(anuncios).toEqual([]);
  });

  it('55: activar otra vez la orientación que ya rige no descarta nada', async () => {
    const { usuario, falso, anuncios } = await escribiendo();
    await pulsar(falso, 1);
    await usuario.click(boton('Pizarra, en espejo'));
    await adelantar(3_100);
    expect(anuncios.at(-1)).toBe('Correcto: la a. Ahora escriba la be.');
  });

  it.each([PRESENTAR, SIGUIENTE, 'Mostrar en la celda'])(
    '56: «%s» descarta lo marcado, también con un botón apoyado',
    async (nombre) => {
      const { usuario, falso, anuncios } = await escribiendo();
      await pulsar(falso, 2);
      await presionar(falso, 3);
      await usuario.click(boton(nombre));
      expect(screen.queryByText(MARCADOS)).toBeNull();
      await soltar(falso, 3);
      await adelantar(5_000);
      expect(anuncios.filter((a) => RESULTADO.test(a))).toEqual([]);
      await pulsar(falso, 1);
      await cerrarLetra();
      expect(anuncios.at(-1)).toBe('Correcto: la a. Ahora escriba la be.');
    },
  );

  it.each(['Levantar en la celda', 'Bajar todos los puntos', 'Levantar el punto 4'])(
    '56: la herramienta de prueba «%s» también',
    async (nombre) => {
      const usuario = userEvent.setup();
      const { falso, puerto } = puertoFalso();
      simularSerial(() => Promise.resolve(puerto));
      render(<App permitirSimulador />);
      await conectarDispositivo(usuario);
      await completarLectura(usuario);
      await adelantar(100);
      const anuncios = registrarCadaAnuncio(screen.getByRole('status'));
      await pulsar(falso, 1);
      await usuario.click(boton(nombre));
      await adelantar(5_000);
      expect(anuncios.filter((a) => RESULTADO.test(a))).toEqual([]);
    },
  );

  it('56: cambiar de módulo descarta siempre, aunque se regrese con el botón apoyado', async () => {
    const { usuario, falso, anuncios } = await escribiendo();
    await escribir(falso, [1, 3, 9, 25, 17, 11, 27, 19, 10, 26]);
    await usuario.click(boton(/^Módulo 1/)); // el mismo módulo no cambia nada
    await presionar(falso, 1);
    await usuario.click(boton(/^Módulo 2/));
    await usuario.click(boton(/^Módulo 1/));
    await adelantar(100);
    anuncios.length = 0;
    await soltar(falso, 1);
    await adelantar(5_000);
    expect(anuncios).toEqual([]);
  });

  it('59: activar el modo de narración que ya rige no toca los puntos ni la cuenta', async () => {
    const { usuario, falso, anuncios } = await escribiendo();
    await pulsar(falso, 1);
    await usuario.click(boton('Usar mi lector de pantalla'));
    await adelantar(3_100);
    expect(anuncios.at(-1)).toBe('Correcto: la a. Ahora escriba la be.');
  });
});

describe('RF-11: repetir con la letra a medias', () => {
  it.each([
    [
      'la tecla del dispositivo',
      (_u: Usuario, f: FirmwareFalso) => f.emitir({ t: 'key', k: 'repeat' }),
    ],
    ['el botón', () => fireEvent.click(boton('Repetir instrucción'))],
    [
      'Espacio',
      () => fireEvent.keyDown(screen.getByRole('application'), { key: ' ', code: 'Space' }),
    ],
  ] as const)('60: %s relee la consigna y da el tiempo completo', async (_con, repetir) => {
    const { usuario, falso, anuncios } = await escribiendo();
    await pulsar(falso, 1); // lo último había sido una presentación
    await adelantar(2_000);
    repetir(usuario, falso);
    await adelantar(2_000);
    expect(anuncios).toEqual(['Escriba la a.']);
    expect(celdas(falso)).toEqual([]);
    await adelantar(1_100);
    expect(anuncios).toEqual(['Escriba la a.', 'Correcto: la a. Ahora escriba la be.']);
  });

  it.each(['con un botón apoyado', 'sin el chord'])('60: %s no empieza la cuenta', async (caso) => {
    const { falso, anuncios } = await escribiendo();
    if (caso === 'sin el chord') falso.emitir({ t: 'press', p: 8, m: 8 });
    else await presionar(falso, 1);
    await adelantar(0);
    falso.emitir({ t: 'key', k: 'repeat' });
    await pasar(10_000); // en pasos: después de la consigna sale el número del punto
    expect(anuncios).toEqual(['Escriba la a.']);
  });
});
