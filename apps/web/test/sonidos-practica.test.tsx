// RF-36: qué se oye al escribir y con el resultado, en la práctica completa y con un doble del audio.
// Los números son los de los casos aprobados de F6.
import { cleanup, fireEvent, screen, within } from '@testing-library/react';
import axe from 'axe-core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { FirmwareFalso } from '@braille/device/pruebas';
import {
  CIERRE_MS,
  MASCARAS_A_J,
  adelantar,
  conElRelojQuieto,
  emitirAcorde,
  presentarLetras,
  usarRelojSimulado,
  type Usuario,
} from './ayudas';
import {
  MARCADOS,
  cambiarOpciones,
  confirmar,
  dictar,
  enviarVirtual,
  escribiendo,
  escribiendoConVoz,
  fallar,
  ordenes,
  pasar,
  presionar,
  pulsar,
  soltar,
  tecla,
} from './ayudas-escritura';
import { PRESENTAR, boton, cerrarLetra, montar } from './ayudas-modulo';
import { instalarAudio, type AudioFalso } from './audio-falso';
import { instalarSintesis } from './sintesis-falsa';

vi.setConfig({ testTimeout: 30_000 });
usarRelojSimulado();

const ACIERTO = 'Correcto: la a. Ahora escriba la be.';
const ERROR = 'Escribió la be. Sobró el punto 2.';
const INVITACION = /^Esta es la a\. Toque la celda y compare\./;
const DESACTIVADOS = 'Listo. Los clics y los tonos están apagados. La voz sigue igual.';
const ACTIVADOS = 'Listo. Sonarán los clics al marcar y los tonos del resultado.';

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

const casilla = () =>
  screen.getByRole<HTMLInputElement>('checkbox', { name: 'Reproducir clics y tonos' });
/** Una pulsación suelta: lejos de la anterior. */
async function pulsarConCalma(falso: FirmwareFalso, ...puntos: number[]) {
  for (const punto of puntos) {
    await pulsar(falso, punto);
    await adelantar(100);
  }
}
/** Con la letra marcada y la cuenta casi cumplida. Los sonidos se cuentan desde aquí. */
async function casiAlCierre(falso: FirmwareFalso, ...puntos: number[]) {
  await pulsar(falso, ...puntos);
  await adelantar(CIERRE_MS - 50);
  audio.notas.length = 0;
}
const PASO_MS = 5;
/**
 * Avanza hasta que la letra se cierra, y como mucho `PASO_MS` más. No se calcula el instante: con el
 * equipo cargado, lo que envía el dispositivo puede atenderse unos milisegundos después.
 */
async function cerrarYa(falso: FirmwareFalso, ...puntos: number[]) {
  await casiAlCierre(falso, ...puntos);
  const abierta = () => audio.sonidos.length === 0 && screen.queryByText(MARCADOS) !== null;
  for (let i = 0; i < 40 && abierta(); i += 1) await adelantar(PASO_MS);
  expect(abierta()).toBe(false);
}

describe('RF-36: el clic de cada punto', () => {
  it('92, 93 y 104: cada botón suena al presionarlo; ni sostenerlo ni soltarlo suena', async () => {
    const { falso } = await escribiendo();
    for (const punto of [1, 2, 3, 4, 5, 6]) {
      audio.notas.length = 0;
      await presionar(falso, punto);
      expect(audio.sonidos).toEqual(['clic']);
      await adelantar(500);
      await soltar(falso, punto);
      expect(audio.sonidos).toEqual(['clic']);
    }
  });

  it('104: sostener uno mientras se presionan otros no lo repite', async () => {
    const { falso } = await escribiendo();
    await presionar(falso, 1);
    await adelantar(100);
    await pulsarConCalma(falso, 4, 5);
    await soltar(falso, 1);
    expect(audio.sonidos).toEqual(['clic', 'clic', 'clic']);
  });

  it('94, 95 y 106: varios botones casi a la vez comparten un clic y marcan todos', async () => {
    const { usuario, falso, anuncios } = await escribiendo();
    await dictar(usuario, 'd');
    await presionar(falso, 1, 4, 5); // tres `press` seguidos
    expect(audio.sonidos).toEqual(['clic']);
    await soltar(falso, 1, 4, 5);
    await cerrarLetra();
    await pasar(300);
    expect(anuncios.at(-1)).toMatch(/^Correcto: la de\./);
  });

  it('97 y 98: un punto que ya estaba marcado suena distinto, una vez por pulsación', async () => {
    const { falso } = await escribiendo();
    await pulsarConCalma(falso, 4, 4, 4);
    expect(audio.sonidos).toEqual(['clic', 'clic doble', 'clic doble']);
  });

  it('101 y 107: un `chord` sin su `press` marca el punto, sin clic', async () => {
    const { falso, anuncios } = await escribiendo();
    emitirAcorde(falso, 1);
    await adelantar(0);
    expect(audio.sonidos).toEqual([]);
    await cerrarLetra();
    await adelantar(300);
    expect(anuncios).toEqual([ACIERTO]);
  });

  it('105: suena encima de la voz, sin cortarla', async () => {
    const { usuario, falso, sintesis } = await escribiendoConVoz();
    await usuario.click(boton('Repetir instrucción'));
    await adelantar(100);
    await presionar(falso, 1);
    expect(audio.sonidos).toEqual(['clic']);
    expect(sintesis.sonando).toBe('Escriba la a.');
  });

  it('107: un roce mientras sube o se dice una letra no suena', async () => {
    const { usuario, falso, sintesis } = await escribiendoConVoz();
    cambiarOpciones(falso, { responderAck: false });
    await usuario.click(boton(PRESENTAR));
    await pulsar(falso, 1);
    await confirmar(falso);
    await adelantar(100);
    expect(sintesis.sonando).toMatch(/^Letra 10 de 10/);
    await pulsar(falso, 1);
    expect(audio.sonidos).toEqual([]);
    sintesis.terminar();
    await pulsar(falso, 1); // 110: baja la celda y cuenta
    expect(audio.sonidos).toEqual(['clic']);
    expect(ordenes(falso).at(-1)).toBe(0);
  });

  it('108: en la comparación no suena ningún botón, tampoco el que baja la celda', async () => {
    const { falso, anuncios } = await escribiendo();
    cambiarOpciones(falso, { responderAck: false });
    await cerrarYa(falso, 1, 2);
    await adelantar(400);
    await pulsarConCalma(falso, 1); // la letra correcta todavía sube
    await confirmar(falso);
    await pasar(1_000);
    expect(anuncios.at(-1)).toMatch(INVITACION);
    await pulsarConCalma(falso, 1); // baja la celda
    await pulsarConCalma(falso, 1); // mientras baja
    expect(audio.sonidos).toEqual(['otra vez']);
    await confirmar(falso);
    await pasar(200);
    await pulsarConCalma(falso, 1);
    expect(audio.sonidos).toEqual(['otra vez', 'clic']);
  });

  it('109 y 120: con la escritura cerrada no suena nada', async () => {
    const { falso, anuncios } = await montar();
    await pulsar(falso, 1);
    await adelantar(1_000);
    expect(anuncios.at(-1)).toMatch(/^Todavía no se puede escribir/);
    expect(audio.sonidos).toEqual([]);
  });

  it.each([
    ['acertó, suena el clic de la letra siguiente', [1], ['clic', 'acierto', 'clic']],
    ['falló, el botón se ignora', [2], ['clic', 'otra vez']],
  ] as const)('111: si la letra vencida %s', async (_que, puntos, esperados) => {
    const { falso } = await escribiendo();
    await pulsar(falso, ...puntos);
    const real = performance.now.bind(performance);
    vi.spyOn(performance, 'now').mockImplementation(() => real() + 3_500);
    await pulsar(falso, 1);
    expect(audio.sonidos).toEqual(esperados);
  });

  it('112: con el teclado, un clic por tecla nueva; ni al repetirse ni al soltarla', async () => {
    const { anuncios } = await escribiendo();
    for (const letra of ['f', 'd', 'j']) {
      tecla('keyDown', letra);
      await adelantar(100);
    }
    fireEvent.keyDown(screen.getByRole('application'), { key: 'f', code: 'KeyF', repeat: true });
    tecla('keyUp', 'f');
    tecla('keyUp', 'd');
    expect(audio.sonidos).toEqual(['clic', 'clic', 'clic']);
    expect(anuncios).toEqual([]);
  });

  it('112: en la comparación una tecla no suena, y durante una presentación sí', async () => {
    const { usuario, falso, anuncios } = await escribiendo();
    cambiarOpciones(falso, { responderAck: false });
    await usuario.click(boton(PRESENTAR));
    tecla('keyDown', 'd'); // cancela la presentación y cuenta
    expect(audio.sonidos).toEqual(['clic']);
    tecla('keyUp', 'd');
    await pasar(1_000);
    expect(anuncios.at(-1)).toMatch(/^Marcó el punto 2\./);
    tecla('keyDown', 'f');
    tecla('keyDown', 'd');
    expect(audio.sonidos).toEqual(['clic', 'otra vez']);
  });

  it('113: en la celda virtual suena al marcar y no al desmarcar', async () => {
    const { usuario } = await escribiendo();
    const punto = within(screen.getByRole('region', { name: 'Celda virtual' })).getByRole(
      'button',
      { name: '1' },
    );
    await usuario.click(punto);
    expect(audio.sonidos).toEqual(['clic']);
    await usuario.click(punto);
    expect(audio.sonidos).toEqual(['clic']);
  });

  it('113: también mientras la letra correcta sube, porque el punto queda marcado', async () => {
    const { usuario, falso } = await escribiendo();
    cambiarOpciones(falso, { responderAck: false });
    await cerrarYa(falso, 1, 2);
    await adelantar(400);
    await usuario.click(
      within(screen.getByRole('region', { name: 'Celda virtual' })).getByRole('button', {
        name: '1',
      }),
    );
    expect(audio.sonidos).toEqual(['otra vez', 'clic']);
  });
});

describe('RF-36: el tono del resultado', () => {
  it.each([
    ['los botones', async (_: Usuario, falso: FirmwareFalso) => cerrarYa(falso, 1)],
    [
      'el teclado',
      async () => {
        tecla('keyDown', 'f');
        audio.notas.length = 0;
        tecla('keyUp', 'f');
      },
    ],
  ] as const)('115 y 117: acierto con %s: el tono y 250 ms después el texto', async (...caso) => {
    const [, responder] = caso;
    const { usuario, falso, sintesis } = await escribiendoConVoz();
    await conElRelojQuieto(async () => {
      await responder(usuario, falso);
      expect(audio.sonidos).toEqual(['acierto']);
      await adelantar(250 - 2 * PASO_MS);
      expect(sintesis.dichas).toEqual([]);
      await adelantar(3 * PASO_MS);
      expect(sintesis.dichas).toEqual([ACIERTO]);
    });
  });

  it('115: también con la celda virtual, y con el lector', async () => {
    const { usuario, anuncios } = await escribiendo();
    await enviarVirtual(usuario, 1);
    expect(audio.sonidos).toEqual(['clic', 'acierto']);
    expect(anuncios).toEqual([]);
    await pasar(300);
    expect(anuncios).toEqual([ACIERTO]);
  });

  it.each([
    ['espejo', 'd', 25, [1, 2, 4], /Es la de, pero invertida/],
    ['faltante', 'c', 9, [1], /Faltó el punto 4/],
    ['sobrante', 'a', 1, [1, 2], /Sobró el punto 2/],
    ['mixto', 'c', 9, [2, 6], /Faltaron.* y sobraron/],
  ])(
    '116 y 118: error %s: el mismo tono, sin esperar a la celda',
    async (_tipo, letra, mascara, puntos, texto) => {
      const { usuario, falso, anuncios } = await escribiendo();
      await dictar(usuario, letra);
      cambiarOpciones(falso, { responderAck: false });
      await cerrarYa(falso, ...puntos);
      expect(audio.sonidos).toEqual(['otra vez']);
      expect(anuncios).toEqual([]); // la orden a la celda no esperó los 250 ms
      expect(ordenes(falso).at(-1)).toBe(mascara);
      await pasar(300);
      expect(anuncios).toEqual([expect.stringMatching(texto)]);
    },
  );

  it('119: al aprobar el módulo suena el tono de acierto', async () => {
    const { falso, anuncios } = await escribiendo();
    for (const mascara of MASCARAS_A_J) {
      emitirAcorde(falso, mascara);
      await cerrarLetra();
      await pasar(300);
    }
    expect(anuncios.at(-1)).toMatch(/Módulo 1 aprobado/);
    expect(audio.sonidos).toEqual(MASCARAS_A_J.map(() => 'acierto'));
  });

  it('120: ni una falla de la celda, ni una celda virtual vacía, ni el cable suenan', async () => {
    const { usuario, falso, anuncios } = await escribiendo();
    await usuario.click(boton('Enviar celda'));
    await adelantar(100);
    cambiarOpciones(falso, { responderAck: false });
    await usuario.click(boton('Mostrar en la celda'));
    await fallar(falso);
    await adelantar(100);
    expect(anuncios.at(-1)).toMatch(/^La celda no respondió/);
    falso.desconectarCable();
    await adelantar(500);
    expect(audio.sonidos).toEqual([]);
  });

  it('121: una letra a medias al reiniciarse la placa no se evalúa ni suena', async () => {
    const { falso } = await escribiendo();
    await casiAlCierre(falso, 1);
    falso.reiniciar();
    await pasar(2_000);
    expect(audio.sonidos).toEqual([]);
  });
});

describe('RF-36: qué pasa dentro de los 250 ms del tono (P17)', () => {
  it.each(['voz', 'lector'] as const)(
    '159: con %s, un ack antes del texto no adelanta la invitación',
    async (modo) => {
      const conVoz = modo === 'voz' ? await escribiendoConVoz() : null;
      const { falso, anuncios } = conVoz ?? (await escribiendo());
      cambiarOpciones(falso, { responderAck: false });
      await cerrarYa(falso, 1, 2);
      await adelantar(50);
      await confirmar(falso);
      await adelantar(100);
      const dichas = conVoz?.sintesis.dichas ?? anuncios;
      expect(dichas).toEqual([]);
      await pulsar(falso, 1); // la invitación no se oye: se ignora
      if (conVoz) conVoz.sintesis.terminaSola = true;
      await pasar(1_500);
      // La voz dice los textos largos en varias frases.
      const [resultado, ...invitacion] = dichas;
      expect(resultado).toBe(ERROR);
      expect(invitacion.join(' ')).toMatch(INVITACION);
      expect(invitacion.join(' ').match(/Toque la celda/g)).toHaveLength(1);
      expect(audio.sonidos).toEqual(['otra vez']);
    },
  );

  it('160: un botón de la letra nueva suena y cuenta, y el resultado sale completo', async () => {
    const { falso, sintesis } = await escribiendoConVoz();
    await cerrarYa(falso, 1);
    await adelantar(100);
    await pulsar(falso, 1, 2);
    expect(audio.sonidos).toEqual(['acierto', 'clic']);
    expect(sintesis.dichas).toEqual([]);
    await adelantar(200);
    expect(sintesis.sonando).toBe(ACIERTO);
    await adelantar(CIERRE_MS + 200);
    expect(sintesis.dichas).toEqual([ACIERTO, 'Correcto: la be. Ahora escriba la ce.']);
  });

  it.each(['un boot', 'el cable retirado', 'el cierre de la página'])(
    '161 y 164: %s cancela el texto, y no se dice después',
    async (causa) => {
      const { falso, sintesis } = await escribiendoConVoz();
      await cerrarYa(falso, 1);
      await adelantar(100);
      expect(audio.sonidos).toEqual(['acierto']);
      if (causa === 'un boot') falso.reiniciar();
      else if (causa === 'el cable retirado') falso.desconectarCable();
      else window.dispatchEvent(new Event('pagehide'));
      sintesis.terminaSola = true;
      await pasar(3_000);
      expect(sintesis.dichas).not.toContain(ACIERTO);
    },
  );

  it('162: con la voz, tras cambiar de letra sale el resultado y después la consigna', async () => {
    const { usuario, falso, sintesis } = await escribiendoConVoz();
    await cerrarYa(falso, 1);
    await adelantar(50);
    await dictar(usuario, 'c');
    sintesis.terminaSola = true;
    await pasar(1_000);
    expect(sintesis.dichas).toEqual([ACIERTO, 'Escriba la ce.']);
  });

  it('162: con el lector, cambiar de letra no agrega nada', async () => {
    const { usuario, falso, anuncios } = await escribiendo();
    await cerrarYa(falso, 1);
    await adelantar(50);
    await dictar(usuario, 'c');
    await pasar(1_000);
    expect(anuncios).toEqual([ACIERTO]);
  });

  it.each(['apagados', 'sin audio', 'con el audio detenido'])(
    '165: %s, el resultado no espera',
    async (como) => {
      if (como === 'sin audio') vi.stubGlobal('AudioContext', undefined);
      const { usuario, falso, anuncios } = await escribiendo();
      if (como === 'apagados') await usuario.click(casilla());
      if (como === 'con el audio detenido') {
        audio.estado = 'suspended';
        audio.reactiva = false;
      }
      await cerrarYa(falso, 1);
      await adelantar(60 + PASO_MS);
      expect(anuncios).toEqual([ACIERTO]);
      expect(audio.sonidos).toEqual([]);
    },
  );
});

describe('RF-36: la casilla de los sonidos en «Ajustes»', () => {
  const textoDe = (elemento: HTMLElement) =>
    (elemento.getAttribute('aria-describedby') ?? '')
      .split(' ')
      .map((id) => document.getElementById(id)?.textContent)
      .join(' ');
  const descripcion = () => textoDe(casilla());

  it('148 y 149: activada, con encabezado, nombre y descripción', async () => {
    await montar();
    const ajustes = within(screen.getByRole('region', { name: 'Ajustes' }));
    expect(ajustes.getAllByRole('heading', { level: 3 }).at(-1)!.textContent).toBe(
      'Qué se oye al escribir',
    );
    expect(casilla().checked).toBe(true);
    // La nota es del grupo (RF-50), con su texto exacto en `numeros-practica.test.tsx`.
    const grupo = ajustes.getByRole('group', { name: 'Qué se oye al escribir' });
    expect(within(grupo).getByRole('checkbox', { name: 'Reproducir clics y tonos' })).toBe(
      casilla(),
    );
    expect(textoDe(grupo)).toMatch(
      /^Ajuste provisional: al recargar la página, los clics, los tonos/,
    );
    vi.useRealTimers(); // axe espera con el reloj
    const { violations } = await axe.run(document.body, {
      rules: { 'color-contrast': { enabled: false } },
    });
    expect(violations.map((v) => v.id)).toEqual([]);
  });

  it('151 y 152: con el lector rige de inmediato y el sitio no anuncia nada', async () => {
    const { usuario, falso, anuncios } = await escribiendo();
    await usuario.click(casilla());
    expect(casilla().checked).toBe(false);
    await pulsarConCalma(falso, 1);
    expect(audio.sonidos).toEqual([]);
    expect(anuncios).toEqual([]);
    await usuario.click(casilla());
    await pulsarConCalma(falso, 2);
    expect(audio.sonidos).toEqual(['clic']);
  });

  it('152: con la voz, confirma', async () => {
    const { usuario, sintesis } = await escribiendoConVoz();
    await usuario.click(casilla());
    await adelantar(300);
    expect(sintesis.sonando).toBe(DESACTIVADOS);
    await usuario.click(casilla());
    await adelantar(300);
    expect(sintesis.sonando).toBe(ACTIVADOS);
  });

  it('153: con la letra lista para otro intento, dice cómo seguir', async () => {
    const { usuario, falso, sintesis } = await escribiendoConVoz();
    await cerrarYa(falso, 1, 2);
    await adelantar(400);
    sintesis.terminar();
    await adelantar(400);
    expect(sintesis.sonando).toMatch(INVITACION);
    await usuario.click(casilla());
    await adelantar(400);
    expect(sintesis.sonando).toBe(DESACTIVADOS);
    sintesis.terminar();
    await adelantar(400);
    expect(sintesis.sonando).toMatch(/^Para intentar otra vez la a, presione/);
  });

  it.each(['la celda sube', 'suena el resultado'])(
    '153: si %s, no se salta la invitación',
    async (cuando) => {
      const { usuario, falso, sintesis } = await escribiendoConVoz();
      cambiarOpciones(falso, { responderAck: false });
      await cerrarYa(falso, 1, 2);
      await adelantar(400);
      if (cuando === 'suena el resultado') await confirmar(falso);
      await usuario.click(casilla());
      await usuario.click(casilla()); // vale la última
      if (cuando === 'la celda sube') await confirmar(falso);
      expect(sintesis.sonando).toBe(ERROR);
      sintesis.terminar();
      await adelantar(400);
      expect(sintesis.sonando).toBe(ACTIVADOS);
      const antes = ordenes(falso).length;
      await pulsar(falso, 1); // la invitación todavía no se oye: se ignora
      expect(ordenes(falso)).toHaveLength(antes);
      sintesis.terminar();
      await adelantar(400);
      expect(sintesis.sonando).toMatch(INVITACION);
      await pulsar(falso, 1); // ya se puede volver a intentar
      expect(ordenes(falso).at(-1)).toBe(0);
    },
  );

  it('153: si la voz no está disponible al pedirla de nuevo, no se corta la confirmación', async () => {
    const { usuario, falso, sintesis } = await escribiendoConVoz();
    cambiarOpciones(falso, { responderAck: false });
    await cerrarYa(falso, 1, 2);
    await adelantar(400);
    await confirmar(falso);
    await usuario.click(casilla());
    sintesis.terminar();
    await adelantar(400);
    expect(sintesis.sonando).toBe(DESACTIVADOS);
    sintesis.llegarVoces([]);
    await usuario.click(boton('Usar la voz del sitio'));
    await pasar(4_000);
    expect(sintesis.sonando).toBe(DESACTIVADOS);
  });

  it('153: al pasar al lector antes de la invitación, no dice una confirmación vieja', async () => {
    const { usuario, falso, anuncios } = await escribiendoConVoz();
    cambiarOpciones(falso, { responderAck: false });
    await cerrarYa(falso, 1, 2);
    await adelantar(400);
    await usuario.click(casilla());
    await usuario.click(boton('Usar mi lector de pantalla'));
    await usuario.click(casilla());
    await confirmar(falso);
    await pasar(1_500);
    expect(anuncios.at(-1)).toMatch(INVITACION);
    expect(anuncios.join(' ')).not.toContain('apagados');
  });

  it('154: se conserva al cambiar de modo y al reiniciarse la placa, y no se guarda', async () => {
    const guardar = vi.spyOn(Storage.prototype, 'setItem');
    const { usuario, falso } = await escribiendo();
    guardar.mockClear();
    await usuario.click(casilla());
    expect(guardar).not.toHaveBeenCalled();
    falso.reiniciar();
    await pasar(2_000);
    await usuario.click(boton(/^Módulo 2/));
    expect(casilla().checked).toBe(false);
    instalarSintesis();
    await usuario.click(boton('Usar la voz del sitio'));
    await pasar(500);
    expect(boton('Usar la voz del sitio').getAttribute('aria-pressed')).toBe('true');
    expect(casilla().checked).toBe(false);
    localStorage.setItem('braille.narracion', 'lector');
    cleanup();
    await montar();
    expect(casilla().checked).toBe(true);
  });

  it('142: conectar el dispositivo es el primer clic: el audio queda listo', async () => {
    const { usuario } = await montar();
    expect(audio.creados).toBe(1);
    await usuario.click(casilla());
    expect(audio.creados).toBe(1);
  });

  it('144: sin audio no desaparece: recibe el foco, no cambia y dice por qué', async () => {
    vi.stubGlobal('AudioContext', undefined);
    const { usuario, sintesis } = await escribiendoConVoz();
    const SIN_AUDIO = 'Este navegador no puede reproducir clics ni tonos. La voz sigue igual.';
    expect(casilla().getAttribute('aria-disabled')).toBe('true');
    expect(casilla().disabled).toBe(false);
    expect(casilla().checked).toBe(false);
    expect(descripcion()).toContain(SIN_AUDIO);
    await usuario.click(casilla());
    expect(document.activeElement).toBe(casilla());
    expect(casilla().checked).toBe(false);
    await adelantar(300);
    expect(sintesis.sonando).toBe(SIN_AUDIO);
  });

  it('144: si falla al sonar, la práctica sigue y la casilla lo explica', async () => {
    const { falso, anuncios } = await escribiendo();
    audio.fallaAlSonar = true;
    await pulsar(falso, 1);
    await cerrarLetra();
    expect(anuncios).toEqual([ACIERTO]);
    expect(descripcion()).toContain(
      'Este navegador no puede reproducir clics ni tonos. La narración sigue igual.',
    );
  });

  it('presentar las letras no hace sonar nada', async () => {
    const { usuario } = await montar();
    await presentarLetras(usuario, 2);
    expect(audio.sonidos).toEqual([]);
  });
});
