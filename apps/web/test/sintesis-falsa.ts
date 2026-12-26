// Doble de `speechSynthesis` (jsdom no lo trae). Empieza, termina, falla o se queda callado cuando la
// prueba lo ordena. No demuestra cómo se comporta un navegador real: eso son los casos N-34 a N-42.
import { vi } from 'vitest';

type Falla = 'not-allowed' | 'synthesis-failed' | 'canceled';

export class FraseFalsa {
  lang = '';
  voice: unknown = null;
  onstart: (() => void) | null = null;
  onend: (() => void) | null = null;
  onerror: ((e: { error: Falla }) => void) | null = null;
  constructor(readonly text: string) {}
}

export const voz = (lang: string, localService = true, name = lang) => ({
  lang,
  localService,
  name,
  default: false,
  voiceURI: name,
});

export class SintesisFalsa {
  /** Todo lo que se mandó a decir, en orden. */
  readonly pedidas: string[] = [];
  /** Lo que de verdad empezó a sonar. */
  readonly dichas: string[] = [];
  frase: FraseFalsa | null = null;
  /** false: la frase no empieza sola (navegador que no avisa). */
  empiezaSola = true;
  /** true: cada frase termina apenas empieza. */
  terminaSola = false;
  /** true: exige una tecla o un clic, como Chrome desde la versión 71. */
  bloqueada = false;
  private readonly oyentes = new Set<() => void>();

  constructor(private voces: ReturnType<typeof voz>[] = [voz('es-MX')]) {}

  getVoices = () => this.voces;
  addEventListener = (_tipo: string, oyente: () => void) => this.oyentes.add(oyente);
  removeEventListener = (_tipo: string, oyente: () => void) => this.oyentes.delete(oyente);

  speak = (frase: FraseFalsa) => {
    this.pedidas.push(frase.text);
    this.frase = frase;
    queueMicrotask(() => {
      if (this.frase !== frase) return;
      if (this.bloqueada) this.fallar('not-allowed');
      else if (this.empiezaSola) this.empezar();
    });
  };

  /** Como en Chrome: la frase cortada recibe después un `error`, no un `end`. */
  cancel = () => {
    const cortada = this.frase;
    this.frase = null;
    if (cortada) queueMicrotask(() => cortada.onerror?.({ error: 'canceled' }));
  };

  empezar() {
    this.dichas.push(this.frase!.text);
    this.frase!.onstart?.();
    if (this.terminaSola) this.terminar();
  }

  terminar() {
    const frase = this.frase!;
    this.frase = null;
    frase.onend?.();
  }

  fallar(error: Falla = 'synthesis-failed') {
    const frase = this.frase!;
    this.frase = null;
    frase.onerror?.({ error });
  }

  llegarVoces(voces: ReturnType<typeof voz>[]) {
    this.voces = voces;
    this.oyentes.forEach((o) => o());
  }

  /** Lo que suena ahora; '' si está callada. */
  get sonando(): string {
    return this.frase?.text ?? '';
  }
}

export function instalarSintesis(sintesis = new SintesisFalsa()): SintesisFalsa {
  vi.stubGlobal('speechSynthesis', sintesis);
  vi.stubGlobal('SpeechSynthesisUtterance', FraseFalsa);
  return sintesis;
}
