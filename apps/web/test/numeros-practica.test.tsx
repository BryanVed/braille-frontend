// RF-50: el número de cada punto, en la práctica completa. Los números entre comillas son los de los casos
// aprobados de F6. Qué corta a qué y cuánto espera se comprueba en `narrador.test.tsx`.
import { cleanup, screen, within } from '@testing-library/react';
import axe from 'axe-core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { FirmwareFalso } from '@braille/device/pruebas';
import {
  CIERRE_MS,
  MASCARAS_A_J,
  NOMBRE_BOTON_RECONECTAR,
  adelantar,
  emitirAcorde,
  registrarCadaAnuncio,
  usarRelojSimulado,
  type Usuario,
} from './ayudas';
import {
  MARCADOS,
  cambiarOpciones,
  confirmar,
  dictar,
  elegirTiempo,
  enviarVirtual,
  escribiendo,
  escribiendoConVoz,
  pasar,
  presionar,
  pulsar,
  tecla,
} from './ayudas-escritura';
import { PRESENTAR, SIGUIENTE, boton, escribir, montar } from './ayudas-modulo';
import { instalarAudio, type AudioFalso } from './audio-falso';
import { esNumero } from './numeros';
import { instalarSintesis, type SintesisFalsa } from './sintesis-falsa';

vi.setConfig({ testTimeout: 30_000 });
usarRelojSimulado();

const ACIERTO = 'Correcto: la a. Ahora escriba la be.';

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

const casillaDelNumero = () =>
  screen.getByRole<HTMLInputElement>('checkbox', { name: 'Decir el número de cada punto' });
const casillaDeSonidos = () =>
  screen.getByRole<HTMLInputElement>('checkbox', { name: 'Reproducir clics y tonos' });

/** Con la voz del sitio: cada número es una frase más, que termina cuando la prueba lo ordena. */
async function conVoz(...opciones: Parameters<typeof escribiendoConVoz>) {
  const todo = await escribiendoConVoz(...opciones);
  todo.sintesis.numerosAparte = false;
  return todo;
}
/** Lo que se pida entretanto se dice hasta el final, y no se cuenta. */
async function sinContar(sintesis: SintesisFalsa, hacer: () => Promise<unknown>) {
  sintesis.terminaSola = true;
  await hacer();
  await pasar(300);
  sintesis.terminaSola = false;
  sintesis.dichas.length = 0;
}
/** Con el lector y la región libre: todo lo que llega a ella, también los números. */
async function conLector() {
  const todo = await escribiendo();
  await pasar(600);
  return { ...todo, region: registrarCadaAnuncio(screen.getByRole('status'), true) };
}
/** Avanza hasta que la letra se cierra. No se exige el milisegundo: con carga, puede tardar algo más. */
async function esperarElCierre() {
  const abierta = () => screen.queryByText(MARCADOS) !== null;
  for (let i = 0; i < 80 && abierta(); i += 1) await adelantar(50);
  expect(abierta()).toBe(false);
}

describe('RF-50: se dice el número del punto que marca cada botón', () => {
  // Botones por su cableado, y el punto que marca cada uno.
  it.each([
    ['pizarra', ['Cuatro', 'Cinco', 'Seis', 'Uno', 'Dos', 'Tres']],
    ['directa', ['Uno', 'Dos', 'Tres', 'Cuatro', 'Cinco', 'Seis']],
  ])('92 y 93: en %s, cada número al presionar y ninguno al soltar', async (cual, numeros) => {
    const { usuario, falso, sintesis } = await conVoz();
    if (cual === 'directa') {
      await sinContar(sintesis, () => usuario.click(boton('Directa, sin espejo')));
    }
    for (const [i, numero] of numeros.entries()) {
      falso.presionarPunto(i + 1);
      await adelantar(100);
      expect(sintesis.sonando).toBe(numero);
      sintesis.terminar();
      falso.soltarPunto(i + 1);
      await adelantar(100);
      expect(sintesis.sonando).toBe('');
    }
    expect(sintesis.dichas).toEqual(numeros);
  });

  it('95: varios botones casi a la vez: el primero, y los demás juntos', async () => {
    const { falso, sintesis } = await conVoz();
    await presionar(falso, 1, 4, 5);
    expect(sintesis.dichas).toEqual(['Uno']);
    sintesis.terminar();
    await adelantar(0);
    expect(sintesis.dichas).toEqual(['Uno', 'Cuatro y cinco']);
    expect(audio.sonidos).toEqual(['clic']);
  });

  it('97: un punto repetido', async () => {
    const { falso, sintesis } = await conVoz();
    await pulsar(falso, 4);
    sintesis.terminar();
    await pulsar(falso, 4);
    expect(sintesis.sonando).toBe('El cuatro ya está marcado');
  });

  it('101: un punto que se recupera del `chord` se dice, sin clic', async () => {
    const { falso, sintesis } = await conVoz();
    emitirAcorde(falso, 9);
    await adelantar(0);
    expect(sintesis.dichas).toEqual(['Uno y cuatro']);
    expect(audio.sonidos).toEqual([]);
  });

  it('103: al volver a la letra con el botón presionado, no se repite', async () => {
    const { usuario, falso, region } = await conLector();
    await presionar(falso, 1);
    await pasar(200);
    await dictar(usuario, 'c');
    await dictar(usuario, 'a');
    await pasar(1_000);
    await presionar(falso, 2);
    await pasar(200);
    expect(region).toEqual(['Uno', 'Dos']);
  });

  it('107 y 110: un roce durante una presentación no se dice; al terminar, sí', async () => {
    const { usuario, falso, sintesis } = await conVoz();
    await usuario.click(boton(PRESENTAR));
    await adelantar(100);
    expect(sintesis.sonando).toMatch(/^Letra 10 de 10/);
    await pulsar(falso, 1);
    sintesis.terminar();
    await adelantar(100);
    expect(sintesis.dichas.filter(esNumero)).toEqual([]);
    await pulsar(falso, 1);
    expect(sintesis.sonando).toBe('Uno');
  });

  it('107: un botón apoyado desde antes de un reinicio no se dice, ni al soltarlo', async () => {
    const { falso, region } = await conLector();
    falso.presionarPunto(4);
    await pasar(1_000);
    expect(region).toEqual(['Uno']); // en pizarra, el botón 4 marca el punto 1
    falso.reiniciar();
    await pasar(1_500);
    falso.soltarPunto(4);
    await pasar(1_000);
    expect(region.length).toBeGreaterThan(1); // sí se avisó el reinicio
    expect(region.filter(esNumero)).toEqual(['Uno']);
    await pulsar(falso, 2);
    await pasar(200);
    expect(region.filter(esNumero)).toEqual(['Uno', 'Dos']);
  });

  it('108: en la comparación no se dice ninguno', async () => {
    const { falso, region } = await conLector();
    cambiarOpciones(falso, { responderAck: false });
    emitirAcorde(falso, 3);
    await adelantar(100);
    await esperarElCierre();
    region.length = 0;
    await pulsar(falso, 1); // la letra correcta todavía sube
    await confirmar(falso);
    await pasar(1_500);
    await pulsar(falso, 1); // baja la celda
    await pasar(1_000);
    await pulsar(falso, 1); // mientras baja
    await confirmar(falso);
    await pasar(1_000);
    expect(region.filter(esNumero)).toEqual([]);
    expect(region.at(-1)).toBe('Escriba la a.');
  });

  it('109: con la escritura cerrada, tampoco', async () => {
    const { falso } = await montar();
    const region = registrarCadaAnuncio(screen.getByRole('status'), true);
    await pulsar(falso, 1);
    emitirAcorde(falso, 1);
    await pasar(2_000);
    expect(region.filter(esNumero)).toEqual([]);
    expect(region.at(-1)).toMatch(/^Todavía no se puede escribir/);
  });

  it('112 y 113: ni con el teclado ni con la celda virtual', async () => {
    const { usuario, region } = await conLector();
    tecla('keyDown', 'f');
    tecla('keyUp', 'f');
    await pasar(1_000);
    await enviarVirtual(usuario, 1, 2);
    await pasar(1_000);
    expect(region).toEqual([ACIERTO, 'Correcto: la be. Ahora escriba la ce.']);
  });
});

describe('RF-50: el número y los demás mensajes', () => {
  it('122 y 123: durante el resultado espera, y el resultado se oye completo', async () => {
    const { falso, sintesis } = await conVoz();
    emitirAcorde(falso, 1);
    await adelantar(100);
    await esperarElCierre();
    await adelantar(400);
    expect(sintesis.sonando).toBe(ACIERTO);
    await pulsar(falso, 1, 2);
    expect(sintesis.sonando).toBe(ACIERTO);
    sintesis.terminar();
    await adelantar(0);
    expect(sintesis.sonando).toBe('Uno y dos');
    // Quien tiene baja visión sigue viendo la consigna.
    expect(screen.getByText(ACIERTO)).toBeTruthy();
  });

  it('123: si esperó más de 2 s, dice qué hay marcado', async () => {
    const { usuario, falso, sintesis } = await conVoz();
    await usuario.click(boton('Repetir instrucción'));
    await adelantar(100);
    await presionar(falso, 1, 4);
    await adelantar(2_200);
    sintesis.terminar();
    await adelantar(0);
    expect(sintesis.sonando).toBe('Puntos marcados: uno y cuatro');
  });

  it('125 y 157: con 1 s, el resultado corta el número y descarta los demás', async () => {
    const { usuario, falso, sintesis } = await conVoz();
    await sinContar(sintesis, () => dictar(usuario, 'd'));
    await sinContar(sintesis, () => elegirTiempo(usuario, 1));
    await pulsar(falso, 1, 4, 5);
    await esperarElCierre();
    sintesis.terminaSola = true;
    await pasar(2_000);
    expect(sintesis.dichas).toEqual(['Uno', 'Correcto: la de. Ahora escriba la e.']);
  });

  it('156: con 1 s y un solo punto, el número sale antes que el resultado', async () => {
    const { usuario, falso, sintesis } = await conVoz();
    await sinContar(sintesis, () => elegirTiempo(usuario, 1));
    sintesis.terminaSola = true;
    await pulsar(falso, 1);
    await esperarElCierre();
    await pasar(500);
    expect(sintesis.dichas).toEqual(['Uno', ACIERTO]);
  });

  it.each(['pantalla', 'dispositivo'])(
    '126: repetir la instrucción desde %s corta el número y después dice lo marcado',
    async (desde) => {
      const { usuario, falso, sintesis } = await conVoz();
      await presionar(falso, 1, 4);
      if (desde === 'pantalla') await usuario.click(boton('Repetir instrucción'));
      else falso.emitir({ t: 'key', k: 'repeat' });
      await adelantar(100);
      expect(sintesis.sonando).toBe('Escriba la a.');
      sintesis.terminar();
      await adelantar(0);
      expect(sintesis.sonando).toBe('Puntos marcados: uno y cuatro');
      expect(screen.getByText(MARCADOS).textContent).toContain('puntos 1 y 4');
    },
  );

  it('130 y 132: con el lector, el primero solo, los demás juntos y el resultado de último', async () => {
    const { usuario, falso, region } = await conLector();
    await dictar(usuario, 'g');
    for (const punto of [1, 2, 4, 5]) {
      await pulsar(falso, punto);
      await adelantar(100);
    }
    await pasar(1_000);
    expect(region).toEqual(['Uno', 'Dos, cuatro y cinco']);
    await esperarElCierre();
    await pasar(3_000);
    expect(region.slice(2)).toEqual(['Correcto: la ge. Ahora escriba la hache.']);
  });

  it('132: con el lector, los que no alcanzaron a escribirse se descartan', async () => {
    const { usuario, falso, region } = await conLector();
    await elegirTiempo(usuario, 1);
    await dictar(usuario, 'c');
    await pulsar(falso, 1);
    await pasar(800);
    await pulsar(falso, 1); // una frase larga: la región queda ocupada más de 1 s
    await pasar(100);
    await pulsar(falso, 4);
    await esperarElCierre();
    await pasar(3_000);
    expect(region).toEqual([
      'Uno',
      'El uno ya está marcado',
      'Correcto: la ce. Ahora escriba la de.',
    ]);
  });

  it('134: dos letras seguidas con el mismo punto lo dicen las dos veces', async () => {
    const { falso, region } = await conLector();
    for (const puntos of [[1], [1, 2]]) {
      await pulsar(falso, ...puntos);
      await pasar(1_000);
      await esperarElCierre();
      await pasar(1_000);
    }
    expect(region.filter((texto) => texto === 'Uno')).toHaveLength(2);
  });
});

describe('RF-50: lo que descarta los números', () => {
  type Accion = (usuario: Usuario, falso: FirmwareFalso) => unknown;
  const ACCIONES: [string, Accion][] = [
    ['135: cambiar la letra', (u) => dictar(u, 'c')],
    ['135: cambiar la orientación', (u) => u.click(boton('Directa, sin espejo'))],
    ['136: presentar', (u) => u.click(boton(PRESENTAR))],
    ['136: pasar de letra', (u) => u.click(boton(SIGUIENTE))],
    ['136: mostrar en la celda', (u) => u.click(boton('Mostrar en la celda'))],
    ['137: una tecla de puntos', () => tecla('keyDown', 'f')],
    ['137: enviar la celda virtual', (u) => enviarVirtual(u, 1)],
    ['138: pasar al lector', (u) => u.click(boton('Usar mi lector de pantalla'))],
    ['139: un reinicio', (_u, falso) => falso.reiniciar()],
    ['139: retirar el cable', (_u, falso) => falso.desconectarCable()],
    ['141: cerrar la página', () => window.dispatchEvent(new Event('pagehide'))],
  ];

  it.each(ACCIONES)('%s', async (_que, hacer) => {
    const { usuario, falso, sintesis } = await conVoz();
    const region = registrarCadaAnuncio(screen.getByRole('status'), true);
    await presionar(falso, 1); // sostenido: lo marcado puede quedar en pausa (caso 54)
    await pulsar(falso, 2);
    expect(sintesis.sonando).toBe('Uno');
    await hacer(usuario, falso);
    await adelantar(100);
    expect(sintesis.sonando).not.toBe('Uno');
    sintesis.terminaSola = true;
    await pasar(3_000);
    expect([...sintesis.dichas, ...region].filter(esNumero)).toEqual(['Uno']);
  });

  it('137: el clic de la tecla que toma el control sí suena', async () => {
    const { falso } = await conVoz();
    await pulsar(falso, 2);
    await adelantar(100);
    audio.notas.length = 0;
    tecla('keyDown', 'f');
    expect(audio.sonidos).toEqual(['clic']);
  });

  it('136: una herramienta de prueba', async () => {
    const { usuario, falso, sintesis } = await conVoz({}, true);
    await pulsar(falso, 1, 2);
    expect(sintesis.sonando).toBe('Uno');
    await usuario.click(boton('Bajar todos los puntos'));
    sintesis.terminaSola = true;
    await pasar(3_000);
    expect(sintesis.dichas).toEqual(['Uno', 'Todos los puntos están abajo.']);
  });

  it('135: cambiar de módulo', async () => {
    const { usuario, falso, sintesis } = await conVoz();
    await sinContar(sintesis, () => escribir(falso, MASCARAS_A_J));
    await pulsar(falso, 1, 2);
    await usuario.click(boton(/^Módulo 2/));
    sintesis.terminaSola = true;
    await pasar(3_000);
    expect(sintesis.dichas.filter(esNumero)).toEqual(['Uno']);
  });

  it('126: entrar otra vez al mismo módulo no borra lo marcado, y se dice después', async () => {
    const { usuario, falso, sintesis } = await conVoz();
    await pulsar(falso, 1, 2);
    sintesis.terminaSola = true;
    await usuario.click(boton(/^Módulo 1/));
    await pasar(300);
    expect(sintesis.dichas[1]).toMatch(/^Módulo 1.* Escriba la a\.$/);
    expect(sintesis.dichas.slice(2)).toEqual(['Puntos marcados: uno y dos']);
  });

  it('140: un `press` y un `boot` juntos: el número no sigue sonando', async () => {
    const { falso, sintesis } = await conVoz();
    cambiarOpciones(falso, { fragmentar: false });
    falso.emitirTexto(
      `${JSON.stringify({ t: 'press', p: 8, m: 8 })}\n${JSON.stringify({ t: 'boot', fw: '0.2.2' })}\n`,
    );
    await adelantar(100);
    expect(esNumero(sintesis.sonando)).toBe(false);
    const antes = sintesis.dichas.length;
    sintesis.terminaSola = true;
    await pasar(3_000);
    expect(sintesis.dichas.slice(antes).filter(esNumero)).toEqual([]);
    expect(sintesis.dichas.join(' ')).toContain('Los puntos que había marcado se borraron.');
  });

  it('138: tras cambiar de modo, el siguiente sale por el modo nuevo', async () => {
    const { usuario, falso, sintesis } = await conVoz();
    const region = registrarCadaAnuncio(screen.getByRole('status'), true);
    await pulsar(falso, 1);
    await usuario.click(boton('Usar mi lector de pantalla'));
    await pulsar(falso, 2);
    await pasar(1_000);
    expect(sintesis.dichas).toEqual(['Uno']);
    expect(region).toEqual(['Listo. El sitio le hablará por su lector de pantalla', 'Dos']);
  });
});

describe('RF-50: la casilla del número en «Ajustes»', () => {
  const NOTA =
    'Ajuste provisional: al recargar la página, los clics, los tonos y los números vuelven a quedar activados. El número se dice solo con los botones del dispositivo. Si desactiva las dos casillas, no oirá nada al marcar un punto con los botones, hasta que se diga el resultado.';

  it('148 y 149: las dos casillas, activadas, en un grupo con nombre y con la nota', async () => {
    await montar();
    const grupo = screen.getByRole('group', { name: 'Qué se oye al escribir' });
    const casillas = within(grupo).getAllByRole<HTMLInputElement>('checkbox');
    expect(casillas).toEqual([casillaDelNumero(), casillaDeSonidos()]);
    expect(casillas.map((c) => c.checked)).toEqual([true, true]);
    const nota = document.getElementById(grupo.getAttribute('aria-describedby')!);
    expect(nota!.textContent).toBe(NOTA);
    // La nota es del grupo: el lector no la repite en cada casilla.
    expect(casillas.map((c) => c.getAttribute('aria-describedby'))).toEqual([null, null]);
    vi.useRealTimers(); // axe espera con el reloj
    const { violations } = await axe.run(document.body, {
      rules: { 'color-contrast': { enabled: false } },
    });
    expect(violations.map((v) => v.id)).toEqual([]);
  });

  it('150: al desactivarla calla el número y descarta los demás; los clics siguen', async () => {
    const { usuario, falso, sintesis } = await conVoz();
    await pulsar(falso, 1, 2);
    expect(sintesis.sonando).toBe('Uno');
    await usuario.click(casillaDelNumero());
    await adelantar(100);
    expect(casillaDelNumero().checked).toBe(false);
    expect(sintesis.sonando).toBe('Listo. Ya no se dirá el número de cada punto.');
    sintesis.terminar();
    audio.notas.length = 0;
    await pulsar(falso, 2);
    await adelantar(100);
    expect(audio.sonidos).toEqual(['clic doble']);
    expect(sintesis.sonando).toBe('');
    await usuario.click(casillaDelNumero());
    await adelantar(100);
    expect(sintesis.sonando).toBe('Listo. Al marcar un punto se dirá su número.');
    sintesis.terminar();
    await pulsar(falso, 3);
    expect(sintesis.sonando).toBe('Tres');
  });

  it('151: sin los sonidos, el número se sigue diciendo', async () => {
    const { usuario, falso, region } = await conLector();
    await usuario.click(casillaDeSonidos());
    await pulsar(falso, 1);
    await pasar(200);
    expect(audio.sonidos).toEqual([]);
    expect(region).toEqual(['Uno']);
  });

  it('152: con el lector, el sitio no anuncia el cambio', async () => {
    const { usuario, falso, region } = await conLector();
    await usuario.click(casillaDelNumero());
    await pulsar(falso, 1);
    await pasar(500);
    expect(region).toEqual([]);
  });

  it('153: en la comparación, la confirmación no se salta la invitación', async () => {
    const { usuario, falso, sintesis } = await conVoz();
    cambiarOpciones(falso, { responderAck: false });
    emitirAcorde(falso, 3);
    await adelantar(100);
    await esperarElCierre();
    await adelantar(400);
    await usuario.click(casillaDelNumero());
    await confirmar(falso);
    expect(sintesis.sonando).toBe('Escribió la be. Sobra el punto 2.');
    sintesis.terminar();
    await adelantar(100);
    expect(sintesis.sonando).toBe('Listo. Ya no se dirá el número de cada punto.');
    sintesis.terminar();
    await adelantar(100);
    expect(sintesis.sonando).toMatch(/^Esta es la a\. Toque la celda y compare\./);
  });

  it('153: con la letra lista para otro intento, la confirmación dice cómo seguir', async () => {
    const { usuario, falso, sintesis } = await conVoz();
    sintesis.terminaSola = true;
    emitirAcorde(falso, 3);
    await adelantar(100);
    await esperarElCierre();
    await pasar(2_000);
    expect(sintesis.dichas.join(' ')).toContain('Toque la celda y compare.');
    sintesis.dichas.length = 0;
    await usuario.click(casillaDelNumero());
    await pasar(500);
    expect(sintesis.dichas.join(' ')).toMatch(
      /^Listo\. Ya no se dirá el número de cada punto\. Para intentar otra vez la a, presione/,
    );
  });

  it('154: las dos se conservan al reiniciar, cambiar de módulo, reconectar y cambiar de modo; no se guardan', async () => {
    const guardar = vi.spyOn(Storage.prototype, 'setItem');
    const { usuario, falso } = await escribiendo();
    guardar.mockClear();
    const estan = () => [casillaDelNumero().checked, casillaDeSonidos().checked];
    await usuario.click(casillaDelNumero());
    await usuario.click(casillaDeSonidos());
    expect(guardar).not.toHaveBeenCalled();
    falso.reiniciar();
    await pasar(2_000);
    expect(estan()).toEqual([false, false]);
    await escribir(falso, MASCARAS_A_J);
    await usuario.click(boton(/^Módulo 2/));
    expect(boton(/^Módulo 2/).getAttribute('aria-current')).not.toBeNull();
    expect(estan()).toEqual([false, false]);
    falso.desconectarCable();
    await pasar(500);
    await usuario.click(boton(NOMBRE_BOTON_RECONECTAR));
    await pasar(1_500);
    expect(screen.getByRole('heading', { name: 'Practicar: escritura' })).toBeTruthy();
    expect(estan()).toEqual([false, false]);
    instalarSintesis();
    await usuario.click(boton('Usar la voz del sitio'));
    await pasar(500);
    expect(estan()).toEqual([false, false]);
    localStorage.setItem('braille.narracion', 'lector');
    cleanup();
    await montar();
    expect(estan()).toEqual([true, true]);
  });

  it('144: sin audio, solo la casilla de los sonidos explica el motivo', async () => {
    vi.stubGlobal('AudioContext', undefined);
    const { falso, region } = await conLector();
    const motivo = document.getElementById(casillaDeSonidos().getAttribute('aria-describedby')!);
    expect(motivo!.textContent).toMatch(/^Este navegador no puede reproducir clics ni tonos\./);
    expect(casillaDelNumero().getAttribute('aria-describedby')).toBeNull();
    await pulsar(falso, 1);
    await pasar(CIERRE_MS / 10);
    expect(region).toEqual(['Uno']);
  });
});
