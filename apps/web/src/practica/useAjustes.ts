import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { ORIENTACION_INICIAL, SEGUNDOS_DE_CIERRE, type Orientacion } from '@braille/core';
import * as guion from '../narracion/guion';
import type { Narrador, OpcionesMensaje } from '../narracion/narrador';
import type { ModoNarracion } from '../narracion/preferencia';
import type { Sonidos } from '../sonido/sonidos';
import type { Cajetin } from './useCajetin';
import type { Entradas } from './useEntradas';
import type { Pedidos } from './usePedidos';
import type { Respuesta } from './useRespuesta';

/** Los ajustes de la escritura. Ninguno se guarda: al recargar vuelven los iniciales. */
export function useAjustes(sonidos: Sonidos) {
  /** Orientación de los botones (RF-13). */
  const [orientacion, setOrientacion] = useState<Orientacion>(ORIENTACION_INICIAL);
  /** La orientación al día para los botones que llegan antes del siguiente render. */
  const orientacionRef = useRef(orientacion);
  /** Tiempo para cerrar la letra (RF-10). */
  const [segundos, setSegundos] = useState<number>(SEGUNDOS_DE_CIERRE.inicial);
  const segundosRef = useRef(segundos);
  /** Clics y tonos (RF-36). */
  const [conSonidos, setConSonidos] = useState(true);
  const conSonidosRef = useRef(conSonidos);
  // Los sonidos duran más que la práctica: en una nueva quedan como la casilla, que empieza activada (caso 342).
  useEffect(() => sonidos.activar(conSonidosRef.current), [sonidos]);
  /** El número de cada punto (RF-50). */
  const [conNumeros, setConNumeros] = useState(true);
  const conNumerosRef = useRef(conNumeros);
  const hayAudio = useSyncExternalStore(sonidos.suscribir, () => sonidos.disponible);

  return {
    orientacion,
    setOrientacion,
    orientacionRef,
    segundos,
    setSegundos,
    segundosRef,
    conSonidos,
    setConSonidos,
    conSonidosRef,
    conNumeros,
    setConNumeros,
    conNumerosRef,
    hayAudio,
  };
}

export type Ajustes = ReturnType<typeof useAjustes>;

interface PartesDeCambiarAjustes {
  narrador: Narrador;
  sonidos: Sonidos;
  modoNarracion: ModoNarracion;
  onElegirNarracion: (
    modo: ModoNarracion,
    prioridad?: OpcionesMensaje['prioridad'],
  ) => Promise<void>;
  ajustes: Ajustes;
  pedidos: Pedidos;
  entradas: Entradas;
  respuesta: Respuesta;
  cajetin: Cajetin;
}

/**
 * Lo que pasa al cambiar cada ajuste: desde cuándo rige y qué se confirma. Va aparte de `useAjustes` porque
 * necesita la comparación en curso, que a su vez depende de los ajustes.
 */
export function useCambiarAjustes({
  narrador,
  sonidos,
  modoNarracion,
  onElegirNarracion,
  ajustes,
  pedidos,
  entradas,
  respuesta,
  cajetin,
}: PartesDeCambiarAjustes) {
  const {
    orientacionRef,
    setOrientacion,
    segundosRef,
    setSegundos,
    setConSonidos,
    conSonidosRef,
    conNumerosRef,
    setConNumeros,
  } = ajustes;
  const { comparacionRef } = pedidos;
  const { confirmarSinMover } = cajetin;
  const { dejarLetra } = entradas;
  const { anunciarComparacion } = respuesta;

  /** Rige de inmediato. Como todo pedido, deja sin efecto lo que se pidió antes (RF-18). */
  function elegirOrientacion(nueva: Orientacion) {
    if (nueva !== orientacionRef.current) dejarLetra();
    orientacionRef.current = nueva;
    setOrientacion(nueva);
    if (cajetin.cambiarOrientacion(nueva)) return;
    confirmarSinMover(guion.orientacionElegida(nueva));
  }

  /**
   * Rige desde la siguiente letra: la que está a medias termina con el tiempo que tenía. Con el lector de
   * pantalla no se anuncia nada: la lista ya dice cada valor al recorrerla.
   */
  function elegirSegundos(nuevos: number) {
    segundosRef.current = nuevos;
    setSegundos(nuevos);
    if (!narrador.usaVoz) return;
    confirmarSinMover(guion.tiempoElegido(nuevos));
  }

  /**
   * Confirma un ajuste que no cambia lo que se pide. Si la invitación a comparar todavía no se oye, no se
   * la salta: sale después de la confirmación.
   */
  function confirmarAjuste(texto: string) {
    const comparacion = comparacionRef.current;
    if (comparacion?.fase !== 'invitando') {
      confirmarSinMover(texto);
      return;
    }
    comparacion.confirmacion = texto;
    narrador.retirarConsigna(); // si la invitación ya esperaba, sale otra vez con la confirmación
    if (comparacion.porDecir === null) return; // la letra todavía sube
    const { texto: pendiente, daLaRespuesta } = comparacion.porDecir;
    anunciarComparacion(comparacion, pendiente, { sobreLaCelda: true, daLaRespuesta });
  }

  /** Las dos casillas rigen de inmediato. Con el lector no se anuncia nada: ya dice cómo quedaron. */
  function elegirNumeros(activados: boolean) {
    conNumerosRef.current = activados;
    setConNumeros(activados);
    const enElModuloCero = cajetin.esActual(); // allí los números se dicen siempre (caso 335)
    if (!activados && !enElModuloCero) narrador.olvidarPuntos();
    if (narrador.usaVoz) confirmarAjuste(guion.numerosElegidos(activados, enElModuloCero));
  }

  function elegirSonidos(activados: boolean) {
    if (sonidos.disponible) {
      sonidos.activar(activados);
      conSonidosRef.current = activados;
      setConSonidos(activados);
    }
    const confirmacion = sonidos.disponible
      ? guion.sonidosElegidos(activados)
      : guion.sinAudio(modoNarracion);
    if (cajetin.cambiarSonidos(narrador.usaVoz ? confirmacion : '')) return;
    if (narrador.usaVoz) confirmarAjuste(confirmacion);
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
    const { texto: pendiente, daLaRespuesta } = comparacion.porDecir;
    anunciarComparacion(comparacion, pendiente, { sobreLaCelda: true, daLaRespuesta });
  }

  return { elegirOrientacion, elegirSegundos, elegirNumeros, elegirSonidos, elegirNarracion };
}
