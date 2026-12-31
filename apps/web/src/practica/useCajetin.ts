import { useCallback, useEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import {
  LETRA_SIN_EMPEZAR,
  PUNTOS,
  accionar as accionarEnElCajetin,
  cambiarOrientacion as orientarCajetin,
  cambiarSonidos as cambiarSonidosDelCajetin,
  empezarCajetin,
  ordenDeBuscar,
  ordenDeDictado,
  pausarCajetin,
  presionarPuntos,
  puntosDeBotones,
  reconectar,
  resolverCelda,
  siRozaLosBotones,
  soltarPuntos,
  volverAlCajetin,
  type AccionDeControl,
  type EstadoCajetin,
  type Mascara,
  type MensajeCajetin,
  type Orientacion,
  type OrdenesDelCajetin,
  type PasoCajetin,
} from '@braille/core';
import { SIN_ACORDE, type AcordeEnCurso } from '@braille/device';
import { SUELTE_LOS_BOTONES, soloListo } from '../narracion/guion';
import { TERMINO_LA_PRUEBA, decirDelCajetin, parteDe } from '../narracion/guion-cajetin';
import type { Narrador } from '../narracion/narrador';
import { ESPERA_DEL_TONO_MS, type Sonidos } from '../sonido/sonidos';
import type { Ajustes } from './useAjustes';
import type { Botones } from './useBotones';
import type { Celda } from './useCelda';
import type { EstadoDelDispositivo } from './useDispositivo';
import type { Entradas } from './useEntradas';
import type { Pedidos } from './usePedidos';

interface PartesDelCajetin {
  narrador: Narrador;
  sonidos: Sonidos;
  estadoDelDispositivo: EstadoDelDispositivo;
  ajustes: Ajustes;
  pedidos: Pedidos;
  entradas: Entradas;
  celda: Celda;
  botones: Botones;
}

/** El avance del módulo 0. `esActual` es false mientras se practica otro módulo. */
interface CajetinEnCurso {
  estado: EstadoCajetin;
  esActual: boolean;
}

/** Lo último que se narró; `publicado` si llegó a la persona. */
interface Dicho {
  dice: readonly MensajeCajetin[];
  estado: EstadoCajetin;
  antes: string;
  publicado: boolean;
}

interface OpcionesDePaso {
  /** Lleva el foco al encabezado aunque la persona lo tuviera fuera del módulo: lo acaba de elegir. */
  enfocar?: boolean;
  /** Se dice antes, en el mismo mensaje. */
  antes?: string;
}

const alAzar = () =>
  PUNTOS.map((punto) => ({ punto, orden: Math.random() }))
    .sort((a, b) => a.orden - b.orden)
    .map(({ punto }) => punto);

function sortearOrdenes(): OrdenesDelCajetin {
  const buscar = ordenDeBuscar(alAzar());
  return { buscar, dictado: ordenDeDictado(alAzar(), buscar, buscar.at(-1)!) };
}

/**
 * TEMPORAL: los ejercicios de buscar y de dictado todavía no están en la página. Mientras llegan, después de
 * los sonidos se vuelve al inicio del módulo. Al construirlos se borra esta función y nada más.
 */
function volverAlPrincipio({
  estado,
  dice,
  ...paso
}: PasoCajetin): PasoCajetin & { antes: string } {
  if (estado.momento.tipo !== 'buscar') return { ...paso, estado, dice, antes: '' };
  const inicio = empezarCajetin(estado);
  const { celda, grupos } = estado;
  const sinSonidos = dice.some((m) => m.tipo === 'avisoDeBuscar' && m.trasLaPrueba === true);
  return {
    ...paso,
    estado: { ...inicio.estado, celda, grupos },
    dice: inicio.dice,
    antes: sinSonidos ? TERMINO_LA_PRUEBA : '',
  };
}

/**
 * Módulo 0, «Conocer el cajetín» (RF-44): dueño de su avance. Las reglas están en `cajetin.ts`, de
 * `@braille/core`; aquí se cumple lo que ese archivo pide a quien lo llama: se publica lo que dice, se manda
 * lo que ordena a la celda, se le pasan los botones y se le avisa cuando vuelve el dispositivo.
 *
 * Mientras se practica otro módulo guarda el avance y sigue recibiendo los botones, pero no dice ni mueve
 * nada: la voz y la celda son del otro.
 */
export function useCajetin({
  narrador,
  sonidos,
  estadoDelDispositivo,
  ajustes,
  pedidos,
  entradas,
  celda,
  botones,
}: PartesDelCajetin) {
  const { interrumpidoRef, botonesSinSoltarRef } = estadoDelDispositivo;
  const { conSonidosRef, orientacionRef } = ajustes;
  const { comparacionRef, nuevoPedido } = pedidos;
  const { actualizarCeldaVirtual, actualizarLetra, descartarMarcados, lectorRef, setUltimoAcorde } =
    entradas;
  const { celdaRef, fallarEnSilencio, ordenarCelda, setCeldaLevantada } = celda;
  const { manejarPulsadores: pulsadoresDeLasLetras, manejarAcorde: acordeDeLasLetras } = botones;

  const [cajetin, setCajetin] = useState<CajetinEnCurso | null>(null);
  /** El avance al día para lo que llega antes del siguiente render. */
  const cajetinRef = useRef(cajetin);
  const guardar = useCallback((estado: EstadoCajetin, esActual: boolean) => {
    cajetinRef.current = { estado, esActual };
    setCajetin(cajetinRef.current);
  }, []);

  const seccionRef = useRef<HTMLElement>(null);
  const tituloRef = useRef<HTMLHeadingElement>(null);
  /** Encabezado de la lista de módulos: ahí va el foco al salir (caso 425). */
  const tituloDeModulosRef = useRef<HTMLHeadingElement>(null);
  /** Dónde estaba el foco cuando se interrumpió el dispositivo (caso 444). */
  const focoAnteriorRef = useRef<HTMLElement | null>(null);

  /** true cuando ya se presentó un punto: desde ahí hay avance que perder al salir (caso 406). */
  const presentadoRef = useRef(false);
  /** Cuántas órdenes ha dado este módulo: solo el resultado de la última cuenta. */
  const ordenesRef = useRef(0);
  const dichoRef = useRef<Dicho | null>(null);
  /** La celda no confirmó que bajó y todavía no se ha oído. Deja de importar con la siguiente orden. */
  const faltaDecirQueNoBajoRef = useRef(false);
  /** Lo último que llegó de los botones, según su cableado: para saber cuál es nuevo. */
  const vistosRef = useRef<AcordeEnCurso>(SIN_ACORDE);

  const decirQueNoBajo = useCallback(() => {
    const { estado } = cajetinRef.current!;
    faltaDecirQueNoBajoRef.current = true;
    narrador.narrar(decirDelCajetin({ tipo: 'noBajo', puedeResponder: false }, estado), {
      prioridad: 'aviso',
      sobreLaCelda: true,
      elNombreLoEspera: true,
      alResolver: (sono) => (faltaDecirQueNoBajoRef.current = !sono),
    });
  }, [narrador]);

  /** Dice el paso en un solo mensaje. */
  const publicar = useCallback(
    (dice: readonly MensajeCajetin[], estado: EstadoCajetin, antes = '') => {
      if (dice.some(({ tipo }) => tipo === 'noBajo')) {
        decirQueNoBajo();
        return;
      }
      const texto = [antes, ...dice.map((mensaje) => decirDelCajetin(mensaje, estado))]
        .filter((frase) => frase !== '')
        .join(' ');
      if (texto === '') return;
      const dicho: Dicho = { dice, estado, antes, publicado: false };
      dichoRef.current = dicho;
      const presenta = dice.some(({ tipo }) => tipo === 'presentar');
      const invita =
        presenta || dice.some(({ tipo }) => tipo === 'preguntar' || tipo === 'describir');
      const sonido = dice.find((mensaje) => mensaje.tipo === 'sonido');
      // La invitación que falta sale cuando la celda confirme: no debe cortar la explicación (caso 462).
      const faltaInvitar =
        dice.at(-1)?.tipo === 'orientacion' && estado.celda.estado === 'pendiente';
      narrador.narrar(texto, {
        prioridad: faltaInvitar ? 'resultado' : 'consigna',
        sobreLaCelda: invita,
        ...(sonido && {
          // El tono suena justo antes de su texto. Si el audio falla en ese momento, la espera da tiempo a
          // reemplazarlo: no se habla de un sonido que no se oyó (caso 465).
          alLlegarSuTurno: () => {
            const sono = sonidos.tono(sonido.cual === 'acierto' ? 'acierto' : 'otra vez');
            return sono || !sonidos.disponible ? ESPERA_DEL_TONO_MS : 0;
          },
        }),
        alPublicar: () => {
          dicho.publicado = true;
          if (presenta) presentadoRef.current = true;
        },
      });
      if (faltaDecirQueNoBajoRef.current) decirQueNoBajo(); // este mensaje lo reemplazó
    },
    [decirQueNoBajo, narrador, sonidos],
  );

  /** Aplica un paso, en este orden: el foco, la celda y lo que se dice. */
  const aplicar = useCallback(
    (primero: PasoCajetin, opciones?: OpcionesDePaso) => {
      const terminar = (numero: number, confirmo: boolean) => {
        const actual = cajetinRef.current;
        if (numero !== ordenesRef.current || actual === null) return;
        const paso = resolverCelda(actual.estado, confirmo);
        if (actual.esActual) {
          hacer(paso);
          return;
        }
        guardar(paso.estado, false);
        if (!confirmo) fallarEnSilencio(); // lo dice el módulo que se practica ahora (caso 405)
      };

      const hacer = (paso: PasoCajetin, { enfocar = false, antes = '' }: OpcionesDePaso = {}) => {
        const { estado, dice, celda: mascara, antes: alVolver } = volverAlPrincipio(paso);
        const anterior = cajetinRef.current;
        const sale = estado.enPausa && anterior?.estado.enPausa === false;
        const cambiaDeParte = anterior !== null && parteDe(anterior.estado) !== parteDe(estado);
        const { activeElement } = document;
        const tieneElFoco =
          activeElement === document.body || seccionRef.current?.contains(activeElement) === true;
        if (enfocar || ((sale || cambiaDeParte) && tieneElFoco)) {
          flushSync(() => guardar(estado, true));
          (estado.enPausa ? tituloDeModulosRef : tituloRef).current?.focus();
        } else guardar(estado, true);

        if (mascara !== null) {
          nuevoPedido(); // retira la invitación a tocar lo que estaba arriba
          dichoRef.current = null;
          faltaDecirQueNoBajoRef.current = false;
          const numero = (ordenesRef.current += 1);
          // Si el dispositivo está volviendo, la orden se rechazaría: se da otra vez cuando vuelva.
          if (!interrumpidoRef.current) {
            void ordenarCelda(mascara, {
              sinNombrarla: true,
              alQuedarQuieta: () => terminar(numero, true),
              alFallar: () => terminar(numero, false),
            });
          }
        }
        publicar(dice, estado, [antes, alVolver].filter((frase) => frase !== '').join(' '));
      };

      hacer(primero, opciones);
    },
    [fallarEnSilencio, guardar, interrumpidoRef, nuevoPedido, ordenarCelda, publicar],
  );

  const esActual = useCallback(() => cajetinRef.current?.esActual === true, []);

  /** Usó uno de los cuatro botones de la página, o la tecla Repetir del dispositivo. */
  const accionar = useCallback(
    (accion: AccionDeControl) => {
      const actual = cajetinRef.current;
      if (!actual?.esActual || interrumpidoRef.current) return; // lo explica el aviso de conexión
      narrador.olvidarPuntos();
      aplicar(accionarEnElCajetin(actual.estado, accion));
    },
    [aplicar, interrumpidoRef, narrador],
  );

  /**
   * Llegó algo de los botones de puntos. En la prueba suena el clic y se dice el número, aunque el ajuste de
   * los números esté apagado (caso 335). Donde no se usan, un roce no corta nada (casos 326 y 439).
   */
  const atenderBotones = useCallback(
    (antes: EstadoCajetin, paso: PasoCajetin, nuevosBotones: Mascara) => {
      const { momento, grupos, orientacion, menu, enPausa } = paso.estado;
      const empieza = antes.grupos.botones === 'suelto';
      const roce = empieza && narrador.yaNoSeOye ? siRozaLosBotones(antes) : null;
      if (momento.tipo === 'prueba' && menu === null && !enPausa && grupos.botones !== 'ignorado') {
        const pulsacion = { nuevos: puntosDeBotones(nuevosBotones, orientacion), repetidos: 0 };
        sonidos.clic(pulsacion);
        narrador.decirPuntos(pulsacion);
      }
      aplicar(paso);
      if (roce) publicar([roce], paso.estado);
    },
    [aplicar, narrador, publicar, sonidos],
  );

  const manejarPulsadores = useCallback(
    (nuevo: AcordeEnCurso) => {
      const actual = cajetinRef.current;
      // Al terminar el acorde o al interrumpirse llega vacío: lo atienden los otros avisos.
      if (actual !== null && nuevo.acorde !== 0) {
        const { presionados, acorde } = vistosRef.current;
        vistosRef.current = nuevo;
        const paso = presionarPuntos(actual.estado, 'botones', nuevo);
        if (actual.esActual) {
          const recientes = (nuevo.presionados & ~presionados) | (nuevo.acorde & ~acorde);
          atenderBotones(actual.estado, paso, recientes);
        } else guardar(paso.estado, false);
      }
      if (!actual?.esActual) pulsadoresDeLasLetras(nuevo);
    },
    [atenderBotones, guardar, pulsadoresDeLasLetras],
  );

  const manejarAcorde = useCallback(
    (acorde: Mascara) => {
      const actual = cajetinRef.current;
      if (actual !== null) {
        const recientes = acorde & ~vistosRef.current.acorde; // si se perdió el `press`
        vistosRef.current = SIN_ACORDE;
        const paso = soltarPuntos(actual.estado, 'botones', acorde);
        if (actual.esActual) atenderBotones(actual.estado, paso, recientes);
        else guardar(paso.estado, false);
      }
      if (!actual?.esActual) acordeDeLasLetras(acorde);
    },
    [atenderBotones, guardar, acordeDeLasLetras],
  );

  /** Eligió el módulo 0 en la lista (casos 316 y 317). */
  const elegir = useCallback(() => {
    const actual = cajetinRef.current;
    if (actual?.esActual && !actual.estado.enPausa) {
      aplicar(volverAlCajetin(actual.estado));
      return;
    }
    // Nada de lo que se hacía con las letras sigue: ni un pedido, ni la comparación, ni lo marcado.
    nuevoPedido();
    comparacionRef.current = null;
    descartarMarcados();
    setUltimoAcorde(null);
    actualizarCeldaVirtual(0);
    lectorRef.current?.reiniciar();
    if (actual !== null) {
      aplicar(volverAlCajetin(actual.estado), { enfocar: true });
      return;
    }
    const inicio = empezarCajetin({
      orientacion: orientacionRef.current,
      ordenes: sortearOrdenes(),
      suenan: conSonidosRef.current && sonidos.disponible,
    });
    // Con una letra arriba, la entrada además baja la celda, y dice si no lo confirmó.
    const hayQueBajar = celdaRef.current !== 'abajo';
    aplicar(hayQueBajar ? volverAlCajetin({ ...inicio.estado, enPausa: true }) : inicio, {
      enfocar: true,
    });
  }, [
    actualizarCeldaVirtual,
    aplicar,
    celdaRef,
    comparacionRef,
    conSonidosRef,
    descartarMarcados,
    lectorRef,
    nuevoPedido,
    orientacionRef,
    setUltimoAcorde,
    sonidos,
  ]);

  /**
   * Eligió otro módulo: este queda en pausa, con su avance, y la celda baja (caso 405). Si un botón seguía
   * presionado, las letras lo ignoran hasta que se suelte. Devuelve true si faltaba oír que la celda no bajó:
   * lo dice el otro módulo, después de su entrada.
   */
  const dejar = useCallback((): boolean => {
    const actual = cajetinRef.current;
    if (!actual?.esActual) return false;
    const { grupos, enPausa } = actual.estado;
    narrador.olvidarPuntos();
    if (grupos.botones !== 'suelto') actualizarLetra({ ...LETRA_SIN_EMPEZAR, ignorado: true });
    if (!enPausa) aplicar({ ...pausarCajetin(actual.estado), dice: [] });
    guardar(cajetinRef.current!.estado, false);
    setCeldaLevantada(null);
    dichoRef.current = null;
    const faltaDecirlo = faltaDecirQueNoBajoRef.current;
    faltaDecirQueNoBajoRef.current = false;
    return faltaDecirlo;
  }, [actualizarLetra, aplicar, guardar, narrador, setCeldaLevantada]);

  /**
   * El dispositivo volvió. Devuelve true si lo dijo el módulo 0: primero que está listo y después el paso,
   * que se rehace. Con otro módulo solo se guarda el estado: lo que dice y ordena no es suyo.
   */
  const volvioElDispositivo = useCallback(
    ({
      trasReinicio,
      esSimulador,
      alResolver,
    }: {
      trasReinicio: boolean;
      esSimulador: boolean;
      alResolver: () => void;
    }): boolean => {
      vistosRef.current = SIN_ACORDE;
      const actual = cajetinRef.current;
      if (actual === null) return false;
      const paso = reconectar(actual.estado, trasReinicio ? 'reinicio' : 'desconexion');
      if (!actual.esActual) {
        ordenesRef.current += 1; // lo que hubiera en camino ya no dice cómo está la celda
        guardar(paso.estado, false);
        return false;
      }
      const listo = soloListo(esSimulador);
      narrador.narrar(botonesSinSoltarRef.current ? `${listo} ${SUELTE_LOS_BOTONES}` : listo, {
        prioridad: 'conexion',
        alResolver,
      });
      aplicar(paso);
      return true;
    },
    [aplicar, botonesSinSoltarRef, guardar, narrador],
  );

  /** Dice otra vez lo último: la voz lo cortó, o no alcanzó a salir. */
  const repetirLoDicho = useCallback(() => {
    const dicho = dichoRef.current;
    if (dicho) publicar(dicho.dice, dicho.estado, dicho.antes);
  }, [publicar]);

  /**
   * Se supo que hay botones presionados desde antes de estar listo (caso 404). Devuelve true si lo dijo el
   * módulo 0. Si el aviso de que está listo ya salió, solo se agrega lo que falta; con la voz se dice
   * completo, porque corta lo que suena.
   */
  const pedirQueSuelte = useCallback(
    (yaSeAviso: boolean): boolean => {
      const actual = cajetinRef.current;
      if (!actual?.esActual) return false;
      const seCorta = !dichoRef.current?.publicado || (narrador.usaVoz && !narrador.yaNoSeOye);
      const soloLoQueFalta = yaSeAviso && !narrador.usaVoz;
      narrador.narrar(
        soloLoQueFalta ? SUELTE_LOS_BOTONES : `${soloListo(false)} ${SUELTE_LOS_BOTONES}`,
        { prioridad: 'conexion' },
      );
      if (seCorta) repetirLoDicho();
      return true;
    },
    [narrador, repetirLoDicho],
  );

  /** Se interrumpió el dispositivo: lo que se decía ya no vale. Recuerda el foco, para devolverlo. */
  const interrumpir = useCallback(() => {
    dichoRef.current = null;
    faltaDecirQueNoBajoRef.current = false;
    focoAnteriorRef.current = esActual() ? (document.activeElement as HTMLElement | null) : null;
  }, [esActual]);

  /**
   * Lleva el foco al módulo: a su encabezado o, en pausa, al de la lista. Devuelve false si no está en la
   * página: sin el dispositivo no hay lista.
   */
  const enfocar = useCallback((): boolean => {
    const enPausa = cajetinRef.current?.estado.enPausa === true;
    const titulo = (enPausa ? tituloDeModulosRef : tituloRef).current;
    titulo?.focus();
    return titulo !== null;
  }, []);

  /**
   * Al volver el dispositivo, el foco va a donde estaba, si no lo movió la persona entretanto (caso 444). Los
   * controles que se quitaron de la página son otros: se buscan por su `id`.
   */
  const devolverElFoco = useCallback(
    (botonDeReconectar: HTMLElement | null) => {
      const { activeElement } = document;
      if (activeElement !== document.body && activeElement !== botonDeReconectar) return;
      const anterior = focoAnteriorRef.current;
      const elMismo = anterior?.id ? document.getElementById(anterior.id) : anterior;
      if (elMismo?.isConnected && elMismo !== document.body) elMismo.focus();
      else enfocar();
    },
    [enfocar],
  );

  /** Devuelve true si el módulo 0 dijo el cambio. Sin el dispositivo nunca invita a tocar. */
  const cambiarEstado = useCallback(
    (cambiar: (estado: EstadoCajetin) => PasoCajetin, antes = ''): boolean => {
      const actual = cajetinRef.current;
      if (actual === null) return false;
      const paso = cambiar(actual.estado);
      if (!actual.esActual || interrumpidoRef.current || paso.dice.length === 0) {
        guardar(paso.estado, actual.esActual);
        return false;
      }
      aplicar(paso, { antes });
      return true;
    },
    [aplicar, guardar, interrumpidoRef],
  );
  const cambiarOrientacion = useCallback(
    (nueva: Orientacion) => cambiarEstado((estado) => orientarCajetin(estado, nueva)),
    [cambiarEstado],
  );
  /** `confirmacion`: lo que confirma el ajuste, si se dice; sale antes. */
  const cambiarSonidos = useCallback(
    (confirmacion = '') => {
      const suenan = conSonidosRef.current && sonidos.disponible;
      return cambiarEstado((estado) => cambiarSonidosDelCajetin(estado, suenan), confirmacion);
    },
    [cambiarEstado, conSonidosRef, sonidos],
  );
  // El navegador dejó de poder reproducirlos. Un instante después: el aviso puede llegar mientras se narra.
  useEffect(
    () => sonidos.suscribir(() => window.setTimeout(() => cambiarSonidos(), 0)),
    [cambiarSonidos, sonidos],
  );

  /** Al cambiar de modo, lo que no alcanzó a salir se dice por el nuevo (caso 393). */
  const repetirLoNoPublicado = useCallback(() => {
    if (!esActual()) return;
    if (dichoRef.current?.publicado === false) repetirLoDicho();
    else if (faltaDecirQueNoBajoRef.current) decirQueNoBajo();
  }, [decirQueNoBajo, esActual, repetirLoDicho]);

  const hayAvance = useCallback(() => presentadoRef.current, []);

  return {
    enCurso: cajetin,
    seccionRef,
    tituloRef,
    tituloDeModulosRef,
    esActual,
    accionar,
    elegir,
    dejar,
    manejarPulsadores,
    manejarAcorde,
    volvioElDispositivo,
    pedirQueSuelte,
    interrumpir,
    devolverElFoco,
    enfocar,
    cambiarOrientacion,
    cambiarSonidos,
    repetirLoNoPublicado,
    hayAvance,
  };
}

export type Cajetin = ReturnType<typeof useCajetin>;
