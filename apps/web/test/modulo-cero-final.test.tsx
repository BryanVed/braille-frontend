// RF-44: las vueltas del dictado, la aprobación y el final del módulo 0, hasta el módulo 1. Los números son los de
// los casos aprobados de F8 (sitio). Con el azar fijo se dictan el 3, el 4, el 5, el 6, el 1 y el 2.
import { act, cleanup, screen } from '@testing-library/react';
import axe from 'axe-core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { FirmwareFalso } from '@braille/device/pruebas';
import {
  MASCARAS_A_J,
  NOMBRE_BOTON_RECONECTAR,
  completarLectura,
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
  tecla,
} from './ayudas-escritura';
import * as t from './ayudas-cajetin';
import {
  ORDEN_DEL_DICTADO,
  correcto,
  dejarAlDictar,
  enElDictado,
  enElDictadoConVoz,
  equivocarse,
  responder,
  t17AlDictar,
  t20,
  t23,
  usar,
  usarEnseguida,
} from './ayudas-cajetin';
import { boton, escribir } from './ayudas-modulo';

usarRelojSimulado();
vi.setConfig({ testTimeout: 30_000 });
beforeEach(() => void t.conElOrdenFijo());
afterEach(() => {
  cleanup();
  localStorage.clear();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const AL_MODULO_1 = 'Para ir al módulo 1, pulse Confirmar.';
const APROBADO = 'Módulo 0 aprobado. Ya conoce el cajetín.';
const COMO_SE_ELIGE = 'Siguiente cambia de opción y Confirmar elige.';
const REPASAR = `Opción 1 de 2: repasar. ${COMO_SE_ELIGE}`;
const OTRA_VUELTA = `Opción 1 de 2: intentarlo otra vez. ${COMO_SE_ELIGE}`;
const PRACTICAR = `Opción 1 de 2: practicarlo desde el principio. ${COMO_SE_ELIGE}`;
const YA_APROBADO = 'Módulo 0, Conocer el cajetín. Ya está aprobado.';
const T24 = `${correcto(2)} ${APROBADO} ${AL_MODULO_1}`;
const T25 = `${correcto(2)} ${APROBADO} Puede repasar el punto tres. ${REPASAR}`;
const T29 = `${YA_APROBADO} ${PRACTICAR}`;
const LISTO = 'Dispositivo listo.';
const DICTADO = 'Módulo 0: dictado de puntos';

type Todo = Awaited<ReturnType<typeof enElDictado>>;
function empezarDeCero<T extends Todo>(todo: T): T {
  todo.falso.recibidos.length = 0;
  todo.anuncios.length = 0;
  todo.audio.notas.length = 0;
  return todo;
}
/** Se equivoca una vez con el punto que se dicta y queda por responderlo otra vez. */
async function fallarUnaVez(falso: FirmwareFalso) {
  await equivocarse(falso);
  await pulsar(falso, 1);
  await pasar(500);
}
/** Falta acertar el último, el 2. `conUnFallado`: falló una vez el 3, así que queda por repasar. */
async function faltaElUltimo(conUnFallado = false) {
  const todo = await enElDictado();
  if (conUnFallado) await fallarUnaVez(todo.falso);
  await responder(todo.falso, 3, 4, 5, 6, 1);
  return empezarDeCero(todo);
}
async function aprobado(conUnFallado = false) {
  const todo = await faltaElUltimo(conUnFallado);
  await responder(todo.falso, 2);
  return empezarDeCero(todo);
}
/** Salió con Menú después de aprobar. `T29` es lo que sigue al elegir otra vez el módulo. */
async function aprobadoYFuera() {
  const todo = await aprobado();
  await usar(todo.usuario, 'Menú');
  return empezarDeCero(todo);
}
const elModulo = (numero: number) => boton(new RegExp(`^Módulo ${numero},`));
const estados = () =>
  screen
    .getAllByRole('button', { name: /^Módulo \d/ })
    .map((b) => /, ([^,]+)$/.exec(b.textContent!)![1]);
const opciones = () =>
  [...t.seccion().querySelectorAll('li')].map(
    (li) => `${li.getAttribute('aria-current') === 'true' ? '> ' : ''}${li.textContent}`,
  );
const quitarElCable = async ({ usuario, falso }: Todo) => {
  falso.desconectarCable();
  await pasar(1_200);
  await usuario.click(boton(NOMBRE_BOTON_RECONECTAR));
  await pasar(2_500);
};

describe('RF-44, casos 380, 381, 431 y P78: aprobar', () => {
  it('380: con el sexto acierto, un tono y T24; el foco va al logro y la lista lo muestra', async () => {
    const { falso, anuncios, audio } = await faltaElUltimo();
    const antes = estados();
    expect(antes[0]).toBe('abierto'); // cinco de seis no aprueban
    await responder(falso, 2);
    await pasar(5_000);
    expect(anuncios).toEqual([T24]);
    expect(audio.sonidos).toEqual(['clic', 'acierto']);
    expect(ordenes(falso)).toEqual([]);
    expect(t.encabezado().textContent).toBe('Módulo 0: aprobado');
    expect(document.activeElement).toBe(t.encabezado());
    expect(screen.queryByRole('application')).toBeNull();
    expect(t.cuatroBotones()).toEqual([...t.CUATRO]);
    expect(estados()).toEqual(['aprobado', ...antes.slice(1)]); // no abre ni cierra otro
    const { violations } = await axe.run(t.seccion());
    expect(violations).toEqual([]);
  });

  it('380: el foco no se mueve si la persona lo tenía fuera del módulo', async () => {
    const { falso } = await faltaElUltimo();
    act(() => elModulo(1).focus());
    await responder(falso, 2);
    expect(document.activeElement).toBe(elModulo(1));
  });

  it('RN-31: buscar no aprueba, aunque acierte los seis', async () => {
    await t.enElDescanso();
    expect(estados()[0]).toBe('abierto');
  });

  it('427: con la voz, la lista dice que está aprobado', async () => {
    const { falso, sintesis } = await enElDictadoConVoz();
    sintesis.terminaSola = true;
    await responder(falso, ...ORDEN_DEL_DICTADO);
    await pasar(500);
    expect(sintesis.dichas.join(' ').endsWith(T24)).toBe(true);
    act(() => elModulo(0).focus());
    await pasar(300);
    expect(sintesis.dichas.at(-1)).toBe('Módulo 0, aprobado');
  });

  it('381: con uno fallado, primero dice que aprobó y después ofrece repasarlo', async () => {
    const { usuario, falso, anuncios } = await faltaElUltimo(true);
    await responder(falso, 2);
    await pasar(5_000);
    expect(anuncios).toEqual([T25]);
    expect(opciones()).toEqual(['> Opción 1 de 2: repasar.', 'Opción 2 de 2: terminar.']);
    expect(document.activeElement).toBe(t.encabezado());
    await usar(usuario, 'Siguiente', 'Repetir', 'Siguiente');
    expect(anuncios.slice(1)).toEqual([
      'Opción 2 de 2: terminar.',
      'Opción 2 de 2: terminar.',
      REPASAR,
    ]);
  });

  it.each([false, true])(
    'otra orientación antes de que salga no quita que acertó ni que aprobó (con un fallado: %s)',
    async (conUnFallado) => {
      const { usuario, falso, anuncios, audio } = await faltaElUltimo(conUnFallado);
      await pulsar(falso, 2);
      usarEnseguida(boton('Directa, sin espejo'));
      await usuario.click(boton('Repetir'));
      await pasar(8_000);
      const dicho = anuncios.join(' ');
      expect(dicho).toContain(conUnFallado ? T25 : T24);
      expect(dicho.match(/Correcto/g)).toHaveLength(1);
      expect(dicho.match(/Módulo 0 aprobado/g)).toHaveLength(1);
      expect(audio.sonidos).toEqual(['clic', 'acierto']);
    },
  );

  it.each(['Confirmar', 'un botón de puntos'])(
    '421: si se calló todo antes de T24, %s lo dice y no cambia de módulo',
    async (que) => {
      const { falso, anuncios } = await faltaElUltimo();
      await pulsar(falso, 2);
      act(() => void window.dispatchEvent(new Event('pagehide')));
      await pasar(500);
      expect(anuncios).toEqual([]);
      if (que === 'Confirmar') usarEnseguida(boton(que));
      else await pulsar(falso, 2);
      await pasar(500);
      expect(anuncios).toEqual([T24]);
      expect(t.encabezado().textContent).toBe('Módulo 0: aprobado');
    },
  );
});

describe('RF-44, casos 382, 438, 440, 466 y P80: repasar', () => {
  it('440: dicta solo los fallados; al acertarlos termina el repaso', async () => {
    const { usuario, falso, anuncios, audio } = await aprobado(true);
    await usar(usuario, 'Confirmar');
    expect(anuncios).toEqual([t23(3)]);
    expect(document.activeElement).toBe(t.area()); // 432
    expect(t.encabezado().textContent).toBe(DICTADO); // P77
    expect(estados()[0]).toBe('aprobado');
    audio.notas.length = 0;
    await responder(falso, 3);
    await pasar(3_000);
    expect(anuncios.slice(1)).toEqual([`${correcto(3)} Terminó el repaso. ${AL_MODULO_1}`]);
    expect(audio.sonidos).toEqual(['clic', 'acierto']);
    expect(document.activeElement).toBe(t.encabezado());
    expect(t.encabezado().textContent).toBe('Módulo 0: aprobado');
    expect(opciones()).toEqual([]);
  });

  it('466: un botón pulsado antes de oír la primera consigna del repaso no cuenta', async () => {
    const { usuario, falso, anuncios, audio } = await aprobado(true);
    await act(async () => boton('Confirmar').click());
    await pulsar(falso, 3);
    expect(audio.sonidos).toEqual([]);
    await pasar(1_000);
    expect(anuncios).toEqual([t23(3)]);
    await usar(usuario, 'Repetir');
    await pulsar(falso, 3);
    expect(audio.sonidos).toEqual(['clic', 'acierto']);
  });

  it('382 y 436: si lo deja otra vez, sigue aprobado y vuelve la oferta; el foco no se pierde', async () => {
    const { usuario, falso, anuncios } = await aprobado(true);
    await usar(usuario, 'Confirmar');
    await dejarAlDictar(usuario, falso);
    await pasar(1_000);
    expect(anuncios.slice(-2)).toEqual([t17AlDictar(3), `Puede repasar el punto tres. ${REPASAR}`]);
    expect(estados()[0]).toBe('aprobado');
    expect(document.activeElement).toBe(t.encabezado());
    expect(screen.queryByRole('application')).toBeNull();
  });

  it('382: al dejarlo con la voz, el foco va al encabezado aunque todavía se oiga que lo dejó', async () => {
    const { usuario, falso, sintesis } = await enElDictadoConVoz();
    sintesis.terminaSola = true;
    await fallarUnaVez(falso);
    await responder(falso, ...ORDEN_DEL_DICTADO);
    await usar(usuario, 'Confirmar');
    await t.hastaLaOfertaDelDictado(falso);
    await usar(usuario, 'Siguiente');
    sintesis.terminaSola = false;
    await usuario.click(boton('Confirmar'));
    await pasar(300);
    expect(sintesis.sonando).toBe(t17AlDictar(3));
    expect(document.activeElement).toBe(t.encabezado());
    expect(t.encabezado().textContent).toBe('Módulo 0: aprobado');
    sintesis.terminaSola = true;
    sintesis.terminar();
    await pasar(500);
    expect(sintesis.dichas.join(' ').endsWith(`Puede repasar el punto tres. ${REPASAR}`)).toBe(
      true,
    );
  });

  it.each(['confirma', 'falla'])(
    'dejar el último: si la celda %s antes de que se publique, sale todo una vez',
    async (como) => {
      const { usuario, falso, anuncios } = await aprobado(true);
      await usar(usuario, 'Confirmar');
      await t.hastaLaOfertaDelDictado(falso);
      await usar(usuario, 'Siguiente');
      cambiarOpciones(falso, { responderAck: false });
      anuncios.length = 0;
      usarEnseguida(boton('Confirmar'));
      await pasar(0);
      await vi.waitFor(() => expect(ordenes(falso).at(-1)).toBe(0));
      if (como === 'confirma') await confirmar(falso);
      else await fallar(falso);
      await pasar(4_000);
      const aviso = como === 'confirma' ? '' : `${t.PUEDE_RESPONDER} `;
      expect(anuncios.join(' ')).toBe(
        `${t17AlDictar(3)} ${aviso}Puede repasar el punto tres. ${REPASAR}`,
      );
      expect(document.activeElement).toBe(t.encabezado());
    },
  );

  it('438 y 437: salir a la mitad conserva lo repasado, y al volver ofrece lo que falta', async () => {
    const { usuario, falso, anuncios } = await enElDictado();
    await fallarUnaVez(falso); // el 3
    await responder(falso, 3);
    await fallarUnaVez(falso); // el 4
    await responder(falso, 4, 5, 6, 1, 2);
    expect(anuncios.at(-1)).toContain('Puede repasar el tres y el cuatro.');
    await usar(usuario, 'Confirmar');
    await responder(falso, 3);
    await usuario.click(elModulo(1));
    await pasar(500);
    anuncios.length = 0;
    await usuario.click(elModulo(0));
    await pasar(1_000);
    expect(anuncios).toEqual([`${YA_APROBADO} Puede repasar el punto cuatro. ${REPASAR}`]);
    await usar(usuario, 'Confirmar');
    expect(anuncios.at(-1)).toBe(t23(4));
  });
});

describe('RF-44, casos 379, 383, 433, 436 y 440: cuando falta aprobar', () => {
  /** Dejó el 3 en la primera vuelta y acertó los demás. */
  async function enLaSegundaVuelta() {
    const todo = await enElDictado();
    await dejarAlDictar(todo.usuario, todo.falso);
    await responder(todo.falso, 4, 5, 6, 1, 2);
    return todo;
  }
  const FALTA = 'Para aprobar falta marcar el punto tres.';
  const T27 = `${FALTA} ${OTRA_VUELTA}`;

  it('379: la segunda vuelta empieza sola, solo con el que falta; al acertarlo aprueba', async () => {
    const { falso, anuncios, audio } = await enLaSegundaVuelta();
    expect(anuncios.at(-1)).toBe(`${correcto(2)} ${FALTA} ${t23(3)}`);
    expect(t.encabezado().textContent).toBe(DICTADO);
    expect(estados()[0]).toBe('abierto');
    audio.notas.length = 0;
    await responder(falso, 3);
    expect(anuncios.at(-1)).toBe(
      `${correcto(3)} ${APROBADO} Puede repasar el punto tres. ${REPASAR}`,
    );
    expect(audio.sonidos).toEqual(['clic', 'acierto']);
  });

  it('436: con varios, se nombran juntos y en orden', async () => {
    const { usuario, falso, anuncios } = await enElDictado();
    await dejarAlDictar(usuario, falso);
    await responder(falso, 4);
    await dejarAlDictar(usuario, falso);
    await responder(falso, 6, 1, 2);
    expect(anuncios.at(-1)).toBe(
      `${correcto(2)} Para aprobar falta marcar el tres y el cinco. ${t23(3)}`,
    );
  });

  it('379: otro ajuste antes de que se oiga no quita por qué empezó la vuelta', async () => {
    const todo = await enElDictado();
    const { usuario, falso, anuncios } = todo;
    await dejarAlDictar(usuario, falso);
    await responder(falso, 4, 5, 6, 1);
    empezarDeCero(todo);
    await pulsar(falso, 2);
    await usuario.click(boton('Directa, sin espejo'));
    await pasar(8_000);
    expect(anuncios.join(' ')).toContain(`${correcto(2)} ${FALTA} ${t23(3)}`);
    await usar(usuario, 'Repetir');
    expect(anuncios.at(-1)).toBe(t23(3)); // ya se oyó
  });

  it('383 y 433: si lo deja otra vez, pregunta; el área y el foco siguen', async () => {
    const { usuario, falso, anuncios, audio } = await enLaSegundaVuelta();
    await dejarAlDictar(usuario, falso);
    await pasar(1_000);
    expect(anuncios.at(-1)).toBe(T27);
    expect(t.encabezado().textContent).toBe(DICTADO);
    expect(document.activeElement).toBe(t.area());
    expect(opciones()).toEqual([
      '> Opción 1 de 2: intentarlo otra vez.',
      'Opción 2 de 2: terminar por ahora.',
    ]);
    const { violations } = await axe.run(t.seccion());
    expect(violations).toEqual([]);

    // 439: ni un botón ni una tecla eligen; cuando ya no se oye nada, se relee la opción.
    await pasar(t.loQueTardaEnLeerse(T27));
    anuncios.length = 0;
    audio.notas.length = 0;
    falso.recibidos.length = 0;
    await pulsar(falso, 3);
    await pasar(t.loQueTardaEnLeerse(OTRA_VUELTA) + 300);
    tecla('keyDown', 's');
    tecla('keyUp', 's');
    await pasar(400);
    expect(anuncios).toEqual([OTRA_VUELTA, OTRA_VUELTA]);
    expect(audio.sonidos).toEqual([]);
    expect(ordenes(falso)).toEqual([]);

    // 440: otra vuelta, con el foco en el área.
    await usar(usuario, 'Confirmar');
    expect(anuncios.at(-1)).toBe(t23(3));
    expect(document.activeElement).toBe(t.area());
    await responder(falso, 3);
    expect(estados()[0]).toBe('aprobado');
  });

  it('440 y 432: terminar por ahora dice qué falta; el foco sigue en el botón y el área se quita', async () => {
    const { usuario, falso, anuncios } = await enLaSegundaVuelta();
    await dejarAlDictar(usuario, falso);
    await pasar(1_000);
    await usar(usuario, 'Siguiente', 'Confirmar');
    expect(anuncios.slice(-2)).toEqual([
      'Opción 2 de 2: terminar por ahora.',
      `Falta marcar el punto tres para aprobar. ${AL_MODULO_1}`,
    ]);
    expect(document.activeElement).toBe(boton('Confirmar'));
    expect(screen.queryByRole('application')).toBeNull();
    expect(t.encabezado().textContent).toBe(DICTADO);

    // 426: sale sin preguntar, y al volver ofrece otra vez.
    await usar(usuario, 'Menú');
    expect(anuncios.at(-1)).toBe(t.T32);
    await usuario.click(elModulo(0));
    await pasar(1_000);
    expect(anuncios.at(-1)).toBe(T27);
    expect(document.activeElement).toBe(t.encabezado());
  });

  it('443: al volver la conexión, sale otra vez en la opción 1, con la celda abajo', async () => {
    const todo = await enLaSegundaVuelta();
    await dejarAlDictar(todo.usuario, todo.falso);
    await pasar(1_000);
    await usar(todo.usuario, 'Siguiente');
    empezarDeCero(todo);
    act(() => (document.activeElement as HTMLElement).blur());
    await quitarElCable(todo);
    expect(todo.anuncios.slice(-2)).toEqual([LISTO, T27]);
    expect(ordenes(todo.falso)).toEqual([0]);
    expect(document.activeElement).toBe(t.encabezado()); // 444: aquí no se responde
  });
});

describe('RF-44, casos 419, 439, 440, 443 y 426: en el final', () => {
  it('440: terminar tras aprobar; Siguiente no hace nada y Repetir lo relee', async () => {
    const { usuario, anuncios } = await aprobado(true);
    await usar(usuario, 'Siguiente', 'Confirmar', 'Siguiente', 'Repetir');
    const T30 = `Terminó el módulo 0. ${AL_MODULO_1}`;
    expect(anuncios).toEqual(['Opción 2 de 2: terminar.', T30, t.T33, T30]);
    expect(document.activeElement).toBe(boton('Repetir'));
  });

  it('439: un botón de puntos no suena ni elige; solo habla si ya no se oye nada', async () => {
    const { falso, anuncios, audio } = await aprobado();
    await pulsar(falso, 2); // todavía se lee T24
    await pasar(300);
    expect(anuncios).toEqual([]);
    await pasar(t.loQueTardaEnLeerse(T24));
    await pulsar(falso, 2);
    await pasar(300);
    expect(anuncios).toEqual([AL_MODULO_1]);
    expect(audio.sonidos).toEqual([]);
    expect(t.encabezado().textContent).toBe('Módulo 0: aprobado');
  });

  it('443 y 402: al volver la conexión dice que aprobó, sin repetir el acierto', async () => {
    const todo = await aprobado(true);
    await usar(todo.usuario, 'Siguiente');
    todo.anuncios.length = 0;
    await quitarElCable(todo);
    expect(todo.anuncios.slice(-2)).toEqual([
      LISTO,
      `${APROBADO} Puede repasar el punto tres. ${REPASAR}`,
    ]);
    expect(ordenes(todo.falso)).toEqual([0]);
    expect(estados()[0]).toBe('aprobado');
  });

  it('426 y 437: Menú sale sin preguntar; al volver, T29 con sus dos opciones', async () => {
    const { usuario, falso, anuncios } = await aprobado();
    await usar(usuario, 'Menú');
    expect(anuncios).toEqual([t.T32]);
    await usuario.click(elModulo(0));
    await pasar(1_000);
    expect(anuncios.slice(1)).toEqual([T29]);
    expect(opciones()).toEqual([
      '> Opción 1 de 2: practicarlo desde el principio.',
      'Opción 2 de 2: ir al módulo 1.',
    ]);
    expect(document.activeElement).toBe(t.encabezado());
    expect(ordenes(falso)).toEqual([0, 0]);
  });

  it.each(['lector', 'voz'])(
    '426: con %s, salir por Menú antes de que se oiga el último acierto lo olvida: solo se oye T32',
    async (modo) => {
      const voz = modo === 'voz' ? await enElDictadoConVoz() : null;
      const { falso, anuncios, audio } = voz ?? (await enElDictado());
      if (voz) voz.sintesis.terminaSola = true;
      await responder(falso, 3, 4, 5, 6, 1);
      const dicho = voz?.sintesis.dichas ?? anuncios;
      dicho.length = 0;
      await pulsar(falso, 2);
      await pasar(100);
      expect(audio.sonidos.at(-1)).toBe('acierto');
      expect(dicho).toEqual([]); // el texto espera a su tono
      usarEnseguida(boton('Menú'));
      await pasar(12_000);
      expect(dicho.join(' ')).toBe(t.T32);
      expect(estados()[0]).toBe('aprobado');
    },
  );

  it('P77: con la voz, al volver se oye T29 sin «Volvió…»', async () => {
    const { usuario, falso, sintesis } = await enElDictadoConVoz();
    sintesis.terminaSola = true;
    await responder(falso, ...ORDEN_DEL_DICTADO);
    await usar(usuario, 'Menú');
    await pasar(300);
    sintesis.dichas.length = 0;
    await usuario.click(elModulo(0));
    await pasar(1_000);
    expect(sintesis.dichas.filter((frase) => frase !== 'Módulo 0, aprobado').join(' ')).toBe(T29);
  });
});

describe('RF-44, P81 y casos 346 y 415: practicar desde el principio', () => {
  it('vuelve a la entrada, con el foco en su encabezado; sigue aprobado', async () => {
    const { usuario, anuncios } = await aprobadoYFuera();
    await usuario.click(elModulo(0));
    await pasar(1_000);
    await usar(usuario, 'Confirmar');
    expect(anuncios).toEqual([T29, t.T1]);
    expect(t.encabezado().textContent).toBe('Módulo 0: conocer los puntos');
    expect(document.activeElement).toBe(t.encabezado());
    expect(estados()[0]).toBe('aprobado');
  });

  it('si la celda no bajó al volver, se dice después de T1', async () => {
    const { usuario, falso, anuncios } = await aprobadoYFuera();
    cambiarOpciones(falso, { responderAck: false });
    await usuario.click(elModulo(0));
    await pasar(500);
    await fallar(falso);
    await pasar(500);
    await usar(usuario, 'Confirmar');
    await pasar(t.loQueTardaEnLeerse(t.T1) + 1_000);
    expect(anuncios).toEqual([T29, t.T1, t.NO_BAJO]);
  });

  it('P81: se sortea otra vez el orden, al buscar y en el dictado', async () => {
    const { usuario, falso, anuncios, audio } = await aprobadoYFuera();
    // Cada sorteo ordena por estos números: con ellos salen el 6, el 5, el 4, el 3, el 2 y el 1.
    let i = 0;
    vi.mocked(Math.random).mockImplementation(() => 0.9 - 0.1 * (i++ % 6));
    await usuario.click(elModulo(0));
    await pasar(1_000);
    await usar(usuario, 'Confirmar', ...t.HASTA['aviso de buscar']);
    await pasar(t.loQueTardaEnLeerse(t.T10A) + 500);
    expect(ordenes(falso).at(-1)).toBe(0b100000); // antes se empezaba por el 2
    await t.buscar(falso, [6, 5, 4, 3, 2, 1]);
    expect(anuncios.at(-1)).toBe(t.T41);
    await usar(usuario, 'Confirmar');
    await pasar(t.loQueTardaEnLeerse(t.T18) + 500);
    const primero = /^Marque el punto (\w+)\.$/.exec(anuncios.at(-1)!)![1];
    expect(['cinco', 'cuatro']).toContain(primero); // ni el 3 de antes, ni el último que se buscó
    expect(audio.sonidos).toContain('acierto');
  });
});

describe('RF-44, caso 441: ir al módulo 1', () => {
  const aprenderLectura = () => screen.getByRole('heading', { name: 'Aprender: lectura' });

  it('el foco va a «Aprender: lectura» y después se dice la entrada; la celda no se mueve', async () => {
    const { falso, anuncios, audio } = await aprobado();
    const focoAlDecir: (string | null | undefined)[] = [];
    new MutationObserver(() => {
      if (t.region() === t.ENTRADA_AL_1) focoAlDecir.push(document.activeElement?.textContent);
    }).observe(screen.getByRole('status'), { childList: true, characterData: true, subtree: true });
    usarEnseguida(boton('Confirmar'));
    expect(document.activeElement).toBe(aprenderLectura());
    expect(screen.queryByRole('region', { name: /^Módulo 0: / })).toBeNull();
    expect(t.cuatroBotones()).toEqual([]);
    await pasar(1_500);
    expect(focoAlDecir[0]).toBe('Aprender: lectura');
    expect(anuncios).toEqual([t.ENTRADA_AL_1]); // ni la pausa ni nada más
    expect(ordenes(falso)).toEqual([]);
    expect(audio.sonidos).toEqual([]);
    expect(elModulo(1).getAttribute('aria-current')).toBe('true');
    expect(estados()[0]).toBe('aprobado');
  });

  it('desde T29 y desde T30 también; al volver al módulo 0, T29', async () => {
    const { usuario, anuncios } = await aprobadoYFuera();
    await usuario.click(elModulo(0));
    await pasar(1_000);
    await usar(usuario, 'Siguiente', 'Confirmar');
    await pasar(500);
    expect(anuncios).toEqual([T29, 'Opción 2 de 2: ir al módulo 1.', t.ENTRADA_AL_1]);
    anuncios.length = 0;
    await usuario.click(elModulo(0));
    await pasar(1_000);
    expect(anuncios).toEqual([T29]);
  });

  it('si se practicaba otro módulo de letras, entra al 1; lo avanzado en los demás no cambia', async () => {
    const todo = await t.enElCajetin();
    const { usuario, falso, anuncios } = todo;
    await usuario.click(elModulo(1));
    await completarLectura(usuario);
    await escribir(falso, MASCARAS_A_J);
    await usuario.click(elModulo(2));
    await pasar(500);
    const antes = estados();
    expect(antes.slice(0, 3)).toEqual(['abierto', 'aprobado', 'abierto']);
    await usuario.click(elModulo(0));
    await pasar(500);
    await usar(usuario, ...t.HASTA['aviso de buscar']);
    await pasar(t.loQueTardaEnLeerse(t.T10A) + 500);
    await t.buscar(falso);
    await usar(usuario, 'Confirmar');
    await pasar(t.loQueTardaEnLeerse(t.T18) + 500);
    await responder(falso, ...ORDEN_DEL_DICTADO);
    expect(anuncios.at(-1)).toBe(T24);
    expect(estados()).toEqual(['aprobado', ...antes.slice(1)]);
    await usar(usuario, 'Confirmar');
    expect(elModulo(1).getAttribute('aria-current')).toBe('true');
    expect(anuncios.at(-1)).toMatch(/^Módulo 1, Serie 1/);
  });

  it('con un botón apoyado, las letras lo ignoran hasta soltarlo', async () => {
    const { usuario, falso, audio } = await aprobado();
    await presionar(falso, 2);
    await usar(usuario, 'Confirmar');
    await soltar(falso, 2);
    await pasar(4_000);
    expect(audio.sonidos).toEqual([]);
    expect(t.region()).toBe(t.ENTRADA_AL_1);
  });

  it('con la voz, corta lo que se oía del logro', async () => {
    const { usuario, falso, sintesis } = await enElDictadoConVoz();
    sintesis.terminaSola = true;
    await responder(falso, 3, 4, 5, 6, 1);
    sintesis.terminaSola = false;
    await responder(falso, 2);
    expect(T24).toContain(sintesis.sonando);
    await usuario.click(boton('Confirmar'));
    await pasar(300);
    expect(t.ENTRADA_AL_1.startsWith(sintesis.sonando) && sintesis.sonando !== '').toBe(true);
  });

  it.each(['antes', 'después'])(
    '405 y 441: la bajada que falló %s de entrar se avisa una vez, después de la entrada',
    async (cuando) => {
      const { usuario, falso, anuncios } = await aprobadoYFuera();
      cambiarOpciones(falso, { responderAck: false });
      await usuario.click(elModulo(0));
      await pasar(500);
      await usar(usuario, 'Siguiente');
      if (cuando === 'antes') await fallar(falso);
      await usar(usuario, 'Confirmar');
      if (cuando === 'después') await fallar(falso);
      await pasar(t.loQueTardaEnLeerse(t.ENTRADA_AL_1) + 3_000);
      expect(anuncios.slice(2)).toEqual([t.ENTRADA_AL_1, t.NO_BAJO]);
      expect(ordenes(falso)).toEqual([0]);
    },
  );

  it('si la bajada se confirma, no se avisa nada', async () => {
    const { usuario, falso, anuncios } = await aprobadoYFuera();
    await usuario.click(elModulo(0));
    await pasar(1_000);
    await usar(usuario, 'Siguiente', 'Confirmar');
    await pasar(8_000);
    expect(anuncios.at(-1)).toBe(t.ENTRADA_AL_1);
    expect(ordenes(falso)).toEqual([0]);
  });
});

describe('RF-44: T20 sigue igual en la vuelta', () => {
  it('436: fallar un punto no cambia el orden de los demás', async () => {
    const { falso, anuncios } = await enElDictado();
    await fallarUnaVez(falso);
    await responder(falso, 3);
    expect(anuncios.at(-1)).toBe(t20(3, 4));
  });
});
