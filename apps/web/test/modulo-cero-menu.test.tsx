// RF-44: Menú, la pausa, el cambio de módulo y la salida con el módulo 0. Los números son los de los casos
// aprobados. Las reglas están probadas en `braille-core`: aquí, lo que se oye, dónde queda el foco y lo que se
// le ordena a la celda.
import { act, cleanup, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { usarRelojSimulado } from './ayudas';
import * as t from './ayudas-cajetin';
import { enElCajetin, enElCajetinConVoz, usar } from './ayudas-cajetin';
import {
  cambiarOpciones,
  confirmar,
  escribiendo,
  fallar,
  ordenes,
  pasar,
  presionar,
  pulsar,
  soltar,
} from './ayudas-escritura';
import { boton } from './ayudas-modulo';
import { instalarAudio } from './audio-falso';
import { conDispositivo, llenarYEnviar, vencer } from './ayudas-sesion';
import { instalarSintesis, SintesisFalsa } from './sintesis-falsa';

usarRelojSimulado();
vi.setConfig({ testTimeout: 20_000 });

afterEach(() => {
  cleanup();
  localStorage.clear();
  vi.unstubAllGlobals();
});

const SIN_CONFIRMAR = { responderAck: false };
const encabezadoDeModulos = () => screen.getByRole('heading', { name: 'Módulos' });
const esElActual = (nombre: RegExp) => boton(nombre).getAttribute('aria-current') === 'true';

describe('RF-44: Menú', () => {
  it('422 y 433: pregunta sin mover la celda ni el foco, y los botones de puntos no cuentan', async () => {
    const { usuario, falso, audio, anuncios } = await enElCajetin('prueba', {}, { audio: true });
    await presionar(falso, 2);
    await pasar(300);
    audio.notas.length = 0;
    anuncios.length = 0;
    await usar(usuario, 'Menú');
    expect(anuncios).toEqual([t.T31]);
    expect(document.activeElement).toBe(boton('Menú'));
    await soltar(falso, 2); // lo que tenía presionado se descarta
    await pulsar(falso, 5);
    await pasar(500);
    expect(anuncios).toEqual([t.T31]);
    expect(audio.sonidos).toEqual([]);
    expect(ordenes(falso)).toEqual([]);
  });

  it('422: si la celda se movía, su confirmación no publica nada; al seguir se levanta otra vez', async () => {
    const { usuario, falso, anuncios } = await enElCajetin('punto 1');
    cambiarOpciones(falso, SIN_CONFIRMAR);
    await usuario.click(boton('Siguiente'));
    await pasar(100);
    await usuario.click(boton('Menú'));
    await pasar(200);
    await confirmar(falso);
    await pasar(1_500);
    expect(anuncios).toEqual([t.T31]);
    expect(ordenes(falso)).toEqual([2]);
    await usuario.click(boton('Confirmar'));
    await pasar(200);
    expect(ordenes(falso)).toEqual([2, 2]);
    expect(anuncios).toEqual([t.T31]); // no invita a tocar antes del ack
    await confirmar(falso);
    await pasar(500);
    expect(anuncios).toEqual([t.T31, t.PUNTO_2]);
  });

  it('423: Siguiente alterna, Repetir relee y Menú otra vez da T33', async () => {
    const { usuario, falso, anuncios } = await enElCajetin('punto 3');
    await usar(usuario, 'Menú', 'Siguiente', 'Repetir', 'Menú', 'Siguiente');
    expect(anuncios).toEqual([t.T31, t.T31_SALIR, t.T31_SALIR, t.T33, t.T31]);
    expect(ordenes(falso)).toEqual([]);
  });

  it('424 y 432: seguir practicando vuelve al mismo paso, y el foco se queda en Confirmar', async () => {
    const { usuario, falso, anuncios } = await enElCajetin('punto 3');
    await usar(usuario, 'Menú', 'Confirmar');
    expect(ordenes(falso)).toEqual([4]);
    expect(anuncios).toEqual([t.T31, t.PUNTO_3_COMPLETO]);
    expect(document.activeElement).toBe(boton('Confirmar'));
    await usar(usuario, 'Siguiente');
    expect(anuncios.at(-1)).toBe(t.PUNTO_4);
  });

  it('439: un roce en la pregunta relee la opción, cuando ya no se oye nada', async () => {
    const { usuario, falso, sintesis } = await enElCajetinConVoz('punto 1');
    sintesis.terminaSola = true;
    await usar(usuario, 'Menú', 'Siguiente');
    sintesis.dichas.length = 0;
    sintesis.terminaSola = false;
    await pulsar(falso, 4);
    await pasar(100);
    expect(sintesis.dichas).toEqual([t.T31_SALIR]);
    await pulsar(falso, 4); // todavía suena
    await pasar(100);
    expect(sintesis.dichas).toEqual([t.T31_SALIR]);
  });
});

describe('RF-44: salir por Menú', () => {
  it('425: T32, el foco en la lista antes del aviso, la celda baja y el módulo 0 queda en pausa', async () => {
    const { usuario, falso, audio, anuncios } = await enElCajetin('punto 3', {}, { audio: true });
    await usar(usuario, 'Menú', 'Siguiente');
    anuncios.length = 0;
    const focos: string[] = [];
    new MutationObserver(() => focos.push(document.activeElement?.textContent ?? '')).observe(
      screen.getByRole('status'),
      { childList: true, characterData: true, subtree: true },
    );
    await usar(usuario, 'Confirmar');
    expect(anuncios).toEqual([t.T32]);
    expect(new Set(focos)).toEqual(new Set(['Módulos']));
    expect(document.activeElement).toBe(encabezadoDeModulos());
    expect(ordenes(falso)).toEqual([0]);
    expect(t.cuatroBotones()).toEqual([]);
    expect(esElActual(/^Módulo 0/)).toBe(true);
    await pulsar(falso, 1);
    await pasar(1_500);
    expect(audio.sonidos).toEqual([]);
    expect(anuncios).toEqual([t.T32]);
  });

  it('425: si se estaba moviendo, baja al terminar; si no confirma, se avisa después de T32', async () => {
    const { usuario, falso, sintesis } = await enElCajetinConVoz('punto 1');
    cambiarOpciones(falso, SIN_CONFIRMAR);
    await usuario.click(boton('Siguiente'));
    await pasar(100);
    for (const nombre of ['Menú', 'Siguiente', 'Confirmar']) await usuario.click(boton(nombre));
    await pasar(100);
    expect(ordenes(falso)).toEqual([2]);
    await confirmar(falso);
    await pasar(50);
    expect(ordenes(falso)).toEqual([2, 0]);
    expect(sintesis.sonando).toBe(t.T32);
    await fallar(falso);
    await pasar(200);
    expect(sintesis.sonando).toBe(t.T32);
    sintesis.terminar();
    await pasar(100);
    expect(sintesis.sonando).toBe(t.NO_BAJO);
  });

  it('407: en pausa, la tecla Repetir del dispositivo relee T32', async () => {
    const { usuario, falso, anuncios } = await enElCajetin('punto 3');
    await usar(usuario, 'Menú', 'Siguiente', 'Confirmar');
    await pasar(500);
    anuncios.length = 0;
    act(() => falso.emitir({ t: 'key', k: 'repeat' }));
    await pasar(500);
    expect(anuncios).toEqual([t.T32]);
    expect(ordenes(falso)).toEqual([0]);
  });

  it('317 y 425: elegirlo otra vez lo reanuda donde iba: primero levanta y después dice', async () => {
    const { usuario, falso, anuncios } = await enElCajetin('punto 3');
    await usar(usuario, 'Menú', 'Siguiente', 'Confirmar');
    anuncios.length = 0;
    cambiarOpciones(falso, SIN_CONFIRMAR);
    await usuario.click(boton(/^Módulo 0/));
    await pasar(200);
    expect(document.activeElement).toBe(t.encabezado());
    expect(ordenes(falso)).toEqual([0, 4]);
    expect(anuncios).toEqual([]);
    await confirmar(falso);
    await pasar(500);
    expect(anuncios).toEqual([t.PUNTO_3_COMPLETO]);
  });

  it('426: desde la entrada sale sin preguntar, y al volver se oye T1', async () => {
    const { usuario, falso, anuncios } = await enElCajetin();
    await usar(usuario, 'Menú');
    expect(anuncios).toEqual([t.T32]);
    expect(document.activeElement).toBe(encabezadoDeModulos());
    await usuario.click(boton(/^Módulo 0/));
    await pasar(500);
    expect(anuncios).toEqual([t.T32, t.T1]);
    expect(ordenes(falso).every((m) => m === 0)).toBe(true);
  });
});

describe('RF-44: cambiar de módulo', () => {
  it('316 y 405: al elegir el 1 la celda baja y se oye lo de hoy; nada tardío cambia el otro módulo', async () => {
    const { usuario, falso, anuncios } = await enElCajetin('punto 1');
    cambiarOpciones(falso, SIN_CONFIRMAR);
    await usuario.click(boton('Siguiente'));
    await pasar(100);
    await usuario.click(boton(/^Módulo 1/));
    await pasar(200);
    expect(ordenes(falso)).toEqual([2]);
    await confirmar(falso); // el punto 2, que ya no se presenta
    await pasar(100);
    expect(ordenes(falso)).toEqual([2, 0]); // baja cuando termina ese movimiento
    await confirmar(falso);
    await pasar(1_500);
    expect(anuncios).toEqual([t.ENTRADA_AL_1]);
    expect(t.cuatroBotones()).toEqual([]);
    expect(esElActual(/^Módulo 1/)).toBe(true);
    expect(boton('Presentar la letra')).toBeTruthy();
  });

  it('405: si no confirma que bajó, se avisa después de la entrada', async () => {
    const { usuario, falso, sintesis } = await enElCajetinConVoz('punto 1');
    cambiarOpciones(falso, SIN_CONFIRMAR);
    await usuario.click(boton(/^Módulo 1/));
    await pasar(100);
    await fallar(falso);
    await pasar(100);
    expect(sintesis.sonando).toBe(t.ENTRADA_AL_1);
    sintesis.terminar();
    await pasar(100);
    expect(sintesis.dichas).toEqual([t.ENTRADA_AL_1, t.NO_BAJO]);
    act(() => boton(/^Módulo 2/).focus()); // el nombre no lo corta (caso 428)
    await pasar(100);
    expect(sintesis.sonando).toBe(t.NO_BAJO);
    sintesis.terminar();
    await pasar(100);
    expect(sintesis.sonando).toBe('Módulo 2, cerrado');
  });

  it('405 y 425: si el aviso de que no bajó esperaba al elegir otro módulo, se oye tras la entrada', async () => {
    const { usuario, falso, sintesis } = await enElCajetinConVoz('punto 1');
    cambiarOpciones(falso, SIN_CONFIRMAR);
    for (const nombre of ['Menú', 'Siguiente', 'Confirmar']) await usuario.click(boton(nombre));
    await pasar(100);
    await fallar(falso);
    await pasar(100);
    expect(sintesis.sonando).toBe(t.T32); // el aviso espera
    sintesis.dichas.length = 0;
    await usuario.click(boton(/^Módulo 1/));
    await pasar(100);
    expect(sintesis.sonando).toBe(t.ENTRADA_AL_1);
    sintesis.terminar();
    await pasar(100);
    expect(sintesis.dichas).toEqual([t.ENTRADA_AL_1, t.NO_BAJO]);
  });

  it('317: al volver del módulo 1 sigue en la forma donde iba, con el foco en su encabezado', async () => {
    const { usuario, falso, anuncios } = await enElCajetin('primera forma');
    await usuario.click(boton(/^Módulo 1/));
    await pasar(500);
    await usuario.click(boton(/^Módulo 0/));
    await pasar(500);
    expect(ordenes(falso)).toEqual([0, 7]);
    expect(anuncios).toEqual([t.ENTRADA_AL_1, t.T38]);
    expect(document.activeElement).toBe(t.encabezado());
    expect(screen.queryByRole('region', { name: 'Presentación de letras' })).toBeNull();
  });

  it('317 y 462: elegirlo mientras se practica repite qué hacer, sin mover el foco del módulo', async () => {
    const { usuario, falso, anuncios } = await enElCajetin('punto 3');
    await usuario.click(boton(/^Módulo 0/));
    await pasar(500);
    expect(anuncios).toEqual([t.PUNTO_3_COMPLETO]);
    expect(ordenes(falso)).toEqual([]); // ya está arriba y confirmada
    expect(document.activeElement).toBe(boton(/^Módulo 0/));
  });

  it('405: un botón presionado al cambiar no marca la letra hasta soltarlo', async () => {
    const letras = await escribiendo();
    await letras.usuario.click(boton(/^Módulo 0/));
    await pasar(300);
    await presionar(letras.falso, 1);
    await letras.usuario.click(boton(/^Módulo 1/));
    await pasar(300);
    await soltar(letras.falso, 1);
    await pasar(5_000);
    expect(letras.anuncios.filter((a) => a.startsWith('Correcto'))).toEqual([]);
    await pulsar(letras.falso, 1);
    await pasar(4_000);
    expect(letras.anuncios.at(-1)).toMatch(/^Correcto: la a\./);
  });

  it('318: el módulo 2 sigue cerrado, como hoy', async () => {
    const { usuario, falso, anuncios } = await enElCajetin('punto 3');
    await usuario.click(boton(/^Módulo 2/));
    await pasar(500);
    expect(anuncios).toEqual(['Módulo 2 cerrado. Se abre al aprobar el módulo 1.']);
    expect(ordenes(falso)).toEqual([]);
    expect(t.cuatroBotones()).toEqual(t.CUATRO);
  });

  it('319: al recargar empieza de nuevo', async () => {
    await enElCajetin('punto 3');
    cleanup();
    vi.unstubAllGlobals();
    const { anuncios } = await enElCajetin('entrada');
    expect(t.region()).toBe(t.T1);
    expect(anuncios).toEqual([]);
  });

  it('316: las letras conservan su avance al ir y volver', async () => {
    const { usuario, anuncios } = await escribiendo();
    await usuario.click(boton(/^Módulo 0/));
    await pasar(500);
    await usuario.click(boton(/^Módulo 1/));
    await pasar(500);
    expect(anuncios.at(-1)).toBe('Módulo 1, Serie 1: de la a a la jota. Escriba la a.');
    expect(screen.getByRole('application')).toBeTruthy();
  });
});

describe('RF-44 y RF-56: cerrar la sesión con el módulo 0', () => {
  const PREGUNTA = '¿Quiere cerrar la sesión? Si la cierra, perderá su avance en el ejercicio.';
  const pregunta = () => screen.queryByRole('group', { name: PREGUNTA });

  async function enElPaso(paso: t.PasoDelCajetin, opciones?: Parameters<typeof conDispositivo>[0]) {
    const todo = await conDispositivo(opciones);
    await todo.usuario.click(boton(/^Módulo 0/));
    await pasar(400);
    await usar(todo.usuario, ...t.HASTA[paso]);
    return todo;
  }

  it('406: con un punto presentado se hace la misma pregunta que con las letras', async () => {
    const { usuario } = await enElPaso('punto 1');
    await usuario.click(boton('Cerrar sesión'));
    await pasar(200);
    expect(pregunta()).not.toBeNull();
    await usuario.click(boton('Seguir practicando'));
    expect(t.cuatroBotones()).toEqual(t.CUATRO);
  });

  it('406: los seis juntos no son avance, y cierra sin preguntar', async () => {
    const { usuario } = await enElPaso('los seis, descritos');
    await usuario.click(boton('Cerrar sesión'));
    await pasar(200);
    expect(pregunta()).toBeNull();
  });

  it('406: ni un punto o una forma sin punto presentado: saltar las fallas de la celda no es avance', async () => {
    const { usuario, falso } = await enElPaso('los seis, descritos');
    cambiarOpciones(falso, SIN_CONFIRMAR);
    for (let punto = 1; punto <= 6; punto += 1) {
      await usuario.click(boton('Siguiente'));
      await pasar(100);
      await fallar(falso);
      await pasar(300);
    }
    await usuario.click(boton('Siguiente')); // la primera forma
    await pasar(100);
    await confirmar(falso);
    await pasar(300);
    expect(t.region()).toBe(t.T38);
    await usuario.click(boton('Cerrar sesión'));
    await pasar(200);
    expect(pregunta()).toBeNull();
  });

  it.each([
    ['acertar', 2],
    ['equivocarse', 5],
  ])('406: sin ningún punto presentado, %s al buscar ya es avance', async (_que, punto) => {
    t.conElOrdenFijo();
    instalarAudio();
    const { usuario, falso } = await enElPaso('los seis, descritos');
    cambiarOpciones(falso, SIN_CONFIRMAR);
    for (let cual = 1; cual <= 6; cual += 1) {
      await usuario.click(boton('Siguiente'));
      await pasar(100);
      await fallar(falso);
      await pasar(300);
    }
    cambiarOpciones(falso, { responderAck: true });
    await usar(usuario, 'Confirmar', 'Confirmar', 'Confirmar', 'Siguiente', 'Confirmar');
    await pasar(t.loQueTardaEnLeerse(t.T10A) + 600);
    expect(t.region()).toBe(t.T10B);
    await pulsar(falso, punto);
    await usuario.click(boton('Cerrar sesión'));
    await pasar(200);
    expect(pregunta()).not.toBeNull();
  });

  it('406: un punto que está arriba pero todavía no se oye no es avance', async () => {
    const sintesis = instalarSintesis(new SintesisFalsa());
    sintesis.terminaSola = true;
    const { usuario } = await enElPaso('los seis, descritos', { modo: 'voz' });
    sintesis.empiezaSola = false; // el navegador todavía no hace sonar el paso
    await usuario.click(boton('Siguiente'));
    await pasar(200);
    expect(sintesis.sonando).toBe(t.T2);
    await usuario.click(boton('Cerrar sesión'));
    await pasar(200);
    expect(pregunta()).toBeNull();
  });

  it('406: con otro módulo a la vista, el avance del módulo 0 también cuenta', async () => {
    const { usuario } = await enElPaso('punto 1');
    await usuario.click(boton(/^Módulo 1/));
    await pasar(300);
    await usuario.click(boton('Cerrar sesión'));
    await pasar(200);
    expect(pregunta()).not.toBeNull();
  });

  describe('191: si la sesión vence, al entrar otra vez el foco vuelve', () => {
    it('al encabezado del módulo 0, sin repetir ni mover nada', async () => {
      const { api, usuario, falso } = await enElPaso('punto 3');
      falso.recibidos.length = 0;
      await vencer(api);
      await llenarYEnviar(usuario);
      expect(document.activeElement).toBe(t.encabezado());
      expect(t.seccion().textContent).toMatch(/Punto 3: /);
      expect(ordenes(falso)).toEqual([]);
    });

    it('en pausa, al de la lista; y sin el dispositivo, a «Dispositivo», porque la lista no está', async () => {
      const { api, usuario, falso } = await enElPaso('punto 1');
      await usar(usuario, 'Menú', 'Siguiente', 'Confirmar');
      await vencer(api);
      await llenarYEnviar(usuario);
      expect(document.activeElement).toBe(encabezadoDeModulos());

      await vencer(api);
      falso.desconectarCable();
      await pasar(1_500);
      expect(screen.queryByRole('heading', { name: 'Módulos' })).toBeNull();
      await llenarYEnviar(usuario);
      expect(document.activeElement).toBe(screen.getByRole('heading', { name: 'Dispositivo' }));
    });
  });
});
