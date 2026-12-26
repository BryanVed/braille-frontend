/**
 * Voz del sitio: adaptador de `speechSynthesis` (RF-18). Dice un texto a la vez y siempre avisa en
 * qué quedó, aunque el navegador no lo haga: la práctica no puede quedarse muda ni bloqueada.
 */

/** 'sin voz': no hay ninguna en español. 'falla': la hay, pero no sonó. */
export type FallaDeVoz = 'sin voz' | 'falla';

/** Tras `alEmpezar` llega `alTerminar` o `alFallar`; `alFallar` también puede llegar solo. */
export interface EventosDeVoz {
  alEmpezar: () => void;
  alTerminar: () => void;
  alFallar: (motivo: FallaDeVoz) => void;
}

export interface SalidaDeVoz {
  /** true si hay una voz en español. La lista puede llegar tarde: espera hasta 2 s. */
  preparar(): Promise<boolean>;
  /** Corta lo que sonaba y dice el texto. Lo cortado no da más eventos. */
  decir(texto: string, eventos: EventosDeVoz): void;
  callar(): void;
}

const ESPERA_DE_VOCES_MS = 2_000;
const ESPERA_DE_INICIO_MS = 5_000;
/** Chrome y Edge pueden perder una frase si se les pide apenas se corta la anterior. */
const PAUSA_TRAS_CORTAR_MS = 50;
/** Las voces de Google se cortan en frases de más de unos 14 s; 160 caracteres duran menos. */
const LARGO_MAXIMO = 160;
/** El doble de lo que tarda una voz normal, para no cortar a una lenta. */
const duracionMaxima = (texto: string) => 3_000 + 150 * texto.length;

/** Parte un texto en trozos de frases completas; una frase muy larga, entre palabras. */
export function enTrozos(texto: string): string[] {
  const trozos: string[] = [];
  const agregar = (parte: string) => {
    const ultimo = trozos.at(-1);
    if (ultimo !== undefined && ultimo.length + 1 + parte.length <= LARGO_MAXIMO) {
      trozos[trozos.length - 1] = `${ultimo} ${parte}`;
    } else trozos.push(parte);
  };
  for (const frase of texto.split(/(?<=[.!?]) +/)) {
    if (frase.length <= LARGO_MAXIMO) agregar(frase);
    else frase.split(' ').forEach(agregar);
  }
  return trozos;
}

const esEspanol = ({ lang }: SpeechSynthesisVoice) => /^es([-_]|$)/i.test(lang);
const esDeColombia = ({ lang }: SpeechSynthesisVoice) => /^es[-_]CO$/i.test(lang);

export class VozDelNavegador implements SalidaDeVoz {
  /** Cambia con cada texto y al callar: los eventos de lo que se cortó se ignoran. */
  private turno = 0;
  private temporizador: number | undefined;
  private dejarDeEsperar: (() => void) | null = null;
  /** true si se cortó una frase y todavía no se ha pedido otra. */
  private recienCortada = false;
  /** Sin esta referencia, Chrome puede descartar la frase y no avisar que terminó. */
  private frase: SpeechSynthesisUtterance | null = null;

  /** Primero las locales, que funcionan sin red y no envían el texto a terceros. */
  private elegirVoz(): SpeechSynthesisVoice | undefined {
    const voces = this.sintesis?.getVoices().filter(esEspanol) ?? [];
    const locales = voces.filter((v) => v.localService);
    const candidatas = locales.length > 0 ? locales : voces;
    return candidatas.find(esDeColombia) ?? candidatas[0];
  }

  private get sintesis(): SpeechSynthesis | undefined {
    return window.speechSynthesis as SpeechSynthesis | undefined;
  }

  preparar(): Promise<boolean> {
    const sintesis = this.sintesis;
    if (!sintesis) return Promise.resolve(false);
    if (this.elegirVoz()) return Promise.resolve(true);
    return new Promise((resolver) => {
      const terminar = () => {
        window.clearTimeout(limite);
        sintesis.removeEventListener('voiceschanged', revisar);
        resolver(this.elegirVoz() !== undefined);
      };
      const revisar = () => {
        if (this.elegirVoz()) terminar();
      };
      const limite = window.setTimeout(terminar, ESPERA_DE_VOCES_MS);
      sintesis.addEventListener('voiceschanged', revisar);
    });
  }

  decir(texto: string, eventos: EventosDeVoz): void {
    this.callar();
    const turno = this.turno;
    if (this.elegirVoz()) {
      this.decirTrozo(enTrozos(texto), 0, eventos);
      return;
    }
    void this.preparar().then((hay) => {
      if (turno !== this.turno) return;
      if (hay) this.decirTrozo(enTrozos(texto), 0, eventos);
      else eventos.alFallar('sin voz');
    });
  }

  callar(): void {
    this.turno += 1;
    window.clearTimeout(this.temporizador);
    this.dejarDeEsperar?.();
    this.cortarFrase();
  }

  /** Primero la olvida: así el aviso de que se cortó no se toma como una falla. */
  private cortarFrase(): void {
    if (!this.frase) return;
    this.frase = null;
    this.recienCortada = true;
    this.sintesis?.cancel();
  }

  /** `trasInteractuar`: ya se esperó una tecla o un clic para poder decir este trozo. */
  private decirTrozo(
    trozos: string[],
    indice: number,
    eventos: EventosDeVoz,
    trasInteractuar = false,
  ): void {
    // Chrome y Edge no dejan sonar la voz hasta la primera tecla o clic en la página.
    const activacion = (navigator as { userActivation?: { hasBeenActive: boolean } })
      .userActivation;
    if (activacion && !activacion.hasBeenActive) {
      this.alInteractuar(() => this.decirTrozo(trozos, indice, eventos, true));
      return;
    }
    // La voz en español puede desaparecer mientras se espera o entre dos trozos: sin ella, el
    // navegador usaría la suya, en otro idioma.
    const voz = this.elegirVoz();
    if (!voz) {
      eventos.alFallar('sin voz');
      return;
    }

    const turno = this.turno;
    const texto = trozos[indice]!;
    const frase = new SpeechSynthesisUtterance(texto);
    frase.voice = voz;
    frase.lang = voz.lang;
    const vigente = () => turno === this.turno && this.frase === frase;
    let empezo = false;

    const alEmpezar = () => {
      if (!vigente() || empezo) return;
      empezo = true;
      window.clearTimeout(this.temporizador);
      this.temporizador = window.setTimeout(alVencer, duracionMaxima(texto));
      if (indice === 0) eventos.alEmpezar();
    };
    const seguir = () => {
      if (indice + 1 < trozos.length) this.decirTrozo(trozos, indice + 1, eventos);
      else eventos.alTerminar();
    };
    const alTerminar = () => {
      if (!vigente()) return;
      alEmpezar(); // por si el navegador no avisó que había empezado
      if (!vigente()) return;
      window.clearTimeout(this.temporizador);
      this.frase = null;
      seguir();
    };
    /** El navegador nunca avisó que terminó: se calla y se sigue con lo demás. */
    const alVencer = () => {
      if (!vigente()) return;
      this.cortarFrase();
      seguir();
    };
    const alFallar = () => {
      if (!vigente()) return;
      this.callar();
      eventos.alFallar('falla');
    };

    frase.onstart = alEmpezar;
    frase.onend = alTerminar;
    frase.onerror = ({ error }) => {
      if (!vigente()) return;
      // Si la niega aun después de interactuar, esperar otra vez no tendría fin.
      if (error !== 'not-allowed' || trasInteractuar) {
        alFallar();
        return;
      }
      window.clearTimeout(this.temporizador);
      this.frase = null;
      this.alInteractuar(() => this.decirTrozo(trozos, indice, eventos, true));
    };
    this.frase = frase;
    const hablar = () => {
      this.recienCortada = false;
      this.temporizador = window.setTimeout(alFallar, ESPERA_DE_INICIO_MS);
      this.sintesis?.speak(frase);
    };
    if (this.recienCortada) this.temporizador = window.setTimeout(hablar, PAUSA_TRAS_CORTAR_MS);
    else hablar();
  }

  /**
   * Espera la primera tecla o clic. Sigue un instante después: si esa misma interacción trae otro
   * mensaje, suena solo el nuevo.
   */
  private alInteractuar(seguir: () => void): void {
    const turno = this.turno;
    const alPrimera = () => {
      this.dejarDeEsperar?.();
      window.setTimeout(() => {
        if (turno === this.turno) seguir();
      }, 0);
    };
    this.dejarDeEsperar = () => {
      window.removeEventListener('keyup', alPrimera, true);
      window.removeEventListener('click', alPrimera, true);
      this.dejarDeEsperar = null;
    };
    window.addEventListener('keyup', alPrimera, true);
    window.addEventListener('click', alPrimera, true);
  }
}
