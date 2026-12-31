// La función que cierra la práctica al salir o al entrar otra persona: casos 197 a 202, 221 y 225. Aquí se
// llama directamente; con la sesión y las pantallas se prueba en `salir.test.tsx`.
import { StrictMode, useEffect, useState } from 'react';
import { act, cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { PuertoSerie } from '@braille/device';
import { Narrador, type Escrito } from '../src/narracion/narrador';
import type { ModoNarracion } from '../src/narracion/preferencia';
import { VozDelNavegador } from '../src/narracion/voz';
import {
  ControlDePractica,
  ESPERA_DE_BAJADA_MS,
  ESPERA_DEL_CIERRE_MS,
} from '../src/practica/ControlDePractica';
import { Practica } from '../src/practica/Practica';
import { Sonidos } from '../src/sonido/sonidos';
import {
  CIERRE_MS,
  NOMBRE_BOTON_CONECTAR,
  adelantar,
  completarLectura,
  conectarDispositivo,
  puertoFalso,
  registrarCadaAnuncio,
  simularSerial,
  usarRelojSimulado,
} from './ayudas';
import { cambiarOpciones, ordenes, pasar, pulsar } from './ayudas-escritura';
import { PRESENTAR, SIGUIENTE, boton } from './ayudas-modulo';
import { instalarAudio, type AudioFalso } from './audio-falso';
import { SintesisFalsa, instalarSintesis } from './sintesis-falsa';

vi.setConfig({ testTimeout: 30_000 });
usarRelojSimulado();

const SALIDA = 'Se cerró la sesión.';

let audio: AudioFalso;
beforeEach(() => {
  audio = instalarAudio();
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

let control: ControlDePractica;
/** Hace lo que hará la salida: cierra, quita la práctica y lo dice. */
let salir: () => void;
let entrar: () => void;

/** Lo mínimo que rodea a la práctica: el narrador vive por encima, como en el sitio. */
function Sitio({ modo }: { modo: ModoNarracion }) {
  const [escrito, setEscrito] = useState<Escrito>({ region: '', texto: '' });
  const [narrador] = useState(() => new Narrador(new VozDelNavegador(), setEscrito, modo));
  const [sonidos] = useState(() => {
    const nuevos = new Sonidos();
    nuevos.preparar();
    return nuevos;
  });
  const [numero, setNumero] = useState<number | null>(1);
  useEffect(() => {
    salir = () => {
      control.cerrar();
      setNumero(null);
      narrador.narrar(SALIDA, { prioridad: 'resultado' });
    };
    entrar = () => setNumero(2);
  }, [narrador]);
  return (
    <>
      <div role="status">{escrito.region}</div>
      {modo === 'voz' && <p>{escrito.texto}</p>}
      {numero !== null && (
        <Practica
          key={numero}
          control={control}
          permitirSimulador={false}
          permitirModuloCero={false}
          narrador={narrador}
          sonidos={sonidos}
          modoNarracion={modo}
          onElegirNarracion={() => Promise.resolve()}
        />
      )}
    </>
  );
}

function abrirSitio({
  modo = 'lector' as ModoNarracion,
  estricto = false,
  pedirPuerto = undefined as (() => Promise<PuertoSerie>) | undefined,
  firmware = {} as Parameters<typeof puertoFalso>[0],
} = {}) {
  control = new ControlDePractica();
  const usuario = userEvent.setup();
  const { falso, puerto, abrir } = puertoFalso(firmware);
  const cerrarPuerto = vi.spyOn(puerto, 'close');
  simularSerial(pedirPuerto ?? (() => Promise.resolve(puerto)), [puerto]);
  render(estricto ? <StrictMode children={<Sitio modo={modo} />} /> : <Sitio modo={modo} />);
  const anuncios = registrarCadaAnuncio(screen.getByRole('status'));
  return { usuario, falso, puerto, abrir, cerrarPuerto, anuncios };
}

/** Con el dispositivo listo. */
async function conectada(opciones: Parameters<typeof abrirSitio>[0] = {}) {
  const todo = abrirSitio(opciones);
  await conectarDispositivo(todo.usuario);
  return todo;
}
/** Con la escritura abierta y la letra j levantada, la última que se presentó. */
async function escribiendo(opciones: Parameters<typeof abrirSitio>[0] = {}) {
  const todo = await conectada(opciones);
  await completarLectura(todo.usuario);
  await adelantar(100);
  todo.falso.recibidos.length = 0;
  return todo;
}
async function alSalir(anuncios: string[]) {
  anuncios.length = 0;
  await act(async () => salir());
  await adelantar(0);
}

describe('199: la celda queda abajo', () => {
  it('con una letra levantada, la baja y cierra cuando confirma', async () => {
    const { falso, cerrarPuerto, anuncios } = await escribiendo();
    cambiarOpciones(falso, { retardoAckMs: 400 });
    expect(falso.celda).not.toBe(0);

    await alSalir(anuncios);
    await adelantar(300);
    expect(ordenes(falso)).toEqual([0]);
    expect(cerrarPuerto).not.toHaveBeenCalled();
    await adelantar(200);
    expect(falso.celda).toBe(0);
    expect(cerrarPuerto).toHaveBeenCalledTimes(1);
    await pasar(3_000);
    expect(anuncios).toEqual([SALIDA]);
  });

  it('si no confirma, cierra a los 1,5 s y no lo dice', async () => {
    const { falso, cerrarPuerto, anuncios } = await escribiendo();
    cambiarOpciones(falso, { responderAck: false });

    await alSalir(anuncios);
    expect(ESPERA_DE_BAJADA_MS).toBe(1_500);
    await adelantar(1_450);
    expect(cerrarPuerto).not.toHaveBeenCalled();
    await adelantar(100);
    expect(cerrarPuerto).toHaveBeenCalledTimes(1);
    expect(ordenes(falso)).toEqual([0]); // sin reintento
    await pasar(3_000);
    expect(anuncios).toEqual([SALIDA]);
  });

  it('si ya está abajo, cierra de una vez y sin órdenes', async () => {
    const { falso, cerrarPuerto, anuncios } = await conectada();
    await alSalir(anuncios);
    expect(ordenes(falso)).toEqual([]);
    expect(cerrarPuerto).toHaveBeenCalledTimes(1);
  });
});

describe('200: la celda se mueve o hay órdenes en cola', () => {
  it('cierra de inmediato: no envía la orden en cola ni invita a tocar', async () => {
    const { usuario, falso, cerrarPuerto, anuncios } = await escribiendo();
    cambiarOpciones(falso, { retardoAckMs: 800 });
    await usuario.click(boton('Mostrar en la celda'));
    await adelantar(50);
    await usuario.click(boton(SIGUIENTE));
    await usuario.click(boton(PRESENTAR)); // espera su turno
    await adelantar(50);
    expect(ordenes(falso)).toHaveLength(1);

    await alSalir(anuncios);
    expect(cerrarPuerto).toHaveBeenCalledTimes(1);
    await pasar(3_000);
    expect(ordenes(falso)).toHaveLength(1);
    expect(anuncios).toEqual([SALIDA]);
  });
});

describe('201: se sale mientras se conecta', () => {
  it('con el saludo sin responder: cierra el puerto y no dice que falló', async () => {
    const { usuario, cerrarPuerto, anuncios } = abrirSitio({ firmware: { responderHello: false } });
    await usuario.click(boton(NOMBRE_BOTON_CONECTAR));
    await adelantar(500);
    expect(screen.getByText('conectando…')).toBeTruthy();

    await alSalir(anuncios);
    expect(cerrarPuerto).toHaveBeenCalled();
    await pasar(8_000);
    expect(anuncios).toEqual([SALIDA]);
  });

  it.each(['se elige un puerto', 'se cierra sin elegir'])(
    'con la lista de puertos abierta, si después %s, no pasa nada',
    async (caso) => {
      let elegir!: (p: PuertoSerie) => void;
      let cancelar!: (e: Error) => void;
      const { usuario, puerto, abrir, anuncios } = abrirSitio({
        pedirPuerto: () =>
          new Promise((si, no) => {
            elegir = si;
            cancelar = no;
          }),
      });
      await usuario.click(boton(NOMBRE_BOTON_CONECTAR));

      await alSalir(anuncios);
      if (caso === 'se elige un puerto') elegir(puerto);
      else cancelar(new DOMException('No port selected', 'NotFoundError'));
      await pasar(3_000);
      expect(abrir).not.toHaveBeenCalled();
      expect(anuncios).toEqual([SALIDA]);
    },
  );

  it('sin haber conectado, tampoco sale después el aviso inicial', async () => {
    const { anuncios } = abrirSitio();
    await adelantar(1_000);
    await alSalir(anuncios);
    await pasar(3_000);
    expect(anuncios).toEqual([SALIDA]);
  });
});

describe('202: con una letra a medias', () => {
  it.each(['lector', 'voz'] as const)('no se evalúa, ni suena, ni se dice: %s', async (modo) => {
    const sintesis = instalarSintesis(new SintesisFalsa());
    sintesis.terminaSola = true;
    const { falso, anuncios } = await escribiendo({ modo });
    await pulsar(falso, 1);
    await adelantar(CIERRE_MS - 200);
    const sonidos = [...audio.sonidos];
    expect(sonidos.length).toBeGreaterThan(0);
    sintesis.pedidas.length = 0;
    const numeros = sintesis.numeros.length;

    await alSalir(anuncios);
    await pulsar(falso, 2);
    await pasar(CIERRE_MS + 1_000);
    expect(audio.sonidos).toEqual(sonidos);
    expect(modo === 'voz' ? sintesis.pedidas : anuncios).toEqual([SALIDA]);
    expect(sintesis.numeros).toHaveLength(numeros);
  });

  it('entre el tono y el resultado: el tono ya empezó, pero el resultado no se dice', async () => {
    const { falso, anuncios } = await escribiendo();
    await pulsar(falso, 1);
    await adelantar(CIERRE_MS + 20);
    expect(audio.sonidos.at(-1)).toBe('acierto');
    const sonidos = [...audio.sonidos];

    await alSalir(anuncios);
    await pasar(3_000);
    expect(audio.sonidos).toEqual(sonidos);
    expect(anuncios).toEqual([SALIDA]);
  });

  it('tras un error, ni la letra correcta ni la invitación llegan después', async () => {
    const { falso, anuncios } = await escribiendo();
    cambiarOpciones(falso, { retardoAckMs: 600 });
    await pulsar(falso, 1, 2);
    await adelantar(CIERRE_MS + 100);
    expect(audio.sonidos.at(-1)).toBe('otra vez');

    await alSalir(anuncios);
    await pasar(4_000);
    expect(anuncios).toEqual([SALIDA]);
  });
});

describe('221: se retira el cable', () => {
  it('mientras se cierra: termina igual y no se anuncia la desconexión', async () => {
    const { falso, anuncios } = await escribiendo();
    cambiarOpciones(falso, { responderAck: false });
    await alSalir(anuncios);
    await adelantar(300);
    falso.desconectarCable();
    await adelantar(0);
    let cerrado = false;
    void control.cierre.then(() => (cerrado = true));
    await pasar(2_000);
    expect(cerrado).toBe(true);
    expect(anuncios).toEqual([SALIDA]);
  });

  it('justo antes: cierra lo que quede y no dice nada más', async () => {
    const { falso, anuncios } = await conectada();
    falso.desconectarCable();
    await alSalir(anuncios);
    await pasar(2_000);
    expect(anuncios.at(-1)).toBe(SALIDA);
    expect(anuncios.filter((a) => a.includes('desconectó'))).toHaveLength(0);
  });
});

describe('198: volver a conectar', () => {
  it('si se conecta otra vez mientras el puerto se cierra, espera y no dice que está ocupado', async () => {
    const { usuario, falso, abrir, cerrarPuerto, anuncios } = await escribiendo();
    cambiarOpciones(falso, { responderAck: false }); // tarda 1,5 s en cerrarse
    await alSalir(anuncios);
    await act(async () => entrar());
    await usuario.click(boton(NOMBRE_BOTON_CONECTAR));
    await adelantar(500);
    expect(abrir).toHaveBeenCalledTimes(1); // todavía el de antes
    await adelantar(1_100);
    expect(cerrarPuerto).toHaveBeenCalledTimes(1);
    await screen.findByText('listo');
    expect(abrir).toHaveBeenCalledTimes(2);
    await pasar(500);
    expect(anuncios.at(-1)).toMatch(/^Dispositivo listo\./);
    expect(cerrarPuerto).toHaveBeenCalledTimes(1);
  });

  it('si el puerto anterior nunca termina de cerrarse, conecta de todos modos y dice qué pasó', async () => {
    const { usuario, abrir, cerrarPuerto, anuncios } = await conectada();
    // Como el puerto real: mientras se cierra, `open` y otro `close` se rechazan.
    cerrarPuerto.mockImplementation(() =>
      Promise.reject(new DOMException('', 'InvalidStateError')),
    );
    cerrarPuerto.mockImplementationOnce(() => new Promise(() => undefined));
    await alSalir(anuncios);
    expect(cerrarPuerto).toHaveBeenCalledTimes(1);
    await act(async () => entrar());
    abrir.mockRejectedValue(new DOMException('The port is already open.', 'InvalidStateError'));
    await usuario.click(boton(NOMBRE_BOTON_CONECTAR));
    await adelantar(500);
    expect(abrir).toHaveBeenCalledTimes(1); // todavía lo espera
    await pasar(ESPERA_DEL_CIERRE_MS);
    expect(abrir).toHaveBeenCalledTimes(2);
    expect(anuncios.at(-1)).toMatch(/^No se pudo conectar: El puerto ya estaba abierto/);
  });
});

describe('225: con StrictMode', () => {
  it('el montaje doble no cierra nada, y al salir se cierra una sola vez', async () => {
    const { abrir, cerrarPuerto, anuncios } = await conectada({ estricto: true });
    await pasar(1_000);
    expect(abrir).toHaveBeenCalledTimes(1);
    expect(cerrarPuerto).not.toHaveBeenCalled();
    expect(anuncios.filter((a) => a.startsWith('Dispositivo listo.'))).toHaveLength(1);

    await alSalir(anuncios);
    await pasar(3_000);
    expect(cerrarPuerto).toHaveBeenCalledTimes(1);
    expect(anuncios).toEqual([SALIDA]);
  });
});

describe('hay avance que se perdería (209)', () => {
  it('no al comienzo ni con solo conectar; sí con una letra presentada', async () => {
    const { usuario } = await conectada();
    expect(control.hayAvance()).toBe(false);
    await usuario.click(boton(PRESENTAR));
    await pasar(300);
    expect(control.hayAvance()).toBe(true);
  });

  it('una práctica nueva no tiene avance, y sin práctica tampoco hay', async () => {
    const { usuario, anuncios } = await conectada();
    await usuario.click(boton(PRESENTAR));
    await pasar(300);
    await alSalir(anuncios);
    expect(control.hayAvance()).toBe(false);
    await act(async () => entrar());
    expect(control.hayAvance()).toBe(false);
  });
});

it('cerrar sin una práctica abierta no hace nada', async () => {
  const { anuncios } = abrirSitio();
  await alSalir(anuncios);
  expect(() => control.cerrar()).not.toThrow();
  await expect(control.cierre).resolves.toBeUndefined();
});
