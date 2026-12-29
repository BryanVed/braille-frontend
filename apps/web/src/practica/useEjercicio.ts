import { useCallback, useRef, useState } from 'react';
import { EJERCICIO_INICIAL, type Ejercicio } from './ejercicio';

/** Lo que repite la tecla Repetir del dispositivo (RF-07). */
type Actividad = 'presentacion' | 'instruccion';

/** El módulo, lo avanzado y la letra que se pide. Solo cambian con `actualizarEjercicio`. */
export function useEjercicio() {
  const [ejercicio, setEjercicio] = useState(EJERCICIO_INICIAL);
  /** El ejercicio al día para los eventos que llegan antes del siguiente render. */
  const ejercicioRef = useRef(EJERCICIO_INICIAL);
  const actualizarEjercicio = useCallback((cambio: Partial<Ejercicio>) => {
    ejercicioRef.current = { ...ejercicioRef.current, ...cambio };
    setEjercicio(ejercicioRef.current);
  }, []);

  /** Lo último que hizo la persona: decide qué repite la tecla Repetir del dispositivo (RF-07). */
  const ultimaActividadRef = useRef<Actividad>('instruccion');

  return { ejercicio, ejercicioRef, actualizarEjercicio, ultimaActividadRef };
}

export type EjercicioEnCurso = ReturnType<typeof useEjercicio>;
