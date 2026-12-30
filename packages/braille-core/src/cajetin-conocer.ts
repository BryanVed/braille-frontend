import {
  CELDA_VACIA,
  PUNTOS,
  mascaraDesdeCadena,
  puntosAMascara,
  type Mascara,
  type Punto,
} from './celda';
import { empezarABuscar } from './cajetin-buscar';
import {
  alVolver,
  noHayMas,
  ordenar,
  paso,
  sigueEnCamino,
  type AccionDeControl,
  type EstadoCajetin,
  type MensajeCajetin,
  type MomentoCajetin,
  type MotivoDeVuelta,
  type PasoCajetin,
  type QueHacer,
} from './cajetin-estado';
import { descartarGrupos } from './respuesta-por-grupo';

/** Primera parte del módulo 0: conocer los puntos, probar los botones y oír los dos sonidos (RF-44). */

interface Conocido {
  readonly puntos: Mascara;
  /** El punto que se presenta, o null si es un conjunto que se pregunta y se describe. */
  readonly punto: Punto | null;
}
const conjunto = (cadena: string): Conocido => ({
  puntos: mascaraDesdeCadena(cadena),
  punto: null,
});

/**
 * Los seis juntos, los puntos del 1 al 6 y las tres formas. Las formas también son letras (l, k y x),
 * pero no se nombran ni cuentan como presentadas (caso 451).
 */
const LO_QUE_SE_CONOCE: readonly Conocido[] = [
  conjunto('123456'),
  ...PUNTOS.map((punto) => ({ puntos: puntosAMascara([punto]), punto })),
  conjunto('123'),
  conjunto('13'),
  conjunto('1346'),
];
/** Desde el punto 6, Confirmar pasa a los botones. */
const DESDE_DONDE_SE_PASA = LO_QUE_SE_CONOCE.findIndex(({ punto }) => punto === 6);

type Conocer = Extract<MomentoCajetin, { tipo: 'conocer' }>;

const elementoDe = (momento: Conocer) => LO_QUE_SE_CONOCE[momento.elemento]!;

function irA(estado: EstadoCajetin, elemento: number): PasoCajetin {
  const momento: Conocer = { tipo: 'conocer', elemento, descrito: false, completo: false };
  return ordenar({ ...estado, momento }, elementoDe(momento).puntos, [], { esNuevo: true });
}

export const empezarAConocer = (estado: EstadoCajetin): PasoCajetin => irA(estado, 0);

/** Lo que se dice de lo que está arriba, o que la celda no lo levantó. */
export function decirLoConocido(estado: EstadoCajetin, momento: Conocer): MensajeCajetin {
  if (estado.celda.estado === 'fallida') return { tipo: 'noRespondio' };
  const { puntos, punto } = elementoDe(momento);
  if (punto !== null) return { tipo: 'presentar', punto, completo: momento.completo };
  return { tipo: momento.descrito ? 'describir' : 'preguntar', puntos };
}

/** Lo que hacen Siguiente y Confirmar con lo que está arriba. */
export function queHacerAlConocer(momento: Conocer): QueHacer {
  if (momento.elemento < DESDE_DONDE_SE_PASA) return 'seguir';
  if (momento.elemento === DESDE_DONDE_SE_PASA) return 'formasOProbar';
  if (!momento.descrito) return 'describirOProbar';
  return momento.elemento === LO_QUE_SE_CONOCE.length - 1 ? 'probar' : 'otraFormaOProbar';
}

/** Lo levanta otra vez. Se dirá al confirmar. */
export const levantarLoConocido = (estado: EstadoCajetin, momento: Conocer): PasoCajetin =>
  ordenar({ ...estado, momento: { ...momento, completo: true } }, elementoDe(momento).puntos);

export function accionarAlConocer(
  estado: EstadoCajetin,
  momento: Conocer,
  accion: Exclude<AccionDeControl, 'menu'>,
): PasoCajetin {
  if (estado.celda.estado === 'pendiente') return paso(estado);
  if (accion === 'repetir') return levantarLoConocido(estado, momento);
  if (accion === 'confirmar') {
    return momento.elemento < DESDE_DONDE_SE_PASA ? noHayMas(estado) : explicarBotones(estado);
  }
  const faltaDescribir = elementoDe(momento).punto === null && !momento.descrito;
  if (faltaDescribir && estado.celda.estado === 'confirmada') {
    const descrito = { ...momento, descrito: true };
    return paso({ ...estado, momento: descrito }, [decirLoConocido(estado, descrito)]);
  }
  const siguiente = momento.elemento + 1;
  return siguiente < LO_QUE_SE_CONOCE.length ? irA(estado, siguiente) : noHayMas(estado);
}

export function volverAConocer(
  anterior: EstadoCajetin,
  momento: Conocer,
  motivo: MotivoDeVuelta,
): PasoCajetin {
  if (sigueEnCamino(anterior, motivo)) {
    return paso({ ...anterior, momento: { ...momento, completo: true } });
  }
  const { estado, insiste } = alVolver(anterior, motivo);
  if (insiste) return levantarLoConocido(estado, momento);
  return paso({ ...estado, celda: { ...estado.celda, estado: 'fallida' } }, [
    { tipo: 'noRespondio' },
  ]);
}

const explicarBotones = (estado: EstadoCajetin): PasoCajetin =>
  ordenar({ ...estado, momento: { tipo: 'explicacion' } }, CELDA_VACIA, [
    { tipo: 'explicacion', orientacion: estado.orientacion },
  ]);

export const empezarPrueba = (estado: EstadoCajetin): PasoCajetin =>
  paso({ ...estado, momento: { tipo: 'prueba' } }, [{ tipo: 'prueba' }]);

/** Un botón que siga presionado se ignora hasta soltarlo: nunca llega a los ejercicios (caso 337). */
export function terminarPrueba(anterior: EstadoCajetin): PasoCajetin {
  const estado = { ...anterior, grupos: descartarGrupos(anterior.grupos) };
  return estado.suenan ? presentarSonido(estado, 'acierto') : empezarABuscar(estado);
}

const presentarSonido = (estado: EstadoCajetin, cual: 'acierto' | 'otraVez'): PasoCajetin =>
  paso({ ...estado, momento: { tipo: 'sonido', cual } }, [{ tipo: 'sonido', cual }]);

/** Sin sonidos no se habla de uno que no se oye: se dice cómo seguir (caso 465). */
export const decirElSonido = (
  { suenan }: EstadoCajetin,
  cual: 'acierto' | 'otraVez',
): MensajeCajetin => (suenan ? { tipo: 'sonido', cual } : { tipo: 'seguirSinSonidos' });

/**
 * Siguiente pasa al segundo sonido y Confirmar, desde el segundo, a buscar. Si se apagaron, no hay otro que
 * oír y Confirmar sigue desde cualquiera de los dos.
 */
export function avanzarEnLosSonidos(
  estado: EstadoCajetin,
  cual: 'acierto' | 'otraVez',
  accion: 'siguiente' | 'confirmar',
): PasoCajetin {
  if (!estado.suenan) return accion === 'confirmar' ? empezarABuscar(estado) : noHayMas(estado);
  if (cual === 'acierto' && accion === 'siguiente') return presentarSonido(estado, 'otraVez');
  if (cual === 'otraVez' && accion === 'confirmar') return empezarABuscar(estado);
  return noHayMas(estado);
}
