import { expect } from 'vitest';
import {
  accionar,
  cambiarOrientacion,
  cambiarSonidos,
  empezarCajetin,
  espejo,
  mascaraDesdeCadena,
  pausarCajetin,
  presionarPuntos,
  reconectar,
  resolverCelda,
  seOyoLaInvitacion,
  soltarPuntos,
  terminarEspera,
  volverAlCajetin,
  type AccionDeControl,
  type EntradaDePuntos,
  type EstadoCajetin,
  type MensajeCajetin,
  type Orientacion,
  type OrdenDePuntos,
  type OrdenesDelCajetin,
  type PasoCajetin,
  type Punto,
} from '../src';

export const BUSCAR: OrdenDePuntos = [5, 2, 6, 1, 4, 3];
export const DICTADO: OrdenDePuntos = [4, 1, 3, 6, 2, 5];

/** Practica el módulo 0 como lo haría el sitio: guarda el estado y el último paso. */
export class PracticaCajetin {
  paso: PasoCajetin;
  /** Todo lo que se ordenó a la celda, en orden. */
  ordenes: number[] = [];

  constructor(
    orientacion: Orientacion = 'directa',
    ordenes: OrdenesDelCajetin = { buscar: BUSCAR, dictado: DICTADO },
  ) {
    this.paso = empezarCajetin({ orientacion, ordenes });
  }

  get estado(): EstadoCajetin {
    return this.paso.estado;
  }

  /** Lo que se dijo en el último paso, solo los tipos. */
  get dicho(): string[] {
    return this.paso.dice.map(({ tipo }) => tipo);
  }

  /** Cada invitación a buscar se oye apenas se dice, salvo que se llame a `sinOir`. */
  private seOye = true;

  private dar(paso: PasoCajetin): this {
    this.paso = paso;
    if (paso.celda !== null) this.ordenes.push(paso.celda);
    return this.seOye && this.dicho.includes('buscar') ? this.anotarQueSeOyo() : this;
  }
  private anotarQueSeOyo(): this {
    this.paso = { ...this.paso, estado: seOyoLaInvitacion(this.estado) };
    return this;
  }
  /** Desde aquí, lo que se dice no se alcanza a oír. */
  sinOir(): this {
    this.seOye = false;
    return this;
  }
  /** Se oyó lo último que se dijo, y también lo que siga. */
  oir(): this {
    this.seOye = true;
    return this.anotarQueSeOyo();
  }

  accion(accion: AccionDeControl): this {
    return this.dar(accionar(this.estado, accion));
  }
  repetir = () => this.accion('repetir');
  siguiente = () => this.accion('siguiente');
  confirmar = () => this.accion('confirmar');
  menu = () => this.accion('menu');

  ack = () => this.dar(resolverCelda(this.estado, true));
  falla = () => this.dar(resolverCelda(this.estado, false));
  espera = () => this.dar(terminarEspera(this.estado));
  retirarCable = () => this.dar(reconectar(this.estado, 'desconexion'));
  reiniciar = () => this.dar(reconectar(this.estado, 'reinicio'));
  /** Eligió otro módulo en la lista. */
  pausar = () => this.dar(pausarCajetin(this.estado));
  volver = () => this.dar(volverAlCajetin(this.estado));
  /** Cambió el ajuste de los sonidos, o el navegador dejó de poder reproducirlos. */
  conSonidos = (suenan: boolean) => this.dar(cambiarSonidos(this.estado, suenan));
  orientar = (orientacion: Orientacion) => this.dar(cambiarOrientacion(this.estado, orientacion));

  /** Los puntos que quiere marcar; los botones se traducen aquí según la orientación. */
  private botones(puntos: string, entrada: EntradaDePuntos): number {
    const mascara = mascaraDesdeCadena(puntos);
    return entrada === 'botones' && this.estado.orientacion === 'pizarra'
      ? espejo(mascara)
      : mascara;
  }
  presionar(puntos: string, entrada: EntradaDePuntos = 'botones', protegido = false): this {
    const m = this.botones(puntos, entrada);
    return this.dar(
      presionarPuntos(this.estado, entrada, { presionados: m, acorde: m }, protegido),
    );
  }
  /** Un `press` en el que lo presionado y el acorde en curso no son lo mismo. */
  press(p: string, acorde: string): this {
    const [presionados, m] = [this.botones(p, 'botones'), this.botones(acorde, 'botones')];
    return this.dar(presionarPuntos(this.estado, 'botones', { presionados, acorde: m }));
  }
  soltar(puntos: string, entrada: EntradaDePuntos = 'botones', protegido = false): this {
    return this.dar(soltarPuntos(this.estado, entrada, this.botones(puntos, entrada), protegido));
  }
  pulsar(puntos: string, entrada: EntradaDePuntos = 'botones'): this {
    return this.presionar(puntos, entrada).soltar(puntos, entrada);
  }

  /** Comprueba el paso completo: lo que se dice, la orden a la celda y si hay espera de lectura. */
  espero(dice: MensajeCajetin[], celda: string | null = null, espera = false): this {
    expect({
      dice: this.paso.dice,
      celda: this.paso.celda,
      espera: this.paso.espera,
    }).toEqual({ dice, celda: celda === null ? null : mascaraDesdeCadena(celda), espera });
    return this;
  }
  /** No pasó nada: ni se dice, ni se mueve la celda. */
  nada = () => this.espero([]);
  noHayMas = () => this.espero([{ tipo: 'noHayMas' }]);
}

/** Repite `veces` una acción. */
export const veces = (cuantas: number, hacer: () => unknown): void => {
  for (let i = 0; i < cuantas; i += 1) hacer();
};

const alPunto6 = (p: PracticaCajetin) => {
  p.confirmar().ack().siguiente().siguiente().ack();
  veces(5, () => p.siguiente().ack());
  return p;
};

/** Practicas ya puestas al comienzo de cada parte, sin nada pendiente en la celda. */
export const enParte = {
  entrada: (o?: Orientacion) => new PracticaCajetin(o),
  seis: (o?: Orientacion) => enParte.entrada(o).confirmar().ack(),
  punto1: (o?: Orientacion) => enParte.seis(o).siguiente().siguiente().ack(),
  punto6: (o?: Orientacion) => alPunto6(enParte.entrada(o)),
  forma1: (o?: Orientacion) => enParte.punto6(o).siguiente().ack(),
  explicacion: (o?: Orientacion) => enParte.punto6(o).confirmar().ack(),
  prueba: (o?: Orientacion) => enParte.explicacion(o).confirmar(),
  sonido1: (o?: Orientacion) => enParte.prueba(o).confirmar(),
  sonido2: (o?: Orientacion) => enParte.sonido1(o).siguiente(),
  /** Con el primer punto, el 5, levantado y los botones contando. */
  buscar: (o?: Orientacion) => enParte.sonido2(o).confirmar().espera().ack(),
  /** Acertó los seis y la celda ya bajó. */
  descanso: (o?: Orientacion) => {
    const p = enParte.buscar(o);
    for (const punto of BUSCAR) p.pulsar(String(punto)).espera().ack();
    return p;
  },
  /** Con la primera consigna, el 4, y los botones contando. */
  dictado: (o?: Orientacion) => enParte.descanso(o).confirmar().espera(),
  /** Aprobó sin ningún error. */
  aprobado: (o?: Orientacion) => dictarBien(enParte.dictado(o), ...DICTADO),
};

/** Responde bien, uno tras otro, los puntos que se dictan. */
export const dictarBien = (p: PracticaCajetin, ...puntos: Punto[]) => {
  for (const punto of puntos) p.pulsar(String(punto));
  return p;
};
/** Se equivoca, compara y deja la consigna puesta otra vez. */
export const dictarMal = (p: PracticaCajetin, marcado = '456') =>
  p.pulsar(marcado).ack().pulsar('1').ack();
/** Falla tres veces y deja el punto para después. */
export const dejar = (p: PracticaCajetin) => {
  veces(2, () => dictarMal(p));
  return p.pulsar('456').ack().siguiente().confirmar().ack();
};
