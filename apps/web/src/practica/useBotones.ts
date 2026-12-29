import { useCallback } from 'react';
import {
  LETRA_SIN_EMPEZAR,
  escrituraHabilitada,
  presionarBotones,
  puntosPulsados,
  puntosRecienMarcados,
  soltarBotones,
  type LetraEnCurso,
  type Mascara,
  type MomentoDeEscritura,
} from '@braille/core';
import type { AcordeEnCurso } from '@braille/device';
import * as guion from '../narracion/guion';
import type { Narrador } from '../narracion/narrador';
import type { Sonidos } from '../sonido/sonidos';
import type { Ajustes } from './useAjustes';
import type { Celda } from './useCelda';
import type { EjercicioEnCurso } from './useEjercicio';
import type { Entradas } from './useEntradas';
import type { Pedidos } from './usePedidos';
import type { Respuesta } from './useRespuesta';

interface PartesDeBotones {
  narrador: Narrador;
  sonidos: Sonidos;
  enCurso: EjercicioEnCurso;
  ajustes: Ajustes;
  pedidos: Pedidos;
  entradas: Entradas;
  celda: Celda;
  respuesta: Respuesta;
}

/** Los botones del dispositivo: qué cuenta, qué se ignora, qué suena y qué número se dice (RF-11). */
export function useBotones({
  narrador,
  sonidos,
  enCurso,
  ajustes,
  pedidos,
  entradas,
  celda,
  respuesta,
}: PartesDeBotones) {
  const { ejercicioRef, ultimaActividadRef } = enCurso;
  const { conNumerosRef, orientacionRef, segundosRef } = ajustes;
  const { anunciar, comparacionRef, levantandoRef } = pedidos;
  const { actualizarLetra, lectorRef, letraRef } = entradas;
  const { bajarAlEscribir } = celda;
  const { cerrarSiVencio, volverAIntentar } = respuesta;

  /**
   * Un roce de los botones mientras se levanta una letra para tocarla no es un pedido: ni marca ni calla
   * la narración (RF-18). Con la voz del sitio vale hasta que termina de decirla.
   */
  const esUnRoce = useCallback(
    () => levantandoRef.current !== null || narrador.diciendoPresentacion,
    [narrador, levantandoRef],
  );
  const momentoDeEscritura = useCallback(
    (): MomentoDeEscritura => ({
      contexto: { letra: ejercicioRef.current.objetivo, orientacion: orientacionRef.current },
      acepta: comparacionRef.current === null && !esUnRoce(),
      segundos: segundosRef.current,
    }),
    [esUnRoce, comparacionRef, ejercicioRef, orientacionRef, segundosRef],
  );

  /** La comparación que termina si ahora se presiona un botón; null si ese botón solo se ignora. */
  const comparacionQueTermina = useCallback(() => {
    const comparacion = comparacionRef.current;
    const empiezaUnGrupo = !letraRef.current.ignorado;
    return comparacion?.fase === 'lista' && empiezaUnGrupo && !esUnRoce() ? comparacion : null;
  }, [esUnRoce, comparacionRef, letraRef]);

  /** Llegó algo de los botones: devuelve false si no hay nada marcado. */
  const marcarConBotones = useCallback(
    (nueva: LetraEnCurso): boolean => {
      const antes = letraRef.current;
      actualizarLetra(nueva);
      if (nueva.marcados === 0) return false;
      const { progreso: avance, modulo: actual } = ejercicioRef.current;
      if (!escrituraHabilitada(avance, actual)) return true;
      // Desde el primer punto, Repetir relee la consigna, y las teclas apoyadas dejan de contar.
      ultimaActividadRef.current = 'instruccion';
      lectorRef.current?.descartar();
      bajarAlEscribir();
      if (conNumerosRef.current) {
        narrador.decirPuntos({
          nuevos: puntosRecienMarcados(antes, nueva),
          repetidos: puntosPulsados(antes, nueva).repetidos,
        });
      }
      return true;
    },
    [
      actualizarLetra,
      bajarAlEscribir,
      narrador,
      conNumerosRef,
      ejercicioRef,
      lectorRef,
      letraRef,
      ultimaActividadRef,
    ],
  );

  const manejarPulsadores = useCallback(
    (enCurso: AcordeEnCurso) => {
      // Al terminar el acorde o al interrumpirse llega vacío: lo atienden los otros avisos.
      if (enCurso.acorde === 0) return;
      cerrarSiVencio(); // el temporizador pudo atrasarse
      const comparacion = comparacionQueTermina();
      const antes = letraRef.current;
      const nueva = presionarBotones(antes, enCurso, momentoDeEscritura());
      const { progreso: avance, modulo: actual } = ejercicioRef.current;
      // Si suena, el botón contó. Con la escritura cerrada se marca, pero al soltar se rechaza.
      if (escrituraHabilitada(avance, actual)) sonidos.clic(puntosPulsados(antes, nueva));
      marcarConBotones(nueva);
      if (comparacion) volverAIntentar(comparacion);
    },
    [
      cerrarSiVencio,
      comparacionQueTermina,
      marcarConBotones,
      momentoDeEscritura,
      sonidos,
      volverAIntentar,
      ejercicioRef,
      letraRef,
    ],
  );

  /** Se soltaron todos los botones. Empieza la cuenta: la letra todavía no se evalúa. */
  const manejarAcorde = useCallback(
    (botones: Mascara) => {
      cerrarSiVencio();
      const comparacion = comparacionQueTermina(); // si se perdió el `press`
      const nueva = soltarBotones(
        letraRef.current,
        botones,
        momentoDeEscritura(),
        performance.now(),
      );
      const marco = marcarConBotones(nueva);
      if (comparacion) volverAIntentar(comparacion);
      if (!marco) return;
      const actual = ejercicioRef.current;
      if (escrituraHabilitada(actual.progreso, actual.modulo)) return;
      // Con la lectura sin terminar no se marca nada: se dice de una vez, sin esperar el cierre.
      actualizarLetra(LETRA_SIN_EMPEZAR);
      ultimaActividadRef.current = 'instruccion';
      anunciar(guion.escrituraCerrada(actual));
    },
    [
      actualizarLetra,
      anunciar,
      cerrarSiVencio,
      comparacionQueTermina,
      marcarConBotones,
      momentoDeEscritura,
      volverAIntentar,
      ejercicioRef,
      letraRef,
      ultimaActividadRef,
    ],
  );

  return { manejarPulsadores, manejarAcorde };
}

export type Botones = ReturnType<typeof useBotones>;
