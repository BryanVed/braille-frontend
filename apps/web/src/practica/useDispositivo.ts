import { useMemo, useRef, useState } from 'react';
import {
  SimuladorDispositivo,
  type DispositivoBraille,
  type EstadoConexion,
} from '@braille/device';

/**
 * La celda de lectura acepta órdenes. Mientras se mueve también: el adaptador Web Serial pone la
 * siguiente en cola, y así los botones no se deshabilitan (un botón con foco que se deshabilita
 * deja al lector de pantalla sin foco).
 */
export const puedeMoverCelda = (estado: EstadoConexion) =>
  estado === 'listo' || estado === 'moviendo';

/** Qué dispositivo se usa y cómo está. Lo cambia `useConexion`; los demás solo lo consultan. */
export function useDispositivo() {
  const simulador = useMemo(() => new SimuladorDispositivo(), []);
  const [dispositivo, setDispositivo] = useState<DispositivoBraille>(simulador);
  const [estado, setEstado] = useState<EstadoConexion>('desconectado');
  /** La práctica (Lectura y Escritura) solo existe con el dispositivo listo (RF-34). */
  const [practicaDisponible, setPracticaDisponible] = useState(false);
  /** true mientras no se puede escribir: hasta que el dispositivo está listo y desde que se interrumpe. */
  const interrumpidoRef = useRef(true);
  /** Quedan botones presionados desde antes de que el dispositivo estuviera listo. */
  const botonesSinSoltarRef = useRef(false);
  /** Sube cada vez que el dispositivo deja de estar listo (reinicio o desconexión). */
  const interrupcionesRef = useRef(0);

  return {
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
  };
}

export type EstadoDelDispositivo = ReturnType<typeof useDispositivo>;
