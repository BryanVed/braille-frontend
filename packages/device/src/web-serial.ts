import {
  BAUDIOS,
  INTERVALO_PING_MS,
  INTERVALO_SALUDO_MS,
  PONGS_PERDIDOS_MAXIMOS,
  SeparadorLineas,
  TIEMPO_MAXIMO_SALUDO_MS,
  TIMEOUT_ACK_MS,
  VENTANA_ACK_MS,
  VENTANA_BOTON_APOYADO_MS,
  VERSION_PROTOCOLO,
  codificar,
  decodificarDispositivo,
  type CODIGOS_ERROR,
  type MensajeApp,
  type MensajeDispositivo,
} from '@braille/protocol';
import {
  ErrorConexionCerrada,
  ErrorIncompatible,
  ErrorProtocolo,
  ErrorTiempoAgotado,
} from './errores';
import { exigirMascaraValida } from './mascara';
import {
  Emisor,
  SIN_ACORDE,
  type AcordeEnCurso,
  type Cancelar,
  type DispositivoBraille,
  type EstadoConexion,
  type InfoDispositivo,
  type Interrupcion,
  type Mascara,
  type TeclaControl,
} from './puerto';

/**
 * Subconjunto de `SerialPort` (Web Serial API) que usa el adaptador.
 * El `SerialPort` real del navegador cumple esta interfaz; las pruebas inyectan uno falso.
 */
export interface PuertoSerie {
  open(opciones: { baudRate: number }): Promise<void>;
  close(): Promise<void>;
  readonly readable: ReadableStream<Uint8Array> | null;
  readonly writable: WritableStream<Uint8Array> | null;
  setSignals?(senales: { dataTerminalReady?: boolean; requestToSend?: boolean }): Promise<void>;
}

export interface OpcionesWebSerial {
  /** Espera del `ack` antes de reintentar. */
  timeoutAckMs?: number;
  /** Desde el primer envío hasta dar la orden por fallida. Mayor que `timeoutAckMs`: si no, no hay reintento. */
  ventanaAckMs?: number;
  tiempoMaximoSaludoMs?: number;
  intervaloSaludoMs?: number;
  /** 0 desactiva el latido (útil en pruebas). */
  intervaloPingMs?: number;
  /** Tras quedar listo, hasta cuándo un `press` es de un botón ya apoyado. 0 lo desactiva. */
  ventanaBotonApoyadoMs?: number;
  /** Líneas descartadas (registro de arranque del ESP32, mensajes inválidos). */
  onLineaIgnorada?: (linea: string, motivo: string) => void;
}

/** `err` con código `BUSY`: el firmware todavía mueve la celda. */
class ErrorOcupado extends ErrorProtocolo {}
class ErrorReinicio extends ErrorConexionCerrada {}

/**
 * Tramo de la conexión entre dos interrupciones (un `boot` o un cierre). Lo que se pidió en un tramo
 * no se cumple en otro: el firmware ya no recuerda la orden y bajó la celda.
 */
interface Tramo {
  interrupcion?: ErrorConexionCerrada;
}

/**
 * La Web Serial API rechaza con una DOMException cuyo mensaje está en inglés ("Failed to open
 * serial port."). Lo que se anuncia sale de aquí, según la acción y el `name` de la excepción.
 */
const MENSAJES_NAVEGADOR = {
  elegir: {
    NotFoundError: 'Se cerró la lista sin elegir un puerto.',
    SecurityError: 'El navegador no dio permiso para usar los puertos USB.',
    otro: 'El navegador no pudo mostrar la lista de puertos.',
  },
  abrir: {
    InvalidStateError: 'El puerto ya estaba abierto.',
    NetworkError:
      'El puerto está ocupado o no responde. Cierre el monitor serie o la otra pestaña que lo use y vuelva a intentarlo.',
    otro: 'El navegador no pudo abrir el puerto.',
  },
  escribir: { otro: 'Se perdió la conexión con el dispositivo.' },
};

function traducirErrorNavegador(
  error: unknown,
  accion: keyof typeof MENSAJES_NAVEGADOR,
): ErrorProtocolo {
  if (error instanceof ErrorProtocolo) return error;
  const mensajes: Partial<Record<string, string>> = MENSAJES_NAVEGADOR[accion];
  // Sin `instanceof Error`: una DOMException de otro contexto (iframe, jsdom) no lo cumple.
  const nombre =
    typeof error === 'object' && error !== null && 'name' in error ? String(error.name) : '';
  return new ErrorProtocolo(mensajes[nombre] ?? MENSAJES_NAVEGADOR[accion].otro, { cause: error });
}

/** Lo que se anuncia ante cada código de `err` del firmware (PROTOCOLO § 3). */
const MENSAJES_CODIGO: Record<(typeof CODIGOS_ERROR)[number], string> = {
  SERVO_TIMEOUT: 'Los servos no llegaron a su posición a tiempo.',
  BUSY: 'El dispositivo todavía estaba moviendo la celda.',
  BAD_MESSAGE: 'El dispositivo no entendió la orden.',
  UNKNOWN_TYPE: 'El dispositivo no reconoce esa orden.',
};

function errorDeCodigo(codigo: string): ErrorProtocolo {
  const mensaje =
    (MENSAJES_CODIGO as Partial<Record<string, string>>)[codigo] ??
    'El dispositivo informó un error que la app no conoce.';
  return codigo === 'BUSY' ? new ErrorOcupado(mensaje) : new ErrorProtocolo(mensaje);
}

type TipoRespuesta = 'info' | 'ack' | 'pong';

const SIN_RESPUESTA: Record<TipoRespuesta, string> = {
  info: 'El dispositivo no respondió al saludo.',
  ack: 'El dispositivo no confirmó a tiempo que terminó de mover la celda.',
  pong: 'El dispositivo dejó de responder.',
};
type RespuestaDe<T extends TipoRespuesta> = Extract<MensajeDispositivo, { t: T }>;

/** Quién atiende la respuesta a un `id` enviado. */
interface Pendiente {
  tipo: TipoRespuesta;
  resolver: (m: MensajeDispositivo) => void;
  rechazar: (e: Error) => void;
}

type SinId<T> = T extends unknown ? Omit<T, 'id'> : never;

/** Adaptador del ESP32 real por USB, según docs/PROTOCOLO.md. */
export class DispositivoWebSerial implements DispositivoBraille {
  private estadoActual: EstadoConexion = 'desconectado';
  private escritor: WritableStreamDefaultWriter<Uint8Array> | null = null;
  private lector: ReadableStreamDefaultReader<string> | null = null;
  private tuberia: Promise<void> | null = null;
  private bucle: Promise<void> | null = null;
  /**
   * Común a todas las instancias: la app crea una por conexión, y si los `id` volvieran a empezar, un
   * `ack` atrasado de la conexión anterior podría confirmar un signo distinto (ADR-0019).
   */
  private static siguienteId = 1;
  private readonly pendientes = new Map<number, Pendiente>();
  private cola: Promise<unknown> = Promise.resolve();
  /** Termina con error el movimiento en curso, aunque no le quede ningún `id` pendiente. */
  private cancelarMovimiento: ((motivo: Error) => void) | null = null;
  private latido: ReturnType<typeof setInterval> | null = null;
  private pongsPerdidos = 0;
  /** true desde que se abre el puerto hasta que empieza a cerrarse. */
  private abierto = false;
  /** true mientras conectar() no ha terminado. */
  private estableciendo = false;
  private cierre: Promise<void> | null = null;
  private tramo: Tramo = {};
  private readonly codificador = new TextEncoder();
  private readonly acordes = new Emisor<Mascara>();
  private enCurso: AcordeEnCurso = SIN_ACORDE;
  private readonly acordesEnCurso = new Emisor<AcordeEnCurso>();
  /** Hay botones de puntos presionados, según lo último que informó la placa. */
  private grupoAbierto = false;
  /** El grupo abierto ya estaba presionado al quedar listo: no se entrega (ADR-0019). */
  private grupoIgnorado = false;
  /** Cuándo terminó el último saludo, con un reloj que no retrocede. No cambia al mover la celda. */
  private listoDesde = 0;
  private readonly sinSoltar = new Emisor<boolean>();
  private readonly interrupciones = new Emisor<Interrupcion>();
  private readonly teclas = new Emisor<TeclaControl>();
  private readonly estados = new Emisor<EstadoConexion>();
  private readonly o: Required<Omit<OpcionesWebSerial, 'onLineaIgnorada'>> &
    Pick<OpcionesWebSerial, 'onLineaIgnorada'>;

  constructor(
    private readonly puerto: PuertoSerie,
    opciones: OpcionesWebSerial = {},
  ) {
    this.o = {
      timeoutAckMs: opciones.timeoutAckMs ?? TIMEOUT_ACK_MS,
      ventanaAckMs: opciones.ventanaAckMs ?? VENTANA_ACK_MS,
      tiempoMaximoSaludoMs: opciones.tiempoMaximoSaludoMs ?? TIEMPO_MAXIMO_SALUDO_MS,
      intervaloSaludoMs: opciones.intervaloSaludoMs ?? INTERVALO_SALUDO_MS,
      intervaloPingMs: opciones.intervaloPingMs ?? INTERVALO_PING_MS,
      ventanaBotonApoyadoMs: opciones.ventanaBotonApoyadoMs ?? VENTANA_BOTON_APOYADO_MS,
      onLineaIgnorada: opciones.onLineaIgnorada,
    };
  }

  get estado(): EstadoConexion {
    return this.estadoActual;
  }

  /** El saludo terminó: hay latido, escritura y órdenes a la celda. */
  private get listo(): boolean {
    return this.estadoActual === 'listo' || this.estadoActual === 'moviendo';
  }

  /**
   * Se cierra el puerto o se vuelve a saludar tras un `boot`. El cambio de estado que sigue
   * (`desconectado` o `listo`) ya lo explica: una orden pedida ahora se cancela sin otro aviso.
   */
  private get interrumpido(): boolean {
    return this.listo ? !this.abierto : this.estadoActual === 'conectando' && !this.estableciendo;
  }

  async conectar(): Promise<InfoDispositivo> {
    if (this.estadoActual !== 'desconectado' && this.estadoActual !== 'error') {
      throw new ErrorProtocolo('Ya hay una conexión.');
    }
    const tramo = this.tramo;
    this.estableciendo = true;
    this.cambiarEstado('conectando');
    try {
      await this.puerto.open({ baudRate: BAUDIOS }).catch((error: unknown) => {
        throw traducirErrorNavegador(error, 'abrir');
      });
      // Evita (si la placa lo permite) que abrir el puerto reinicie el ESP32.
      await this.puerto
        .setSignals?.({ dataTerminalReady: false, requestToSend: false })
        .catch(() => {});
      if (tramo.interrupcion) throw tramo.interrupcion; // desconectar() mientras se abría
      if (!this.puerto.readable || !this.puerto.writable) {
        throw new ErrorProtocolo('El puerto no tiene flujos de lectura y escritura.');
      }
      this.escritor = this.puerto.writable.getWriter();
      this.abierto = true;
      this.bucle = this.leer(this.puerto.readable);

      const info = await this.saludar();
      return { protocolo: info.proto, firmware: info.fw, teclas: info.keys };
    } catch (error) {
      await this.cerrarRecursos();
      // Desde 'error' se puede volver a llamar conectar(). Si mientras tanto se pidió desconectar,
      // el estado ya es 'desconectado' y no se toca. Se lee con el getter porque pudo cambiar.
      if (this.estado === 'conectando') this.cambiarEstado('error');
      throw error;
    } finally {
      this.estableciendo = false;
    }
  }

  async desconectar(): Promise<void> {
    this.avisarInterrupcion('voluntaria');
    await this.cerrarRecursos();
    this.cambiarEstado('desconectado');
  }

  mostrarCelda(mascara: Mascara): Promise<void> {
    try {
      exigirMascaraValida(mascara);
    } catch (error) {
      return Promise.reject(error);
    }
    return this.enCola(() => this.actuar({ t: 'cell', m: mascara }));
  }

  limpiar(): Promise<void> {
    return this.enCola(() => this.actuar({ t: 'clear' }));
  }

  onAcorde(cb: (mascara: Mascara) => void): Cancelar {
    return this.acordes.suscribir(cb);
  }

  onAcordeEnCurso(cb: (estado: AcordeEnCurso) => void): Cancelar {
    return this.acordesEnCurso.suscribir(cb);
  }

  onBotonesSinSoltar(cb: (sinSoltar: boolean) => void): Cancelar {
    return this.sinSoltar.suscribir(cb);
  }

  onTecla(cb: (tecla: TeclaControl) => void): Cancelar {
    return this.teclas.suscribir(cb);
  }

  onEstado(cb: (estado: EstadoConexion) => void): Cancelar {
    return this.estados.suscribir(cb);
  }

  onInterrupcion(cb: (motivo: Interrupcion) => void): Cancelar {
    return this.interrupciones.suscribir(cb);
  }

  // ───────────────────────── internos ─────────────────────────

  /**
   * Envía `hello` hasta recibir `info`, dentro de la ventana de saludo, comprueba la versión del
   * protocolo y pasa a listo (PROTOCOLO § 4). Vale para la conexión y para el saludo que sigue a un
   * `boot`.
   */
  private async saludar(): Promise<RespuestaDe<'info'>> {
    const limite = Date.now() + this.o.tiempoMaximoSaludoMs;
    for (;;) {
      const restante = limite - Date.now();
      if (restante <= 0) throw new ErrorTiempoAgotado('El dispositivo no respondió al saludo.');
      const tramo = this.tramo;
      try {
        const info = await this.pedir(
          { t: 'hello' },
          'info',
          Math.min(this.o.intervaloSaludoMs, restante),
        );
        // Entre recibir el `info` y seguir aquí pudo llegar otro `boot` o un cierre. Desde esta
        // comprobación hasta quedar listo no hay esperas.
        if (tramo.interrupcion) throw tramo.interrupcion;
        if (info.proto !== VERSION_PROTOCOLO) {
          throw new ErrorIncompatible(
            `El firmware habla el protocolo ${info.proto} y la app el ${VERSION_PROTOCOLO}.`,
          );
        }
        this.iniciarLatido(); // antes de avisar: quien reciba el aviso puede desconectar
        this.listoDesde = performance.now();
        if (this.grupoAbierto) this.ignorarGrupo(true);
        this.cambiarEstado('listo');
        return info;
      } catch (error) {
        if (!(error instanceof ErrorTiempoAgotado) && !(error instanceof ErrorReinicio))
          throw error;
      }
    }
  }

  /** Mueve la celda y espera la confirmación. */
  private async actuar(mensaje: SinId<Extract<MensajeApp, { t: 'cell' | 'clear' }>>) {
    if (this.estadoActual !== 'listo') throw new ErrorProtocolo('El dispositivo no está listo.');
    this.cambiarEstado('moviendo');
    try {
      await this.enTramo(() => this.confirmar(mensaje));
    } finally {
      // Se lee con el getter: el estado pudo cambiar (p. ej. desconexión) mientras se esperaba.
      // Si la conexión se está cerrando, no se pasa por 'listo': otra orden en cola la usaría.
      if (this.estado === 'moviendo' && this.abierto) this.cambiarEstado('listo');
    }
  }

  /**
   * Envía la orden y, si no se confirma a tiempo, una vez más con otro `id`. Los dos siguen
   * pendientes hasta que se cierra la ventana: el `ack` de cualquiera confirma. `BUSY` solo cierra su
   * `id`, porque el firmware puede estar terminando justo este movimiento; es una falla cuando ya no
   * queda nada por confirmar (PROTOCOLO § 5, ADR-0019).
   */
  private confirmar(mensaje: SinId<Extract<MensajeApp, { t: 'cell' | 'clear' }>>): Promise<void> {
    return new Promise((resolver, rechazar) => {
      const sinCerrar = new Set<number>();
      let quedaReintento = true;
      const terminar = (error?: Error) => {
        clearTimeout(reintento);
        clearTimeout(ventana);
        for (const id of sinCerrar) this.pendientes.delete(id);
        this.cancelarMovimiento = null;
        if (error) rechazar(error);
        else resolver();
      };
      const enviar = () => {
        const id = this.enviar(mensaje, {
          tipo: 'ack',
          resolver: () => terminar(),
          rechazar: (error) => {
            sinCerrar.delete(id);
            const quedaAlgo = quedaReintento || sinCerrar.size > 0;
            if (!(error instanceof ErrorOcupado) || !quedaAlgo) terminar(error);
          },
        });
        sinCerrar.add(id);
      };
      const reintento = setTimeout(() => {
        quedaReintento = false;
        enviar();
      }, this.o.timeoutAckMs);
      const ventana = setTimeout(
        () => terminar(new ErrorTiempoAgotado(SIN_RESPUESTA.ack)),
        this.o.ventanaAckMs,
      );
      this.cancelarMovimiento = terminar;
      enviar();
    });
  }

  /**
   * Un comando a la vez: los siguientes esperan su turno. Los que esperaban cuando la conexión se
   * interrumpió se cancelan sin enviarse.
   */
  private enCola<T>(tarea: () => Promise<T>): Promise<T> {
    if (this.interrumpido) {
      return Promise.reject(new ErrorConexionCerrada('Conexión interrumpida.'));
    }
    const tramo = this.tramo;
    const resultado = this.cola.then(() => {
      if (tramo.interrupcion) throw tramo.interrupcion;
      return tarea();
    });
    this.cola = resultado.catch(() => undefined);
    return resultado;
  }

  /** Un mensaje con una sola respuesta y un solo envío (`hello` y `ping`). */
  private pedir<T extends TipoRespuesta>(
    mensaje: SinId<MensajeApp>,
    tipo: T,
    timeoutMs: number,
  ): Promise<RespuestaDe<T>> {
    return this.enTramo(
      () =>
        new Promise<RespuestaDe<T>>((resolver, rechazar) => {
          const id = this.enviar(mensaje, {
            tipo,
            resolver: (m) => {
              clearTimeout(temporizador);
              resolver(m as RespuestaDe<T>);
            },
            rechazar: (error) => {
              clearTimeout(temporizador);
              rechazar(error);
            },
          });
          const temporizador = setTimeout(() => {
            this.pendientes.delete(id);
            rechazar(new ErrorTiempoAgotado(SIN_RESPUESTA[tipo]));
          }, timeoutMs);
        }),
    );
  }

  /**
   * Espera una respuesta y la descarta si la conexión se interrumpió. La respuesta (o el `err`) pudo
   * llegar en el mismo bloque de datos que un `boot` posterior: ya no vale.
   */
  private async enTramo<T>(esperar: () => Promise<T>): Promise<T> {
    if (!this.abierto) throw new ErrorConexionCerrada('Conexión cerrada.');
    const tramo = this.tramo;
    try {
      const respuesta = await esperar();
      if (!tramo.interrupcion) return respuesta;
    } catch (error) {
      throw tramo.interrupcion ?? error;
    }
    throw tramo.interrupcion;
  }

  /** Escribe el mensaje con un `id` nuevo y anota quién atiende su respuesta. Devuelve el `id`. */
  private enviar(mensaje: SinId<MensajeApp>, pendiente: Pendiente): number {
    const id = DispositivoWebSerial.siguienteId;
    DispositivoWebSerial.siguienteId = (id % 65_535) + 1;
    this.pendientes.set(id, pendiente);
    this.escribir({ ...mensaje, id } as MensajeApp).catch((error: unknown) => {
      if (!this.pendientes.delete(id)) return; // ya se cerró por otro motivo
      pendiente.rechazar(error instanceof Error ? error : new ErrorProtocolo(String(error)));
    });
    return id;
  }

  private async escribir(mensaje: MensajeApp): Promise<void> {
    if (!this.escritor) throw new ErrorProtocolo('El puerto no está abierto.');
    await this.escritor
      .write(this.codificador.encode(codificar(mensaje)))
      .catch((error: unknown) => {
        throw traducirErrorNavegador(error, 'escribir');
      });
  }

  private async leer(flujo: ReadableStream<Uint8Array>): Promise<void> {
    const decodificador = new TextDecoderStream();
    this.tuberia = flujo
      .pipeTo(decodificador.writable as unknown as WritableStream<Uint8Array>)
      .catch(() => undefined);
    this.lector = decodificador.readable.getReader();
    const separador = new SeparadorLineas();
    try {
      for (;;) {
        const { value, done } = await this.lector.read();
        if (done) break;
        for (const linea of separador.agregar(value)) this.procesar(linea);
      }
    } catch {
      // El flujo falla cuando se retira el cable: se trata abajo como desconexión.
    }
    if (this.abierto) void this.perderConexion();
  }

  private procesar(linea: string): void {
    if (!this.abierto) return;
    const resultado = decodificarDispositivo(linea);
    if (!resultado.ok) {
      this.o.onLineaIgnorada?.(linea, resultado.motivo);
      return;
    }
    const mensaje = resultado.mensaje;
    switch (mensaje.t) {
      case 'boot':
        this.alReiniciarse();
        return;
      case 'info':
      case 'ack':
      case 'pong': {
        const pendiente = this.pendientes.get(mensaje.id);
        if (pendiente?.tipo !== mensaje.t) return;
        this.pendientes.delete(mensaje.id);
        pendiente.resolver(mensaje);
        return;
      }
      case 'err': {
        const pendiente = mensaje.id === undefined ? undefined : this.pendientes.get(mensaje.id);
        if (!pendiente || mensaje.id === undefined) {
          this.o.onLineaIgnorada?.(linea, `err sin comando: ${mensaje.code}`);
          return;
        }
        this.pendientes.delete(mensaje.id);
        pendiente.rechazar(errorDeCodigo(mensaje.code));
        return;
      }
      // Hasta volver a estar listo no se escribe: el acorde pudo empezar antes del `boot`. Solo se
      // anota si queda algún botón presionado.
      case 'press': {
        const empieza = !this.grupoAbierto;
        this.grupoAbierto = true;
        if (!this.listo) return;
        if (empieza && this.recienListo) this.ignorarGrupo(true);
        if (this.grupoIgnorado) return;
        // Aunque sea igual al anterior: si se perdió el `chord`, son botones presionados otra vez.
        this.enCurso = { presionados: mensaje.p, acorde: mensaje.m };
        this.acordesEnCurso.emitir(this.enCurso);
        return;
      }
      case 'chord':
        this.grupoAbierto = false;
        if (!this.listo) return;
        if (this.grupoIgnorado) {
          this.ignorarGrupo(false);
          return;
        }
        this.terminarAcordeEnCurso();
        this.acordes.emitir(mensaje.m);
        return;
      case 'key':
        this.teclas.emitir(mensaje.k);
        return;
    }
  }

  /** `boot` inesperado: el ESP32 se reinició. Durante el saludo, se reenvía `hello` de inmediato. */
  private alReiniciarse(): void {
    // Un segundo `boot` antes de volver a estar listo es la misma interrupción.
    if (this.listo) this.avisarInterrupcion('reinicio');
    this.interrumpir(new ErrorReinicio('El dispositivo se reinició.'));
    if (this.listo) {
      this.cambiarEstado('conectando');
      this.saludar().catch(() => this.perderConexion());
    }
  }

  /** Un `press` tan pronto no es una respuesta al aviso de que el dispositivo volvió. */
  private get recienListo(): boolean {
    const ventana = this.o.ventanaBotonApoyadoMs;
    return ventana > 0 && performance.now() - this.listoDesde <= ventana;
  }

  private ignorarGrupo(ignorar: boolean): void {
    if (this.grupoIgnorado === ignorar) return;
    this.grupoIgnorado = ignorar;
    this.sinSoltar.emitir(ignorar);
  }

  /**
   * Antes de cambiar nada: quien escribe con el dispositivo necesita saberlo ya, y el cierre del puerto
   * puede tardar. Sin una conexión establecida no hay nada que interrumpir: el resultado lo da
   * `conectar()`.
   */
  private avisarInterrupcion(motivo: Interrupcion): void {
    if (this.abierto && !this.conectandoPorPrimeraVez) this.interrupciones.emitir(motivo);
  }

  /** `conectar()` todavía no termina el saludo. */
  private get conectandoPorPrimeraVez(): boolean {
    return this.estableciendo && this.estadoActual === 'conectando';
  }

  /** Cancela lo pendiente y lo que esté en cola, y olvida el acorde y los `pong` perdidos. */
  private interrumpir(motivo: ErrorConexionCerrada): void {
    this.tramo.interrupcion = motivo;
    this.tramo = {};
    this.pongsPerdidos = 0;
    this.terminarAcordeEnCurso();
    this.grupoAbierto = false;
    this.ignorarGrupo(false);
    this.cancelarMovimiento?.(motivo);
    for (const [id, p] of this.pendientes) {
      this.pendientes.delete(id);
      p.rechazar(motivo);
    }
  }

  private iniciarLatido(): void {
    if (this.o.intervaloPingMs <= 0 || this.latido) return;
    this.latido = setInterval(() => {
      if (!this.listo) return;
      const tramo = this.tramo;
      this.pedir({ t: 'ping' }, 'pong', Math.min(this.o.timeoutAckMs, this.o.intervaloPingMs))
        .then(() => {
          this.pongsPerdidos = 0;
        })
        .catch(() => {
          if (tramo.interrupcion) return; // interrumpido, no perdido
          this.pongsPerdidos += 1;
          if (this.pongsPerdidos >= PONGS_PERDIDOS_MAXIMOS) void this.perderConexion();
        });
    }, this.o.intervaloPingMs);
  }

  private async perderConexion(): Promise<void> {
    if (this.estadoActual === 'desconectado') return;
    // Si se pierde durante conectar(), el resultado lo da conectar(): un solo aviso.
    const loAvisaConectar = this.conectandoPorPrimeraVez;
    this.avisarInterrupcion('desconexion');
    await this.cerrarRecursos();
    if (!loAvisaConectar) this.cambiarEstado('desconectado');
  }

  /** Si ya se está cerrando (cable retirado y `desconectar()` a la vez), espera ese mismo cierre. */
  private cerrarRecursos(): Promise<void> {
    this.cierre ??= this.cerrar().finally(() => {
      this.cierre = null;
    });
    return this.cierre;
  }

  private async cerrar(): Promise<void> {
    this.abierto = false;
    if (this.latido) clearInterval(this.latido);
    this.latido = null;
    this.interrumpir(new ErrorConexionCerrada('Conexión cerrada.'));
    await this.lector?.cancel().catch(() => undefined);
    await this.bucle;
    await this.tuberia;
    this.lector = null;
    this.bucle = null;
    this.tuberia = null;
    if (this.escritor) {
      await this.escritor.close().catch(() => undefined);
      this.escritor.releaseLock();
      this.escritor = null;
    }
    await this.puerto.close().catch(() => undefined);
  }

  /** Avisa una sola vez que no queda ningún acorde en curso. */
  private terminarAcordeEnCurso(): void {
    if (this.enCurso === SIN_ACORDE) return;
    this.enCurso = SIN_ACORDE;
    this.acordesEnCurso.emitir(SIN_ACORDE);
  }

  private cambiarEstado(estado: EstadoConexion): void {
    if (this.estadoActual === estado) return;
    this.estadoActual = estado;
    this.estados.emitir(estado);
  }
}

// ───────────────────────── ayudas para el navegador ─────────────────────────

interface SerialNavegador {
  requestPort(): Promise<PuertoSerie>;
  getPorts(): Promise<PuertoSerie[]>;
}

function serialDelNavegador(): SerialNavegador | undefined {
  return (globalThis.navigator as { serial?: SerialNavegador } | undefined)?.serial;
}

/** true en Chrome, Edge y Firefox 151+ de escritorio (contexto HTTPS o localhost). */
export function webSerialDisponible(): boolean {
  return serialDelNavegador() !== undefined;
}

/** Abre el selector de puertos del navegador. Debe llamarse desde un gesto del usuario. */
export async function solicitarPuertoSerie(): Promise<PuertoSerie> {
  const serial = serialDelNavegador();
  if (!serial)
    throw new ErrorProtocolo('Este navegador no permite conectar el dispositivo por USB.');
  try {
    return await serial.requestPort();
  } catch (error) {
    throw traducirErrorNavegador(error, 'elegir');
  }
}

/** Puertos que la persona ya autorizó: permiten reconectar sin volver a abrir el selector. */
export async function puertosSerieAutorizados(): Promise<PuertoSerie[]> {
  try {
    return (await serialDelNavegador()?.getPorts()) ?? [];
  } catch (error) {
    throw traducirErrorNavegador(error, 'elegir');
  }
}
