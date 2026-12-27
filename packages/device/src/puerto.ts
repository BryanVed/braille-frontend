import type { TeclaControl } from '@braille/protocol';

export type { TeclaControl };

/** Máscara de 6 bits: el bit (i − 1) es el punto i (docs/PROTOCOLO.md § 2). */
export type Mascara = number;

export type EstadoConexion = 'desconectado' | 'conectando' | 'listo' | 'moviendo' | 'error';

export interface InfoDispositivo {
  /** Versión del protocolo que habla el firmware. */
  protocolo: number;
  /** Versión del firmware (o 'simulador'). */
  firmware: string;
  /** Teclas de control que existen físicamente. */
  teclas: readonly TeclaControl[];
}

/** Acorde que se está escribiendo, para dibujarlo antes de que se suelten todas las teclas. */
export interface AcordeEnCurso {
  /** Puntos cuyas teclas siguen presionadas ahora mismo. */
  presionados: Mascara;
  /** Puntos del acorde que se emitiría si se soltaran todas las teclas ahora. */
  acorde: Mascara;
}

/** Ninguna tecla de puntos presionada. */
export const SIN_ACORDE: AcordeEnCurso = { presionados: 0, acorde: 0 };

/**
 * Por qué dejó de estar disponible un dispositivo que ya estaba listo: se perdió la conexión, la placa
 * se reinició (se recupera sola) o la app pidió desconectar.
 */
export type Interrupcion = 'desconexion' | 'reinicio' | 'voluntaria';

/** Función que cancela una suscripción. */
export type Cancelar = () => void;

/**
 * Puerto del dispositivo Braille (arquitectura de puertos y adaptadores).
 *
 * El motor de aprendizaje solo conoce esta interfaz. La implementan:
 * - `SimuladorDispositivo`: celda virtual + teclado de seis teclas, para desarrollo, pruebas y
 *   personas sin dispositivo.
 * - `DispositivoWebSerial`: el ESP32 real por USB.
 * - (futuro) un adaptador Bluetooth LE.
 */
export interface DispositivoBraille {
  /** Abre la conexión y hace el saludo; resuelve con la información del dispositivo. */
  conectar(): Promise<InfoDispositivo>;
  desconectar(): Promise<void>;
  /** Muestra una celda; resuelve cuando la celda está quieta y se puede tocar. */
  mostrarCelda(mascara: Mascara): Promise<void>;
  /** Baja todos los puntos. */
  limpiar(): Promise<void>;
  /**
   * Acorde completo escrito por la persona (se emite al soltar todas las teclas). Es lo que reporta
   * la placa: el bit de cada botón según su cableado. Qué punto marca cada uno depende de la
   * orientación, que resuelve la interfaz (RF-13).
   */
  onAcorde(cb: (mascara: Mascara) => void): Cancelar;
  /**
   * Teclas de puntos del dispositivo mientras se escribe un acorde, también según su cableado. Al
   * terminar (con el acorde completo o al perder la conexión) se emite `SIN_ACORDE`.
   */
  onAcordeEnCurso(cb: (estado: AcordeEnCurso) => void): Cancelar;
  /**
   * true cuando se empieza a ignorar un grupo de botones que ya estaba presionado al quedar listo; false
   * cuando se sueltan todos. Lo que se escriba con ese grupo no se entrega. Si ya se sabía al quedar
   * listo, avisa antes que `onEstado`.
   */
  onBotonesSinSoltar(cb: (sinSoltar: boolean) => void): Cancelar;
  onTecla(cb: (tecla: TeclaControl) => void): Cancelar;
  onEstado(cb: (estado: EstadoConexion) => void): Cancelar;
  /**
   * Avisa en el acto que algo interrumpió al dispositivo, una vez y antes que cualquier otro aviso. El
   * estado `desconectado` llega después, cuando el puerto terminó de cerrarse: solo entonces se puede
   * volver a conectar.
   */
  onInterrupcion(cb: (motivo: Interrupcion) => void): Cancelar;
  readonly estado: EstadoConexion;
}

/** Pequeño emisor de eventos tipado, compartido por los adaptadores. */
export class Emisor<T> {
  private readonly oyentes = new Set<(valor: T) => void>();

  suscribir(cb: (valor: T) => void): Cancelar {
    this.oyentes.add(cb);
    return () => this.oyentes.delete(cb);
  }

  emitir(valor: T): void {
    for (const cb of this.oyentes) cb(valor);
  }
}
