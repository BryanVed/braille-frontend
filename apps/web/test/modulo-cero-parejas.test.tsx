// RF-44: dos interrupciones seguidas al buscar el punto, y los cruces que dependen de un tiempo exacto. Cada una por
// separado está en `tabla-buscar.ts`. Los números son los de los casos aprobados de F8 (sitio).
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../src/App';
import { instalarAudio } from './audio-falso';
import {
  ESPERA,
  NOMBRE_BOTON_RECONECTAR,
  registrarCadaAnuncio,
  simularSerial,
  usarRelojSimulado,
  type Usuario,
} from './ayudas';
import {
  cambiarOpciones,
  confirmar,
  fallar,
  ordenes,
  pasar,
  presionar,
  pulsar,
  soltar,
  tecla,
} from './ayudas-escritura';
import * as t from './ayudas-cajetin';
import {
  acertar,
  enElCajetin,
  enElPrimerPunto,
  enElPrimerPuntoConVoz,
  fallarHastaLaOferta,
  loQueTardaEnLeerse,
  seDijo,
  t11,
  t17,
  t42,
  usar,
  usarEnseguida,
} from './ayudas-cajetin';
import { boton } from './ayudas-modulo';
import { SintesisFalsa, instalarSintesis } from './sintesis-falsa';

usarRelojSimulado();
vi.setConfig({ testTimeout: 30_000 });
beforeEach(() => void t.conElOrdenFijo());
afterEach(() => {
  cleanup();
  localStorage.clear();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

type Falso = Awaited<ReturnType<typeof enElPrimerPunto>>['falso'];

const PUNTO_2 = 0b000010;
const PUNTO_3 = 0b000100;
const LISTO = 'Dispositivo listo.';
const SIN_CONFIRMAR = { responderAck: false };
const LEER_T11 = loQueTardaEnLeerse(t11(2));
const SIN_INVITAR = 'Marcó el punto cinco. No es ese.';
const AL_LECTOR = /El sitio le hablará por su lector de pantalla/;

async function reconectar(usuario: Usuario, falso: Falso) {
  falso.desconectarCable();
  await pasar(1_200);
  await usuario.click(boton(NOMBRE_BOTON_RECONECTAR));
  await pasar(1_500);
}

/** Acertó el punto 2, y T11 se acaba de publicar. */
async function enElAcierto(falso: Falso, anuncios: readonly string[]) {
  await pulsar(falso, 2);
  await vi.waitFor(() => expect(anuncios.at(-1)).toBe(t11(2)), { ...ESPERA, interval: 5 });
}

describe('RF-44, caso 351: nunca quedan dos esperas de lectura, ni ninguna', () => {
  it('422: Menú y seguir antes de que venza la espera vieja: manda la nueva', async () => {
    const { falso, anuncios } = await enElPrimerPunto();
    await enElAcierto(falso, anuncios);
    await pasar(LEER_T11 - 1_500);
    usarEnseguida(boton('Menú'));
    await pasar(300);
    usarEnseguida(boton('Confirmar'));
    await pasar(300);
    expect(anuncios).toEqual([t11(2), t.T31, t11(2)]);
    await pasar(LEER_T11 - 1_000); // la vieja ya habría vencido
    expect(ordenes(falso)).toEqual([]);
    await pasar(2_000);
    expect(ordenes(falso)).toEqual([PUNTO_3]);
    expect(anuncios.slice(3)).toEqual([t.T12]);
  });

  it('412 y 422: Repetir y, antes de que salga, Menú y seguir: una sola orden, tras el último aviso', async () => {
    const { falso, anuncios, audio } = await enElPrimerPunto();
    await enElAcierto(falso, anuncios);
    await pasar(1_000);
    usarEnseguida(boton('Repetir'));
    usarEnseguida(boton('Menú'));
    await pasar(300);
    usarEnseguida(boton('Confirmar'));
    await pasar(LEER_T11 - 500);
    expect(ordenes(falso)).toEqual([]);
    await pasar(2_500);
    expect(anuncios).toEqual([t11(2), t.T31, t11(2), t.T12]);
    expect(ordenes(falso)).toEqual([PUNTO_3]);
    expect(audio.sonidos).toEqual(['clic', 'acierto']);
  });

  it('393 y 412: cambiar de modo y después Repetir', async () => {
    const { usuario, falso, sintesis, anuncios } = await enElPrimerPuntoConVoz();
    await pulsar(falso, 2);
    await pasar(400);
    expect(sintesis.sonando).toBe(t11(2));
    usarEnseguida(boton('Usar mi lector de pantalla'));
    await pasar(1_000);
    await usar(usuario, 'Repetir');
    await pasar(LEER_T11 - 1_000);
    expect(ordenes(falso)).toEqual([]);
    await pasar(3_000);
    expect(ordenes(falso)).toEqual([PUNTO_3]);
    expect(anuncios.at(-1)).toBe(t.T12);
  });

  it('352 y 393: falla la voz y se cambia al lector: rige el tiempo del aviso en el lector', async () => {
    const { falso, sintesis, anuncios } = await enElPrimerPuntoConVoz();
    await pulsar(falso, 2);
    await pasar(400);
    sintesis.fallar();
    await pasar(2_000);
    usarEnseguida(boton('Usar mi lector de pantalla'));
    await pasar(LEER_T11 - 500);
    expect(ordenes(falso)).toEqual([]);
    await pasar(3_000);
    expect(ordenes(falso)).toEqual([PUNTO_3]);
    expect(anuncios.join(' ')).toMatch(AL_LECTOR);
    expect(anuncios.at(-1)).toBe(t.T12);
  });

  it('352: falla la voz y se cambia un ajuste: la espera no termina antes ni se pierde', async () => {
    const { falso, sintesis } = await enElPrimerPuntoConVoz();
    await pulsar(falso, 2);
    await pasar(400);
    sintesis.fallar();
    await pasar(1_000);
    fireEvent.click(screen.getByRole('checkbox', { name: 'Decir el número de cada punto' }));
    await pasar(LEER_T11 - 1_500);
    expect(ordenes(falso)).toEqual([]);
    sintesis.terminaSola = true;
    sintesis.terminar();
    await pasar(LEER_T11);
    expect(ordenes(falso)).toEqual([PUNTO_3]);
    expect(sintesis.dichas.at(-1)).toBe(t.T12);
  });

  it('399: el cable en la espera y otra vez con la celda en camino: el acierto cuenta una vez', async () => {
    const { usuario, falso, anuncios } = await enElPrimerPunto();
    await enElAcierto(falso, anuncios);
    cambiarOpciones(falso, SIN_CONFIRMAR);
    await reconectar(usuario, falso);
    expect(ordenes(falso).at(-1)).toBe(PUNTO_3);
    cambiarOpciones(falso, { responderAck: true });
    await reconectar(usuario, falso);
    expect(ordenes(falso).at(-1)).toBe(PUNTO_3);
    expect(anuncios.at(-1)).toBe(t.T12);
    expect(anuncios.filter((frase) => frase === t11(2))).toHaveLength(1);
    expect(t.region()).not.toContain(t11(2));
  });

  it('317 y 405: otro módulo y volver antes de que baje la celda: solo la orden del regreso', async () => {
    const { falso, anuncios } = await enElPrimerPunto();
    await enElAcierto(falso, anuncios);
    cambiarOpciones(falso, SIN_CONFIRMAR);
    await pasar(500);
    fireEvent.click(boton(/^Módulo 1/));
    await pasar(100);
    fireEvent.click(boton(/^Módulo 0/));
    await pasar(300);
    expect(ordenes(falso)).toEqual([0]);
    await confirmar(falso);
    await pasar(100);
    await confirmar(falso);
    await pasar(LEER_T11 + 1_000);
    expect(ordenes(falso)).toEqual([0, PUNTO_3]);
    expect(anuncios.at(-1)).toBe(t.T12);
  });

  it('317: salir con Menú en T10a y volver lo dice otra vez, con su espera', async () => {
    const { usuario, falso, anuncios } = await enElCajetin('aviso de buscar');
    await usar(usuario, 'Menú', 'Siguiente', 'Confirmar');
    await usuario.click(boton(/^Módulo 0/));
    await pasar(300);
    expect(anuncios.slice(-2)).toEqual([t.T32, t.T10A]);
    expect(ordenes(falso)).not.toContain(PUNTO_2);
    await pasar(loQueTardaEnLeerse(t.T10A) + 500);
    expect(ordenes(falso).filter((orden) => orden === PUNTO_2)).toHaveLength(1);
    expect(anuncios.at(-1)).toBe(t.T10B);
  });

  it('338: falla la bajada en T10a y se pide Repetir: se avisa una vez', async () => {
    const { usuario, falso, anuncios } = await enElCajetin('punto 6');
    cambiarOpciones(falso, SIN_CONFIRMAR);
    await usar(usuario, 'Confirmar', 'Confirmar'); // la celda baja al explicar los botones, y tarda
    anuncios.length = 0;
    await usar(usuario, 'Confirmar');
    await fallar(falso);
    usarEnseguida(boton('Repetir'));
    const aviso = t.T10A_TRAS_LA_PRUEBA;
    await pasar(loQueTardaEnLeerse(aviso) + 300);
    expect(anuncios).toEqual([aviso, aviso, t.NO_BAJO]);
    expect(ordenes(falso)).toEqual([0]);
    await pasar(loQueTardaEnLeerse(t.NO_BAJO));
    await confirmar(falso);
    await pasar(1_000);
    expect(ordenes(falso)).toEqual([0, PUNTO_2]);
    expect(anuncios.slice(3)).toEqual([t.T10B]);
  });
});

describe('RF-44, casos 363, 424, 453 y 461: con la celda en camino', () => {
  /** El 1, que es el último, se dejó: la celda baja para volver a subirlo. */
  async function bajandoElMismo() {
    const todo = await enElPrimerPunto();
    for (const punto of [2, 3, 4, 5, 6]) await acertar(todo.falso, punto);
    await fallarHastaLaOferta(todo.falso);
    await usar(todo.usuario, 'Siguiente');
    cambiarOpciones(todo.falso, SIN_CONFIRMAR);
    await usar(todo.usuario, 'Confirmar');
    await pasar(loQueTardaEnLeerse(t17(1)) - 200);
    expect(ordenes(todo.falso).at(-1)).toBe(0);
    todo.anuncios.length = 0;
    const yaDadas = ordenes(todo.falso).length;
    return { ...todo, nuevas: () => ordenes(todo.falso).slice(yaDadas) };
  }

  it('363 y 453: un reinicio al bajar no cuenta; al levantar, insiste una vez más y después no', async () => {
    const { falso, anuncios, nuevas } = await bajandoElMismo();
    for (let vez = 1; vez <= 2; vez += 1) {
      falso.reiniciar();
      await pasar(600);
      expect(nuevas(), `reinicio ${vez}`).toEqual(Array(vez).fill(1));
    }
    falso.reiniciar();
    await pasar(1_500);
    expect(nuevas()).toEqual([1, 1]);
    expect(anuncios.at(-1)).toBe(t.NO_RESPONDIO);
  });

  it('363: el cable al bajar: baja otra vez, y después levanta', async () => {
    const { usuario, falso, anuncios, nuevas } = await bajandoElMismo();
    cambiarOpciones(falso, { responderAck: true });
    await reconectar(usuario, falso);
    expect(nuevas()).toEqual([0, 1]);
    expect(anuncios.slice(-2)).toEqual([LISTO, t.T15_UNO]);
  });

  it('363 y 424: Menú al bajar y falla la bajada: al seguir, levanta', async () => {
    const { usuario, falso, anuncios, nuevas } = await bajandoElMismo();
    usarEnseguida(boton('Menú'));
    await pasar(200);
    await fallar(falso);
    await pasar(500);
    expect(nuevas()).toEqual([]); // con la pregunta puesta no se levanta nada
    await usar(usuario, 'Confirmar');
    expect(nuevas()).toEqual([1]);
    await confirmar(falso);
    await pasar(500);
    expect(anuncios.at(-1)).toBe(t.T15_UNO);
  });

  it('424: Menú y seguir con la orden pendiente no manda otra; si ya se resolvió, sí', async () => {
    const { usuario, falso, anuncios } = await enElPrimerPunto();
    cambiarOpciones(falso, SIN_CONFIRMAR);
    for (const accion of ['Repetir', 'Menú', 'Confirmar'] as const) {
      usarEnseguida(boton(accion));
      await pasar(100);
    }
    expect(ordenes(falso)).toEqual([PUNTO_2]);
    await confirmar(falso);
    await pasar(500);
    expect(anuncios).toEqual([t.T31, t.T10B_CORTO]);

    falso.recibidos.length = 0;
    anuncios.length = 0;
    usarEnseguida(boton('Repetir'));
    usarEnseguida(boton('Menú'));
    await pasar(200);
    await confirmar(falso);
    await usar(usuario, 'Confirmar');
    expect(ordenes(falso)).toEqual([PUNTO_2, PUNTO_2]);
    expect(anuncios).toEqual([t.T31]); // todavía no se invita
    await confirmar(falso);
    await pasar(500);
    expect(anuncios).toEqual([t.T31, t.T10B_CORTO]);
  });

  it('461: falla con la oferta y después dos reinicios: la oferta sale con el aviso', async () => {
    const { usuario, falso, anuncios } = await enElPrimerPunto();
    await fallarHastaLaOferta(falso);
    cambiarOpciones(falso, SIN_CONFIRMAR);
    await usar(usuario, 'Siguiente', 'Menú', 'Confirmar');
    await fallar(falso);
    await pasar(500);
    for (let vez = 0; vez < 2; vez += 1) {
      falso.reiniciar();
      await pasar(800);
    }
    await pasar(1_000);
    expect(anuncios.at(-1)).toBe(`La celda no respondió. ${t.T16}`);
  });

  it.each(['Menú', 'el cable'])(
    '461: elige seguir, %s antes del `ack` y otra falla: la oferta no se pierde',
    async (que) => {
      const { usuario, falso, anuncios } = await enElPrimerPunto();
      await fallarHastaLaOferta(falso);
      cambiarOpciones(falso, SIN_CONFIRMAR);
      await usar(usuario, 'Menú', 'Confirmar');
      await fallar(falso);
      await pasar(500);
      await usar(usuario, 'Confirmar'); // seguir intentando
      if (que === 'Menú') await usar(usuario, 'Menú', 'Confirmar');
      else await reconectar(usuario, falso);
      await fallar(falso);
      await pasar(1_500);
      expect(anuncios.at(-1)).toBe(`La celda no respondió. ${t.T16}`);
    },
  );
});

describe('RF-44, casos 356, 389 y 462: un error que todavía no se publica', () => {
  it('463: un botón que se ignora no descarta la tecla que viene después', async () => {
    const { falso, anuncios } = await enElPrimerPunto();
    await pulsar(falso, 5);
    await pasar(150);
    await presionar(falso, 3);
    await pasar(500);
    tecla('keyDown', 'd');
    await pasar(50);
    tecla('keyUp', 'd');
    await soltar(falso, 3);
    await pasar(500);
    expect(anuncios).toEqual([t42(5), t11(2)]);
  });

  it('462: otra orientación y luego un botón: no cuenta hasta que se publique el resultado', async () => {
    const { falso, sintesis, audio } = await enElPrimerPuntoConVoz();
    await pulsar(falso, 5);
    usarEnseguida(boton('Directa, sin espejo'));
    await pasar(700);
    expect(sintesis.sonando).toBe('Listo.'); // la explicación, que el resultado espera
    falso.presionarPunto(2);
    falso.soltarPunto(2);
    await pasar(200);
    expect(audio.sonidos).toEqual(['clic', 'otra vez']);
    sintesis.terminaSola = true;
    sintesis.terminar();
    await pasar(800);
    expect(sintesis.dichas.at(-1)).toMatch(/vuelva a intentarlo\.$/);
    falso.presionarPunto(2);
    falso.soltarPunto(2);
    await pasar(500);
    expect(sintesis.dichas).toContain(t11(2));
    expect(audio.sonidos).toEqual(['clic', 'otra vez', 'clic', 'acierto']);
  });

  it.each(['Repetir', 'Siguiente', 'Confirmar'])(
    '356: %s, y cuando ya se dijo todo los botones cuentan otra vez',
    async (nombre) => {
      const { falso, anuncios, audio } = await enElPrimerPunto();
      await pulsar(falso, 5);
      usarEnseguida(boton(nombre));
      await pasar(1_500);
      expect(anuncios.join(' ')).toContain('Marcó el punto cinco. No es ese.');
      await pulsar(falso, 2);
      await pasar(500);
      expect(anuncios.at(-1)).toBe(t11(2));
      expect(audio.sonidos).toEqual(['clic', 'otra vez', 'clic', 'acierto']);
    },
  );

  it.each([
    ['baja', confirmar, t.T10B_CORTO],
    ['falla', fallar, t.NO_RESPONDIO],
  ] as const)(
    '356 y 408: la celda %s apenas se publica el resultado: no lo borra antes de que el lector lo tome',
    async (_, resolverla, sigue) => {
      const { falso, anuncios } = await enElPrimerPunto();
      cambiarOpciones(falso, SIN_CONFIRMAR);
      await pulsar(falso, 5);
      usarEnseguida(boton('Repetir'));
      await vi.waitFor(() => expect(anuncios).toEqual([SIN_INVITAR]), { ...ESPERA, interval: 5 });
      await resolverla(falso);
      await pasar(350);
      expect(t.region()).toBe(SIN_INVITAR);
      await pasar(400);
      expect(anuncios).toEqual([SIN_INVITAR, sigue]);
    },
  );

  it('365: Repetir y falla la celda: el resultado, y que no respondió', async () => {
    const { falso, anuncios } = await enElPrimerPunto();
    cambiarOpciones(falso, SIN_CONFIRMAR);
    await pulsar(falso, 5);
    usarEnseguida(boton('Repetir'));
    await pasar(300);
    await fallar(falso);
    await pasar(1_000);
    expect(anuncios.join(' ')).toBe(`${SIN_INVITAR} ${t.NO_RESPONDIO}`);
  });

  it('393: Repetir y otro modo: el resultado y la consigna, una vez cada uno y sin otro tono', async () => {
    const { falso, anuncios, audio } = await enElPrimerPunto();
    const sintesis = instalarSintesis(new SintesisFalsa());
    sintesis.terminaSola = true;
    cambiarOpciones(falso, SIN_CONFIRMAR);
    await pulsar(falso, 5);
    usarEnseguida(boton('Repetir'));
    usarEnseguida(boton('Usar la voz del sitio'));
    await pasar(600);
    await confirmar(falso);
    await pasar(1_000);
    expect(sintesis.dichas.slice(-2)).toEqual([SIN_INVITAR, t.T10B_CORTO]);
    expect(anuncios.join(' ')).not.toContain('Marcó');
    expect(audio.sonidos).toEqual(['clic', 'otra vez']);
  });

  it('P75: la vuelta final sin publicar, otra orientación y Menú: al seguir la dice completa', async () => {
    const { usuario, falso, anuncios } = await enElPrimerPunto();
    await pulsar(falso, 5);
    await pasar(900);
    for (const punto of [2, 3, 4, 5, 6]) await acertar(falso, punto);
    cambiarOpciones(falso, SIN_CONFIRMAR);
    await acertar(falso, 1);
    await confirmar(falso);
    usarEnseguida(boton('Directa, sin espejo'));
    usarEnseguida(boton('Menú'));
    await pasar(1_000);
    expect(anuncios.join(' ')).not.toContain(t.T15_UNO);
    cambiarOpciones(falso, { responderAck: true });
    await usar(usuario, 'Confirmar');
    await pasar(500);
    expect(anuncios.at(-1)).toBe(t.T15_UNO);
  });
});

describe('RF-44, casos 404, 428, 429 y 439: al buscar', () => {
  it('404: tras volver a conectar, un `chord` sin `press` cuenta si ya se invitó, y antes no', async () => {
    const { usuario, falso, anuncios } = await enElPrimerPunto({ reiniciarAlAbrir: false });
    cambiarOpciones(falso, SIN_CONFIRMAR);
    await reconectar(usuario, falso);
    falso.emitir({ t: 'chord', m: 0b010000 });
    await pasar(100);
    await confirmar(falso);
    await pasar(500);
    expect(anuncios.at(-1)).toBe(t.T10B_CORTO);
    await reconectar(usuario, falso);
    await confirmar(falso);
    await pasar(500);
    falso.emitir({ t: 'chord', m: 0b010000 });
    await pasar(500);
    expect(anuncios.at(-1)).toBe(t11(2));
  });

  it('428: el nombre de un botón espera a T11, y no alarga la espera', async () => {
    const { falso, sintesis } = await enElPrimerPuntoConVoz();
    cambiarOpciones(falso, SIN_CONFIRMAR);
    await pulsar(falso, 2);
    await pasar(400);
    act(() => boton('Repetir').focus());
    await pasar(200);
    expect(sintesis.sonando).toBe(t11(2));
    sintesis.terminar();
    await pasar(100);
    expect(ordenes(falso)).toEqual([PUNTO_3]);
    expect(sintesis.sonando).toMatch(/^Repetir/);
    await confirmar(falso);
    await pasar(100);
    expect(sintesis.sonando).toBe(t.T12);
  });

  it('429 y P75: el nombre corta la consigna, que no se retoma; Repetir dice la corta', async () => {
    const { falso, sintesis } = await enElPrimerPuntoConVoz();
    await pulsar(falso, 2);
    await pasar(400);
    sintesis.terminar();
    await pasar(100);
    expect(sintesis.sonando).toBe(t.T12);
    act(() => boton('Siguiente').focus());
    await pasar(100);
    expect(sintesis.sonando).toMatch(/^Siguiente/);
    sintesis.terminaSola = true;
    sintesis.terminar();
    await pasar(1_000);
    expect(sintesis.dichas.at(-1)).toMatch(/^Siguiente/);
    usarEnseguida(boton('Repetir'));
    await pasar(500);
    expect(sintesis.dichas.at(-1)).toBe(t.T10B_CORTO);
  });

  it('439: con la pregunta de Menú, un botón de puntos relee la opción y no es una respuesta', async () => {
    const { usuario, falso, anuncios, audio } = await enElPrimerPunto();
    await usar(usuario, 'Menú');
    await pasar(loQueTardaEnLeerse(t.T31));
    await pulsar(falso, 2);
    await pasar(300);
    expect(anuncios).toHaveLength(2);
    expect(anuncios[1]).toMatch(/Opción 1 de 2: seguir practicando/);
    expect(audio.sonidos).toEqual([]);
  });
});

describe('RF-44, caso 351: «Conectar dispositivo por USB» y cancelar el selector', () => {
  /** Solo en desarrollo: con la placa conectada, ese botón no está en la página. */
  async function buscandoConElSimulador() {
    const audio = instalarAudio();
    let cancelar: () => void = () => undefined;
    simularSerial(
      () => new Promise((_, falla) => (cancelar = () => falla(new Error('Cancelado')))),
    );
    render(<App permitirSimulador permitirModuloCero />);
    await pasar(2_200);
    fireEvent.click(boton(/^Módulo 0/));
    await pasar(500);
    for (const accion of t.HASTA['aviso de buscar']) {
      fireEvent.click(boton(accion));
      await pasar(500);
    }
    const anuncios = registrarCadaAnuncio(screen.getByRole('status'), true);
    audio.notas.length = 0;
    const conectarYCancelar = async () => {
      fireEvent.click(boton('Conectar dispositivo por USB'));
      await pasar(loQueTardaEnLeerse(t.T10A) + 1_000);
      expect(anuncios.filter((frase) => !/^Elija/.test(frase))).toEqual([]);
      cancelar();
      await pasar(1_500);
    };
    return { audio, anuncios, conectarYCancelar };
  }

  it('en la espera de T10a: al cancelar sale otra vez, con su espera', async () => {
    const { anuncios, conectarYCancelar } = await buscandoConElSimulador();
    await conectarYCancelar();
    expect(anuncios.slice(-2)).toEqual([expect.stringMatching(/^No se abrió/), t.T10A]);
    await pasar(loQueTardaEnLeerse(t.T10A) + 1_000);
    expect(anuncios.at(-1)).toBe(t.T10B);
  });

  it('con un error sin publicar: al cancelar sale el resultado, y las teclas vuelven a contar', async () => {
    const { anuncios, conectarYCancelar } = await buscandoConElSimulador();
    await pasar(loQueTardaEnLeerse(t.T10A) + 1_500);
    expect(anuncios.at(-1)).toBe(t.T10B);
    anuncios.length = 0;
    tecla('keyDown', 'k');
    tecla('keyUp', 'k');
    await conectarYCancelar();
    expect(anuncios.at(-1)).toBe(t42(5));
    await pasar(500);
    tecla('keyDown', 'd');
    tecla('keyUp', 'd');
    await pasar(500);
    expect(anuncios.at(-1)).toBe(t11(2));
  });
});

it('367: elegir seguir con el punto arriba dice cuál es, también tras otra orientación', async () => {
  const { usuario, falso, anuncios } = await enElPrimerPunto();
  await fallarHastaLaOferta(falso);
  await usar(usuario, 'Confirmar');
  await usuario.click(boton('Directa, sin espejo'));
  await pasar(1_500);
  expect(anuncios.join(' ')).toMatch(new RegExp(`Los botones van sin espejo.*${seDijo(2)}$`));
  expect(ordenes(falso)).toEqual([]);
});
