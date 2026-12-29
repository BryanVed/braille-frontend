import { useRef, useState, useSyncExternalStore } from 'react';
import { ORIENTACION_INICIAL, SEGUNDOS_DE_CIERRE, type Orientacion } from '@braille/core';
import type { Sonidos } from '../sonido/sonidos';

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
    conNumeros,
    setConNumeros,
    conNumerosRef,
    hayAudio,
  };
}

export type Ajustes = ReturnType<typeof useAjustes>;
