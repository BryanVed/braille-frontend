import { useCallback, useRef, useState } from 'react';
import { escrituraHabilitada, type Mascara } from '@braille/core';
import { ErrorConexionCerrada } from '@braille/device';
import * as guion from '../narracion/guion';
import type { EstadoDelDispositivo } from './useDispositivo';
import type { EjercicioEnCurso } from './useEjercicio';
import type { Entradas } from './useEntradas';
import type { Pedidos } from './usePedidos';

export interface OpcionesMovimiento {
  /** Por defecto, anuncia que la celda no respondió. No se llama si se cerró la conexión. */
  alFallar?: (motivo: string) => void;
  /** No envía la orden si, al llegar su turno, la persona ya pidió otra cosa. */
  omitirSiVieja?: boolean;
}

interface PartesDeCelda {
  estadoDelDispositivo: EstadoDelDispositivo;
  enCurso: EjercicioEnCurso;
  pedidos: Pedidos;
  entradas: Entradas;
}

/** Lo que se le ordena a la celda, cómo quedó y qué se dice si no confirmó que bajó (RF-04, RF-16). */
export function useCelda({ estadoDelDispositivo, enCurso, pedidos, entradas }: PartesDeCelda) {
  const { dispositivo, interrumpidoRef, interrupcionesRef } = estadoDelDispositivo;
  const { ejercicioRef } = enCurso;
  const { anunciar, anunciarYComoSeguir, comparacionRef, levantandoRef, nuevoPedido, pedidoRef } =
    pedidos;
  const { celdaVirtualRef, descartarMarcados, letraRef, tecladoRef } = entradas;

  const [celdaLevantada, setCeldaLevantada] = useState<Mascara | null>(null);
  /** La última orden a la celda; termina bien aunque la orden falle. */
  const ultimaOrdenRef = useRef<Promise<unknown>>(Promise.resolve());
  /** Cuántas órdenes se han enviado: solo la última dice cómo queda la celda. */
  const enviadasRef = useRef(0);
  /**
   * Cómo está la celda según la última orden. `arriba` vale desde que se envía, porque la letra pudo
   * subir aunque la orden falle.
   */
  const celdaRef = useRef<'abajo' | 'arriba' | 'bajando' | 'sin confirmar'>('abajo');
  /** La celda no confirmó que bajó y falta decirlo. Deja de importar cuando se le ordena otra cosa. */
  const faltaAvisarRef = useRef(false);

  /**
   * Envía una orden a la celda. Si el dispositivo se interrumpió, la celda ya no muestra lo pedido: no
   * llama a nadie, porque lo explica el aviso de conexión (RF-04). Se comprueba aquí y no solo en el
   * adaptador porque la interrupción puede llegar entre que la orden se cumple y este código sigue.
   */
  const ordenarCelda = useCallback(
    async (
      mascara: Mascara,
      {
        alQuedarQuieta,
        alFallar,
        sigueVigente,
        sinNombrarla = false,
      }: {
        alQuedarQuieta?: () => void;
        alFallar: (motivo: string) => void;
        /** Si se indica, espera a la orden anterior y no envía esta si ya no hace falta. */
        sigueVigente?: () => boolean;
        /**
         * Levanta algo que las herramientas de prueba no deben describir: las formas del módulo 0 también
         * son letras, y no se nombran (caso 451).
         */
        sinNombrarla?: boolean;
      },
    ) => {
      const interrupciones = interrupcionesRef.current;
      const sinInterrupcion = () => interrupciones === interrupcionesRef.current;
      const anterior = ultimaOrdenRef.current;
      let numero = 0;
      const mover = async (): Promise<boolean> => {
        if (sigueVigente) {
          await anterior;
          if (!sigueVigente() || !sinInterrupcion()) return false;
        }
        numero = enviadasRef.current += 1;
        // Mientras el dispositivo vuelve, la orden se rechaza sin enviarse: la celda no cambia.
        if (!interrumpidoRef.current) celdaRef.current = mascara === 0 ? 'bajando' : 'arriba';
        faltaAvisarRef.current = false; // lo de la orden anterior ya no importa
        await (mascara === 0 ? dispositivo.limpiar() : dispositivo.mostrarCelda(mascara));
        return true;
      };
      const quedo = (como: 'abajo' | 'sin confirmar') => {
        if (mascara === 0 && numero === enviadasRef.current) celdaRef.current = como;
      };
      const orden = mover();
      ultimaOrdenRef.current = orden.catch(() => undefined);
      try {
        if (!(await orden)) return;
      } catch (error) {
        // Si se cerró la conexión o se reinició, el aviso de conexión ya lo explica.
        if (!sinInterrupcion() || error instanceof ErrorConexionCerrada) return;
        quedo('sin confirmar');
        alFallar((error as Error).message);
        return;
      }
      if (!sinInterrupcion()) return;
      quedo('abajo');
      setCeldaLevantada(sinNombrarla && mascara !== 0 ? null : mascara);
      alQuedarQuieta?.();
    },
    [dispositivo, interrumpidoRef, interrupcionesRef],
  );

  /**
   * Dice que la celda no confirmó que bajó. Sale después del resultado, sin cortar nada. Si no alcanza a
   * oírse, espera el resultado siguiente, mientras siga siendo cierto.
   */
  const avisarQueNoBajo = useCallback(() => {
    if (!faltaAvisarRef.current) return;
    faltaAvisarRef.current = false;
    // Vale cómo esté la escritura ahora, no cuando falló: se pudo cambiar de módulo entretanto.
    const { progreso: avance, modulo: actual } = ejercicioRef.current;
    anunciar(guion.noConfirmoQueBajo(escrituraHabilitada(avance, actual)), {
      prioridad: 'aviso',
      sobreLaCelda: true,
      elNombreLoEspera: true,
      alResolver: (sono) => {
        faltaAvisarRef.current = !sono && celdaRef.current === 'sin confirmar';
      },
    });
  }, [anunciar, ejercicioRef]);

  /** Falló una bajada que nadie espera: se dice ahora o, si se está escribiendo, tras el resultado. */
  const fallarEnSilencio = useCallback(() => {
    if (celdaRef.current !== 'sin confirmar') return; // después se pidió mover la celda
    faltaAvisarRef.current = true;
    // Va a subir una letra para tocarla, o el nuevo intento la bajará: si eso se cancela, se dice luego.
    if (levantandoRef.current !== null || comparacionRef.current !== null) return;
    const escribiendo =
      letraRef.current.marcados !== 0 ||
      tecladoRef.current.acorde !== 0 ||
      celdaVirtualRef.current !== 0;
    if (!escribiendo) avisarQueNoBajo();
  }, [avisarQueNoBajo, celdaVirtualRef, comparacionRef, letraRef, levantandoRef, tecladoRef]);

  /**
   * Mueve la celda porque se pidió. No dice nada si mientras tanto se pidió otra cosa: vale lo último
   * (RF-18). Lo que se marcaba con los botones se descarta: manda lo que se pidió.
   */
  const moverCelda = useCallback(
    (
      mascara: Mascara,
      alQuedarQuieta: () => void,
      {
        alFallar = (motivo) => anunciarYComoSeguir(`${guion.FALLO_DE_CELDA}: ${motivo}`),
        omitirSiVieja = false,
      }: OpcionesMovimiento = {},
    ) => {
      descartarMarcados();
      const pedido = nuevoPedido();
      const vigente = () => pedido === pedidoRef.current;
      return ordenarCelda(mascara, {
        alQuedarQuieta: () => vigente() && alQuedarQuieta(),
        alFallar: (motivo) => {
          if (vigente()) alFallar(motivo);
          else fallarEnSilencio(); // se pidió otra cosa
        },
        ...(omitirSiVieja && { sigueVigente: vigente }),
      });
    },
    [
      anunciarYComoSeguir,
      descartarMarcados,
      fallarEnSilencio,
      nuevoPedido,
      ordenarCelda,
      pedidoRef,
    ],
  );

  /**
   * Se empezó a escribir: baja lo que estaba arriba para tocarlo, porque podría ser la respuesta. No
   * suena nada, no detiene la escritura y ocurre una vez por cada letra que se levanta (RF-16).
   */
  const bajarAlEscribir = useCallback(() => {
    if (interrumpidoRef.current) return;
    if (celdaRef.current !== 'arriba' && levantandoRef.current === null) return;
    nuevoPedido();
    void ordenarCelda(0, { alFallar: fallarEnSilencio });
  }, [fallarEnSilencio, nuevoPedido, ordenarCelda, interrumpidoRef, levantandoRef]);

  return {
    celdaLevantada,
    setCeldaLevantada,
    celdaRef,
    faltaAvisarRef,
    avisarQueNoBajo,
    fallarEnSilencio,
    ordenarCelda,
    moverCelda,
    bajarAlEscribir,
  };
}

export type Celda = ReturnType<typeof useCelda>;
