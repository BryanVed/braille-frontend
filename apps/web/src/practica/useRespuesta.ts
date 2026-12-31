import { useCallback, useEffect } from 'react';
import {
  LETRA_SIN_EMPEZAR,
  describirEvaluacion,
  escrituraHabilitada,
  evaluar,
  moduloAprobado,
  registrarAcierto,
  reiniciarCuenta,
  vencio,
  type Mascara,
  type Orientacion,
} from '@braille/core';
import * as guion from '../narracion/guion';
import type { OrigenAcorde } from '../narracion/guion';
import type { Narrador, OpcionesMensaje } from '../narracion/narrador';
import { ESPERA_DEL_TONO_MS, type Sonidos } from '../sonido/sonidos';
import { moduloSiguiente, siguienteObjetivo } from './ejercicio';
import type { Ajustes } from './useAjustes';
import type { Celda } from './useCelda';
import { puedeMoverCelda, type EstadoDelDispositivo } from './useDispositivo';
import type { EjercicioEnCurso } from './useEjercicio';
import type { Entradas } from './useEntradas';
import type { Comparacion, Pedidos } from './usePedidos';

interface PartesDeRespuesta {
  narrador: Narrador;
  sonidos: Sonidos;
  estadoDelDispositivo: EstadoDelDispositivo;
  enCurso: EjercicioEnCurso;
  ajustes: Ajustes;
  pedidos: Pedidos;
  entradas: Entradas;
  celda: Celda;
}

/**
 * Qué pasa con una respuesta, venga de donde venga: se cierra, se evalúa y, tras un error, se compara con la
 * letra correcta hasta que se vuelve a intentar (RF-10, RF-16).
 */
export function useRespuesta({
  narrador,
  sonidos,
  estadoDelDispositivo,
  enCurso,
  ajustes,
  pedidos,
  entradas,
  celda,
}: PartesDeRespuesta) {
  const { dispositivo, interrumpidoRef, botonesSinSoltarRef } = estadoDelDispositivo;
  const { ejercicioRef, actualizarEjercicio, ultimaActividadRef } = enCurso;
  const { orientacionRef } = ajustes;
  const { anunciar, comparacionRef, nuevoPedido, pedidoRef } = pedidos;
  const {
    actualizarCeldaVirtual,
    actualizarLetra,
    cerrarSiVencioRef,
    lectorRef,
    letraRef,
    setUltimoAcorde,
  } = entradas;
  const { avisarQueNoBajo, fallarEnSilencio, faltaAvisarRef, moverCelda } = celda;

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
          comparacion.porDecir = sono
            ? null
            : { texto, daLaRespuesta: opciones.daLaRespuesta ?? false };
        },
      });
    },
    [anunciar, pedidoRef],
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
          anunciarComparacion(comparacion, texto, { sobreLaCelda: true, daLaRespuesta: true });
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
    [anunciarComparacion, moverCelda, comparacionRef, orientacionRef],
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
      anunciar(mensaje, { ...resultado, daLaRespuesta: true });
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
      comparacionRef,
      ejercicioRef,
      interrumpidoRef,
      setUltimoAcorde,
      ultimaActividadRef,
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
  }, [botonesSinSoltarRef, ejercicioRef, lectorRef, letraRef]);
  /** Lo que hay que hacer para escribir ahora. */
  const consignaDeEscritura = useCallback(
    () => pedirSoltar() ?? guion.instruccion(ejercicioRef.current),
    [pedirSoltar, ejercicioRef],
  );

  /**
   * Empieza el nuevo intento: la celda baja y, cuando confirma o falla, se acepta la escritura y se dice.
   * Quien ya escribe en la celda virtual no lo necesita: entonces se evalúa lo que haya enviado.
   */
  const volverAIntentar = useCallback(
    (comparacion: Comparacion, yaEscribe = false) => {
      if (interrumpidoRef.current) return;
      const pedir = (texto: string, elNombreLoEspera = false) =>
        anunciar(texto, { sobreElObjetivo: true, elNombreLoEspera });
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
          if (motivo === null) pedir(consigna);
          else pedir(guion.noBajoAlReintentar(motivo, consigna), true);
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
      comparacionRef,
      interrumpidoRef,
      ultimaActividadRef,
      faltaAvisarRef,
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
  }, [actualizarLetra, evaluarRespuesta, letraRef]);
  useEffect(() => {
    cerrarSiVencioRef.current = cerrarSiVencio;
  }, [cerrarSiVencio, cerrarSiVencioRef]);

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
    comparacionRef,
    ejercicioRef,
    interrumpidoRef,
    letraRef,
    ultimaActividadRef,
  ]);

  return {
    anunciarComparacion,
    mostrarLaCorrecta,
    evaluarRespuesta,
    volverAIntentar,
    cerrarSiVencio,
    repetirInstruccion,
  };
}

export type Respuesta = ReturnType<typeof useRespuesta>;
