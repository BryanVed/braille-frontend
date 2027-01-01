import { useCallback, useEffect, useRef, useState } from 'react';
import { escrituraHabilitada, type Mascara } from '@braille/core';
import { ErrorConexionCerrada } from '@braille/device';
import * as guion from '../narracion/guion';
import type { Narrador } from '../narracion/narrador';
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
  narrador: Narrador;
  estadoDelDispositivo: EstadoDelDispositivo;
  enCurso: EjercicioEnCurso;
  pedidos: Pedidos;
  entradas: Entradas;
}

/** Lo que se le ordena a la celda, cómo quedó y qué se dice si no confirmó que bajó (RF-04, RF-16). */
export function useCelda({
  narrador,
  estadoDelDispositivo,
  enCurso,
  pedidos,
  entradas,
}: PartesDeCelda) {
  const { dispositivo, interrumpidoRef, interrupcionesRef } = estadoDelDispositivo;
  const { ejercicioRef } = enCurso;
  const { anunciar, anunciarYComoSeguir, comparacionRef, levantandoRef, nuevoPedido, pedidoRef } =
    pedidos;
  const { celdaVirtual, celdaVirtualRef, letra, letraRef, teclado, tecladoRef } = entradas;
  const { descartarMarcados } = entradas;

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
   * La bajada que falló la ordenó el módulo 0: el aviso se vuelve a pedir hasta que se publique (caso 405).
   * Guarda `narrador.silencios` de cuando falló: si después se calló todo, ya no insiste. null si no insiste.
   */
  const insisteRef = useRef<number | null>(null);
  const insiste = useCallback(() => insisteRef.current === narrador.silencios, [narrador]);
  /** true con el módulo 0: el aviso no habla de escribir. */
  const sinEscrituraRef = useRef(false);
  /** El aviso está en el narrador, y todavía no llega a la persona. */
  const porPublicarRef = useRef(false);
  /** Cuántas veces se ha pedido el aviso: solo la última dice si falta. */
  const avisosRef = useRef(0);
  const reintentoRef = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(reintentoRef.current), []);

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
        insisteRef.current = null;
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
   * oírse, espera el resultado siguiente, mientras siga siendo cierto. Si la bajada la ordenó el módulo 0 no
   * hay resultado que esperar: se vuelve a pedir, quienquiera que lo haya quitado y en el módulo que sea. Así
   * nadie más tiene que recordarlo.
   */
  const avisarQueNoBajo = useCallback(
    function avisar({ siNoSeEscribe = false } = {}) {
      if (!faltaAvisarRef.current) return;
      // Va a subir una letra para tocarla, o el nuevo intento la bajará: si eso se cancela, se dice luego.
      const ocupada = levantandoRef.current !== null || comparacionRef.current !== null;
      const escribiendo =
        letraRef.current.marcados !== 0 ||
        tecladoRef.current.acorde !== 0 ||
        celdaVirtualRef.current !== 0;
      if (siNoSeEscribe && (ocupada || escribiendo)) return;
      faltaAvisarRef.current = false;
      const vuelveAPedirse = insiste();
      const numero = (avisosRef.current += 1);
      const interrupciones = interrupcionesRef.current;
      let publicado = false;
      porPublicarRef.current = true;
      // Vale cómo esté la escritura ahora, no cuando falló: se pudo cambiar de módulo entretanto.
      const { progreso: avance, modulo: actual } = ejercicioRef.current;
      const seEscribe = !sinEscrituraRef.current && escrituraHabilitada(avance, actual);
      anunciar(guion.noConfirmoQueBajo(seEscribe), {
        prioridad: 'aviso',
        sobreLaCelda: true,
        elNombreLoEspera: true,
        esperaConOtros: vuelveAPedirse,
        alPublicar: () => {
          publicado = true;
          if (numero === avisosRef.current) porPublicarRef.current = false;
        },
        alResolver: (sono) => {
          if (numero !== avisosRef.current) return; // ya se pidió otra vez
          porPublicarRef.current = false;
          const llego = vuelveAPedirse ? publicado : sono;
          faltaAvisarRef.current = !llego && celdaRef.current === 'sin confirmar';
          const sinInterrupcion = () =>
            interrupciones === interrupcionesRef.current && !interrumpidoRef.current;
          if (!insiste() || !faltaAvisarRef.current || !sinInterrupcion()) return;
          // Un instante después: lo que lo quitó se está narrando ahora, y sale primero.
          window.clearTimeout(reintentoRef.current);
          reintentoRef.current = window.setTimeout(() => {
            if (insiste() && sinInterrupcion()) avisar({ siNoSeEscribe: true });
          }, 0);
        },
      });
    },
    [
      anunciar,
      celdaVirtualRef,
      comparacionRef,
      ejercicioRef,
      insiste,
      interrumpidoRef,
      interrupcionesRef,
      letraRef,
      levantandoRef,
      tecladoRef,
    ],
  );

  /**
   * Falló una bajada que nadie espera: se dice ahora o, si se está escribiendo, tras el resultado. `insiste`:
   * la ordenó el módulo 0, aunque ya se practique otro.
   */
  const fallarEnSilencio = useCallback(
    ({ insiste: vuelveAPedirse = false } = {}) => {
      if (celdaRef.current !== 'sin confirmar') return; // después se pidió mover la celda
      faltaAvisarRef.current = true;
      if (vuelveAPedirse) insisteRef.current = narrador.silencios;
      avisarQueNoBajo({ siNoSeEscribe: true });
    },
    [avisarQueNoBajo, narrador],
  );

  // Lo escrito se puede descartar sin que haya un resultado que traiga el aviso (caso 405). Solo si la bajada la
  // ordenó el módulo 0: en las demás no cambia cuándo se dice.
  useEffect(() => {
    if (insiste() && !interrumpidoRef.current) avisarQueNoBajo({ siNoSeEscribe: true });
  }, [letra, teclado, celdaVirtual, avisarQueNoBajo, insiste, interrumpidoRef]);

  /**
   * Quien llama lo va a decir en su lugar: aquí se retira y ya no se vuelve a pedir. Devuelve false si no falta
   * decirlo. Solo para la bajada que ordenó el módulo 0 (caso 338).
   */
  const entregarAviso = useCallback((): boolean => {
    const falta = insiste() && (faltaAvisarRef.current || porPublicarRef.current);
    if (!falta) return false;
    avisosRef.current += 1;
    window.clearTimeout(reintentoRef.current);
    faltaAvisarRef.current = false;
    insisteRef.current = null;
    porPublicarRef.current = false;
    narrador.retirar(guion.noConfirmoQueBajo(false));
    return true;
  }, [insiste, narrador]);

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
    void ordenarCelda(0, { alFallar: () => fallarEnSilencio() });
  }, [fallarEnSilencio, nuevoPedido, ordenarCelda, interrumpidoRef, levantandoRef]);

  return {
    celdaLevantada,
    setCeldaLevantada,
    celdaRef,
    faltaAvisarRef,
    sinEscrituraRef,
    avisarQueNoBajo,
    fallarEnSilencio,
    entregarAviso,
    ordenarCelda,
    moverCelda,
    bajarAlEscribir,
  };
}

export type Celda = ReturnType<typeof useCelda>;
