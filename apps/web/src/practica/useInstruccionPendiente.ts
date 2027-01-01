import { useCallback, useEffect, useRef, type RefObject } from 'react';
import {
  cambiarSonidos as cambiarSonidosDelCajetin,
  instruccionDelPaso,
  seOyoLaInvitacion,
  type EstadoCajetin,
} from '@braille/core';
import { noConfirmoQueBajo } from '../narracion/guion';
import { decirDelCajetin, unir } from '../narracion/guion-cajetin';
import type { Narrador } from '../narracion/narrador';
import { ESPERA_DEL_TONO_MS, type Sonidos } from '../sonido/sonidos';
import type { CajetinEnCurso } from './useCajetin';
import type { Celda } from './useCelda';
import type { EstadoDelDispositivo } from './useDispositivo';

interface PartesDeLaInstruccion {
  narrador: Narrador;
  sonidos: Sonidos;
  interrumpidoRef: EstadoDelDispositivo['interrumpidoRef'];
  /** El avance es de `useCajetin`: aquí se lee, y se guarda solo si el tono no se pudo oír. */
  cajetinRef: Readonly<RefObject<CajetinEnCurso | null>>;
  guardar: (estado: EstadoCajetin, esActual: boolean) => void;
  /** Llegó a la persona la presentación de un punto. */
  alPresentar: () => void;
  /** Terminó la espera de lectura de un aviso: sale lo que sigue. */
  alCumplirLaEspera: () => void;
  entregarAviso: Celda['entregarAviso'];
}

/**
 * La instrucción del paso, mientras no llegue a la persona o, si es un aviso con espera, mientras no se termine de
 * oír. No guarda qué decir: se arma al decirla, con el estado de ese momento. Las confirmaciones van aparte y no se
 * vuelven a pedir: vale la última.
 *
 * Solo se va de cuatro formas: se cumplió, otra la reemplaza, se olvida (`olvidarPendiente`), o se calló todo. En
 * la última se queda, pero no habla sola: la retoma lo próximo que pida la persona o `renovarPendiente`.
 */
interface Pendiente {
  /** Se dice antes, en el mismo mensaje. */
  antes: string;
  /** El paso cambió: hasta que se publique, Siguiente y Confirmar no lo dejan atrás (caso 421). */
  retiene: boolean;
  /** Su tono ya sonó: si falta el texto, sale solo el texto (caso 340). */
  tonoSono: boolean;
  /** `narrador.silencios` de cuando se pidió: si después se calló todo, ya no se dice (salvo `renovarPendiente`). */
  silencios: number;
  /** Cuántas veces se ha narrado: solo la última cuenta. */
  intento: number;
  /** Lo que se narró la última vez, para retirarlo; null si todavía no se ha podido decir nada. */
  texto: string | null;
  /** Llegó a la persona. Solo sigue aquí si tiene que terminar de oírse. */
  publicado: boolean;
  /** La celda no se mueve hasta que se termine de oír: al cumplirse se llama a `alCumplirLaEspera`. */
  espera: boolean;
  /** La celda no confirmó que bajó: se dice después del aviso, y la espera acaba con eso (caso 338). */
  noBajo: boolean;
  /** El aviso ya se oyó: falta solo que la celda no confirmó que bajó. */
  avisado: boolean;
}

/** Lo que pide un paso a la instrucción que lo presenta. */
interface PedidoDeInstruccion {
  cambiaElPaso: boolean;
  /** Va delante, en el mismo mensaje, si el paso cambió. */
  antes?: string;
  /** El paso es un aviso: lo que sigue sale cuando se termine de oír. */
  espera?: boolean;
  /** El paso mueve la celda: lo que se iba a decir de cómo quedó ya no importa. */
  mueve?: boolean;
  /** La persona usó un control: lo que la voz diga del paso anterior se corta. */
  cortaLoQueSuena?: boolean;
}

/**
 * Lo que falta decir en el paso del módulo 0 (RF-44): su dueño es este hook, y desde fuera solo se cambia con
 * las funciones que devuelve. Se ocupa de que llegue a la persona aunque otro mensaje la quite.
 */
export function useInstruccionPendiente({
  narrador,
  sonidos,
  interrumpidoRef,
  cajetinRef,
  guardar,
  alPresentar,
  alCumplirLaEspera,
  entregarAviso,
}: PartesDeLaInstruccion) {
  /** null si la instrucción del paso ya llegó a la persona, y no hay que esperar a que termine de oírse. */
  const pendienteRef = useRef<Pendiente | null>(null);
  /** El texto de la última instrucción que llegó a la persona. */
  const ultimaRef = useRef<string | null>(null);
  // Lo que esperaba para decirse otra vez no sale con la práctica ya fuera de la página.
  useEffect(() => () => void (pendienteRef.current = null), []);

  /**
   * Dice qué hacer en el paso, si falta, en un solo mensaje. Si otro lo quita antes de que llegue a la persona, se
   * arma otra vez con el estado de ese momento: un ajuste, un módulo cerrado, otro modo o un aviso no pueden dejar
   * el paso sin instrucción. `primero` es lo que se confirma en el mismo mensaje: eso no se vuelve a decir.
   */
  const decirPendiente = useCallback(
    function decirPendiente(primero = '') {
      const pendiente = pendienteRef.current;
      const actual = cajetinRef.current;
      if (pendiente === null || !actual?.esActual || interrumpidoRef.current) return;
      if (pendiente.publicado) return; // se está oyendo
      const dice = instruccionDelPaso(actual.estado);
      if (dice.length === 0) return; // sale cuando la celda se resuelva
      const { texto: queHacer, ...marcas } = pendiente.avisado
        ? { texto: noConfirmoQueBajo(false), daLaRespuesta: false, sobreLaCelda: true }
        : decirDelCajetin(dice, actual.estado.celda.estado);
      const texto = unir(primero, pendiente.antes, queHacer);
      pendiente.texto = texto;
      const presenta = dice.some(({ tipo }) => tipo === 'presentar');
      const sonido = dice.find((mensaje) => mensaje.tipo === 'sonido');
      const intento = (pendiente.intento += 1);
      const esEsta = () => pendienteRef.current === pendiente && pendiente.intento === intento;
      /** Un instante después: lo que la quitó se está narrando ahora, y sale primero. */
      const otraVez = (antes?: () => void) =>
        window.setTimeout(() => {
          if (!esEsta() || pendiente.silencios !== narrador.silencios) return;
          antes?.();
          decirPendiente();
        }, 0);
      narrador.narrar(texto, {
        ...marcas,
        // El nombre del control no corta un aviso: lo que sigue espera a que se oiga (P62).
        elNombreLoEspera: pendiente.espera,
        ...(sonido &&
          !pendiente.tonoSono && {
            // El tono suena justo antes de su texto. La espera da tiempo a reemplazarlo si no sonó: no se habla
            // de un sonido que no se oyó (caso 465). Los sonidos siguen activados, por si fue un momento.
            alLlegarSuTurno: () => {
              pendiente.tonoSono = sonidos.tono(sonido.cual === 'acierto' ? 'acierto' : 'otra vez');
              if (!pendiente.tonoSono) {
                otraVez(() => {
                  const { estado } = cajetinRef.current!;
                  guardar(cambiarSonidosDelCajetin(estado, false).estado, true);
                });
              }
              return ESPERA_DEL_TONO_MS;
            },
          }),
        alPublicar: () => {
          ultimaRef.current = texto;
          if (presenta) alPresentar();
          if (!esEsta()) return;
          const { estado, esActual } = cajetinRef.current!;
          if (dice.some(({ tipo }) => tipo === 'buscar'))
            guardar(seOyoLaInvitacion(estado), esActual);
          if (!pendiente.espera) {
            pendienteRef.current = null;
            return;
          }
          pendiente.publicado = true;
          pendiente.retiene = false;
          if (pendiente.avisado) pendiente.noBajo = false;
        },
        alResolver: (sono) => {
          // Si la voz falla, el texto queda escrito: se publicó, aunque no haya sonado.
          if (!sono && !pendiente.publicado) otraVez();
        },
        ...(pendiente.espera && {
          alTerminarDeOirse: (como) => {
            if (!esEsta() || pendiente.silencios !== narrador.silencios) return;
            if (como === 'terminó' && !pendiente.noBajo) {
              pendienteRef.current = null;
              alCumplirLaEspera();
              return;
            }
            pendiente.publicado = false;
            pendiente.tonoSono = true;
            if (como === 'cortado') {
              otraVez(); // la espera empieza de nuevo
              return;
            }
            pendiente.avisado = true;
            decirPendiente();
          },
        }),
      });
    },
    [alCumplirLaEspera, alPresentar, cajetinRef, guardar, interrumpidoRef, narrador, sonidos],
  );

  /** La instrucción del paso está por decirse o, si es un aviso, oyéndose; y nadie calló todo desde que se pidió. */
  const enCurso = useCallback((): Pendiente | null => {
    const pendiente = pendienteRef.current;
    return pendiente?.silencios === narrador.silencios ? pendiente : null;
  }, [narrador]);

  /** Como `enCurso`, solo mientras no llegue a la persona. */
  const porPublicar = useCallback((): Pendiente | null => {
    const pendiente = enCurso();
    return pendiente?.publicado === false ? pendiente : null;
  }, [enCurso]);

  /**
   * Vuelve a faltar la instrucción que se canceló al callar todo: después de eso, la persona pidió algo. El tono
   * que la presentaba ya no vale: suena otra vez. Devuelve false si no falta nada.
   */
  const renovarPendiente = useCallback((): boolean => {
    const pendiente = pendienteRef.current;
    if (pendiente === null || !cajetinRef.current?.esActual || interrumpidoRef.current)
      return false;
    if (enCurso() === null) {
      pendiente.silencios = narrador.silencios;
      pendiente.tonoSono = false;
      pendiente.publicado = false;
    }
    return true;
  }, [cajetinRef, enCurso, interrumpidoRef, narrador]);

  /**
   * Pidió algo que repite el paso o que sigue en él. Si la celda todavía se mueve, no hay nada que decir, y sin
   * esto el `ack` llegaría callado y el paso se podría saltar (caso 421).
   */
  const pedirConLaCeldaEnCamino = useCallback(
    (estado: EstadoCajetin) => {
      if (instruccionDelPaso(estado).length === 0) renovarPendiente();
    },
    [renovarPendiente],
  );

  /**
   * Falta decir la instrucción del paso. Reemplaza a la anterior: si el paso es el mismo, conserva lo que le
   * faltaba, y su mensaje se retira, para que no se diga dos veces.
   */
  const pedirInstruccion = useCallback(
    ({
      cambiaElPaso,
      antes = '',
      espera = false,
      mueve = false,
      cortaLoQueSuena = false,
    }: PedidoDeInstruccion) => {
      const anterior = pendienteRef.current;
      const anunciado = porPublicar();
      const faltaQueNoBajo = enCurso()?.noBajo === true;
      pendienteRef.current = {
        antes: cambiaElPaso ? antes : (anunciado?.antes ?? ''),
        retiene: cambiaElPaso || anunciado?.retiene === true,
        tonoSono: false,
        silencios: narrador.silencios,
        intento: 0,
        texto: null,
        publicado: false,
        espera,
        noBajo: espera && !mueve && (entregarAviso() || faltaQueNoBajo),
        avisado: false,
      };
      // Después de reemplazarla: el aviso de que se cortó llega dentro de `retirar`.
      if (anterior !== null && anterior.texto !== null) narrador.retirar(anterior.texto);
      const ultima = ultimaRef.current;
      if (cortaLoQueSuena && ultima !== null && narrador.estaDiciendo(ultima)) {
        narrador.retirar(ultima);
      }
      // Ya no hay un aviso detrás del que decirlo: sale como en el resto del módulo.
      return { faltaQueNoBajo: faltaQueNoBajo && !espera && !mueve };
    },
    [enCurso, entregarAviso, narrador, porPublicar],
  );

  /**
   * La celda no confirmó que bajó. Devuelve true si se dirá después del aviso que se está oyendo (caso 338).
   */
  const anotarQueNoBajo = useCallback((): boolean => {
    const pendiente = enCurso();
    if (pendiente?.espera !== true) return false;
    pendiente.noBajo = true;
    return true;
  }, [enCurso]);

  /** La voz del sitio dice ahora la última instrucción. */
  const seEstaDiciendo = useCallback(
    () => ultimaRef.current !== null && narrador.estaDiciendo(ultimaRef.current),
    [narrador],
  );

  /** Se cortó mientras se oía: se dice otra vez, sin su tono. Si falta otra, esa sale sola. */
  const repetirLaCortada = useCallback(() => {
    if (pendienteRef.current !== null) return;
    pedirInstruccion({ cambiaElPaso: false });
    pendienteRef.current!.tonoSono = true;
    decirPendiente();
  }, [decirPendiente, pedirInstruccion]);

  /** Ya no hace falta decirla: se interrumpió el dispositivo o se eligió otro módulo. */
  const olvidarPendiente = useCallback(() => {
    const anterior = pendienteRef.current;
    pendienteRef.current = null;
    if (anterior !== null && anterior.texto !== null) narrador.retirar(anterior.texto);
  }, [narrador]);

  return {
    decirPendiente,
    enCurso,
    porPublicar,
    renovarPendiente,
    pedirConLaCeldaEnCamino,
    pedirInstruccion,
    anotarQueNoBajo,
    seEstaDiciendo,
    repetirLaCortada,
    olvidarPendiente,
  };
}
