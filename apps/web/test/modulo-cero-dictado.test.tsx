// RF-44: el dictado de puntos del módulo 0: empezar, oír la consigna y responder. Los números son los de los casos
// aprobados de F8 (sitio). Con el azar fijo se dictan el 3, el 4, el 5, el 6, el 1 y el 2.
import { act, cleanup, screen } from '@testing-library/react';
import axe from 'axe-core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { adelantar, soltarPunto, usarRelojSimulado } from './ayudas';
import {
  cambiarOpciones,
  confirmar,
  elegirTiempo,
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
  conLaCeldaBajando,
  enElDescanso,
  enElDictado,
  enElDictadoConVoz,
  loQueTardaEnLeerse,
  t20,
  t21,
  t23,
  usar,
  usarEnseguida,
} from './ayudas-cajetin';
import { boton } from './ayudas-modulo';
import type { SintesisFalsa } from './sintesis-falsa';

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

/** Termina esa frase, que la voz puede decir por partes. Lo que empiece después queda sonando. */
async function terminarDeOir(sintesis: SintesisFalsa, frase: string) {
  while (sintesis.sonando !== '' && frase.includes(sintesis.sonando)) {
    sintesis.terminar();
    await adelantar(0);
  }
}

describe('RF-44, casos 368, 369, 431 y 458: empezar el dictado', () => {
  it('368: se explica y, tras la espera de lectura, se dicta; la celda no se mueve otra vez', async () => {
    const { usuario, falso, anuncios, audio } = await enElDescanso();
    await usar(usuario, 'Confirmar');
    expect(anuncios).toEqual([t.T18]);
    expect(document.activeElement).toBe(t.area()); // 458
    await pasar(loQueTardaEnLeerse(t.T18) - 500);
    expect(anuncios).toEqual([t.T18]);
    await pasar(500);
    expect(anuncios).toEqual([t.T18, t23(3)]);
    expect(ordenes(falso)).toEqual([]);
    expect(audio.sonidos).toEqual([]);
    expect(t.encabezado().textContent).toBe('Módulo 0: dictado de puntos'); // P77
    expect(t.cuatroBotones()).toEqual([...t.CUATRO]);
  });

  it('368: en directa no se habla del espejo', async () => {
    const { usuario, anuncios } = await enElDescanso();
    await usuario.click(boton('Directa, sin espejo'));
    await pasar(5_000);
    anuncios.length = 0;
    await usar(usuario, 'Confirmar');
    await pasar(loQueTardaEnLeerse(t.T19));
    expect(anuncios).toEqual([t.T19, t23(3)]);
  });

  it('368: si la celda tarda más que la explicación, la consigna espera su `ack`, y los botones también', async () => {
    const { usuario, falso, sintesis, audio } = await conLaCeldaBajando(true);
    await pulsar(falso, 2);
    await terminarDeOir(sintesis, t.T18);
    await pasar(300);
    await pulsar(falso, 3);
    await usuario.click(boton('Siguiente'));
    await usuario.click(boton('Confirmar'));
    await pasar(100);
    expect(sintesis.dichas).not.toContain(t23(3));
    await confirmar(falso);
    await pasar(100);
    expect(sintesis.sonando).toBe(t23(3));
    expect(sintesis.dichas).not.toContain(t.T33);
    expect(audio.sonidos).toEqual([]);
    expect(ordenes(falso)).toEqual([0]);
    await pulsar(falso, 3);
    expect(audio.sonidos).toEqual(['clic', 'acierto']);
  });

  it('368: si la celda confirma antes, la consigna espera a que se lea la explicación', async () => {
    const { usuario, falso, anuncios } = await conLaCeldaBajando();
    await usar(usuario, 'Confirmar');
    await confirmar(falso);
    await pasar(loQueTardaEnLeerse(t.T18) - 700);
    expect(anuncios).toEqual([t.T18]);
    await pasar(700);
    expect(anuncios).toEqual([t.T18, t23(3)]);
  });

  it('369: si la bajada falla después de la explicación, se dice con la consigna', async () => {
    const { falso, sintesis } = await conLaCeldaBajando(true);
    await pulsar(falso, 2);
    await terminarDeOir(sintesis, t.T18);
    await pasar(100);
    expect(sintesis.sonando).toBe('');
    sintesis.terminaSola = true;
    sintesis.dichas.length = 0;
    await fallar(falso);
    await pasar(500);
    expect(sintesis.dichas.join(' ')).toBe(`${t.PUEDE_RESPONDER} ${t23(3)}`);
  });

  it.each(['antes', 'durante'])(
    '369: la falla de la bajada, %s de la explicación, se dice una vez con la consigna',
    async (cuando) => {
      const { usuario, falso, anuncios } = await conLaCeldaBajando();
      if (cuando === 'antes') await fallar(falso);
      await usar(usuario, 'Confirmar');
      if (cuando === 'durante') await fallar(falso);
      await pasar(loQueTardaEnLeerse(t.T18) + 300);
      const conLaFalla = `${t.PUEDE_RESPONDER} ${t23(3)}`;
      expect(anuncios).toEqual([t.T18, conLaFalla]);
      await usar(usuario, 'Repetir'); // ya se oyó: no se dice otra vez
      expect(anuncios).toEqual([t.T18, conLaFalla, t23(3)]);
      await pulsar(falso, 3);
      await pasar(3_000);
      expect(anuncios.at(-1)).toBe(t20(3, 4));
      expect(anuncios.join(' ').match(/no confirmó/g)).toHaveLength(1);
    },
  );

  it('428: con la voz, el nombre de un botón espera a la explicación y a la falla con su consigna', async () => {
    const { falso, sintesis } = await conLaCeldaBajando(true);
    await fallar(falso);
    await pulsar(falso, 2);
    await pasar(100);
    for (const frase of [t.T18, `${t.PUEDE_RESPONDER} ${t23(3)}`]) {
      // La voz dice cada mensaje por partes: el nombre espera a la última.
      while (!frase.endsWith(sintesis.sonando)) {
        expect(frase).toContain(sintesis.sonando);
        act(() => boton('Menú').focus());
        await pasar(50);
        act(() => boton('Menú').blur());
        sintesis.terminar();
        await pasar(50);
      }
      act(() => boton('Menú').focus());
      await pasar(50);
      expect(frase.endsWith(sintesis.sonando)).toBe(true);
      act(() => boton('Menú').blur());
      sintesis.terminar();
      await pasar(100);
    }
  });

  it('412 y 421: durante la espera, Repetir la empieza de nuevo; Siguiente y Confirmar no hacen nada', async () => {
    const { usuario, falso, anuncios } = await enElDescanso();
    await usar(usuario, 'Confirmar');
    await pasar(3_000);
    await usar(usuario, 'Siguiente', 'Confirmar', 'Repetir');
    expect(anuncios).toEqual([t.T18, t.T18]);
    await pasar(loQueTardaEnLeerse(t.T18) - 900);
    expect(anuncios).toEqual([t.T18, t.T18]);
    await pasar(900);
    expect(anuncios).toEqual([t.T18, t.T18, t23(3)]);
    expect(ordenes(falso)).toEqual([]);
  });

  it('389: otra orientación durante la explicación la dice como quedó', async () => {
    const { usuario, anuncios } = await enElDescanso();
    await usar(usuario, 'Confirmar');
    await usuario.click(boton('Directa, sin espejo'));
    await pasar(10_000);
    const dicho = anuncios.join(' ');
    expect(anuncios.at(-1)).toBe(t23(3));
    expect(dicho).toContain('Los botones van sin espejo');
    expect(dicho.slice(dicho.indexOf('Los botones van sin espejo'))).not.toContain('van en espejo');
    expect(dicho.match(/Marque el punto/g)).toHaveLength(1);
  });

  it('409: axe no encuentra fallos', async () => {
    await enElDictado();
    const { violations } = await axe.run(t.seccion());
    expect(violations).toEqual([]);
  });
});

describe('RF-44, casos 370, 371, 376, 384, 386, 387, 410, 446 y 464: responder al dictado', () => {
  it('370: clic, tono y, en un solo mensaje, el acierto y el punto que sigue; la celda no se mueve', async () => {
    const { falso, anuncios, audio } = await enElDictado();
    await presionar(falso, 3);
    expect(audio.sonidos).toEqual(['clic']);
    await soltar(falso, 3);
    expect(audio.sonidos).toEqual(['clic', 'acierto']);
    await pasar(200);
    expect(anuncios).toEqual([]); // el texto espera a su tono
    await pasar(200);
    await pulsar(falso, 4);
    await pasar(3_000);
    expect(anuncios).toEqual([t20(3, 4), t20(4, 5)]);
    expect(ordenes(falso)).toEqual([]);
  });

  it('371 y 376: el error dice lo que marcó y cuál era, sin esperar a la celda, que lo levanta', async () => {
    const { falso, anuncios, audio } = await enElDictado({ responderAck: true });
    cambiarOpciones(falso, { responderAck: false });
    await pulsar(falso, 2);
    expect(audio.sonidos).toEqual(['clic', 'otra vez']);
    expect(ordenes(falso)).toEqual([PUNTO_3]);
    await pasar(400);
    expect(anuncios).toEqual([t21(2, 3)]);
  });

  it('376 y 387: la respuesta es todo lo que se pulsó, aunque se soltara antes', async () => {
    const { falso, anuncios } = await enElDictado();
    await presionar(falso, 2, 3);
    await soltar(falso, 2);
    await presionar(falso, 5);
    await soltar(falso, 3, 5);
    await pasar(400);
    expect(anuncios[0]).toBe(
      'Marcó los puntos dos, tres y cinco. El que buscamos es solo el tres.',
    );
  });

  it('446: con el teclado, también', async () => {
    const { anuncios, audio } = await enElDictado();
    act(() => t.area().focus());
    tecla('keyDown', 's');
    tecla('keyUp', 's');
    await pasar(400);
    expect(audio.sonidos).toEqual(['clic', 'acierto']);
    expect(anuncios).toEqual([t20(3, 4)]);
    tecla('keyDown', 'f');
    tecla('keyDown', 'd');
    tecla('keyUp', 'f');
    tecla('keyDown', 's');
    tecla('keyUp', 'd');
    tecla('keyUp', 's');
    await pasar(400);
    expect(anuncios[1]).toBe(
      'Marcó los puntos uno, dos y tres. El que buscamos es solo el cuatro.',
    );
  });

  it('463: manda la última entrada que se presiona, con una sola respuesta', async () => {
    const { falso, anuncios, audio } = await enElDictado();
    act(() => t.area().focus());
    await presionar(falso, 5);
    tecla('keyDown', 's');
    await soltar(falso, 5);
    tecla('keyUp', 's');
    await pasar(3_000);
    expect(anuncios).toEqual([t20(3, 4)]);
    expect(audio.sonidos.filter((sonido) => sonido !== 'clic')).toEqual(['acierto']);
  });

  it('464: un `chord` sin `press` es la respuesta', async () => {
    const { falso, anuncios } = await enElDictado();
    falso.emitir({ t: 'chord', m: 0b100000 }); // en pizarra, el botón del 3
    await pasar(400);
    expect(anuncios).toEqual([t20(3, 4)]);
  });

  it('384: se ve qué punto marcar, sin su lugar ni su patrón', async () => {
    const { falso } = await enElDictado();
    expect(t.seccion().textContent).toContain(t23(3));
    expect(t.seccion().textContent).not.toMatch(/columna|abajo|derecha/);
    await pulsar(falso, 3);
    await pasar(400);
    expect(t.seccion().textContent).toContain(t23(4));
    expect(t.seccion().textContent).not.toContain(t23(3));
    expect(screen.queryByRole('region', { name: 'Celda virtual' })).toBeNull(); // 385
  });

  it('392: sin sonidos no hay clic ni tono, y el texto no espera', async () => {
    const { usuario, falso, anuncios, audio } = await enElDictado();
    await usuario.click(screen.getByRole('checkbox', { name: 'Reproducir clics y tonos' }));
    await pasar(1_000);
    anuncios.length = 0;
    await pulsar(falso, 3);
    await pasar(150);
    expect(anuncios).toEqual([t20(3, 4)]);
    expect(audio.sonidos).toEqual([]);
  });

  it('388: los segundos de cierre no cambian nada', async () => {
    const { usuario, falso, anuncios } = await enElDictado();
    await elegirTiempo(usuario, 5);
    await pasar(500);
    anuncios.length = 0;
    await pulsar(falso, 3);
    await pasar(400);
    expect(anuncios).toEqual([t20(3, 4)]);
  });

  it('408, 419, 420 y 442: Repetir conserva lo presionado; Siguiente y Confirmar no hacen nada', async () => {
    const { usuario, falso, anuncios } = await enElDictado();
    await presionar(falso, 3);
    await usar(usuario, 'Repetir', 'Siguiente', 'Confirmar');
    expect(anuncios).toEqual([t23(3), t.T33, t.T33]);
    await soltar(falso, 3);
    await pasar(400);
    expect(anuncios.at(-1)).toBe(t20(3, 4));
    expect(ordenes(falso)).toEqual([]);
  });

  it('389: otra orientación descarta lo presionado, la explica y repite la consigna; los aciertos siguen', async () => {
    const { usuario, falso, anuncios } = await enElDictado();
    await pulsar(falso, 3);
    await pasar(3_000);
    anuncios.length = 0;
    await presionar(falso, 2);
    await usuario.click(boton('Directa, sin espejo'));
    await soltar(falso, 2);
    await pasar(6_000);
    expect(anuncios.join(' ')).toMatch(/Los botones van sin espejo.*Marque el punto cuatro\.$/);
    expect(ordenes(falso)).toEqual([]);
    falso.presionarPunto(4);
    falso.soltarPunto(4);
    await pasar(400);
    expect(anuncios.at(-1)).toBe(t20(4, 5));
  });

  it('433: el foco se queda donde estaba al responder', async () => {
    const { falso } = await enElDictado();
    act(() => boton('Repetir').focus());
    await pulsar(falso, 3);
    await pasar(400);
    expect(document.activeElement).toBe(boton('Repetir'));
  });
});

describe('RF-44, casos 411 y 466: lo que se pulsa antes de oír la consigna', () => {
  it('466: entre el acierto y su texto no cuenta ni suena, y el grupo se ignora entero', async () => {
    const { falso, anuncios, audio } = await enElDictado();
    await pulsar(falso, 3);
    audio.notas.length = 0;
    await presionar(falso, 4);
    await pasar(400);
    expect(anuncios).toEqual([t20(3, 4)]);
    await presionar(falso, 4, 5); // ya se publicó, pero el grupo empezó antes
    await soltar(falso, 4, 5);
    await pasar(1_000);
    expect(anuncios).toHaveLength(1);
    expect(audio.sonidos).toEqual([]);
    await pulsar(falso, 4);
    await pasar(400);
    expect(anuncios.at(-1)).toBe(t20(4, 5));
  });

  it('466: con la voz, cuenta desde que empieza a oírse, no cuando termina', async () => {
    const { falso, audio, sintesis } = await enElDictadoConVoz();
    await pulsar(falso, 3);
    await pasar(400);
    expect(t20(3, 4).startsWith(sintesis.sonando)).toBe(true);
    audio.notas.length = 0;
    await pulsar(falso, 4);
    expect(audio.sonidos).toEqual(['clic', 'acierto']);
  });

  it('368: el botón que se pulsa al empezar la consigna, tras la espera, tampoco', async () => {
    const { falso, sintesis, audio } = await conLaCeldaBajando(true);
    await confirmar(falso);
    await pulsar(falso, 2);
    await pasar(100);
    sintesis.empiezaSola = false;
    await terminarDeOir(sintesis, t.T18);
    await pasar(50); // la consigna ya se pidió, y todavía no empieza
    await presionar(falso, 3);
    expect(audio.sonidos).toEqual([]);
    sintesis.empiezaSola = true;
    sintesis.empezar();
    await pasar(100);
    expect(sintesis.sonando).toBe(t23(3));
    await soltar(falso, 3);
    expect(audio.sonidos).toEqual([]);
    await pulsar(falso, 3);
    expect(audio.sonidos).toEqual(['clic', 'acierto']);
  });

  it('466: Repetir la consigna que ya se oyó no protege: se puede responder enseguida', async () => {
    const { falso, anuncios, audio } = await enElDictado();
    usarEnseguida(boton('Repetir'));
    await pulsar(falso, 3);
    expect(audio.sonidos).toEqual(['clic', 'acierto']);
    await pasar(500);
    expect(anuncios.at(-1)).toBe(t20(3, 4));
  });

  it('371: desde el error hasta la invitación a comparar, tampoco', async () => {
    const { falso, audio } = await enElDictado();
    cambiarOpciones(falso, { responderAck: false });
    await pulsar(falso, 2);
    await pasar(1_000);
    audio.notas.length = 0;
    await pulsar(falso, 3);
    expect(audio.sonidos).toEqual([]);
    expect(ordenes(falso)).toEqual([PUNTO_3]);
  });
});

describe('RF-44: el resultado no se pierde en el dictado', () => {
  it('un ajuste antes de que salga «Correcto…» no lo quita, y el tono no se repite', async () => {
    const { usuario, falso, anuncios, audio } = await enElDictado();
    await pulsar(falso, 3);
    await usuario.click(boton('Directa, sin espejo'));
    await pasar(6_000);
    expect(anuncios.join(' ')).toContain(t20(3, 4));
    expect(anuncios.join(' ').match(/Correcto/g)).toHaveLength(1);
    expect(audio.sonidos).toEqual(['clic', 'acierto']);
  });

  it('421: si se calló todo antes de oír la consigna, el primer botón la pide y el siguiente cuenta', async () => {
    const { falso, anuncios, audio } = await enElDictado();
    await pulsar(falso, 3);
    act(() => void window.dispatchEvent(new Event('pagehide')));
    await pasar(1_000);
    expect(anuncios).toEqual([]);
    audio.notas.length = 0;
    await pulsar(falso, 4);
    await pasar(400);
    expect(audio.sonidos).toEqual([]);
    expect(anuncios).toEqual([t20(3, 4)]);
    await pulsar(falso, 4);
    await pasar(400);
    expect(anuncios.at(-1)).toBe(t20(4, 5));
  });
});

describe('RF-44, casos 398, 400, 403 y 404: perder el dispositivo al responder', () => {
  it('400 y 398: asegura que la celda baje y repite la consigna; lo presionado se olvida', async () => {
    const { usuario, falso, anuncios, audio } = await enElDictado();
    await pulsar(falso, 3);
    await pasar(3_000);
    await presionar(falso, 2);
    anuncios.length = 0;
    audio.notas.length = 0;
    falso.desconectarCable();
    await pasar(1_200);
    soltarPunto(falso, 2);
    await usuario.click(boton('Reconectar'));
    await pasar(2_500);
    expect(anuncios.slice(-2)).toEqual(['Dispositivo listo.', t23(4)]);
    expect(ordenes(falso)).toEqual([0]);
    expect(audio.sonidos).toEqual([]);
    await pulsar(falso, 4);
    await pasar(400);
    expect(anuncios.at(-1)).toBe(t20(4, 5));
  });

  it('403 y 404: tras un reinicio, el botón apoyado no responde al soltarlo', async () => {
    const { falso, anuncios, audio } = await enElDictado();
    falso.reiniciar();
    await presionar(falso, 2);
    await pasar(2_500);
    audio.notas.length = 0;
    await soltar(falso, 2);
    await pasar(1_000);
    expect(anuncios.at(-1)).toBe(t23(3));
    expect(audio.sonidos).toEqual([]);
    expect(ordenes(falso)).toEqual([0]);
  });

  it('403: con F sostenida durante un reinicio, soltarla no responde; la siguiente tecla sí', async () => {
    const { falso, anuncios, audio } = await enElDictado();
    act(() => t.area().focus());
    tecla('keyDown', 'f');
    falso.reiniciar();
    await pasar(2_500);
    audio.notas.length = 0;
    tecla('keyUp', 'f');
    await pasar(500);
    expect(anuncios.at(-1)).toBe(t23(3));
    expect(audio.sonidos).toEqual([]);
    tecla('keyDown', 's');
    tecla('keyUp', 's');
    await pasar(400);
    expect(anuncios.at(-1)).toBe(t20(3, 4));
  });
});

describe('RF-44, casos 317, 405, 422 y 424: dejar el dictado a la mitad', () => {
  it('424 y 432: Menú y seguir repite la consigna, sin mover la celda de más, y el foco va al área', async () => {
    const { usuario, falso, anuncios, audio } = await enElDictado();
    await presionar(falso, 2);
    await usar(usuario, 'Menú');
    await soltar(falso, 2);
    await pulsar(falso, 3);
    audio.notas.length = 0;
    await usar(usuario, 'Confirmar');
    expect(anuncios.at(-1)).toBe(t23(3));
    expect(document.activeElement).toBe(t.area());
    await pulsar(falso, 3);
    await pasar(400);
    expect(anuncios.at(-1)).toBe(t20(3, 4));
  });

  it('422: Menú durante la explicación la detiene; al seguir se explica otra vez y después se dicta', async () => {
    const { usuario, anuncios } = await enElDescanso();
    await usar(usuario, 'Confirmar', 'Menú');
    await pasar(10_000);
    expect(anuncios).toEqual([t.T18, t.T31]);
    await usar(usuario, 'Confirmar');
    await pasar(loQueTardaEnLeerse(t.T18));
    expect(anuncios.slice(2)).toEqual([t.T18, t23(3)]);
  });

  it('405 y 317: otro módulo baja la celda; al volver sigue en el mismo punto', async () => {
    const { usuario, falso, anuncios } = await enElDictado();
    await pulsar(falso, 3);
    await pasar(3_000);
    await usuario.click(boton(/^Módulo 1/));
    await pasar(500);
    expect(anuncios.at(-1)).toBe(t.ENTRADA_AL_1);
    await usuario.click(boton(/^Módulo 0/));
    await pasar(1_000);
    expect(anuncios.at(-1)).toBe(t23(4));
    expect(document.activeElement).toBe(t.encabezado());
  });

  it('317 y P77: con la voz, al volver dice la parte y después la consigna', async () => {
    const { usuario, sintesis } = await enElDictadoConVoz();
    sintesis.terminaSola = true;
    await usuario.click(boton(/^Módulo 1/));
    await pasar(1_000);
    sintesis.dichas.length = 0;
    await usuario.click(boton(/^Módulo 0/));
    await pasar(2_000);
    expect(sintesis.dichas.slice(-2)).toEqual(['Volvió al módulo 0: dictado de puntos.', t23(3)]);
  });
});
