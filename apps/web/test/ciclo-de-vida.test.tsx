// Montar, volver a dibujar y desmontar el sitio: cuántas veces escucha al dispositivo, cuándo conecta y qué
// queda después. Fijan lo que hacía `App.tsx` antes de dividirse en hooks: un efecto que se repite de más
// volvería a conectar sin que nadie lo pida.
import { StrictMode } from 'react';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DispositivoWebSerial, SimuladorDispositivo } from '@braille/device';
import { App } from '../src/App';
import { Narrador } from '../src/narracion/narrador';
import { VozDelNavegador } from '../src/narracion/voz';
import { ControlDePractica } from '../src/practica/ControlDePractica';
import { Practica } from '../src/practica/Practica';
import { Sonidos } from '../src/sonido/sonidos';
import {
  CIERRE_MS,
  MASCARAS_A_J,
  NOMBRE_BOTON_RECONECTAR,
  adelantar,
  completarLectura,
  conectarDispositivo,
  puertoFalso,
  registrarCadaAnuncio,
  simularSerial,
  usarRelojSimulado,
  type Usuario,
} from './ayudas';
import {
  cambiarOpciones,
  dictar,
  elegirTiempo,
  enviarVirtual,
  escribiendo,
  escribiendoConVoz,
  ordenes,
  pasar,
  pulsar,
} from './ayudas-escritura';
import {
  PRESENTAR,
  SIGUIENTE,
  boton,
  cerrarLetra,
  escribir,
  escritura,
  montar,
} from './ayudas-modulo';
import { instalarAudio, type AudioFalso } from './audio-falso';
import { instalarSintesis } from './sintesis-falsa';

vi.setConfig({ testTimeout: 30_000 });
usarRelojSimulado();

const AVISOS = [
  'onEstado',
  'onAcorde',
  'onAcordeEnCurso',
  'onInterrupcion',
  'onBotonesSinSoltar',
  'onTecla',
] as const;
type Aviso = (typeof AVISOS)[number];

/** Cuenta, para cada aviso del dispositivo, cuántas veces se pidió y cuántas siguen activas. */
function contarSuscripciones(
  dispositivo: typeof DispositivoWebSerial | typeof SimuladorDispositivo = DispositivoWebSerial,
) {
  const hechas = Object.fromEntries(AVISOS.map((a) => [a, 0])) as Record<Aviso, number>;
  const activas = { ...hechas };
  const clase = dispositivo.prototype as unknown as Record<Aviso, (oyente: unknown) => () => void>;
  for (const aviso of AVISOS) {
    const original = clase[aviso];
    vi.spyOn(clase, aviso).mockImplementation(function (this: unknown, oyente) {
      hechas[aviso] += 1;
      activas[aviso] += 1;
      const cancelar = original.call(this, oyente);
      return () => {
        activas[aviso] -= 1;
        cancelar();
      };
    });
  }
  return { hechas, activas };
}
const cadaUna = (veces: number) => Object.fromEntries(AVISOS.map((a) => [a, veces]));

let audio: AudioFalso;
beforeEach(() => {
  audio = instalarAudio();
});
afterEach(() => {
  cleanup();
  localStorage.clear();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

/** Cambia todo lo que hay en «Ajustes», y deja el lector de pantalla como modo. */
async function cambiarAjustes(usuario: Usuario) {
  await usuario.click(boton(/^Directa/));
  await usuario.click(boton(/^Pizarra/));
  await elegirTiempo(usuario, 5);
  await elegirTiempo(usuario, 3);
  await usuario.click(screen.getByRole('checkbox', { name: 'Reproducir clics y tonos' }));
  await usuario.click(screen.getByRole('checkbox', { name: 'Decir el número de cada punto' }));
  await usuario.click(boton('Usar la voz del sitio'));
  await adelantar(100);
  await usuario.click(boton('Usar mi lector de pantalla'));
  await adelantar(100);
}

describe('la suscripción al dispositivo', () => {
  it('no se repite al practicar, al cambiar ajustes ni al pasar de módulo', async () => {
    instalarSintesis();
    const cuenta = contarSuscripciones();
    const conectar = vi.spyOn(DispositivoWebSerial.prototype, 'conectar');
    const { usuario, falso } = await escribiendo();
    await escribir(falso, MASCARAS_A_J); // aprueba el módulo 1

    await cambiarAjustes(usuario);
    await usuario.click(boton(PRESENTAR));
    await adelantar(300);
    await usuario.click(boton(SIGUIENTE));
    await dictar(usuario, 'c');
    await pulsar(falso, 1);
    await cerrarLetra();
    await enviarVirtual(usuario, 1, 4);
    await adelantar(500);
    await usuario.click(boton(/^Módulo 1/));
    await usuario.click(boton(/^Módulo 3/)); // cerrado
    await usuario.click(boton(/^Módulo 2/));
    await adelantar(100);

    expect(screen.getByRole('status').textContent).toMatch(/^Módulo 2, Serie 2/);
    expect(conectar).toHaveBeenCalledTimes(1);
    expect(cuenta.hechas).toEqual(cadaUna(1));
    expect(cuenta.activas).toEqual(cadaUna(1));
  });

  it('tras retirar el cable, nada vuelve a conectar hasta activar «Reconectar»', async () => {
    instalarSintesis();
    const cuenta = contarSuscripciones();
    const usuario = userEvent.setup();
    const { falso, puerto, abrir } = puertoFalso();
    simularSerial(() => Promise.resolve(puerto), [puerto]);
    render(<App permitirSimulador={false} />);
    await conectarDispositivo(usuario);
    falso.desconectarCable();
    await adelantar(200);
    expect(document.activeElement).toBe(boton(NOMBRE_BOTON_RECONECTAR));

    await cambiarAjustes(usuario);
    await adelantar(3_000);

    expect(abrir).toHaveBeenCalledTimes(1);
    expect(cuenta.hechas).toEqual(cadaUna(1));
    expect(screen.getByText('desconectado')).toBeTruthy();

    await usuario.click(boton(NOMBRE_BOTON_RECONECTAR));
    await screen.findByText('listo');
    expect(abrir).toHaveBeenCalledTimes(2);
    expect(cuenta.activas).toEqual(cadaUna(1));
  });

  it('un ajuste durante un reinicio no hace olvidar el aviso de que volvió', async () => {
    const { usuario, falso, anuncios } = await escribiendo();
    cambiarOpciones(falso, { responderHello: false });
    falso.reiniciar();
    await adelantar(100);
    expect(screen.getByText('conectando…')).toBeTruthy();

    await usuario.click(boton(/^Directa/));
    await adelantar(200);
    cambiarOpciones(falso, { responderHello: true });
    await pasar(1_500);

    expect(anuncios.filter((a) => a.startsWith('Dispositivo listo.'))).toHaveLength(1);
  });
});

describe('al desmontar', () => {
  it('con una letra a medias no suena, no se narra ni se mueve nada, y nadie escucha', async () => {
    const cuenta = contarSuscripciones();
    const { falso, sintesis } = await escribiendoConVoz();
    await pulsar(falso, 1, 2);
    await adelantar(300);
    const antes = { sonidos: audio.sonidos, dichas: [...sintesis.dichas], ordenes: ordenes(falso) };
    const numeros = [...sintesis.numeros];
    expect(antes.sonidos.length).toBeGreaterThan(0);

    cleanup();
    await adelantar(CIERRE_MS + 1_000);
    await pulsar(falso, 3);
    await adelantar(CIERRE_MS + 1_000);

    expect(audio.sonidos).toEqual(antes.sonidos);
    expect(sintesis.dichas).toEqual(antes.dichas);
    expect(sintesis.numeros).toEqual(numeros);
    expect(ordenes(falso)).toEqual(antes.ordenes);
    expect(cuenta.activas).toEqual(cadaUna(0));
  });

  it.each([
    ['sin dispositivo', 'voz'],
    ['la pregunta de la primera visita', null],
  ])('antes de 1,5 s no sale el aviso inicial: %s', async (_caso, modo) => {
    if (modo === null) localStorage.clear();
    else localStorage.setItem('braille.narracion', modo);
    const sintesis = instalarSintesis();
    // Desmontada, la región ya no cambia: lo que quedó pendiente solo se ve en lo que se manda a narrar.
    const narrar = vi.spyOn(Narrador.prototype, 'narrar');
    render(<App permitirSimulador={false} />);
    await adelantar(1_000);

    cleanup();
    await adelantar(2_000);

    expect(sintesis.pedidas).toEqual([]);
    expect(narrar).not.toHaveBeenCalled();
  });

  // El narrador vive por encima de la práctica. Aquí se quita sin cerrarla: nadie calló lo que esperaba.
  it('la instrucción del módulo 0 que no alcanzó a salir no se dice con la práctica ya fuera', async () => {
    const usuario = userEvent.setup();
    const { puerto } = puertoFalso();
    simularSerial(() => Promise.resolve(puerto), [puerto]);
    const region = document.body.appendChild(document.createElement('div'));
    const escritos: string[] = [];
    const narrador = new Narrador(
      new VozDelNavegador(),
      (escrito) => {
        region.textContent = escrito.region;
        escritos.push(escrito.region);
      },
      'lector',
    );
    const { unmount } = render(
      <Practica
        control={new ControlDePractica()}
        permitirSimulador={false}
        permitirModuloCero
        narrador={narrador}
        sonidos={new Sonidos()}
        modoNarracion="lector"
        onElegirNarracion={() => Promise.resolve()}
      />,
    );
    await conectarDispositivo(usuario);
    await adelantar(1_000);
    escritos.length = 0;
    fireEvent.click(boton(/^Módulo 0/));

    unmount();
    narrador.narrar('Otro mensaje.', { prioridad: 'resultado' });
    await adelantar(2_000);

    region.remove();
    expect(escritos.filter((texto) => texto !== '')).toEqual(['Otro mensaje.']);
  });
});

describe('con StrictMode, como en `main.tsx`', () => {
  it('escucha una sola vez, abre el puerto una vez y avisa una vez', async () => {
    const cuenta = contarSuscripciones();
    const simulador = contarSuscripciones(SimuladorDispositivo);
    const usuario = userEvent.setup();
    const { puerto, abrir } = puertoFalso();
    simularSerial(() => Promise.resolve(puerto), [puerto]);
    render(
      <StrictMode>
        <App permitirSimulador={false} />
      </StrictMode>,
    );
    const anuncios = registrarCadaAnuncio(screen.getByRole('status'));
    await pasar(2_000);
    expect(simulador.hechas).toEqual(cadaUna(2)); // el montaje doble
    expect(simulador.activas).toEqual(cadaUna(1));
    await conectarDispositivo(usuario);
    await pasar(500);

    expect(anuncios.map((a) => a.split('.')[0])).toEqual([
      'No hay un dispositivo conectado',
      'Dispositivo listo',
    ]);
    expect(abrir).toHaveBeenCalledTimes(1);
    expect(cuenta.activas).toEqual(cadaUna(1));
    expect(simulador.activas).toEqual(cadaUna(0));

    cleanup();
    expect(cuenta.activas).toEqual(cadaUna(0));
  });
});

describe('al desconectar y volver', () => {
  it('se reinicia el signo de «Lectura» y se conservan la última letra y los puntos virtuales', async () => {
    const { usuario, falso } = await montar({}, true);
    await completarLectura(usuario);
    const signos = () => screen.getByRole<HTMLSelectElement>('combobox', { name: 'Signo' });
    const virtual = () =>
      within(screen.getByRole('region', { name: 'Celda virtual' }))
        .getAllByRole('button', { pressed: true })
        .map((b) => b.textContent);
    const inicial = signos().value;
    await enviarVirtual(usuario, 1);
    await adelantar(500);
    await usuario.selectOptions(signos(), 'm');
    await usuario.click(
      within(screen.getByRole('region', { name: 'Celda virtual' })).getByRole('button', {
        name: '5',
      }),
    );
    expect(virtual()).toEqual(['5']);

    falso.desconectarCable();
    await adelantar(200);
    expect(screen.queryByRole('region', { name: 'Escritura' })).toBeNull();
    await usuario.click(boton(NOMBRE_BOTON_RECONECTAR));
    await screen.findByRole('application');
    await adelantar(500);

    expect(signos().value).toBe(inicial);
    expect(virtual()).toEqual(['5']);
    await usuario.click(escritura().getByRole('button', { name: '5' }));
    expect(screen.getByText(/^Últim[ao]/).textContent).toMatch(/punto 1/);
  });
});
