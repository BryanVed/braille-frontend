/**
 * VERSIÓN DE PRUEBA (no es la interfaz final).
 * Comprueba que braille-core, el simulador y el adaptador Web Serial encajan en los módulos por
 * series: lectura, luego escritura y aprobación (RF-48). El diseño visual llega después de la sesión de ideación; aquí solo
 * importan la semántica y la accesibilidad.
 */
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import {
  LETRA_SIN_EMPEZAR,
  MODULOS,
  ORIENTACION_INICIAL,
  PROGRESO_INICIAL,
  PUNTOS,
  SEGUNDOS_DE_CIERRE,
  TABLA,
  cambiarContexto,
  descartarLetra,
  describirEvaluacion,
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
  presionarBotones,
  puntosPulsados,
  puntosRecienMarcados,
  registrarAcierto,
  registrarPresentacion,
  reiniciarCuenta,
  signoPorId,
  signosDeSerie,
  soltarBotones,
  vencio,
  type LetraEnCurso,
  type Mascara,
  type Modulo,
  type MomentoDeEscritura,
  type Orientacion,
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
  type Interrupcion,
  type LectorSeisTeclas,
  type PuertoSerie,
} from '@braille/device';
import { ElegirNarracion } from './ElegirNarracion';
import { ElegirOrientacion } from './ElegirOrientacion';
import { ElegirSonidos } from './ElegirSonidos';
import { ElegirTiempoDeCierre } from './ElegirTiempoDeCierre';
import { ListaModulos } from './ListaModulos';
import * as guion from './narracion/guion';
import type { OrigenAcorde, SituacionDelEjercicio } from './narracion/guion';
import { Narrador, type Escrito, type OpcionesMensaje } from './narracion/narrador';
import { guardarPreferencia, leerPreferencia, type ModoNarracion } from './narracion/preferencia';
import { VozDelNavegador } from './narracion/voz';
import { PresentacionLetras } from './PresentacionLetras';
import { ESPERA_DEL_TONO_MS, Sonidos } from './sonido/sonidos';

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

/** Lo que repite la tecla Repetir del dispositivo (RF-07). */
type Actividad = 'presentacion' | 'instruccion';

/**
 * Lo que el intento guardará de una respuesta (RF-23). Todavía no se guarda ninguno: solo se
 * conserva el último, para mostrarlo.
 */
interface AcordeEscrito {
  /** Puntos marcados, ya traducidos según la orientación. */
  mascara: Mascara;
  origen: OrigenAcorde;
  /** La efectiva: con el teclado y la celda virtual, siempre directa (RF-14). */
  orientacion: Orientacion;
}

/** Módulo en curso y lo avanzado en él. Vive solo en memoria: recargar la página lo reinicia. */
interface Ejercicio extends SituacionDelEjercicio {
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

/** El módulo que se abre al aprobar este, si hay. */
const moduloSiguiente = (modulo: Modulo): Modulo | undefined =>
  MODULOS_DISPONIBLES[MODULOS_DISPONIBLES.indexOf(modulo) + 1];

/** La siguiente letra sin acierto, en orden y volviendo al principio; si no quedan, la que sigue. */
function siguienteObjetivo(modulo: Modulo, progreso: Progreso, actual: Signo): Signo {
  const letras = letrasDeModulo(modulo);
  const desde = letras.indexOf(actual) + 1;
  const enOrden = [...letras.slice(desde), ...letras.slice(0, desde)];
  const pendientes = pendientesDeEscribir(progreso, modulo);
  return enOrden.find((s) => pendientes.includes(s)) ?? enOrden[0]!;
}

const bit = (punto: number) => 1 << (punto - 1);
/** Una tecla o un punto virtual: siempre es un punto nuevo (RF-36). */
const PUNTO_NUEVO = { nuevos: 1, repetidos: 0 };

type EstadoPunto = 'presionado' | 'soltado' | 'escrito' | 'vacio';

interface PropsVisor {
  /** Acorde en curso con el teclado de seis teclas de esta pantalla. */
  teclado: AcordeEnCurso;
  /** Letra que se marca con los botones del dispositivo, ya en puntos según la orientación. */
  letra: LetraEnCurso;
  celdaVirtual: Mascara;
  ultimo: AcordeEscrito | null;
}

/**
 * Visor de la celda: muestra los puntos de lo que se está escribiendo (teclado de seis teclas, botones
 * del dispositivo o celda virtual) y, cuando no hay nada en curso, lo último que se escribió desde
 * cualquier entrada. Con los botones se dibuja todo lo marcado, también lo que ya se soltó. El texto no
 * es región live: los anuncios siguen saliendo por una sola voz.
 */
function VisorCelda({ teclado, letra, celdaVirtual, ultimo }: PropsVisor) {
  let enCurso: AcordeEnCurso | null = null;
  if (teclado.acorde !== 0) enCurso = teclado;
  else if (letra.marcados !== 0) {
    enCurso = { presionados: letra.presionados, acorde: letra.marcados };
  }

  function estadoDe(p: number): EstadoPunto {
    if (enCurso) {
      if (enCurso.presionados & bit(p)) return 'presionado';
      return enCurso.acorde & bit(p) ? 'soltado' : 'vacio';
    }
    if (celdaVirtual !== 0) return celdaVirtual & bit(p) ? 'presionado' : 'vacio';
    return ultimo && ultimo.mascara & bit(p) ? 'escrito' : 'vacio';
  }

  let texto = guion.SIN_PUNTOS_ESCRITOS;
  if (teclado.acorde !== 0) texto = guion.acordeEnCurso(teclado, 'teclado');
  else if (letra.marcados !== 0) texto = guion.marcadosConElDispositivo(letra.marcados);
  else if (celdaVirtual !== 0) texto = guion.marcandoEnCeldaVirtual(celdaVirtual);
  else if (ultimo) texto = guion.ultimoAcorde(ultimo.mascara, ultimo.origen, ultimo.orientacion);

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
      <p className="nota">{guion.notaLectura(esFisico)}</p>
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
        <p className="estado-celda">{guion.celdaLevantada(levantada)}</p>
      </div>
      <section aria-labelledby="t-puntos" className="bloque">
        <h4 id="t-puntos">Puntos sueltos</h4>
        <p className="nota">{guion.NOTA_PUNTOS_SUELTOS}</p>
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

interface OpcionesMovimiento {
  /** Por defecto, anuncia que la celda no respondió. No se llama si se cerró la conexión. */
  alFallar?: (motivo: string) => void;
  /** No envía la orden si, al llegar su turno, la persona ya pidió otra cosa. */
  omitirSiVieja?: boolean;
}

/**
 * Tras un error la celda muestra la letra correcta para compararla con la que se escribió (RF-16). La
 * comparación dura hasta que la celda baja para el nuevo intento o se pide otra letra.
 */
interface Comparacion {
  letra: Signo;
  /** Con qué se escribió: decide cómo se vuelve a intentar. */
  origen: OrigenAcorde;
  /**
   * - `invitando`: la letra sube o la invitación todavía no se oye. Un botón se ignora.
   * - `lista`: el primer botón, tecla o punto virtual empieza el nuevo intento.
   * - `bajando`: la celda baja para el nuevo intento. Un botón se ignora.
   */
  fase: 'invitando' | 'lista' | 'bajando';
  /** El nuevo intento empezó al marcar un punto virtual: ya se está escribiendo, no hay que pedirlo. */
  yaEscribe: boolean;
  /** Lo que no llegó a oírse sin que se pidiera otra cosa: se repite al cambiar de modo. */
  porDecir: string | null;
  /** Confirmación de un ajuste que se cambió antes de la invitación: sale justo antes de ella. */
  confirmacion: string | null;
  /** Celda virtual que se envió: se evalúa cuando la celda termine de bajar. */
  envio: Mascara | null;
  /** Ya se volvió a levantar tras una interrupción: no se hace dos veces, para no entrar en un ciclo. */
  restaurada: boolean;
}

interface PropsPractica {
  permitirSimulador: boolean;
  narrador: Narrador;
  sonidos: Sonidos;
  modoNarracion: ModoNarracion;
  /** `prioridad`: la de la confirmación del modo. */
  onElegirNarracion: (
    modo: ModoNarracion,
    prioridad?: OpcionesMensaje['prioridad'],
  ) => Promise<void>;
  /** true si se acaba de elegir el modo: el foco sigue en «Dispositivo», y no se pierde. */
  enfocarAlEntrar: boolean;
}

/** Conexión del dispositivo, ajustes y práctica: todo lo que viene después de elegir el modo. */
function Practica({
  permitirSimulador,
  narrador,
  sonidos,
  modoNarracion,
  onElegirNarracion,
  enfocarAlEntrar,
}: PropsPractica) {
  const simulador = useMemo(() => new SimuladorDispositivo(), []);
  const [dispositivo, setDispositivo] = useState<DispositivoBraille>(simulador);
  const [estado, setEstado] = useState<EstadoConexion>('desconectado');
  const [ejercicio, setEjercicio] = useState(EJERCICIO_INICIAL);
  const [celdaVirtual, setCeldaVirtual] = useState<Mascara>(0);
  const celdaVirtualRef = useRef(celdaVirtual);
  const actualizarCeldaVirtual = useCallback((mascara: Mascara) => {
    celdaVirtualRef.current = mascara;
    setCeldaVirtual(mascara);
  }, []);
  const [celdaLevantada, setCeldaLevantada] = useState<Mascara | null>(null);
  const [teclado, setTeclado] = useState<AcordeEnCurso>(SIN_ACORDE);
  const tecladoRef = useRef(teclado);
  /** Lo que se marca con los botones, punto por punto (RF-11). */
  const [letra, setLetra] = useState<LetraEnCurso>(LETRA_SIN_EMPEZAR);
  const [ultimoAcorde, setUltimoAcorde] = useState<AcordeEscrito | null>(null);
  /** Orientación de los botones (RF-13). */
  const [orientacion, setOrientacion] = useState<Orientacion>(ORIENTACION_INICIAL);
  /** La orientación al día para los botones que llegan antes del siguiente render. */
  const orientacionRef = useRef(orientacion);
  /** Tiempo para cerrar la letra (RF-10). */
  const [segundos, setSegundos] = useState<number>(SEGUNDOS_DE_CIERRE.inicial);
  const segundosRef = useRef(segundos);
  /** Clics y tonos (RF-36). */
  const [conSonidos, setConSonidos] = useState(true);
  /** El número de cada punto (RF-50). */
  const [conNumeros, setConNumeros] = useState(true);
  const conNumerosRef = useRef(conNumeros);
  const hayAudio = useSyncExternalStore(sonidos.suscribir, () => sonidos.disponible);
  /** La práctica (Lectura y Escritura) solo existe con el dispositivo listo (RF-34). */
  const [practicaDisponible, setPracticaDisponible] = useState(false);
  /** Donde se retoma el ejercicio tras reconectar: el área de escritura o, en lectura, el botón. */
  const areaEscrituraRef = useRef<HTMLDivElement>(null);
  const presentarRef = useRef<HTMLButtonElement>(null);
  /** true mientras se reconecta tras una desconexión (RF-02); lo apaga el resultado del intento. */
  const reconectandoRef = useRef(false);
  /** Al volver la práctica tras reconectar, el foco va a donde se retoma el ejercicio. */
  const enfocarPracticaRef = useRef(false);
  const reconectarRef = useRef<HTMLButtonElement>(null);
  const practicaAnteriorRef = useRef(false);
  const tituloDispositivoRef = useRef<HTMLHeadingElement>(null);
  /** true cuando la persona ya empezó a conectar: el aviso inicial deja de tener sentido. */
  const intentoDeConexionRef = useRef(false);
  const lectorRef = useRef<LectorSeisTeclas | null>(null);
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

  const anunciar = useCallback(
    (texto: string, opciones?: OpcionesMensaje) => narrador.narrar(texto, opciones),
    [narrador],
  );

  /** La letra que se levanta para tocarla y que todavía no se narra: se presenta o se muestra (RF-06). */
  const levantandoRef = useRef<{ pedido: number; para: 'presentar' | 'mostrar' } | null>(null);
  /** null si no se está comparando la letra correcta (RF-16). */
  const comparacionRef = useRef<Comparacion | null>(null);

  /**
   * Número de lo último que se pidió: una orden a la celda, otra letra, otro módulo o repetir. Lo
   * que se pidió antes ya no se narra (RF-18), y la invitación a tocar lo que la celda mostraba se
   * calla o se retira (RF-04). La comparación sigue y el nuevo intento queda disponible: ningún pedido
   * deja sorda la escritura (RF-16).
   */
  const pedidoRef = useRef(0);
  const nuevoPedido = useCallback(() => {
    narrador.retirarInvitacion();
    levantandoRef.current = null;
    if (comparacionRef.current) {
      Object.assign(comparacionRef.current, {
        fase: 'lista',
        yaEscribe: false,
        porDecir: null,
        confirmacion: null,
        envio: null,
      });
    }
    pedidoRef.current += 1;
    return pedidoRef.current;
  }, [narrador]);

  /**
   * Durante la comparación, lo que se narra en lugar de la invitación termina diciendo cómo volver a la
   * letra pedida. Si se cambia de letra antes de que salga, ya no es cierto y se retira.
   */
  const anunciarYComoSeguir = useCallback(
    (texto: string, opciones: OpcionesMensaje = {}) => {
      const comparacion = comparacionRef.current;
      if (!comparacion) {
        anunciar(texto, opciones);
        return;
      }
      const como = guion.comoVolverAIntentar(comparacion.letra, comparacion.origen);
      const { siNoSuena } = opciones;
      anunciar(`${texto} ${como}`, {
        ...opciones,
        sobreElObjetivo: true,
        ...(siNoSuena !== undefined && { siNoSuena: `${siNoSuena} ${como}` }),
      });
    },
    [anunciar],
  );

  /**
   * Anuncia algo que se pidió y que no mueve la celda. Si la celda baja para un nuevo intento, sigue
   * bajando: lo que se diga cuando termine espera a que esto se oiga completo.
   */
  function anunciarSinMover(texto: string) {
    if (comparacionRef.current?.fase === 'bajando') {
      anunciar(texto, { prioridad: 'conexion' });
      return;
    }
    nuevoPedido();
    anunciarYComoSeguir(texto);
  }

  /**
   * La letra al día para los eventos que llegan antes del siguiente render, y el temporizador que la
   * cierra. Manda la hora límite, con un reloj que no retrocede: el temporizador puede llegar tarde (una
   * pestaña oculta) y solo avisa. Sin nada marcado no queda ningún número por decir (RF-50).
   */
  const letraRef = useRef(letra);
  const cierreRef = useRef<number | undefined>(undefined);
  const cerrarSiVencioRef = useRef<() => void>(() => undefined);
  const actualizarLetra = useCallback(
    (nueva: LetraEnCurso) => {
      window.clearTimeout(cierreRef.current);
      letraRef.current = nueva;
      setLetra(nueva);
      if (nueva.marcados === 0) narrador.olvidarPuntos();
      if (nueva.cierraEn === null) return;
      cierreRef.current = window.setTimeout(
        () => cerrarSiVencioRef.current(),
        nueva.cierraEn - performance.now(),
      );
    },
    [narrador],
  );
  /** Otra entrada u otro pedido reemplaza lo que se marcaba con los botones. */
  const descartarMarcados = useCallback(
    () => actualizarLetra(descartarLetra(letraRef.current)),
    [actualizarLetra],
  );
  // Al salir de la página, la letra a medias no se evalúa.
  useEffect(() => {
    const olvidar = () => actualizarLetra(LETRA_SIN_EMPEZAR);
    window.addEventListener('pagehide', olvidar);
    return () => {
      window.removeEventListener('pagehide', olvidar);
      window.clearTimeout(cierreRef.current);
    };
  }, [actualizarLetra]);

  /** true mientras no se puede escribir: hasta que el dispositivo está listo y desde que se interrumpe. */
  const interrumpidoRef = useRef(true);
  /** Quedan botones presionados desde antes de que el dispositivo estuviera listo. */
  const botonesSinSoltarRef = useRef(false);
  /** Qué se perdió en la última interrupción, para decirlo cuando el dispositivo vuelva. */
  const interrupcionRef = useRef<{
    motivo: Interrupcion | null;
    puntosBorrados: boolean;
    seAviso: boolean;
  }>({ motivo: null, puntosBorrados: false, seAviso: true });

  /** Sube cada vez que el dispositivo deja de estar listo (reinicio o desconexión). */
  const interrupcionesRef = useRef(0);
  /** La última orden a la celda; termina bien aunque la orden falle. */
  const ultimaOrdenRef = useRef<Promise<unknown>>(Promise.resolve());
  /** Cuántas órdenes se han enviado: solo la última dice cómo queda la celda. */
  const enviadasRef = useRef(0);
  /**
   * Cómo está la celda según la última orden. `arriba` vale desde que se envía, porque la letra pudo
   * subir aunque la orden falle.
   */
  const celdaRef = useRef<'abajo' | 'arriba' | 'bajando' | 'sin confirmar'>('abajo');
  /** La celda no confirmó que bajó y falta decirlo. Deja de importar cuando se le ordena otra cosa. */
  const faltaAvisarRef = useRef(false);

  /**
   * Envía una orden a la celda. Si el dispositivo se interrumpió, la celda ya no muestra lo pedido: no
   * llama a nadie, porque lo explica el aviso de conexión (RF-04). Se comprueba aquí y no solo en el
   * adaptador porque la interrupción puede llegar entre que la orden se cumple y este código sigue.
   */
  const ordenarCelda = useCallback(
    async (
      mascara: Mascara,
      {
        alQuedarQuieta,
        alFallar,
        sigueVigente,
      }: {
        alQuedarQuieta?: () => void;
        alFallar: (motivo: string) => void;
        /** Si se indica, espera a la orden anterior y no envía esta si ya no hace falta. */
        sigueVigente?: () => boolean;
      },
    ) => {
      const interrupciones = interrupcionesRef.current;
      const sinInterrupcion = () => interrupciones === interrupcionesRef.current;
      const anterior = ultimaOrdenRef.current;
      let numero = 0;
      const mover = async (): Promise<boolean> => {
        if (sigueVigente) {
          await anterior;
          if (!sigueVigente() || !sinInterrupcion()) return false;
        }
        numero = enviadasRef.current += 1;
        // Mientras el dispositivo vuelve, la orden se rechaza sin enviarse: la celda no cambia.
        if (!interrumpidoRef.current) celdaRef.current = mascara === 0 ? 'bajando' : 'arriba';
        faltaAvisarRef.current = false; // lo de la orden anterior ya no importa
        await (mascara === 0 ? dispositivo.limpiar() : dispositivo.mostrarCelda(mascara));
        return true;
      };
      const quedo = (como: 'abajo' | 'sin confirmar') => {
        if (mascara === 0 && numero === enviadasRef.current) celdaRef.current = como;
      };
      const orden = mover();
      ultimaOrdenRef.current = orden.catch(() => undefined);
      try {
        if (!(await orden)) return;
      } catch (error) {
        // Si se cerró la conexión o se reinició, el aviso de conexión ya lo explica.
        if (!sinInterrupcion() || error instanceof ErrorConexionCerrada) return;
        quedo('sin confirmar');
        alFallar((error as Error).message);
        return;
      }
      if (!sinInterrupcion()) return;
      quedo('abajo');
      setCeldaLevantada(mascara);
      alQuedarQuieta?.();
    },
    [dispositivo],
  );

  /**
   * Dice que la celda no confirmó que bajó. Sale después del resultado, sin cortar nada. Si no alcanza a
   * oírse, espera el resultado siguiente, mientras siga siendo cierto.
   */
  const avisarQueNoBajo = useCallback(() => {
    if (!faltaAvisarRef.current) return;
    faltaAvisarRef.current = false;
    // Vale cómo esté la escritura ahora, no cuando falló: se pudo cambiar de módulo entretanto.
    const { progreso: avance, modulo: actual } = ejercicioRef.current;
    anunciar(guion.noConfirmoQueBajo(escrituraHabilitada(avance, actual)), {
      prioridad: 'aviso',
      sobreLaCelda: true,
      alResolver: (sono) => {
        faltaAvisarRef.current = !sono && celdaRef.current === 'sin confirmar';
      },
    });
  }, [anunciar]);

  /** Falló una bajada que nadie espera: se dice ahora o, si se está escribiendo, tras el resultado. */
  const fallarEnSilencio = useCallback(() => {
    if (celdaRef.current !== 'sin confirmar') return; // después se pidió mover la celda
    faltaAvisarRef.current = true;
    // Va a subir una letra para tocarla, o el nuevo intento la bajará: si eso se cancela, se dice luego.
    if (levantandoRef.current !== null || comparacionRef.current !== null) return;
    const escribiendo =
      letraRef.current.marcados !== 0 ||
      tecladoRef.current.acorde !== 0 ||
      celdaVirtualRef.current !== 0;
    if (!escribiendo) avisarQueNoBajo();
  }, [avisarQueNoBajo]);

  /**
   * Mueve la celda porque se pidió. No dice nada si mientras tanto se pidió otra cosa: vale lo último
   * (RF-18). Lo que se marcaba con los botones se descarta: manda lo que se pidió.
   */
  const moverCelda = useCallback(
    (
      mascara: Mascara,
      alQuedarQuieta: () => void,
      {
        alFallar = (motivo) => anunciarYComoSeguir(`${guion.FALLO_DE_CELDA}: ${motivo}`),
        omitirSiVieja = false,
      }: OpcionesMovimiento = {},
    ) => {
      descartarMarcados();
      const pedido = nuevoPedido();
      const vigente = () => pedido === pedidoRef.current;
      return ordenarCelda(mascara, {
        alQuedarQuieta: () => vigente() && alQuedarQuieta(),
        alFallar: (motivo) => {
          if (vigente()) alFallar(motivo);
          else fallarEnSilencio(); // se pidió otra cosa
        },
        ...(omitirSiVieja && { sigueVigente: vigente }),
      });
    },
    [anunciarYComoSeguir, descartarMarcados, fallarEnSilencio, nuevoPedido, ordenarCelda],
  );

  /**
   * Se empezó a escribir: baja lo que estaba arriba para tocarlo, porque podría ser la respuesta. No
   * suena nada, no detiene la escritura y ocurre una vez por cada letra que se levanta (RF-16).
   */
  const bajarAlEscribir = useCallback(() => {
    if (interrumpidoRef.current) return;
    if (celdaRef.current !== 'arriba' && levantandoRef.current === null) return;
    nuevoPedido();
    void ordenarCelda(0, { alFallar: fallarEnSilencio });
  }, [fallarEnSilencio, nuevoPedido, ordenarCelda]);

  /** Dice algo de la comparación. Al oírse, o si no llega a oírse, el nuevo intento queda disponible. */
  const anunciarComparacion = useCallback(
    (comparacion: Comparacion, texto: string, opciones: OpcionesMensaje = {}) => {
      const pedido = pedidoRef.current;
      const { confirmacion } = comparacion;
      comparacion.fase = 'invitando';
      comparacion.porDecir = null; // ya se está diciendo
      if (confirmacion !== null) {
        anunciar(confirmacion, {
          sobreElObjetivo: true,
          alResolver: (sono) => {
            if (sono) comparacion.confirmacion = null;
          },
        });
      }
      anunciar(texto, {
        ...opciones,
        // Un aviso espera a la confirmación en vez de reemplazarla.
        ...(confirmacion !== null && { prioridad: 'aviso' }),
        sobreElObjetivo: true,
        alResolver: (sono) => {
          if (pedido !== pedidoRef.current) return;
          comparacion.fase = 'lista';
          comparacion.porDecir = sono ? null : texto;
        },
      });
    },
    [anunciar],
  );

  /** Levanta la letra correcta y, cuando la celda quedó quieta, invita a compararla (RF-16). */
  const mostrarLaCorrecta = useCallback(
    (comparacion: Comparacion) => {
      const { letra, origen } = comparacion;
      const sigue = () => comparacionRef.current === comparacion;
      void moverCelda(
        letra.mascara,
        () => {
          if (!sigue()) return;
          const texto = guion.invitacionAComparar(letra, origen, orientacionRef.current);
          anunciarComparacion(comparacion, texto, { sobreLaCelda: true });
        },
        {
          alFallar: (motivo) => {
            if (!sigue()) return;
            anunciarComparacion(comparacion, guion.falloLaLetraCorrecta(letra, origen, motivo));
          },
        },
      );
      comparacion.fase = 'invitando';
    },
    [anunciarComparacion, moverCelda],
  );

  /**
   * Evalúa una respuesta completa, ya en puntos: la letra que se cerró con los botones, las teclas que
   * se soltaron o la celda virtual que se envió.
   */
  const evaluarRespuesta = useCallback(
    (mascara: Mascara, origen: OrigenAcorde, orientacionDeEscritura: Orientacion) => {
      // Mientras se conecta no hay práctica en pantalla: nada se evalúa ni cuenta (RF-34). Tampoco desde
      // que se pierde la conexión, aunque el puerto tarde en cerrarse.
      if (!puedeMoverCelda(dispositivo.estado) || interrumpidoRef.current) return;
      ultimaActividadRef.current = 'instruccion';
      nuevoPedido(); // escribir en pantalla cancela la letra que se presentaba
      actualizarCeldaVirtual(0);
      setUltimoAcorde({ mascara, origen, orientacion: orientacionDeEscritura });
      const actual = ejercicioRef.current;
      const esperado = actual.objetivo;
      const evaluacion = evaluar(esperado.mascara, mascara);
      const mensaje = describirEvaluacion(evaluacion, esperado);
      const acerto = evaluacion.tipo === 'acierto';
      // El tono suena ya; solo el texto lo espera (P17 de F6).
      const resultado: OpcionesMensaje = {
        prioridad: 'resultado',
        ...(sonidos.tono(acerto ? 'acierto' : 'otra vez') && { esperaMs: ESPERA_DEL_TONO_MS }),
      };
      if (acerto) {
        const conAcierto = registrarAcierto(actual.progreso, actual.modulo, esperado);
        const siguiente = siguienteObjetivo(actual.modulo, conAcierto, esperado);
        const seAprobo =
          !moduloAprobado(actual.progreso, actual.modulo) &&
          moduloAprobado(conAcierto, actual.modulo);
        actualizarEjercicio({ progreso: conAcierto, objetivo: siguiente });
        anunciar(
          seAprobo
            ? guion.aciertoQueAprueba(mensaje, actual.modulo, moduloSiguiente(actual.modulo))
            : guion.acierto(mensaje, siguiente),
          resultado,
        );
        // Con un acierto la celda no se mueve (ADR-0019).
        avisarQueNoBajo();
        return;
      }
      // El resultado no espera a los servos (RNF-02).
      anunciar(mensaje, resultado);
      comparacionRef.current = {
        letra: esperado,
        origen,
        fase: 'invitando',
        yaEscribe: false,
        porDecir: null,
        confirmacion: null,
        envio: null,
        restaurada: false,
      };
      mostrarLaCorrecta(comparacionRef.current);
    },
    [
      actualizarCeldaVirtual,
      actualizarEjercicio,
      anunciar,
      avisarQueNoBajo,
      dispositivo,
      mostrarLaCorrecta,
      nuevoPedido,
      sonidos,
    ],
  );

  /** Pide soltar los botones o las teclas que no cuentan; null si no hay ninguno presionado. */
  const pedirSoltar = useCallback(() => {
    const situacion = ejercicioRef.current;
    if (botonesSinSoltarRef.current || letraRef.current.ignorado) {
      return guion.soltarYEscribir(situacion);
    }
    return lectorRef.current?.sinSoltar
      ? guion.soltarYEscribir(situacion, 'todas las teclas')
      : null;
  }, []);
  /** Lo que hay que hacer para escribir ahora. */
  const consignaDeEscritura = useCallback(
    () => pedirSoltar() ?? guion.instruccion(ejercicioRef.current),
    [pedirSoltar],
  );

  /**
   * Empieza el nuevo intento: la celda baja y, cuando confirma o falla, se acepta la escritura y se dice.
   * Quien ya escribe en la celda virtual no lo necesita: entonces se evalúa lo que haya enviado.
   */
  const volverAIntentar = useCallback(
    (comparacion: Comparacion, yaEscribe = false) => {
      if (interrumpidoRef.current) return;
      const pedir = (texto: string) => anunciar(texto, { sobreElObjetivo: true });
      /** `motivo`: por qué no confirmó que bajó; null si bajó. */
      const terminar = (motivo: string | null) => {
        if (comparacionRef.current !== comparacion) {
          if (motivo !== null) fallarEnSilencio(); // ya se pide otra letra
          return;
        }
        comparacionRef.current = null;
        ultimaActividadRef.current = 'instruccion'; // «Siguiente letra» pudo cambiarla mientras bajaba
        if (comparacion.envio !== null) {
          // El resultado sale primero, y el aviso después; con un error no hace falta.
          faltaAvisarRef.current = motivo !== null;
          evaluarRespuesta(comparacion.envio, 'celda virtual', 'directa');
          const soltar = pedirSoltar();
          if (comparacionRef.current === null && soltar !== null) {
            pedir(soltar); // acertó
            avisarQueNoBajo(); // sale después: lo que se acaba de pedir lo quitó de la espera
          }
        } else if (comparacion.yaEscribe) {
          const soltar = pedirSoltar();
          if (soltar !== null) pedir(soltar);
          if (motivo !== null) fallarEnSilencio();
        } else {
          const consigna = consignaDeEscritura();
          pedir(motivo === null ? consigna : guion.noBajoAlReintentar(motivo, consigna));
        }
      };
      narrador.retirarConsigna(); // ya no hace falta decir cómo volver a intentar
      void moverCelda(0, () => terminar(null), { alFallar: terminar });
      comparacion.fase = 'bajando';
      comparacion.yaEscribe = yaEscribe;
    },
    [
      anunciar,
      avisarQueNoBajo,
      consignaDeEscritura,
      evaluarRespuesta,
      fallarEnSilencio,
      moverCelda,
      narrador,
      pedirSoltar,
    ],
  );

  /** Cierra la letra si ya se cumplió su hora límite; si el temporizador se adelantó, espera el resto. */
  const cerrarSiVencio = useCallback(() => {
    const cerrada = letraRef.current;
    if (!vencio(cerrada, performance.now())) {
      if (cerrada.cierraEn !== null) actualizarLetra(cerrada);
      return;
    }
    actualizarLetra(LETRA_SIN_EMPEZAR);
    evaluarRespuesta(cerrada.marcados, 'dispositivo', cerrada.contexto!.orientacion);
  }, [actualizarLetra, evaluarRespuesta]);
  useEffect(() => {
    cerrarSiVencioRef.current = cerrarSiVencio;
  }, [cerrarSiVencio]);

  /**
   * Un roce de los botones mientras se levanta una letra para tocarla no es un pedido: ni marca ni calla
   * la narración (RF-18). Con la voz del sitio vale hasta que termina de decirla.
   */
  const esUnRoce = useCallback(
    () => levantandoRef.current !== null || narrador.diciendoPresentacion,
    [narrador],
  );
  const momentoDeEscritura = useCallback(
    (): MomentoDeEscritura => ({
      contexto: { letra: ejercicioRef.current.objetivo, orientacion: orientacionRef.current },
      acepta: comparacionRef.current === null && !esUnRoce(),
      segundos: segundosRef.current,
    }),
    [esUnRoce],
  );

  /** La comparación que termina si ahora se presiona un botón; null si ese botón solo se ignora. */
  const comparacionQueTermina = useCallback(() => {
    const comparacion = comparacionRef.current;
    const empiezaUnGrupo = !letraRef.current.ignorado;
    return comparacion?.fase === 'lista' && empiezaUnGrupo && !esUnRoce() ? comparacion : null;
  }, [esUnRoce]);

  /** Llegó algo de los botones: devuelve false si no hay nada marcado. */
  const marcarConBotones = useCallback(
    (nueva: LetraEnCurso): boolean => {
      const antes = letraRef.current;
      actualizarLetra(nueva);
      if (nueva.marcados === 0) return false;
      const { progreso: avance, modulo: actual } = ejercicioRef.current;
      if (!escrituraHabilitada(avance, actual)) return true;
      // Desde el primer punto, Repetir relee la consigna, y las teclas apoyadas dejan de contar.
      ultimaActividadRef.current = 'instruccion';
      lectorRef.current?.descartar();
      bajarAlEscribir();
      if (conNumerosRef.current) {
        narrador.decirPuntos({
          nuevos: puntosRecienMarcados(antes, nueva),
          repetidos: puntosPulsados(antes, nueva).repetidos,
        });
      }
      return true;
    },
    [actualizarLetra, bajarAlEscribir, narrador],
  );

  const manejarPulsadores = useCallback(
    (enCurso: AcordeEnCurso) => {
      // Al terminar el acorde o al interrumpirse llega vacío: lo atienden los otros avisos.
      if (enCurso.acorde === 0) return;
      cerrarSiVencio(); // el temporizador pudo atrasarse
      const comparacion = comparacionQueTermina();
      const antes = letraRef.current;
      const nueva = presionarBotones(antes, enCurso, momentoDeEscritura());
      const { progreso: avance, modulo: actual } = ejercicioRef.current;
      // Si suena, el botón contó. Con la escritura cerrada se marca, pero al soltar se rechaza.
      if (escrituraHabilitada(avance, actual)) sonidos.clic(puntosPulsados(antes, nueva));
      marcarConBotones(nueva);
      if (comparacion) volverAIntentar(comparacion);
    },
    [
      cerrarSiVencio,
      comparacionQueTermina,
      marcarConBotones,
      momentoDeEscritura,
      sonidos,
      volverAIntentar,
    ],
  );

  /** Se soltaron todos los botones. Empieza la cuenta: la letra todavía no se evalúa. */
  const manejarAcorde = useCallback(
    (botones: Mascara) => {
      cerrarSiVencio();
      const comparacion = comparacionQueTermina(); // si se perdió el `press`
      const nueva = soltarBotones(
        letraRef.current,
        botones,
        momentoDeEscritura(),
        performance.now(),
      );
      const marco = marcarConBotones(nueva);
      if (comparacion) volverAIntentar(comparacion);
      if (!marco) return;
      const actual = ejercicioRef.current;
      if (escrituraHabilitada(actual.progreso, actual.modulo)) return;
      // Con la lectura sin terminar no se marca nada: se dice de una vez, sin esperar el cierre.
      actualizarLetra(LETRA_SIN_EMPEZAR);
      ultimaActividadRef.current = 'instruccion';
      anunciar(guion.escrituraCerrada(actual));
    },
    [
      actualizarLetra,
      anunciar,
      cerrarSiVencio,
      comparacionQueTermina,
      marcarConBotones,
      momentoDeEscritura,
      volverAIntentar,
    ],
  );

  /**
   * Relee la consigna. Lo marcado con los botones sigue, con el tiempo completo para cerrarse. Durante
   * la comparación levanta otra vez la letra correcta; si ya está en camino, o si la celda ya baja para
   * el nuevo intento, es la misma orden: suena una sola vez.
   */
  const repetirInstruccion = useCallback(() => {
    cerrarSiVencio();
    ultimaActividadRef.current = 'instruccion';
    // Todavía no se puede escribir. La consigna se dice cuando el dispositivo vuelva.
    if (interrumpidoRef.current) return;
    if (comparacionRef.current) {
      if (comparacionRef.current.fase === 'lista') mostrarLaCorrecta(comparacionRef.current);
      return;
    }
    nuevoPedido();
    actualizarLetra(reiniciarCuenta(letraRef.current, performance.now()));
    const actual = ejercicioRef.current;
    anunciar(
      escrituraHabilitada(actual.progreso, actual.modulo)
        ? consignaDeEscritura()
        : guion.instruccion(actual),
      { sobreElObjetivo: true },
    );
  }, [
    actualizarLetra,
    anunciar,
    cerrarSiVencio,
    consignaDeEscritura,
    mostrarLaCorrecta,
    nuevoPedido,
  ]);

  /** Se pide otra letra o con otra orientación. Lo marcado puede quedar en pausa, pero ya no se dice. */
  function dejarLetra() {
    narrador.olvidarPuntos();
    actualizarLetra(cambiarContexto(letraRef.current));
  }

  /** Rige de inmediato. Como todo pedido, deja sin efecto lo que se pidió antes (RF-18). */
  function elegirOrientacion(nueva: Orientacion) {
    if (nueva !== orientacionRef.current) dejarLetra();
    orientacionRef.current = nueva;
    setOrientacion(nueva);
    anunciarSinMover(guion.orientacionElegida(nueva));
  }

  /**
   * Rige desde la siguiente letra: la que está a medias termina con el tiempo que tenía. Con el lector de
   * pantalla no se anuncia nada: la lista ya dice cada valor al recorrerla.
   */
  function elegirSegundos(nuevos: number) {
    segundosRef.current = nuevos;
    setSegundos(nuevos);
    if (!narrador.usaVoz) return;
    anunciarSinMover(guion.tiempoElegido(nuevos));
  }

  /**
   * Confirma un ajuste que no cambia lo que se pide. Si la invitación a comparar todavía no se oye, no se
   * la salta: sale después de la confirmación.
   */
  function confirmarAjuste(texto: string) {
    const comparacion = comparacionRef.current;
    if (comparacion?.fase !== 'invitando') {
      anunciarSinMover(texto);
      return;
    }
    comparacion.confirmacion = texto;
    narrador.retirarConsigna(); // si la invitación ya esperaba, sale otra vez con la confirmación
    if (comparacion.porDecir === null) return; // la letra todavía sube
    anunciarComparacion(comparacion, comparacion.porDecir, { sobreLaCelda: true });
  }

  /** Las dos casillas rigen de inmediato. Con el lector no se anuncia nada: ya dice cómo quedaron. */
  function elegirNumeros(activados: boolean) {
    conNumerosRef.current = activados;
    setConNumeros(activados);
    if (!activados) narrador.olvidarPuntos();
    if (narrador.usaVoz) confirmarAjuste(guion.numerosElegidos(activados));
  }

  function elegirSonidos(activados: boolean) {
    if (sonidos.disponible) {
      sonidos.activar(activados);
      setConSonidos(activados);
    }
    if (!narrador.usaVoz) return;
    confirmarAjuste(
      sonidos.disponible ? guion.sonidosElegidos(activados) : guion.sinAudio(modoNarracion),
    );
  }

  /** Lo que cambiar de modo calló de la comparación se dice una vez, por el modo nuevo (RF-16). */
  async function elegirNarracion(modo: ModoNarracion) {
    // Lo que se diga cuando la celda termine de bajar, aunque sea un resultado, espera a la confirmación.
    const bajando = comparacionRef.current?.fase === 'bajando';
    await onElegirNarracion(modo, bajando ? 'conexion' : 'resultado');
    const comparacion = comparacionRef.current;
    // Con el lector no se confirma: ya dice cómo quedó cada control.
    if (comparacion && modo === 'lector') comparacion.confirmacion = null;
    if (!comparacion?.porDecir) return;
    anunciarComparacion(comparacion, comparacion.porDecir, { sobreLaCelda: true });
  }

  /** Se reemplaza en cada render: así la tecla Repetir presenta la letra actual, no una vieja. */
  const presentarLetraRef = useRef<() => Promise<void>>(() => Promise.resolve());

  /** Tecla Repetir del dispositivo: repite lo último, la presentación o la instrucción (RF-07). */
  const repetirUltimo = useCallback(() => {
    if (interrumpidoRef.current) return; // lo explica el aviso de conexión
    // Mientras la celda baja para un nuevo intento, es la misma espera, aunque se cambiara de letra.
    if (comparacionRef.current?.fase === 'bajando') return;
    if (ultimaActividadRef.current === 'presentacion') void presentarLetraRef.current();
    else repetirInstruccion();
  }, [repetirInstruccion]);

  // Al entrar sin simulador se verifica el dispositivo y se anuncia el resultado. No se abre el
  // puerto sin un clic (RF-01): conectar exige un gesto de la persona.
  useEffect(() => {
    if (permitirSimulador) return;
    const temporizador = window.setTimeout(() => {
      if (intentoDeConexionRef.current) return;
      anunciar(webSerialDisponible() ? guion.SIN_DISPOSITIVO : guion.SIN_WEB_SERIAL);
    }, RETARDO_AVISO_INICIAL_MS);
    return () => window.clearTimeout(temporizador);
  }, [permitirSimulador, anunciar]);

  /** El dispositivo volvió: qué se perdió y qué hay que hacer ahora. */
  const anunciarListo = useCallback(
    (esSimulador = false) => {
      const interrupcion = interrupcionRef.current;
      // Lo último narrado es la instrucción: Repetir debe repetirla (RF-07).
      ultimaActividadRef.current = 'instruccion';
      const comparacion = comparacionRef.current;
      if (comparacion) {
        comparacion.restaurada = true;
        // La invitación llega cuando la celda confirma: no debe cortar este aviso.
        anunciar(guion.soloListo(esSimulador), {
          prioridad: 'conexion',
          alResolver: () => (interrupcion.seAviso = true),
        });
        mostrarLaCorrecta(comparacion);
        return;
      }
      anunciar(
        guion.dispositivoListo(ejercicioRef.current, {
          esSimulador,
          puntosBorrados: interrupcion.puntosBorrados,
          botonesSinSoltar: botonesSinSoltarRef.current,
        }),
        // Cuenta como dicho cuando sale, no cuando se pide: otra interrupción puede callarlo antes. Si lo
        // calla la persona al pedir otra cosa, ya no hace falta.
        { alResolver: () => (interrupcion.seAviso = true) },
      );
    },
    [anunciar, mostrarLaCorrecta],
  );

  /**
   * El dispositivo se interrumpió. Se atiende aquí, y no al cambiar el estado, porque el puerto puede
   * tardar en cerrarse y la letra a medias se cerraría sola entretanto.
   */
  const manejarInterrupcion = useCallback(
    (motivo: Interrupcion) => {
      const { progreso: avance, modulo: actual } = ejercicioRef.current;
      const seBorran = letraRef.current.marcados !== 0 && escrituraHabilitada(avance, actual);
      const anterior = interrupcionRef.current;
      interrupcionRef.current = {
        motivo,
        // Si se interrumpe otra vez antes de avisar, lo de la primera sigue sin decirse.
        puntosBorrados: seBorran || (!anterior.seAviso && anterior.puntosBorrados),
        seAviso: false,
      };
      interrupcionesRef.current += 1;
      interrumpidoRef.current = true;
      actualizarLetra(LETRA_SIN_EMPEZAR);
      // Una tecla que se suelte con el área ya fuera de la pantalla quedaría como presionada.
      lectorRef.current?.reiniciar();
      narrador.callar();
      const comparacion = comparacionRef.current;
      if (comparacion?.restaurada || comparacion?.fase === 'bajando') comparacionRef.current = null;
      // La invitación que se calló ya no vale: al volver se levanta otra vez la letra.
      else if (comparacion) Object.assign(comparacion, { porDecir: null, confirmacion: null });
      faltaAvisarRef.current = false;
      // Al reiniciarse, la placa baja la celda. Si solo se perdió la conexión, lo que estaba arriba, o no
      // terminó de bajar, puede seguir arriba.
      if (motivo === 'reinicio') celdaRef.current = 'abajo';
      else if (celdaRef.current !== 'abajo') celdaRef.current = 'arriba';
    },
    [actualizarLetra, narrador],
  );

  /**
   * Botones presionados desde antes de estar listo. Si se sabe cuando el aviso ya salió, se agrega lo que
   * falta; con la voz del sitio se dice completo, porque lo nuevo corta lo que suena.
   */
  const manejarBotonesSinSoltar = useCallback(
    (sinSoltar: boolean) => {
      botonesSinSoltarRef.current = sinSoltar;
      const { progreso: avance, modulo: actual } = ejercicioRef.current;
      if (!sinSoltar || interrumpidoRef.current || !escrituraHabilitada(avance, actual)) return;
      if (comparacionRef.current) return; // todavía no se pide escribir
      if (narrador.usaVoz || !interrupcionRef.current.seAviso) anunciarListo();
      else anunciar(guion.soltarYEscribir(ejercicioRef.current), { sobreElObjetivo: true });
    },
    [anunciar, anunciarListo, narrador],
  );

  // Suscripción a los eventos del dispositivo activo y conexión inicial.
  useEffect(() => {
    let anterior = dispositivo.estado;
    let reiniciado = false;
    const cancelar = [
      dispositivo.onEstado((nuevo) => {
        setEstado(nuevo);
        if (nuevo === 'listo') interrumpidoRef.current = false;
        if (nuevo === 'conectando' && puedeMoverCelda(anterior)) {
          // Se reinició estando listo: el firmware bajó la celda y la orden en curso se perdió. Nada
          // de lo anterior vale, y menos una invitación a tocarla (RF-04).
          reiniciado = true;
          setCeldaLevantada(0);
        } else if (nuevo === 'listo' && reiniciado) {
          reiniciado = false;
          anunciarListo();
        }
        anterior = nuevo;
        if (nuevo === 'listo') setPracticaDisponible(true);
        else if (nuevo === 'desconectado' || nuevo === 'error') setPracticaDisponible(false);
        if (nuevo === 'desconectado' && interrupcionRef.current.motivo === 'desconexion') {
          anunciar(guion.DESCONEXION, { prioridad: 'conexion' });
        }
      }),
      dispositivo.onAcorde(manejarAcorde),
      dispositivo.onAcordeEnCurso(manejarPulsadores),
      dispositivo.onInterrupcion(manejarInterrupcion),
      dispositivo.onBotonesSinSoltar(manejarBotonesSinSoltar),
      dispositivo.onTecla((tecla) => {
        if (tecla === 'repeat') repetirUltimo();
      }),
    ];
    if (dispositivo.estado === 'desconectado' && (dispositivo !== simulador || permitirSimulador)) {
      dispositivo
        .conectar()
        .then((info) => {
          anunciarListo(info.firmware === 'simulador');
          reconectandoRef.current = false;
        })
        .catch((error: Error) => {
          anunciar(
            error instanceof ErrorIncompatible
              ? guion.ACTUALIZACION
              : guion.noSePudoConectar(error.message),
          );
          // Si falla, el dispositivo queda en error con "Reconectar" a mano. Solo en desarrollo, y
          // en la primera conexión, se vuelve al simulador.
          if (!reconectandoRef.current && permitirSimulador) {
            interrumpidoRef.current = !puedeMoverCelda(simulador.estado);
            setDispositivo(simulador);
          }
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
    manejarInterrupcion,
    manejarBotonesSinSoltar,
    repetirUltimo,
    anunciar,
    anunciarListo,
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

  // Al elegir el modo desaparece la pregunta, que tenía el foco: pasa a lo que sigue.
  useEffect(() => {
    if (enfocarAlEntrar) tituloDispositivoRef.current?.focus();
  }, [enfocarAlEntrar]);

  /** Lo que se escribe en pantalla es una respuesta completa y siempre directa (RF-14). */
  const escribir = useCallback(
    (mascara: Mascara, origen: OrigenAcorde) => {
      descartarMarcados();
      // Si después de empezar a escribir se levantó otra letra, baja ahora.
      bajarAlEscribir();
      evaluarRespuesta(mascara, origen, 'directa');
    },
    [bajarAlEscribir, descartarMarcados, evaluarRespuesta],
  );
  /** Cambiaron las teclas de puntos presionadas; `esNueva`: se presionó otra. Durante la comparación no escribe: empieza el nuevo intento. */
  const alPresionarTecla = useCallback(
    (esNueva: boolean) => {
      cerrarSiVencio();
      descartarMarcados();
      const comparacion = comparacionRef.current;
      if (!comparacion) {
        if (esNueva && !interrumpidoRef.current) sonidos.clic(PUNTO_NUEVO);
        bajarAlEscribir();
        return;
      }
      lectorRef.current?.descartar();
      if (comparacion.fase === 'lista') volverAIntentar(comparacion);
    },
    [bajarAlEscribir, cerrarSiVencio, descartarMarcados, sonidos, volverAIntentar],
  );
  const escribirRef = useRef(escribir);
  const alPresionarTeclaRef = useRef(alPresionarTecla);
  useEffect(() => {
    escribirRef.current = escribir;
    alPresionarTeclaRef.current = alPresionarTecla;
  }, [alPresionarTecla, escribir]);
  /** Solo se llama desde manejadores de eventos (nunca durante el render). */
  function lector(): LectorSeisTeclas {
    lectorRef.current ??= crearLectorSeisTeclas(
      (m) => escribirRef.current(m, 'teclado'),
      (enCurso) => {
        const esNueva = (enCurso.presionados & ~tecladoRef.current.presionados) !== 0;
        tecladoRef.current = enCurso;
        setTeclado(enCurso);
        if (enCurso.acorde !== 0) alPresionarTeclaRef.current(esNueva);
      },
    );
    return lectorRef.current;
  }

  /** Lo que mostraba el dispositivo anterior ya no aplica al nuevo. */
  function cambiarDispositivo(nuevo: DispositivoBraille) {
    nuevoPedido();
    interrupcionesRef.current += 1;
    setDispositivo(nuevo);
    setPracticaDisponible(false);
    setCeldaLevantada(null);
    actualizarLetra(LETRA_SIN_EMPEZAR);
    interrumpidoRef.current = !puedeMoverCelda(nuevo.estado);
    interrupcionRef.current.motivo = null; // la desconexión anterior ya se avisó
    botonesSinSoltarRef.current = false;
  }

  async function usarPuerto(obtenerPuerto: () => Promise<PuertoSerie>) {
    intentoDeConexionRef.current = true;
    narrador.callar(); // el aviso de conectar ya se atendió
    try {
      cambiarDispositivo(new DispositivoWebSerial(await obtenerPuerto()));
    } catch (error) {
      reconectandoRef.current = false;
      enfocarPracticaRef.current = false;
      anunciar(guion.noSeAbrioPuerto((error as Error).message));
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
      anunciarSinMover(guion.moduloNoDisponible(nuevo));
      return;
    }
    if (!moduloAbierto(actual.progreso, nuevo, MODULOS_DISPONIBLES)) {
      const anterior = MODULOS_DISPONIBLES[posicion - 1]!;
      anunciarSinMover(guion.moduloCerrado(nuevo, anterior));
      return;
    }
    ultimaActividadRef.current = 'instruccion';
    if (nuevo === actual.modulo && comparacionRef.current) {
      anunciarSinMover(guion.letrasDelModulo(nuevo)); // la comparación sigue: todavía no se escribe
      return;
    }
    nuevoPedido();
    comparacionRef.current = null;
    if (nuevo !== actual.modulo) {
      descartarMarcados();
      actualizarEjercicio(ejercicioDe(nuevo, actual.progreso));
      actualizarCeldaVirtual(0);
    }
    anunciar(guion.entradaAlModulo(ejercicioRef.current));
  }

  /**
   * Fija la letra del módulo que se va a escribir. Con la voz del sitio dice la nueva instrucción,
   * que es lo último que se pidió (RF-18). Con el lector de pantalla no anuncia nada: el cuadro
   * combinado ya dice la letra al cambiarla, y así recorrerlo con las flechas no llena la región live.
   */
  function dictarLetra(id: string) {
    comparacionRef.current = null;
    dejarLetra();
    actualizarEjercicio({ objetivo: signoPorId(id)! });
    if (narrador.usaVoz) {
      repetirInstruccion();
      return;
    }
    ultimaActividadRef.current = 'instruccion';
    narrador.retirarConsigna();
  }

  /**
   * Levanta una letra para tocarla. Hasta que `narrar` la dice, o falla, los botones se ignoran. `narrar`
   * recibe `terminar`, que los vuelve a aceptar.
   */
  async function levantarParaTocar(
    letra: Signo,
    para: 'presentar' | 'mostrar',
    narrar: (terminar: () => void) => void,
    opciones?: OpcionesMovimiento,
  ) {
    let porSonar = false;
    const movimiento = moverCelda(
      letra.mascara,
      () => {
        porSonar = true;
        narrar(terminar);
      },
      opciones,
    );
    const pedido = pedidoRef.current;
    levantandoRef.current = { pedido, para };
    const terminar = () => {
      if (levantandoRef.current?.pedido === pedido) levantandoRef.current = null;
    };
    await movimiento;
    if (!porSonar) terminar();
  }

  /**
   * RF-06: levanta la letra y solo cuando la celda quedó quieta (ack) invita a tocarla. Cuenta como
   * presentada (RF-48) cuando la narración llega a sonar. Pedirla otra vez antes de eso es la misma
   * orden: suena una sola vez (RF-18).
   */
  async function presentarLetra() {
    ultimaActividadRef.current = 'presentacion';
    if (levantandoRef.current?.para === 'presentar') return;
    const { modulo: actual, indicePresentacion } = ejercicioRef.current;
    const letra = letrasDeModulo(actual)[indicePresentacion]!;
    const narrar = (terminar: () => void) => {
      const antes = ejercicioRef.current;
      const progreso = registrarPresentacion(antes.progreso, antes.modulo, letra);
      const botones = { orientacion: orientacionRef.current, segundos: segundosRef.current };
      anunciarYComoSeguir(guion.presentacion(letra, antes, { ...antes, progreso }, botones), {
        sobreLaCelda: true,
        esPresentacion: true,
        // Sin sonar no cuenta: no puede quedar escrito que se abrió la escritura.
        siNoSuena: guion.presentacion(letra, antes, antes, botones),
        alResolver: (sono) => {
          terminar();
          if (sono) actualizarEjercicio({ progreso });
        },
      });
    };
    await levantarParaTocar(letra, 'presentar', narrar, { omitirSiVieja: true });
  }

  useEffect(() => {
    presentarLetraRef.current = presentarLetra;
  });

  function siguienteLetra() {
    ultimaActividadRef.current = 'presentacion';
    descartarMarcados();
    const { modulo: actual, indicePresentacion } = ejercicioRef.current;
    const letras = letrasDeModulo(actual);
    const siguiente = (indicePresentacion + 1) % letras.length;
    actualizarEjercicio({ indicePresentacion: siguiente });
    anunciarSinMover(guion.cambioDeLetra(actual, letras[siguiente]!));
  }

  /** Durante la comparación es la misma letra: la levanta otra vez e invita a compararla. */
  async function mostrarEnCelda() {
    ultimaActividadRef.current = 'instruccion';
    const comparacion = comparacionRef.current;
    if (comparacion) {
      if (comparacion.fase !== 'invitando' && !interrumpidoRef.current) {
        mostrarLaCorrecta(comparacion);
      }
      return;
    }
    await levantarParaTocar(objetivo, 'mostrar', (terminar) => {
      if (ejercicioRef.current.objetivo !== objetivo) {
        terminar(); // ya se pide otra letra
        return;
      }
      anunciar(guion.letraMostrada(objetivo), {
        sobreLaCelda: true,
        sobreElObjetivo: true,
        esPresentacion: true,
        alResolver: terminar,
      });
    });
  }

  async function levantarSigno(signo: Signo) {
    await moverCelda(signo.mascara, () =>
      anunciar(guion.signoLevantado(signo), { sobreLaCelda: true }),
    );
  }

  async function levantarPunto(punto: number) {
    await moverCelda(bit(punto), () =>
      anunciar(guion.puntoLevantado(bit(punto)), { sobreLaCelda: true }),
    );
  }

  async function bajarCelda() {
    await moverCelda(0, () => anunciar(guion.PUNTOS_ABAJO, { sobreLaCelda: true }));
  }

  /** Marcar un punto es empezar a escribir. En la comparación queda marcado, a diferencia de un botón. */
  function alternarPunto(punto: number) {
    const nueva = celdaVirtualRef.current ^ bit(punto);
    const seMarca = nueva > celdaVirtualRef.current;
    actualizarCeldaVirtual(nueva);
    if (!seMarca) return;
    sonidos.clic(PUNTO_NUEVO);
    const comparacion = comparacionRef.current;
    if (!comparacion) bajarAlEscribir();
    else if (comparacion.fase === 'lista') volverAIntentar(comparacion, true);
  }

  function enviarCeldaVirtual() {
    const enviada = celdaVirtualRef.current;
    const anterior = comparacionRef.current;
    cerrarSiVencio(); // el temporizador pudo atrasarse
    const comparacion = comparacionRef.current;
    if (enviada === 0) {
      if (comparacion) anunciarSinMover(guion.CELDA_VIRTUAL_VACIA);
      else anunciar(guion.CELDA_VIRTUAL_VACIA); // no detiene una letra que se esté presentando
      return;
    }
    if (comparacion && !interrumpidoRef.current) {
      if (comparacion !== anterior) return; // era para la letra que se acaba de cerrar con un error
      if (comparacion.fase !== 'bajando') volverAIntentar(comparacion);
      comparacion.envio = enviada;
      return;
    }
    escribir(enviada, 'celda virtual');
    actualizarCeldaVirtual(0); // también si el dispositivo se está reiniciando y no se evaluó
  }

  return (
    <>
      <section aria-labelledby="t-dispositivo" className="barra-dispositivo">
        <h2 id="t-dispositivo" ref={tituloDispositivoRef} tabIndex={-1}>
          Dispositivo
        </h2>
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

      <section aria-labelledby="t-ajustes" className="barra-ajustes">
        <h2 id="t-ajustes">Ajustes</h2>
        <h3 id="t-narracion">Cómo quiere oír el sitio</h3>
        <ElegirNarracion modo={modoNarracion} idTitulo="t-narracion" onElegir={elegirNarracion} />
        <ElegirOrientacion orientacion={orientacion} onElegir={elegirOrientacion} />
        <ElegirTiempoDeCierre segundos={segundos} onElegir={elegirSegundos} />
        <ElegirSonidos
          numeros={conNumeros}
          onElegirNumeros={elegirNumeros}
          sonidos={conSonidos}
          onElegirSonidos={elegirSonidos}
          hayAudio={hayAudio}
          modoNarracion={modoNarracion}
        />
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
                  {guion.NOTA_ESCRITURA_CERRADA} {guion.porPresentar(ejercicio)}
                </p>
              )}
              {escrituraAbierta && (
                <>
                  <p className="nota">{guion.porEscribir(ejercicio)}</p>
                  <p className="nota">{guion.notaDeLosBotones(segundos)}</p>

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
                      {guion.CONSIGNA_ESCRITA} <strong>{nombreConArticulo(objetivo)}</strong>.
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
                      aria-label={guion.AREA_DE_ESCRITURA}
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
                      letra={letra}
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
                            onClick={() => alternarPunto(p)}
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
    </>
  );
}

/** Primera visita, sin un modo guardado (RF-18): solo se pregunta, y la voz del sitio no suena. */
function PreguntaNarracion({ onElegir }: { onElegir: (modo: ModoNarracion) => void }) {
  const tituloRef = useRef<HTMLHeadingElement>(null);
  useEffect(() => tituloRef.current?.focus(), []);
  return (
    <section aria-labelledby="t-narracion" className="barra-ajustes">
      <h2 id="t-narracion" ref={tituloRef} tabIndex={-1}>
        Cómo quiere oír el sitio
      </h2>
      <ElegirNarracion modo={null} idTitulo="t-narracion" onElegir={onElegir} />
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
  const [modo, setModo] = useState(leerPreferencia);
  /** El modo con que se abrió el sitio; null si hubo que preguntar. */
  const [modoInicial] = useState(modo);
  const [escrito, setEscrito] = useState<Escrito>({ region: '', texto: '' });
  const [voz] = useState(() => new VozDelNavegador());
  const [narrador] = useState(() => new Narrador(voz, setEscrito, modo));
  const [sonidos] = useState(() => new Sonidos());
  /** La última elección: la voz puede tardar en estar lista y entretanto elegirse el lector. */
  const eleccionRef = useRef(0);

  useEffect(() => {
    if (modoInicial !== null) return;
    const temporizador = window.setTimeout(() => {
      if (eleccionRef.current === 0) narrador.narrar(guion.ELEGIR_NARRACION);
    }, RETARDO_AVISO_INICIAL_MS);
    return () => window.clearTimeout(temporizador);
  }, [modoInicial, narrador]);

  // El navegador solo deja sonar después de un clic o una tecla, y puede detener el audio más tarde. Va en
  // la fase de captura para estar listo antes de lo que ese clic haga. NVDA puede mandar solo el `click`.
  useEffect(() => {
    const preparar = () => sonidos.preparar();
    const gestos = ['pointerdown', 'keydown', 'click'] as const;
    gestos.forEach((gesto) => window.addEventListener(gesto, preparar, true));
    return () => gestos.forEach((gesto) => window.removeEventListener(gesto, preparar, true));
  }, [sonidos]);

  // Al cerrar o recargar no queda nada sonando ni por anunciar: el navegador podría terminar de
  // decirlo con la página ya cerrada.
  useEffect(() => {
    const callar = () => narrador.callar();
    window.addEventListener('pagehide', callar);
    return () => {
      window.removeEventListener('pagehide', callar);
      callar();
    };
  }, [narrador]);

  /**
   * Por defecto la confirmación es un resultado: lo que ya estaba en camino se narra después, por el modo
   * nuevo.
   */
  async function elegirNarracion(
    nuevo: ModoNarracion,
    prioridad: OpcionesMensaje['prioridad'] = 'resultado',
  ) {
    eleccionRef.current += 1;
    const eleccion = eleccionRef.current;
    if (nuevo === 'voz') {
      const hay = await voz.preparar();
      if (eleccion !== eleccionRef.current) return;
      if (!hay) {
        narrador.avisarPorRegion(guion.SIN_VOZ_EN_ESPANOL);
        return;
      }
    }
    narrador.cambiarModo(nuevo);
    setModo(nuevo);
    narrador.narrar(guion.narracionActiva(nuevo, guardarPreferencia(nuevo)), { prioridad });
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

      {/* Con la voz del sitio la región queda vacía: el mismo mensaje nunca sale por las dos. */}
      <div
        role="status"
        aria-live="polite"
        aria-atomic="true"
        className={modo === 'voz' && escrito.region === '' ? undefined : 'anuncio'}
      >
        {escrito.region}
      </div>
      {modo === 'voz' && <p className="anuncio">{escrito.texto}</p>}

      {modo === null ? (
        <PreguntaNarracion onElegir={elegirNarracion} />
      ) : (
        <Practica
          permitirSimulador={permitirSimulador}
          narrador={narrador}
          sonidos={sonidos}
          modoNarracion={modo}
          onElegirNarracion={elegirNarracion}
          enfocarAlEntrar={modoInicial === null}
        />
      )}
    </main>
  );
}
