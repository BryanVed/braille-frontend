// RF-44: perder el dispositivo, cambiar de módulo o abrir Menú mientras se compara en el dictado del módulo 0.
// Los números son los de los casos aprobados de F8 (sitio). Con el azar fijo se dicta primero el 3.
import { act, cleanup, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { FirmwareFalso } from '@braille/device/pruebas';
import { NOMBRE_BOTON_RECONECTAR, usarRelojSimulado } from './ayudas';
import {
  cambiarOpciones,
  confirmar,
  ordenes,
  pasar,
  presionar,
  pulsar,
  soltar,
  tecla,
} from './ayudas-escritura';
import * as t from './ayudas-cajetin';
import {
  COMPARE,
  T16_AL_DICTAR,
  enElDictado,
  equivocarse,
  hastaLaOfertaDelDictado,
  noPudoMostrar,
  t17AlDictar,
  t20,
  t23,
  usar,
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

const PUNTO_3 = 0b000100;
const INVITA = `${COMPARE} Para intentarlo otra vez, presione cualquier botón de puntos y espere.`;
const LISTO = 'Dispositivo listo.';

/** Comparando tras un error, con los avisos y las órdenes a cero. */
async function comparando() {
  const todo = await enElDictado();
  await equivocarse(todo.falso);
  return empezarDeCero(todo);
}
function empezarDeCero<T extends Awaited<ReturnType<typeof enElDictado>>>(todo: T): T {
  todo.falso.recibidos.length = 0;
  todo.anuncios.length = 0;
  todo.audio.notas.length = 0;
  return todo;
}
async function reconectar(
  { usuario, falso }: Awaited<ReturnType<typeof enElDictado>>,
  despues = 2_500,
) {
  falso.desconectarCable();
  await pasar(1_200);
  await usuario.click(boton(NOMBRE_BOTON_RECONECTAR));
  await pasar(despues);
}
/** La placa se reinicia apenas recibe la orden de levantar el punto. */
async function reiniciarAlLevantar(falso: FirmwareFalso) {
  cambiarOpciones(falso, { responderAck: false });
  falso.reiniciar();
  await pasar(1_000);
}

describe('RF-44, casos 401, 403, 443, 453 y 460: perder el dispositivo al comparar', () => {
  it('401: levanta otra vez el punto y, tras el `ack`, repite la invitación; lo escrito sigue', async () => {
    const todo = await comparando();
    cambiarOpciones(todo.falso, { responderAck: false });
    await reconectar(todo, 1_000);
    expect(ordenes(todo.falso)).toEqual([PUNTO_3]);
    expect(todo.anuncios.at(-1)).toBe(LISTO);
    await confirmar(todo.falso);
    await pasar(300);
    expect(todo.anuncios.at(-1)).toBe(INVITA);
    expect(t.seccion().textContent).toContain('El que buscamos es el tres: abajo');
  });

  it('401: tras Reconectar, la tecla que baja la celda le habla al dispositivo nuevo', async () => {
    const todo = await comparando();
    const { falso, anuncios } = todo;
    act(() => t.area().focus());
    tecla('keyDown', 'd'); // crea el lector de teclas con la conexión anterior
    tecla('keyUp', 'd');
    await pasar(500);
    await equivocarse(falso);
    await reconectar(todo);
    falso.recibidos.length = 0;
    act(() => t.area().focus());
    tecla('keyDown', 's');
    tecla('keyUp', 's');
    await pasar(500);
    expect(ordenes(falso)).toEqual([0]);
    expect(anuncios.at(-1)).toBe(t23(3));
  });

  it('403 y 404: tras un reinicio, soltar el botón apoyado no baja la celda ni responde', async () => {
    const { falso, anuncios, audio } = await comparando();
    falso.reiniciar();
    await presionar(falso, 2, 4);
    await pasar(2_500);
    await soltar(falso, 2, 4);
    await pasar(1_000);
    expect(ordenes(falso)).toEqual([PUNTO_3]);
    expect(anuncios.at(-1)).toBe(INVITA);
    expect(audio.sonidos).toEqual([]);
    await pulsar(falso, 2);
    await pasar(300);
    expect(ordenes(falso)).toEqual([PUNTO_3, 0]);
  });

  it('403: con F sostenida, soltarla tampoco; la tecla siguiente baja la celda', async () => {
    const { falso, anuncios } = await comparando();
    act(() => t.area().focus());
    tecla('keyDown', 'f'); // la baja
    await pasar(300);
    falso.recibidos.length = 0;
    falso.reiniciar();
    await pasar(2_500);
    expect(anuncios.at(-1)).toBe(t23(3));
    const habia = ordenes(falso).length;
    tecla('keyUp', 'f');
    await pasar(500);
    expect(ordenes(falso)).toHaveLength(habia);
    expect(anuncios.at(-1)).toBe(t23(3));
  });

  it('453: si se reinicia dos veces al levantarlo, no insiste: baja la celda y repite la consigna', async () => {
    const { falso, anuncios } = await comparando();
    await reiniciarAlLevantar(falso);
    expect(ordenes(falso)).toEqual([PUNTO_3]);
    await reiniciarAlLevantar(falso);
    expect(ordenes(falso)).toEqual([PUNTO_3, 0]);
    await confirmar(falso);
    await pasar(300);
    expect(anuncios.at(-1)).toBe(t23(3));
    expect(anuncios.join(' ')).not.toContain('Toque la celda');
    expect(t.seccion().textContent).not.toContain('Marcó');
  });

  it('460: con tres errores la oferta se conserva, y dice que no pudo mostrarlo', async () => {
    const todo = await enElDictado();
    const { usuario, falso, anuncios } = todo;
    await hastaLaOfertaDelDictado(falso);
    empezarDeCero(todo);
    await reiniciarAlLevantar(falso);
    // Mientras lo levanta otra vez no se puede elegir: las opciones no se ven.
    expect(screen.queryByRole('list', { name: 'Opciones' })).toBeNull();
    await reiniciarAlLevantar(falso);
    screen.getByRole('list', { name: 'Opciones' });
    await pasar(500);
    expect(ordenes(falso)).toEqual([PUNTO_3]);
    expect(anuncios.at(-1)).toBe(`${noPudoMostrar(3)} ${T16_AL_DICTAR}`);
    await usar(usuario, 'Repetir');
    expect(anuncios.at(-1)).toBe(T16_AL_DICTAR);
    await usar(usuario, 'Siguiente');
    expect(anuncios.at(-1)).toBe(t.T16_DEJAR);
    cambiarOpciones(falso, { responderAck: true });
    await usar(usuario, 'Confirmar');
    await pasar(1_000);
    expect(anuncios.slice(-2)).toEqual([t17AlDictar(3), t23(4)]);
  });

  it('443: con la oferta puesta, levanta el punto y vuelve en la opción 1', async () => {
    const todo = await enElDictado();
    await hastaLaOfertaDelDictado(todo.falso);
    await usar(todo.usuario, 'Siguiente');
    empezarDeCero(todo);
    await reconectar(todo);
    expect(ordenes(todo.falso)).toEqual([PUNTO_3]);
    expect(todo.anuncios.at(-1)).toBe(`${COMPARE} ${T16_AL_DICTAR}`);
    await usar(todo.usuario, 'Confirmar');
    await pasar(300);
    expect(todo.anuncios.at(-1)).toBe(t23(3));
  });

  it('444: el foco vuelve al área si estaba en ella', async () => {
    const todo = await comparando();
    act(() => t.area().focus());
    await reconectar(todo);
    expect(document.activeElement).toBe(t.area());
  });
});

describe('RF-44, casos 405, 408, 422 y 424: dejar de comparar', () => {
  it('422 y 424: con Menú, el `ack` no dice nada; al seguir se invita, sin otra orden', async () => {
    const { usuario, falso, anuncios } = await enElDictado();
    cambiarOpciones(falso, { responderAck: false });
    await pulsar(falso, 2);
    await pasar(500);
    await usar(usuario, 'Menú');
    anuncios.length = 0;
    await usar(usuario, 'Confirmar'); // sigue antes de que la celda confirme (408)
    expect(anuncios).toEqual([]);
    expect(ordenes(falso)).toEqual([PUNTO_3]);
    await confirmar(falso);
    await pasar(700);
    expect(anuncios).toEqual([INVITA]);
    expect(document.activeElement).toBe(t.area());
  });

  it('424: con la celda quieta la levanta otra vez; con una oferta, vuelve a la opción 1', async () => {
    const todo = await enElDictado();
    const { usuario, falso, anuncios } = todo;
    await hastaLaOfertaDelDictado(falso);
    await usar(usuario, 'Siguiente', 'Menú');
    empezarDeCero(todo);
    await usar(usuario, 'Confirmar');
    expect(ordenes(falso)).toEqual([PUNTO_3]);
    expect(anuncios).toEqual([`${COMPARE} ${T16_AL_DICTAR}`]);
  });

  it('439: con la pregunta de Menú, un botón o una tecla la releen y no bajan la celda', async () => {
    const { usuario, falso, anuncios, audio } = await comparando();
    await usar(usuario, 'Menú');
    await pasar(t.loQueTardaEnLeerse(t.T31));
    anuncios.length = 0;
    await pulsar(falso, 3);
    await pasar(t.loQueTardaEnLeerse(t.T31) + 300); // un roce no corta lo que se oye
    act(() => t.area().focus());
    tecla('keyDown', 's');
    tecla('keyUp', 's');
    await pasar(300);
    expect(anuncios).toEqual([t.T31, t.T31]);
    expect(ordenes(falso)).toEqual([]);
    expect(audio.sonidos).toEqual([]);
  });

  it('405: el módulo 1, el 0 y otra vez el 1, antes del `ack`: el punto no sube después', async () => {
    const { falso, anuncios } = await comparando();
    cambiarOpciones(falso, { responderAck: false });
    for (const modulo of [/^Módulo 1/, /^Módulo 0/, /^Módulo 1/]) {
      usarEnseguida(boton(modulo));
      await pasar(100);
    }
    expect(ordenes(falso)).toEqual([0]); // la que está en curso
    for (let i = 0; i < 4; i += 1) {
      await confirmar(falso);
      await pasar(100);
    }
    expect(ordenes(falso)).toEqual([0, 0]);
    expect(anuncios.at(-1)).toBe(t.ENTRADA_AL_1);
  });

  it('405: otro módulo con el punto subiendo: la celda baja, y nada de este se dice allá', async () => {
    const { usuario, falso, anuncios } = await enElDictado();
    cambiarOpciones(falso, { responderAck: false });
    await pulsar(falso, 2);
    await pasar(500);
    await usuario.click(boton(/^Módulo 1/));
    await confirmar(falso);
    await pasar(1_000);
    expect(ordenes(falso)).toEqual([PUNTO_3, 0]);
    await confirmar(falso);
    await pasar(1_000);
    expect(anuncios.at(-1)).toBe(t.ENTRADA_AL_1);
    expect(screen.queryByRole('region', { name: /^Módulo 0: / })).toBeNull();
    cambiarOpciones(falso, { responderAck: true });
    falso.recibidos.length = 0;
    await usuario.click(boton(/^Módulo 0/));
    await pasar(1_000);
    expect(ordenes(falso)).toEqual([PUNTO_3]);
    expect(anuncios.at(-1)).toBe(INVITA);
    await pulsar(falso, 3);
    await pasar(500);
    await pulsar(falso, 3);
    await pasar(400);
    expect(anuncios.at(-1)).toBe(t20(3, 4));
  });
});
