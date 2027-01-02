import { mascaraAPuntos, type Pulsacion, type Punto } from '@braille/core';
import {
  FALLO_LA_VOZ,
  SIN_VOZ_EN_ESPANOL,
  numerosDePuntos,
  numerosQueEsperaron,
  puntosMarcados,
} from './guion';
import type { ModoNarracion } from './preferencia';
import type { FallaDeVoz, SalidaDeVoz } from './voz';

/**
 * De más a menos urgente (modelo de interacción, sección 2.5). Un `aviso` no lo pidió nadie: espera a
 * todo lo demás, y una consigna lo reemplaza. El número de un punto lo dice solo `decirPuntos`, y el nombre
 * del control que tiene el foco, solo `decirControl`.
 */
const URGENCIA = { conexion: 0, resultado: 1, consigna: 2, control: 3, numero: 4, aviso: 5 };

export interface OpcionesMensaje {
  /** Por defecto, `consigna`. */
  prioridad?: Exclude<keyof typeof URGENCIA, 'control' | 'numero'>;
  /** Supone la celda quieta como quedó («toque la celda»): no vale si se vuelve a mover (RF-04). */
  sobreLaCelda?: boolean;
  /** El nombre de un control lo espera aunque no sea un resultado: ver `decirControl` (P62 y P65). */
  elNombreLoEspera?: boolean;
  /**
   * Es para un aviso con `elNombreLoEspera` que no se puede perder: ni quita de la espera a otro aviso así ni
   * lo corta, y tampoco al revés. Se dicen los dos, en el orden en que llegaron.
   */
  esperaConOtros?: boolean;
  /** Es del módulo 0: no vale si se elige otro módulo. Ver `retirarDelCajetin`. */
  delCajetin?: boolean;
  /**
   * Espera también a un aviso con `elNombreLoEspera`, aunque sea menos urgente: ni lo corta ni lo quita de la espera, y
   * sale después de él. Es para salir del módulo 0 sin perder un aviso.
   */
  dejaTerminarElAviso?: boolean;
  /** Pide escribir una letra: no vale si se elige otra para dictar. */
  sobreElObjetivo?: boolean;
  /**
   * Dice cómo se escribe una letra, o cuál quedó levantada en la celda: ver `retirarRespuesta` (RF-35).
   * Los números de los puntos la dan siempre.
   */
  daLaRespuesta?: boolean;
  /** Presenta una letra: ver `diciendoPresentacion`. */
  esPresentacion?: boolean;
  /**
   * Milisegundos que tarda en salir, contados desde que se narra: el resultado espera a su tono (RF-36).
   * Entretanto ya ocupa su lugar: lo menos urgente espera, y lo que hoy lo descarta cancela la espera.
   */
  esperaMs?: number;
  /**
   * Sale solo, detrás de un mensaje que se puede acabar de escribir y que no se puede perder: con el lector de
   * pantalla no lo borra hasta que cumpla 500 ms. Con la voz no hace nada: ahí se sabe cuándo termina.
   */
  dejaTomarLoEscrito?: boolean;
  /**
   * Se llama una vez, cuando ya no hay nada más urgente por decir, y devuelve los milisegundos que debe
   * esperar el texto desde entonces. Es para un tono que presenta su texto: así no suena sobre otra frase.
   * Desde aquí no se narra: ver `alResolver`.
   */
  alLlegarSuTurno?: () => number;
  /** Lo que queda escrito si la voz falla antes de empezar; por defecto, el mismo texto. */
  siNoSuena?: string;
  /**
   * Se llama una vez: con true cuando llega a la región live o empieza a sonar; con false si no
   * llegó a hacerlo.
   *
   * Desde este aviso, `alPublicar` y `alLlegarSuTurno` no se llama al narrador enseguida: puede no haber
   * seguido todavía, y un mensaje se pierde. Solo se anota, o se espera un instante con un temporizador. Para
   * narrar al final de un mensaje está `alTerminarDeOirse`.
   */
  alResolver?: (sono: boolean) => void;
  /**
   * Se llama una vez, si llegó a la persona: en la región, sonando o, si la voz falla, escrito. Desde aquí no se
   * narra: ver `alResolver`.
   */
  alPublicar?: () => void;
  /**
   * Se llama una vez, cuando este mensaje ya no se oye, y solo si llegó a la persona; si no llegó, lo dice
   * `alResolver`. Con el lector de pantalla, o si la voz falla, no se sabe cuándo termina: se calcula por lo
   * largo de lo que quedó escrito. Sale después de que el narrador siguió con lo próximo.
   *
   * Un `'cortado'` también llega al callarlo todo, por ejemplo al salir de la página. Quien quiera narrar
   * entonces debe guardar `silencios` al pedir el mensaje y compararlo: si subió, no narra nada.
   */
  alTerminarDeOirse?: (como: FinDeMensaje) => void;
}

/**
 * 'terminó': se oyó entero, hasta donde se sabe. También si el navegador nunca avisó que la voz terminó y
 * venció su límite de tiempo (`voz.ts`).
 *
 * 'cortado': lo calló otro mensaje, el nombre de un control, `callar` u otro modo, o lo quitó uno de los
 * `retirar…` porque dejó de valer. El sitio no puede callar al lector de pantalla: ahí, y tras una falla de la
 * voz, otro mensaje no corta nada, y uno que se retira se da por cortado aunque el lector lo siga leyendo.
 */
export type FinDeMensaje = 'terminó' | 'cortado';

/** Lo que se ve en pantalla. Solo `region` lo anuncia el lector de pantalla. */
export interface Escrito {
  region: string;
  /** Con la voz del sitio, lo que se dice, escrito fuera de la región live. */
  texto: string;
}

/** Los puntos de una frase, en el orden en que se marcaron; true si el punto ya estaba marcado. */
type PuntosPorDecir = ReadonlyMap<Punto, boolean>;

/** Números que esperan su turno (RF-50). Van aparte de la cola: así no desplazan a otro mensaje. */
interface Numeros {
  /** Las frases que faltan, en orden. Las de una letra se juntan siempre en una. */
  frases: readonly PuntosPorDecir[];
  /** Cuándo empezó a esperar el primero. */
  desde: number;
  /** Una consigna cortó la frase y no se sabe cuáles se oyeron: se dicen todos los marcados. */
  cortados: boolean;
  /**
   * Cada uno se entiende solo, aunque salga tarde: es la prueba libre del módulo 0, que no forma una letra. No
   * se resumen, y el que ya empezó a sonar no se repite. Cada pulsación cuenta: un punto que ya está en la
   * última frase que espera empieza otra (casos 331 a 334).
   */
  sueltos: boolean;
}

/** Junta estos puntos con la última frase; si son sueltos y alguno ya está en ella, van en otra. */
function agregarPuntos(
  frases: readonly PuntosPorDecir[],
  puntos: PuntosPorDecir,
  sueltos: boolean,
): readonly PuntosPorDecir[] {
  const ultima = frases.at(-1);
  if (!ultima || (sueltos && [...puntos.keys()].some((p) => ultima.has(p))))
    return [...frases, puntos];
  return [...frases.slice(0, -1), new Map([...ultima, ...puntos])];
}

interface Mensaje extends OpcionesMensaje {
  texto: string;
  /** Antes de esta hora no sale, según `performance.now()`. */
  saleDesde: number;
  /** Solo si dice números. Con el lector, hasta que llegan a la región: después ya no se recuperan. */
  numeros?: Numeros | undefined;
  /** Solo si dice el nombre del control que tiene el foco: para volver a pedirlo si no alcanzó a oírse. */
  control?: () => string;
  /** Solo con la voz del sitio: ya empezó a sonar. */
  empezo?: boolean;
  /** Solo con la voz del sitio: da la respuesta y ya se eligió otra letra (RF-35). */
  esDeOtraLetra?: boolean;
}

function urgencia({ prioridad = 'consigna', numeros, control }: Mensaje): number {
  if (control) return URGENCIA.control;
  return URGENCIA[numeros ? 'numero' : prioridad];
}

/** El nombre de un control solo corta una instrucción o un aviso sin proteger: a lo demás lo espera. */
const loEsperaElControl = (mensaje: Mensaje) =>
  urgencia(mensaje) <= URGENCIA.resultado ||
  mensaje.numeros !== undefined ||
  mensaje.elNombreLoEspera === true;

/** Nadie lo pidió y no se puede perder: la sesión se cerró, o la celda no confirmó que bajó. */
const esAvisoProtegido = (mensaje: Mensaje) =>
  urgencia(mensaje) === URGENCIA.aviso && mensaje.elNombreLoEspera === true;

/** Los dos son avisos que no se pueden perder: ninguno reemplaza al otro. */
const esperanLosDos = (uno: Mensaje, otro: Mensaje) =>
  [uno, otro].every(esAvisoProtegido) &&
  (uno.esperaConOtros === true || otro.esperaConOtros === true) &&
  uno.texto !== otro.texto;

/** El mensaje quiere que ese aviso se oiga entero antes. */
const loDejaTerminar = (mensaje: Mensaje, aviso: Mensaje) =>
  mensaje.dejaTerminarElAviso === true && esAvisoProtegido(aviso);

/** Un mensaje que ya sonó, o que ya no va a sonar, no vuelve a avisar. */
function resolver(mensaje: Mensaje | null, sono: boolean): void {
  if (sono) publicar(mensaje);
  const avisar = mensaje?.alResolver;
  if (!mensaje || !avisar) return;
  mensaje.alResolver = undefined;
  avisar(sono);
}

function publicar(mensaje: Mensaje | null): void {
  const avisar = mensaje?.alPublicar;
  if (!mensaje || !avisar) return;
  mensaje.alPublicar = undefined;
  avisar();
}

function avisarFin(mensaje: Mensaje | null, como: FinDeMensaje): void {
  const avisar = mensaje?.alTerminarDeOirse;
  if (!mensaje || !avisar) return;
  mensaje.alTerminarDeOirse = undefined;
  avisar(como);
}

/**
 * Al cargar la página NVDA está leyendo el título y descarta un aviso de la región en vivo que
 * llega enseguida (N-24). El aviso inicial espera a que termine esa lectura.
 */
export const RETARDO_AVISO_INICIAL_MS = 1_500;

/** Vaciar primero la región permite repetir un mensaje idéntico. */
const RETARDO_REGION_MS = 60;
/** Entre dos mensajes seguidos en la región: que el lector alcance a tomar el primero. */
const PAUSA_EN_REGION_MS = 500;
/**
 * Lo que tarda el lector en leer un número, aproximado (RF-50): así no se le acumulan y el resultado no se
 * atrasa. Por revisar con NVDA.
 */
const LECTURA_POR_LETRA_MS = 70;
const LECTURA_MINIMA_MS = 700;
const tiempoDeLectura = (texto: string) =>
  Math.max(LECTURA_MINIMA_MS, LECTURA_POR_LETRA_MS * texto.length);
/** Si esperaron más que esto, un número suelto ya no se entiende y se resumen. */
const ESPERA_DE_NUMEROS_MS = 2_000;

/**
 * Única puerta de lo que el sitio narra (RF-18): cada mensaje sale por la región live o por la voz
 * del sitio, nunca por las dos.
 *
 * Un mensaje más urgente, o igual, descarta los anteriores; uno menos urgente espera, y de cada
 * urgencia solo espera el último. Con el lector de pantalla el sitio no puede callarlo ni saber cuándo terminó: allí el
 * orden solo rige lo que todavía no llegó a la región.
 *
 * El número de cada punto (RF-50) nunca corta nada: espera, y los que esperan se juntan en una frase.
 *
 * El nombre del control que tiene el foco (P62) solo se dice con la voz del sitio, y no se escribe.
 */
export class Narrador {
  /** El que está saliendo: por llegar a la región, o sonando. */
  private actual: Mensaje | null = null;
  /** Los que siguen, del más al menos urgente. */
  private enEspera: Mensaje[] = [];
  private numeros: Numeros | null = null;
  /**
   * Nombre del control enfocado, si espera su turno; se pide al decirlo, porque su estado puede cambiar. Va
   * aparte de la cola: así no desplaza a otro mensaje. Vuelve aquí si otro lo descarta antes de que se oiga.
   */
  private control: (() => string) | null = null;
  /** Con el lector de pantalla, desde cuándo se puede escribir un número, o lo que deja tomar lo escrito. */
  private regionLibreDesde = 0;
  /** Con el lector de pantalla, hasta cuándo se supone que lee lo último que se escribió. */
  private leeHasta = 0;
  private temporizador: number | undefined;
  private temporizadorDeAviso: number | undefined;
  private escrito: Escrito = { region: '', texto: '' };
  /** true si lo escrito ahora supone la celda quieta como quedó. */
  private escritoSobreLaCelda = false;
  /** Cuándo se escribió lo que se lee ahora, si da la respuesta; null si no la da. */
  private respuestaDesde: number | null = null;
  /** Con la voz del sitio: lo escrito da la respuesta y ya se eligió otra letra. */
  private respuestaPorBorrar = false;
  /** Propio: el otro lleva los resultados, la cola y los números, y el borrado no puede cancelarlos. */
  private temporizadorDeBorrado: number | undefined;
  /** Mensajes con `alTerminarDeOirse` que se suponen leyendo, cada uno con su propio temporizador. */
  private readonly leyendose = new Map<Mensaje, number>();
  /** true si ya se avisó que la voz no sirve y desde entonces no ha vuelto a sonar. */
  private avisoLaFalla = false;
  private vecesCallado = 0;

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
   * Cuántas veces se calló todo, con `callar`: por salir de la página, al conectar o al cerrar. Lo que se quitó
   * así no se vuelve a pedir; lo que quitó otro mensaje, u otro modo, sí se puede.
   */
  get silencios(): number {
    return this.vecesCallado;
  }

  /** true mientras la voz del sitio dice este texto. Con el lector de pantalla no se sabe: siempre false. */
  estaDiciendo(texto: string): boolean {
    return this.usaVoz && this.actual?.empezo === true && this.actual.texto === texto;
  }

  /**
   * true mientras la voz del sitio dice una letra presentada; deja de serlo al terminar, cortarse o
   * fallar. Con el lector de pantalla siempre es false: no se sabe cuándo termina.
   */
  get diciendoPresentacion(): boolean {
    return this.usaVoz && this.actual?.esPresentacion === true;
  }

  /**
   * true si no suena ni espera nada. Con el lector de pantalla no se sabe cuándo termina: se calcula por lo
   * largo del texto.
   */
  get yaNoSeOye(): boolean {
    const nadaPorDecir =
      !this.actual && this.enEspera.length === 0 && !this.numeros && this.control === null;
    return nadaPorDecir && (this.usaVoz || performance.now() >= this.leeHasta);
  }

  narrar(texto: string, opciones: OpcionesMensaje = {}): void {
    const saleDesde = performance.now() + (opciones.esperaMs ?? 0);
    const mensaje: Mensaje = { ...opciones, texto, saleDesde };
    // Se cerró la letra o se interrumpió el dispositivo: sus números ya no importan. Los sueltos no son de
    // ninguna letra.
    const olvidaLosNumeros = urgencia(mensaje) <= URGENCIA.resultado;
    if (olvidaLosNumeros && !this.numeros?.sueltos) this.numeros = null;
    const primero = this.loQueVaAntes();
    const yaPedidos = this.actual ? [this.actual, ...this.enEspera] : this.enEspera;
    const debeEsperar =
      yaPedidos.some((otro) => loDejaTerminar(mensaje, otro)) ||
      (primero === 'control'
        ? urgencia(mensaje) > URGENCIA.control
        : primero !== undefined &&
          (urgencia(mensaje) > urgencia(primero) || esperanLosDos(mensaje, primero)));
    if (debeEsperar) {
      this.quitarDeEspera(
        (otro) =>
          urgencia(otro) >= urgencia(mensaje) &&
          !esperanLosDos(mensaje, otro) &&
          !loDejaTerminar(mensaje, otro),
      );
      this.enEspera.push(mensaje);
      return;
    }
    if (!olvidaLosNumeros || this.actual?.numeros?.sueltos) this.recuperarNumeros(true);
    const cortado = this.descartar();
    this.emitir(mensaje);
    avisarFin(cortado, 'cortado');
  }

  /**
   * Se pulsaron estos puntos con los botones: dice sus números apenas se pueda (RF-50). `sueltos`: no son de
   * una letra.
   */
  decirPuntos({ nuevos, repetidos }: Pulsacion, { sueltos = false } = {}): void {
    if ((nuevos | repetidos) === 0) return;
    const { actual } = this;
    // Se repite un punto cuyo número va a salir y todavía no se oye: sale solo que ya estaba marcado.
    const sobra =
      !actual?.empezo &&
      mascaraAPuntos(repetidos).some((p) => actual?.numeros?.frases[0]?.get(p) === false);
    if (sobra) this.recuperarNumeros(false);
    const { frases, desde, cortados } = this.numeros ?? {
      frases: [],
      desde: performance.now(),
      cortados: false,
    };
    const pulsados = new Map<Punto, boolean>();
    mascaraAPuntos(nuevos).forEach((p) => pulsados.set(p, false));
    mascaraAPuntos(repetidos).forEach((p) => pulsados.set(p, true));
    this.numeros = { frases: agregarPuntos(frases, pulsados, sueltos), desde, cortados, sueltos };
    if (!sobra) {
      this.seguirConLosNumeros();
      return;
    }
    window.clearTimeout(this.temporizador);
    this.voz.callar();
    this.seguir();
  }

  /** Los puntos marcados dejaron de valer: calla el número que suena y descarta los que esperan. */
  olvidarPuntos(): void {
    this.numeros = null;
    // El siguiente es de otra letra: no espera a que se lea una frase larga de esta.
    this.regionLibreDesde = Math.min(this.regionLibreDesde, performance.now() + PAUSA_EN_REGION_MS);
    if (!this.actual?.numeros) return;
    this.actual = null;
    this.voz.callar();
    this.seguirEnseguida();
  }

  /**
   * El foco llegó a este control: con la voz del sitio dice su nombre, porque nadie más lo dice (P62). Con el
   * lector de pantalla no hace nada. Una instrucción, o un aviso sin `elNombreLoEspera`, se corta si ya se oye y
   * no se retoma; si todavía no se oía, sale después del nombre. `nombre` se llama al decirlo.
   */
  decirControl(nombre: () => string): void {
    if (!this.usaVoz) return;
    this.control = nombre;
    const { actual } = this;
    if (actual && loEsperaElControl(actual)) return;
    if (actual && !actual.control && !actual.empezo) this.enEspera.unshift(actual);
    window.clearTimeout(this.temporizador);
    this.voz.callar();
    this.seguir();
    if (actual?.empezo) avisarFin(actual, 'cortado');
  }

  /** El foco salió del control: su nombre ya no se dice, salvo que se esté oyendo. */
  olvidarControl(): void {
    this.control = null;
    if (!this.actual?.control || this.actual.empezo) return;
    this.actual = null;
    this.voz.callar();
    this.seguirEnseguida();
  }

  /**
   * La celda se va a mover: calla, descarta o borra lo que invita a tocarla (RF-04). Con `dejaTerminarElAviso`, la
   * celda no se mueve: si lo que sale es un aviso que no se puede perder, como que no confirmó que bajó, sigue siendo
   * cierto y se deja terminar.
   */
  retirarInvitacion({ dejaTerminarElAviso = false } = {}): void {
    const sobra = (mensaje: Mensaje) => mensaje.sobreLaCelda === true;
    this.quitarDeEspera(sobra);
    if (dejaTerminarElAviso && this.actual && esAvisoProtegido(this.actual)) return;
    let cortado: Mensaje | null = null;
    if (this.actual?.sobreLaCelda) {
      cortado = this.descartar();
      this.seguirEnseguida();
    }
    this.borrarInvitacion();
    this.avisarCortados(sobra, cortado);
  }

  /** Se eligió otra letra para dictar: calla o descarta la instrucción de la anterior. */
  retirarConsigna(): void {
    const sobra = (mensaje: Mensaje) => mensaje.sobreElObjetivo === true;
    this.quitarDeEspera(sobra);
    let cortado: Mensaje | null = null;
    if (this.actual?.sobreElObjetivo) {
      cortado = this.descartar();
      this.escribir({ texto: '' });
      this.seguirEnseguida();
    }
    this.avisarCortados(sobra, cortado);
  }

  /**
   * Se eligió otro módulo: calla y descarta lo del módulo 0, también sus resultados. Lo demás que esperaba, como un
   * aviso de la sesión, sigue en la espera. Con el lector de pantalla, lo que ya está en la región se queda. Si salir
   * `mueveLaCelda`, también retira lo que dependía de cómo estaba: después `retirarInvitacion` no corta nada, y no
   * borra la espera.
   */
  retirarDelCajetin({ mueveLaCelda = false } = {}): void {
    const sobra = (mensaje: Mensaje) =>
      mensaje.delCajetin === true || (mueveLaCelda && mensaje.sobreLaCelda === true);
    this.quitarDeEspera(sobra);
    let cortado: Mensaje | null = null;
    if (this.actual && sobra(this.actual)) {
      const siguen = this.enEspera;
      this.enEspera = [];
      cortado = this.descartar();
      this.enEspera = siguen;
      this.seguirEnseguida();
    }
    this.avisarCortados(sobra, cortado);
  }

  /**
   * Se eligió otra letra para escribir: borra lo escrito si da la respuesta, para que no se encuentre al
   * recorrer la página (RF-35). Nunca calla nada ni toca lo que todavía no sale. Con el lector de pantalla
   * espera a que lo escrito cumpla 500 ms, que es cuando ya lo tomó. Con la voz, lo que suena conserva su
   * texto y lo que va a sonar lo reemplaza: se borra cuando nada suene ni espere.
   */
  retirarRespuesta(): void {
    if (this.modo === 'voz') {
      this.respuestaPorBorrar = this.respuestaDesde !== null;
      for (const mensaje of [this.actual, ...this.enEspera])
        if (mensaje?.daLaRespuesta) mensaje.esDeOtraLetra = true;
      this.borrarSiNadaSigue();
      return;
    }
    if (this.respuestaDesde === null) return;
    const espera = this.respuestaDesde + PAUSA_EN_REGION_MS - performance.now();
    window.clearTimeout(this.temporizadorDeBorrado);
    if (espera <= 0) this.borrarRespuesta({ region: '' });
    else {
      this.temporizadorDeBorrado = window.setTimeout(
        () => this.borrarRespuesta({ region: '' }),
        espera,
      );
    }
  }

  /** Ese mensaje dejó de ser cierto («Entrando…»): lo calla, lo descarta o lo borra. */
  retirar(texto: string): void {
    const sobra = (mensaje: Mensaje) => mensaje.texto === texto;
    this.quitarDeEspera(sobra);
    let cortado: Mensaje | null = null;
    if (this.actual?.texto === texto) {
      cortado = this.descartar();
      this.seguirEnseguida();
    }
    if (this.escrito.region === texto) this.escribir({ region: '' });
    if (this.escrito.texto === texto) this.escribir({ texto: '' });
    this.avisarCortados(sobra, cortado);
  }

  /**
   * Calla lo que suena y descarta lo pendiente. Con `conservaElControl`, el nombre del control enfocado que
   * todavía no se oía no se olvida: es para cuando el foco sigue en él y nadie más volvería a decirlo.
   */
  callar({ conservaElControl = false } = {}): void {
    this.vecesCallado += 1; // antes de descartar: a lo descartado se le avisa enseguida
    this.numeros = null;
    this.leeHasta = 0;
    const cortado = this.descartar();
    if (!conservaElControl) this.control = null;
    this.borrarInvitacion();
    this.borrarSiNadaSigue(); // también se calló la instrucción que iba a reemplazarlo
    // Sin esto, lo que llegue después esperaría para siempre a un nombre que nadie hace salir.
    if (this.control !== null) this.seguirEnseguida();
    this.avisarCortados(() => true, cortado);
  }

  cambiarModo(modo: ModoNarracion): void {
    this.recuperarNumeros(true);
    if (!this.numeros?.sueltos) this.numeros = null; // los sueltos que faltan salen por el modo nuevo
    const cortado = this.descartar();
    this.control = null;
    window.clearTimeout(this.temporizadorDeAviso);
    this.modo = modo;
    this.avisoLaFalla = false;
    this.escritoSobreLaCelda = false;
    this.anotarRespuesta(false);
    this.escribir({ region: '', texto: '' });
    if (this.numeros) this.seguirEnseguida();
    this.avisarCortados(() => true, cortado);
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

  /**
   * Lo primero que saldrá de lo que espera, sin contar los números. El nombre de un control sale en su lugar:
   * un aviso, aunque esté protegido, solo lo hace esperar mientras suena.
   */
  private elQueSigue(): Mensaje | 'control' | undefined {
    const vaAntes = (mensaje: Mensaje) =>
      urgencia(mensaje) < URGENCIA.control && loEsperaElControl(mensaje);
    if (this.control !== null && !this.enEspera.some(vaAntes)) return 'control';
    return this.enEspera[0];
  }

  /** El actual o, si se acaba de callar y lo que espera todavía no sale, lo primero que saldrá. */
  private loQueVaAntes(): Mensaje | 'control' | undefined {
    return this.actual ?? this.elQueSigue();
  }

  private emitir(mensaje: Mensaje): void {
    this.actual = mensaje;
    const { alLlegarSuTurno } = mensaje;
    if (alLlegarSuTurno) {
      mensaje.alLlegarSuTurno = undefined;
      mensaje.saleDesde = performance.now() + alLlegarSuTurno();
    }
    const espera = mensaje.saleDesde - performance.now();
    if (this.modo !== 'voz') this.anunciarCuandoSePueda(mensaje, espera);
    else if (espera <= 0) this.decir(mensaje);
    else this.temporizador = window.setTimeout(() => this.decir(mensaje), espera);
  }

  private anunciarCuandoSePueda(mensaje: Mensaje, espera: number): void {
    const ocupada = mensaje.dejaTomarLoEscrito ? this.regionLibreDesde - performance.now() : 0;
    const anunciar = () =>
      this.anunciar(mensaje, Math.max(espera - Math.max(ocupada, 0), RETARDO_REGION_MS));
    if (ocupada <= 0) anunciar();
    else this.temporizador = window.setTimeout(anunciar, ocupada);
  }

  private anunciar(mensaje: Mensaje, espera: number): void {
    this.escritoSobreLaCelda = false;
    this.anotarRespuesta(false);
    this.escribir({ region: '' });
    this.temporizador = window.setTimeout(() => {
      this.escribir({ region: mensaje.texto });
      this.escritoSobreLaCelda = mensaje.sobreLaCelda ?? false;
      this.anotarRespuesta(mensaje.daLaRespuesta === true || mensaje.numeros !== undefined);
      const ahora = performance.now();
      const lectura = tiempoDeLectura(mensaje.texto);
      this.leeHasta = ahora + lectura;
      this.regionLibreDesde = ahora + (mensaje.numeros ? lectura : PAUSA_EN_REGION_MS);
      mensaje.numeros = undefined; // ya los tomó el lector: no se repiten ni se pueden callar
      this.contarLectura(mensaje, mensaje.texto);
      if (this.enEspera.length > 0) {
        this.temporizador = window.setTimeout(() => this.seguir(), PAUSA_EN_REGION_MS);
      } else this.seguir();
      resolver(mensaje, true);
    }, espera);
  }

  private decir(mensaje: Mensaje): void {
    // Un número o un nombre no reemplazan lo escrito: con baja visión, ahí se lee la consigna o el resultado.
    if (!mensaje.numeros && !mensaje.control) {
      this.escribir({ texto: mensaje.texto });
      this.escritoSobreLaCelda = mensaje.sobreLaCelda ?? false;
      this.anotarRespuesta(mensaje.daLaRespuesta === true);
      this.respuestaPorBorrar = mensaje.esDeOtraLetra === true;
    }
    this.voz.decir(mensaje.texto, {
      alEmpezar: () => {
        mensaje.empezo = true;
        if (this.avisoLaFalla) {
          this.avisoLaFalla = false;
          window.clearTimeout(this.temporizadorDeAviso);
          this.escribir({ region: '' });
        }
        resolver(mensaje, true);
      },
      alTerminar: () => {
        this.seguir();
        avisarFin(mensaje, 'terminó');
      },
      alFallar: (motivo) => {
        let queda = mensaje.texto;
        if (!mensaje.empezo && mensaje.siNoSuena !== undefined) {
          queda = mensaje.siNoSuena;
          this.escribir({ texto: queda });
        }
        this.contarLectura(mensaje, queda);
        publicar(mensaje);
        resolver(mensaje, false);
        this.avisarFalla(motivo);
        // Si uno de esos avisos ya narró otro mensaje, ese ocupa su lugar y es el que sigue.
        if (this.actual === mensaje) this.seguir();
      },
    });
  }

  /** Desde ahora se supone que se lee lo que quedó escrito. Sin nadie que espere el aviso, no hace nada. */
  private contarLectura(mensaje: Mensaje, escrito: string): void {
    if (!mensaje.alTerminarDeOirse) return;
    const temporizador = window.setTimeout(() => {
      this.leyendose.delete(mensaje);
      avisarFin(mensaje, 'terminó');
    }, tiempoDeLectura(escrito));
    this.leyendose.set(mensaje, temporizador);
  }

  /**
   * Dejaron de valer, o se calló todo: avisa a los que se suponían leyendo, que son más antiguos, y después al
   * que sonaba. Va al final de quien la llama: esos avisos pueden volver a narrar.
   */
  private avisarCortados(sobra: (mensaje: Mensaje) => boolean, sonaba: Mensaje | null): void {
    const leidos = [...this.leyendose].filter(([mensaje]) => sobra(mensaje));
    for (const [mensaje, temporizador] of leidos) {
      window.clearTimeout(temporizador);
      this.leyendose.delete(mensaje);
    }
    [...leidos.map(([mensaje]) => mensaje), sonaba].forEach((m) => avisarFin(m, 'cortado'));
  }

  private avisarFalla(motivo: FallaDeVoz): void {
    if (this.avisoLaFalla) return;
    this.avisoLaFalla = true;
    this.avisarPorRegion(motivo === 'sin voz' ? SIN_VOZ_EN_ESPANOL : FALLO_LA_VOZ);
  }

  /** Terminó el actual: sale el que esperaba y, si no hay, los números. */
  private seguir(): void {
    this.actual = null;
    const { control } = this;
    if (control !== null && this.elQueSigue() === 'control') {
      this.control = null;
      // El nombre no reemplaza lo escrito: si da la respuesta de otra letra, no puede esperar a que termine.
      if (this.respuestaPorBorrar) this.borrarRespuesta({ texto: '' });
      this.emitir({ texto: control(), control, saleDesde: performance.now() });
      return;
    }
    const siguiente = this.enEspera.shift();
    if (siguiente) this.emitir(siguiente);
    else {
      this.borrarSiNadaSigue();
      this.seguirConLosNumeros();
    }
  }

  /** Se calló el actual sin poner otro. Si enseguida se narra algo, eso sale primero. */
  private seguirEnseguida(): void {
    window.clearTimeout(this.temporizador);
    this.temporizador = window.setTimeout(() => this.seguir(), 0);
  }

  /** Dice los números que esperan si no hay nada antes. Con el lector, cuando la región esté libre. */
  private seguirConLosNumeros(): void {
    if (!this.numeros || this.actual || this.elQueSigue()) return;
    const espera = this.usaVoz ? 0 : this.regionLibreDesde - performance.now();
    window.clearTimeout(this.temporizador);
    if (espera <= 0) this.emitirNumeros();
    else this.temporizador = window.setTimeout(() => this.emitirNumeros(), espera);
  }

  private emitirNumeros(): void {
    const { numeros } = this;
    const [puntos, ...siguen] = numeros?.frases ?? [];
    if (!numeros || !puntos) return;
    const { desde, cortados, sueltos } = numeros;
    this.numeros = siguen.length > 0 ? { ...numeros, frases: siguen } : null;
    const ahora = performance.now();
    const todos = [...puntos.keys()];
    const nuevos = todos.filter((p) => !puntos.get(p));
    const repetidos = todos.filter((p) => puntos.get(p));
    const seResumen = !sueltos && ahora - desde > ESPERA_DE_NUMEROS_MS;
    let texto = puntosMarcados(todos);
    if (!cortados) texto = (seResumen ? numerosQueEsperaron : numerosDePuntos)(nuevos, repetidos);
    this.emitir({ texto, numeros: { ...numeros, frases: [puntos] }, saleDesde: ahora });
  }

  /** Se va a callar la frase actual: si dice números, todos vuelven a esperar, salvo sueltos que ya se oían. */
  private recuperarNumeros(cortados: boolean): void {
    const frase = this.actual?.numeros;
    if (!frase || (frase.sueltos && this.actual?.empezo)) return;
    this.numeros = {
      frases: (this.numeros?.frases ?? []).reduce(
        (frases, puntos) => agregarPuntos(frases, puntos, frase.sueltos),
        frase.frases,
      ),
      desde: frase.desde,
      cortados: !frase.sueltos && (cortados || frase.cortados),
      sueltos: frase.sueltos,
    };
  }

  private quitarDeEspera(sobra: (mensaje: Mensaje) => boolean): void {
    const quitados = this.enEspera.filter(sobra);
    this.enEspera = this.enEspera.filter((mensaje) => !sobra(mensaje));
    quitados.forEach((mensaje) => resolver(mensaje, false));
  }

  /** Devuelve el que la voz ya decía, para avisarle que se cortó cuando el narrador haya seguido. */
  private descartar(): Mensaje | null {
    const cortado = this.actual?.empezo ? this.actual : null;
    const descartados = [this.actual, ...this.enEspera];
    if (this.actual?.control && !this.actual.empezo) this.control = this.actual.control;
    this.actual = null;
    this.enEspera = [];
    window.clearTimeout(this.temporizador);
    this.voz.callar();
    descartados.forEach((mensaje) => resolver(mensaje, false));
    return cortado;
  }

  private borrarInvitacion(): void {
    if (!this.escritoSobreLaCelda) return;
    this.escritoSobreLaCelda = false;
    this.anotarRespuesta(false);
    this.escribir(this.modo === 'voz' ? { texto: '' } : { region: '' });
  }

  /** Cambió lo escrito: el borrado que esperaba era de lo anterior. */
  private anotarRespuesta(laDa: boolean): void {
    window.clearTimeout(this.temporizadorDeBorrado);
    this.respuestaDesde = laDa ? performance.now() : null;
    this.respuestaPorBorrar = false;
  }

  /** En la región puede estar el aviso de que la voz falló: no se toca. */
  private borrarSiNadaSigue(): void {
    if (!this.respuestaPorBorrar || this.actual || this.enEspera.length > 0) return;
    this.borrarRespuesta({ texto: '' });
  }

  private borrarRespuesta(cambio: Partial<Escrito>): void {
    this.escritoSobreLaCelda = false;
    this.anotarRespuesta(false);
    this.escribir(cambio);
  }

  private escribir(cambio: Partial<Escrito>): void {
    this.escrito = { ...this.escrito, ...cambio };
    this.alEscribir(this.escrito);
  }
}
