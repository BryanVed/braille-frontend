/**
 * VERSIÓN DE PRUEBA (no es la interfaz final).
 * Comprueba que braille-core, el simulador y el adaptador Web Serial encajan en los módulos por
 * series: lectura, luego escritura y aprobación (RF-48). El diseño visual llega después de la sesión de ideación; aquí solo
 * importan la semántica y la accesibilidad.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  MODULOS,
  PROGRESO_INICIAL,
  PUNTOS,
  TABLA,
  describirEvaluacion,
  describirPresentacion,
  describirPuntos,
  escrituraHabilitada,
  esLetra,
  evaluar,
  letrasDeModulo,
  mascaraAPuntos,
  moduloAbierto,
  moduloAprobado,
  nombreConArticulo,
  pendientesDeEscribir,
  pendientesDePresentar,
  registrarAcierto,
  registrarPresentacion,
  signoPorId,
  signoPorMascara,
  signosDeSerie,
  type Mascara,
  type Modulo,
  type Progreso,
  type Serie,
  type Signo,
} from '@braille/core';
import {
  DispositivoWebSerial,
  ErrorConexionCerrada,
  ErrorIncompatible,
  SIN_ACORDE,
  SimuladorDispositivo,
  crearLectorSeisTeclas,
  puertosSerieAutorizados,
  solicitarPuertoSerie,
  webSerialDisponible,
  type AcordeEnCurso,
  type DispositivoBraille,
  type EstadoConexion,
  type LectorSeisTeclas,
  type PuertoSerie,
} from '@braille/device';
import { ListaModulos } from './ListaModulos';
import { PresentacionLetras } from './PresentacionLetras';

/**
 * Módulos que ya se pueden practicar. El 0 no tiene contenido hasta RF-44: se ofrece como «todavía
 * no disponible», no cuenta como aprobado y no bloquea el 1. Al construirlo, esta lista pasa a ser
 * `MODULOS`.
 */
const MODULOS_DISPONIBLES: readonly Modulo[] = MODULOS.filter((m) => m.tipo === 'nucleo');

/** Series del código generador, en el orden en que se enseñan. */
const SERIES: readonly { serie: Serie; rango: string }[] = [
  { serie: 1, rango: 'a–j' },
  { serie: 2, rango: 'k–t' },
  { serie: 3, rango: 'u–z' },
];

/** Lo que se anuncia al verificar el dispositivo (RF-34). Están escritos para ser escuchados. */
const MENSAJE_SIN_DISPOSITIVO =
  'No hay un dispositivo conectado. Conecta el cable USB y activa «Conectar dispositivo por USB». Si no funciona, pide ayuda a tu tutor.';
const MENSAJE_SIN_WEB_SERIAL =
  'Este navegador no permite usar el dispositivo. Abre el sitio en Chrome o Edge de escritorio, o pide ayuda a tu tutor.';
const MENSAJE_DESCONEXION =
  'Se desconectó el dispositivo. Revisa el cable y activa «Reconectar». Tu ejercicio sigue donde lo dejaste.';
const MENSAJE_ACTUALIZACION = 'El dispositivo necesita una actualización. Pide ayuda a tu tutor.';

/**
 * Al cargar la página NVDA está leyendo el título y descarta un aviso de la región en vivo que
 * llega enseguida (N-24). El aviso inicial espera a que termine esa lectura.
 */
const RETARDO_AVISO_INICIAL_MS = 1_500;

const TEXTO_ESTADO: Record<EstadoConexion, string> = {
  desconectado: 'desconectado',
  conectando: 'conectando…',
  listo: 'listo',
  moviendo: 'moviendo la celda…',
  error: 'error de conexión',
};

/**
 * La celda de lectura acepta órdenes. Mientras se mueve también: el adaptador Web Serial pone la
 * siguiente en cola, y así los botones no se deshabilitan (un botón con foco que se deshabilita
 * deja al lector de pantalla sin foco).
 */
const puedeMoverCelda = (estado: EstadoConexion) => estado === 'listo' || estado === 'moviendo';

interface GrupoDeSignos {
  titulo: string;
  signos: readonly Signo[];
}

const GRUPOS_DE_SERIES: readonly GrupoDeSignos[] = SERIES.map(({ serie, rango }) => ({
  titulo: `Serie ${serie} (${rango})`,
  signos: signosDeSerie(serie),
}));

/** Signos que se pueden levantar en la sección "Lectura", en el orden de enseñanza. */
const GRUPOS_DE_SIGNOS: readonly GrupoDeSignos[] = [
  ...GRUPOS_DE_SERIES,
  {
    titulo: 'Letras con código propio',
    signos: TABLA.filter((s) => s.categoria === 'letra-especial'),
  },
  { titulo: 'Prefijos', signos: TABLA.filter((s) => s.categoria === 'prefijo') },
  { titulo: 'Puntuación', signos: TABLA.filter((s) => s.categoria === 'puntuacion') },
];

type OrigenAcorde = 'teclado' | 'celda virtual' | 'dispositivo';

/** Lo que repite la tecla Repetir del dispositivo (RF-07). */
type Actividad = 'presentacion' | 'instruccion';

interface AcordeEscrito {
  mascara: Mascara;
  origen: OrigenAcorde;
}

const TEXTO_ORIGEN: Record<OrigenAcorde, string> = {
  teclado: 'con el teclado',
  'celda virtual': 'con la celda virtual',
  dispositivo: 'con el dispositivo',
};

/** Módulo en curso y lo avanzado en él. Vive solo en memoria: recargar la página lo reinicia. */
interface Ejercicio {
  modulo: Modulo;
  progreso: Progreso;
  /** Letra que se pide escribir. */
  objetivo: Signo;
  /** Posición, dentro del módulo, de la letra que se presenta (RF-06). */
  indicePresentacion: number;
}

/** Al entrar a un módulo se sigue en la primera letra pendiente de cada fase. */
function ejercicioDe(modulo: Modulo, progreso: Progreso): Ejercicio {
  const letras = letrasDeModulo(modulo);
  const sinPresentar = pendientesDePresentar(progreso, modulo)[0] ?? letras[0]!;
  return {
    modulo,
    progreso,
    objetivo: pendientesDeEscribir(progreso, modulo)[0] ?? letras[0]!,
    indicePresentacion: letras.indexOf(sinPresentar),
  };
}

const EJERCICIO_INICIAL = ejercicioDe(MODULOS_DISPONIBLES[0]!, PROGRESO_INICIAL);

/** La siguiente letra sin acierto, en orden y volviendo al principio; si no quedan, la que sigue. */
function siguienteObjetivo(modulo: Modulo, progreso: Progreso, actual: Signo): Signo {
  const letras = letrasDeModulo(modulo);
  const desde = letras.indexOf(actual) + 1;
  const enOrden = [...letras.slice(desde), ...letras.slice(0, desde)];
  const pendientes = pendientesDeEscribir(progreso, modulo);
  return enOrden.find((s) => pendientes.includes(s)) ?? enOrden[0]!;
}

/** "Faltan 3 letras por presentar. La primera que falta es la e." */
function describirPorPresentar({ modulo, progreso }: Ejercicio): string {
  const pendientes = pendientesDePresentar(progreso, modulo);
  const primera = nombreConArticulo(pendientes[0]!);
  if (pendientes.length === 1) return `Falta presentar ${primera}.`;
  const cuantas = `Faltan ${pendientes.length} letras por presentar.`;
  return pendientes.length === letrasDeModulo(modulo).length
    ? cuantas
    : `${cuantas} La primera que falta es ${primera}.`;
}

function describirPorEscribir({ modulo, progreso }: Ejercicio): string {
  const pendientes = pendientesDeEscribir(progreso, modulo);
  if (pendientes.length === 0) return 'Módulo aprobado: cada letra tiene al menos un acierto.';
  return pendientes.length === 1
    ? `Falta escribir ${nombreConArticulo(pendientes[0]!)}.`
    : `Faltan ${pendientes.length} letras por escribir.`;
}

/** Lo que hay que hacer ahora: qué falta por presentar o qué letra escribir. */
function describirInstruccion(ejercicio: Ejercicio): string {
  const { modulo, progreso, objetivo } = ejercicio;
  return escrituraHabilitada(progreso, modulo)
    ? `Escribe ${nombreConArticulo(objetivo)}.`
    : `Módulo ${modulo.numero}, ${modulo.nombre}. ${describirPorPresentar(ejercicio)}`;
}

const enumerar = (signos: readonly Signo[]) => signos.map(nombreConArticulo).join(' y ');

/** "Módulo 1 aprobado. Se abrió el módulo 2, Serie 2." */
function describirAprobacion(modulo: Modulo): string {
  const siguiente = MODULOS_DISPONIBLES[MODULOS_DISPONIBLES.indexOf(modulo) + 1];
  const apertura = siguiente ? ` Se abrió el módulo ${siguiente.numero}, ${siguiente.nombre}.` : '';
  return `Módulo ${modulo.numero} aprobado.${apertura}`;
}

/** "Módulo 3, Últimas letras: de la u a la zeta, más la eñe y la uve doble. Faltan 7 letras…" */
function describirEntradaAlModulo(ejercicio: Ejercicio): string {
  const { modulo, progreso } = ejercicio;
  const [serie = [], ...otros] = modulo.tipo === 'nucleo' ? modulo.bloques : [];
  const rango = `de ${nombreConArticulo(serie[0]!)} a ${nombreConArticulo(serie.at(-1)!)}`;
  const resto = otros.map((bloque) => `, más ${enumerar(bloque)}`).join('');
  const falta = escrituraHabilitada(progreso, modulo)
    ? describirInstruccion(ejercicio)
    : describirPorPresentar(ejercicio);
  return `Módulo ${modulo.numero}, ${modulo.nombre}: ${rango}${resto}. ${falta}`;
}

const mayuscula = (texto: string) => texto.charAt(0).toLocaleUpperCase('es') + texto.slice(1);
const bit = (punto: number) => 1 << (punto - 1);

function describirSigno(signo: Signo): string {
  const figura = signo.figura ? ` Figura: ${signo.figura}.` : '';
  return `${mayuscula(nombreConArticulo(signo))}: ${describirPuntos(signo.mascara)}.${figura}`;
}

type EstadoPunto = 'presionado' | 'soltado' | 'escrito' | 'vacio';

interface PropsVisor {
  /** Acorde en curso con el teclado de seis teclas de esta pantalla. */
  teclado: AcordeEnCurso;
  /** Acorde en curso con los pulsadores del dispositivo. */
  pulsadores: AcordeEnCurso;
  celdaVirtual: Mascara;
  ultimo: AcordeEscrito | null;
}

/**
 * Visor de la celda: muestra los puntos del acorde que se está escribiendo (teclado de seis
 * teclas, pulsadores del dispositivo o celda virtual) y, cuando no hay ninguno en curso, el último
 * acorde escrito desde cualquier entrada. El texto no es región live: los anuncios siguen saliendo
 * por una sola voz.
 */
function VisorCelda({ teclado, pulsadores, celdaVirtual, ultimo }: PropsVisor) {
  let escritura: { estado: AcordeEnCurso; origen: OrigenAcorde } | null = null;
  if (teclado.acorde !== 0) escritura = { estado: teclado, origen: 'teclado' };
  else if (pulsadores.acorde !== 0) escritura = { estado: pulsadores, origen: 'dispositivo' };

  function estadoDe(p: number): EstadoPunto {
    if (escritura) {
      if (escritura.estado.presionados & bit(p)) return 'presionado';
      return escritura.estado.acorde & bit(p) ? 'soltado' : 'vacio';
    }
    if (celdaVirtual !== 0) return celdaVirtual & bit(p) ? 'presionado' : 'vacio';
    return ultimo && ultimo.mascara & bit(p) ? 'escrito' : 'vacio';
  }

  let texto: string;
  if (escritura) {
    const { presionados, acorde } = escritura.estado;
    const sueltos = acorde & ~presionados;
    texto =
      `Escribiendo ${TEXTO_ORIGEN[escritura.origen]}: ${describirPuntos(acorde)}.` +
      (sueltos ? ` Ya soltaste ${describirPuntos(sueltos)}, pero sigue en el acorde.` : '');
  } else if (celdaVirtual !== 0) {
    texto = `Marcando en la celda virtual: ${describirPuntos(celdaVirtual)}.`;
  } else if (ultimo) {
    const signo = signoPorMascara(ultimo.mascara);
    texto =
      `Último acorde ${TEXTO_ORIGEN[ultimo.origen]}: ${describirPuntos(ultimo.mascara)}` +
      (signo ? `, ${nombreConArticulo(signo)}.` : ', que no corresponde a ningún signo.');
  } else {
    texto = 'Todavía no has presionado ningún punto.';
  }

  return (
    <section aria-labelledby="t-visor" className="bloque">
      <h4 id="t-visor">Visor de la celda</h4>
      <div className="celda celda-grande celda-visor" aria-hidden="true">
        {PUNTOS.map((p) => (
          <span key={p} className="punto" data-estado={estadoDe(p)}>
            <span className="numero">{p}</span>
          </span>
        ))}
      </div>
      <p className="estado-celda">{texto}</p>
    </section>
  );
}

/** "d: puntos 1, 4 y 5" o "signo de mayúscula: puntos 4 y 6". */
function etiquetaDeSigno(signo: Signo): string {
  return `${esLetra(signo) ? signo.id : signo.nombre}: ${describirPuntos(signo.mascara)}`;
}

function OpcionesDeSignos({ grupos }: { grupos: readonly GrupoDeSignos[] }) {
  return grupos.map(({ titulo, signos }) => (
    <optgroup key={titulo} label={titulo}>
      {signos.map((s) => (
        <option key={s.id} value={s.id}>
          {etiquetaDeSigno(s)}
        </option>
      ))}
    </optgroup>
  ));
}

function describirCeldaLevantada(mascara: Mascara | null): string {
  if (mascara === null) return 'Todavía no se ha levantado nada con este dispositivo.';
  if (mascara === 0) return 'Todos los puntos están abajo.';
  const signo = signoPorMascara(mascara);
  return (
    `En la celda: ${describirPuntos(mascara)}` +
    (signo ? `, ${nombreConArticulo(signo)}.` : ', que no corresponde a ningún signo.')
  );
}

interface PropsLectura {
  /** Lo que la celda tiene levantado ahora; null si todavía no se movió con este dispositivo. */
  levantada: Mascara | null;
  esFisico: boolean;
  habilitada: boolean;
  onLevantar: (signo: Signo) => void;
  onLevantarPunto: (punto: number) => void;
  onBajar: () => void;
}

/**
 * Lectura: levanta cualquier signo de la tabla o un solo punto en la celda (en los servos o en el
 * simulador), para tocarlo o para probar el montaje, y muestra lo que la celda tiene levantado
 * ahora.
 */
function SeccionLectura({
  levantada,
  esFisico,
  habilitada,
  onLevantar,
  onLevantarPunto,
  onBajar,
}: PropsLectura) {
  const [idSigno, setIdSigno] = useState(TABLA[0]!.id);
  const signo = signoPorId(idSigno)!;

  return (
    <section aria-labelledby="t-lectura" className="panel">
      <h3 id="t-lectura">Lectura</h3>
      <p className="nota">
        Elige un signo y levántalo en {esFisico ? 'los servos del dispositivo' : 'el simulador'}{' '}
        para tocarlo.
      </p>
      <div className="formulario">
        <label className="campo">
          Signo
          <select value={idSigno} onChange={(e) => setIdSigno(e.target.value)}>
            <OpcionesDeSignos grupos={GRUPOS_DE_SIGNOS} />
          </select>
        </label>
        <div className="acciones">
          <button
            type="button"
            className="principal"
            onClick={() => onLevantar(signo)}
            disabled={!habilitada}
          >
            Levantar en la celda
          </button>
          <button type="button" onClick={onBajar} disabled={!habilitada}>
            Bajar todos los puntos
          </button>
        </div>
      </div>
      <div className="bloque">
        <div className="celda celda-grande celda-lectura" aria-hidden="true">
          {PUNTOS.map((p) => (
            <span
              key={p}
              className="punto"
              data-activo={levantada !== null && (levantada & bit(p)) !== 0}
            >
              {p}
            </span>
          ))}
        </div>
        <p className="estado-celda">{describirCeldaLevantada(levantada)}</p>
      </div>
      <section aria-labelledby="t-puntos" className="bloque">
        <h4 id="t-puntos">Puntos sueltos</h4>
        <p className="nota">
          Levanta un solo punto, para reconocer su posición o revisar que cada servo sube y baja.
        </p>
        <div className="celda" role="group" aria-labelledby="t-puntos">
          {PUNTOS.map((p) => (
            <button
              key={p}
              type="button"
              className="punto"
              aria-label={`Levantar el punto ${p}`}
              onClick={() => onLevantarPunto(p)}
              disabled={!habilitada}
            >
              {p}
            </button>
          ))}
        </div>
      </section>
    </section>
  );
}

interface PropsApp {
  /**
   * El simulador solo sirve para desarrollo y pruebas (ADR-0012): el estudiante siempre usa el
   * dispositivo. Por defecto solo se permite con `pnpm dev` y en las pruebas.
   */
  permitirSimulador?: boolean;
}

export function App({ permitirSimulador = import.meta.env.DEV }: PropsApp) {
  const simulador = useMemo(() => new SimuladorDispositivo(), []);
  const [dispositivo, setDispositivo] = useState<DispositivoBraille>(simulador);
  const [estado, setEstado] = useState<EstadoConexion>('desconectado');
  const [ejercicio, setEjercicio] = useState(EJERCICIO_INICIAL);
  const [anuncio, setAnuncio] = useState('');
  const [celdaVirtual, setCeldaVirtual] = useState<Mascara>(0);
  const [celdaLevantada, setCeldaLevantada] = useState<Mascara | null>(null);
  const [teclado, setTeclado] = useState<AcordeEnCurso>(SIN_ACORDE);
  const [pulsadores, setPulsadores] = useState<AcordeEnCurso>(SIN_ACORDE);
  const [ultimoAcorde, setUltimoAcorde] = useState<AcordeEscrito | null>(null);
  /** La práctica (Lectura y Escritura) solo existe con el dispositivo listo (RF-34). */
  const [practicaDisponible, setPracticaDisponible] = useState(false);
  /** Entrada de pantalla que originó el próximo acorde; si no hay, vino del dispositivo. */
  const origenRef = useRef<OrigenAcorde | null>(null);
  /** Donde se retoma el ejercicio tras reconectar: el área de escritura o, en lectura, el botón. */
  const areaEscrituraRef = useRef<HTMLDivElement>(null);
  const presentarRef = useRef<HTMLButtonElement>(null);
  /** true mientras se reconecta tras una desconexión (RF-02); lo apaga el resultado del intento. */
  const reconectandoRef = useRef(false);
  /** Al volver la práctica tras reconectar, el foco va a donde se retoma el ejercicio. */
  const enfocarPracticaRef = useRef(false);
  const reconectarRef = useRef<HTMLButtonElement>(null);
  const practicaAnteriorRef = useRef(false);
  /** true cuando la persona ya empezó a conectar: el aviso inicial deja de tener sentido. */
  const intentoDeConexionRef = useRef(false);
  /** Lo último que hizo la persona: decide qué repite la tecla Repetir del dispositivo (RF-07). */
  const ultimaActividadRef = useRef<Actividad>('instruccion');
  const { modulo, progreso, objetivo } = ejercicio;
  const escrituraAbierta = escrituraHabilitada(progreso, modulo);
  const esFisico = dispositivo !== simulador;
  /**
   * Con la práctica en pantalla, `conectando` es un reinicio del dispositivo que se recupera solo.
   * Los botones siguen habilitados para no perder el foco: lo que se pida entonces se cancela y lo
   * explica el aviso de conexión.
   */
  const celdaHabilitada = puedeMoverCelda(estado) || estado === 'conectando';
  const usandoSimulador = !esFisico && permitirSimulador;

  /** El ejercicio al día para los eventos que llegan antes del siguiente render. */
  const ejercicioRef = useRef(EJERCICIO_INICIAL);
  const actualizarEjercicio = useCallback((cambio: Partial<Ejercicio>) => {
    ejercicioRef.current = { ...ejercicioRef.current, ...cambio };
    setEjercicio(ejercicioRef.current);
  }, []);

  /** Anuncio que todavía no ha llegado a la región live, y qué deshacer si un reinicio lo calla. */
  const anuncioPendienteRef = useRef<{ temporizador: number; alCallar?: () => void } | null>(null);
  /** Región ARIA live: el lector de pantalla lo lee con la voz que la persona ya configuró. */
  const anunciar = useCallback((texto: string, alCallar?: () => void) => {
    window.clearTimeout(anuncioPendienteRef.current?.temporizador);
    setAnuncio(''); // vaciar primero permite repetir un mensaje idéntico
    const temporizador = window.setTimeout(() => {
      anuncioPendienteRef.current = null;
      setAnuncio(texto);
    }, 60);
    anuncioPendienteRef.current = { temporizador, alCallar };
  }, []);
  const callarAnuncioPendiente = useCallback(() => {
    const pendiente = anuncioPendienteRef.current;
    if (!pendiente) return;
    anuncioPendienteRef.current = null;
    window.clearTimeout(pendiente.temporizador);
    pendiente.alCallar?.();
  }, []);

  /**
   * Anuncia que una orden a la celda falló. Si falló porque se cerró la conexión o el dispositivo se
   * reinició, no dice nada: el aviso de conexión ya lo explica y dos mensajes seguidos se pisan.
   */
  const anunciarFalloDeCelda = useCallback(
    (texto: string, error: unknown) => {
      if (error instanceof ErrorConexionCerrada) return;
      anunciar(`${texto}: ${(error as Error).message}`);
    },
    [anunciar],
  );

  /** Sube cada vez que el dispositivo deja de estar listo (reinicio o desconexión). */
  const interrupcionesRef = useRef(0);
  /**
   * Mueve la celda y, cuando quedó quieta, llama a `alQuedarQuieta`; si falla, lo anuncia. Si el
   * dispositivo se interrumpió mientras tanto, la celda ya no muestra lo pedido: no hace nada, porque
   * lo explica el aviso de conexión (RF-04). Se comprueba aquí y no solo en el adaptador porque la
   * interrupción puede llegar entre que la orden se cumple y este código sigue.
   */
  const moverCelda = useCallback(
    async (mascara: Mascara, alQuedarQuieta?: () => void, textoFallo = 'La celda no respondió') => {
      const interrupciones = interrupcionesRef.current;
      const vigente = () => interrupciones === interrupcionesRef.current;
      try {
        await (mascara === 0 ? dispositivo.limpiar() : dispositivo.mostrarCelda(mascara));
      } catch (error) {
        if (vigente()) anunciarFalloDeCelda(textoFallo, error);
        return;
      }
      if (!vigente()) return;
      setCeldaLevantada(mascara);
      alQuedarQuieta?.();
    },
    [anunciarFalloDeCelda, dispositivo],
  );

  /**
   * Módulo y fase en que se empezó a presionar el acorde de los pulsadores. Si cambian antes de
   * soltarlo (un dedo apoyado mientras se lee la última letra), ese acorde no responde a la
   * consigna actual.
   */
  const inicioAcordeRef = useRef<{ modulo: Modulo; escrituraAbierta: boolean } | null>(null);
  const pulsandoRef = useRef(false);
  const manejarPulsadores = useCallback((enCurso: AcordeEnCurso) => {
    setPulsadores(enCurso);
    const pulsando = enCurso.acorde !== 0;
    if (pulsando && !pulsandoRef.current) {
      const { modulo: actual, progreso: avance } = ejercicioRef.current;
      inicioAcordeRef.current = {
        modulo: actual,
        escrituraAbierta: escrituraHabilitada(avance, actual),
      };
    }
    pulsandoRef.current = pulsando;
  }, []);

  const manejarAcorde = useCallback(
    (mascara: Mascara) => {
      const origen = origenRef.current ?? 'dispositivo';
      origenRef.current = null;
      const inicio = origen === 'dispositivo' ? inicioAcordeRef.current : null;
      inicioAcordeRef.current = null;
      // Mientras se conecta no hay práctica en pantalla: nada se evalúa ni cuenta (RF-34).
      if (!puedeMoverCelda(dispositivo.estado)) return;
      const actual = ejercicioRef.current;
      const abierta = escrituraHabilitada(actual.progreso, actual.modulo);
      if (inicio && (inicio.modulo !== actual.modulo || inicio.escrituraAbierta !== abierta)) {
        return;
      }
      ultimaActividadRef.current = 'instruccion';
      // Con la lectura sin terminar no se evalúa ni se mueve la celda, que se puede estar tocando.
      if (!abierta) {
        anunciar(`Todavía no se puede escribir. ${describirPorPresentar(actual)}`);
        return;
      }
      setUltimoAcorde({ mascara, origen });
      const esperado = actual.objetivo;
      const evaluacion = evaluar(esperado.mascara, mascara);
      const mensaje = describirEvaluacion(evaluacion, esperado);
      if (evaluacion.tipo === 'acierto') {
        const conAcierto = registrarAcierto(actual.progreso, actual.modulo, esperado);
        const siguiente = siguienteObjetivo(actual.modulo, conAcierto, esperado);
        const seAprobo =
          !moduloAprobado(actual.progreso, actual.modulo) &&
          moduloAprobado(conAcierto, actual.modulo);
        actualizarEjercicio({ progreso: conAcierto, objetivo: siguiente });
        anunciar(
          seAprobo
            ? `${mensaje} ${describirAprobacion(actual.modulo)}`
            : `${mensaje} Ahora escribe ${nombreConArticulo(siguiente)}.`,
        );
      } else {
        anunciar(`${mensaje} Intenta de nuevo ${nombreConArticulo(esperado)}.`);
      }
      // Eco: la celda de lectura levanta lo que se escribió, para tocarlo. La retroalimentación
      // no espera a los servos (RNF-02).
      void moverCelda(mascara, undefined, 'No se pudo levantar en la celda lo que escribiste');
    },
    [actualizarEjercicio, anunciar, dispositivo, moverCelda],
  );

  const repetirInstruccion = useCallback(() => {
    ultimaActividadRef.current = 'instruccion';
    anunciar(describirInstruccion(ejercicioRef.current));
  }, [anunciar]);

  /** Se reemplaza en cada render: así la tecla Repetir presenta la letra actual, no una vieja. */
  const presentarLetraRef = useRef<() => Promise<void>>(() => Promise.resolve());

  /** Tecla Repetir del dispositivo: repite lo último, la presentación o la instrucción (RF-07). */
  const repetirUltimo = useCallback(() => {
    if (ultimaActividadRef.current === 'presentacion') void presentarLetraRef.current();
    else repetirInstruccion();
  }, [repetirInstruccion]);

  // Al entrar sin simulador se verifica el dispositivo y se anuncia el resultado. No se abre el
  // puerto sin un clic (RF-01): conectar exige un gesto de la persona.
  useEffect(() => {
    if (permitirSimulador) return;
    const temporizador = window.setTimeout(() => {
      if (intentoDeConexionRef.current) return;
      anunciar(webSerialDisponible() ? MENSAJE_SIN_DISPOSITIVO : MENSAJE_SIN_WEB_SERIAL);
    }, RETARDO_AVISO_INICIAL_MS);
    return () => window.clearTimeout(temporizador);
  }, [permitirSimulador, anunciar]);

  // Suscripción a los eventos del dispositivo activo y conexión inicial.
  useEffect(() => {
    let anterior = dispositivo.estado;
    let reiniciado = false;
    const cancelar = [
      dispositivo.onEstado((nuevo) => {
        setEstado(nuevo);
        if (!puedeMoverCelda(nuevo)) interrupcionesRef.current += 1;
        if (nuevo === 'conectando' && puedeMoverCelda(anterior)) {
          // Se reinició estando listo: el firmware bajó la celda, así que una invitación a tocarla
          // que todavía no sonó ya no vale (RF-04).
          reiniciado = true;
          callarAnuncioPendiente();
          setCeldaLevantada(0);
        } else if (nuevo === 'listo' && reiniciado) {
          reiniciado = false;
          ultimaActividadRef.current = 'instruccion';
          anunciar(`Dispositivo listo. ${describirInstruccion(ejercicioRef.current)}`);
        }
        anterior = nuevo;
        if (nuevo === 'listo') setPracticaDisponible(true);
        else if (nuevo === 'desconectado' || nuevo === 'error') setPracticaDisponible(false);
        if (nuevo === 'desconectado' && dispositivo !== simulador) anunciar(MENSAJE_DESCONEXION);
      }),
      dispositivo.onAcorde(manejarAcorde),
      dispositivo.onAcordeEnCurso(manejarPulsadores),
      dispositivo.onTecla((tecla) => {
        if (tecla === 'repeat') repetirUltimo();
      }),
    ];
    if (dispositivo.estado === 'desconectado' && (dispositivo !== simulador || permitirSimulador)) {
      dispositivo
        .conectar()
        .then((info) => {
          // Lo último narrado es la instrucción: Repetir debe repetirla (RF-07).
          ultimaActividadRef.current = 'instruccion';
          anunciar(
            `${info.firmware === 'simulador' ? 'Simulador' : 'Dispositivo'} listo. ` +
              describirInstruccion(ejercicioRef.current),
          );
          reconectandoRef.current = false;
        })
        .catch((error: Error) => {
          anunciar(
            error instanceof ErrorIncompatible
              ? MENSAJE_ACTUALIZACION
              : `No se pudo conectar: ${error.message}`,
          );
          // Si falla, el dispositivo queda en error con "Reconectar" a mano. Solo en desarrollo, y
          // en la primera conexión, se vuelve al simulador.
          if (!reconectandoRef.current && permitirSimulador) setDispositivo(simulador);
          reconectandoRef.current = false;
          enfocarPracticaRef.current = false;
        });
    }
    return () => cancelar.forEach((c) => c());
  }, [
    dispositivo,
    simulador,
    permitirSimulador,
    manejarAcorde,
    manejarPulsadores,
    repetirUltimo,
    anunciar,
    callarAnuncioPendiente,
  ]);

  // El foco no se pierde cuando la práctica aparece o desaparece: al perder el dispositivo va a
  // "Reconectar"; al volver tras reconectar, a donde se retoma el ejercicio (RF-02, RF-34).
  useEffect(() => {
    const habiaPractica = practicaAnteriorRef.current;
    practicaAnteriorRef.current = practicaDisponible;
    if (habiaPractica && !practicaDisponible) reconectarRef.current?.focus();
    if (practicaDisponible && enfocarPracticaRef.current) {
      (areaEscrituraRef.current ?? presentarRef.current)?.focus();
      enfocarPracticaRef.current = false;
    }
  }, [practicaDisponible, estado]);

  // La escritura de pantalla pasa por el mismo camino que la del dispositivo.
  const escribir = useCallback(
    (mascara: Mascara, origen: OrigenAcorde) => {
      origenRef.current = origen;
      if (dispositivo === simulador) simulador.pulsarAcorde(mascara);
      else manejarAcorde(mascara);
    },
    [dispositivo, simulador, manejarAcorde],
  );
  const escribirRef = useRef(escribir);
  useEffect(() => {
    escribirRef.current = escribir;
  }, [escribir]);
  const lectorRef = useRef<LectorSeisTeclas | null>(null);
  /** Solo se llama desde manejadores de eventos (nunca durante el render). */
  function lector(): LectorSeisTeclas {
    lectorRef.current ??= crearLectorSeisTeclas(
      (m) => escribirRef.current(m, 'teclado'),
      setTeclado,
    );
    return lectorRef.current;
  }

  /** Lo que mostraba el dispositivo anterior ya no aplica al nuevo. */
  function cambiarDispositivo(nuevo: DispositivoBraille) {
    setDispositivo(nuevo);
    setPracticaDisponible(false);
    setCeldaLevantada(null);
    setPulsadores(SIN_ACORDE);
  }

  async function usarPuerto(obtenerPuerto: () => Promise<PuertoSerie>) {
    intentoDeConexionRef.current = true;
    try {
      cambiarDispositivo(new DispositivoWebSerial(await obtenerPuerto()));
    } catch (error) {
      reconectandoRef.current = false;
      enfocarPracticaRef.current = false;
      anunciar(`No se abrió ningún puerto: ${(error as Error).message}`);
    }
  }

  async function conectarUsb() {
    await usarPuerto(solicitarPuertoSerie);
  }

  /** Tras una desconexión: si hay un solo puerto autorizado, se usa sin abrir el selector. */
  async function reconectar() {
    reconectandoRef.current = true;
    enfocarPracticaRef.current = true;
    await usarPuerto(async () => {
      const autorizados = await puertosSerieAutorizados();
      return autorizados.length === 1 ? autorizados[0]! : solicitarPuertoSerie();
    });
  }

  async function volverAlSimulador() {
    await dispositivo.desconectar();
    cambiarDispositivo(simulador);
  }

  function elegirModulo(nuevo: Modulo) {
    const actual = ejercicioRef.current;
    const posicion = MODULOS_DISPONIBLES.indexOf(nuevo);
    if (posicion === -1) {
      anunciar(`Módulo ${nuevo.numero}, ${nuevo.nombre}: todavía no está disponible.`);
      return;
    }
    if (!moduloAbierto(actual.progreso, nuevo, MODULOS_DISPONIBLES)) {
      const anterior = MODULOS_DISPONIBLES[posicion - 1]!;
      anunciar(`Módulo ${nuevo.numero} cerrado. Se abre al aprobar el módulo ${anterior.numero}.`);
      return;
    }
    ultimaActividadRef.current = 'instruccion';
    if (nuevo !== actual.modulo) {
      actualizarEjercicio(ejercicioDe(nuevo, actual.progreso));
      setCeldaVirtual(0);
    }
    anunciar(describirEntradaAlModulo(ejercicioRef.current));
  }

  /**
   * Fija la letra del módulo que se va a escribir. No anuncia nada: el cuadro combinado ya dice la
   * letra al cambiarla, y así recorrerlo con las flechas no llena la región live.
   */
  function dictarLetra(id: string) {
    ultimaActividadRef.current = 'instruccion';
    actualizarEjercicio({ objetivo: signoPorId(id)! });
  }

  /**
   * RF-06: levanta la letra y solo cuando la celda quedó quieta (ack) invita a tocarla y la cuenta
   * como presentada (RF-48). Si mientras tanto se cambió de módulo, ni se narra ni cuenta.
   */
  async function presentarLetra() {
    ultimaActividadRef.current = 'presentacion';
    const { modulo: pedido, indicePresentacion } = ejercicioRef.current;
    const letras = letrasDeModulo(pedido);
    const letra = letras[indicePresentacion]!;
    await moverCelda(letra.mascara, () => {
      const antes = ejercicioRef.current;
      if (antes.modulo !== pedido) return;
      actualizarEjercicio({ progreso: registrarPresentacion(antes.progreso, pedido, letra) });
      const ahora = ejercicioRef.current;
      const abierta = escrituraHabilitada(ahora.progreso, pedido);
      let fase = '';
      if (abierta && !escrituraHabilitada(antes.progreso, pedido)) {
        fase = ` Se abrió la escritura. ${describirInstruccion(ahora)}`;
      } else if (!abierta && indicePresentacion === letras.length - 1) {
        fase = ` ${describirPorPresentar(ahora)}`;
      }
      // Si un reinicio calla la narración antes de que suene, la letra no se presentó.
      anunciar(describirPresentacion(letra, indicePresentacion + 1, letras.length) + fase, () =>
        actualizarEjercicio({ progreso: antes.progreso }),
      );
    });
  }

  useEffect(() => {
    presentarLetraRef.current = presentarLetra;
  });

  function siguienteLetra() {
    ultimaActividadRef.current = 'presentacion';
    const { modulo: actual, indicePresentacion } = ejercicioRef.current;
    const letras = letrasDeModulo(actual);
    const siguiente = (indicePresentacion + 1) % letras.length;
    actualizarEjercicio({ indicePresentacion: siguiente });
    const posicion = `Letra ${siguiente + 1} de ${letras.length}.`;
    const bloqueNuevo =
      actual.tipo === 'nucleo' && actual.bloques.slice(1).find((b) => b[0] === letras[siguiente]);
    if (siguiente === 0) anunciar(`Volviste a la primera letra del módulo. ${posicion}`);
    else if (bloqueNuevo) {
      anunciar(
        `${posicion} Ahora vienen dos letras que no siguen la serie: ${enumerar(bloqueNuevo)}.`,
      );
    } else anunciar(posicion);
  }

  async function mostrarEnCelda() {
    ultimaActividadRef.current = 'instruccion';
    await moverCelda(objetivo.mascara, () => {
      if (ejercicioRef.current.objetivo !== objetivo) return; // ya se pide otra letra
      anunciar(`${describirSigno(objetivo)} Tócala y luego escríbela.`);
    });
  }

  async function levantarSigno(signo: Signo) {
    await moverCelda(signo.mascara, () =>
      anunciar(`${describirSigno(signo)} Ya puedes tocar la celda.`),
    );
  }

  async function levantarPunto(punto: number) {
    await moverCelda(bit(punto), () =>
      anunciar(`${mayuscula(describirPuntos(bit(punto)))}. Ya puedes tocar la celda.`),
    );
  }

  async function bajarCelda() {
    await moverCelda(0, () => anunciar('Todos los puntos están abajo.'));
  }

  function enviarCeldaVirtual() {
    if (celdaVirtual === 0) {
      anunciar('La celda está vacía: marca al menos un punto.');
      return;
    }
    escribir(celdaVirtual, 'celda virtual');
    setCeldaVirtual(0);
  }

  return (
    <main>
      <header className="cabecera">
        <div className="titulo">
          <h1>Práctica de lectoescritura Braille</h1>
          <p className="etiqueta-prueba">Versión de prueba</p>
        </div>
        <p className="nota">
          Sirve para probar el núcleo Braille y el dispositivo. Todavía faltan las entidades de la
          base de datos, el backend y el diseño final.
        </p>
      </header>

      <div role="status" aria-live="polite" aria-atomic="true" className="anuncio">
        {anuncio}
      </div>

      <section aria-labelledby="t-dispositivo" className="barra-dispositivo">
        <h2 id="t-dispositivo">Dispositivo</h2>
        <p>
          {usandoSimulador ? 'Usando el simulador' : 'Dispositivo por USB'}:{' '}
          <span className="estado-conexion" data-estado={estado}>
            {TEXTO_ESTADO[estado]}
          </span>
          .
        </p>
        {usandoSimulador && <p className="nota">Modo de desarrollo: simulador</p>}
        {esFisico ? (
          <div className="acciones">
            {(estado === 'desconectado' || estado === 'error') && (
              <button type="button" className="principal" ref={reconectarRef} onClick={reconectar}>
                Reconectar
              </button>
            )}
            {permitirSimulador && (
              <button type="button" onClick={volverAlSimulador}>
                Volver al simulador
              </button>
            )}
          </div>
        ) : webSerialDisponible() ? (
          <button type="button" onClick={conectarUsb}>
            Conectar dispositivo por USB
          </button>
        ) : (
          <p>Este navegador no permite conectar el dispositivo por USB.</p>
        )}
      </section>

      {practicaDisponible && (
        <ListaModulos
          modulos={MODULOS}
          disponibles={MODULOS_DISPONIBLES}
          progreso={progreso}
          actual={modulo}
          onElegir={elegirModulo}
        />
      )}

      {practicaDisponible && (
        <div className="zonas">
          <section aria-labelledby="t-aprender" className="zona">
            <h2 id="t-aprender" className="zona-titulo">
              Aprender: lectura
            </h2>
            <PresentacionLetras
              habilitada={celdaHabilitada}
              refPresentar={presentarRef}
              onPresentar={presentarLetra}
              onSiguiente={siguienteLetra}
            />
          </section>

          <section aria-labelledby="t-practicar" className="zona">
            <h2 id="t-practicar" className="zona-titulo">
              Practicar: escritura
            </h2>
            <section aria-labelledby="t-escritura" className="panel">
              <h3 id="t-escritura">Escritura</h3>
              {!escrituraAbierta && (
                <p className="nota">
                  La escritura se abre cuando se presentan todas las letras del módulo.{' '}
                  {describirPorPresentar(ejercicio)}
                </p>
              )}
              {escrituraAbierta && (
                <>
                  <p className="nota">{describirPorEscribir(ejercicio)}</p>

                  <section aria-labelledby="t-ejercicio">
                    <h4 id="t-ejercicio">Ejercicio</h4>
                    <div className="formulario">
                      <label className="campo">
                        Letra que se dicta
                        <select value={objetivo.id} onChange={(e) => dictarLetra(e.target.value)}>
                          <OpcionesDeSignos
                            grupos={[
                              {
                                titulo: `Módulo ${modulo.numero}, ${modulo.nombre}`,
                                signos: letrasDeModulo(modulo),
                              },
                            ]}
                          />
                        </select>
                      </label>
                    </div>
                    <p className="consigna">
                      Escribe <strong>{nombreConArticulo(objetivo)}</strong>.
                    </p>
                    <div className="acciones">
                      <button type="button" onClick={repetirInstruccion}>
                        Repetir instrucción
                      </button>
                      <button type="button" onClick={mostrarEnCelda} disabled={!celdaHabilitada}>
                        Mostrar en la celda
                      </button>
                    </div>

                    {/*
              role="application" hace que NVDA y JAWS pasen a modo foco y dejen llegar F D S J K L
              (en modo exploración esas letras son atajos de navegación). jsx-a11y lo trata como rol
              no interactivo; la excepción es deliberada y debe validarse con NVDA y JAWS reales.
            */}
                    {/* eslint-disable jsx-a11y/no-noninteractive-element-interactions, jsx-a11y/no-noninteractive-tabindex */}
                    <div
                      ref={areaEscrituraRef}
                      className="area-escritura"
                      role="application"
                      tabIndex={0}
                      aria-label="Área de escritura. Usa F, D y S para los puntos 1, 2 y 3; J, K y L para los puntos 4, 5 y 6. Suelta todas las teclas para confirmar. Espacio repite la instrucción."
                      onKeyDown={(e) => {
                        if (lector().teclaAbajo(e.code, e.repeat)) e.preventDefault();
                        else if (e.code === 'Space') {
                          e.preventDefault();
                          repetirInstruccion();
                        }
                      }}
                      onKeyUp={(e) => {
                        if (lector().teclaArriba(e.code)) e.preventDefault();
                      }}
                      onBlur={() => lector().reiniciar()}
                    >
                      Área de escritura con teclado: F D S · J K L
                    </div>
                    {/* eslint-enable jsx-a11y/no-noninteractive-element-interactions, jsx-a11y/no-noninteractive-tabindex */}
                  </section>

                  <div className="rejilla-escritura">
                    <VisorCelda
                      teclado={teclado}
                      pulsadores={pulsadores}
                      celdaVirtual={celdaVirtual}
                      ultimo={ultimoAcorde}
                    />

                    <section aria-labelledby="t-celda" className="bloque">
                      <h4 id="t-celda">Celda virtual</h4>
                      <div className="celda celda-virtual" role="group" aria-labelledby="t-celda">
                        {PUNTOS.map((p) => (
                          <button
                            key={p}
                            type="button"
                            className="punto"
                            aria-pressed={(celdaVirtual & bit(p)) !== 0}
                            onClick={() => setCeldaVirtual((c) => c ^ bit(p))}
                          >
                            {p}
                          </button>
                        ))}
                      </div>
                      <p className="estado-celda">
                        Marcados:{' '}
                        {celdaVirtual === 0 ? 'ninguno' : mascaraAPuntos(celdaVirtual).join(', ')}
                      </p>
                      <button type="button" onClick={enviarCeldaVirtual}>
                        Enviar celda
                      </button>
                    </section>
                  </div>
                </>
              )}
            </section>
          </section>

          {permitirSimulador && (
            <section aria-labelledby="t-herramientas" className="zona zona-herramientas">
              <h2 id="t-herramientas" className="zona-titulo">
                Herramientas de prueba
              </h2>
              <SeccionLectura
                levantada={celdaLevantada}
                esFisico={esFisico}
                habilitada={celdaHabilitada}
                onLevantar={levantarSigno}
                onLevantarPunto={levantarPunto}
                onBajar={bajarCelda}
              />
            </section>
          )}
        </div>
      )}
    </main>
  );
}
