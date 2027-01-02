// RF-44: lo que pasa cuando se cruzan dos cosas en el módulo 0: algo que falta decir o que se mueve, y otra que
// la persona hace entretanto. Los números son los de los casos aprobados, y los textos se copian de ellos.
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { App } from '../src/App';
import { instalarAudio } from './audio-falso';
import {
  conElRelojQuieto,
  conectarDispositivo,
  registrarCadaAnuncio,
  simularSerial,
  usarRelojSimulado,
  type Usuario,
} from './ayudas';
import * as t from './ayudas-cajetin';
import { HASTA, enElCajetin, enElCajetinConVoz, usar, usarOyendo } from './ayudas-cajetin';
import {
  cambiarOpciones,
  confirmar,
  elegirTiempo,
  escribiendo,
  fallar,
  ordenes,
  pasar,
  presionar,
  pulsar,
  soltar,
} from './ayudas-escritura';
import { boton, montar } from './ayudas-modulo';
import { conDispositivo, llenarYEnviar, vencer } from './ayudas-sesion';
import { SintesisFalsa, instalarSintesis } from './sintesis-falsa';

usarRelojSimulado();
vi.setConfig({ testTimeout: 30_000 });

afterEach(() => {
  cleanup();
  localStorage.clear();
  vi.unstubAllGlobals();
});

const SIN_CONFIRMAR = { responderAck: false };
const LISTO = 'Dispositivo listo.';
const PARA_SEGUIR = 'Para continuar, pulse Confirmar.';
const casilla = (name: string) => screen.getByRole<HTMLInputElement>('checkbox', { name });
const casillaDeNumeros = () => casilla('Decir el número de cada punto');
const casillaDeSonidos = () => casilla('Reproducir clics y tonos');
const modulo = (cual: 0 | 1 | 2) => boton(new RegExp(`^Módulo ${cual}`));
const veces = (dichas: readonly string[], texto: string) =>
  dichas.filter((d) => d === texto).length;

/** Todo lo que falta se dice hasta el final. */
async function terminarTodo(sintesis: SintesisFalsa, ms = 2_000) {
  sintesis.terminaSola = true;
  if (sintesis.sonando) sintesis.terminar();
  await pasar(ms);
}
const salirDeLaPagina = () => act(() => void window.dispatchEvent(new Event('pagehide')));
const salirPorMenu = (usuario: Usuario) => usar(usuario, 'Menú', 'Siguiente', 'Confirmar');

/** Los ajustes y las elecciones que no mueven la celda ni sacan del paso. */
const SIN_SALIR_DEL_PASO: [string, (usuario: Usuario) => Promise<unknown>][] = [
  ['apagar los números', (u) => u.click(casillaDeNumeros())],
  ['apagar los sonidos', (u) => u.click(casillaDeSonidos())],
  ['cambiar el tiempo', (u) => elegirTiempo(u, 5)],
  ['cambiar la orientación', (u) => u.click(boton('Directa, sin espejo'))],
  ['elegir la misma orientación', (u) => u.click(boton('Pizarra, en espejo'))],
  ['elegir un módulo cerrado', (u) => u.click(modulo(2))],
  ['pasar al lector', (u) => u.click(boton('Usar mi lector de pantalla'))],
];

describe('RF-44, casos 317, 403 y 462: elegir el módulo 0 mientras la placa se reinicia', () => {
  const sinSaludar = { responderHello: false };

  it('lo que estaba arriba deja de verse hasta que se confirme; los botones y el foco siguen', async () => {
    const { falso } = await enElCajetin('punto 3');
    act(() => boton('Siguiente').focus());
    expect(t.seccion().textContent).toMatch(/Punto 3: /);
    cambiarOpciones(falso, sinSaludar);
    falso.reiniciar();
    await pasar(300);
    expect(t.seccion().textContent).not.toMatch(/Punto 3: /);
    expect(t.cuatroBotones()).toEqual(t.CUATRO);
    expect(document.activeElement).toBe(boton('Siguiente'));
  });

  it.each(['el módulo 0', 'el módulo 1', 'la pausa'])(
    'desde %s, no invita a tocar ni ordena nada; al volver, primero el ack',
    async (desde) => {
      const { usuario, falso, anuncios } = await enElCajetin('punto 3');
      if (desde === 'el módulo 1') await usuario.click(modulo(1));
      if (desde === 'la pausa') await salirPorMenu(usuario);
      await pasar(1_000);
      cambiarOpciones(falso, { ...sinSaludar, ...SIN_CONFIRMAR });
      falso.reiniciar();
      await pasar(300);
      anuncios.length = 0;
      falso.recibidos.length = 0;
      await usuario.click(modulo(0));
      await pasar(500);
      expect(anuncios).toEqual([]);
      expect(ordenes(falso)).toEqual([]);
      // Vuelve a donde estaba: elegirlo mientras tanto no contó.
      cambiarOpciones(falso, { responderHello: true, responderAck: true });
      await pasar(4_000);
      const enElCero = desde === 'el módulo 0';
      // Lo que se rehace es lo de ese lugar: en la pausa, bajar la celda.
      expect(ordenes(falso)).toEqual({ 'el módulo 0': [4], 'la pausa': [0] }[desde] ?? []);
      expect(t.cuatroBotones()).toEqual(enElCero ? t.CUATRO : []);
      if (enElCero) expect(anuncios).toEqual([LISTO, t.PUNTO_3_COMPLETO]);
      if (desde === 'la pausa') expect(anuncios.at(-1)).toBe(t.T32);
      if (desde === 'el módulo 1') {
        expect(modulo(1).getAttribute('aria-current')).toBe('true');
        expect(anuncios.join()).not.toMatch(/Módulo 0|Toque la celda/);
      }
    },
  );
});

describe('RF-44, caso 421: Siguiente y Confirmar antes de que la instrucción se publique', () => {
  it.each([
    ['los seis', 'entrada', 'Confirmar', 0b111111, t.T36],
    ['un punto', 'los seis, descritos', 'Siguiente', 1, t.T2],
    ['una forma', 'punto 6', 'Siguiente', 7, t.T38],
  ] as const)(
    'con la voz, %s: no adelantan, no cortan lo que se oye y no dan T33',
    async (_que, paso, accion, mascara, instruccion) => {
      const { usuario, falso, sintesis } = await enElCajetinConVoz(paso);
      cambiarOpciones(falso, SIN_CONFIRMAR);
      await usar(usuario, accion);
      await usuario.click(boton('Directa, sin espejo'));
      await pasar(100);
      await confirmar(falso);
      await pasar(100);
      const sonaba = sintesis.sonando;
      expect(sonaba).not.toBe('');
      await usar(usuario, 'Siguiente', 'Confirmar');
      expect(sintesis.sonando).toBe(sonaba);
      await terminarTodo(sintesis);
      expect(ordenes(falso)).toEqual([mascara]);
      expect(sintesis.dichas.at(-1)).toBe(instruccion);
      expect(sintesis.dichas).not.toContain(t.T33);
      cambiarOpciones(falso, { responderAck: true });
      await usar(usuario, 'Siguiente'); // ya se publicó: avanza
      expect(sintesis.dichas.at(-1)).not.toBe(instruccion);
      expect(sintesis.dichas).not.toContain(t.T33);
    },
  );

  it('con el lector, igual', async () => {
    const { usuario, falso, anuncios } = await enElCajetin('los seis, descritos');
    cambiarOpciones(falso, SIN_CONFIRMAR);
    await usar(usuario, 'Siguiente');
    await usuario.click(boton('Directa, sin espejo'));
    await pasar(100);
    await confirmar(falso);
    // Los dos clics seguidos, sin que pase el tiempo: entre los de `usuario` la instrucción alcanza a salir.
    fireEvent.click(boton('Siguiente'));
    fireEvent.click(boton('Confirmar'));
    expect(anuncios).not.toContain(t.T2);
    await pasar(1_500);
    expect(ordenes(falso)).toEqual([1]);
    expect(anuncios.at(-1)).toBe(t.T2);
    expect(anuncios).not.toContain(t.T33);
  });

  it('una descripción que todavía no se publica tampoco se salta', async () => {
    const { usuario, falso, sintesis } = await enElCajetinConVoz('primera forma');
    sintesis.empiezaSola = false;
    await usuario.click(boton('Siguiente'));
    await usuario.click(boton('Siguiente'));
    await pasar(200);
    expect(sintesis.sonando).toBe(t.FORMA_123);
    expect(ordenes(falso)).toEqual([]);
  });

  it.each([
    ...SIN_SALIR_DEL_PASO,
    ['que venza la sesión', null],
    ['que falle la voz', null],
    [
      'volver de Menú',
      async (u: Usuario) => {
        await usar(u, 'Menú');
        act(() => void (window.speechSynthesis as unknown as SintesisFalsa).empezar()); // la pregunta se oye (caso 421)
        await usar(u, 'Confirmar');
      },
    ],
  ] as [string, ((u: Usuario) => Promise<unknown>) | null][])(
    'nada deja el paso sin instrucción: %s',
    async (que, hacer) => {
      const sintesis = instalarSintesis(new SintesisFalsa());
      sintesis.terminaSola = true;
      const { api, usuario, falso } = await conDispositivo({ modo: 'voz' });
      const anuncios = registrarCadaAnuncio(screen.getByRole('status'));
      await usuario.click(modulo(0));
      await pasar(400);
      await usar(usuario, ...HASTA['los seis, descritos']);
      sintesis.empiezaSola = false; // el navegador todavía no hace sonar la instrucción
      falso.recibidos.length = 0;
      await usuario.click(boton('Siguiente'));
      await pasar(100);
      expect(sintesis.sonando).toBe(t.T2);
      sintesis.dichas.length = 0;
      if (que === 'que venza la sesión') await vencer(api);
      if (que === 'que falle la voz') sintesis.fallar();
      await hacer?.(usuario);
      await pasar(200);
      sintesis.empiezaSola = true;
      if (sintesis.sonando) sintesis.empezar();
      await pasar(2_500);
      const enPantalla = document.querySelector('p.anuncio')?.textContent;
      const oido = [...sintesis.dichas, ...anuncios, enPantalla].join(' | ');
      expect(oido).toContain('Este es el punto uno');
      const antes = ordenes(falso);
      await usar(usuario, 'Siguiente');
      expect(ordenes(falso)).toEqual([...antes, 2]);
    },
  );
});

describe('RF-44, caso 405: un botón presionado al cambiar entre las letras y el módulo 0', () => {
  it('316: si se suelta en el módulo 0, la primera pulsación en las letras cuenta', async () => {
    const { usuario, falso, anuncios } = await escribiendo();
    await presionar(falso, 1);
    await usuario.click(modulo(0));
    await pasar(500);
    await soltar(falso, 1);
    await pasar(200);
    await usuario.click(modulo(1));
    await pasar(500);
    anuncios.length = 0;
    await pulsar(falso, 1);
    await pasar(3_800);
    expect(anuncios.join()).toMatch(/Correcto/);
  });

  it('al entrar por primera vez, soltarlo no dice que los botones se usan después', async () => {
    const { usuario, falso, anuncios } = await escribiendo();
    await presionar(falso, 1);
    await usuario.click(modulo(0));
    await pasar(15_000);
    expect(anuncios.at(-1)).toBe(t.T1);
    await soltar(falso, 1);
    await pasar(1_000);
    expect(anuncios.at(-1)).toBe(t.T1);
  });
});

describe('RF-44, casos 340, 342 y 465: no se habla de un tono que no sonó', () => {
  it('si el audio está suspendido, se dice cómo seguir; y cuando vuelve, suena otra vez', async () => {
    const { usuario, audio, anuncios } = await enElCajetin('prueba', {}, { audio: true });
    audio.estado = 'suspended';
    audio.reactiva = false;
    await usar(usuario, 'Confirmar');
    await pasar(500);
    expect(anuncios).toEqual([PARA_SEGUIR]);
    expect(casillaDeSonidos().checked).toBe(true);
    await usar(usuario, 'Repetir');
    await pasar(500);
    expect(anuncios).toEqual([PARA_SEGUIR, PARA_SEGUIR]);
    audio.reactiva = true;
    await usar(usuario, 'Repetir');
    await pasar(500);
    expect(audio.sonidos).toEqual(['acierto']);
    expect(anuncios.at(-1)).toBe(t.T8);
  });

  it('un fallo pasajero no quita los sonidos la vez siguiente', async () => {
    const { usuario, audio, anuncios } = await enElCajetin('prueba', {}, { audio: true });
    audio.estado = 'suspended';
    audio.reactiva = false;
    await usar(usuario, 'Confirmar');
    await pasar(500);
    await usar(usuario, 'Menú', 'Siguiente', 'Confirmar'); // sale del módulo
    audio.reactiva = true;
    await usuario.click(boton(/^Módulo 0/));
    await pasar(1_000);
    expect(audio.sonidos).toEqual(['acierto']);
    expect(anuncios.at(-1)).toBe(t.T8);
  });

  it('en una práctica nueva, sin recargar, la casilla está activada y los sonidos también', async () => {
    const audio = instalarAudio();
    const { usuario } = await conDispositivo();
    await usuario.click(casillaDeSonidos());
    await pasar(400);
    await usuario.click(boton('Cerrar sesión'));
    await pasar(1_400);
    await llenarYEnviar(usuario);
    await pasar(1_200);
    await conectarDispositivo(usuario);
    expect(casillaDeSonidos().checked).toBe(true);
    await usuario.click(modulo(0));
    await pasar(400);
    await usar(usuario, ...HASTA['primer sonido']);
    expect(audio.sonidos).toContain('acierto');
  });

  it('si la sesión vence y vuelve, es la misma práctica: el ajuste se conserva', async () => {
    const audio = instalarAudio();
    const { api, usuario } = await conDispositivo();
    await usuario.click(casillaDeSonidos());
    await vencer(api);
    await pasar(1_000);
    expect(casillaDeSonidos().checked).toBe(false);
    await usuario.click(modulo(0));
    await pasar(400);
    await usar(usuario, ...HASTA.prueba, 'Confirmar');
    expect(audio.sonidos).toEqual([]);
  });
});

describe('RF-44, casos 338, 393, 405 y 425: «La celda no confirmó que bajó» no se pierde', () => {
  /** Dónde se está cuando el aviso espera detrás de lo que suena. */
  const DONDE = {
    'la explicación': ['punto 6', (u: Usuario) => u.click(boton('Confirmar'))],
    'la pausa': [
      'punto 1',
      async (u: Usuario) => {
        await usarOyendo(u, 'Menú', 'Siguiente', 'Confirmar');
      },
    ],
    'el módulo 1': ['punto 1', (u: Usuario) => u.click(modulo(1))],
  } as const;
  const DONDES = Object.keys(DONDE) as (keyof typeof DONDE)[];

  async function conElAvisoEnEspera(donde: keyof typeof DONDE) {
    const [paso, ir] = DONDE[donde];
    const todo = await enElCajetinConVoz(paso, {}, { audio: true });
    cambiarOpciones(todo.falso, SIN_CONFIRMAR);
    await ir(todo.usuario);
    await pasar(100);
    await fallar(todo.falso);
    await pasar(100);
    expect(todo.sintesis.dichas).not.toContain(t.NO_BAJO);
    return todo;
  }

  it.each(
    DONDES.flatMap((donde) =>
      SIN_SALIR_DEL_PASO.map(([que, hacer]) => [donde, que, hacer] as const),
    ),
  )('en %s, al %s', async (donde, _que, hacer) => {
    const { usuario, falso, sintesis, anuncios } = await conElAvisoEnEspera(donde);
    const habia = ordenes(falso);
    await hacer(usuario);
    await pasar(200);
    await terminarTodo(sintesis, 3_000);
    const todas = [...sintesis.dichas, ...anuncios];
    expect(veces(todas, t.NO_BAJO)).toBe(1);
    expect(todas.at(-1)).toBe(t.NO_BAJO);
    expect(ordenes(falso)).toEqual(habia);
  });

  it.each([
    ['la explicación', 'Repetir'],
    ['la explicación', 'Confirmar'],
  ] as const)('en %s, al usar %s', async (donde, accion) => {
    const { usuario, sintesis } = await conElAvisoEnEspera(donde);
    await usar(usuario, accion);
    await terminarTodo(sintesis);
    expect(veces(sintesis.dichas, t.NO_BAJO)).toBe(1);
  });

  it.each(['la explicación', 'la pausa', 'el módulo 1'] as const)(
    'en %s, si vence la sesión: se oyen los dos avisos, una vez cada uno',
    async (donde) => {
      const [paso, ir] = DONDE[donde];
      const sintesis = instalarSintesis(new SintesisFalsa());
      sintesis.terminaSola = true;
      const { api, usuario, falso } = await conDispositivo({ modo: 'voz' });
      await usuario.click(modulo(0));
      await pasar(400);
      await usar(usuario, ...HASTA[paso]);
      sintesis.terminaSola = false;
      cambiarOpciones(falso, SIN_CONFIRMAR);
      await ir(usuario);
      await pasar(100);
      await fallar(falso);
      await pasar(100);
      sintesis.dichas.length = 0;
      await vencer(api);
      await pasar(12_000); // la explicación dura más que los intentos del aviso de la sesión
      await terminarTodo(sintesis, 4_000);
      expect(veces(sintesis.dichas, t.NO_BAJO)).toBe(1);
      expect(sintesis.dichas.filter((d) => /sesión/i.test(d))).toHaveLength(1);
    },
  );

  it('si la sesión vence primero, también', async () => {
    const sintesis = instalarSintesis(new SintesisFalsa());
    sintesis.terminaSola = true;
    const { api, usuario, falso } = await conDispositivo({ modo: 'voz' });
    await usuario.click(modulo(0));
    await pasar(400);
    await usar(usuario, ...HASTA['punto 6']);
    sintesis.terminaSola = false;
    cambiarOpciones(falso, SIN_CONFIRMAR);
    await usar(usuario, 'Confirmar');
    sintesis.dichas.length = 0;
    await vencer(api);
    await fallar(falso);
    await pasar(100);
    await terminarTodo(sintesis, 4_000);
    expect(veces(sintesis.dichas, t.NO_BAJO)).toBe(1);
    expect(sintesis.dichas.filter((d) => /sesión/i.test(d))).toHaveLength(1);
  });

  it('404: con el lector, el aviso de soltar los botones tampoco lo quita', async () => {
    const { usuario, falso, anuncios } = await enElCajetin('punto 6');
    cambiarOpciones(falso, SIN_CONFIRMAR);
    await usuario.click(boton('Confirmar'));
    await pasar(200);
    falso.reiniciar();
    await pasar(120);
    await fallar(falso);
    await pasar(20);
    act(() => falso.emitir({ t: 'press', p: 1, m: 1 }));
    await pasar(2_000);
    expect(veces(anuncios, t.NO_BAJO)).toBe(1);
  });

  it('si la voz falla, queda escrito y no se repite', async () => {
    const { usuario, falso, sintesis } = await conElAvisoEnEspera('la pausa');
    sintesis.empiezaSola = false;
    sintesis.terminar();
    await pasar(100);
    expect(sintesis.sonando).toBe(t.NO_BAJO);
    sintesis.pedidas.length = 0;
    sintesis.fallar();
    await pasar(3_000);
    expect(sintesis.pedidas).toEqual([]);
    expect(document.querySelector('p.anuncio')?.textContent).toBe(t.NO_BAJO);
    expect([usuario, falso]).toBeTruthy();
  });

  it('deja de importar si se ordena otro movimiento', async () => {
    const { usuario, falso, sintesis } = await conElAvisoEnEspera('la pausa');
    await usuario.click(modulo(0)); // vuelve a levantar el punto 1
    await confirmar(falso);
    await terminarTodo(sintesis);
    expect(sintesis.dichas).not.toContain(t.NO_BAJO);
    expect(sintesis.dichas.at(-1)).toMatch(/punto uno/);
  });

  it.each(['se retira el cable', 'la placa se reinicia'])('deja de importar si %s', async (que) => {
    const { falso, sintesis } = await conElAvisoEnEspera('la explicación');
    cambiarOpciones(falso, { responderAck: true });
    if (que === 'se retira el cable') falso.desconectarCable();
    else falso.reiniciar();
    await pasar(100);
    await terminarTodo(sintesis, 3_000);
    expect(sintesis.dichas).not.toContain(t.NO_BAJO);
  });
});

describe('RF-44, casos 331 a 335 y 408: los números de la prueba libre', () => {
  it.each([
    ['usar Repetir', (u: Usuario) => u.click(boton('Repetir'))],
    ['elegir el módulo 0', (u: Usuario) => u.click(modulo(0))],
    ...SIN_SALIR_DEL_PASO.filter(([que]) => que !== 'cambiar la orientación'),
  ] as [string, (u: Usuario) => Promise<unknown>][])(
    'el que todavía no suena sale después, solo, al %s',
    async (_que, hacer) => {
      const { usuario, falso, sintesis, anuncios } = await enElCajetinConVoz('prueba');
      await usar(usuario, 'Repetir');
      expect(sintesis.sonando).toBe(t.T7);
      await presionar(falso, 5);
      await pasar(200);
      await hacer(usuario);
      await soltar(falso, 5);
      await pasar(3_000); // más de lo que espera un número antes de resumirse con las letras
      await terminarTodo(sintesis);
      const todas = [...sintesis.dichas, ...anuncios];
      expect(veces(todas, 'Cinco')).toBe(1);
      expect(todas.join()).not.toMatch(/marcado/i);
    },
  );

  it.each([
    ['usar Repetir', (u: Usuario) => u.click(boton('Repetir'))],
    ['elegir el módulo 0', (u: Usuario) => u.click(modulo(0))],
    ...SIN_SALIR_DEL_PASO,
  ] as [string, (u: Usuario) => Promise<unknown>][])(
    'el que ya sonaba no se repite al %s',
    async (_que, hacer) => {
      const { usuario, falso, sintesis, anuncios } = await enElCajetinConVoz('prueba');
      await pulsar(falso, 5);
      await pasar(100);
      expect(sintesis.sonando).toBe('Cinco');
      await hacer(usuario);
      await terminarTodo(sintesis, 3_000);
      const todas = [...sintesis.dichas, ...anuncios];
      expect(veces(todas, 'Cinco')).toBe(1);
      expect(todas.join()).not.toMatch(/marcado: |marcados: /i);
    },
  );

  it.each([
    ['terminar la prueba', (u: Usuario) => u.click(boton('Confirmar'))],
    ['abrir Menú', (u: Usuario) => u.click(boton('Menú'))],
    ['elegir el módulo 1', (u: Usuario) => u.click(modulo(1))],
    ['cambiar la orientación', (u: Usuario) => u.click(boton('Directa, sin espejo'))],
  ] as [string, (u: Usuario) => Promise<unknown>][])('se olvida al %s', async (_que, hacer) => {
    const { usuario, falso, sintesis } = await enElCajetinConVoz('prueba');
    await usar(usuario, 'Repetir');
    await presionar(falso, 5);
    await pasar(200);
    await hacer(usuario);
    await terminarTodo(sintesis);
    expect(sintesis.dichas.join()).not.toMatch(/cinco/i);
  });
});

describe('RF-44, casos 389, 404 y 411: el grupo ignorado y el `press` perdido', () => {
  it.each([24, 0b111111])(
    'tras cambiar la orientación, su `chord` (%i) tampoco cuenta',
    async (m) => {
      const { usuario, falso, audio, anuncios } = await enElCajetin('prueba', {}, { audio: true });
      await presionar(falso, 1);
      await pasar(900);
      await usuario.click(boton('Directa, sin espejo'));
      await pasar(1_000);
      anuncios.length = 0;
      audio.notas.length = 0;
      act(() => falso.emitir({ t: 'chord', m }));
      await pasar(1_200);
      expect(audio.sonidos).toEqual([]);
      expect(anuncios).toEqual([]);
      act(() => falso.emitir({ t: 'press', p: 1, m: 1 })); // el siguiente grupo sí
      act(() => falso.emitir({ t: 'chord', m: 1 }));
      await pasar(1_200);
      expect(audio.sonidos).toEqual(['clic']);
      expect(anuncios).toEqual(['Uno']);
    },
  );

  it('un botón que solo se conoce por el `chord` dice su número, sin clic', async () => {
    const { falso, audio, anuncios } = await enElCajetin('prueba', {}, { audio: true });
    act(() => falso.emitir({ t: 'chord', m: 2 }));
    await pasar(1_200);
    expect(audio.sonidos).toEqual([]);
    expect(anuncios).toEqual(['Cinco']);
  });

  it('el que solo llega en el acorde de otro `press`, igual', async () => {
    const { falso, audio, anuncios } = await enElCajetin('prueba', {}, { audio: true });
    act(() => falso.emitir({ t: 'press', p: 1, m: 3 })); // el botón 2 se soltó y su `press` se perdió
    await pasar(1_200);
    expect(audio.sonidos).toEqual(['clic']);
    expect(anuncios).toEqual(['Cuatro y cinco']);
  });
});

describe('RF-44, casos 409 y 444: el foco si «Reconectar» falla', () => {
  async function sinPlaca() {
    const todo = await enElCajetin('punto 3');
    todo.falso.desconectarCable();
    await pasar(1_200);
    cambiarOpciones(todo.falso, { responderHello: false });
    await todo.usuario.click(boton('Reconectar'));
    await pasar(100);
    expect(screen.queryByRole('button', { name: 'Reconectar' })).toBeNull();
    return todo;
  }

  it('vuelve a ese botón', async () => {
    await sinPlaca();
    await pasar(6_000);
    expect(boton('Reconectar')).toBe(document.activeElement);
  });

  it('salvo que la persona lo haya llevado a otro control', async () => {
    await sinPlaca();
    act(() => casillaDeNumeros().focus());
    await pasar(6_000);
    expect(boton('Reconectar')).toBeTruthy();
    expect(document.activeElement).toBe(casillaDeNumeros());
  });
});

// Los textos de P68 y P69 se copiaron de la decisión, no del guion.
const VOLVIO_A_CONOCER = 'Volvió al módulo 0: conocer los puntos.';
const VOLVIO_A_PROBAR = 'Volvió al módulo 0: probar los botones.';

describe('RF-44, caso 317 (P68): volver al módulo 0 con la voz del sitio', () => {
  const DESDE = {
    'el módulo 1': (u: Usuario) => u.click(modulo(1)),
    'la pausa': salirPorMenu,
  } as const;

  /** Está fuera del módulo 0, ya no suena nada, y nada termina ni se confirma solo. */
  async function fuera(desde: keyof typeof DESDE, paso: t.PasoDelCajetin) {
    const todo = await enElCajetinConVoz(paso);
    todo.sintesis.terminaSola = true;
    await DESDE[desde](todo.usuario);
    await pasar(1_500);
    todo.sintesis.terminaSola = false;
    todo.sintesis.dichas.length = 0;
    todo.audio.notas.length = 0;
    todo.falso.recibidos.length = 0;
    cambiarOpciones(todo.falso, SIN_CONFIRMAR);
    return todo;
  }
  const DESDES = Object.keys(DESDE) as (keyof typeof DESDE)[];

  it.each(DESDES)(
    'desde %s se dice enseguida, y la instrucción sale después, tras el ack, sin cortarla',
    async (desde) => {
      const { usuario, falso, sintesis } = await fuera(desde, 'punto 3');
      await usuario.click(modulo(0));
      await pasar(100);
      expect(sintesis.sonando).toBe(VOLVIO_A_CONOCER);
      expect(document.activeElement).toBe(t.encabezado());
      expect(ordenes(falso)).toEqual([4]);
      await confirmar(falso);
      await pasar(200);
      expect(sintesis.sonando).toBe(VOLVIO_A_CONOCER);
      await terminarTodo(sintesis);
      expect(sintesis.dichas).toEqual([VOLVIO_A_CONOCER, t.PUNTO_3_COMPLETO]);
    },
  );

  it('sin el ack, después de la frase no se invita a tocar', async () => {
    const { usuario, falso, sintesis } = await fuera('la pausa', 'punto 3');
    await usuario.click(modulo(0));
    await terminarTodo(sintesis, 1_000);
    expect(sintesis.dichas).toEqual([VOLVIO_A_CONOCER]);
    await confirmar(falso);
    await pasar(300);
    expect(sintesis.dichas.at(-1)).toBe(t.PUNTO_3_COMPLETO);
  });

  it.each(DESDES)(
    'desde %s, si la celda falla, después sale el aviso, sin invitar',
    async (desde) => {
      const { usuario, falso, sintesis } = await fuera(desde, 'punto 3');
      await usuario.click(modulo(0));
      await fallar(falso);
      await pasar(200);
      expect(sintesis.sonando).toBe(VOLVIO_A_CONOCER);
      await terminarTodo(sintesis);
      expect(sintesis.dichas).toEqual([VOLVIO_A_CONOCER, t.NO_RESPONDIO]);
    },
  );

  it.each([
    ['explicación', t.T5],
    ['prueba', t.T7],
  ] as const)(
    'en la %s; si la celda no confirma que bajó, eso va al final',
    async (paso, instruccion) => {
      const { usuario, falso, sintesis } = await fuera('el módulo 1', paso);
      await usuario.click(modulo(0));
      await pasar(100);
      if (ordenes(falso).length > 0) await fallar(falso);
      await terminarTodo(sintesis);
      const dicho = sintesis.dichas.join(' ');
      expect(dicho.startsWith(`${VOLVIO_A_PROBAR} ${instruccion}`)).toBe(true);
      expect(dicho.slice(`${VOLVIO_A_PROBAR} ${instruccion}`.length).trim()).toBe(
        ordenes(falso).length > 0 ? t.NO_BAJO : '',
      );
    },
  );

  it.each([
    ['primer sonido', 'acierto', t.T8],
    ['segundo sonido', 'otra vez', t.T9],
  ] as const)(
    'en el %s es la misma parte: la frase, después el tono y después su texto',
    async (paso, tono, texto) => {
      const { usuario, audio, sintesis } = await fuera('la pausa', paso);
      await usuario.click(modulo(0));
      await pasar(500);
      expect(sintesis.sonando).toBe(VOLVIO_A_PROBAR);
      expect(audio.sonidos).toEqual([]);
      sintesis.terminar();
      await pasar(50);
      expect(audio.sonidos).toEqual([tono]);
      expect(sintesis.sonando).toBe('');
      await pasar(1_000);
      expect(sintesis.sonando).toBe(texto);
    },
  );

  it('si vuelve a la entrada no se dice: T1 ya empieza con el módulo', async () => {
    const { usuario, sintesis } = await fuera('el módulo 1', 'entrada');
    await usuario.click(modulo(0));
    await terminarTodo(sintesis);
    expect(sintesis.dichas.join(' ')).toBe(t.T1);
  });

  it('no se dice al seguir practicando, al elegir el que ya se practica ni tras un reinicio', async () => {
    const { usuario, falso, sintesis } = await enElCajetinConVoz('punto 3');
    sintesis.terminaSola = true;
    await usar(usuario, 'Menú', 'Confirmar');
    await usuario.click(modulo(0));
    await pasar(500);
    falso.reiniciar();
    await pasar(2_000);
    falso.desconectarCable();
    await pasar(1_200);
    await usuario.click(boton('Reconectar'));
    await pasar(2_000);
    expect(veces(sintesis.dichas, t.PUNTO_3_COMPLETO)).toBeGreaterThan(2);
    expect(sintesis.dichas.join()).not.toMatch(/Volvió/);
  });

  it('con el lector no se dice nada nuevo', async () => {
    const { usuario, anuncios } = await enElCajetin('punto 3');
    await salirPorMenu(usuario);
    await pasar(1_000);
    anuncios.length = 0;
    await usuario.click(modulo(0));
    await pasar(1_500);
    expect(anuncios).toEqual([t.PUNTO_3_COMPLETO]);
  });

  it.each(['punto 3', 'prueba'] as const)(
    '421: en «%s», Siguiente y Confirmar no hacen nada ni cortan la frase hasta oír la instrucción',
    async (paso) => {
      const { usuario, falso, sintesis } = await fuera('la pausa', paso);
      await usuario.click(modulo(0));
      await pasar(100);
      if (ordenes(falso).length > 0) await confirmar(falso);
      const antes = ordenes(falso);
      const frase = sintesis.sonando;
      expect(frase).toMatch(/^Volvió al módulo 0/);
      await usar(usuario, 'Siguiente', 'Confirmar');
      expect(sintesis.sonando).toBe(frase);
      expect(ordenes(falso)).toEqual(antes);
      await terminarTodo(sintesis);
      expect(sintesis.dichas).toEqual([frase, paso === 'prueba' ? t.T7 : t.PUNTO_3_COMPLETO]);
      await usar(usuario, 'Siguiente');
      if (paso === 'punto 3') expect(ordenes(falso)).toEqual([...antes, 8]);
      else expect(sintesis.dichas.at(-1)).toBe(t.T33);
    },
  );

  it('428 y 429: el nombre del botón espera a la frase, y la instrucción sale después del nombre', async () => {
    const { usuario, falso, sintesis } = await fuera('la pausa', 'punto 3');
    await usuario.click(modulo(0));
    await pasar(100);
    await confirmar(falso);
    await usuario.tab();
    await pasar(100);
    expect(sintesis.sonando).toBe(VOLVIO_A_CONOCER);
    await terminarTodo(sintesis);
    expect(sintesis.dichas).toEqual([VOLVIO_A_CONOCER, 'Repetir', t.PUNTO_3_COMPLETO]);
  });

  it('393: si se pasa al lector antes de que suene, no queda pendiente', async () => {
    const { usuario, falso, sintesis, anuncios } = await fuera('la pausa', 'punto 3');
    sintesis.empiezaSola = false;
    await usuario.click(modulo(0));
    await pasar(50);
    anuncios.length = 0;
    await usuario.click(boton('Usar mi lector de pantalla'));
    await confirmar(falso);
    await pasar(2_000);
    expect(anuncios.join()).not.toMatch(/Volvió/);
    expect(anuncios.at(-1)).toBe(t.PUNTO_3_COMPLETO);
    expect(sintesis.dichas).toEqual([]);
  });

  it('403: si la placa se reinicia mientras suena, no se retoma', async () => {
    const { usuario, falso, sintesis } = await fuera('la pausa', 'punto 3');
    await usuario.click(modulo(0));
    await pasar(100);
    cambiarOpciones(falso, { responderAck: true });
    falso.reiniciar();
    await pasar(1_000);
    await terminarTodo(sintesis);
    expect(sintesis.dichas).toEqual([VOLVIO_A_CONOCER, LISTO, t.PUNTO_3_COMPLETO]);
  });

  it('un ajuste mientras suena no pierde la instrucción', async () => {
    const { usuario, falso, sintesis } = await fuera('la pausa', 'punto 3');
    await usuario.click(modulo(0));
    await pasar(100);
    await confirmar(falso);
    await elegirTiempo(usuario, 5);
    await terminarTodo(sintesis);
    expect(sintesis.dichas.at(-1)).toBe(t.PUNTO_3_COMPLETO);
    expect(sintesis.dichas).toHaveLength(3);
  });
});

describe('RF-44, caso 335 (P69): apagar «Decir el número de cada punto»', () => {
  const AL_APAGAR =
    'Listo. Ya no se dirá el número al escribir letras. En la prueba de botones sí se dirá.';
  const AL_APAGAR_CON_LETRAS = 'Listo. Ya no se dirá el número de cada punto.';
  const AL_ENCENDER = 'Listo. Al marcar un punto se dirá su número.';
  const NOTA =
    'Ajuste provisional: al recargar la página, los clics, los tonos y los números vuelven a quedar activados. El número se dice solo con los botones del dispositivo.';
  const NOTA_CON_LETRAS = `${NOTA} Si desactiva las dos casillas, no oirá nada al marcar un punto con los botones, hasta que se diga el resultado.`;
  const NOTA_DEL_CERO = `${NOTA} Al probar los botones del módulo 0, los números se dicen siempre.`;
  const nota = () => document.getElementById('nota-sonidos')?.textContent;

  it.each([
    ['en un punto', () => Promise.resolve()],
    ['con Menú abierto', (u: Usuario) => usar(u, 'Menú')],
    ['en pausa', salirPorMenu],
  ] as [string, (u: Usuario) => Promise<unknown>][])('%s, con la voz', async (_donde, ir) => {
    const { usuario, sintesis } = await enElCajetinConVoz('punto 3');
    sintesis.terminaSola = true;
    await ir(usuario);
    await pasar(500);
    sintesis.dichas.length = 0;
    act(() => casillaDeNumeros().focus());
    await usuario.keyboard(' ');
    await pasar(500);
    await usuario.keyboard(' ');
    await pasar(500);
    expect(sintesis.dichas).toEqual([AL_APAGAR, AL_ENCENDER]);
    expect(document.activeElement).toBe(casillaDeNumeros());
    expect(nota()).toBe(NOTA_DEL_CERO);
  });

  it('con el módulo 1, la confirmación y la nota quedan como hoy', async () => {
    const { usuario, sintesis } = await enElCajetinConVoz('punto 3');
    sintesis.terminaSola = true;
    await usuario.click(modulo(1));
    await pasar(1_000);
    sintesis.dichas.length = 0;
    await usuario.click(casillaDeNumeros());
    await pasar(500);
    expect(sintesis.dichas).toEqual([AL_APAGAR_CON_LETRAS]);
    expect(nota()).toBe(NOTA_CON_LETRAS);
  });

  it('con el lector no se anuncia el ajuste ni el cambio de la nota', async () => {
    const { usuario } = await montar();
    const anuncios = registrarCadaAnuncio(screen.getByRole('status'));
    expect(nota()).toBe(NOTA_CON_LETRAS);
    await usuario.click(modulo(0));
    await pasar(500);
    expect(nota()).toBe(NOTA_DEL_CERO);
    expect(
      document.getElementById('nota-sonidos')!.closest('[aria-live], [role=status]'),
    ).toBeNull();
    await usuario.click(casillaDeNumeros());
    await pasar(500);
    expect(anuncios).toEqual([t.T1]);
  });

  it('en la prueba se confirma y los números se siguen diciendo', async () => {
    const { usuario, falso, sintesis } = await enElCajetinConVoz('prueba');
    sintesis.terminaSola = true;
    await usuario.click(casillaDeNumeros());
    await pasar(300);
    await pulsar(falso, 5);
    await pasar(300);
    expect(sintesis.dichas).toEqual([AL_APAGAR, 'Cinco']);
  });
});

describe('RF-44, casos 317, 421 y 465: la instrucción se arma con el estado de ese momento', () => {
  it('al volver al primer sonido, cambiar la orientación no la pierde ni apaga los sonidos', async () => {
    const { usuario, sintesis, audio } = await enElCajetinConVoz('primer sonido');
    sintesis.terminaSola = true;
    await salirPorMenu(usuario);
    sintesis.terminaSola = false;
    sintesis.dichas.length = 0;
    await usuario.click(modulo(0));
    await pasar(150);
    await usuario.click(boton('Directa, sin espejo'));
    await terminarTodo(sintesis, 5_000);
    expect(sintesis.dichas.at(-1)).toBe(t.T8);
    expect(audio.sonidos).toEqual(['acierto']);
    await usar(usuario, 'Siguiente');
    await pasar(500);
    expect(sintesis.dichas.at(-1)).toBe(t.T9);
    expect(audio.sonidos).toEqual(['acierto', 'otra vez']);
    expect(sintesis.dichas).not.toContain(t.T33);
  });

  it('340: si el tono ya sonó y falta su texto, sale solo el texto; con Repetir suena otra vez', async () => {
    const { usuario, sintesis, audio } = await enElCajetinConVoz('prueba', {}, { audio: true });
    await usuario.click(boton('Confirmar'));
    await pasar(100);
    expect(audio.sonidos).toEqual(['acierto']);
    await usuario.click(casillaDeNumeros());
    await pasar(100);
    await terminarTodo(sintesis);
    expect(audio.sonidos).toEqual(['acierto']);
    expect(veces(sintesis.dichas, t.T8)).toBe(1);
    await usar(usuario, 'Repetir');
    await pasar(500);
    expect(audio.sonidos).toEqual(['acierto', 'acierto']);
    expect(veces(sintesis.dichas, t.T8)).toBe(2);
  });

  it.each(['antes de que empiece a oírse', 'cuando ya se oyó'])(
    '465: si los sonidos vuelven %s, no queda ninguna frase que diga que están apagados',
    async (cuando) => {
      const { usuario, sintesis, audio } = await enElCajetinConVoz('primer sonido');
      const seOyo = cuando === 'cuando ya se oyó';
      sintesis.empiezaSola = seOyo;
      sintesis.terminaSola = seOyo;
      await usuario.click(casillaDeSonidos());
      await pasar(500);
      await usuario.click(casillaDeSonidos());
      await pasar(100);
      sintesis.empiezaSola = true;
      sintesis.terminaSola = true;
      if (sintesis.sonando) sintesis.empezar();
      await pasar(1_500);
      expect(sintesis.dichas.at(-1)).toBe(t.T8);
      expect(veces(sintesis.dichas, PARA_SEGUIR)).toBe(seOyo ? 1 : 0);
      expect(audio.sonidos).toEqual(['acierto']);
      await usar(usuario, 'Siguiente');
      await pasar(500);
      expect(sintesis.dichas.at(-1)).toBe(t.T9);
    },
  );

  it('465: al apagarlos y encenderlos entre el tono y su texto, el texto no sale sin su tono', async () => {
    const { usuario, sintesis, audio } = await enElCajetinConVoz('prueba', {}, { audio: true });
    await usuario.click(boton('Confirmar'));
    await pasar(100);
    expect(audio.sonidos).toEqual(['acierto']);
    await usuario.click(casillaDeSonidos());
    await pasar(100);
    await usuario.click(casillaDeSonidos());
    await pasar(100);
    expect(audio.sonidos).toEqual(['acierto']); // todavía se confirma el ajuste
    await terminarTodo(sintesis);
    expect(audio.sonidos).toEqual(['acierto', 'acierto']);
    expect(sintesis.dichas.at(-1)).toBe(t.T8);
    expect(veces(sintesis.dichas, t.T8)).toBe(1);
    expect(sintesis.dichas).not.toContain(PARA_SEGUIR);
  });

  it('465: con el lector, apagarlos y encenderlos seguido', async () => {
    const { usuario, anuncios, audio } = await enElCajetin('primer sonido');
    fireEvent.click(casillaDeSonidos());
    fireEvent.click(casillaDeSonidos());
    await pasar(1_400);
    expect(anuncios).toEqual([t.T8]);
    expect(audio.sonidos).toEqual(['acierto']);
    await usar(usuario, 'Siguiente');
    await pasar(500);
    expect(anuncios).toEqual([t.T8, t.T9]);
  });

  it('una confirmación no se vuelve a decir: vale la última', async () => {
    const { usuario, falso, sintesis } = await enElCajetinConVoz('los seis, descritos');
    sintesis.empiezaSola = false;
    cambiarOpciones(falso, SIN_CONFIRMAR);
    await usuario.click(boton('Siguiente'));
    await usuario.click(boton('Directa, sin espejo'));
    await usuario.click(casillaDeNumeros());
    await elegirTiempo(usuario, 5);
    await usuario.click(modulo(2));
    await confirmar(falso);
    sintesis.empiezaSola = true;
    if (sintesis.sonando) sintesis.empezar();
    await terminarTodo(sintesis);
    expect(sintesis.dichas).toHaveLength(2);
    expect(sintesis.dichas[0]).toMatch(/^Módulo 2/);
    expect(sintesis.dichas[1]).toBe(t.T2);
  });
});

describe('RF-44, caso 421: Siguiente y Confirmar esperan en todo cambio de paso con instrucción', () => {
  it('la explicación no se salta, con el lector ni con la voz', async () => {
    const { anuncios } = await enElCajetin('punto 6');
    fireEvent.click(boton('Confirmar'));
    fireEvent.click(boton('Confirmar'));
    await pasar(300);
    expect(anuncios).toEqual([t.T5]);
    cleanup();
    const { sintesis } = await enElCajetinConVoz('punto 6');
    sintesis.empiezaSola = false;
    fireEvent.click(boton('Confirmar'));
    fireEvent.click(boton('Confirmar'));
    await pasar(300);
    expect(sintesis.sonando).toMatch(/^Ahora, los botones/);
  });

  it('la prueba tampoco', async () => {
    const { anuncios } = await enElCajetin('explicación');
    fireEvent.click(boton('Confirmar'));
    fireEvent.click(boton('Confirmar'));
    await pasar(500);
    expect(anuncios).toEqual([t.T7]);
  });

  it('ni los sonidos, tampoco entre el tono y su texto; después sí se avanza', async () => {
    const { usuario, anuncios, audio } = await enElCajetin('prueba', {}, { audio: true });
    await usuario.click(boton('Confirmar'));
    await pasar(110);
    await usar(usuario, 'Siguiente');
    await pasar(500);
    expect(anuncios).toEqual([t.T8]);
    expect(audio.sonidos).toEqual(['acierto']);
    fireEvent.click(boton('Siguiente'));
    fireEvent.click(boton('Confirmar'));
    await pasar(1_000);
    expect(anuncios).toEqual([t.T8, t.T9]);
  });

  it('se liberan en cuanto empieza a oírse, no cuando termina', async () => {
    const { usuario, sintesis } = await enElCajetinConVoz('explicación', {}, { audio: true });
    await usuario.click(boton('Confirmar'));
    await pasar(100);
    expect(sintesis.sonando).toBe(t.T7);
    await usuario.click(boton('Confirmar'));
    await terminarTodo(sintesis);
    expect(sintesis.dichas).toEqual([t.T7, t.T8]);
  });

  it('al reconectar el paso se rehace: tampoco se salta', async () => {
    const { falso, anuncios } = await enElCajetin('punto 3');
    falso.reiniciar();
    await pasar(130);
    fireEvent.click(boton('Siguiente'));
    await pasar(2_000);
    expect(anuncios).toEqual([LISTO, t.PUNTO_3_COMPLETO]);
  });
});

describe('RF-44, casos 421 y 422: responder que no hay más no quita lo que falta decir', () => {
  it('Menú dos veces seguidas: se dice que no hay más y después la pregunta', async () => {
    const { usuario, anuncios } = await enElCajetin('punto 3');
    await usuario.click(boton('Menú'));
    await pasar(300);
    const pregunta = anuncios.at(-1);
    await usar(usuario, 'Confirmar');
    anuncios.length = 0;
    fireEvent.click(boton('Menú'));
    fireEvent.click(boton('Menú'));
    await pasar(3_000);
    expect(anuncios).toEqual([t.T33, pregunta]);
  });
});

describe('RF-44, casos 421 y 462: explicar la orientación no cuenta como haber dado la instrucción', () => {
  it('con la voz, Siguiente no deja atrás una instrucción de la que no se ha oído nada', async () => {
    const { usuario, falso, sintesis } = await enElCajetinConVoz('punto 1');
    sintesis.empiezaSola = false; // la instrucción del punto 2 se pide, pero no alcanza a empezar
    await usar(usuario, 'Siguiente');
    await usuario.click(boton('Directa, sin espejo'));
    sintesis.empiezaSola = true;
    await pasar(300);
    expect(sintesis.dichas.at(-1)).toBe('Listo.');
    await usar(usuario, 'Siguiente');
    expect(ordenes(falso)).toEqual([2]);
    await terminarTodo(sintesis);
    expect(sintesis.dichas.at(-1)).toBe(t.PUNTO_2);
    await usar(usuario, 'Siguiente');
    expect(ordenes(falso)).toEqual([2, 4]);
  });
});

describe('RF-44, caso 332: en la prueba libre cada pulsación cuenta', () => {
  it('dos veces el cinco mientras se oye T7: dos veces «Cinco», en orden con las demás', async () => {
    const { usuario, falso, sintesis } = await enElCajetinConVoz('prueba');
    await usar(usuario, 'Repetir');
    for (const punto of [5, 2, 5]) {
      await pulsar(falso, punto);
      await pasar(500);
    }
    await terminarTodo(sintesis);
    expect(sintesis.dichas).toEqual([t.T7, 'Cinco y dos', 'Cinco']);
  });

  it.each([
    ['salir de la prueba', (u: Usuario) => u.click(boton('Confirmar'))],
    ['cambiar la orientación', (u: Usuario) => u.click(boton('Directa, sin espejo'))],
    ['elegir otro módulo', (u: Usuario) => u.click(modulo(1))],
  ] as [string, (u: Usuario) => Promise<unknown>][])(
    'una serie larga que espera se olvida al %s',
    async (_que, hacer) => {
      const { usuario, falso, sintesis } = await enElCajetinConVoz('prueba');
      await usar(usuario, 'Repetir');
      for (let vez = 0; vez < 6; vez += 1) {
        await pulsar(falso, 5);
        await pasar(300);
      }
      await hacer(usuario);
      await terminarTodo(sintesis, 6_000);
      expect(sintesis.dichas.join()).not.toMatch(/cinco/i);
    },
  );
});

describe('RF-44, caso 404: volver a conectar sin que la placa se reinicie, con un botón apoyado', () => {
  const reconectarEnLaPrueba = async (apoyado: number) => {
    const todo = await enElCajetin('prueba', { reiniciarAlAbrir: false }, { audio: true });
    const { usuario, falso, anuncios, audio } = todo;
    await presionar(falso, apoyado);
    await pasar(700);
    falso.desconectarCable();
    await pasar(1_200);
    await usuario.click(boton('Reconectar'));
    await pasar(1_800);
    expect(anuncios.at(-1)).toBe(t.T7);
    anuncios.length = 0;
    audio.notas.length = 0;
    return todo;
  };

  it('al soltarlo no suena ni se dice su número; el siguiente sí', async () => {
    const { falso, anuncios, audio } = await reconectarEnLaPrueba(5);
    await soltar(falso, 5);
    await pasar(1_800);
    expect(anuncios).toEqual([]);
    expect(audio.sonidos).toEqual([]);
    await pulsar(falso, 5);
    await pasar(1_800);
    expect(anuncios).toEqual(['Cinco']);
    expect(audio.sonidos).toHaveLength(1);
  });

  it('solo se descarta el primero: después, un `press` perdido se dice sin clic', async () => {
    const { falso, anuncios, audio } = await reconectarEnLaPrueba(5);
    await soltar(falso, 5);
    await pasar(500);
    falso.emitir({ t: 'chord', m: 0b010000 }); // el botón 5 es el punto 2 en pizarra
    await pasar(1_800);
    expect(anuncios).toEqual(['Dos']);
    expect(audio.sonidos).toEqual([]);
  });

  it('si se reconecta con el módulo 1, sin haber abierto el 0, soltarlo ya en el 0 no se responde', async () => {
    const { usuario, falso } = await montar({ reiniciarAlAbrir: false });
    await presionar(falso, 5);
    await pasar(500);
    falso.desconectarCable();
    await pasar(1_200);
    await usuario.click(boton('Reconectar'));
    await pasar(1_800);
    await usuario.click(modulo(0));
    await pasar(40_000);
    const anuncios = registrarCadaAnuncio(screen.getByRole('status'), true);
    await soltar(falso, 5);
    await pasar(1_200);
    expect(anuncios).toEqual([]);
    await pulsar(falso, 5);
    await pasar(1_200);
    expect(anuncios).toEqual([t.t34('Para levantar los seis puntos, pulse Confirmar.')]);
  });

  it('en la explicación tampoco se responde a ese roce; al siguiente sí', async () => {
    const todo = await enElCajetin('explicación', { reiniciarAlAbrir: false });
    const { usuario, falso, anuncios } = todo;
    await presionar(falso, 5);
    await pasar(700);
    falso.desconectarCable();
    await pasar(1_200);
    await usuario.click(boton('Reconectar'));
    await pasar(40_000);
    anuncios.length = 0;
    await soltar(falso, 5);
    await pasar(1_800);
    expect(anuncios).toEqual([]);
    await pulsar(falso, 5);
    await pasar(1_800);
    expect(anuncios).toHaveLength(1);
    expect(anuncios[0]).toMatch(/^Los botones de puntos se usan después/);
  });
});

describe('RF-44, casos 395 y 411: volver a conectar con una placa que se reinicia al abrir el puerto', () => {
  it('si el dispositivo ya descartó ese grupo, el siguiente cuenta aunque se pierda su `press`', async () => {
    const todo = await enElCajetin('prueba', { reiniciarAlAbrir: true }, { audio: true });
    const { usuario, falso, anuncios } = todo;
    await presionar(falso, 5);
    await pasar(700);
    falso.desconectarCable();
    await pasar(1_200);
    await usuario.click(boton('Reconectar'));
    await pasar(1_800);
    await soltar(falso, 5);
    await pasar(1_000);
    expect(anuncios.join(' ')).toMatch(/[Ss]uelte/);
    anuncios.length = 0;
    falso.emitir({ t: 'chord', m: 0b010000 }); // el botón 5 es el punto 2 en pizarra
    await pasar(1_800);
    expect(anuncios).toEqual(['Dos']);
    falso.emitir({ t: 'chord', m: 0b010000 });
    await pasar(1_800);
    expect(anuncios).toEqual(['Dos', 'Dos']);
  });
});

describe('RF-44, caso 405: lo marcado se descarta sin que haya un resultado', () => {
  const conUnPuntoYSinBajar = async () => {
    const todo = await escribiendo();
    const { usuario, falso } = todo;
    const anuncios = registrarCadaAnuncio(screen.getByRole('status'));
    await usuario.click(modulo(0));
    await pasar(500);
    await usar(usuario, ...HASTA['punto 1']);
    cambiarOpciones(falso, SIN_CONFIRMAR);
    await usuario.click(modulo(1));
    await pasar(600);
    await pulsar(falso, 1);
    await pasar(150);
    await fallar(falso);
    await pasar(500);
    expect(anuncios.join()).not.toContain(t.NO_BAJO);
    const cuantos = () => anuncios.filter((a) => a.includes(t.NO_BAJO)).length;
    return { ...todo, anuncios, cuantos };
  };

  it('al cambiar la orientación se dice que la celda no bajó, una vez', async () => {
    const { usuario, falso, cuantos } = await conUnPuntoYSinBajar();
    await usuario.click(boton('Directa, sin espejo'));
    await pasar(5_000);
    expect(cuantos()).toBe(1);
    await pulsar(falso, 4);
    await pasar(6_000);
    expect(cuantos()).toBe(1);
  });

  it('si la letra se cierra, va después de su resultado', async () => {
    const { anuncios, cuantos } = await conUnPuntoYSinBajar();
    await pasar(6_000);
    expect(cuantos()).toBe(1);
    expect(anuncios.at(-1)).toContain(t.NO_BAJO);
    const resultado = anuncios.findIndex((a) => /Escribió|Correcto|acert/i.test(a));
    expect(resultado, anuncios.join(' | ')).toBeGreaterThanOrEqual(0);
    expect(anuncios.findIndex((a) => a.includes(t.NO_BAJO))).toBeGreaterThan(resultado);
  });
});

describe('RF-44 y RF-18: salir de la página calla todo, también lo que se iba a decir otra vez', () => {
  it.each([
    ['la instrucción sin empezar', 'los seis, descritos', 'Siguiente', true],
    ['el `ack` que llega después', 'los seis, descritos', 'Siguiente', false],
    ['«no bajó» en espera', 'punto 6', 'Confirmar', true],
  ] as const)('con %s, no se manda a decir nada más', async (_que, paso, accion, responde) => {
    const { usuario, falso, sintesis } = await enElCajetinConVoz(paso);
    cambiarOpciones(falso, SIN_CONFIRMAR);
    sintesis.empiezaSola = paso === 'punto 6';
    await usuario.click(boton(accion));
    await pasar(100);
    const responder = paso === 'punto 6' ? fallar : confirmar;
    if (responde) await responder(falso);
    await pasar(100);
    salirDeLaPagina();
    sintesis.pedidas.length = 0;
    if (!responde) await responder(falso);
    await pasar(5_000);
    expect(sintesis.pedidas).toEqual([]);
    expect(sintesis.sonando).toBe('');
  });

  it('si el audio falla justo antes, tampoco', async () => {
    const { audio, sintesis } = await enElCajetinConVoz('prueba', {}, { audio: true });
    audio.fallaAlSonar = true;
    await conElRelojQuieto(async () => {
      fireEvent.click(boton('Confirmar')); // el tono falla enseguida, y eso se atiende un instante después
      salirDeLaPagina();
    });
    await pasar(3_000);
    expect(sintesis.pedidas).toEqual([]);
  });

  it('al volver a la página, Repetir dice qué hacer y se puede seguir', async () => {
    const { usuario, falso, sintesis } = await enElCajetinConVoz('los seis, descritos');
    cambiarOpciones(falso, SIN_CONFIRMAR);
    await usuario.click(boton('Siguiente'));
    await pasar(100);
    salirDeLaPagina();
    cambiarOpciones(falso, { responderAck: true });
    await confirmar(falso);
    sintesis.terminaSola = true;
    await usar(usuario, 'Repetir');
    expect(sintesis.dichas.at(-1)).toMatch(/punto uno/);
    await usar(usuario, 'Siguiente');
    expect(sintesis.dichas.at(-1)).toBe(t.PUNTO_2);
  });
});

describe('RF-44, casos 321, 340, 408, 421, 424 y 462: lo que se pide después de callar todo sí se dice', () => {
  /** Siguiente pide el punto 1, y antes de que la celda confirme se sale de la página y se vuelve. */
  const callarAntesDelAck = async (modo: 'voz' | 'lector') => {
    let dichas: string[];
    let todo: Awaited<ReturnType<typeof enElCajetin>>;
    if (modo === 'voz') {
      const conVoz = await enElCajetinConVoz('los seis, descritos');
      conVoz.sintesis.terminaSola = true;
      ({ dichas } = conVoz.sintesis);
      todo = conVoz;
    } else {
      todo = await enElCajetin('los seis, descritos');
      dichas = todo.anuncios;
    }
    cambiarOpciones(todo.falso, SIN_CONFIRMAR);
    await todo.usuario.click(boton('Siguiente'));
    await pasar(100);
    salirDeLaPagina();
    await pasar(100);
    return { ...todo, dichas };
  };
  const PIDEN: [string, (usuario: Usuario) => Promise<unknown>][] = [
    ['abrir Menú y seguir', (u) => usar(u, 'Menú', 'Confirmar')],
    ['Repetir', (u) => usar(u, 'Repetir')],
    ['Siguiente', (u) => usar(u, 'Siguiente')],
    ['Confirmar', (u) => usar(u, 'Confirmar')],
    ['elegir otra vez el módulo 0', (u) => u.click(modulo(0))],
    ['cambiar la orientación (462)', (u) => u.click(boton('Directa, sin espejo'))],
  ];

  for (const modo of ['voz', 'lector'] as const) {
    it.each(PIDEN)(
      `con ${modo} y %s, el \`ack\` dice el punto y se puede seguir`,
      async (_que, pedir) => {
        const { usuario, falso, dichas } = await callarAntesDelAck(modo);
        await pedir(usuario);
        await pasar(100); // antes de que el adaptador reenvíe la orden, que es la misma
        expect(dichas).not.toContain(t.T2); // la celda todavía no confirma
        await confirmar(falso);
        await pasar(1_000);
        expect(veces(dichas, t.T2)).toBe(1);
        expect(dichas.at(-1)).toBe(t.T2);
        cambiarOpciones(falso, { responderAck: true });
        await usar(usuario, 'Siguiente');
        await pasar(500);
        expect(ordenes(falso)).toEqual([1, 2]);
        expect(dichas.at(-1)).toBe(t.PUNTO_2);
      },
    );
  }

  it.each(PIDEN)('con %s, si la celda falla se dice, y Repetir la levanta', async (_que, pedir) => {
    const { usuario, falso, dichas } = await callarAntesDelAck('voz');
    await pedir(usuario);
    await pasar(500);
    await fallar(falso);
    await pasar(1_000);
    expect(dichas.at(-1)).toBe(t.NO_RESPONDIO);
    cambiarOpciones(falso, { responderAck: true });
    await usar(usuario, 'Repetir');
    await pasar(500);
    expect(dichas.at(-1)).toBe(t.T2);
  });

  it('si después de pedirlo se sale otra vez de la página, el `ack` no habla', async () => {
    const { usuario, falso, dichas } = await callarAntesDelAck('voz');
    await usar(usuario, 'Repetir');
    salirDeLaPagina();
    dichas.length = 0;
    await confirmar(falso);
    await pasar(3_000);
    expect(dichas).toEqual([]);
  });

  /** Solo pasa en desarrollo: con la placa conectada, ese botón no está en la página. */
  const conElSimulador = async (modo: 'voz' | 'lector') => {
    localStorage.setItem('braille.narracion', modo);
    const audio = instalarAudio();
    const sintesis = instalarSintesis(new SintesisFalsa());
    sintesis.terminaSola = true;
    let cancelar: () => void = () => undefined;
    simularSerial(
      () => new Promise((_, falla) => (cancelar = () => falla(new Error('Cancelado')))),
    );
    render(<App permitirSimulador permitirModuloCero />);
    await pasar(2_200);
    fireEvent.click(modulo(0));
    await pasar(500);
    for (const accion of HASTA.prueba) {
      fireEvent.click(boton(accion));
      await pasar(500);
    }
    await pasar(1_000);
    const anuncios = registrarCadaAnuncio(screen.getByRole('status'), true);
    sintesis.dichas.length = 0;
    const dichas = modo === 'voz' ? sintesis.dichas : anuncios;
    return { audio, sintesis, dichas, cancelar: () => cancelar() };
  };

  it.each(['voz', 'lector'] as const)(
    '340 y RF-18, con %s: si «Conectar dispositivo por USB» falla entre el tono y su texto, después salen los dos',
    async (modo) => {
      const { audio, sintesis, dichas, cancelar } = await conElSimulador(modo);
      fireEvent.click(boton('Confirmar'));
      await pasar(70);
      expect(audio.sonidos).toEqual(['acierto']);
      fireEvent.click(boton('Conectar dispositivo por USB'));
      await pasar(3_000);
      expect(dichas).toEqual([]); // mientras se elige el puerto no se habla
      sintesis.terminaSola = false;
      cancelar();
      await pasar(20);
      expect(audio.sonidos).toEqual(['acierto']); // el tono no suena sobre el aviso
      await terminarTodo(sintesis);
      expect(dichas).toEqual([expect.stringMatching(/^No se abrió ningún puerto/), t.T8]);
      expect(audio.sonidos).toEqual(['acierto', 'acierto']);
      fireEvent.click(boton('Siguiente'));
      await pasar(1_000);
      expect(dichas.at(-1)).toBe(t.T9);
    },
  );

  it('340 y RF-18: si se sale de la página mientras se elige el puerto, la instrucción no sale', async () => {
    const { dichas, cancelar } = await conElSimulador('voz');
    fireEvent.click(boton('Confirmar'));
    await pasar(70);
    fireEvent.click(boton('Conectar dispositivo por USB'));
    await pasar(100);
    salirDeLaPagina();
    cancelar();
    await pasar(3_000);
    expect(dichas).not.toContain(t.T8);
  });
});
