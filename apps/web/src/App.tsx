/**
 * VERSIÓN DE PRUEBA (no es la interfaz final).
 * Comprueba que braille-core, el simulador y el adaptador Web Serial encajan en los módulos por
 * series: lectura, luego escritura y aprobación (RF-48). El diseño visual llega después de la sesión de ideación; aquí solo
 * importan la semántica y la accesibilidad.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  MODULOS,
  ORIENTACION_INICIAL,
  PROGRESO_INICIAL,
  PUNTOS,
  TABLA,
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
  puntosDeBotones,
  registrarAcierto,
  registrarPresentacion,
  signoPorId,
  signosDeSerie,
  type Mascara,
  type Modulo,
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
  type LectorSeisTeclas,
  type PuertoSerie,
} from '@braille/device';
import { ElegirNarracion } from './ElegirNarracion';
import { ElegirOrientacion } from './ElegirOrientacion';
import { ListaModulos } from './ListaModulos';
import * as guion from './narracion/guion';
import type { OrigenAcorde, SituacionDelEjercicio } from './narracion/guion';
import { Narrador, type Escrito, type OpcionesMensaje } from './narracion/narrador';
import { guardarPreferencia, leerPreferencia, type ModoNarracion } from './narracion/preferencia';
import { VozDelNavegador } from './narracion/voz';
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

type EstadoPunto = 'presionado' | 'soltado' | 'escrito' | 'vacio';

interface PropsVisor {
  /** Acorde en curso con el teclado de seis teclas de esta pantalla. */
  teclado: AcordeEnCurso;
  /** Acorde en curso con los pulsadores del dispositivo, ya en puntos según la orientación. */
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

  let texto = guion.SIN_PUNTOS_ESCRITOS;
  if (escritura) texto = guion.acordeEnCurso(escritura.estado, escritura.origen);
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
  textoFallo?: string;
  /** No envía la orden si, al llegar su turno, la persona ya pidió otra cosa. */
  omitirSiVieja?: boolean;
}

interface PropsPractica {
  permitirSimulador: boolean;
  narrador: Narrador;
  modoNarracion: ModoNarracion;
  onElegirNarracion: (modo: ModoNarracion) => void;
  /** true si se acaba de elegir el modo: el foco sigue en «Dispositivo», y no se pierde. */
  enfocarAlEntrar: boolean;
}

/** Conexión del dispositivo, ajustes y práctica: todo lo que viene después de elegir el modo. */
function Practica({
  permitirSimulador,
  narrador,
  modoNarracion,
  onElegirNarracion,
  enfocarAlEntrar,
}: PropsPractica) {
  const simulador = useMemo(() => new SimuladorDispositivo(), []);
  const [dispositivo, setDispositivo] = useState<DispositivoBraille>(simulador);
  const [estado, setEstado] = useState<EstadoConexion>('desconectado');
  const [ejercicio, setEjercicio] = useState(EJERCICIO_INICIAL);
  const [celdaVirtual, setCeldaVirtual] = useState<Mascara>(0);
  const [celdaLevantada, setCeldaLevantada] = useState<Mascara | null>(null);
  const [teclado, setTeclado] = useState<AcordeEnCurso>(SIN_ACORDE);
  const [pulsadores, setPulsadores] = useState<AcordeEnCurso>(SIN_ACORDE);
  const [ultimoAcorde, setUltimoAcorde] = useState<AcordeEscrito | null>(null);
  /**
   * Orientación de los botones (RF-13). Provisional hasta F5: en pizarra se escribe marcando todos
   * los puntos a la vez, combinación que RF-12 no permite, porque el modo formación (RF-11) todavía
   * no existe. No se guarda ningún intento escrito así.
   */
  const [orientacion, setOrientacion] = useState<Orientacion>(ORIENTACION_INICIAL);
  /** La orientación al día para los acordes que llegan antes del siguiente render. */
  const orientacionRef = useRef(orientacion);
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
  const tituloDispositivoRef = useRef<HTMLHeadingElement>(null);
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

  const anunciar = useCallback(
    (texto: string, opciones?: OpcionesMensaje) => narrador.narrar(texto, opciones),
    [narrador],
  );

  /** Pedido de la presentación que se va a narrar: se está moviendo o todavía no suena (RF-06). */
  const presentacionRef = useRef<number | null>(null);
  /** Cambia cuando empieza y cuando termina o se cancela una presentación. */
  const cambiosDePresentacionRef = useRef(0);
  const cambiarPresentacion = useCallback((pedido: number | null) => {
    presentacionRef.current = pedido;
    cambiosDePresentacionRef.current += 1;
  }, []);

  /**
   * Número de lo último que se pidió: una orden a la celda, otra letra, otro módulo o repetir. Lo
   * que se pidió antes ya no se narra (RF-18), y la invitación a tocar lo que la celda mostraba se
   * calla o se retira (RF-04).
   */
  const pedidoRef = useRef(0);
  const nuevoPedido = useCallback(() => {
    narrador.retirarInvitacion();
    if (presentacionRef.current !== null) cambiarPresentacion(null);
    pedidoRef.current += 1;
    return pedidoRef.current;
  }, [cambiarPresentacion, narrador]);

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
  /** La última orden a la celda; termina bien aunque la orden falle. */
  const ultimaOrdenRef = useRef<Promise<unknown>>(Promise.resolve());
  /**
   * Mueve la celda y, cuando quedó quieta, llama a `alQuedarQuieta`; si falla, lo anuncia. No dice
   * nada si mientras tanto se pidió otra cosa: vale lo último (RF-18). Si el dispositivo se
   * interrumpió, la celda ya no muestra lo pedido: tampoco hace nada, porque lo explica el aviso de
   * conexión (RF-04). Se comprueba aquí y no solo en el adaptador porque la interrupción puede llegar
   * entre que la orden se cumple y este código sigue.
   */
  const moverCelda = useCallback(
    async (
      mascara: Mascara,
      alQuedarQuieta?: () => void,
      { textoFallo = guion.FALLO_DE_CELDA, omitirSiVieja = false }: OpcionesMovimiento = {},
    ) => {
      const pedido = nuevoPedido();
      const vigente = () => pedido === pedidoRef.current;
      const interrupciones = interrupcionesRef.current;
      const sinInterrupcion = () => interrupciones === interrupcionesRef.current;
      const anterior = ultimaOrdenRef.current;
      const mover = async (): Promise<boolean> => {
        if (omitirSiVieja) {
          await anterior;
          if (!vigente() || !sinInterrupcion()) return false;
        }
        await (mascara === 0 ? dispositivo.limpiar() : dispositivo.mostrarCelda(mascara));
        return true;
      };
      const orden = mover();
      ultimaOrdenRef.current = orden.catch(() => undefined);
      try {
        if (!(await orden)) return;
      } catch (error) {
        if (vigente() && sinInterrupcion()) anunciarFalloDeCelda(textoFallo, error);
        return;
      }
      if (!sinInterrupcion()) return;
      setCeldaLevantada(mascara);
      if (vigente()) alQuedarQuieta?.();
    },
    [anunciarFalloDeCelda, dispositivo, nuevoPedido],
  );

  /**
   * Módulo, fase, letra dictada y orientación de los botones cuando se empezó a presionar el acorde
   * de los pulsadores. Si al soltarlo no son los mismos (un dedo apoyado mientras se lee la última
   * letra, se eligió otra para dictar o se cambió la orientación), ese acorde no responde a la
   * consigna actual. `cambiosDePresentacion` dice si entretanto se presentó una letra, y
   * `duranteLetra`, si la voz del sitio la estaba diciendo.
   */
  const inicioAcordeRef = useRef<{
    modulo: Modulo;
    escrituraAbierta: boolean;
    objetivo: Signo;
    orientacion: Orientacion;
    cambiosDePresentacion: number;
    duranteLetra: boolean;
  } | null>(null);
  const pulsandoRef = useRef(false);
  const manejarPulsadores = useCallback(
    (enCurso: AcordeEnCurso) => {
      const pulsando = enCurso.acorde !== 0;
      if (pulsando && !pulsandoRef.current) {
        const { modulo: actual, progreso: avance, objetivo: dictada } = ejercicioRef.current;
        inicioAcordeRef.current = {
          modulo: actual,
          escrituraAbierta: escrituraHabilitada(avance, actual),
          objetivo: dictada,
          orientacion: orientacionRef.current,
          cambiosDePresentacion: cambiosDePresentacionRef.current,
          duranteLetra: narrador.diciendoPresentacion,
        };
      }
      pulsandoRef.current = pulsando;
      // Se dibuja con la orientación con que empezó, aunque se cambie antes de soltar.
      const rige = inicioAcordeRef.current?.orientacion ?? orientacionRef.current;
      setPulsadores({
        presionados: puntosDeBotones(enCurso.presionados, rige),
        acorde: puntosDeBotones(enCurso.acorde, rige),
      });
    },
    [narrador],
  );

  /** `recibida`: los botones según su cableado o, si vino de la pantalla, los puntos. */
  const manejarAcorde = useCallback(
    (recibida: Mascara) => {
      const origen = origenRef.current ?? 'dispositivo';
      origenRef.current = null;
      let inicio: typeof inicioAcordeRef.current = null;
      if (origen === 'dispositivo') {
        inicio = inicioAcordeRef.current;
        inicioAcordeRef.current = null;
      }
      // Mientras se conecta no hay práctica en pantalla: nada se evalúa ni cuenta (RF-34).
      if (!puedeMoverCelda(dispositivo.estado)) return;
      // Un roce de los pulsadores mientras se presenta una letra no es un pedido: ni se evalúa ni
      // calla la narración (RF-18). Con la voz del sitio vale hasta que termina de decirla.
      if (origen === 'dispositivo') {
        if (presentacionRef.current !== null || narrador.diciendoPresentacion) return;
        if (inicio?.duranteLetra) return;
      }
      if (inicio && inicio.cambiosDePresentacion !== cambiosDePresentacionRef.current) return;
      const actual = ejercicioRef.current;
      const abierta = escrituraHabilitada(actual.progreso, actual.modulo);
      if (inicio && (inicio.modulo !== actual.modulo || inicio.escrituraAbierta !== abierta)) {
        return;
      }
      if (inicio && inicio.objetivo !== actual.objetivo) return;
      if (inicio && inicio.orientacion !== orientacionRef.current) return;
      ultimaActividadRef.current = 'instruccion';
      // Con la lectura sin terminar no se evalúa ni se mueve la celda, que se puede estar tocando.
      if (!abierta) {
        anunciar(guion.escrituraCerrada(actual));
        return;
      }
      const efectiva = origen === 'dispositivo' ? orientacionRef.current : 'directa';
      // Desde aquí todo usa puntos: la evaluación, lo que se muestra y el eco en la celda.
      const mascara = puntosDeBotones(recibida, efectiva);
      setUltimoAcorde({ mascara, origen, orientacion: efectiva });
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
            ? guion.aciertoQueAprueba(mensaje, actual.modulo, moduloSiguiente(actual.modulo))
            : guion.acierto(mensaje, siguiente),
          { prioridad: 'resultado' },
        );
      } else {
        anunciar(guion.error(mensaje, esperado), { prioridad: 'resultado' });
      }
      // Eco: la celda de lectura levanta lo que se escribió, para tocarlo. La retroalimentación
      // no espera a los servos (RNF-02).
      void moverCelda(mascara, undefined, { textoFallo: guion.FALLO_DEL_ECO });
    },
    [actualizarEjercicio, anunciar, dispositivo, moverCelda, narrador],
  );

  const repetirInstruccion = useCallback(() => {
    ultimaActividadRef.current = 'instruccion';
    nuevoPedido();
    anunciar(guion.instruccion(ejercicioRef.current), { sobreElObjetivo: true });
  }, [anunciar, nuevoPedido]);

  /** Rige de inmediato. Como todo pedido, deja sin efecto lo que se pidió antes (RF-18). */
  function elegirOrientacion(nueva: Orientacion) {
    orientacionRef.current = nueva;
    setOrientacion(nueva);
    nuevoPedido();
    anunciar(guion.orientacionElegida(nueva));
  }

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
      anunciar(webSerialDisponible() ? guion.SIN_DISPOSITIVO : guion.SIN_WEB_SERIAL);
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
        if (!puedeMoverCelda(nuevo)) {
          interrupcionesRef.current += 1;
          // El acorde que se estaba escribiendo se perdió: no dice nada del que llegue después.
          inicioAcordeRef.current = null;
          pulsandoRef.current = false;
        }
        if (nuevo === 'conectando' && puedeMoverCelda(anterior)) {
          // Se reinició estando listo: el firmware bajó la celda y la orden en curso se perdió. Nada
          // de lo anterior vale, y menos una invitación a tocarla (RF-04).
          reiniciado = true;
          narrador.callar();
          setCeldaLevantada(0);
        } else if (nuevo === 'listo' && reiniciado) {
          reiniciado = false;
          ultimaActividadRef.current = 'instruccion';
          anunciar(guion.dispositivoListo(ejercicioRef.current));
        }
        anterior = nuevo;
        if (nuevo === 'listo') setPracticaDisponible(true);
        else if (nuevo === 'desconectado' || nuevo === 'error') setPracticaDisponible(false);
        if (nuevo === 'desconectado' && dispositivo !== simulador) {
          anunciar(guion.DESCONEXION, { prioridad: 'conexion' });
        }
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
          anunciar(guion.dispositivoListo(ejercicioRef.current, info.firmware === 'simulador'));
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
    narrador,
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
    nuevoPedido();
    interrupcionesRef.current += 1;
    setDispositivo(nuevo);
    setPracticaDisponible(false);
    setCeldaLevantada(null);
    setPulsadores(SIN_ACORDE);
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
    nuevoPedido();
    const actual = ejercicioRef.current;
    const posicion = MODULOS_DISPONIBLES.indexOf(nuevo);
    if (posicion === -1) {
      anunciar(guion.moduloNoDisponible(nuevo));
      return;
    }
    if (!moduloAbierto(actual.progreso, nuevo, MODULOS_DISPONIBLES)) {
      const anterior = MODULOS_DISPONIBLES[posicion - 1]!;
      anunciar(guion.moduloCerrado(nuevo, anterior));
      return;
    }
    ultimaActividadRef.current = 'instruccion';
    if (nuevo !== actual.modulo) {
      actualizarEjercicio(ejercicioDe(nuevo, actual.progreso));
      setCeldaVirtual(0);
    }
    anunciar(guion.entradaAlModulo(ejercicioRef.current));
  }

  /**
   * Fija la letra del módulo que se va a escribir. Con la voz del sitio dice la nueva instrucción,
   * que es lo último que se pidió (RF-18). Con el lector de pantalla no anuncia nada: el cuadro
   * combinado ya dice la letra al cambiarla, y así recorrerlo con las flechas no llena la región live.
   */
  function dictarLetra(id: string) {
    actualizarEjercicio({ objetivo: signoPorId(id)! });
    if (narrador.usaVoz) {
      repetirInstruccion();
      return;
    }
    ultimaActividadRef.current = 'instruccion';
    narrador.retirarConsigna();
  }

  /**
   * RF-06: levanta la letra y solo cuando la celda quedó quieta (ack) invita a tocarla. Cuenta como
   * presentada (RF-48) cuando la narración llega a sonar. Pedirla otra vez antes de eso es la misma
   * orden: suena una sola vez (RF-18).
   */
  async function presentarLetra() {
    ultimaActividadRef.current = 'presentacion';
    if (presentacionRef.current !== null) return;
    const { modulo: actual, indicePresentacion } = ejercicioRef.current;
    const letra = letrasDeModulo(actual)[indicePresentacion]!;
    let porSonar = false;
    const movimiento = moverCelda(
      letra.mascara,
      () => {
        porSonar = true;
        const antes = ejercicioRef.current;
        const progreso = registrarPresentacion(antes.progreso, antes.modulo, letra);
        anunciar(guion.presentacion(letra, antes, { ...antes, progreso }, orientacionRef.current), {
          sobreLaCelda: true,
          esPresentacion: true,
          // Sin sonar no cuenta: no puede quedar escrito que se abrió la escritura.
          siNoSuena: guion.presentacion(letra, antes, antes, orientacionRef.current),
          alResolver: (sono) => {
            terminar();
            if (sono) actualizarEjercicio({ progreso });
          },
        });
      },
      { omitirSiVieja: true },
    );
    const pedido = pedidoRef.current;
    cambiarPresentacion(pedido);
    const terminar = () => {
      if (presentacionRef.current === pedido) cambiarPresentacion(null);
    };
    await movimiento;
    if (!porSonar) terminar();
  }

  useEffect(() => {
    presentarLetraRef.current = presentarLetra;
  });

  function siguienteLetra() {
    ultimaActividadRef.current = 'presentacion';
    nuevoPedido();
    const { modulo: actual, indicePresentacion } = ejercicioRef.current;
    const letras = letrasDeModulo(actual);
    const siguiente = (indicePresentacion + 1) % letras.length;
    actualizarEjercicio({ indicePresentacion: siguiente });
    anunciar(guion.cambioDeLetra(actual, letras[siguiente]!));
  }

  async function mostrarEnCelda() {
    ultimaActividadRef.current = 'instruccion';
    await moverCelda(objetivo.mascara, () => {
      if (ejercicioRef.current.objetivo !== objetivo) return; // ya se pide otra letra
      anunciar(guion.letraMostrada(objetivo), { sobreLaCelda: true, sobreElObjetivo: true });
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

  function enviarCeldaVirtual() {
    if (celdaVirtual === 0) {
      anunciar(guion.CELDA_VIRTUAL_VACIA);
      return;
    }
    escribir(celdaVirtual, 'celda virtual');
    setCeldaVirtual(0);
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
        <ElegirNarracion modo={modoNarracion} idTitulo="t-narracion" onElegir={onElegirNarracion} />
        <ElegirOrientacion orientacion={orientacion} onElegir={elegirOrientacion} />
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
  /** La última elección: la voz puede tardar en estar lista y entretanto elegirse el lector. */
  const eleccionRef = useRef(0);

  useEffect(() => {
    if (modoInicial !== null) return;
    const temporizador = window.setTimeout(() => {
      if (eleccionRef.current === 0) narrador.narrar(guion.ELEGIR_NARRACION);
    }, RETARDO_AVISO_INICIAL_MS);
    return () => window.clearTimeout(temporizador);
  }, [modoInicial, narrador]);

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

  async function elegirNarracion(nuevo: ModoNarracion) {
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
    // Es un resultado: lo que ya estaba en camino se narra después, por el modo nuevo.
    narrador.narrar(guion.narracionActiva(nuevo, guardarPreferencia(nuevo)), {
      prioridad: 'resultado',
    });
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
          modoNarracion={modo}
          onElegirNarracion={elegirNarracion}
          enfocarAlEntrar={modoInicial === null}
        />
      )}
    </main>
  );
}
