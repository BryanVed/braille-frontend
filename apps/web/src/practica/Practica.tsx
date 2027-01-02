import { useCallback, useEffect, useRef } from 'react';
import { flushSync } from 'react-dom';
import { MODULOS, moduloAbierto, signoPorId, type Modulo } from '@braille/core';
import { ListaModulos } from '../ListaModulos';
import * as guion from '../narracion/guion';
import type { Narrador, OpcionesMensaje } from '../narracion/narrador';
import type { ModoNarracion } from '../narracion/preferencia';
import { PresentacionLetras } from '../PresentacionLetras';
import type { Sonidos } from '../sonido/sonidos';
import type { ControlDePractica } from './ControlDePractica';
import { MODULOS_DISPONIBLES, MODULO_CERO, ejercicioDe } from './ejercicio';
import { SeccionAjustes } from './SeccionAjustes';
import { SeccionCajetin } from './SeccionCajetin';
import { SeccionDispositivo } from './SeccionDispositivo';
import { SeccionEscritura } from './SeccionEscritura';
import { SeccionLectura } from './SeccionLectura';
import { useAjustes, useCambiarAjustes } from './useAjustes';
import { useBotones } from './useBotones';
import { useCajetin } from './useCajetin';
import { useCelda } from './useCelda';
import { useCierre } from './useCierre';
import { useConexion } from './useConexion';
import { puedeMoverCelda, useDispositivo } from './useDispositivo';
import { useEjercicio } from './useEjercicio';
import { useEntradas } from './useEntradas';
import { useEscrituraEnPantalla } from './useEscrituraEnPantalla';
import { useLectura } from './useLectura';
import { usePedidos } from './usePedidos';
import { useRespuesta } from './useRespuesta';

interface PropsPractica {
  /** Con qué se cierra desde fuera al cerrar la sesión (RF-56). */
  control: ControlDePractica;
  permitirSimulador: boolean;
  permitirModuloCero: boolean;
  narrador: Narrador;
  sonidos: Sonidos;
  modoNarracion: ModoNarracion;
  /** `prioridad`: la de la confirmación del modo. */
  onElegirNarracion: (
    modo: ModoNarracion,
    prioridad?: OpcionesMensaje['prioridad'],
  ) => Promise<void>;
}

/** Conexión del dispositivo, ajustes y práctica: todo lo que viene después de elegir el modo. */
export function Practica({
  control,
  permitirSimulador,
  permitirModuloCero,
  narrador,
  sonidos,
  modoNarracion,
  onElegirNarracion,
}: PropsPractica) {
  const estadoDelDispositivo = useDispositivo();
  const enCurso = useEjercicio();
  const ajustes = useAjustes(sonidos);
  const pedidos = usePedidos(narrador);
  const entradas = useEntradas(narrador);
  const celda = useCelda({ narrador, estadoDelDispositivo, enCurso, pedidos, entradas });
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
  const botones = useBotones({
    narrador,
    sonidos,
    enCurso,
    ajustes,
    pedidos,
    entradas,
    celda,
    respuesta,
  });
  /** Se reemplaza en cada render, como `presentarLetraRef`. */
  const irAlModulo1Ref = useRef<() => void>(() => undefined);
  const cajetin = useCajetin({
    narrador,
    sonidos,
    estadoDelDispositivo,
    enCurso,
    ajustes,
    pedidos,
    entradas,
    celda,
    botones,
    irAlModulo1Ref,
  });
  const { simulador, dispositivo, estado, practicaDisponible, interrumpidoRef } =
    estadoDelDispositivo;
  const { ejercicio, ejercicioRef, actualizarEjercicio, ultimaActividadRef } = enCurso;
  const { orientacion, segundos, conSonidos, conNumeros, hayAudio } = ajustes;
  const { anunciar, comparacionRef, nuevoPedido } = pedidos;
  const {
    celdaVirtual,
    actualizarCeldaVirtual,
    teclado,
    letra,
    descartarMarcados,
    dejarLetra,
    ultimoAcorde,
    setUltimoAcorde,
  } = entradas;
  const { celdaLevantada } = celda;
  const { repetirInstruccion } = respuesta;
  const { modulo, progreso } = ejercicio;
  const { accionar, confirmarSinMover, esActual: esElCajetin } = cajetin;
  const estadoDelCajetin = cajetin.enCurso?.esActual ? cajetin.enCurso.estado : null;
  const esFisico = dispositivo !== simulador;
  /**
   * Con la práctica en pantalla, `conectando` es un reinicio del dispositivo que se recupera solo.
   * Los botones siguen habilitados para no perder el foco: lo que se pida entonces se cancela y lo
   * explica el aviso de conexión.
   */
  const celdaHabilitada = puedeMoverCelda(estado) || estado === 'conectando';
  const usandoSimulador = !esFisico && permitirSimulador;

  const { elegirOrientacion, elegirSegundos, elegirNumeros, elegirSonidos, elegirNarracion } =
    useCambiarAjustes({
      narrador,
      sonidos,
      modoNarracion,
      onElegirNarracion,
      ajustes,
      pedidos,
      entradas,
      respuesta,
      cajetin,
    });

  const tituloDeLecturaRef = useRef<HTMLHeadingElement>(null);
  /** Se reemplaza en cada render: así la tecla Repetir presenta la letra actual, no una vieja. */
  const presentarLetraRef = useRef<() => Promise<void>>(() => Promise.resolve());

  /** Tecla Repetir del dispositivo: repite lo último, la presentación o la instrucción (RF-07). */
  const repetirUltimo = useCallback(() => {
    if (interrumpidoRef.current) return; // lo explica el aviso de conexión
    if (esElCajetin()) {
      accionar('repetir');
      return;
    }
    // Mientras la celda baja para un nuevo intento, es la misma espera, aunque se cambiara de letra.
    if (comparacionRef.current?.fase === 'bajando') return;
    if (ultimaActividadRef.current === 'presentacion') void presentarLetraRef.current();
    else repetirInstruccion();
  }, [
    accionar,
    esElCajetin,
    repetirInstruccion,
    comparacionRef,
    interrumpidoRef,
    ultimaActividadRef,
  ]);

  const conexion = useConexion({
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
  });
  const {
    areaEscrituraRef,
    presentarRef,
    reconectarRef,
    tituloDispositivoRef,
    conectarUsb,
    reconectar,
    volverAlSimulador,
    repetirAvisoDeConexion,
  } = conexion;
  useCierre({
    control,
    narrador,
    estadoDelDispositivo,
    enCurso,
    pedidos,
    entradas,
    celda,
    cajetin,
    conexion,
  });

  const { lector, alternarPunto, enviarCeldaVirtual } = useEscrituraEnPantalla({
    sonidos,
    estadoDelDispositivo,
    pedidos,
    entradas,
    celda,
    respuesta,
    cajetin,
  });
  const {
    presentarLetra,
    siguienteLetra,
    mostrarEnCelda,
    levantarSigno,
    levantarPunto,
    bajarCelda,
  } = useLectura({
    estadoDelDispositivo,
    enCurso,
    ajustes,
    pedidos,
    entradas,
    celda,
    respuesta,
    presentarLetraRef,
  });

  function elegirModulo(nuevo: Modulo) {
    if (nuevo.tipo === 'cajetin' && permitirModuloCero) {
      cajetin.elegir();
      return;
    }
    const actual = ejercicioRef.current;
    const posicion = MODULOS_DISPONIBLES.indexOf(nuevo);
    if (posicion === -1) {
      confirmarSinMover(guion.moduloNoDisponible(nuevo));
      return;
    }
    if (!moduloAbierto(actual.progreso, nuevo, MODULOS_DISPONIBLES)) {
      const anterior = MODULOS_DISPONIBLES[posicion - 1]!;
      confirmarSinMover(guion.moduloCerrado(nuevo, anterior));
      return;
    }
    const vieneDelCajetin = esElCajetin();
    cajetin.dejar();
    ultimaActividadRef.current = 'instruccion';
    if (nuevo === actual.modulo && comparacionRef.current) {
      confirmarSinMover(guion.letrasDelModulo(nuevo)); // la comparación sigue: todavía no se escribe
      return;
    }
    prepararModulo(nuevo, vieneDelCajetin);
    anunciarLaEntrada(vieneDelCajetin);
  }

  /** Al salir del módulo 0, un aviso que no se puede perder se oye antes, también si esperaba. */
  function anunciarLaEntrada(vieneDelCajetin: boolean) {
    anunciar(guion.entradaAlModulo(ejercicioRef.current), { dejaTerminarElAviso: vieneDelCajetin });
  }

  /** Nada de lo que se hacía con las letras sigue. Con otro módulo, se empieza por su primera letra. */
  function prepararModulo(nuevo: Modulo, vieneDelCajetin: boolean) {
    nuevoPedido({ dejaTerminarElAviso: vieneDelCajetin });
    comparacionRef.current = null;
    const actual = ejercicioRef.current;
    if (nuevo === actual.modulo) return;
    descartarMarcados();
    setUltimoAcorde(null);
    actualizarEjercicio(ejercicioDe(nuevo, actual.progreso));
    actualizarCeldaVirtual(0);
  }

  /**
   * Desde el final del módulo 0 pasa al primero de letras, aunque antes se practicara otro. El foco se mueve antes de
   * anunciarlo, para que el lector no corte el aviso (caso 441).
   */
  function irAlModulo1() {
    flushSync(() => {
      cajetin.dejar();
      ultimaActividadRef.current = 'instruccion';
      prepararModulo(MODULOS_DISPONIBLES[0]!, true);
    });
    tituloDeLecturaRef.current?.focus();
    anunciarLaEntrada(true);
  }
  useEffect(() => void (irAlModulo1Ref.current = irAlModulo1));

  /**
   * Fija la letra del módulo que se va a escribir. Con la voz del sitio dice la nueva instrucción,
   * que es lo último que se pidió (RF-18). Con el lector de pantalla no anuncia nada: el cuadro
   * combinado ya dice la letra al cambiarla, y así recorrerlo con las flechas no llena la región live.
   * El visor se vacía con cualquier letra: si lo hiciera solo con la que se acaba de escribir, daría una
   * pista (RF-35, caso 267). Por lo mismo se borra el último mensaje escrito, si da la respuesta (caso 283).
   */
  function dictarLetra(id: string) {
    if (id === ejercicioRef.current.objetivo.id) return; // no se eligió otra: nada cambia (caso 304)
    comparacionRef.current = null;
    dejarLetra();
    setUltimoAcorde(null);
    actualizarEjercicio({ objetivo: signoPorId(id)! });
    if (narrador.usaVoz) {
      repetirInstruccion();
      narrador.retirarRespuesta(); // solo queda algo por borrar si el dispositivo está volviendo
      return;
    }
    ultimaActividadRef.current = 'instruccion';
    narrador.retirarConsigna();
    narrador.retirarRespuesta();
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
        enElModuloCero={estadoDelCajetin !== null}
      />

      {practicaDisponible && (
        <ListaModulos
          modulos={MODULOS}
          disponibles={MODULOS_DISPONIBLES}
          cajetin={permitirModuloCero ? MODULO_CERO : null}
          progreso={progreso}
          actual={estadoDelCajetin ? MODULO_CERO : modulo}
          narrador={narrador}
          refTitulo={cajetin.tituloDeModulosRef}
          onElegir={elegirModulo}
        />
      )}

      {estadoDelCajetin && !estadoDelCajetin.enPausa && (
        <SeccionCajetin
          estado={estadoDelCajetin}
          ultimoError={cajetin.ultimoError}
          hayDispositivo={practicaDisponible}
          celdaLista={practicaDisponible && puedeMoverCelda(estado)}
          narrador={narrador}
          refSeccion={cajetin.seccionRef}
          refTitulo={cajetin.tituloRef}
          refArea={cajetin.areaRef}
          lector={lector}
          onAccionar={practicaDisponible ? accionar : repetirAvisoDeConexion}
        />
      )}

      {practicaDisponible && !estadoDelCajetin && (
        <div className="zonas">
          <section aria-labelledby="t-aprender" className="zona">
            <h2 id="t-aprender" className="zona-titulo" ref={tituloDeLecturaRef} tabIndex={-1}>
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
