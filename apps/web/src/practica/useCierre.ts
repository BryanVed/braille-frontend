import { useEffect } from 'react';
import { LETRA_SIN_EMPEZAR } from '@braille/core';
import type { Narrador } from '../narracion/narrador';
import { ESPERA_DE_BAJADA_MS, type ControlDePractica } from './ControlDePractica';
import { EJERCICIO_INICIAL } from './ejercicio';
import type { Cajetin } from './useCajetin';
import type { Celda } from './useCelda';
import type { Conexion } from './useConexion';
import type { EstadoDelDispositivo } from './useDispositivo';
import type { EjercicioEnCurso } from './useEjercicio';
import type { Entradas } from './useEntradas';
import type { Pedidos } from './usePedidos';

interface PartesDelCierre {
  control: ControlDePractica;
  narrador: Narrador;
  estadoDelDispositivo: EstadoDelDispositivo;
  enCurso: EjercicioEnCurso;
  pedidos: Pedidos;
  entradas: Entradas;
  celda: Celda;
  cajetin: Cajetin;
  conexion: Conexion;
}

/**
 * Pone la práctica a cargo del control: cómo se cierra, si hay avance y dónde va el foco (RF-56). Al
 * desmontar solo deja de estar a cargo: aquí no se cierra nada (caso 225).
 */
export function useCierre({
  control,
  narrador,
  estadoDelDispositivo,
  enCurso,
  pedidos,
  entradas,
  celda,
  cajetin,
  conexion,
}: PartesDelCierre) {
  const { dispositivo, interrumpidoRef, interrupcionesRef } = estadoDelDispositivo;
  const { ejercicioRef } = enCurso;
  const { comparacionRef, nuevoPedido } = pedidos;
  const { actualizarLetra, celdaVirtualRef, lectorRef, letraRef, tecladoRef } = entradas;
  const { celdaRef } = celda;
  const {
    enfocar: enfocarCajetin,
    esActual: esElCajetin,
    hayAvance: hayAvanceDelCajetin,
  } = cajetin;
  const { areaEscrituraRef, dejarDeAtender, presentarRef, tituloDispositivoRef } = conexion;

  useEffect(() => {
    /**
     * Baja lo que quedó arriba y cierra el puerto. Si la celda se mueve o todavía se conecta, no espera:
     * cierra de una vez, y con eso se cancela lo que haya en cola (casos 199 y 200).
     */
    async function cerrarElPuerto() {
      const quedoArriba = celdaRef.current === 'arriba' || celdaRef.current === 'sin confirmar';
      if (dispositivo.estado === 'listo' && quedoArriba) {
        let limite: number | undefined;
        await Promise.race([
          dispositivo.limpiar().catch(() => undefined),
          new Promise((seguir) => {
            limite = window.setTimeout(seguir, ESPERA_DE_BAJADA_MS);
          }),
        ]);
        window.clearTimeout(limite);
      }
      await dispositivo.desconectar();
    }

    return control.registrar({
      cerrar() {
        // Primero se deja de atender: lo que llegue mientras el puerto se cierra ya no es de nadie.
        dejarDeAtender();
        interrumpidoRef.current = true;
        interrupcionesRef.current += 1;
        nuevoPedido();
        comparacionRef.current = null;
        actualizarLetra(LETRA_SIN_EMPEZAR); // quita el temporizador: no se evalúa (caso 202)
        lectorRef.current?.reiniciar();
        narrador.callar();
        return cerrarElPuerto();
      },
      hayAvance: () =>
        hayAvanceDelCajetin() ||
        ejercicioRef.current.progreso !== EJERCICIO_INICIAL.progreso ||
        letraRef.current.marcados !== 0 ||
        tecladoRef.current.acorde !== 0 ||
        celdaVirtualRef.current !== 0,
      enfocarEjercicio: () => {
        if (esElCajetin() && enfocarCajetin()) return;
        (areaEscrituraRef.current ?? presentarRef.current ?? tituloDispositivoRef.current)?.focus();
      },
    });
  }, [
    control,
    dispositivo,
    narrador,
    actualizarLetra,
    dejarDeAtender,
    enfocarCajetin,
    esElCajetin,
    hayAvanceDelCajetin,
    nuevoPedido,
    areaEscrituraRef,
    celdaRef,
    celdaVirtualRef,
    comparacionRef,
    ejercicioRef,
    interrumpidoRef,
    interrupcionesRef,
    lectorRef,
    letraRef,
    presentarRef,
    tecladoRef,
    tituloDispositivoRef,
  ]);
}
