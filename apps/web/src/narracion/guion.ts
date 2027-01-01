/**
 * Guion central (RF-18): lo que el sitio narra y las instrucciones escritas que lo acompañan. Los
 * nombres de botones, campos y encabezados siguen junto a su marcado. La evaluación y la
 * presentación de una letra se describen en `@braille/core`, y las fallas del dispositivo en
 * `@braille/device`: aquí se combinan.
 *
 * Los textos están escritos para ser escuchados por una persona ciega.
 */
import {
  SEGUNDOS_DE_CIERRE,
  describirPresentacion,
  describirPuntos,
  esLetra,
  escrituraHabilitada,
  letrasDeModulo,
  nombreConArticulo,
  pendientesDeEscribir,
  pendientesDePresentar,
  signoPorMascara,
  type Mascara,
  type Modulo,
  type Orientacion,
  type Progreso,
  type Punto,
  type Signo,
} from '@braille/core';
import type { AcordeEnCurso } from '@braille/device';
import type { ModoNarracion } from './preferencia';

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

// ───────────────────────── modo de narración ─────────────────────────

export const ELEGIR_NARRACION =
  'Elija cómo quiere oír las instrucciones. Hay dos opciones: usar la voz del sitio o usar su lector de pantalla';
const NARRACION_ACTIVA: Record<ModoNarracion, string> = {
  lector: 'Listo. El sitio le hablará por su lector de pantalla',
  voz: 'La voz del sitio está activa. Puede cambiarla en Ajustes cuando quiera',
};
const NO_SE_GUARDO_LA_NARRACION =
  'No se pudo guardar la elección en este navegador. La próxima vez se le preguntará de nuevo.';
/** En un solo mensaje: así ningún otro reemplaza al segundo aviso antes de que suene. */
export const narracionActiva = (modo: ModoNarracion, seGuardo: boolean) =>
  NARRACION_ACTIVA[modo] + (seGuardo ? '' : `. ${NO_SE_GUARDO_LA_NARRACION}`);
export const SIN_VOZ_EN_ESPANOL =
  'Este navegador no tiene una voz en español. Puede continuar con su lector de pantalla. Para seguir, active Usar mi lector de pantalla';
export const FALLO_LA_VOZ =
  'La voz del sitio no funcionó. Active «Usar la voz del sitio» para intentarlo otra vez, o «Usar mi lector de pantalla».';

// ───────────────────────── entrar y cerrar la sesión ─────────────────────────

/** Títulos de las pantallas: el del encabezado principal y el de la pestaña. */
export const TITULO_DE_LA_PRACTICA = 'Práctica de lectoescritura Braille';
export const TITULO_DE_LA_ENTRADA = 'Entrar';
export const PESTANA_DE_LA_PRACTICA = 'Práctica Braille · Versión de prueba';
export const PESTANA_DE_LA_ENTRADA = `Entrar · ${PESTANA_DE_LA_PRACTICA}`;

export const COMPROBANDO = 'Comprobando la sesión…';
/** Solo con la voz del sitio: el lector de pantalla ya lee el título. */
export const PANTALLA_DE_ENTRADA = 'Para entrar, escriba su correo y su contraseña.';
export const sinSaberDeLaSesion = (motivo: 'red' | 'servidor') =>
  `${motivo === 'red' ? 'El servidor no respondió.' : 'El servidor tuvo un problema.'} No se pudo comprobar si hay una sesión abierta. Puede intentar otra vez o entrar con su cuenta.`;

export const ENTRANDO = 'Entrando…';
export const entro = (nombre: string) => `Entró como ${nombre}.`;
export const haySesionDe = (nombre: string) => `Hay una sesión abierta de ${nombre}.`;
export const NO_SE_PUDO_ENTRAR = 'No se pudo entrar';
export const FALTA_EL_CORREO = 'Escriba su correo.';
export const FALTA_LA_CONTRASENA = 'Escriba su contraseña.';
export const SIN_CONEXION_AL_ENTRAR =
  'No se pudo conectar con el servidor. Revise la conexión a internet y vuelva a intentarlo.';
export const FALLO_EL_SERVIDOR =
  'El servidor tuvo un problema. Espere un momento y vuelva a intentarlo.';
/** Con la voz del sitio, que no lee el resumen: sus textos seguidos. */
export const problemaParaOir = (textos: readonly string[]) =>
  `${NO_SE_PUDO_ENTRAR}. ${textos.join(' ')}`;
/** Nunca dice la contraseña, solo si se ve. */
export const contrasenaVisible = (visible: boolean) =>
  visible ? 'La contraseña se ve en la pantalla.' : 'La contraseña está oculta.';

export const CERRANDO_LA_SESION = 'Cerrando la sesión…';
export const salio = (nombre: string) => `Se cerró la sesión de ${nombre} en este navegador.`;
export const CONFIRMAR_SALIDA =
  '¿Quiere cerrar la sesión? Si la cierra, perderá su avance en el ejercicio.';
export const CONFIRMAR_TERMINAR =
  '¿Quiere terminar la práctica? Si la termina, perderá su avance en el ejercicio.';
export const PRACTICA_TERMINADA = 'Se terminó la práctica.';
export const NO_SE_CONFIRMO_LA_SALIDA =
  'No se pudo confirmar que la sesión se cerró: puede seguir abierta en este computador. Revise la conexión y vuelva a intentarlo.';
export const FALLO_EL_SERVIDOR_AL_SALIR =
  'El servidor tuvo un problema y la sesión puede seguir abierta en este computador. Espere un momento y vuelva a intentarlo.';
/** No dice «venció»: pudo cerrarse en otra pestaña o al cambiar la contraseña. */
export const SESION_CERRADA =
  'Su sesión ya no está abierta. Puede seguir practicando. Para usar su cuenta, entre otra vez.';
/** El navegador recuperó la página y no se sabe de quién es la sesión: no se dice ningún nombre (caso 230). */
export const SESION_SIN_CONFIRMAR =
  'No se pudo comprobar su sesión. Puede seguir practicando. Para cerrar la sesión, vuelva a comprobarla.';

// ───────────────────────── orientación de los botones ─────────────────────────

export const NOTA_ORIENTACION =
  'Ajuste provisional: cuando haya cuentas, lo elegirá el tutor. El teclado y la celda virtual siempre van sin espejo.';
const ORIENTACION_ELEGIDA: Record<Orientacion, string> = {
  pizarra:
    'Listo. Los botones van en espejo, como en la pizarra: los puntos 1, 2 y 3 se marcan con los de la derecha, y los puntos 4, 5 y 6, con los de la izquierda.',
  directa:
    'Listo. Los botones van sin espejo, en el mismo orden que la celda: los puntos 1, 2 y 3 se marcan con los de la izquierda, y los puntos 4, 5 y 6, con los de la derecha.',
};
export const orientacionElegida = (orientacion: Orientacion) => ORIENTACION_ELEGIDA[orientacion];
/** Solo dice cuál rige: la explicación completa es del módulo 0 (RF-44). */
const ORIENTACION_QUE_RIGE: Record<Orientacion, string> = {
  pizarra: 'Los botones van en espejo, como en la pizarra.',
  directa: 'Los botones están en el mismo orden que la celda.',
};

// ───────────────────────── tiempo para cerrar la letra ─────────────────────────

export const enSegundos = (n: number) => (n === 1 ? '1 segundo' : `${n} segundos`);
export const NOTA_TIEMPO_DE_CIERRE = `Ajuste provisional: vuelve a ${enSegundos(SEGUNDOS_DE_CIERRE.inicial)} al recargar la página. Rige desde la siguiente letra y solo para los botones del dispositivo.`;
export const tiempoElegido = (segundos: number) =>
  `Listo. La letra se cierra ${enSegundos(segundos)} después de soltar el último botón.`;
export const notaDeLosBotones = (segundos: number) =>
  `Con los botones, marque los puntos uno por uno. La letra se cierra ${enSegundos(segundos)} después de soltar el último.`;

// ───────────────────────── el número de cada punto ─────────────────────────

export const NUMEROS = ['cero', 'uno', 'dos', 'tres', 'cuatro', 'cinco', 'seis'] as const;

/** "uno", "uno y cuatro", "uno, cuatro y cinco". */
const listar = (partes: readonly string[]) =>
  partes.length < 2
    ? partes.join('')
    : `${partes.slice(0, -1).join(', ')} y ${partes[partes.length - 1]}`;
const enPalabras = (puntos: readonly Punto[]) => puntos.map((p) => NUMEROS[p]);

/** "el punto dos", "los puntos dos y cinco". */
export const cualesPuntos = (puntos: readonly Punto[]) =>
  `${puntos.length === 1 ? 'el punto' : 'los puntos'} ${listar(enPalabras(puntos))}`;
const conArticulo = (puntos: readonly Punto[]) => listar(enPalabras(puntos).map((n) => `el ${n}`));
/** "el punto dos" o "el dos y el cinco". */
export const losPuntos = (puntos: readonly Punto[]) =>
  puntos.length === 1 ? cualesPuntos(puntos) : conArticulo(puntos);
/** "Sobra el dos.", "Sobran el dos y el tres.", o nada si no sobra ninguno. */
export const cualesSobran = (puntos: readonly Punto[]) =>
  puntos.length === 0 ? '' : `${puntos.length === 1 ? 'Sobra' : 'Sobran'} ${conArticulo(puntos)}.`;

function decirNumeros(nuevos: string, repetidos: readonly Punto[]): string {
  const frases = nuevos === '' ? [] : [nuevos];
  if (repetidos.length > 0) {
    const cuales = mayuscula(listar(enPalabras(repetidos).map((n) => `el ${n}`)));
    frases.push(`${cuales} ${repetidos.length === 1 ? 'ya está marcado' : 'ya están marcados'}`);
  }
  return frases.join('. ');
}

/** Los puntos que se acaban de marcar y los que se pulsaron otra vez, en el orden en que llegan. */
export const numerosDePuntos = (nuevos: readonly Punto[], repetidos: readonly Punto[]) =>
  decirNumeros(mayuscula(listar(enPalabras(nuevos))), repetidos);

/** Los que cortó una consigna: no se sabe cuáles se oyeron. */
export const puntosMarcados = (puntos: readonly Punto[]) =>
  `${puntos.length === 1 ? 'Punto marcado' : 'Puntos marcados'}: ${listar(enPalabras(puntos))}`;

/** Tras una espera larga, un número suelto ya no se entendería. Los repetidos se entienden solos. */
export const numerosQueEsperaron = (nuevos: readonly Punto[], repetidos: readonly Punto[]) =>
  decirNumeros(nuevos.length > 0 ? puntosMarcados(nuevos) : '', repetidos);

// ───────────────────────── qué se oye al escribir ─────────────────────────

/** En el módulo 0 apagar los números no rige en la prueba de botones (caso 335, P69). */
export const notaAlEscribir = (enElModuloCero: boolean) =>
  `Ajuste provisional: al recargar la página, los clics, los tonos y los números vuelven a quedar activados. El número se dice solo con los botones del dispositivo. ${
    enElModuloCero
      ? 'Al probar los botones del módulo 0, los números se dicen siempre.'
      : 'Si desactiva las dos casillas, no oirá nada al marcar un punto con los botones, hasta que se diga el resultado.'
  }`;
export const sinAudio = (modo: ModoNarracion) =>
  `Este navegador no puede reproducir clics ni tonos. La ${modo === 'voz' ? 'voz' : 'narración'} sigue igual.`;
/** Las dos confirmaciones son solo de la voz del sitio: el lector ya dice cómo quedó la casilla. */
export const numerosElegidos = (activados: boolean, enElModuloCero = false) => {
  if (activados) return 'Listo. Al marcar un punto se dirá su número.';
  return enElModuloCero
    ? 'Listo. Ya no se dirá el número al escribir letras. En la prueba de botones sí se dirá.'
    : 'Listo. Ya no se dirá el número de cada punto.';
};
export const sonidosElegidos = (activados: boolean) =>
  activados
    ? 'Listo. Sonarán los clics al marcar y los tonos del resultado.'
    : 'Listo. Los clics y los tonos están apagados. La voz sigue igual.';

// ───────────────────────── conexión del dispositivo ─────────────────────────

export const SIN_DISPOSITIVO =
  'No hay un dispositivo conectado. Conecte el cable USB y active «Conectar dispositivo por USB». Si no funciona, pida ayuda a su tutor.';
export const SIN_WEB_SERIAL =
  'Este navegador no permite usar el dispositivo. Abra el sitio en Chrome o Edge de escritorio, o pida ayuda a su tutor.';
export const DESCONEXION =
  'Se desconectó el dispositivo. Revise el cable y active «Reconectar». Su ejercicio sigue donde lo dejó.';
export const ACTUALIZACION = 'El dispositivo necesita una actualización. Pida ayuda a su tutor.';

/** Lo que pasó mientras el dispositivo no estaba, y que cambia lo que hay que hacer ahora. */
export interface VueltaDelDispositivo {
  esSimulador?: boolean;
  /** Había puntos marcados con los botones, y se borraron. */
  puntosBorrados?: boolean;
  /** Quedan botones presionados desde antes: se ignoran hasta soltarlos todos. */
  botonesSinSoltar?: boolean;
}

export const soloListo = (esSimulador = false) =>
  `${esSimulador ? 'Simulador' : 'Dispositivo'} listo.`;

export function dispositivoListo(
  situacion: SituacionDelEjercicio,
  { esSimulador, puntosBorrados, botonesSinSoltar }: VueltaDelDispositivo = {},
): string {
  const listo = soloListo(esSimulador);
  if (!escrituraHabilitada(situacion.progreso, situacion.modulo)) {
    return `${listo} ${instruccion(situacion)}`;
  }
  const borrados = puntosBorrados ? ' Los puntos que había marcado se borraron.' : '';
  if (botonesSinSoltar) return `${listo}${borrados} ${soltarYEscribir(situacion)}`;
  if (borrados === '') return `${listo} ${instruccion(situacion)}`;
  return `${listo}${borrados} Escriba otra vez ${nombreConArticulo(situacion.objetivo)}.`;
}
/** El módulo 0 no dice qué escribir: lo que sigue se dice aparte (caso 404). */
export const SUELTE_LOS_BOTONES = 'Suelte todos los botones.';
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
    ? `Escriba ${nombreConArticulo(objetivo)}.`
    : `Módulo ${modulo.numero}, ${modulo.nombre}. ${porPresentar(situacion)}`;
}

/** Se pide escribir con botones o teclas todavía presionados que no cuentan. */
export const soltarYEscribir = (
  { objetivo }: SituacionDelEjercicio,
  que: 'todos los botones' | 'todas las teclas' = 'todos los botones',
) => `Suelte ${que} y luego escriba ${nombreConArticulo(objetivo)}.`;

/** "Módulo 3, Últimas letras: de la u a la zeta, más la eñe y la uve doble." */
export function letrasDelModulo(modulo: Modulo): string {
  const [serie = [], ...otros] = modulo.tipo === 'nucleo' ? modulo.bloques : [];
  const rango = `de ${nombreConArticulo(serie[0]!)} a ${nombreConArticulo(serie.at(-1)!)}`;
  const resto = otros.map((bloque) => `, más ${enumerar(bloque)}`).join('');
  return `Módulo ${modulo.numero}, ${modulo.nombre}: ${rango}${resto}.`;
}

/** Las letras del módulo y lo que hay que hacer ahora. */
export function entradaAlModulo(situacion: SituacionDelEjercicio): string {
  const { modulo, progreso } = situacion;
  const falta = escrituraHabilitada(progreso, modulo)
    ? instruccion(situacion)
    : porPresentar(situacion);
  return `${letrasDelModulo(modulo)} ${falta}`;
}

export const moduloNoDisponible = ({ numero, nombre }: Modulo) =>
  `Módulo ${numero}, ${nombre}: todavía no está disponible.`;
export const moduloCerrado = (modulo: Modulo, anterior: Modulo) =>
  `Módulo ${modulo.numero} cerrado. Se abre al aprobar el módulo ${anterior.numero}.`;

/** Lo que dice la voz del sitio cuando el foco llega al módulo: `estado` es el que se ve en la lista (P62). */
export const moduloEnfocado = ({ numero }: Modulo, estado: string) => `Módulo ${numero}, ${estado}`;

/** "Módulo 1 aprobado. Se abrió el módulo 2, Serie 2." */
function aprobacion(modulo: Modulo, siguiente: Modulo | undefined): string {
  const apertura = siguiente ? ` Se abrió el módulo ${siguiente.numero}, ${siguiente.nombre}.` : '';
  return `Módulo ${modulo.numero} aprobado.${apertura}`;
}

// ───────────────────────── lectura ─────────────────────────

export const NOTA_PRESENTACION =
  'Se levanta una letra en la celda para que la reconozca al tacto por su forma. Puede presentarla cuantas veces quiera.';

/**
 * Presentación de una letra (RF-06), con lo que cambia en el módulo: `antes` y `despues` son la
 * situación sin esa letra presentada y con ella. Al abrirse la escritura dice qué orientación de los
 * botones rige (RF-13) y cómo se cierra cada letra: sin esa frase, quien no ve la pantalla no sabe que
 * debe esperar (RF-11).
 */
export function presentacion(
  letra: Signo,
  antes: SituacionDelEjercicio,
  despues: SituacionDelEjercicio,
  { orientacion, segundos }: { orientacion: Orientacion; segundos: number },
): string {
  const letras = letrasDeModulo(despues.modulo);
  const posicion = letras.indexOf(letra) + 1;
  const abierta = escrituraHabilitada(despues.progreso, despues.modulo);
  let fase = '';
  if (abierta && !escrituraHabilitada(antes.progreso, antes.modulo)) {
    const cierre = `Marque los puntos uno por uno; la letra se cierra ${enSegundos(segundos)} después de soltar.`;
    fase = ` Se abrió la escritura. ${ORIENTACION_QUE_RIGE[orientacion]} ${cierre} ${instruccion(despues)}`;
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
  if (indice === 0) return `Volvió a la primera letra del módulo. ${posicion}`;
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
export const CELDA_VIRTUAL_VACIA = 'La celda está vacía: marque al menos un punto.';
export const AREA_DE_ESCRITURA =
  'Área de escritura. Use F, D y S para los puntos 1, 2 y 3; J, K y L para los puntos 4, 5 y 6. Al escribir, suelte todas las teclas para confirmar. Espacio repite qué hacer.';

/** La consigna escrita, con la letra aparte para destacarla: «Escriba **la a**.» */
export const CONSIGNA_ESCRITA = 'Escriba';

export const acierto = (evaluacion: string, siguiente: Signo) =>
  `${evaluacion} Ahora escriba ${nombreConArticulo(siguiente)}.`;
export const aciertoQueAprueba = (
  evaluacion: string,
  modulo: Modulo,
  siguiente: Modulo | undefined,
) => `${evaluacion} ${aprobacion(modulo, siguiente)}`;

// ───────────────────────── comparar tras un error (RF-16) ─────────────────────────

const ESPERE = ' y espere a que le pida escribir';
/** Qué hay que hacer para volver a intentar, según con qué se escribió. */
const PRIMER_GESTO: Record<OrigenAcorde, { que: string; espera: string }> = {
  dispositivo: { que: 'presione cualquier botón de puntos', espera: ESPERE },
  teclado: { que: 'presione cualquier tecla de puntos', espera: ESPERE },
  // El punto queda marcado: no hay nada que esperar.
  'celda virtual': { que: 'marque un punto en la celda virtual', espera: '' },
};

/** `orientacion`: la de los botones ahora. En pizarra, la celda y los botones no coinciden. */
export function invitacionAComparar(
  letra: Signo,
  origen: OrigenAcorde,
  orientacion: Orientacion,
): string {
  const { que, espera } = PRIMER_GESTO[origen];
  const espejo =
    origen === 'dispositivo' && orientacion === 'pizarra'
      ? ' En la celda está como se lee; en los botones va en espejo.'
      : '';
  return `Esta es ${nombreConArticulo(letra)}. Toque la celda y compare.${espejo} Para intentarlo otra vez, ${que}${espera}.`;
}

export const falloLaLetraCorrecta = (letra: Signo, origen: OrigenAcorde, motivo: string) =>
  `La celda no pudo mostrar ${nombreConArticulo(letra)}: ${motivo} Para intentarlo otra vez, ${PRIMER_GESTO[origen].que}.`;

/** Se agrega a lo que se narra en lugar de la invitación: quien no la oyó no sabría cómo seguir. */
export function comoVolverAIntentar(letra: Signo, origen: OrigenAcorde): string {
  const { que, espera } = PRIMER_GESTO[origen];
  return `Para intentar otra vez ${nombreConArticulo(letra)}, ${que}${espera}.`;
}

/** `consigna`: lo que hay que hacer ahora, escribir o soltar los botones. */
export const noBajoAlReintentar = (motivo: string, consigna: string) =>
  `La celda no confirmó que bajó: ${motivo} Puede escribir igual. ${consigna}`;
/** Si la escritura del módulo sigue cerrada, no se invita a escribir. */
export const noConfirmoQueBajo = (escrituraAbierta: boolean) =>
  `La celda no confirmó que bajó.${escrituraAbierta ? ' Puede seguir escribiendo.' : ''}`;

const TEXTO_ORIGEN: Record<OrigenAcorde, string> = {
  teclado: 'con el teclado',
  'celda virtual': 'con la celda virtual',
  dispositivo: 'con el dispositivo',
};

export const SIN_PUNTOS_ESCRITOS = 'Sin puntos escritos para esta letra.';

export function acordeEnCurso({ presionados, acorde }: AcordeEnCurso, origen: OrigenAcorde) {
  const sueltos = acorde & ~presionados;
  return (
    `Escribiendo ${TEXTO_ORIGEN[origen]}: ${describirPuntos(acorde)}.` +
    (sueltos ? ` Ya soltó ${describirPuntos(sueltos)}, pero sigue en el acorde.` : '')
  );
}

export const marcadosConElDispositivo = (mascara: Mascara) =>
  `Marcados con el dispositivo: ${describirPuntos(mascara)}.`;
export const marcandoEnCeldaVirtual = (mascara: Mascara) =>
  `Marcando en la celda virtual: ${describirPuntos(mascara)}.`;
/**
 * La orientación solo se dice con los botones: el teclado y la celda virtual son siempre directos. Aquí se
 * escriben letras: cualquier otro signo se dice solo por sus puntos, como en el resultado (F7, P35).
 */
export function ultimoAcorde(mascara: Mascara, origen: OrigenAcorde, orientacion: Orientacion) {
  const signo = signoPorMascara(mascara);
  const cual = signo && esLetra(signo) ? nombreConArticulo(signo) : 'que no es ninguna letra';
  const entrada =
    origen === 'dispositivo'
      ? `Última letra ${TEXTO_ORIGEN[origen]}, en ${orientacion}`
      : `Último acorde ${TEXTO_ORIGEN[origen]}`;
  return `${entrada}: ${describirPuntos(mascara)}, ${cual}.`;
}

// ───────────────────────── celda de lectura ─────────────────────────

export const FALLO_DE_CELDA = 'La celda no respondió';
export const PUNTOS_ABAJO = 'Todos los puntos están abajo.';
export const NOTA_PUNTOS_SUELTOS =
  'Levante un solo punto, para reconocer su posición o revisar que cada servo sube y baja.';
export const notaLectura = (esFisico: boolean) =>
  `Elija un signo y levántelo en ${esFisico ? 'los servos del dispositivo' : 'el simulador'} para tocarlo.`;

const YA_PUEDE_TOCAR = 'Ya puede tocar la celda.';

/** «la ce», pero «coma»: la tabla no dice qué artículo lleva un signo que no es letra. */
const nombrar = (signo: Signo) => (esLetra(signo) ? nombreConArticulo(signo) : signo.nombre);

function describirSigno(signo: Signo): string {
  const figura = signo.figura ? ` Figura: ${signo.figura}.` : '';
  return `${mayuscula(nombrar(signo))}: ${describirPuntos(signo.mascara)}.${figura}`;
}

export const letraMostrada = (signo: Signo) =>
  `${describirSigno(signo)} Tóquela y luego escríbala.`;
export const signoLevantado = (signo: Signo) => `${describirSigno(signo)} ${YA_PUEDE_TOCAR}`;
export const puntoLevantado = (mascara: Mascara) =>
  `${mayuscula(describirPuntos(mascara))}. ${YA_PUEDE_TOCAR}`;

export function celdaLevantada(mascara: Mascara | null): string {
  if (mascara === null) return 'Todavía no se ha levantado nada con este dispositivo.';
  if (mascara === 0) return PUNTOS_ABAJO;
  const signo = signoPorMascara(mascara);
  const cual = signo ? nombrar(signo) : 'que no corresponde a ningún signo';
  return `En la celda: ${describirPuntos(mascara)}, ${cual}.`;
}
