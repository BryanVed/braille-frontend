// RF-44: al buscar el punto y en el descanso, lo que llega mientras vuelve el dispositivo, tras una falla de la celda o
// al cambiar de módulo con órdenes en camino. Los números son los de los casos aprobados de F8 (sitio).
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../src/App';
import { instalarAudio } from './audio-falso';
import {
  NOMBRE_BOTON_RECONECTAR,
  puertoFalso,
  registrarCadaAnuncio,
  simularSerial,
  usarRelojSimulado,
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
  tardarEnCerrarElPuerto,
  tecla,
} from './ayudas-escritura';
import * as t from './ayudas-cajetin';
import {
  acertar,
  enElCajetin,
  enElDescanso,
  enElPrimerPunto,
  enElPrimerPuntoConVoz,
  loQueTardaEnLeerse,
  seDijo,
  t11,
  usarEnseguida,
} from './ayudas-cajetin';
import { boton } from './ayudas-modulo';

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
const SIN_CONFIRMAR = { responderAck: false };
const OFERTA_TRAS_LA_FALLA = `La celda no respondió. ${t.T16}`;

/** Presiona y suelta una tecla de puntos dentro del área. */
async function teclear(letra: string) {
  tecla('keyDown', letra);
  tecla('keyUp', letra);
  await pasar(450);
}

describe('RF-44, caso 461: las teclas le hablan al dispositivo conectado ahora', () => {
  it('tras Reconectar, seguir con una tecla da una orden; si falla, la oferta otra vez, y si confirma, dice cuál es', async () => {
    const { usuario, falso, anuncios } = await enElPrimerPunto();
    for (let i = 0; i < 3; i += 1) await teclear('k');
    await pasar(500);
    cambiarOpciones(falso, SIN_CONFIRMAR);
    falso.desconectarCable();
    await pasar(1_200);
    await usuario.click(boton(NOMBRE_BOTON_RECONECTAR));
    await pasar(1_500);
    await fallar(falso);
    await pasar(1_500);
    expect(anuncios.at(-1)).toBe(OFERTA_TRAS_LA_FALLA);

    falso.recibidos.length = 0;
    anuncios.length = 0;
    await teclear('d');
    expect(ordenes(falso)).toEqual([PUNTO_2]);
    await fallar(falso);
    await pasar(1_000);
    expect(anuncios).toEqual([OFERTA_TRAS_LA_FALLA]);
    await teclear('d');
    expect(ordenes(falso)).toEqual([PUNTO_2, PUNTO_2]);
    await confirmar(falso);
    await pasar(500);
    expect(anuncios.at(-1)).toBe(seDijo(2));
  });

  it('del simulador a la placa: la orden va a la placa', async () => {
    instalarAudio();
    const { falso, puerto } = puertoFalso();
    simularSerial(() => Promise.resolve(puerto), [puerto]);
    render(<App permitirSimulador permitirModuloCero />);
    await pasar(2_200);
    fireEvent.click(boton(/^Módulo 0/));
    await pasar(500);
    for (const accion of t.HASTA['aviso de buscar']) {
      fireEvent.click(boton(accion));
      await pasar(500);
    }
    await pasar(loQueTardaEnLeerse(t.T10A) + 500);
    for (let i = 0; i < 3; i += 1) await teclear('k');
    await pasar(500);
    const anuncios = registrarCadaAnuncio(screen.getByRole('status'), true);
    cambiarOpciones(falso, SIN_CONFIRMAR);
    fireEvent.click(boton('Conectar dispositivo por USB'));
    await pasar(2_000);
    await fallar(falso);
    await pasar(1_500);
    expect(anuncios.at(-1)).toBe(OFERTA_TRAS_LA_FALLA);

    falso.recibidos.length = 0;
    anuncios.length = 0;
    await teclear('d');
    expect(ordenes(falso)).toEqual([PUNTO_2]);
    expect(anuncios).toEqual([]); // todavía no confirma: no se dice que está arriba
    await confirmar(falso);
    await pasar(500);
    expect(anuncios).toEqual([seDijo(2)]);
  });
});

describe('RF-44, casos 398, 403, 411, 446 y 457: teclas presionadas mientras vuelve el dispositivo', () => {
  /** La placa se reinicia y no responde el saludo hasta que se hizo lo de `entretanto`. */
  async function volverTras(falso: Falso, entretanto: () => void) {
    cambiarOpciones(falso, { responderHello: false });
    falso.recibidos.length = 0;
    falso.reiniciar();
    await pasar(50);
    const saludo = falso.recibidos.filter((mensaje) => mensaje.t === 'hello').at(-1)!;
    entretanto();
    await pasar(50);
    cambiarOpciones(falso, { responderHello: true });
    falso.emitir({ t: 'info', id: saludo.id, proto: 1, fw: '0.0.0-falso', keys: [] });
    await pasar(4_000);
  }
  /** F se sostiene desde antes del reinicio y hasta después. */
  const volverTrasSostener = (falso: Falso, entretanto: () => void) => {
    tecla('keyDown', 'f');
    return volverTras(falso, entretanto);
  };
  const volverConDosTeclas = (falso: Falso) =>
    volverTras(falso, () => {
      tecla('keyDown', 'f');
      tecla('keyDown', 'd');
    });

  it('al buscar, el grupo se ignora hasta soltar todo, y la tecla siguiente cuenta', async () => {
    const { falso, anuncios, audio } = await enElPrimerPunto();
    await volverConDosTeclas(falso);
    expect(anuncios.at(-1)).toBe(t.T10B_CORTO);
    anuncios.length = 0;
    tecla('keyUp', 'f');
    await pasar(100);
    tecla('keyDown', 's'); // todavía es el mismo grupo: falta soltar D
    tecla('keyUp', 's');
    await pasar(100);
    tecla('keyUp', 'd');
    await pasar(500);
    expect(anuncios).toEqual([]);
    expect(audio.sonidos).toEqual([]);
    await teclear('d');
    expect(anuncios).toEqual([t11(2)]);
    expect(audio.sonidos).toEqual(['clic', 'acierto']);
  });

  it('con el cable retirado, una tecla que se soltó fuera del área no queda como presionada', async () => {
    const { usuario, falso, anuncios } = await enElPrimerPunto();
    await tardarEnCerrarElPuerto();
    falso.desconectarCable();
    await pasar(100);
    tecla('keyDown', 'f');
    await pasar(1_200);
    expect(screen.queryByRole('application')).toBeNull();
    await usuario.click(boton(NOMBRE_BOTON_RECONECTAR));
    await pasar(1_500);
    anuncios.length = 0;
    await teclear('d');
    expect(anuncios).toEqual([t11(2)]);
  });

  it('en el descanso no lo terminan, y la tecla siguiente sí', async () => {
    const { falso, anuncios, audio } = await enElDescanso();
    await volverConDosTeclas(falso);
    expect(anuncios.at(-1)).toBe(t.T41);
    anuncios.length = 0;
    tecla('keyUp', 'f');
    await pasar(100);
    tecla('keyUp', 'd');
    await pasar(500);
    expect(anuncios).toEqual([]);
    expect(audio.sonidos).toEqual([]);
    tecla('keyDown', 'd');
    await pasar(450);
    expect(anuncios).toEqual([t.T18]);
  });

  it('411 y 457: en el descanso, una tecla sostenida desde antes del reinicio también es del grupo', async () => {
    const { falso, anuncios, audio } = await enElPrimerPunto();
    for (const punto of [2, 3, 4, 5, 6]) await acertar(falso, punto);
    act(() => t.area().focus());
    await pulsar(falso, 1);
    await pasar(500); // F se presiona mientras se oye el último acierto: todavía no cuenta
    await volverTrasSostener(falso, () => tecla('keyDown', 'd'));
    expect(anuncios.at(-1)).toBe(t.T41);
    anuncios.length = 0;
    audio.notas.length = 0;
    tecla('keyUp', 'd');
    tecla('keyDown', 's');
    await pasar(300);
    tecla('keyUp', 's');
    tecla('keyUp', 'f');
    await pasar(500);
    expect(anuncios).toEqual([]);
    expect(audio.sonidos).toEqual([]);
    tecla('keyDown', 's');
    await pasar(450);
    expect(anuncios).toEqual([t.T18]);
  });

  it('411: al buscar, con una sola tecla sostenida desde antes, otra no responde hasta soltarlas', async () => {
    const { falso, anuncios, audio } = await enElPrimerPunto();
    act(() => t.area().focus());
    await volverTrasSostener(falso, () => undefined);
    expect(anuncios.at(-1)).toBe(t.T10B_CORTO);
    anuncios.length = 0;
    audio.notas.length = 0;
    await teclear('d');
    tecla('keyUp', 'f');
    await pasar(500);
    expect(anuncios).toEqual([]);
    expect(audio.sonidos).toEqual([]);
    await teclear('d');
    expect(anuncios).toEqual([t11(2)]);
  });

  it('411 y 446: si el foco sale del área con esa tecla sostenida, no queda atascada', async () => {
    const { falso, anuncios } = await enElPrimerPunto();
    act(() => t.area().focus());
    await volverTrasSostener(falso, () => undefined);
    act(() => boton('Repetir').focus());
    fireEvent.keyUp(boton('Repetir'), { code: 'KeyF' });
    anuncios.length = 0;
    await teclear('d');
    expect(anuncios).toEqual([t11(2)]);
  });

  it('411: si tras el reinicio la conexión falla y el área sale de la página, tampoco', async () => {
    const { usuario, falso, anuncios } = await enElPrimerPunto();
    act(() => t.area().focus());
    tecla('keyDown', 'f');
    cambiarOpciones(falso, { responderHello: false });
    falso.reiniciar();
    await pasar(100);
    falso.desconectarCable();
    await pasar(1_200);
    expect(screen.queryByRole('application')).toBeNull();
    cambiarOpciones(falso, { responderHello: true });
    await usuario.click(boton(NOMBRE_BOTON_RECONECTAR));
    await pasar(1_500);
    anuncios.length = 0;
    await teclear('d');
    expect(anuncios).toEqual([t11(2)]);
  });
});

describe('RF-44, casos 356, 421 y 461: lo que falta por oír protege', () => {
  /** El tercer error ya se está oyendo, con la oferta corta (P73), y entonces falla la celda. */
  async function fallaMientrasSeOyeLaOferta() {
    const todo = await enElPrimerPuntoConVoz();
    const { falso, sintesis, audio } = todo;
    sintesis.terminaSola = true;
    if (sintesis.sonando) sintesis.terminar();
    for (let i = 0; i < 2; i += 1) {
      await pulsar(falso, 5);
      await pasar(900);
    }
    sintesis.terminaSola = false;
    cambiarOpciones(falso, SIN_CONFIRMAR);
    await presionar(falso, 5);
    usarEnseguida(boton('Repetir'));
    await pasar(50);
    await soltar(falso, 5);
    await pasar(500);
    expect(sintesis.sonando).toMatch(/^Marcó el punto cinco\./);
    await fallar(falso);
    await pasar(600); // ya pasaron también los 400 ms del caso 356
    falso.recibidos.length = 0;
    audio.notas.length = 0;
    sintesis.dichas.length = 0;
    return {
      ...todo,
      oirTodo: async () => {
        sintesis.terminaSola = true;
        if (sintesis.sonando) sintesis.terminar();
        await pasar(1_000);
      },
    };
  }

  it.each([
    ['un botón', (falso: Falso) => pulsar(falso, 2)],
    ['un `chord` sin `press`', async (falso: Falso) => falso.emitir({ t: 'chord', m: 0b010000 })],
  ])(
    '%s antes de que se diga que la celda no respondió se ignora; después, la levanta',
    async (_, hacer) => {
      const { falso, sintesis, audio, oirTodo } = await fallaMientrasSeOyeLaOferta();
      await hacer(falso);
      await pasar(200);
      expect(ordenes(falso)).toEqual([]);
      await oirTodo();
      expect(sintesis.dichas.join(' ')).toMatch(new RegExp(`${OFERTA_TRAS_LA_FALLA}$`));
      expect(ordenes(falso)).toEqual([]);
      await hacer(falso);
      await pasar(200);
      expect(ordenes(falso)).toEqual([PUNTO_2]);
      await confirmar(falso);
      await pasar(500);
      expect(sintesis.dichas.join(' ')).toMatch(new RegExp(`${seDijo(2)}$`));
      expect(audio.sonidos).toEqual([]);
    },
  );

  it('421: antes de eso, Siguiente y Confirmar tampoco eligen', async () => {
    const { falso, sintesis, oirTodo } = await fallaMientrasSeOyeLaOferta();
    usarEnseguida(boton('Siguiente'));
    usarEnseguida(boton('Confirmar'));
    await pasar(200);
    expect(ordenes(falso)).toEqual([]);
    await oirTodo();
    expect(sintesis.dichas.join(' ')).toContain(OFERTA_TRAS_LA_FALLA);
    expect(sintesis.dichas.join(' ')).not.toContain(t.T16_DEJAR);
  });

  it('462: si se calló todo con un error sin publicar, tras otra orientación los botones esperan al resultado', async () => {
    const { falso, sintesis, audio } = await enElPrimerPuntoConVoz();
    await pulsar(falso, 5);
    act(() => void window.dispatchEvent(new Event('pagehide')));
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

  /** Se calló todo antes de publicar el último error, y se pide otra orientación: la explicación se está oyendo. */
  async function callarYCambiarLaOrientacion(errores: number) {
    const todo = await enElPrimerPuntoConVoz();
    const { falso, sintesis } = todo;
    sintesis.terminaSola = true;
    if (sintesis.sonando) sintesis.terminar();
    for (let i = 1; i < errores; i += 1) {
      await pulsar(falso, 5);
      await pasar(900);
    }
    sintesis.terminaSola = false;
    await pulsar(falso, 5);
    act(() => void window.dispatchEvent(new Event('pagehide')));
    usarEnseguida(boton('Directa, sin espejo'));
    await pasar(700);
    expect(sintesis.sonando).toBe('Listo.');
    sintesis.dichas.length = 0;
    const oirTodo = async () => {
      sintesis.terminaSola = true;
      sintesis.terminar();
      await pasar(2_000);
      return sintesis.dichas.join(' ');
    };
    return { ...todo, oirTodo };
  }

  it.each(['Confirmar', 'Siguiente'])(
    '421: %s no elige antes de que salga una oferta que se había callado; después, sí',
    async (nombre) => {
      const { sintesis, oirTodo } = await callarYCambiarLaOrientacion(3);
      usarEnseguida(boton(nombre));
      await pasar(200);
      expect(await oirTodo()).toMatch(
        new RegExp(`Marcó el punto cinco\\. El que está levantado es el dos\\. ${t.T16}$`),
      );
      usarEnseguida(boton(nombre));
      await pasar(500);
      expect(sintesis.dichas.at(-1)).toBe(nombre === 'Confirmar' ? seDijo(2) : t.T16_DEJAR);
    },
  );

  it.each(['Confirmar', 'Siguiente'])(
    '419: tras un error callado sin oferta, %s sigue diciendo que no hay más opciones',
    async (nombre) => {
      const { oirTodo } = await callarYCambiarLaOrientacion(1);
      usarEnseguida(boton(nombre));
      await pasar(200);
      const dicho = await oirTodo();
      expect(dicho).toContain('Marcó el punto cinco. No es ese.');
      expect(dicho.split(t.T33)).toHaveLength(2);
    },
  );
});

describe('RF-44, caso 421: si se calló todo, lo que faltaba por oír se dice antes de contar nada', () => {
  const callarTodo = () => act(() => void window.dispatchEvent(new Event('pagehide')));

  /** Al buscar, con el lector o con la voz terminando sola. `dicho`: lo que se oyó desde `desdeAqui`. */
  async function buscando(modo: 'lector' | 'voz') {
    let dicho: () => string;
    let sintesis: Awaited<ReturnType<typeof enElPrimerPuntoConVoz>>['sintesis'] | null = null;
    let todo: Awaited<ReturnType<typeof enElPrimerPunto>>;
    if (modo === 'voz') {
      const conVoz = await enElPrimerPuntoConVoz();
      sintesis = conVoz.sintesis;
      sintesis.terminaSola = true;
      if (sintesis.sonando) sintesis.terminar();
      dicho = () => conVoz.sintesis.dichas.join(' ');
      todo = conVoz;
    } else {
      const conLector = await enElPrimerPunto();
      dicho = () => conLector.anuncios.join(' ');
      todo = conLector;
    }
    const desdeAqui = () => {
      todo.falso.recibidos.length = 0;
      todo.audio.notas.length = 0;
      todo.anuncios.length = 0;
      if (sintesis) sintesis.dichas.length = 0;
    };
    return { ...todo, dicho, desdeAqui };
  }
  const MODOS = ['lector', 'voz'] as const;

  /** Eligió la opción 2 y se calló todo antes de que se publicara. */
  async function opcion2Callada(modo: 'lector' | 'voz') {
    const todo = await buscando(modo);
    await t.fallarHastaLaOferta(todo.falso);
    await pasar(3_000);
    usarEnseguida(boton('Siguiente'));
    callarTodo();
    await pasar(300);
    todo.desdeAqui();
    return todo;
  }

  describe.each(MODOS)('con %s', (modo) => {
    it.each([null, 'Repetir', 'Directa, sin espejo'])(
      'Confirmar no elige una opción que no se oyó (antes: %s); la dice, y el siguiente sí elige',
      async (antes) => {
        const { dicho, falso } = await opcion2Callada(modo);
        if (antes !== null) usarEnseguida(boton(antes));
        usarEnseguida(boton('Confirmar'));
        await pasar(4_000);
        expect(dicho()).toMatch(new RegExp(`${t.T16_DEJAR}$`));
        expect(dicho()).not.toContain('queda para después');
        expect(ordenes(falso)).toEqual([]);
        usarEnseguida(boton('Confirmar'));
        await pasar(1_000);
        expect(dicho()).toContain(t.t17(2));
      },
    );

    it('Siguiente tampoco la cambia antes de que se oiga', async () => {
      const { dicho } = await opcion2Callada(modo);
      usarEnseguida(boton('Siguiente'));
      await pasar(1_500);
      expect(dicho()).toBe(t.T16_DEJAR);
      usarEnseguida(boton('Siguiente'));
      await pasar(1_500);
      expect(dicho()).toBe(`${t.T16_DEJAR} ${t.T16}`);
    });

    it.each([
      ['un botón', (falso: Falso) => pulsar(falso, 2)],
      ['un `chord` sin `press`', async (falso: Falso) => falso.emitir({ t: 'chord', m: 0b010000 })],
      ['una tecla', () => teclear('d')],
    ])(
      '%s no responde si no se oyó el resultado anterior: se oye, y la pulsación siguiente cuenta',
      async (_, hacer) => {
        const { falso, audio, dicho, desdeAqui } = await buscando(modo);
        await pulsar(falso, 5);
        callarTodo();
        await pasar(600); // ya pasaron los 400 ms del caso 356
        desdeAqui();
        await hacer(falso);
        await pasar(2_000);
        expect(dicho()).toBe(t.t42(5));
        expect(audio.sonidos).toEqual([]);
        await pulsar(falso, 2);
        await pasar(500);
        expect(dicho()).toContain(t11(2));
        expect(audio.sonidos).toEqual(['clic', 'acierto']);
      },
    );

    it.each([
      ['Confirmar', () => Promise.resolve(usarEnseguida(boton('Confirmar')))],
      ['un botón de puntos', (falso: Falso) => pulsar(falso, 4)],
    ])(
      'durante la espera de un acierto, %s lo dice otra vez y el ejercicio sigue',
      async (_, hacer) => {
        const { falso, audio, dicho, desdeAqui } = await buscando(modo);
        await pulsar(falso, 2);
        await pasar(200);
        callarTodo();
        await pasar(4_000);
        desdeAqui();
        await hacer(falso);
        await pasar(loQueTardaEnLeerse(t11(2)) + 1_500);
        expect(dicho()).toBe(`${t11(2)} ${t.T12}`);
        expect(ordenes(falso)).toEqual([0b000100]);
        expect(audio.sonidos).toEqual([]);
      },
    );

    it.each(['Confirmar', 'Siguiente', 'Repetir', /^Módulo 0/, 'Directa, sin espejo'])(
      'con la celda en camino, %s dice el resultado que faltaba y el `ack` invita a seguir',
      async (nombre) => {
        const { falso, dicho } = await buscando(modo);
        cambiarOpciones(falso, SIN_CONFIRMAR);
        await presionar(falso, 5);
        usarEnseguida(boton('Repetir')); // la celda lo levanta otra vez
        await pasar(50);
        await soltar(falso, 5);
        callarTodo();
        await pasar(200);
        usarEnseguida(boton(nombre));
        await pasar(1_200);
        expect(dicho()).toMatch(/Marcó el punto cinco\. No es ese\.$/);
        await confirmar(falso);
        await pasar(1_500);
        expect(dicho()).toMatch(/Marcó el punto cinco\. No es ese\. Toque la celda y pulse/);
        expect(dicho().match(/Marcó/g)).toHaveLength(1);
      },
    );

    it('con la opción ya oída, Confirmar la elige aunque después se callara todo', async () => {
      const { falso, dicho, desdeAqui } = await buscando(modo);
      await t.fallarHastaLaOferta(falso);
      await pasar(3_000);
      usarEnseguida(boton('Siguiente'));
      await pasar(1_500);
      callarTodo();
      desdeAqui();
      usarEnseguida(boton('Confirmar'));
      await pasar(500);
      expect(dicho().startsWith(t.t17(2))).toBe(true);
    });
  });
});

describe('RF-44, caso 405: una subida que no se alcanzó a enviar no sale en otro momento', () => {
  /** Confirma lo que esté en curso, una orden tras otra, hasta que no quede ninguna. */
  async function confirmarTodo(falso: Falso) {
    for (let i = 0; i < 4; i += 1) {
      await confirmar(falso);
      await pasar(100);
    }
  }
  async function salirVolverYSalir() {
    for (const modulo of [/^Módulo 1/, /^Módulo 0/, /^Módulo 1/]) {
      fireEvent.click(boton(modulo));
      await pasar(100);
    }
  }

  it.each([
    ['al buscar', () => enElPrimerPunto()],
    ['al conocer los puntos', () => enElCajetin('punto 1')],
  ])(
    '%s: el módulo 1, el 0 y otra vez el 1, antes del `ack`: la celda no sube',
    async (_, llegar) => {
      const { falso, anuncios } = await llegar();
      cambiarOpciones(falso, SIN_CONFIRMAR);
      await salirVolverYSalir();
      expect(ordenes(falso)).toEqual([0]); // la que está en curso
      await confirmarTodo(falso);
      expect(ordenes(falso)).toEqual([0, 0]);
      expect(anuncios.at(-1)).toBe(t.ENTRADA_AL_1);
    },
  );

  it('si además falla la bajada, se avisa una vez', async () => {
    const { falso, anuncios } = await enElPrimerPunto();
    cambiarOpciones(falso, SIN_CONFIRMAR);
    await salirVolverYSalir();
    await fallar(falso);
    await pasar(100);
    await fallar(falso);
    await pasar(6_000);
    expect(ordenes(falso)).toEqual([0, 0]);
    expect(anuncios.filter((frase) => frase.startsWith(t.NO_BAJO))).toHaveLength(1);
  });

  it('salir con Menú, volver y salir otra vez', async () => {
    const { falso, anuncios } = await enElPrimerPunto();
    cambiarOpciones(falso, SIN_CONFIRMAR);
    // Sin esperar: si la celda tarda más, el sitio repite la orden.
    for (const nombre of [
      'Menú',
      'Siguiente',
      'Confirmar',
      /^Módulo 0/,
      'Menú',
      'Siguiente',
      'Confirmar',
    ]) {
      usarEnseguida(boton(nombre));
      await pasar(100);
    }
    expect(ordenes(falso)).toEqual([0]);
    await confirmarTodo(falso);
    await pasar(500);
    expect(ordenes(falso)).toEqual([0, 0]);
    expect(anuncios.at(-1)).toBe(t.T32);
  });
});
