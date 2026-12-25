// RF-04 y ADR-0019, sección 2: confirmación lenta de `cell` y `clear`. La app envía como máximo dos
// veces, conserva los dos `id` durante 3 s y no confunde un movimiento en curso (`BUSY`) con una falla.
// Todos los tiempos se cuentan desde el primer envío. Las respuestas del firmware van a mano.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DispositivoWebSerial, ErrorConexionCerrada, type EstadoConexion } from '../src';
import { FirmwareFalso, type OpcionesFirmwareFalso } from '../src/pruebas';

const OCUPADO = 'El dispositivo todavía estaba moviendo la celda.';
const SIN_CONFIRMAR = /no confirmó a tiempo/;
/** Hasta aquí se espera en cada caso para comprobar que no sale un tercer envío. */
const FIN_MS = 10_000;

let inicio = 0;

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

const avanzar = (ms: number) => vi.advanceTimersByTimeAsync(ms);
/** Avanza hasta `ms` después del primer envío. */
const hasta = (ms: number) => avanzar(inicio + ms - Date.now());

function montar(opciones: OpcionesFirmwareFalso = {}) {
  const falso = new FirmwareFalso({
    reiniciarAlAbrir: false,
    responderAck: false,
    fragmentar: false,
    ...opciones,
  });
  const puerto = falso.crearPuerto();
  const dispositivo = new DispositivoWebSerial(puerto);
  const estados: EstadoConexion[] = [];
  dispositivo.onEstado((e) => estados.push(e));
  return { falso, puerto, dispositivo, estados };
}

type Banco = ReturnType<typeof montar>;

async function conectado(opciones?: OpcionesFirmwareFalso) {
  const banco = montar(opciones);
  await conectar(banco.dispositivo);
  return banco;
}

async function conectar(dispositivo: DispositivoWebSerial) {
  const conexion = dispositivo.conectar();
  await avanzar(0);
  await conexion;
}

/** Los `cell` y `clear` que llegaron al firmware, en orden. */
const envios = (falso: FirmwareFalso) =>
  falso.recibidos.filter((m) => m.t === 'cell' || m.t === 'clear');

/** Pide una orden y anota cuándo y cómo terminó. */
async function pedir(
  { dispositivo }: Banco,
  orden = (d: DispositivoWebSerial) => d.mostrarCelda(9),
) {
  const registro: { fin: 'pendiente' | 'confirmada' | Error; ms?: number } = { fin: 'pendiente' };
  inicio = Date.now();
  const terminar = (fin: 'confirmada' | Error) =>
    Object.assign(registro, { fin, ms: Date.now() - inicio });
  orden(dispositivo).then(
    () => terminar('confirmada'),
    (error: Error) => terminar(error),
  );
  await avanzar(0);
  return registro;
}

/** El firmware responde al envío número `envio`: 0 es el primero y 1 su reintento. */
async function responder(
  { falso }: Banco,
  envio: number,
  respuesta: 'ack' | 'BUSY' | 'SERVO_TIMEOUT',
) {
  const { id } = envios(falso)[envio]!;
  falso.emitir(respuesta === 'ack' ? { t: 'ack', id, ms: 5 } : { t: 'err', id, code: respuesta });
  await avanzar(0);
}

/**
 * Pide otra orden y hace llegar tarde el `ack` de los envíos `atrasados`, que ya están cerrados. No
 * basta con que la orden siga pendiente: si un `id` viejo siguiera registrado, su `ack` le quitaría
 * la cancelación a la orden nueva. Por eso recibe `BUSY` y, antes de su reintento, un reinicio.
 */
async function comprobarQueNoAfectanALaSiguiente(banco: Banco, atrasados: number[]) {
  const nueva = envios(banco.falso).length;
  const siguiente = await pedir(banco, (d) => d.mostrarCelda(3));
  for (const envio of atrasados) await responder(banco, envio, 'ack');
  expect(siguiente.fin).toBe('pendiente');
  expect(banco.dispositivo.estado).toBe('moviendo');

  await responder(banco, nueva, 'BUSY');
  await hasta(500);
  banco.falso.reiniciar();
  await avanzar(0);

  expect(siguiente.fin).toBeInstanceOf(ErrorConexionCerrada);
  expect(siguiente.ms).toBe(500);
  await hasta(FIN_MS);
  expect(envios(banco.falso)).toHaveLength(nueva + 1);
}

const mensaje = (fin: unknown) => (fin instanceof Error ? fin.message : fin);

describe('reintento a los 1,5 s', () => {
  it('B1: un ack a 1,499 s confirma con un solo envío', async () => {
    const banco = await conectado();
    const orden = await pedir(banco);

    await hasta(1_499);
    await responder(banco, 0, 'ack');

    expect(orden).toEqual({ fin: 'confirmada', ms: 1_499 });
    await hasta(FIN_MS);
    expect(envios(banco.falso)).toHaveLength(1);
    expect(banco.dispositivo.estado).toBe('listo');
  });

  it('B2: sin respuesta, a 1,5 s sale un reintento con otro id y la misma máscara', async () => {
    const banco = await conectado();
    await pedir(banco);

    await hasta(1_499);
    expect(envios(banco.falso)).toHaveLength(1);
    await hasta(1_500);

    const [a, b, ...resto] = envios(banco.falso);
    expect(a).toMatchObject({ t: 'cell', m: 9 });
    expect(b).toMatchObject({ t: 'cell', m: 9 });
    expect(b!.id).not.toBe(a!.id);
    expect(resto).toEqual([]);
  });
});

describe('cualquiera de los dos envíos confirma', () => {
  it('B3: BUSY del reintento y ack del primero a 1,8 s', async () => {
    const banco = await conectado();
    const orden = await pedir(banco);
    await hasta(1_510);
    await responder(banco, 1, 'BUSY');
    expect(orden.fin).toBe('pendiente');
    expect(banco.dispositivo.estado).toBe('moviendo');

    await hasta(1_800);
    await responder(banco, 0, 'ack');

    expect(orden).toEqual({ fin: 'confirmada', ms: 1_800 });
    await hasta(FIN_MS);
    expect(envios(banco.falso)).toHaveLength(2);
  });

  it('B3: igual con el firmware de referencia, si los servos tardan 1,8 s', async () => {
    const banco = await conectado({ responderAck: true, retardoAckMs: 1_800 });
    const orden = await pedir(banco);

    await hasta(FIN_MS);

    expect(orden).toEqual({ fin: 'confirmada', ms: 1_800 });
    expect(banco.falso.solapamientos).toBe(1); // el reintento sí recibió BUSY
    expect(banco.falso.celda).toBe(9);
    expect(envios(banco.falso)).toHaveLength(2);
  });

  it('B4: ack del reintento a 1,6 s; un ack posterior del primero no hace nada', async () => {
    const banco = await conectado();
    const orden = await pedir(banco);
    await hasta(1_600);
    await responder(banco, 1, 'ack');
    expect(orden).toEqual({ fin: 'confirmada', ms: 1_600 });

    await comprobarQueNoAfectanALaSiguiente(banco, [0]);
  });

  it.each([
    ['el primero', 0],
    ['el reintento', 1],
  ] as const)('B10: ack de %s a 2,999 s', async (_caso, envio) => {
    const banco = await conectado();
    const orden = await pedir(banco);

    await hasta(2_999);
    await responder(banco, envio, 'ack');

    expect(orden).toEqual({ fin: 'confirmada', ms: 2_999 });
    await hasta(FIN_MS);
    expect(envios(banco.falso)).toHaveLength(2);
  });
});

describe('BUSY', () => {
  it('B5: del primero a 0,1 s no falla ni adelanta el reintento, y este confirma', async () => {
    const banco = await conectado();
    const orden = await pedir(banco);
    await hasta(100);
    await responder(banco, 0, 'BUSY');

    await hasta(1_499);
    expect(orden.fin).toBe('pendiente');
    expect(envios(banco.falso)).toHaveLength(1);
    await hasta(1_500);
    expect(envios(banco.falso)).toHaveLength(2);
    await hasta(1_600);
    await responder(banco, 1, 'ack');

    expect(orden).toEqual({ fin: 'confirmada', ms: 1_600 });
    await hasta(FIN_MS);
    expect(envios(banco.falso)).toHaveLength(2);
  });

  it('B6: del primero a 1,6 s, con los dos enviados, sigue esperando el reintento', async () => {
    const banco = await conectado();
    const orden = await pedir(banco);
    await hasta(1_600);
    await responder(banco, 0, 'BUSY');
    expect(orden.fin).toBe('pendiente');

    await hasta(1_900);
    await responder(banco, 1, 'ack');

    expect(orden).toEqual({ fin: 'confirmada', ms: 1_900 });
  });

  it('B7: de los dos, falla al recibir el segundo y sin otro envío', async () => {
    const banco = await conectado();
    const orden = await pedir(banco);
    await hasta(100);
    await responder(banco, 0, 'BUSY');
    await hasta(1_600);
    await responder(banco, 1, 'BUSY');

    expect(mensaje(orden.fin)).toBe(OCUPADO);
    expect(orden.ms).toBe(1_600);
    await hasta(FIN_MS);
    expect(envios(banco.falso)).toHaveLength(2);
    expect(banco.dispositivo.estado).toBe('listo');
  });

  it.each([
    ['el primero y luego el reintento', 0, 1],
    ['el reintento y luego el primero', 1, 0],
  ] as const)('B7: con los dos enviados, %s', async (_caso, uno, otro) => {
    const banco = await conectado();
    const orden = await pedir(banco);
    await hasta(1_600);
    await responder(banco, uno, 'BUSY');
    expect(orden.fin).toBe('pendiente');
    await hasta(1_700);
    await responder(banco, otro, 'BUSY');

    expect(mensaje(orden.fin)).toBe(OCUPADO);
    expect(orden.ms).toBe(1_700);
  });
});

describe('falla de escritura en el puerto', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });
  /** Solo la próxima escritura falla. */
  const fallarEscritura = () =>
    vi
      .spyOn(WritableStreamDefaultWriter.prototype, 'write')
      .mockRejectedValueOnce(new Error('puerto roto'));

  it('del primer envío: la orden falla enseguida y no se reintenta', async () => {
    const banco = await conectado();
    fallarEscritura();
    const orden = await pedir(banco);

    expect(orden.fin).toBeInstanceOf(Error);
    expect(orden.ms).toBe(0);
    await hasta(FIN_MS);
    expect(envios(banco.falso)).toEqual([]);
  });

  it('del reintento: la orden falla enseguida y no espera el resto de la ventana', async () => {
    const banco = await conectado();
    const orden = await pedir(banco);
    await hasta(1_499);
    fallarEscritura();
    await hasta(1_500);

    expect(orden.fin).toBeInstanceOf(Error);
    expect(orden.ms).toBe(1_500);
  });
});

describe('otros errores del firmware', () => {
  it('B8: SERVO_TIMEOUT a 0,5 s falla enseguida y no reintenta', async () => {
    const banco = await conectado();
    const orden = await pedir(banco);
    await hasta(500);
    await responder(banco, 0, 'SERVO_TIMEOUT');

    expect(mensaje(orden.fin)).toBe('Los servos no llegaron a su posición a tiempo.');
    expect(orden.ms).toBe(500);
    await hasta(FIN_MS);
    expect(envios(banco.falso)).toHaveLength(1);
  });

  it.each([
    ['el primero', 0],
    ['el reintento', 1],
  ] as const)('B9: SERVO_TIMEOUT de %s a 1,6 s cierra los dos', async (_caso, envio) => {
    const banco = await conectado();
    const orden = await pedir(banco);
    await hasta(1_600);
    await responder(banco, envio, 'SERVO_TIMEOUT');
    expect(mensaje(orden.fin)).toBe('Los servos no llegaron a su posición a tiempo.');

    await comprobarQueNoAfectanALaSiguiente(banco, [envio === 0 ? 1 : 0]);
  });
});

describe('ventana de 3 s', () => {
  it('B11: sin respuesta falla a los 3 s, y un ack a 3,001 s se ignora', async () => {
    const banco = await conectado();
    const orden = await pedir(banco);
    await hasta(2_999);
    expect(orden.fin).toBe('pendiente');

    await hasta(3_001);
    expect(mensaje(orden.fin)).toMatch(SIN_CONFIRMAR);
    expect(orden.ms).toBe(3_000);
    expect(envios(banco.falso)).toHaveLength(2);
    expect(banco.dispositivo.estado).toBe('listo');
    await comprobarQueNoAfectanALaSiguiente(banco, [0, 1]);
  });

  it('B12: la orden en cola no sale hasta que se cierra la ventana', async () => {
    const banco = await conectado();
    const primera = await pedir(banco);
    void banco.dispositivo.mostrarCelda(3).catch(() => undefined);

    await hasta(2_999);
    expect(envios(banco.falso).map((m) => (m.t === 'cell' ? m.m : null))).toEqual([9, 9]);
    await hasta(3_001);

    expect(mensaje(primera.fin)).toMatch(SIN_CONFIRMAR);
    expect(envios(banco.falso).at(-1)).toMatchObject({ t: 'cell', m: 3 });
  });
});

describe('B13: interrupción con la ventana abierta', () => {
  it.each([
    ['boot', 500, 1],
    ['boot', 1_600, 2],
    ['cable', 500, 1],
    ['cable', 1_600, 2],
  ] as const)('%s a %i ms: se cancela y no se reenvía', async (que, ms, enviados) => {
    const banco = await conectado();
    const orden = await pedir(banco);
    await hasta(ms);

    if (que === 'boot') banco.falso.reiniciar();
    else banco.falso.desconectarCable();
    await avanzar(0);

    expect(orden.fin).toBeInstanceOf(ErrorConexionCerrada);
    expect(orden.ms).toBe(ms);
    await hasta(FIN_MS);
    expect(envios(banco.falso)).toHaveLength(enviados);
    expect(banco.dispositivo.estado).toBe(que === 'boot' ? 'listo' : 'desconectado');
  });

  it.each(['boot', 'cable'] as const)(
    '%s después de un BUSY y antes del reintento: se cancela enseguida',
    async (que) => {
      const banco = await conectado();
      const orden = await pedir(banco);
      await hasta(100);
      await responder(banco, 0, 'BUSY'); // no queda ningún id pendiente
      await hasta(500);

      if (que === 'boot') banco.falso.reiniciar();
      else banco.falso.desconectarCable();
      await avanzar(0);

      expect(orden.fin).toBeInstanceOf(ErrorConexionCerrada);
      expect(orden.ms).toBe(500);
      await hasta(FIN_MS);
      expect(envios(banco.falso)).toHaveLength(1);
    },
  );
});

describe('B14: clear sigue las mismas reglas', () => {
  const bajar = (d: DispositivoWebSerial) => d.limpiar();

  it('BUSY del reintento y ack del primero a 1,8 s: confirma', async () => {
    const banco = await conectado();
    const orden = await pedir(banco, bajar);
    await hasta(1_510);
    await responder(banco, 1, 'BUSY');
    await hasta(1_800);
    await responder(banco, 0, 'ack');

    expect(orden).toEqual({ fin: 'confirmada', ms: 1_800 });
    expect(envios(banco.falso).map((m) => m.t)).toEqual(['clear', 'clear']);
  });

  it('sin respuesta falla a los 3 s con dos envíos', async () => {
    const banco = await conectado();
    const orden = await pedir(banco, bajar);
    await hasta(FIN_MS);

    expect(mensaje(orden.fin)).toMatch(SIN_CONFIRMAR);
    expect(orden.ms).toBe(3_000);
    expect(envios(banco.falso)).toHaveLength(2);
  });
});

describe('reconexión y reinicio', () => {
  it('B15: un ack de la conexión anterior no confirma la orden de otra instancia', async () => {
    const banco = await conectado();
    await pedir(banco);
    await banco.dispositivo.desconectar();
    const viejo = envios(banco.falso)[0]!.id;

    // La app crea un adaptador nuevo en cada conexión, sobre el mismo puerto.
    const otro = { ...banco, dispositivo: new DispositivoWebSerial(banco.puerto) };
    await conectar(otro.dispositivo);
    const orden = await pedir(otro, (d) => d.mostrarCelda(3));
    banco.falso.emitir({ t: 'ack', id: viejo, ms: 5 });
    await avanzar(0);
    expect(orden.fin).toBe('pendiente');

    await responder(otro, 1, 'ack'); // el segundo `cell` que recibió el firmware es el nuevo
    expect(orden.fin).toBe('confirmada');
  });

  it('B16: el firmware de referencia cancela el movimiento y baja la celda al reiniciarse', async () => {
    const banco = await conectado({ responderAck: true, retardoAckMs: 100 });
    await pedir(banco, (d) => d.mostrarCelda(63));
    await hasta(200);
    expect(banco.falso.celda).toBe(63);
    const emitir = vi.spyOn(banco.falso, 'emitir');

    await pedir(banco);
    await hasta(50);
    banco.falso.reiniciar();
    await hasta(FIN_MS);

    expect(banco.falso.celda).toBe(0);
    expect(emitir.mock.calls.filter(([m]) => m.t === 'ack')).toEqual([]);
  });
});
