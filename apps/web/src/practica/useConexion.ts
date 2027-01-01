import { useCallback, useEffect, useRef, useState } from 'react';
import { LETRA_SIN_EMPEZAR, escrituraHabilitada } from '@braille/core';
import {
  DispositivoWebSerial,
  ErrorIncompatible,
  puertosSerieAutorizados,
  solicitarPuertoSerie,
  webSerialDisponible,
  type DispositivoBraille,
  type Interrupcion,
  type PuertoSerie,
} from '@braille/device';
import * as guion from '../narracion/guion';
import {
  RETARDO_AVISO_INICIAL_MS,
  type Narrador,
  type OpcionesMensaje,
} from '../narracion/narrador';
import type { ControlDePractica } from './ControlDePractica';
import type { Cajetin } from './useCajetin';
import type { Celda } from './useCelda';
import { puedeMoverCelda, type EstadoDelDispositivo } from './useDispositivo';
import type { EjercicioEnCurso } from './useEjercicio';
import type { Entradas } from './useEntradas';
import type { Pedidos } from './usePedidos';
import type { Respuesta } from './useRespuesta';

interface PartesDeConexion {
  control: ControlDePractica;
  permitirSimulador: boolean;
  narrador: Narrador;
  estadoDelDispositivo: EstadoDelDispositivo;
  enCurso: EjercicioEnCurso;
  pedidos: Pedidos;
  entradas: Entradas;
  celda: Celda;
  respuesta: Respuesta;
  /** Los de las letras o los del módulo 0, según el que se practique. */
  cajetin: Cajetin;
  /** Tecla Repetir del dispositivo. */
  repetirUltimo: () => void;
}

/**
 * La conexión con el dispositivo: conectar, reconectar, atender lo que avisa y decir qué se perdió. También
 * lleva el foco cuando la práctica aparece o desaparece (RF-01, RF-02, RF-34).
 *
 * La suscripción se rehace, y vuelve a conectar, cuando cambia algo de lo que usa: todo lo que recibe tiene
 * que ser estable entre renders.
 */
export function useConexion({
  control,
  permitirSimulador,
  narrador,
  estadoDelDispositivo,
  enCurso,
  pedidos,
  entradas,
  celda,
  respuesta,
  cajetin,
  repetirUltimo,
}: PartesDeConexion) {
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
  const { ejercicioRef, ultimaActividadRef } = enCurso;
  const { anunciar, comparacionRef, nuevoPedido } = pedidos;
  const { actualizarLetra, lectorRef, letraRef } = entradas;
  const { celdaRef, faltaAvisarRef, setCeldaLevantada } = celda;
  const { mostrarLaCorrecta } = respuesta;
  const {
    decirPendiente: decirLoQueFaltaDelCajetin,
    devolverElFoco,
    esActual: esElCajetin,
    interrumpir: interrumpirCajetin,
    manejarAcorde,
    manejarPulsadores,
    olvidarLoDeAntes,
    pedirQueSuelte,
    renovarPendiente: renovarLoQueFaltaDelCajetin,
    volvioElDispositivo,
  } = cajetin;

  /** Donde se retoma el ejercicio tras reconectar: el área de escritura o, en lectura, el botón. */
  const areaEscrituraRef = useRef<HTMLDivElement>(null);
  const presentarRef = useRef<HTMLButtonElement>(null);
  /** true mientras se reconecta tras una desconexión (RF-02); lo apaga el resultado del intento. */
  const reconectandoRef = useRef(false);
  /** Al volver la práctica tras reconectar, el foco va a donde se retoma el ejercicio. */
  const enfocarPracticaRef = useRef(false);
  const reconectarRef = useRef<HTMLButtonElement>(null);
  /** Cuántas veces falló «Reconectar»: el botón se quita mientras se intenta, y al volver recupera el foco. */
  const [reconexionesFallidas, setReconexionesFallidas] = useState(0);
  const practicaAnteriorRef = useRef(false);
  const tituloDispositivoRef = useRef<HTMLHeadingElement>(null);
  /** true cuando la persona ya empezó a conectar: el aviso inicial deja de tener sentido. */
  const intentoDeConexionRef = useRef(false);
  /** true desde que se cierra la práctica: lo que esté en camino ya no abre el puerto ni se anuncia (RF-56). */
  const cerradaRef = useRef(false);
  /** Quita la suscripción actual al dispositivo; se puede llamar más de una vez. */
  const cancelarSuscripcionRef = useRef<() => void>(() => undefined);

  /** Qué se perdió en la última interrupción, para decirlo cuando el dispositivo vuelva. */
  const interrupcionRef = useRef<{
    motivo: Interrupcion | null;
    puntosBorrados: boolean;
    seAviso: boolean;
  }>({ motivo: null, puntosBorrados: false, seAviso: true });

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

  /** El último aviso de que falta el dispositivo: es lo que dice Repetir mientras no vuelve (caso 407). */
  const avisoDeConexionRef = useRef<{ texto: string; opciones?: OpcionesMensaje } | null>(null);
  const avisarConexion = useCallback(
    (texto: string, opciones?: OpcionesMensaje) => {
      avisoDeConexionRef.current = { texto, ...(opciones && { opciones }) };
      anunciar(texto, opciones);
    },
    [anunciar],
  );
  const repetirAvisoDeConexion = useCallback(() => {
    const aviso = avisoDeConexionRef.current;
    if (aviso) anunciar(aviso.texto, aviso.opciones);
  }, [anunciar]);

  /** El dispositivo volvió: qué se perdió y qué hay que hacer ahora. */
  const anunciarListo = useCallback(
    ({ esSimulador = false, trasReinicio = false } = {}) => {
      const interrupcion = interrupcionRef.current;
      // Lo último narrado es la instrucción: Repetir debe repetirla (RF-07).
      ultimaActividadRef.current = 'instruccion';
      const alResolver = () => {
        interrupcion.seAviso = true;
      };
      if (volvioElDispositivo({ trasReinicio, esSimulador, alResolver })) return;
      const comparacion = comparacionRef.current;
      if (comparacion) {
        comparacion.restaurada = true;
        // La invitación llega cuando la celda confirma: no debe cortar este aviso.
        anunciar(guion.soloListo(esSimulador), {
          prioridad: 'conexion',
          alResolver,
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
        { elNombreLoEspera: true, alResolver },
      );
    },
    [
      anunciar,
      mostrarLaCorrecta,
      volvioElDispositivo,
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
      // En el módulo 0, si se reinicia, el área sigue en la página: lo sostenido se ignora hasta soltarlo todo (411).
      if (motivo === 'reinicio' && esElCajetin()) lectorRef.current?.descartar();
      else lectorRef.current?.reiniciar();
      // Con un reinicio la práctica sigue en la página, y el foco, donde estaba.
      narrador.callar({ conservaElControl: motivo === 'reinicio' });
      interrumpirCajetin();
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
      esElCajetin,
      interrumpirCajetin,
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
      if (interrumpidoRef.current) return;
      olvidarLoDeAntes();
      if (!sinSoltar) return;
      if (pedirQueSuelte(interrupcionRef.current.seAviso)) return;
      const { progreso: avance, modulo: actual } = ejercicioRef.current;
      if (!escrituraHabilitada(avance, actual)) return;
      if (comparacionRef.current) return; // todavía no se pide escribir
      if (narrador.usaVoz || !interrupcionRef.current.seAviso) anunciarListo();
      else anunciar(guion.soltarYEscribir(ejercicioRef.current), { sobreElObjetivo: true });
    },
    [
      anunciar,
      anunciarListo,
      narrador,
      olvidarLoDeAntes,
      pedirQueSuelte,
      botonesSinSoltarRef,
      comparacionRef,
      ejercicioRef,
      interrumpidoRef,
    ],
  );

  // Suscripción a los eventos del dispositivo activo y conexión inicial.
  useEffect(() => {
    if (cerradaRef.current) return;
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
          anunciarListo({ trasReinicio: true });
        }
        anterior = nuevo;
        if (nuevo === 'listo') setPracticaDisponible(true);
        else if (nuevo === 'desconectado' || nuevo === 'error') setPracticaDisponible(false);
        if (nuevo === 'desconectado' && interrupcionRef.current.motivo === 'desconexion') {
          avisarConexion(guion.DESCONEXION, { prioridad: 'conexion' });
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
    cancelarSuscripcionRef.current = () => cancelar.forEach((c) => c());
    if (dispositivo.estado === 'desconectado' && (dispositivo !== simulador || permitirSimulador)) {
      dispositivo
        .conectar()
        .then((info) => {
          if (cerradaRef.current) return;
          anunciarListo({ esSimulador: info.firmware === 'simulador' });
          reconectandoRef.current = false;
        })
        .catch((error: Error) => {
          if (cerradaRef.current) return;
          avisarConexion(
            error instanceof ErrorIncompatible
              ? guion.ACTUALIZACION
              : guion.noSePudoConectar(error.message),
            { elNombreLoEspera: true },
          );
          // Si falla, el dispositivo queda en error con "Reconectar" a mano. Solo en desarrollo, y
          // en la primera conexión, se vuelve al simulador.
          if (!reconectandoRef.current && permitirSimulador) {
            interrumpidoRef.current = !puedeMoverCelda(simulador.estado);
            setDispositivo(simulador);
          }
          if (reconectandoRef.current) setReconexionesFallidas((fallidas) => fallidas + 1);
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
    avisarConexion,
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
      if (esElCajetin()) devolverElFoco(reconectarRef.current);
      else (areaEscrituraRef.current ?? presentarRef.current)?.focus();
      enfocarPracticaRef.current = false;
    }
  }, [practicaDisponible, estado, devolverElFoco, esElCajetin]);

  // Si «Reconectar» falla, el foco vuelve a él, salvo que la persona lo haya llevado a otro control (caso 444).
  useEffect(() => {
    if (reconexionesFallidas > 0 && document.activeElement === document.body)
      reconectarRef.current?.focus();
  }, [reconexionesFallidas]);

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
    const { silencios } = narrador;
    try {
      const puerto = await obtenerPuerto(); // primero: el navegador exige que siga al clic
      await control.cierre; // puede ser el mismo puerto, que la práctica anterior todavía cierra
      if (cerradaRef.current) return;
      cambiarDispositivo(new DispositivoWebSerial(puerto));
    } catch (error) {
      if (cerradaRef.current) return;
      reconectandoRef.current = false;
      enfocarPracticaRef.current = false;
      // Todo sigue como estaba: la instrucción del módulo 0 que se calló sale después de este aviso.
      const falta = silencios === narrador.silencios && renovarLoQueFaltaDelCajetin();
      avisarConexion(guion.noSeAbrioPuerto((error as Error).message), {
        elNombreLoEspera: true,
        ...(falta && { prioridad: 'resultado' }),
      });
      if (falta) decirLoQueFaltaDelCajetin();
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
    if (cerradaRef.current) return;
    cambiarDispositivo(simulador);
  }

  /** La práctica se cierra: nada de lo que haga el dispositivo se atiende desde ahora. */
  const dejarDeAtender = useCallback(() => {
    cerradaRef.current = true;
    cancelarSuscripcionRef.current();
  }, []);

  return {
    areaEscrituraRef,
    presentarRef,
    reconectarRef,
    tituloDispositivoRef,
    conectarUsb,
    reconectar,
    volverAlSimulador,
    repetirAvisoDeConexion,
    dejarDeAtender,
  };
}

export type Conexion = ReturnType<typeof useConexion>;
