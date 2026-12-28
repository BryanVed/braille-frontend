// Doble de `speechSynthesis` (jsdom no lo trae). Empieza, termina, falla o se queda callado cuando la
// prueba lo ordena. No demuestra cómo se comporta un navegador real: eso son los casos N-34 a N-42.
import { vi } from 'vitest';
import { esNumero } from './numeros';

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
  /** Los números de los puntos (RF-50), que terminan apenas empiezan. */
  readonly numeros: string[] = [];
  /** false: los números son una frase más, que termina cuando la prueba lo ordena. */
  numerosAparte = true;
  frase: FraseFalsa | null = null;
  /** false: la frase no empieza sola (navegador que no avisa). */
  empiezaSola = true;
  /** true: cada frase termina apenas empieza. */
  terminaSola = false;
  /** true: exige una tecla o un clic, como Chrome desde la versión 71. */
  bloqueada = false;
  /** true: `cancel` avisa el error en el acto, y no un instante después. */
  cancelaEnElActo = false;
  /** true: se pierde lo que se manda a decir apenas se cancela, como a veces en Chrome y Edge. */
  pierdeTrasCancelar = false;
  private canceladaEn = -Infinity;
  /** Lo que espera a que termine la frase que suena: el navegador no la reemplaza. */
  private cola: FraseFalsa[] = [];
  private readonly oyentes = new Set<() => void>();

  constructor(private voces: ReturnType<typeof voz>[] = [voz('es-MX')]) {}

  getVoices = () => this.voces;
  addEventListener = (_tipo: string, oyente: () => void) => this.oyentes.add(oyente);
  removeEventListener = (_tipo: string, oyente: () => void) => this.oyentes.delete(oyente);

  speak = (frase: FraseFalsa) => {
    if (!this.vaAparte(frase)) this.pedidas.push(frase.text);
    if (this.pierdeTrasCancelar && Date.now() - this.canceladaEn < 20) return;
    if (this.frase) this.cola.push(frase);
    else this.poner(frase);
  };

  private vaAparte({ text }: FraseFalsa) {
    return this.numerosAparte && esNumero(text);
  }

  private poner(frase: FraseFalsa) {
    this.frase = frase;
    queueMicrotask(() => {
      if (this.frase !== frase) return;
      if (this.bloqueada) this.fallar('not-allowed');
      else if (this.empiezaSola) this.empezar();
    });
  }

  private soltar(): FraseFalsa {
    const frase = this.frase!;
    this.frase = null;
    const siguiente = this.cola.shift();
    if (siguiente) this.poner(siguiente);
    return frase;
  }

  /** Como en Chrome: la frase cortada recibe después un `error`, no un `end`. */
  cancel = () => {
    const cortada = this.frase;
    this.frase = null;
    this.cola = [];
    if (!cortada) return;
    this.canceladaEn = Date.now();
    const avisar = () => cortada.onerror?.({ error: 'canceled' });
    if (this.cancelaEnElActo) avisar();
    else queueMicrotask(avisar);
  };

  empezar() {
    const frase = this.frase!;
    const aparte = this.vaAparte(frase);
    (aparte ? this.numeros : this.dichas).push(frase.text);
    frase.onstart?.();
    if (this.terminaSola || aparte) this.terminar();
  }

  terminar() {
    this.soltar().onend?.();
  }

  fallar(error: Falla = 'synthesis-failed') {
    this.soltar().onerror?.({ error });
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
