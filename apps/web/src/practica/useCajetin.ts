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
import {
  TERMINO_LA_PRUEBA,
  decirDelCajetin,
  parteDe,
  volvioAlCajetin,
} from '../narracion/guion-cajetin';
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

/** Lo que dice qué hacer en el paso. Lo demás la acompaña o responde a algo. */
const INSTRUCCIONES: ReadonlySet<MensajeCajetin['tipo']> = new Set([
  'entrada',
  'preguntar',
  'describir',
  'presentar',
  'noRespondio',
  'explicacion',
  'prueba',
  'sonido',
  'seguirSinSonidos',
]);

interface OpcionesDePaso {
  /** Lleva el foco al encabezado aunque la persona lo tuviera fuera del módulo: lo acaba de elegir. */
  enfocar?: boolean;
  /** Se dice antes, en el mismo mensaje. */
  antes?: string;
  /** Se dice enseguida, en un mensaje aparte que la instrucción no corta. */
  frase?: string;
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

/** Qué se toca y si ya se oyó cómo es; null fuera de esa parte. */
function queSeConoce(estado: EstadoCajetin | undefined): string | null {
  const momento = estado?.momento;
  return momento?.tipo === 'conocer' ? `${momento.elemento} ${momento.descrito}` : null;
}

/** Los números de la prueba libre valen mientras se siga en ella (casos 331 a 335). */
const sigueEnLaPrueba = ({ momento, menu, enPausa }: EstadoCajetin) =>
  momento.tipo === 'prueba' && menu === null && !enPausa;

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
  const { anunciarSinMover, comparacionRef, nuevoPedido } = pedidos;
  const {
    actualizarCeldaVirtual,
    actualizarLetra,
    descartarMarcados,
    lectorRef,
    letraRef,
    setUltimoAcorde,
  } = entradas;
  const { celdaRef, fallarEnSilencio, ordenarCelda, setCeldaLevantada, sinEscrituraRef } = celda;
  const { manejarPulsadores: pulsadoresDeLasLetras, manejarAcorde: acordeDeLasLetras } = botones;

  const [cajetin, setCajetin] = useState<CajetinEnCurso | null>(null);
  /** El avance al día para lo que llega antes del siguiente render. */
  const cajetinRef = useRef(cajetin);
  const guardar = useCallback(
    (estado: EstadoCajetin, esActual: boolean) => {
      cajetinRef.current = { estado, esActual };
      sinEscrituraRef.current = esActual;
      setCajetin(cajetinRef.current);
    },
    [sinEscrituraRef],
  );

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
  /** El paso cambió y su instrucción no se ha publicado: todavía no se puede dejar atrás (caso 421). */
  const faltaLaInstruccionRef = useRef(false);
  /** Lo último que llegó de los botones, según su cableado: para saber cuál es nuevo. */
  const vistosRef = useRef<AcordeEnCurso>(SIN_ACORDE);
  // Lo que esperaba para decirse otra vez no sale con la práctica ya fuera de la página.
  useEffect(() => () => void (dichoRef.current = null), []);

  /** El avance, con los sonidos como están ahora: el audio pudo fallar solo un momento (caso 465). */
  const conLosSonidosAlDia = useCallback(
    (estado: EstadoCajetin): EstadoCajetin => ({
      ...estado,
      suenan: conSonidosRef.current && sonidos.disponible,
    }),
    [conSonidosRef, sonidos],
  );

  /**
   * Dice el paso en un solo mensaje. Si algo lo quita antes de que llegue a la persona, se dice otra vez: un
   * ajuste, un módulo cerrado, otro modo o un aviso no pueden dejar el paso sin instrucción.
   */
  const publicar = useCallback(
    function publicar(dice: readonly MensajeCajetin[], estado: EstadoCajetin, antes = '') {
      if (dice.some(({ tipo }) => tipo === 'noBajo')) {
        fallarEnSilencio({ insiste: true });
        return;
      }
      const texto = [antes, ...dice.map(decirDelCajetin)].filter((frase) => frase !== '').join(' ');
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
      /** Un instante después, si todavía no se publica y nada lo reemplazó. */
      const siSigueFaltando = (hacer: (actual: EstadoCajetin) => void) =>
        window.setTimeout(() => {
          const actual = cajetinRef.current;
          if (dichoRef.current !== dicho || dicho.publicado || interrumpidoRef.current) return;
          if (actual?.esActual) hacer(actual.estado);
        }, 0);
      narrador.narrar(texto, {
        prioridad: faltaInvitar ? 'resultado' : 'consigna',
        sobreLaCelda: invita,
        ...(sonido && {
          // El tono suena justo antes de su texto. La espera da tiempo a reemplazarlo si no sonó: no se habla
          // de un sonido que no se oyó (caso 465). Los sonidos siguen activados, por si fue un momento.
          alLlegarSuTurno: () => {
            if (!sonidos.tono(sonido.cual === 'acierto' ? 'acierto' : 'otra vez')) {
              siSigueFaltando((actual) => {
                const paso = cambiarSonidosDelCajetin(actual, false);
                guardar(paso.estado, true);
                publicar(paso.dice, paso.estado, antes);
              });
            }
            return ESPERA_DEL_TONO_MS;
          },
        }),
        alPublicar: () => {
          dicho.publicado = true;
          if (presenta) presentadoRef.current = true;
          if (dichoRef.current === dicho && dice.some(({ tipo }) => INSTRUCCIONES.has(tipo)))
            faltaLaInstruccionRef.current = false;
        },
        alResolver: (sono) => {
          if (!sono) siSigueFaltando(() => publicar(dice, estado, antes));
        },
      });
    },
    [fallarEnSilencio, guardar, interrumpidoRef, narrador, sonidos],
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
        if (!confirmo) fallarEnSilencio({ insiste: true }); // lo dice el módulo que se practica ahora (caso 405)
      };

      const hacer = (
        paso: PasoCajetin,
        { enfocar = false, antes = '', frase = '' }: OpcionesDePaso = {},
      ) => {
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
        const esOtroPaso =
          mascara !== null || queSeConoce(anterior?.estado) !== queSeConoce(estado);
        if (esOtroPaso && estado.momento.tipo === 'conocer') faltaLaInstruccionRef.current = true;
        if (frase !== '') {
          faltaLaInstruccionRef.current = true;
          narrador.narrar(frase, { prioridad: 'resultado' });
        }
        publicar(dice, estado, [antes, alVolver].filter((texto) => texto !== '').join(' '));
      };

      hacer(primero, opciones);
    },
    [fallarEnSilencio, guardar, interrumpidoRef, narrador, nuevoPedido, ordenarCelda, publicar],
  );

  const esActual = useCallback(() => cajetinRef.current?.esActual === true, []);

  /** Usó uno de los cuatro botones de la página, o la tecla Repetir del dispositivo. */
  const accionar = useCallback(
    (accion: AccionDeControl) => {
      const actual = cajetinRef.current;
      if (!actual?.esActual || interrumpidoRef.current) return; // lo explica el aviso de conexión
      const { momento, menu, enPausa } = actual.estado;
      const deja = accion === 'siguiente' || accion === 'confirmar';
      // Todavía no se sabe qué hay que hacer: no se salta ni se dice que no hay más (caso 421).
      if (deja && faltaLaInstruccionRef.current && menu === null && !enPausa) return;
      // Si el tono no sonó, Confirmar sigue desde ahí y Repetir lo intenta otra vez.
      const alDia = momento.tipo !== 'sonido' || accion === 'repetir';
      const paso = accionarEnElCajetin(
        alDia ? conLosSonidosAlDia(actual.estado) : actual.estado,
        accion,
      );
      if (!sigueEnLaPrueba(paso.estado)) narrador.olvidarPuntos();
      aplicar(paso);
    },
    [aplicar, conLosSonidosAlDia, interrumpidoRef, narrador],
  );

  /**
   * Llegó algo de los botones de puntos. En la prueba suena el clic y se dice el número, aunque el ajuste de
   * los números esté apagado (caso 335). Donde no se usan, un roce no corta nada (casos 326 y 439). Un grupo
   * ignorado se ignora entero, también lo que solo se sabe al soltarlo (caso 389). `pulsados`: los que llegaron
   * por `press`; los demás ya se soltaron y no hacen clic (docs/PROTOCOLO.md).
   */
  const atenderBotones = useCallback(
    (antes: EstadoCajetin, paso: PasoCajetin, nuevosBotones: Mascara, pulsados: Mascara) => {
      const { grupos, orientacion } = paso.estado;
      const enPuntos = (botones: Mascara) => ({
        nuevos: puntosDeBotones(botones, orientacion),
        repetidos: 0,
      });
      const ignorado = [antes.grupos, grupos].some(({ botones: grupo }) => grupo === 'ignorado');
      const empieza = antes.grupos.botones === 'suelto';
      const roce = empieza && narrador.yaNoSeOye ? siRozaLosBotones(antes) : null;
      if (sigueEnLaPrueba(paso.estado) && !ignorado) {
        sonidos.clic(enPuntos(pulsados));
        narrador.decirPuntos(enPuntos(nuevosBotones), { sueltos: true });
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
          const pulsados = nuevo.presionados & ~presionados;
          atenderBotones(actual.estado, paso, pulsados | (nuevo.acorde & ~acorde), pulsados);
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
        if (actual.esActual) atenderBotones(actual.estado, paso, recientes, 0);
        else guardar(paso.estado, false);
      }
      if (!actual?.esActual) acordeDeLasLetras(acorde);
    },
    [atenderBotones, guardar, acordeDeLasLetras],
  );

  /** Eligió el módulo 0 en la lista (casos 316 y 317). */
  const elegir = useCallback(() => {
    if (interrumpidoRef.current) return; // lo explica el aviso de conexión
    const actual = cajetinRef.current;
    const estadoAlDia = actual && conLosSonidosAlDia(actual.estado);
    if (estadoAlDia && actual.esActual && !estadoAlDia.enPausa) {
      aplicar(volverAlCajetin(estadoAlDia));
      return;
    }
    // Nada de lo que se hacía con las letras sigue: ni un pedido, ni la comparación, ni lo marcado.
    nuevoPedido();
    comparacionRef.current = null;
    descartarMarcados();
    setUltimoAcorde(null);
    actualizarCeldaVirtual(0);
    lectorRef.current?.reiniciar();
    if (estadoAlDia) {
      const paso = volverAlCajetin(estadoAlDia);
      const seDice = narrador.usaVoz && paso.estado.momento.tipo !== 'entrada'; // T1 ya nombra el módulo
      aplicar(paso, { enfocar: true, ...(seDice && { frase: volvioAlCajetin(paso.estado) }) });
      return;
    }
    const { estado, ...entrada } = empezarCajetin({
      orientacion: orientacionRef.current,
      ordenes: sortearOrdenes(),
      suenan: conSonidosRef.current && sonidos.disponible,
    });
    // Un botón que ya estaba presionado no es un roce: se ignora hasta que se suelte.
    const inicio: PasoCajetin = {
      ...entrada,
      estado: letraRef.current.ignorado
        ? { ...estado, grupos: { ...estado.grupos, botones: 'ignorado' } }
        : estado,
    };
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
    conLosSonidosAlDia,
    conSonidosRef,
    descartarMarcados,
    interrumpidoRef,
    lectorRef,
    letraRef,
    narrador,
    nuevoPedido,
    orientacionRef,
    setUltimoAcorde,
    sonidos,
  ]);

  /**
   * Eligió otro módulo: este queda en pausa, con su avance, y la celda baja (caso 405). Las letras reciben los
   * botones como están: si uno seguía presionado, lo ignoran hasta que se suelte.
   */
  const dejar = useCallback(() => {
    const actual = cajetinRef.current;
    if (!actual?.esActual) return;
    const { grupos, enPausa } = actual.estado;
    narrador.olvidarPuntos();
    actualizarLetra({ ...LETRA_SIN_EMPEZAR, ignorado: grupos.botones !== 'suelto' });
    if (!enPausa) aplicar({ ...pausarCajetin(actual.estado), dice: [] });
    guardar(cajetinRef.current!.estado, false);
    setCeldaLevantada(null);
    dichoRef.current = null;
  }, [actualizarLetra, aplicar, guardar, narrador, setCeldaLevantada]);

  /**
   * Confirma algo que se pidió y que no mueve la celda ni cambia el paso. Si la instrucción todavía no se
   * publica, sale después y no lo corta.
   */
  const confirmarSinMover = useCallback(
    (texto: string) => {
      const falta = faltaLaInstruccionRef.current || dichoRef.current?.publicado === false;
      const esSuyo = cajetinRef.current?.esActual === true;
      anunciarSinMover(texto, esSuyo && falta ? { prioridad: 'resultado' } : undefined);
    },
    [anunciarSinMover],
  );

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

  /**
   * Se supo que hay botones presionados desde antes de estar listo (caso 404). Devuelve true si lo dijo el
   * módulo 0. Si el aviso de que está listo ya salió, solo se agrega lo que falta; con la voz se dice
   * completo, porque corta lo que suena.
   */
  const pedirQueSuelte = useCallback(
    (yaSeAviso: boolean): boolean => {
      const actual = cajetinRef.current;
      if (!actual?.esActual) return false;
      // Con la voz, esto corta lo que ya se oía. Lo que no alcanzó a publicarse se dice otra vez solo.
      const dicho = dichoRef.current;
      const seCorta = dicho?.publicado === true && narrador.usaVoz && !narrador.yaNoSeOye;
      const soloLoQueFalta = yaSeAviso && !narrador.usaVoz;
      narrador.narrar(
        soloLoQueFalta ? SUELTE_LOS_BOTONES : `${soloListo(false)} ${SUELTE_LOS_BOTONES}`,
        { prioridad: 'conexion' },
      );
      if (seCorta) publicar(dicho.dice, dicho.estado, dicho.antes);
      return true;
    },
    [narrador, publicar],
  );

  /** Se interrumpió el dispositivo: lo que se decía ya no vale. Recuerda el foco, para devolverlo. */
  const interrumpir = useCallback(() => {
    dichoRef.current = null;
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
  useEffect(() => {
    let temporizador: number | undefined;
    const dejarDeOir = sonidos.suscribir(() => {
      window.clearTimeout(temporizador);
      temporizador = window.setTimeout(() => cambiarSonidos(), 0);
    });
    return () => {
      dejarDeOir();
      window.clearTimeout(temporizador);
    };
  }, [cambiarSonidos, sonidos]);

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
    confirmarSinMover,
    manejarPulsadores,
    manejarAcorde,
    volvioElDispositivo,
    pedirQueSuelte,
    interrumpir,
    devolverElFoco,
    enfocar,
    cambiarOrientacion,
    cambiarSonidos,
    hayAvance,
  };
}

export type Cajetin = ReturnType<typeof useCajetin>;
