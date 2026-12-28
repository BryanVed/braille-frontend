import { FALLO_LA_VOZ, SIN_VOZ_EN_ESPANOL } from './guion';
import type { ModoNarracion } from './preferencia';
import type { FallaDeVoz, SalidaDeVoz } from './voz';

/**
 * De más a menos urgente (modelo de interacción, sección 2.5). Un `aviso` no lo pidió nadie: espera a
 * todo lo demás, y una consigna lo reemplaza.
 */
const URGENCIA = { conexion: 0, resultado: 1, consigna: 2, aviso: 3 };

export interface OpcionesMensaje {
  /** Por defecto, `consigna`. */
  prioridad?: keyof typeof URGENCIA;
  /** Supone la celda quieta como quedó («toque la celda»): no vale si se vuelve a mover (RF-04). */
  sobreLaCelda?: boolean;
  /** Pide escribir una letra: no vale si se elige otra para dictar. */
  sobreElObjetivo?: boolean;
  /** Presenta una letra: ver `diciendoPresentacion`. */
  esPresentacion?: boolean;
  /**
   * Milisegundos que tarda en salir, contados desde que se narra: el resultado espera a su tono (RF-36).
   * Entretanto ya ocupa su lugar: lo menos urgente espera, y lo que hoy lo descarta cancela la espera.
   */
  esperaMs?: number;
  /** Lo que queda escrito si la voz falla antes de empezar; por defecto, el mismo texto. */
  siNoSuena?: string;
  /**
   * Se llama una vez: con true cuando llega a la región live o empieza a sonar; con false si no
   * llegó a hacerlo.
   */
  alResolver?: (sono: boolean) => void;
}

/** Lo que se ve en pantalla. Solo `region` lo anuncia el lector de pantalla. */
export interface Escrito {
  region: string;
  /** Con la voz del sitio, lo que se dice, escrito fuera de la región live. */
  texto: string;
}

interface Mensaje extends OpcionesMensaje {
  texto: string;
  /** Antes de esta hora no sale, según `performance.now()`. */
  saleDesde: number;
}

const urgencia = ({ prioridad = 'consigna' }: Mensaje) => URGENCIA[prioridad];

/** Un mensaje que ya sonó, o que ya no va a sonar, no vuelve a avisar. */
function resolver(mensaje: Mensaje | null, sono: boolean): void {
  const avisar = mensaje?.alResolver;
  if (!mensaje || !avisar) return;
  mensaje.alResolver = undefined;
  avisar(sono);
}

/** Vaciar primero la región permite repetir un mensaje idéntico. */
const RETARDO_REGION_MS = 60;
/** Entre dos mensajes seguidos en la región: que el lector alcance a tomar el primero. */
const PAUSA_EN_REGION_MS = 500;

/**
 * Única puerta de lo que el sitio narra (RF-18): cada mensaje sale por la región live o por la voz
 * del sitio, nunca por las dos.
 *
 * Un mensaje más urgente, o igual, descarta los anteriores; uno menos urgente espera, y de cada
 * urgencia solo espera el último. Con el lector de pantalla el sitio no puede callarlo ni saber cuándo terminó: allí el
 * orden solo rige lo que todavía no llegó a la región.
 */
export class Narrador {
  /** El que está saliendo: por llegar a la región, o sonando. */
  private actual: Mensaje | null = null;
  /** Los que siguen, del más al menos urgente. */
  private enEspera: Mensaje[] = [];
  private temporizador: number | undefined;
  private temporizadorDeAviso: number | undefined;
  private escrito: Escrito = { region: '', texto: '' };
  /** true si lo escrito ahora supone la celda quieta como quedó. */
  private escritoSobreLaCelda = false;
  /** true si ya se avisó que la voz no sirve y desde entonces no ha vuelto a sonar. */
  private avisoLaFalla = false;

  /** `modo` null: la persona todavía no ha elegido, y solo se usa la región. */
  constructor(
    private readonly voz: SalidaDeVoz,
    private readonly alEscribir: (escrito: Escrito) => void,
    private modo: ModoNarracion | null,
  ) {}

  /** El modo con que saldrá el próximo mensaje: cambia antes que la pantalla. */
  get usaVoz(): boolean {
    return this.modo === 'voz';
  }

  /**
   * true mientras la voz del sitio dice una letra presentada; deja de serlo al terminar, cortarse o
   * fallar. Con el lector de pantalla siempre es false: no se sabe cuándo termina.
   */
  get diciendoPresentacion(): boolean {
    return this.usaVoz && this.actual?.esPresentacion === true;
  }

  narrar(texto: string, opciones: OpcionesMensaje = {}): void {
    const saleDesde = performance.now() + (opciones.esperaMs ?? 0);
    const mensaje: Mensaje = { ...opciones, texto, saleDesde };
    if (this.actual && urgencia(mensaje) > urgencia(this.actual)) {
      this.quitarDeEspera((otro) => urgencia(otro) >= urgencia(mensaje));
      this.enEspera.push(mensaje);
      return;
    }
    this.descartar();
    this.emitir(mensaje);
  }

  /** La celda se va a mover: calla, descarta o borra lo que invita a tocarla (RF-04). */
  retirarInvitacion(): void {
    this.quitarDeEspera((mensaje) => mensaje.sobreLaCelda === true);
    if (this.actual?.sobreLaCelda) this.descartar();
    this.borrarInvitacion();
  }

  /** Se eligió otra letra para dictar: calla o descarta la instrucción de la anterior. */
  retirarConsigna(): void {
    this.quitarDeEspera((mensaje) => mensaje.sobreElObjetivo === true);
    if (this.actual?.sobreElObjetivo) {
      this.descartar();
      this.escribir({ texto: '' });
    }
  }

  /** Calla lo que suena y descarta lo pendiente. */
  callar(): void {
    this.descartar();
    this.borrarInvitacion();
  }

  cambiarModo(modo: ModoNarracion): void {
    this.descartar();
    window.clearTimeout(this.temporizadorDeAviso);
    this.modo = modo;
    this.avisoLaFalla = false;
    this.escritoSobreLaCelda = false;
    this.escribir({ region: '', texto: '' });
  }

  /** Por la región live, aunque el modo sea la voz: es para cuando la voz no sirve. */
  avisarPorRegion(texto: string): void {
    if (this.modo !== 'voz') {
      this.narrar(texto, { prioridad: 'resultado' });
      return;
    }
    window.clearTimeout(this.temporizadorDeAviso);
    this.escribir({ region: '' });
    this.temporizadorDeAviso = window.setTimeout(
      () => this.escribir({ region: texto }),
      RETARDO_REGION_MS,
    );
  }

  private emitir(mensaje: Mensaje): void {
    this.actual = mensaje;
    const espera = mensaje.saleDesde - performance.now();
    if (this.modo !== 'voz') this.anunciar(mensaje, Math.max(espera, RETARDO_REGION_MS));
    else if (espera <= 0) this.decir(mensaje);
    else this.temporizador = window.setTimeout(() => this.decir(mensaje), espera);
  }

  private anunciar(mensaje: Mensaje, espera: number): void {
    this.escritoSobreLaCelda = false;
    this.escribir({ region: '' });
    this.temporizador = window.setTimeout(() => {
      this.escribir({ region: mensaje.texto });
      this.escritoSobreLaCelda = mensaje.sobreLaCelda ?? false;
      if (this.enEspera.length > 0) {
        this.temporizador = window.setTimeout(() => this.seguir(), PAUSA_EN_REGION_MS);
      } else this.actual = null;
      resolver(mensaje, true);
    }, espera);
  }

  private decir(mensaje: Mensaje): void {
    this.escribir({ texto: mensaje.texto });
    this.escritoSobreLaCelda = mensaje.sobreLaCelda ?? false;
    let empezo = false;
    this.voz.decir(mensaje.texto, {
      alEmpezar: () => {
        empezo = true;
        if (this.avisoLaFalla) {
          this.avisoLaFalla = false;
          window.clearTimeout(this.temporizadorDeAviso);
          this.escribir({ region: '' });
        }
        resolver(mensaje, true);
      },
      alTerminar: () => this.seguir(),
      alFallar: (motivo) => {
        if (!empezo && mensaje.siNoSuena !== undefined) this.escribir({ texto: mensaje.siNoSuena });
        resolver(mensaje, false);
        this.avisarFalla(motivo);
        this.seguir();
      },
    });
  }

  private avisarFalla(motivo: FallaDeVoz): void {
    if (this.avisoLaFalla) return;
    this.avisoLaFalla = true;
    this.avisarPorRegion(motivo === 'sin voz' ? SIN_VOZ_EN_ESPANOL : FALLO_LA_VOZ);
  }

  /** Terminó el actual: sale el que esperaba. */
  private seguir(): void {
    this.actual = null;
    const siguiente = this.enEspera.shift();
    if (siguiente) this.emitir(siguiente);
  }

  private quitarDeEspera(sobra: (mensaje: Mensaje) => boolean): void {
    const quitados = this.enEspera.filter(sobra);
    this.enEspera = this.enEspera.filter((mensaje) => !sobra(mensaje));
    quitados.forEach((mensaje) => resolver(mensaje, false));
  }

  private descartar(): void {
    const descartados = [this.actual, ...this.enEspera];
    this.actual = null;
    this.enEspera = [];
    window.clearTimeout(this.temporizador);
    this.voz.callar();
    descartados.forEach((mensaje) => resolver(mensaje, false));
  }

  private borrarInvitacion(): void {
    if (!this.escritoSobreLaCelda) return;
    this.escritoSobreLaCelda = false;
    this.escribir(this.modo === 'voz' ? { texto: '' } : { region: '' });
  }

  private escribir(cambio: Partial<Escrito>): void {
    this.escrito = { ...this.escrito, ...cambio };
    this.alEscribir(this.escrito);
  }
}
