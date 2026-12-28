// Doble de Web Audio (jsdom no lo trae). Anota cada nota que se programa. No demuestra cómo suena ni
// cuánto tarda: eso es el caso N-64.
import { vi } from 'vitest';
import { SONIDOS } from '../src/sonido/sonidos';

interface Nota {
  hz: number;
  forma: string;
  /** Volumen más alto que alcanza. */
  volumen: number;
  /** Milisegundos desde que se pidió. */
  desde: number;
  hasta: number;
}

/** Cada sonido se reconoce por su primera nota. Sale de la definición: ajustar un valor no toca las pruebas. */
const SONIDO_POR_HZ = new Map<number, string>(
  Object.entries(SONIDOS).map(([nombre, { notas }]) => [notas[0]!.hz, nombre]),
);
/** Lo que se deja para que el navegador no recorte el comienzo. */
const MARGEN_MS = 10;
const enMs = (segundos: number) => Math.round(segundos * 1_000);

export class AudioFalso {
  /** Cuántas veces se creó el audio. */
  creados = 0;
  estado: AudioContextState = 'running';
  /** false: `resume` no logra reactivarlo. */
  reactiva = true;
  fallaAlCrear = false;
  fallaAlSonar = false;
  readonly notas: Nota[] = [];
  readonly reactivar = vi.fn(async () => {
    if (!this.reactiva) throw new Error('Sin gesto');
    // Como en el navegador: el estado cambia un instante después.
    await Promise.resolve();
    this.estado = 'running';
  });

  /** Los sonidos que se oyeron, en orden: cuenta la primera nota de cada uno, sin sus armónicos. */
  get sonidos(): string[] {
    return this.notas
      .filter((n) => n.desde <= MARGEN_MS && SONIDO_POR_HZ.has(n.hz))
      .map((n) => SONIDO_POR_HZ.get(n.hz)!);
  }

  crear() {
    if (this.fallaAlCrear) throw new Error('No hay salida de audio');
    this.creados += 1;
    const estado = () => this.estado;
    return {
      get state() {
        return estado();
      },
      currentTime: 0,
      destination: {},
      resume: this.reactivar,
      createGain: () => this.crearGanancia(),
      createOscillator: () => this.crearOscilador(),
    };
  }

  private crearGanancia() {
    const ganancia = {
      volumen: 0,
      hasta: 0,
      gain: {
        setValueAtTime: () => undefined,
        exponentialRampToValueAtTime: (volumen: number, cuando: number) => {
          ganancia.volumen = Math.max(ganancia.volumen, volumen);
          ganancia.hasta = enMs(cuando);
        },
      },
      connect: <T>(destino: T) => destino,
    };
    return ganancia;
  }

  private crearOscilador() {
    if (this.fallaAlSonar) throw new Error('Falló el audio');
    let ganancia: ReturnType<AudioFalso['crearGanancia']> | null = null;
    const oscilador = {
      type: 'sine',
      frequency: { value: 0 },
      connect: (destino: ReturnType<AudioFalso['crearGanancia']>) => (ganancia = destino),
      start: (desde: number) => {
        const { volumen, hasta } = ganancia!;
        const hz = Math.round(oscilador.frequency.value);
        this.notas.push({ hz, forma: oscilador.type, volumen, desde: enMs(desde), hasta });
      },
      stop: () => undefined,
    };
    return oscilador;
  }
}

export function instalarAudio(audio = new AudioFalso()): AudioFalso {
  vi.stubGlobal(
    'AudioContext',
    // Se usa con `new`: devuelve el doble.
    function AudioContext() {
      return audio.crear();
    },
  );
  return audio;
}
