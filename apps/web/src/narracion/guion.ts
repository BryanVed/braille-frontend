/**
 * Guion central (RF-18): lo que el sitio narra y las instrucciones escritas que lo acompañan. Los
 * nombres de botones, campos y encabezados siguen junto a su marcado. La evaluación y la
 * presentación de una letra se describen en `@braille/core`, y las fallas del dispositivo en
 * `@braille/device`: aquí se combinan.
 *
 * Los textos están escritos para ser escuchados por una persona ciega.
 */
import {
  describirPresentacion,
  describirPuntos,
  escrituraHabilitada,
  letrasDeModulo,
  nombreConArticulo,
  pendientesDeEscribir,
  pendientesDePresentar,
  signoPorMascara,
  type Mascara,
  type Modulo,
  type Progreso,
  type Signo,
} from '@braille/core';
import type { AcordeEnCurso } from '@braille/device';

/** Lo que el guion necesita saber del ejercicio en curso. */
export interface SituacionDelEjercicio {
  modulo: Modulo;
  progreso: Progreso;
  /** Letra que se pide escribir. */
  objetivo: Signo;
}

export type OrigenAcorde = 'teclado' | 'celda virtual' | 'dispositivo';

const enumerar = (signos: readonly Signo[]) => signos.map(nombreConArticulo).join(' y ');
const mayuscula = (texto: string) => texto.charAt(0).toLocaleUpperCase('es') + texto.slice(1);

// ───────────────────────── conexión del dispositivo ─────────────────────────

export const SIN_DISPOSITIVO =
  'No hay un dispositivo conectado. Conecta el cable USB y activa «Conectar dispositivo por USB». Si no funciona, pide ayuda a tu tutor.';
export const SIN_WEB_SERIAL =
  'Este navegador no permite usar el dispositivo. Abre el sitio en Chrome o Edge de escritorio, o pide ayuda a tu tutor.';
export const DESCONEXION =
  'Se desconectó el dispositivo. Revisa el cable y activa «Reconectar». Tu ejercicio sigue donde lo dejaste.';
export const ACTUALIZACION = 'El dispositivo necesita una actualización. Pide ayuda a tu tutor.';

export const dispositivoListo = (situacion: SituacionDelEjercicio, esSimulador = false) =>
  `${esSimulador ? 'Simulador' : 'Dispositivo'} listo. ${instruccion(situacion)}`;
export const noSePudoConectar = (motivo: string) => `No se pudo conectar: ${motivo}`;
export const noSeAbrioPuerto = (motivo: string) => `No se abrió ningún puerto: ${motivo}`;

// ───────────────────────── módulos ─────────────────────────

/** "Faltan 3 letras por presentar. La primera que falta es la e." */
export function porPresentar({ modulo, progreso }: SituacionDelEjercicio): string {
  const pendientes = pendientesDePresentar(progreso, modulo);
  const primera = nombreConArticulo(pendientes[0]!);
  if (pendientes.length === 1) return `Falta presentar ${primera}.`;
  const cuantas = `Faltan ${pendientes.length} letras por presentar.`;
  return pendientes.length === letrasDeModulo(modulo).length
    ? cuantas
    : `${cuantas} La primera que falta es ${primera}.`;
}

export function porEscribir({ modulo, progreso }: SituacionDelEjercicio): string {
  const pendientes = pendientesDeEscribir(progreso, modulo);
  if (pendientes.length === 0) return 'Módulo aprobado: cada letra tiene al menos un acierto.';
  return pendientes.length === 1
    ? `Falta escribir ${nombreConArticulo(pendientes[0]!)}.`
    : `Faltan ${pendientes.length} letras por escribir.`;
}

/** Lo que hay que hacer ahora: qué falta por presentar o qué letra escribir. */
export function instruccion(situacion: SituacionDelEjercicio): string {
  const { modulo, progreso, objetivo } = situacion;
  return escrituraHabilitada(progreso, modulo)
    ? `Escribe ${nombreConArticulo(objetivo)}.`
    : `Módulo ${modulo.numero}, ${modulo.nombre}. ${porPresentar(situacion)}`;
}

/** "Módulo 3, Últimas letras: de la u a la zeta, más la eñe y la uve doble. Faltan 7 letras…" */
export function entradaAlModulo(situacion: SituacionDelEjercicio): string {
  const { modulo, progreso } = situacion;
  const [serie = [], ...otros] = modulo.tipo === 'nucleo' ? modulo.bloques : [];
  const rango = `de ${nombreConArticulo(serie[0]!)} a ${nombreConArticulo(serie.at(-1)!)}`;
  const resto = otros.map((bloque) => `, más ${enumerar(bloque)}`).join('');
  const falta = escrituraHabilitada(progreso, modulo)
    ? instruccion(situacion)
    : porPresentar(situacion);
  return `Módulo ${modulo.numero}, ${modulo.nombre}: ${rango}${resto}. ${falta}`;
}

export const moduloNoDisponible = ({ numero, nombre }: Modulo) =>
  `Módulo ${numero}, ${nombre}: todavía no está disponible.`;
export const moduloCerrado = (modulo: Modulo, anterior: Modulo) =>
  `Módulo ${modulo.numero} cerrado. Se abre al aprobar el módulo ${anterior.numero}.`;

/** "Módulo 1 aprobado. Se abrió el módulo 2, Serie 2." */
function aprobacion(modulo: Modulo, siguiente: Modulo | undefined): string {
  const apertura = siguiente ? ` Se abrió el módulo ${siguiente.numero}, ${siguiente.nombre}.` : '';
  return `Módulo ${modulo.numero} aprobado.${apertura}`;
}

// ───────────────────────── lectura ─────────────────────────

export const NOTA_PRESENTACION =
  'Se levanta una letra en la celda para que la reconozcas al tacto por su forma. Puedes presentarla cuantas veces quieras.';

/**
 * Presentación de una letra (RF-06), con lo que cambia en el módulo: `antes` y `despues` son la
 * situación sin esa letra presentada y con ella.
 */
export function presentacion(
  letra: Signo,
  antes: SituacionDelEjercicio,
  despues: SituacionDelEjercicio,
): string {
  const letras = letrasDeModulo(despues.modulo);
  const posicion = letras.indexOf(letra) + 1;
  const abierta = escrituraHabilitada(despues.progreso, despues.modulo);
  let fase = '';
  if (abierta && !escrituraHabilitada(antes.progreso, antes.modulo)) {
    fase = ` Se abrió la escritura. ${instruccion(despues)}`;
  } else if (!abierta && posicion === letras.length) {
    fase = ` ${porPresentar(despues)}`;
  }
  return describirPresentacion(letra, posicion, letras.length) + fase;
}

/** "Letra 6 de 7. Ahora vienen dos letras que no siguen la serie: la eñe y la uve doble." */
export function cambioDeLetra(modulo: Modulo, letra: Signo): string {
  const letras = letrasDeModulo(modulo);
  const indice = letras.indexOf(letra);
  const posicion = `Letra ${indice + 1} de ${letras.length}.`;
  if (indice === 0) return `Volviste a la primera letra del módulo. ${posicion}`;
  const bloqueNuevo =
    modulo.tipo === 'nucleo' && modulo.bloques.slice(1).find((b) => b[0] === letra);
  return bloqueNuevo
    ? `${posicion} Ahora vienen dos letras que no siguen la serie: ${enumerar(bloqueNuevo)}.`
    : posicion;
}

// ───────────────────────── escritura ─────────────────────────

export const escrituraCerrada = (situacion: SituacionDelEjercicio) =>
  `Todavía no se puede escribir. ${porPresentar(situacion)}`;
export const NOTA_ESCRITURA_CERRADA =
  'La escritura se abre cuando se presentan todas las letras del módulo.';
export const CELDA_VIRTUAL_VACIA = 'La celda está vacía: marca al menos un punto.';
export const AREA_DE_ESCRITURA =
  'Área de escritura. Usa F, D y S para los puntos 1, 2 y 3; J, K y L para los puntos 4, 5 y 6. Suelta todas las teclas para confirmar. Espacio repite la instrucción.';

/** La consigna escrita, con la letra aparte para destacarla: «Escribe **la a**.» */
export const CONSIGNA_ESCRITA = 'Escribe';

export const acierto = (evaluacion: string, siguiente: Signo) =>
  `${evaluacion} Ahora escribe ${nombreConArticulo(siguiente)}.`;
export const aciertoQueAprueba = (
  evaluacion: string,
  modulo: Modulo,
  siguiente: Modulo | undefined,
) => `${evaluacion} ${aprobacion(modulo, siguiente)}`;
export const error = (evaluacion: string, esperado: Signo) =>
  `${evaluacion} Intenta de nuevo ${nombreConArticulo(esperado)}.`;

const TEXTO_ORIGEN: Record<OrigenAcorde, string> = {
  teclado: 'con el teclado',
  'celda virtual': 'con la celda virtual',
  dispositivo: 'con el dispositivo',
};

export const SIN_PUNTOS_ESCRITOS = 'Todavía no has presionado ningún punto.';

export function acordeEnCurso({ presionados, acorde }: AcordeEnCurso, origen: OrigenAcorde) {
  const sueltos = acorde & ~presionados;
  return (
    `Escribiendo ${TEXTO_ORIGEN[origen]}: ${describirPuntos(acorde)}.` +
    (sueltos ? ` Ya soltaste ${describirPuntos(sueltos)}, pero sigue en el acorde.` : '')
  );
}

export const marcandoEnCeldaVirtual = (mascara: Mascara) =>
  `Marcando en la celda virtual: ${describirPuntos(mascara)}.`;
export const ultimoAcorde = (mascara: Mascara, origen: OrigenAcorde) =>
  `Último acorde ${TEXTO_ORIGEN[origen]}: ${puntosYSigno(mascara)}`;

// ───────────────────────── celda de lectura ─────────────────────────

export const FALLO_DE_CELDA = 'La celda no respondió';
export const FALLO_DEL_ECO = 'No se pudo levantar en la celda lo que escribiste';
export const PUNTOS_ABAJO = 'Todos los puntos están abajo.';
export const NOTA_PUNTOS_SUELTOS =
  'Levanta un solo punto, para reconocer su posición o revisar que cada servo sube y baja.';
export const notaLectura = (esFisico: boolean) =>
  `Elige un signo y levántalo en ${esFisico ? 'los servos del dispositivo' : 'el simulador'} para tocarlo.`;

const YA_PUEDE_TOCAR = 'Ya puedes tocar la celda.';

function describirSigno(signo: Signo): string {
  const figura = signo.figura ? ` Figura: ${signo.figura}.` : '';
  return `${mayuscula(nombreConArticulo(signo))}: ${describirPuntos(signo.mascara)}.${figura}`;
}

const puntosYSigno = (mascara: Mascara) => {
  const signo = signoPorMascara(mascara);
  return (
    describirPuntos(mascara) +
    (signo ? `, ${nombreConArticulo(signo)}.` : ', que no corresponde a ningún signo.')
  );
};

export const letraMostrada = (signo: Signo) => `${describirSigno(signo)} Tócala y luego escríbela.`;
export const signoLevantado = (signo: Signo) => `${describirSigno(signo)} ${YA_PUEDE_TOCAR}`;
export const puntoLevantado = (mascara: Mascara) =>
  `${mayuscula(describirPuntos(mascara))}. ${YA_PUEDE_TOCAR}`;

export function celdaLevantada(mascara: Mascara | null): string {
  if (mascara === null) return 'Todavía no se ha levantado nada con este dispositivo.';
  if (mascara === 0) return PUNTOS_ABAJO;
  return `En la celda: ${puntosYSigno(mascara)}`;
}
