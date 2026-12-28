import type { Pulsacion } from '@braille/core';

/** Cuánto espera el texto del resultado a que se distinga su tono (F6, P17). */
export const ESPERA_DEL_TONO_MS = 250;

/** Margen para que el navegador no recorte el comienzo de la nota. */
const MARGEN_S = 0.01;
/** Una subida exponencial no puede empezar en cero. */
const CASI_NADA = 0.0001;
/** Lo que tarda cada nota en llegar a su volumen, y lo mínimo que tarda en apagarse. */
const ENTRADA_S = 0.003;
const SALIDA_S = 0.01;

/** Cada nota: su altura en hercios, y su comienzo y duración en segundos. */
interface Nota {
  hz: number;
  desde: number;
  dura: number;
}

interface Sonido {
  notas: readonly Nota[];
  /** 1 es el máximo del navegador. Queda por debajo de la voz del sitio, que habla a 1. */
  volumen: number;
  forma?: OscillatorType;
  /** Suena a madera, como una marimba: ver `MADERA`. */
  deMadera?: true;
}

/**
 * Punto de partida aprobado el 2026-12-28 (F6): el volumen, la altura y la duración se ajustan aquí, con
 * la placa. Se distinguen por la cantidad de golpes o notas, por la altura y por si suben o bajan.
 */
export const SONIDOS = {
  clic: { notas: [{ hz: 1047, desde: 0, dura: 0.035 }], volumen: 0.22 },
  'clic doble': {
    notas: [
      { hz: 450, desde: 0, dura: 0.03 },
      { hz: 450, desde: 0.06, dura: 0.03 },
    ],
    volumen: 0.25,
    forma: 'triangle',
  },
  acierto: {
    notas: [
      { hz: 523, desde: 0, dura: 0.09 },
      { hz: 659, desde: 0.06, dura: 0.09 },
      { hz: 784, desde: 0.12, dura: 0.11 },
    ],
    volumen: 0.22,
    deMadera: true,
  },
  'otra vez': {
    notas: [
      { hz: 440, desde: 0, dura: 0.095 },
      { hz: 392, desde: 0.1, dura: 0.12 },
    ],
    volumen: 0.18,
    deMadera: true,
  },
} satisfies Record<string, Sonido>;

/** Armónicos de cada nota: veces la altura, y volumen y duración respecto de ella. */
const PURO = [{ veces: 1, volumen: 1, dura: 1 }];
const MADERA = [
  ...PURO,
  { veces: 3.9, volumen: 0.28, dura: 0.35 },
  { veces: 9.2, volumen: 0.08, dura: 0.15 },
];

/** Las pulsaciones que llegan en este tiempo desde un clic lo comparten (ADR-0025). */
const VENTANA_DEL_CLIC_MS = 50;

/**
 * Única puerta del audio del sitio (RF-36). Los sonidos los genera el navegador, sin archivos. Ninguno
 * es la única forma de saber algo: si el audio no está o falla, la práctica sigue igual.
 */
export class Sonidos {
  private audio: AudioContext | null = null;
  private activados = true;
  private sirve = typeof AudioContext !== 'undefined';
  /** Cuándo sonó el último clic. */
  private ultimoClic = -Infinity;
  private readonly oyentes = new Set<() => void>();

  /** false si el navegador no tiene audio o si falló al crearlo o al sonar. */
  get disponible(): boolean {
    return this.sirve;
  }

  /** Avisa cuando cambia `disponible`. Devuelve cómo dejar de oír. */
  readonly suscribir = (oyente: () => void) => {
    this.oyentes.add(oyente);
    return () => void this.oyentes.delete(oyente);
  };

  activar(activados: boolean): void {
    this.activados = activados;
  }

  /** Se llama con cada clic o tecla en la página: sin uno, el navegador no deja sonar nada. */
  preparar(): void {
    this.intentar(() => {
      this.audio ??= new AudioContext();
      this.reactivar(this.audio);
    });
  }

  /**
   * Confirma lo que se acaba de pulsar. Si no se marcó nada, no suena. Suena de inmediato o no suena:
   * ningún clic se programa para después (ADR-0025).
   */
  clic({ nuevos, repetidos }: Pulsacion): void {
    if ((nuevos | repetidos) === 0) return;
    const ahora = performance.now();
    if (ahora - this.ultimoClic < VENTANA_DEL_CLIC_MS) return;
    if (this.sonar(nuevos !== 0 ? 'clic' : 'clic doble')) this.ultimoClic = ahora;
  }

  /** Devuelve true si sonó: entonces el texto lo espera. */
  tono(cual: 'acierto' | 'otra vez'): boolean {
    return this.sonar(cual);
  }

  /** Con el audio detenido no suena ni se guarda para después: un clic tardío diría algo falso. */
  private sonar(cual: keyof typeof SONIDOS): boolean {
    const { audio } = this;
    if (!this.activados || !audio) return false;
    return this.intentar(() => {
      if (!this.reactivar(audio)) return false;
      tocar(audio, SONIDOS[cual]);
      return true;
    });
  }

  /** true si ya se puede sonar. Si no, lo pide: el navegador decide cuándo. */
  private reactivar(audio: AudioContext): boolean {
    if (audio.state === 'running') return true;
    audio.resume().catch(() => undefined); // se intenta otra vez con la próxima pulsación o clic
    return false;
  }

  private intentar(hacer: () => boolean | void): boolean {
    if (!this.sirve) return false;
    try {
      return hacer() === true;
    } catch {
      this.sirve = false;
      this.oyentes.forEach((avisar) => avisar());
      return false;
    }
  }
}

function tocar(audio: AudioContext, sonido: Sonido): void {
  const { notas, forma = 'sine', deMadera = false } = sonido;
  for (const nota of notas) {
    const empieza = audio.currentTime + MARGEN_S + nota.desde;
    for (const armonico of deMadera ? MADERA : PURO) {
      const termina = empieza + Math.max(nota.dura * armonico.dura, ENTRADA_S + SALIDA_S);
      const oscilador = audio.createOscillator();
      const ganancia = audio.createGain();
      oscilador.type = forma;
      oscilador.frequency.value = nota.hz * armonico.veces;
      ganancia.gain.setValueAtTime(CASI_NADA, empieza);
      ganancia.gain.exponentialRampToValueAtTime(
        sonido.volumen * armonico.volumen,
        empieza + ENTRADA_S,
      );
      ganancia.gain.exponentialRampToValueAtTime(CASI_NADA, termina);
      oscilador.connect(ganancia).connect(audio.destination);
      oscilador.start(empieza);
      oscilador.stop(termina + SALIDA_S);
    }
  }
}
