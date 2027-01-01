import { useCallback, useEffect, useRef, type RefObject } from 'react';
import {
  cambiarSonidos as cambiarSonidosDelCajetin,
  instruccionDelPaso,
  type EstadoCajetin,
} from '@braille/core';
import { decirDelCajetin, unir } from '../narracion/guion-cajetin';
import type { Narrador } from '../narracion/narrador';
import { ESPERA_DEL_TONO_MS, type Sonidos } from '../sonido/sonidos';
import type { CajetinEnCurso } from './useCajetin';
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
}

/**
 * La instrucción del paso, mientras no llegue a la persona. No guarda su texto: se arma al decirla, con el estado
 * de ese momento. Las confirmaciones van aparte y no se vuelven a pedir: vale la última.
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
}: PartesDeLaInstruccion) {
  /** null si la instrucción del paso ya llegó a la persona. */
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
      const dice = instruccionDelPaso(actual.estado);
      if (dice.length === 0) return; // sale cuando la celda se resuelva
      const armado = decirDelCajetin(dice, actual.estado.celda.estado);
      const { daLaRespuesta, sobreLaCelda } = armado;
      const texto = unir(primero, pendiente.antes, armado.texto);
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
        sobreLaCelda,
        daLaRespuesta,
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
          if (esEsta()) pendienteRef.current = null;
        },
        alResolver: (sono) => {
          if (!sono) otraVez();
        },
      });
    },
    [alPresentar, cajetinRef, guardar, interrumpidoRef, narrador, sonidos],
  );

  /** La instrucción del paso está por decirse, y nadie calló todo desde que se pidió. */
  const porPublicar = useCallback((): Pendiente | null => {
    const pendiente = pendienteRef.current;
    return pendiente?.silencios === narrador.silencios ? pendiente : null;
  }, [narrador]);

  /**
   * Vuelve a faltar la instrucción que se canceló al callar todo: después de eso, la persona pidió algo. El tono
   * que la presentaba ya no vale: suena otra vez. Devuelve false si no falta nada.
   */
  const renovarPendiente = useCallback((): boolean => {
    const pendiente = pendienteRef.current;
    if (pendiente === null || !cajetinRef.current?.esActual || interrumpidoRef.current)
      return false;
    if (porPublicar() === null) {
      pendiente.silencios = narrador.silencios;
      pendiente.tonoSono = false;
    }
    return true;
  }, [cajetinRef, interrumpidoRef, narrador, porPublicar]);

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
   * Falta decir la instrucción del paso. Si el paso cambió, `antes` va en el mismo mensaje. Si es el mismo,
   * conserva lo que faltaba de la anterior.
   */
  const pedirInstruccion = useCallback(
    ({ cambiaElPaso, antes = '' }: { cambiaElPaso: boolean; antes?: string }) => {
      const anunciado = porPublicar();
      pendienteRef.current = {
        antes: cambiaElPaso ? antes : (anunciado?.antes ?? ''),
        retiene: cambiaElPaso || anunciado?.retiene === true,
        tonoSono: false,
        silencios: narrador.silencios,
        intento: 0,
      };
    },
    [narrador, porPublicar],
  );

  /** La voz del sitio dice ahora la última instrucción. */
  const seEstaDiciendo = useCallback(
    () => ultimaRef.current !== null && narrador.estaDiciendo(ultimaRef.current),
    [narrador],
  );

  /** Se cortó mientras se oía: se dice otra vez, sin su tono. Si falta otra, esa sale sola. */
  const repetirLaCortada = useCallback(() => {
    if (pendienteRef.current !== null) return;
    const { silencios } = narrador;
    pendienteRef.current = { antes: '', retiene: false, tonoSono: true, silencios, intento: 0 };
    decirPendiente();
  }, [decirPendiente, narrador]);

  /** Ya no hace falta decirla: se interrumpió el dispositivo o se eligió otro módulo. */
  const olvidarPendiente = useCallback(() => void (pendienteRef.current = null), []);

  return {
    decirPendiente,
    porPublicar,
    renovarPendiente,
    pedirConLaCeldaEnCamino,
    pedirInstruccion,
    seEstaDiciendo,
    repetirLaCortada,
    olvidarPendiente,
  };
}
