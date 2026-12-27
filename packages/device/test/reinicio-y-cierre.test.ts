// RF-02 y RNF-09: qué hace el adaptador cuando el ESP32 se reinicia (`boot`) o la conexión se cierra
// a mitad de algo. Corre con los tiempos reales del protocolo y temporizadores falsos.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { VENTANA_BOTON_APOYADO_MS } from '@braille/protocol';
import {
  DispositivoWebSerial,
  ErrorConexionCerrada,
  SIN_ACORDE,
  type AcordeEnCurso,
  type EstadoConexion,
} from '../src';
import { FirmwareFalso, type OpcionesFirmwareFalso } from '../src/pruebas';

const BOOT = '{"t":"boot","fw":"0.0.0-falso"}\n';

let sinCapturar: unknown[] = [];
const anotarSinCapturar = (error: unknown) => sinCapturar.push(error);

beforeEach(() => {
  vi.useFakeTimers();
  sinCapturar = [];
  process.on('unhandledRejection', anotarSinCapturar);
});

afterEach(() => {
  process.off('unhandledRejection', anotarSinCapturar);
  vi.useRealTimers();
});

/** Avanza el reloj falso y deja correr los flujos del puerto. */
const avanzar = (ms: number) => vi.advanceTimersByTimeAsync(ms);

function montar(opciones: OpcionesFirmwareFalso = {}, retardoCierreMs = 0) {
  const falso = new FirmwareFalso({ reiniciarAlAbrir: false, fragmentar: false, ...opciones });
  const puerto = falso.crearPuerto();
  const cerrarPuerto = puerto.close.bind(puerto);
  const cerrar = vi.fn(async () => {
    if (retardoCierreMs > 0) await new Promise((r) => setTimeout(r, retardoCierreMs));
    await cerrarPuerto();
  });
  puerto.close = cerrar;
  const dispositivo = new DispositivoWebSerial(puerto);
  const estados: EstadoConexion[] = [];
  dispositivo.onEstado((e) => estados.push(e));
  return { falso, puerto, cerrar, dispositivo, estados };
}

type Banco = ReturnType<typeof montar>;

/** Conecta y olvida los estados y mensajes de la conexión. */
async function conectar({ dispositivo, estados, falso }: Banco) {
  const conexion = dispositivo.conectar();
  await avanzar(0);
  await conexion;
  estados.length = 0;
  falso.recibidos.length = 0;
}

/** Deja pasar el tiempo en que un botón se toma por apoyado desde antes (F5, P9). */
const pasarVentana = () => avanzar(VENTANA_BOTON_APOYADO_MS + 1);

const ultimo = (falso: FirmwareFalso, t: 'hello' | 'ping' | 'cell') => {
  const mensaje = falso.recibidos.filter((m) => m.t === t).at(-1);
  if (!mensaje) throw new Error(`No llegó ningún ${t}.`);
  return mensaje;
};
const cuantos = (falso: FirmwareFalso, t: string) =>
  falso.recibidos.filter((m) => m.t === t).length;

/** Responde a mano el último `hello` (para firmware con `responderHello: false`). */
const responderSaludo = (falso: FirmwareFalso, proto = 1) =>
  falso.emitir({ t: 'info', id: ultimo(falso, 'hello').id, proto, fw: 'x', keys: ['repeat'] });
const responderPing = (falso: FirmwareFalso) =>
  falso.emitir({ t: 'pong', id: ultimo(falso, 'ping').id });

/** Conecta con un firmware que no saluda solo: el primer `info` va a mano. */
async function conectarAMano({ dispositivo, estados, falso }: Banco) {
  const conexion = dispositivo.conectar();
  await avanzar(0);
  responderSaludo(falso);
  await avanzar(0);
  await conexion;
  estados.length = 0;
  falso.recibidos.length = 0;
}

/** El motivo del rechazo, sin dejar la promesa sin capturar. */
const resultado = (promesa: Promise<unknown>) =>
  promesa.then(
    () => 'cumplida' as const,
    (error: unknown) => error,
  );

describe('latido y reinicio', () => {
  it('un boot con un ping en vuelo no cuenta como pong perdido', async () => {
    const banco = montar({ responderPing: false });
    await conectar(banco);

    await avanzar(4_100); // ping a los 2 s (perdido a los 3,5 s) y otro a los 4 s, en vuelo
    expect(cuantos(banco.falso, 'ping')).toBe(2);
    banco.falso.reiniciar();
    await avanzar(1_000);

    expect(banco.estados).toEqual(['conectando', 'listo']);
  });

  it('después de un boot la cuenta de pongs perdidos empieza de cero', async () => {
    const banco = montar({ responderPing: false });
    await conectar(banco);
    await avanzar(3_600); // un pong perdido
    banco.falso.reiniciar();
    await avanzar(0);
    banco.estados.length = 0;

    await avanzar(2_000); // 5,6 s: vence el ping de los 4 s
    expect(banco.dispositivo.estado).toBe('listo');
    await avanzar(2_000); // 7,6 s: vence el de los 6 s, el segundo seguido
    expect(banco.estados).toEqual(['desconectado']);
  });

  it.each([
    ['en el mismo bloque', true],
    ['en el bloque siguiente', false],
  ])('un ping con err y un boot %s no cuenta como pong perdido', async (_caso, juntos) => {
    const banco = montar({ responderPing: false });
    await conectar(banco);
    await avanzar(2_100);

    const err = `{"t":"err","id":${ultimo(banco.falso, 'ping').id},"code":"UNKNOWN_TYPE"}\n`;
    if (juntos) banco.falso.emitirTexto(err + BOOT);
    else {
      banco.falso.emitirTexto(err);
      banco.falso.emitirTexto(BOOT);
    }
    await avanzar(3_500); // 5,6 s: vence un solo ping, el de los 4 s

    expect(banco.dispositivo.estado).toBe('listo');
  });

  it('sin boot, un dispositivo mudo se da por desconectado a los 5,5 s y no antes', async () => {
    const banco = montar({ responderPing: false });
    await conectar(banco);

    await avanzar(5_499);
    expect(banco.estados).toEqual([]);
    await avanzar(2);
    expect(banco.estados).toEqual(['desconectado']);
  });

  it('cerrar con un ping en vuelo no deja un pong perdido para la conexión siguiente', async () => {
    const banco = montar({ responderPing: false });
    await conectar(banco);
    await avanzar(2_100);
    await banco.dispositivo.desconectar();
    await conectar(banco);

    await avanzar(3_600); // un solo pong perdido en la conexión nueva
    responderPing(banco.falso); // llega tarde: ya se contó

    expect(banco.dispositivo.estado).toBe('listo');
  });
});

describe('cierres simultáneos', () => {
  it('dos desconectar() a la vez resuelven y cierran el puerto una sola vez', async () => {
    const banco = montar();
    await conectar(banco);

    await Promise.all([banco.dispositivo.desconectar(), banco.dispositivo.desconectar()]);

    expect(banco.cerrar).toHaveBeenCalledTimes(1);
    expect(banco.estados).toEqual(['desconectado']);
    await conectar(banco);
    expect(banco.dispositivo.estado).toBe('listo');
  });

  it('retirar el cable durante el saludo que sigue a un boot avisa una sola vez', async () => {
    const banco = montar({ responderHello: false });
    await conectarAMano(banco);
    banco.falso.reiniciar();
    await avanzar(100);

    banco.falso.desconectarCable();
    await avanzar(5_000);

    expect(banco.estados).toEqual(['conectando', 'desconectado']);
    expect(sinCapturar).toEqual([]);
    await conectarAMano(banco);
    expect(banco.dispositivo.estado).toBe('listo');
  });

  it('retirar el cable durante el primer saludo rechaza conectar() y queda en error', async () => {
    const banco = montar({ responderHello: false });
    const conexion = resultado(banco.dispositivo.conectar());
    await avanzar(100);

    banco.falso.desconectarCable();
    await avanzar(5_000);

    expect(await conexion).toBeInstanceOf(ErrorConexionCerrada);
    expect(banco.estados).toEqual(['conectando', 'error']);
    expect(sinCapturar).toEqual([]);
    await conectarAMano(banco);
    expect(banco.dispositivo.estado).toBe('listo');
  });

  // El cierre puede colarse en cualquier microtarea entre recibir el `info` y quedar listo.
  it.each([
    ['retirar el cable', 'el primer saludo', false],
    ['retirar el cable', 'el saludo que sigue a un boot', true],
    ['desconectar()', 'el primer saludo', false],
    ['desconectar()', 'el saludo que sigue a un boot', true],
  ])('%s justo tras el info de %s no deja el dispositivo listo', async (accion, _saludo, boot) => {
    for (let microtareas = 0; microtareas <= 40; microtareas += 1) {
      const banco = montar({ responderHello: false });
      let conexion: Promise<unknown> = Promise.resolve('cumplida');
      if (boot) {
        await conectarAMano(banco);
        banco.falso.reiniciar();
      } else conexion = resultado(banco.dispositivo.conectar());
      await avanzar(100);

      responderSaludo(banco.falso);
      for (let i = 0; i < microtareas; i += 1) await Promise.resolve();
      if (accion === 'desconectar()') void banco.dispositivo.desconectar();
      else banco.falso.desconectarCable();
      await avanzar(5_000);

      // Si el corte llegó antes de estar listo, retirar el cable en conectar() termina en error.
      const fallo = (await conexion) !== 'cumplida';
      const enError = !boot && fallo && accion === 'retirar el cable';
      expect(banco.dispositivo.estado).toBe(enError ? 'error' : 'desconectado');
      expect(vi.getTimerCount()).toBe(0); // ningún latido suelto
    }
    expect(sinCapturar).toEqual([]);
  });

  it('desconectar() mientras se abre el puerto cancela la conexión', async () => {
    const banco = montar();
    const abrir = banco.puerto.open.bind(banco.puerto);
    banco.puerto.open = async (opciones) => {
      await new Promise((r) => setTimeout(r, 200));
      await abrir(opciones);
    };
    const conexion = resultado(banco.dispositivo.conectar());
    await avanzar(100);

    await banco.dispositivo.desconectar();
    await avanzar(5_000);

    expect(await conexion).toBeInstanceOf(ErrorConexionCerrada);
    expect(banco.estados).toEqual(['conectando', 'desconectado']);
    expect(vi.getTimerCount()).toBe(0);
  });

  it.each(['listo', 'moviendo'] as const)(
    'desconectar() desde el aviso de %s no deja un latido ni envía la orden',
    async (momento) => {
      const banco = montar();
      banco.dispositivo.onEstado((e) => {
        if (e === momento) void banco.dispositivo.desconectar();
      });
      const conexion = resultado(banco.dispositivo.conectar());
      await avanzar(0);
      await conexion;
      const orden = resultado(banco.dispositivo.mostrarCelda(1));
      await avanzar(5_000);

      expect(await orden).not.toBe('cumplida');
      expect(cuantos(banco.falso, 'cell')).toBe(0);
      expect(banco.dispositivo.estado).toBe('desconectado');
      expect(vi.getTimerCount()).toBe(0);
    },
  );

  it('desconectar() durante el primer saludo termina en desconectado', async () => {
    const banco = montar({ responderHello: false });
    const conexion = resultado(banco.dispositivo.conectar());
    await avanzar(100);

    await banco.dispositivo.desconectar();
    await avanzar(5_000);

    expect(await conexion).toBeInstanceOf(ErrorConexionCerrada);
    expect(banco.estados).toEqual(['conectando', 'desconectado']);
  });
});

describe('escritura durante un reinicio', () => {
  function escuchar({ dispositivo }: Banco) {
    const acordes: number[] = [];
    const enCurso: AcordeEnCurso[] = [];
    dispositivo.onAcorde((m) => acordes.push(m));
    dispositivo.onAcordeEnCurso((e) => enCurso.push(e));
    return { acordes, enCurso };
  }

  it('ignora press y chord que llegan en el mismo bloque que el boot', async () => {
    const banco = montar();
    await conectar(banco);
    const { acordes, enCurso } = escuchar(banco);

    banco.falso.emitirTexto(`${BOOT}{"t":"press","p":1,"m":1}\n{"t":"chord","m":1}\n`);
    await avanzar(1_000);

    expect(acordes).toEqual([]);
    expect(enCurso).toEqual([]);
    expect(banco.dispositivo.estado).toBe('listo');
    banco.falso.emitir({ t: 'chord', m: 9 });
    await avanzar(0);
    expect(acordes).toEqual([9]);
  });

  it('un boot cierra el acorde en curso una sola vez', async () => {
    const banco = montar();
    await conectar(banco);
    await pasarVentana();
    const { enCurso } = escuchar(banco);

    banco.falso.presionarPunto(1);
    await avanzar(0);
    banco.falso.reiniciar();
    await avanzar(1_000);

    expect(enCurso).toEqual([{ presionados: 1, acorde: 1 }, SIN_ACORDE]);
  });
});

describe('aviso de interrupción (F5, casos 50 a 52)', () => {
  /** Interrupciones, estados y acordes en curso, en el orden en que se avisan. */
  function anotar({ dispositivo }: Banco) {
    const sucesos: unknown[] = [];
    dispositivo.onInterrupcion((motivo) => sucesos.push(motivo));
    dispositivo.onEstado((e) => sucesos.push(e));
    dispositivo.onAcordeEnCurso((e) => sucesos.push(e));
    return sucesos;
  }

  it('50: al retirar el cable avisa antes de cerrar el puerto, y una sola vez', async () => {
    const banco = montar({}, 2_000);
    await conectar(banco);
    await pasarVentana();
    banco.falso.presionarPunto(1);
    await avanzar(0);
    const sucesos = anotar(banco);

    banco.falso.desconectarCable();
    await avanzar(10);
    expect(sucesos).toEqual(['desconexion', SIN_ACORDE]);
    expect(banco.dispositivo.estado).toBe('listo');

    await avanzar(5_000);
    expect(sucesos).toEqual(['desconexion', SIN_ACORDE, 'desconectado']);
  });

  it('50: un dispositivo que calla también avisa una desconexión', async () => {
    const banco = montar({ responderPing: false });
    await conectar(banco);
    const sucesos = anotar(banco);
    await avanzar(6_000);
    expect(sucesos).toEqual(['desconexion', 'desconectado']);
  });

  it('51: un boot avisa un reinicio antes que todo lo demás', async () => {
    const banco = montar();
    await conectar(banco);
    await pasarVentana();
    banco.falso.presionarPunto(1);
    await avanzar(0);
    const sucesos = anotar(banco);
    banco.falso.emitirTexto(BOOT);
    await avanzar(0);
    expect(sucesos).toEqual(['reinicio', SIN_ACORDE, 'conectando', 'listo']);
  });

  it('51: un segundo boot antes de volver no se avisa otra vez', async () => {
    const banco = montar();
    await conectar(banco);
    const sucesos = anotar(banco);
    banco.falso.emitirTexto(BOOT + BOOT);
    await avanzar(1_000);
    expect(sucesos).toEqual(['reinicio', 'conectando', 'listo']);
  });

  it('si no vuelve del reinicio, avisa también la desconexión', async () => {
    const banco = montar({ responderHello: false });
    await conectarAMano(banco);
    const sucesos = anotar(banco);
    banco.falso.emitirTexto(BOOT);
    await avanzar(5_000);
    expect(sucesos).toEqual(['reinicio', 'conectando', 'desconexion', 'desconectado']);
  });

  it.each([
    ['el cable y después desconectar()', 'desconexion'],
    ['desconectar() y después el cable', 'voluntaria'],
  ])('con %s, manda el primer motivo', async (orden, motivo) => {
    const banco = montar({}, 500);
    await conectar(banco);
    const sucesos = anotar(banco);
    const pasos = [
      async () => {
        banco.falso.desconectarCable();
        await avanzar(10);
      },
      async () => void banco.dispositivo.desconectar(),
    ];
    if (motivo === 'voluntaria') pasos.reverse();
    for (const paso of pasos) await paso();
    await avanzar(1_000);
    expect(orden).toBeTruthy();
    expect(sucesos).toEqual([motivo, 'desconectado']);
  });

  it('si la conexión no llega a establecerse no hay nada que interrumpir', async () => {
    const banco = montar({ responderHello: false });
    const sucesos = anotar(banco);
    const conexion = resultado(banco.dispositivo.conectar());
    await avanzar(0);
    banco.falso.emitirTexto(BOOT);
    await avanzar(5_000);
    await conexion;
    expect(sucesos).toEqual(['conectando', 'error']);
  });
});

describe('botones que ya estaban presionados al quedar listo (F5, P9)', () => {
  function escuchar({ dispositivo }: Banco) {
    const sucesos: unknown[] = [];
    dispositivo.onAcorde((m) => sucesos.push(m));
    dispositivo.onAcordeEnCurso((e) => sucesos.push(e));
    dispositivo.onBotonesSinSoltar((sinSoltar) => sucesos.push(sinSoltar));
    dispositivo.onEstado((e) => sucesos.push(e));
    return sucesos;
  }
  const press = (p: number, m = p) => `{"t":"press","p":${p},"m":${m}}\n`;
  const chord = (m: number) => `{"t":"chord","m":${m}}\n`;

  it.each(['al conectar', 'tras un boot'])(
    '53: %s, un grupo abierto durante el saludo se ignora hasta soltarlo todo',
    async (cuando) => {
      const banco = montar({ responderHello: false });
      const { falso, dispositivo } = banco;
      let sucesos: unknown[];
      if (cuando === 'al conectar') {
        sucesos = escuchar(banco);
        void dispositivo.conectar();
      } else {
        await conectarAMano(banco);
        sucesos = escuchar(banco);
        falso.emitirTexto(BOOT);
      }
      await avanzar(0);
      falso.emitirTexto(press(3)); // dos botones apoyados
      await avanzar(0);
      responderSaludo(falso);
      await avanzar(0);
      expect(sucesos).toEqual(['conectando', true, 'listo']);

      sucesos.length = 0;
      falso.emitirTexto(press(2, 3)); // se suelta uno
      await avanzar(1_000);
      falso.emitirTexto(press(6)); // y se presiona otro
      falso.emitirTexto(chord(6));
      await avanzar(0);
      expect(sucesos).toEqual([false]);

      falso.emitirTexto(press(1) + chord(1));
      await avanzar(0);
      expect(sucesos).toEqual([false, { presionados: 1, acorde: 1 }, SIN_ACORDE, 1]);
    },
  );

  it('un grupo que se abre y se suelta durante el saludo no deja nada ignorado', async () => {
    const banco = montar({ responderHello: false });
    const sucesos = escuchar(banco);
    void banco.dispositivo.conectar();
    await avanzar(0);
    banco.falso.emitirTexto(press(1) + chord(1));
    await avanzar(0);
    responderSaludo(banco.falso);
    await avanzar(1_000);
    expect(sucesos).toEqual(['conectando', 'listo']);
  });

  it('lo que estaba presionado antes del boot no cuenta como apoyado después', async () => {
    const banco = montar({ responderHello: false });
    await conectarAMano(banco);
    const sucesos = escuchar(banco);
    banco.falso.emitirTexto(BOOT + press(1) + BOOT);
    await avanzar(0);
    responderSaludo(banco.falso);
    await avanzar(0);
    expect(sucesos).toEqual(['conectando', 'listo']);
  });

  it.each([
    [300, true],
    [301, false],
  ])('53: un primer press a los %i ms de quedar listo, ¿se ignora? %s', async (ms, seIgnora) => {
    const banco = montar();
    const sucesos = escuchar(banco);
    await conectar(banco);
    sucesos.length = 0;
    await avanzar(ms);
    banco.falso.emitirTexto(press(1));
    await avanzar(500);
    banco.falso.emitirTexto(press(3));
    banco.falso.emitirTexto(chord(3));
    await avanzar(0);
    expect(sucesos).toEqual(
      seIgnora
        ? [true, false]
        : [{ presionados: 1, acorde: 1 }, { presionados: 3, acorde: 3 }, SIN_ACORDE, 3],
    );
  });

  it('si el equipo atrasa su hora, los botones no quedan ignorados', async () => {
    const banco = montar();
    await conectar(banco);
    await avanzar(1_000);
    const sucesos = escuchar(banco);
    vi.setSystemTime(Date.now() - 3_600_000);
    banco.falso.emitirTexto(press(1));
    await avanzar(0);
    expect(sucesos).toEqual([{ presionados: 1, acorde: 1 }]);
  });

  it('la espera no empieza de nuevo cuando la celda termina de moverse', async () => {
    const banco = montar({ retardoAckMs: 400 });
    await conectar(banco);
    const orden = banco.dispositivo.mostrarCelda(9);
    await avanzar(400);
    await orden;
    const sucesos = escuchar(banco);
    banco.falso.emitirTexto(press(1));
    await avanzar(0);
    expect(sucesos).toEqual([{ presionados: 1, acorde: 1 }]);
  });

  it('un primer chord sin press vale siempre: recupera un aviso perdido', async () => {
    const banco = montar();
    await conectar(banco);
    const sucesos = escuchar(banco);
    banco.falso.emitirTexto(chord(1));
    await avanzar(0);
    expect(sucesos).toEqual([1]);
  });

  it('otro boot olvida el grupo que se ignoraba', async () => {
    const banco = montar();
    await conectar(banco);
    const sucesos = escuchar(banco);
    banco.falso.emitirTexto(press(1));
    await avanzar(0);
    banco.falso.emitirTexto(BOOT);
    await avanzar(1_000);
    expect(sucesos).toEqual([true, false, 'conectando', 'listo']);
    sucesos.length = 0;
    banco.falso.emitirTexto(press(1));
    await avanzar(0);
    expect(sucesos).toEqual([{ presionados: 1, acorde: 1 }]);
  });

  it('el firmware falso informa otra vez, como la placa, los botones que siguen apoyados', async () => {
    const banco = montar();
    await conectar(banco);
    await avanzar(1_000);
    banco.falso.presionarPunto(1);
    banco.falso.presionarPunto(2);
    banco.falso.presionarPunto(3);
    await avanzar(0);
    const sucesos = escuchar(banco);
    banco.falso.reiniciar();
    banco.falso.soltarPunto(3); // antes de que la placa alcance a leerlo
    await avanzar(1_000);
    expect(sucesos).toEqual([SIN_ACORDE, 'conectando', 'listo', true]);
    sucesos.length = 0;
    banco.falso.soltarPunto(1);
    banco.falso.soltarPunto(2);
    await avanzar(0);
    expect(sucesos).toEqual([false]);
  });
});

describe('órdenes en curso y en cola', () => {
  it.each([
    ['se retira el cable', (b: Banco) => b.falso.desconectarCable()],
    ['se llama a desconectar()', (b: Banco) => void b.dispositivo.desconectar()],
    ['el ESP32 se reinicia', (b: Banco) => b.falso.reiniciar()],
  ])('si %s, todas se cancelan y ninguna se envía después', async (_caso, interrumpir) => {
    const banco = montar({ responderAck: false });
    await conectar(banco);
    const ordenes = [
      banco.dispositivo.mostrarCelda(1),
      banco.dispositivo.mostrarCelda(3),
      banco.dispositivo.limpiar(),
    ].map(resultado);
    await avanzar(100);

    interrumpir(banco);
    await avanzar(5_000);

    for (const orden of ordenes) expect(await orden).toBeInstanceOf(ErrorConexionCerrada);
    expect(cuantos(banco.falso, 'cell')).toBe(1);
    expect(cuantos(banco.falso, 'clear')).toBe(0);
  });

  it('una orden pedida mientras se cierra el puerto se rechaza como conexión cerrada', async () => {
    const banco = montar({}, 150);
    await conectar(banco);

    banco.falso.desconectarCable();
    await avanzar(20);
    const orden = resultado(banco.dispositivo.mostrarCelda(1));
    await avanzar(0);

    expect(await orden).toBeInstanceOf(ErrorConexionCerrada);
    expect(cuantos(banco.falso, 'cell')).toBe(0);
    await avanzar(1_000);
    expect(banco.dispositivo.estado).toBe('desconectado');
  });

  it('una orden pedida durante el saludo que sigue a un boot se cancela sin enviarse', async () => {
    const banco = montar({ responderHello: false });
    await conectarAMano(banco);
    banco.falso.reiniciar();
    await avanzar(100);

    const orden = resultado(banco.dispositivo.mostrarCelda(1));
    await avanzar(0);

    expect(await orden).toBeInstanceOf(ErrorConexionCerrada);
    expect(cuantos(banco.falso, 'cell')).toBe(0);
  });

  it('una orden pedida durante el saludo tampoco sale si la cola tarda en vaciarse', async () => {
    const banco = montar({ responderAck: false });
    await conectar(banco);
    const pedidas: Promise<unknown>[] = [];
    banco.dispositivo.onEstado((e) => {
      if (e === 'conectando') pedidas.push(resultado(banco.dispositivo.limpiar()));
    });
    const anteriores = [1, 3, 9, 25].map((m) => resultado(banco.dispositivo.mostrarCelda(m)));
    await avanzar(100);

    banco.falso.reiniciar(); // responde el nuevo saludo enseguida
    await avanzar(5_000);

    expect(pedidas).toHaveLength(1);
    for (const orden of [...anteriores, ...pedidas]) {
      expect(await orden).toBeInstanceOf(ErrorConexionCerrada);
    }
    expect(cuantos(banco.falso, 'cell')).toBe(1);
    expect(cuantos(banco.falso, 'clear')).toBe(0);
  });

  it('después del boot acepta una orden nueva', async () => {
    const banco = montar();
    await conectar(banco);
    const cancelada = resultado(banco.dispositivo.mostrarCelda(1));
    await avanzar(1);
    banco.falso.reiniciar();
    await avanzar(1_000);
    await cancelada;

    const orden = banco.dispositivo.mostrarCelda(3);
    await avanzar(100);

    await orden;
    expect(banco.falso.celda).toBe(3);
  });

  it('un ack seguido de un boot en el mismo bloque no confirma la orden', async () => {
    const banco = montar({ responderAck: false });
    await conectar(banco);
    const orden = resultado(banco.dispositivo.mostrarCelda(9));
    await avanzar(100);

    banco.falso.emitirTexto(`{"t":"ack","id":${ultimo(banco.falso, 'cell').id},"ms":5}\n${BOOT}`);
    await avanzar(1_000);

    expect(await orden).toBeInstanceOf(ErrorConexionCerrada);
    expect(banco.estados).toEqual(['moviendo', 'conectando', 'listo']);
  });

  it('un err seguido de un boot en el mismo bloque es una interrupción, no una falla', async () => {
    const banco = montar({ responderAck: false });
    await conectar(banco);
    const orden = resultado(banco.dispositivo.mostrarCelda(9));
    await avanzar(100);

    const { id } = ultimo(banco.falso, 'cell');
    banco.falso.emitirTexto(`{"t":"err","id":${id},"code":"SERVO_TIMEOUT"}\n${BOOT}`);
    await avanzar(1_000);

    expect(await orden).toBeInstanceOf(ErrorConexionCerrada);
  });
});

describe('versión del protocolo después de un boot', () => {
  it('con otra versión nunca vuelve a listo ni acepta órdenes', async () => {
    const banco = montar({ responderHello: false });
    await conectarAMano(banco);

    banco.falso.reiniciar();
    await avanzar(0);
    responderSaludo(banco.falso, 2);
    await avanzar(5_000);

    expect(banco.estados).toEqual(['conectando', 'desconectado']);
    expect(await resultado(banco.dispositivo.mostrarCelda(1))).not.toBe('cumplida');
    expect(cuantos(banco.falso, 'cell')).toBe(0);
  });

  it('con la misma versión vuelve a listo', async () => {
    const banco = montar({ responderHello: false });
    await conectarAMano(banco);

    banco.falso.reiniciar();
    await avanzar(0);
    responderSaludo(banco.falso, 1);
    await avanzar(0);

    expect(banco.estados).toEqual(['conectando', 'listo']);
  });

  it('un info seguido de un boot en el mismo bloque obliga a saludar otra vez', async () => {
    const banco = montar({ responderHello: false });
    await conectarAMano(banco);
    banco.falso.reiniciar();
    await avanzar(0);

    const { id } = ultimo(banco.falso, 'hello');
    banco.falso.emitirTexto(`{"t":"info","id":${id},"proto":1,"fw":"x","keys":[]}\n${BOOT}`);
    await avanzar(0);
    expect(banco.dispositivo.estado).toBe('conectando');
    responderSaludo(banco.falso, 1);
    await avanzar(0);

    expect(banco.estados).toEqual(['conectando', 'listo']);
  });

  it.each([
    ['el primer saludo', false],
    ['el saludo que sigue a un boot', true],
  ])('un boot justo tras el info de %s obliga a saludar otra vez', async (_caso, boot) => {
    for (let microtareas = 0; microtareas <= 40; microtareas += 1) {
      const banco = montar({ responderHello: false });
      if (boot) {
        await conectarAMano(banco);
        banco.falso.reiniciar();
      } else void resultado(banco.dispositivo.conectar());
      await avanzar(100);
      const saludos = cuantos(banco.falso, 'hello');

      responderSaludo(banco.falso);
      for (let i = 0; i < microtareas; i += 1) await Promise.resolve();
      banco.falso.emitirTexto(BOOT); // sin el registro del ROM, que retrasaría el `boot`
      await avanzar(100);

      expect(cuantos(banco.falso, 'hello')).toBe(saludos + 1);
      expect(banco.dispositivo.estado).toBe('conectando');
      await banco.dispositivo.desconectar();
    }
  });
});
