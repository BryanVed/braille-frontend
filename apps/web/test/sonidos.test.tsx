// RF-36: qué suena, cuándo y qué pasa si el audio no está. Los números son los de los casos aprobados
// de F6.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Sonidos } from '../src/sonido/sonidos';
import { AudioFalso, instalarAudio } from './audio-falso';

const NUEVO = { nuevos: 1, repetidos: 0 };
const REPETIDO = { nuevos: 0, repetidos: 1 };

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

/** Con el audio ya creado por un clic en la página. */
function preparado(audio = new AudioFalso()) {
  instalarAudio(audio);
  const sonidos = new Sonidos();
  sonidos.preparar();
  vi.advanceTimersByTime(1_000);
  return { sonidos, audio };
}

describe('RF-36: los cuatro sonidos', () => {
  // Los valores aprobados, escritos a mano: altura, forma, comienzo y duración en ms, y volumen. Los de
  // madera llevan dos armónicos, más suaves y más cortos.
  it.each([
    ['clic', () => ['clic'], [[1047, 'sine', 0, 35, 0.22]]],
    [
      'clic doble',
      () => ['doble'],
      [
        [450, 'triangle', 0, 30, 0.25],
        [450, 'triangle', 60, 30, 0.25],
      ],
    ],
    [
      'acierto',
      () => ['acierto'],
      [
        [523, 'sine', 0, 90, 0.22],
        [659, 'sine', 60, 90, 0.22],
        [784, 'sine', 120, 110, 0.22],
      ],
    ],
    [
      'otra vez',
      () => ['otra vez'],
      [
        [440, 'sine', 0, 95, 0.18],
        [392, 'sine', 100, 120, 0.18],
      ],
    ],
  ] as const)('%s suena como se aprobó', (cual, sonido, esperadas) => {
    const { sonidos, audio } = preparado();
    if (cual === 'clic') sonidos.clic(NUEVO);
    else if (cual === 'clic doble') sonidos.clic(REPETIDO);
    else sonidos.tono(cual);
    const principales = audio.notas.filter((n) => n.hz < 1_100);
    expect(
      principales.map((n) => [n.hz, n.forma, n.desde - 10, n.hasta - n.desde, n.volumen]),
    ).toEqual(esperadas);
    expect(audio.sonidos).toEqual(sonido());
    const deMadera = cual === 'acierto' || cual === 'otra vez';
    expect(audio.notas).toHaveLength(esperadas.length * (deMadera ? 3 : 1));
  });

  it('los armónicos de la madera son más suaves y más cortos', () => {
    const { sonidos, audio } = preparado();
    sonidos.tono('otra vez');
    const [fundamental, segundo, tercero] = audio.notas;
    expect([segundo!.hz, tercero!.hz]).toEqual([1716, 4048]);
    expect(segundo!.volumen).toBeCloseTo(0.18 * 0.28);
    expect(tercero!.volumen).toBeCloseTo(0.18 * 0.08);
    expect(segundo!.hasta).toBeLessThan(fundamental!.hasta);
    expect(tercero!.hasta).toBeLessThan(segundo!.hasta);
  });

  it('114: el clic sale enseguida; ninguno se programa para después', () => {
    const { sonidos, audio } = preparado();
    for (let i = 0; i < 6; i += 1) {
      sonidos.clic(NUEVO);
      vi.advanceTimersByTime(60);
    }
    expect(audio.notas).toHaveLength(6);
    audio.notas.forEach((n) => expect(n.desde).toBeLessThanOrEqual(10));
  });

  it('un `press` que no marcó nada no suena', () => {
    const { sonidos, audio } = preparado();
    sonidos.clic({ nuevos: 0, repetidos: 0 });
    expect(audio.sonidos).toEqual([]);
  });

  it('151: apagados no suena ninguno, y el tono dice que no sonó', () => {
    const { sonidos, audio } = preparado();
    sonidos.activar(false);
    sonidos.clic(NUEVO);
    expect(sonidos.tono('acierto')).toBe(false);
    sonidos.activar(true);
    expect(sonidos.tono('acierto')).toBe(true);
    expect(audio.sonidos).toEqual(['acierto']);
  });
});

describe('ADR-0025: las pulsaciones casi simultáneas comparten un solo clic', () => {
  it('95 y 106: la ventana es de 50 ms desde el primero, y no se alarga', () => {
    const { sonidos, audio } = preparado();
    const oidos = [0, 30, 49, 50, 80, 99, 100].map((cuando, i, todos) => {
      vi.advanceTimersByTime(cuando - (todos[i - 1] ?? 0));
      const antes = audio.notas.length;
      sonidos.clic(NUEVO);
      return audio.notas.length > antes ? cuando : null;
    });
    expect(oidos.filter((c) => c !== null)).toEqual([0, 50, 100]);
  });

  it('163: si un mensaje trae uno nuevo y uno repetido, suena el del nuevo', () => {
    const { sonidos, audio } = preparado();
    sonidos.clic({ nuevos: 1, repetidos: 2 });
    expect(audio.sonidos).toEqual(['clic']);
  });

  it('163: en mensajes distintos vale el que sonó primero', () => {
    const { sonidos, audio } = preparado();
    sonidos.clic(REPETIDO);
    vi.advanceTimersByTime(20);
    sonidos.clic(NUEVO);
    expect(audio.sonidos).toEqual(['doble']);
  });

  it('un clic que no pudo sonar no abre la ventana', async () => {
    const { sonidos, audio } = preparado();
    audio.estado = 'suspended';
    sonidos.clic(NUEVO);
    await vi.advanceTimersByTimeAsync(5);
    sonidos.clic(NUEVO);
    expect(audio.sonidos).toEqual(['clic']);
  });

  it('el tono del resultado no espera ni ocupa la ventana', () => {
    const { sonidos, audio } = preparado();
    sonidos.clic(NUEVO);
    expect(sonidos.tono('acierto')).toBe(true);
    vi.advanceTimersByTime(50);
    sonidos.tono('otra vez');
    sonidos.clic(NUEVO);
    expect(audio.sonidos).toEqual(['clic', 'acierto', 'otra vez', 'clic']);
  });
});

describe('RF-36: límites del navegador', () => {
  it('142: el audio no se crea hasta el primer clic o tecla', () => {
    const audio = instalarAudio();
    const sonidos = new Sonidos();
    sonidos.clic(NUEVO);
    expect(sonidos.tono('acierto')).toBe(false);
    expect(audio.creados).toBe(0);
    sonidos.preparar();
    sonidos.preparar();
    expect(audio.creados).toBe(1);
  });

  it('143: con el audio detenido intenta reactivarlo, y ese clic no se guarda', async () => {
    const { sonidos, audio } = preparado();
    audio.estado = 'suspended';
    sonidos.clic(NUEVO);
    expect(audio.reactivar).toHaveBeenCalledOnce();
    await vi.advanceTimersByTimeAsync(1_000);
    expect(audio.sonidos).toEqual([]);
    sonidos.clic(NUEVO);
    expect(audio.sonidos).toEqual(['clic']);
  });

  it('143: si no logra reactivarlo, no falla nada y lo intenta otra vez', async () => {
    const { sonidos, audio } = preparado();
    audio.estado = 'suspended';
    audio.reactiva = false;
    expect(sonidos.tono('otra vez')).toBe(false);
    await vi.advanceTimersByTimeAsync(10);
    sonidos.preparar();
    await vi.advanceTimersByTimeAsync(10);
    expect(audio.reactivar).toHaveBeenCalledTimes(2);
    expect(sonidos.disponible).toBe(true);
  });

  it('144: sin audio en el navegador no hay error', () => {
    vi.stubGlobal('AudioContext', undefined);
    const sonidos = new Sonidos();
    expect(sonidos.disponible).toBe(false);
    sonidos.preparar();
    sonidos.clic(NUEVO);
    expect(sonidos.tono('acierto')).toBe(false);
  });

  it.each(['crearlo', 'sonar'])('144: si falla al %s, avisa que no está disponible', (cuando) => {
    const audio = instalarAudio();
    audio.fallaAlCrear = cuando === 'crearlo';
    audio.fallaAlSonar = cuando === 'sonar';
    const sonidos = new Sonidos();
    const alCambiar = vi.fn();
    const cancelar = sonidos.suscribir(alCambiar);
    expect(sonidos.disponible).toBe(true);
    sonidos.preparar();
    expect(sonidos.tono('acierto')).toBe(false);
    expect(sonidos.disponible).toBe(false);
    expect(alCambiar).toHaveBeenCalledOnce();
    cancelar();
  });
});
