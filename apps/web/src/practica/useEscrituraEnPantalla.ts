import { useCallback, useEffect, useRef } from 'react';
import type { Mascara } from '@braille/core';
import { crearLectorSeisTeclas, type LectorSeisTeclas } from '@braille/device';
import * as guion from '../narracion/guion';
import type { OrigenAcorde } from '../narracion/guion';
import type { Sonidos } from '../sonido/sonidos';
import { bit } from './bit';
import type { Cajetin } from './useCajetin';
import type { Celda } from './useCelda';
import type { EstadoDelDispositivo } from './useDispositivo';
import type { Entradas } from './useEntradas';
import type { Pedidos } from './usePedidos';
import type { Respuesta } from './useRespuesta';

/** Una tecla o un punto virtual: siempre es un punto nuevo (RF-36). */
const PUNTO_NUEVO = { nuevos: 1, repetidos: 0 };

interface PartesDeEscrituraEnPantalla {
  sonidos: Sonidos;
  estadoDelDispositivo: EstadoDelDispositivo;
  pedidos: Pedidos;
  entradas: Entradas;
  celda: Celda;
  respuesta: Respuesta;
  /** Mientras se practica el módulo 0, el teclado es suyo (RF-44). */
  cajetin: Cajetin;
}

/** Las dos entradas de la pantalla, el teclado y la celda virtual: responden de una vez (RF-14). */
export function useEscrituraEnPantalla({
  sonidos,
  estadoDelDispositivo,
  pedidos,
  entradas,
  celda,
  respuesta,
  cajetin,
}: PartesDeEscrituraEnPantalla) {
  const { interrumpidoRef } = estadoDelDispositivo;
  const { anunciar, anunciarSinMover, comparacionRef } = pedidos;
  const {
    actualizarCeldaVirtual,
    celdaVirtualRef,
    descartarMarcados,
    lectorRef,
    setTeclado,
    tecladoRef,
  } = entradas;
  const { bajarAlEscribir } = celda;
  const { cerrarSiVencio, evaluarRespuesta, volverAIntentar } = respuesta;

  const { esActual: esElCajetin, manejarTeclas, manejarAcordeDelTeclado } = cajetin;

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
  // El lector se crea una vez y dura más que la conexión: sin esto le hablaría al dispositivo anterior (caso 461).
  const manejarTeclasRef = useRef(manejarTeclas);
  const manejarAcordeDelTecladoRef = useRef(manejarAcordeDelTeclado);
  useEffect(() => {
    escribirRef.current = escribir;
    alPresionarTeclaRef.current = alPresionarTecla;
    manejarTeclasRef.current = manejarTeclas;
    manejarAcordeDelTecladoRef.current = manejarAcordeDelTeclado;
  }, [alPresionarTecla, escribir, manejarAcordeDelTeclado, manejarTeclas]);
  /** Solo se llama desde manejadores de eventos (nunca durante el render). */
  function lector(): LectorSeisTeclas {
    lectorRef.current ??= crearLectorSeisTeclas(
      (m) => {
        if (esElCajetin()) manejarAcordeDelTecladoRef.current(m);
        else escribirRef.current(m, 'teclado');
      },
      (enCurso) => {
        const nuevas = enCurso.presionados & ~tecladoRef.current.presionados;
        tecladoRef.current = enCurso;
        setTeclado(enCurso);
        if (esElCajetin()) manejarTeclasRef.current(enCurso, nuevas);
        else if (enCurso.acorde !== 0) alPresionarTeclaRef.current(nuevas !== 0);
      },
    );
    return lectorRef.current;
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

  return { lector, alternarPunto, enviarCeldaVirtual };
}
