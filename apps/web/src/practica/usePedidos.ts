import { useCallback, useRef } from 'react';
import type { Mascara, Signo } from '@braille/core';
import * as guion from '../narracion/guion';
import type { OrigenAcorde } from '../narracion/guion';
import type { Narrador, OpcionesMensaje } from '../narracion/narrador';

/**
 * Tras un error la celda muestra la letra correcta para compararla con la que se escribió (RF-16). La
 * comparación dura hasta que la celda baja para el nuevo intento o se pide otra letra.
 */
export interface Comparacion {
  letra: Signo;
  /** Con qué se escribió: decide cómo se vuelve a intentar. */
  origen: OrigenAcorde;
  /**
   * - `invitando`: la letra sube o la invitación todavía no se oye. Un botón se ignora.
   * - `lista`: el primer botón, tecla o punto virtual empieza el nuevo intento.
   * - `bajando`: la celda baja para el nuevo intento. Un botón se ignora.
   */
  fase: 'invitando' | 'lista' | 'bajando';
  /** El nuevo intento empezó al marcar un punto virtual: ya se está escribiendo, no hay que pedirlo. */
  yaEscribe: boolean;
  /** Lo que no llegó a oírse sin que se pidiera otra cosa: se repite al cambiar de modo. */
  porDecir: { texto: string; daLaRespuesta: boolean } | null;
  /** Confirmación de un ajuste que se cambió antes de la invitación: sale justo antes de ella. */
  confirmacion: string | null;
  /** Celda virtual que se envió: se evalúa cuando la celda termine de bajar. */
  envio: Mascara | null;
  /** Ya se volvió a levantar tras una interrupción: no se hace dos veces, para no entrar en un ciclo. */
  restaurada: boolean;
}

/**
 * Qué fue lo último que se pidió, qué letra se levanta y cuál se compara. Aquí se decide qué deja de valer
 * cuando se pide otra cosa. `comparacionRef` la cambian también la respuesta, la conexión, los ajustes, la
 * escritura en pantalla y la elección de módulo o de letra.
 */
export function usePedidos(narrador: Narrador) {
  const anunciar = useCallback(
    (texto: string, opciones?: OpcionesMensaje) => narrador.narrar(texto, opciones),
    [narrador],
  );

  /** La letra que se levanta para tocarla y que todavía no se narra: se presenta o se muestra (RF-06). */
  const levantandoRef = useRef<{ pedido: number; para: 'presentar' | 'mostrar' } | null>(null);
  /** null si no se está comparando la letra correcta (RF-16). */
  const comparacionRef = useRef<Comparacion | null>(null);

  /**
   * Número de lo último que se pidió: una orden a la celda, otra letra, otro módulo o repetir. Lo
   * que se pidió antes ya no se narra (RF-18), y la invitación a tocar lo que la celda mostraba se
   * calla o se retira (RF-04). La comparación sigue y el nuevo intento queda disponible: ningún pedido
   * deja sorda la escritura (RF-16). Con `dejaTerminarElAviso`, lo pedido no mueve la celda y deja terminar el
   * aviso de que no confirmó que bajó: es para salir del módulo 0.
   */
  const pedidoRef = useRef(0);
  const nuevoPedido = useCallback(
    ({ dejaTerminarElAviso = false } = {}) => {
      narrador.retirarInvitacion({ dejaTerminarElAviso });
      levantandoRef.current = null;
      if (comparacionRef.current) {
        Object.assign(comparacionRef.current, {
          fase: 'lista',
          yaEscribe: false,
          porDecir: null,
          confirmacion: null,
          envio: null,
        });
      }
      pedidoRef.current += 1;
      return pedidoRef.current;
    },
    [narrador],
  );

  /**
   * Durante la comparación, lo que se narra en lugar de la invitación termina diciendo cómo volver a la
   * letra pedida. Si se cambia de letra antes de que salga, ya no es cierto y se retira.
   */
  const anunciarYComoSeguir = useCallback(
    (texto: string, opciones: OpcionesMensaje = {}) => {
      const comparacion = comparacionRef.current;
      if (!comparacion) {
        anunciar(texto, opciones);
        return;
      }
      const como = guion.comoVolverAIntentar(comparacion.letra, comparacion.origen);
      const { siNoSuena } = opciones;
      anunciar(`${texto} ${como}`, {
        ...opciones,
        sobreElObjetivo: true,
        ...(siNoSuena !== undefined && { siNoSuena: `${siNoSuena} ${como}` }),
      });
    },
    [anunciar],
  );

  /**
   * Anuncia algo que se pidió y que no mueve la celda. Si la celda baja para un nuevo intento, sigue
   * bajando: lo que se diga cuando termine espera a que esto se oiga completo.
   */
  const anunciarSinMover = useCallback(
    (texto: string, opciones?: OpcionesMensaje) => {
      if (comparacionRef.current?.fase === 'bajando') {
        anunciar(texto, { ...opciones, prioridad: 'conexion' });
        return;
      }
      nuevoPedido();
      anunciarYComoSeguir(texto, opciones);
    },
    [anunciar, anunciarYComoSeguir, nuevoPedido],
  );

  return {
    anunciar,
    levantandoRef,
    comparacionRef,
    pedidoRef,
    nuevoPedido,
    anunciarYComoSeguir,
    anunciarSinMover,
  };
}

export type Pedidos = ReturnType<typeof usePedidos>;
