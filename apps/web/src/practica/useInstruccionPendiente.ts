import { useCallback, useEffect, useRef, type RefObject } from 'react';
import {
  cambiarSonidos as cambiarSonidosDelCajetin,
  instruccionDelPaso,
  seOyo,
  type EstadoCajetin,
  type MensajeCajetin,
} from '@braille/core';
import { noConfirmoQueBajo } from '../narracion/guion';
import { decirDelCajetin, unir } from '../narracion/guion-cajetin';
import type { Narrador, OpcionesMensaje } from '../narracion/narrador';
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
 * oír. No guarda qué decir, salvo cómo le fue, que el estado no tiene: se arma al decirla, con el estado
 * de ese momento. Las confirmaciones van aparte y no se vuelven a pedir: vale la última.
 *
 * Solo se va de cuatro formas: se cumplió, otra la reemplaza, se olvida (`olvidarPendiente`), o se calló todo. En
 * la última se queda, pero no habla sola: la retoma lo próximo que pida la persona o `renovarPendiente`.
 */
interface Pendiente {
  /**
   * Lo que trae el paso, solo para la primera vez y si no faltaba nada: con la celda sin responder, alternar entre
   * las opciones dice solo la opción (caso 461). Después, o si es null, sale del estado.
   */
  dice: readonly MensajeCajetin[] | null;
  /** Cómo le fue, si todavía no llega a la persona: va delante, en el mismo mensaje. */
  resultado: MensajeCajetin | null;
  /** Lo acaba de responder: sale enseguida, después de su tono. Solo vale la primera vez que se dice. */
  reciente: Reciente | null;
  /** Mientras no se publique, los botones de puntos no cuentan (casos 345 y 356). */
  protege: boolean;
  /** La voz dice el resultado, y la instrucción que falta no lo debe cortar: espera a que termine. */
  seOyeElResultado: boolean;
  /** El resultado salió solo, sin decir qué hacer: con el lector, lo que sigue no lo borra antes de que lo tome. */
  trasElResultado: boolean;
  /** La de lo que se narró la última vez: qué espera a qué. */
  prioridad: OpcionesMensaje['prioridad'];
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

interface Reciente {
  /** Lo que tarda en salir el texto: deja oír el tono (RF-36). */
  esperaMs: number;
}

/** Lo que pide un paso a la instrucción que lo presenta. */
interface PedidoDeInstruccion {
  cambiaElPaso: boolean;
  /** Lo que el paso dice que hay que hacer. Vacío: sale del estado. */
  dice?: readonly MensajeCajetin[];
  /** Cómo le fue, cuando el estado no lo conserva: el error al buscar, y todo lo del dictado. */
  resultado?: MensajeCajetin | null;
  /** El paso sale de una respuesta. */
  reciente?: Reciente | null;
  /** El paso es un aviso: lo que sigue sale cuando se termine de oír. */
  espera?: boolean;
  /** El paso mueve la celda: lo que se iba a decir de cómo quedó ya no importa. */
  mueve?: boolean;
  /** Dice que se puede pulsar un botón de puntos: si el paso es nuevo, antes de publicarse no cuenta (caso 466). */
  abreLosBotones?: boolean;
  /** Dirá que la celda no respondió, y todavía no se sabe: hasta entonces los botones no cuentan (caso 461). */
  sinSaberQueFallo?: boolean;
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
      if (pendiente.publicado || pendiente.seOyeElResultado) return; // se está oyendo
      const { resultado, reciente } = pendiente;
      const instruccion = pendiente.dice ?? instruccionDelPaso(actual.estado);
      pendiente.dice = null;
      // El resultado ya invita a tocar otra vez, si se puede: la invitación sobra.
      const dice =
        resultado === null
          ? instruccion
          : [resultado, ...instruccion.filter(({ tipo }) => tipo !== 'buscar')];
      if (dice.length === 0) return; // sale cuando la celda se resuelva
      const faltaraLaInstruccion = instruccion.length === 0;
      const { texto: queHacer, ...marcas } = pendiente.avisado
        ? { texto: noConfirmoQueBajo(false), daLaRespuesta: false, sobreLaCelda: true }
        : decirDelCajetin(dice, actual.estado.celda.estado);
      const texto = unir(primero, queHacer);
      pendiente.texto = texto;
      pendiente.reciente = null;
      // Dicho otra vez, no corta la confirmación que lo quitó.
      pendiente.prioridad = reciente ? 'resultado' : 'consigna';
      let salio = false;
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
        ...reciente,
        prioridad: pendiente.prioridad,
        delCajetin: true,
        // El nombre del control no corta un aviso, porque lo que sigue espera a que se oiga (P62), ni un resultado,
        // ni que la celda no bajó, con su consigna (caso 428).
        elNombreLoEspera:
          pendiente.espera || resultado !== null || dice.some(({ tipo }) => tipo === 'noBajo'),
        dejaTomarLoEscrito: pendiente.trasElResultado,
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
          salio = true;
          ultimaRef.current = texto;
          if (presenta) alPresentar();
          if (!esEsta()) return;
          const { estado, esActual } = cajetinRef.current!;
          const oido = seOyo(estado, dice);
          if (oido !== estado) guardar(oido, esActual);
          pendiente.resultado = null;
          if (faltaraLaInstruccion) {
            pendiente.texto = null;
            pendiente.trasElResultado = true;
            // Como `resultado`, el narrador ya lo deja terminar. Si no, la instrucción lo cortaría con la voz.
            pendiente.seOyeElResultado = narrador.usaVoz && pendiente.prioridad !== 'resultado';
            pendiente.prioridad = 'consigna';
            otraVez();
            return;
          }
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
          if (!sono && !salio) otraVez();
        },
        ...(faltaraLaInstruccion && {
          alTerminarDeOirse: () => {
            if (!esEsta()) return;
            pendiente.seOyeElResultado = false;
            if (pendiente.silencios === narrador.silencios) decirPendiente();
          },
        }),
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
      pendiente.seOyeElResultado = false;
      pendiente.tonoSono = false;
      pendiente.publicado = false;
      pendiente.texto = null;
    }
    return true;
  }, [cajetinRef, enCurso, interrumpidoRef, narrador]);

  /**
   * Se calló todo con algo por oír, y nadie lo va a decir si no se pide. Nada de lo que se haga entonces cuenta
   * ni elige: lo que pide es oírlo (caso 421).
   */
  const faltaLoCallado = useCallback(
    () => pendienteRef.current !== null && enCurso() === null,
    [enCurso],
  );

  /** Dice lo que se calló. Devuelve false si no había nada. */
  const retomarLoCallado = useCallback((): boolean => {
    if (!faltaLoCallado() || !renovarPendiente()) return false;
    decirPendiente();
    return true;
  }, [decirPendiente, faltaLoCallado, renovarPendiente]);

  /**
   * Pidió algo que repite el paso o que sigue en él. Si la celda todavía se mueve, no hay nada que decir, y sin
   * esto el `ack` llegaría callado y el paso se podría saltar (caso 421). Después va `decirLoRenovado`.
   */
  const pedirConLaCeldaEnCamino = useCallback(
    (estado: EstadoCajetin) => {
      if (instruccionDelPaso(estado).length === 0) renovarPendiente();
    },
    [renovarPendiente],
  );

  /** Lo que se renovó y el paso no dijo sale ahora: el resultado de un error no espera a la celda. */
  const decirLoRenovado = useCallback(() => {
    if (enCurso()?.texto === null) decirPendiente();
  }, [decirPendiente, enCurso]);

  /** La voz deja de decir la última instrucción: la persona ya siguió adelante. */
  const cortarLaUltima = useCallback(() => {
    const ultima = ultimaRef.current;
    if (ultima !== null && narrador.estaDiciendo(ultima)) narrador.retirar(ultima);
  }, [narrador]);

  /**
   * Falta decir la instrucción del paso, ya guardado. Reemplaza a la anterior: conserva lo que le faltaba, y su
   * mensaje se retira, para que no se diga dos veces. Cómo le fue se conserva aunque se callara todo, pero solo
   * mientras se siga en ese ejercicio o en su final.
   */
  const pedirInstruccion = useCallback(
    ({
      cambiaElPaso,
      abreLosBotones = false,
      dice = [],
      resultado = null,
      reciente = null,
      espera = false,
      mueve = false,
      sinSaberQueFallo = false,
      cortaLoQueSuena = false,
    }: PedidoDeInstruccion) => {
      const anterior = pendienteRef.current;
      const anunciado = porPublicar();
      const faltaQueNoBajo = enCurso()?.noBajo === true;
      const { estado } = cajetinRef.current!;
      const { momento, enPausa } = estado;
      const valeElDeAntes =
        !enPausa &&
        (['dictado', 'final'].includes(momento.tipo) ||
          (momento.tipo === 'buscar' && momento.fase !== 'aviso'));
      const loDiraLaCelda = instruccionDelPaso(estado).length === 0;
      // Puede ser el de antes de que se callara todo: también falta, aunque nadie lo esté anunciando.
      const porDecir = resultado ?? (valeElDeAntes ? (anterior?.resultado ?? null) : null);
      const faltaba = anunciado !== null || porDecir !== null;
      pendienteRef.current = {
        dice: dice.length === 0 || faltaba ? null : dice,
        resultado: porDecir,
        reciente,
        protege:
          porDecir !== null ||
          mueve ||
          loDiraLaCelda ||
          (abreLosBotones && cambiaElPaso) ||
          sinSaberQueFallo ||
          anunciado?.protege === true,
        seOyeElResultado: false,
        trasElResultado: anunciado?.trasElResultado === true,
        prioridad: 'consigna',
        // Se hereda aunque se callara todo: no se elige una opción antes de oírla (caso 421).
        retiene: cambiaElPaso || anterior?.retiene === true,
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
      if (cortaLoQueSuena) cortarLaUltima();
      // Ya no hay un aviso detrás del que decirlo: sale como en el resto del módulo.
      return { faltaQueNoBajo: faltaQueNoBajo && !espera && !mueve };
    },
    [cajetinRef, cortarLaUltima, enCurso, entregarAviso, narrador, porPublicar],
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

  /**
   * La celda se resolvió con el resultado de un error todavía por oírse. Devuelve true si no hay que pedir la
   * instrucción: sale sola después de él. Si la celda falló y el resultado no ha salido, los dos van juntos.
   */
  const saldraTrasElResultado = useCallback(
    (confirmo: boolean): boolean => {
      const pendiente = porPublicar();
      if (pendiente === null) return false;
      return pendiente.seOyeElResultado || (confirmo && pendiente.resultado !== null);
    },
    [porPublicar],
  );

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

  /**
   * Lo mismo que `olvidarPendiente`, sin tocar lo que suena ni lo que espera: lo retira quien llama. Va antes de
   * callarla, porque el aviso de que se cortó llega en ese momento y la diría otra vez.
   */
  const soltarPendiente = useCallback(() => void (pendienteRef.current = null), []);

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
    faltaLoCallado,
    retomarLoCallado,
    pedirConLaCeldaEnCamino,
    decirLoRenovado,
    pedirInstruccion,
    anotarQueNoBajo,
    saldraTrasElResultado,
    seEstaDiciendo,
    repetirLaCortada,
    soltarPendiente,
    olvidarPendiente,
  };
}
