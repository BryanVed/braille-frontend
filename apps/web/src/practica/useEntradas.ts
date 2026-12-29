import { useCallback, useEffect, useRef, useState } from 'react';
import {
  LETRA_SIN_EMPEZAR,
  cambiarContexto,
  descartarLetra,
  type LetraEnCurso,
  type Mascara,
  type Orientacion,
} from '@braille/core';
import { SIN_ACORDE, type AcordeEnCurso, type LectorSeisTeclas } from '@braille/device';
import type { OrigenAcorde } from '../narracion/guion';
import type { Narrador } from '../narracion/narrador';

/**
 * Lo que el intento guardará de una respuesta (RF-23). Todavía no se guarda ninguno: solo se
 * conserva el último, para mostrarlo.
 */
export interface AcordeEscrito {
  /** Puntos marcados, ya traducidos según la orientación. */
  mascara: Mascara;
  origen: OrigenAcorde;
  /** La efectiva: con el teclado y la celda virtual, siempre directa (RF-14). */
  orientacion: Orientacion;
}

/**
 * Lo que se está escribiendo con cada entrada: los botones, el teclado y la celda virtual. Vive aquí, y no
 * en la sección que lo dibuja, para que siga cuando la práctica sale de la pantalla.
 */
export function useEntradas(narrador: Narrador) {
  const [celdaVirtual, setCeldaVirtual] = useState<Mascara>(0);
  const celdaVirtualRef = useRef(celdaVirtual);
  const actualizarCeldaVirtual = useCallback((mascara: Mascara) => {
    celdaVirtualRef.current = mascara;
    setCeldaVirtual(mascara);
  }, []);
  const [teclado, setTeclado] = useState<AcordeEnCurso>(SIN_ACORDE);
  const tecladoRef = useRef(teclado);
  /** Lo que se marca con los botones, punto por punto (RF-11). */
  const [letra, setLetra] = useState<LetraEnCurso>(LETRA_SIN_EMPEZAR);
  const [ultimoAcorde, setUltimoAcorde] = useState<AcordeEscrito | null>(null);
  const lectorRef = useRef<LectorSeisTeclas | null>(null);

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

  /** Se pide otra letra o con otra orientación. Lo marcado puede quedar en pausa, pero ya no se dice. */
  function dejarLetra() {
    narrador.olvidarPuntos();
    actualizarLetra(cambiarContexto(letraRef.current));
  }

  return {
    celdaVirtual,
    celdaVirtualRef,
    actualizarCeldaVirtual,
    teclado,
    setTeclado,
    tecladoRef,
    lectorRef,
    letra,
    letraRef,
    cerrarSiVencioRef,
    actualizarLetra,
    descartarMarcados,
    dejarLetra,
    ultimoAcorde,
    setUltimoAcorde,
  };
}

export type Entradas = ReturnType<typeof useEntradas>;
