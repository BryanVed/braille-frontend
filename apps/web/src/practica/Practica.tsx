import { useCallback, useEffect, useRef } from 'react';
import {
  LETRA_SIN_EMPEZAR,
  MODULOS,
  escrituraHabilitada,
  letrasDeModulo,
  moduloAbierto,
  registrarPresentacion,
  signoPorId,
  type Mascara,
  type Modulo,
  type Orientacion,
  type Signo,
} from '@braille/core';
import {
  DispositivoWebSerial,
  ErrorIncompatible,
  crearLectorSeisTeclas,
  puertosSerieAutorizados,
  solicitarPuertoSerie,
  webSerialDisponible,
  type DispositivoBraille,
  type Interrupcion,
  type LectorSeisTeclas,
  type PuertoSerie,
} from '@braille/device';
import { ListaModulos } from '../ListaModulos';
import * as guion from '../narracion/guion';
import type { OrigenAcorde } from '../narracion/guion';
import {
  RETARDO_AVISO_INICIAL_MS,
  type Narrador,
  type OpcionesMensaje,
} from '../narracion/narrador';
import type { ModoNarracion } from '../narracion/preferencia';
import { PresentacionLetras } from '../PresentacionLetras';
import type { Sonidos } from '../sonido/sonidos';
import { bit } from './bit';
import { MODULOS_DISPONIBLES, ejercicioDe } from './ejercicio';
import { SeccionAjustes } from './SeccionAjustes';
import { SeccionDispositivo } from './SeccionDispositivo';
import { SeccionEscritura } from './SeccionEscritura';
import { SeccionLectura } from './SeccionLectura';
import { useAjustes } from './useAjustes';
import { useBotones } from './useBotones';
import { useCelda, type OpcionesMovimiento } from './useCelda';
import { puedeMoverCelda, useDispositivo } from './useDispositivo';
import { useEjercicio } from './useEjercicio';
import { useEntradas } from './useEntradas';
import { usePedidos } from './usePedidos';
import { useRespuesta } from './useRespuesta';

/** Una tecla o un punto virtual: siempre es un punto nuevo (RF-36). */
const PUNTO_NUEVO = { nuevos: 1, repetidos: 0 };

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
export function Practica({
  permitirSimulador,
  narrador,
  sonidos,
  modoNarracion,
  onElegirNarracion,
  enfocarAlEntrar,
}: PropsPractica) {
  const estadoDelDispositivo = useDispositivo();
  const enCurso = useEjercicio();
  const ajustes = useAjustes(sonidos);
  const pedidos = usePedidos(narrador);
  const entradas = useEntradas(narrador);
  const celda = useCelda({ estadoDelDispositivo, enCurso, pedidos, entradas });
  const respuesta = useRespuesta({
    narrador,
    sonidos,
    estadoDelDispositivo,
    enCurso,
    ajustes,
    pedidos,
    entradas,
    celda,
  });
  const { manejarPulsadores, manejarAcorde } = useBotones({
    narrador,
    sonidos,
    enCurso,
    ajustes,
    pedidos,
    entradas,
    celda,
    respuesta,
  });
  const {
    simulador,
    dispositivo,
    setDispositivo,
    estado,
    setEstado,
    practicaDisponible,
    setPracticaDisponible,
    interrumpidoRef,
    botonesSinSoltarRef,
    interrupcionesRef,
  } = estadoDelDispositivo;
  const { ejercicio, ejercicioRef, actualizarEjercicio, ultimaActividadRef } = enCurso;
  const {
    orientacion,
    setOrientacion,
    orientacionRef,
    segundos,
    setSegundos,
    segundosRef,
    conSonidos,
    setConSonidos,
    conNumeros,
    setConNumeros,
    conNumerosRef,
    hayAudio,
  } = ajustes;
  const {
    anunciar,
    levantandoRef,
    comparacionRef,
    pedidoRef,
    nuevoPedido,
    anunciarYComoSeguir,
    anunciarSinMover,
  } = pedidos;
  const {
    celdaVirtual,
    celdaVirtualRef,
    actualizarCeldaVirtual,
    teclado,
    setTeclado,
    tecladoRef,
    lectorRef,
    letra,
    letraRef,
    actualizarLetra,
    descartarMarcados,
    dejarLetra,
    ultimoAcorde,
  } = entradas;
  const {
    celdaLevantada,
    setCeldaLevantada,
    celdaRef,
    faltaAvisarRef,
    moverCelda,
    bajarAlEscribir,
  } = celda;
  const {
    anunciarComparacion,
    mostrarLaCorrecta,
    evaluarRespuesta,
    volverAIntentar,
    cerrarSiVencio,
    repetirInstruccion,
  } = respuesta;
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
  const { modulo, progreso, objetivo } = ejercicio;
  const esFisico = dispositivo !== simulador;
  /**
   * Con la práctica en pantalla, `conectando` es un reinicio del dispositivo que se recupera solo.
   * Los botones siguen habilitados para no perder el foco: lo que se pida entonces se cancela y lo
   * explica el aviso de conexión.
   */
  const celdaHabilitada = puedeMoverCelda(estado) || estado === 'conectando';
  const usandoSimulador = !esFisico && permitirSimulador;

  /** Qué se perdió en la última interrupción, para decirlo cuando el dispositivo vuelva. */
  const interrupcionRef = useRef<{
    motivo: Interrupcion | null;
    puntosBorrados: boolean;
    seAviso: boolean;
  }>({ motivo: null, puntosBorrados: false, seAviso: true });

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
  }, [repetirInstruccion, comparacionRef, interrumpidoRef, ultimaActividadRef]);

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
    [
      anunciar,
      mostrarLaCorrecta,
      botonesSinSoltarRef,
      comparacionRef,
      ejercicioRef,
      ultimaActividadRef,
    ],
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
    [
      actualizarLetra,
      narrador,
      comparacionRef,
      ejercicioRef,
      interrumpidoRef,
      interrupcionesRef,
      lectorRef,
      letraRef,
      celdaRef,
      faltaAvisarRef,
    ],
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
    [
      anunciar,
      anunciarListo,
      narrador,
      botonesSinSoltarRef,
      comparacionRef,
      ejercicioRef,
      interrumpidoRef,
    ],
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
    interrumpidoRef,
    setDispositivo,
    setEstado,
    setPracticaDisponible,
    setCeldaLevantada,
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
    [
      bajarAlEscribir,
      cerrarSiVencio,
      descartarMarcados,
      sonidos,
      volverAIntentar,
      comparacionRef,
      interrumpidoRef,
      lectorRef,
    ],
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
      <SeccionDispositivo
        estado={estado}
        esFisico={esFisico}
        usandoSimulador={usandoSimulador}
        permitirSimulador={permitirSimulador}
        refTitulo={tituloDispositivoRef}
        refReconectar={reconectarRef}
        onConectar={conectarUsb}
        onReconectar={reconectar}
        onVolverAlSimulador={volverAlSimulador}
      />

      <SeccionAjustes
        modoNarracion={modoNarracion}
        onElegirNarracion={elegirNarracion}
        orientacion={orientacion}
        onElegirOrientacion={elegirOrientacion}
        segundos={segundos}
        onElegirSegundos={elegirSegundos}
        numeros={conNumeros}
        onElegirNumeros={elegirNumeros}
        sonidos={conSonidos}
        onElegirSonidos={elegirSonidos}
        hayAudio={hayAudio}
      />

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
            <SeccionEscritura
              ejercicio={ejercicio}
              segundos={segundos}
              celdaHabilitada={celdaHabilitada}
              teclado={teclado}
              letra={letra}
              celdaVirtual={celdaVirtual}
              ultimoAcorde={ultimoAcorde}
              refArea={areaEscrituraRef}
              lector={lector}
              onDictar={dictarLetra}
              onRepetir={repetirInstruccion}
              onMostrar={mostrarEnCelda}
              onAlternarPunto={alternarPunto}
              onEnviarCelda={enviarCeldaVirtual}
            />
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
