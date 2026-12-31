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
  unir,
  volvioAlCajetin,
} from '../narracion/guion-cajetin';
import type { Narrador } from '../narracion/narrador';
import type { Sonidos } from '../sonido/sonidos';
import type { Ajustes } from './useAjustes';
import type { Botones } from './useBotones';
import type { Celda } from './useCelda';
import type { EstadoDelDispositivo } from './useDispositivo';
import type { Entradas } from './useEntradas';
import { useInstruccionPendiente } from './useInstruccionPendiente';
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
export interface CajetinEnCurso {
  estado: EstadoCajetin;
  esActual: boolean;
}

/** Acompañan a la instrucción: confirman un ajuste o dicen cómo quedó la celda. */
const ACOMPANAN: ReadonlySet<MensajeCajetin['tipo']> = new Set(['orientacion', 'noBajo']);
/** Responden a un botón que aquí no hace nada. */
const RESPUESTAS: ReadonlySet<MensajeCajetin['tipo']> = new Set(['noHayMas', 'botonesDespues']);

interface OpcionesDePaso {
  /** Lleva el foco al encabezado aunque la persona lo tuviera fuera del módulo: lo acaba de elegir. */
  enfocar?: boolean;
  /** Es el mismo paso, pero empieza de nuevo: volvió el dispositivo. */
  seRehace?: boolean;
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

/** Qué paso es: si cambia, tiene otra instrucción. */
function pasoDe({ momento, menu, enPausa }: EstadoCajetin): string {
  let detalle = '';
  if (momento.tipo === 'conocer') detalle = `${momento.elemento} ${momento.descrito}`;
  if (momento.tipo === 'sonido') detalle = momento.cual;
  return `${enPausa} ${menu} ${momento.tipo} ${detalle}`;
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
  const alPresentar = useCallback(() => void (presentadoRef.current = true), []);
  /** Cuántas órdenes ha dado este módulo: solo el resultado de la última cuenta. */
  const ordenesRef = useRef(0);
  /** Lo último que llegó de los botones, según su cableado: para saber cuál es nuevo. */
  const vistosRef = useRef<AcordeEnCurso>(SIN_ACORDE);
  /**
   * Volvió el dispositivo sin reiniciarse y todavía no llega nada de los botones. Un `chord` sin `press` puede ser
   * de lo que se tenía presionado antes: se descarta (caso 404).
   */
  const puedeSerDeAntesRef = useRef(false);

  /** El avance, con los sonidos como están ahora: el audio pudo fallar solo un momento (caso 465). */
  const conLosSonidosAlDia = useCallback(
    (estado: EstadoCajetin): EstadoCajetin => ({
      ...estado,
      suenan: conSonidosRef.current && sonidos.disponible,
    }),
    [conSonidosRef, sonidos],
  );

  const {
    decirPendiente,
    porPublicar,
    renovarPendiente,
    pedirConLaCeldaEnCamino,
    pedirInstruccion,
    seEstaDiciendo,
    repetirLaCortada,
    olvidarPendiente,
  } = useInstruccionPendiente({
    narrador,
    sonidos,
    interrumpidoRef,
    cajetinRef,
    guardar,
    alPresentar,
  });

  /** Aplica un paso, en este orden: el foco, la celda y lo que se dice. */
  const aplicar = useCallback(
    (primero: PasoCajetin, opciones?: OpcionesDePaso) => {
      const terminar = (numero: number, silencios: number, confirmo: boolean) => {
        const actual = cajetinRef.current;
        if (numero !== ordenesRef.current || actual === null) return;
        const paso = resolverCelda(actual.estado, confirmo);
        // Lo que se iba a decir ya no se dice, salvo que después se haya pedido otra vez.
        const seCallo = silencios !== narrador.silencios && porPublicar() === null;
        if (actual.esActual && !seCallo) {
          hacer(paso);
          return;
        }
        guardar(paso.estado, actual.esActual);
        // Lo dice el módulo que se practica ahora (caso 405).
        if (!confirmo && !seCallo) fallarEnSilencio({ insiste: true });
      };

      const hacer = (
        paso: PasoCajetin,
        { enfocar = false, seRehace = false, frase = '' }: OpcionesDePaso = {},
      ) => {
        const { estado, dice, celda: mascara, antes } = volverAlPrincipio(paso);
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

        const anunciado = porPublicar();
        const cambiaElPaso =
          seRehace ||
          mascara !== null ||
          anterior?.esActual !== true ||
          pasoDe(anterior.estado) !== pasoDe(estado);
        const instruye = dice.some(({ tipo }) => !ACOMPANAN.has(tipo) && !RESPUESTAS.has(tipo));
        if (cambiaElPaso || instruye) pedirInstruccion({ cambiaElPaso, antes });

        if (mascara !== null) {
          nuevoPedido(); // retira la invitación a tocar lo que estaba arriba
          const numero = (ordenesRef.current += 1);
          const { silencios } = narrador;
          // Si el dispositivo está volviendo, la orden se rechazaría: se da otra vez cuando vuelva.
          if (!interrumpidoRef.current) {
            void ordenarCelda(mascara, {
              sinNombrarla: true,
              alQuedarQuieta: () => terminar(numero, silencios, true),
              alFallar: () => terminar(numero, silencios, false),
            });
          }
        }
        if (frase !== '') narrador.narrar(frase, { prioridad: 'resultado' });
        if (dice.some(({ tipo }) => tipo === 'noBajo')) fallarEnSilencio({ insiste: true });
        const cambio = unir(
          ...dice.filter(({ tipo }) => tipo === 'orientacion').map(decirDelCajetin),
        );
        if (instruye && anunciado === null) decirPendiente(cambio);
        else {
          // Si falta la instrucción, sale después y aparte: no corta la explicación (caso 462), y que esta empiece
          // a oírse no cuenta como haberla dado (caso 421).
          if (cambio !== '') {
            narrador.narrar(cambio, { prioridad: porPublicar() ? 'resultado' : 'consigna' });
          }
          if (instruye) decirPendiente();
        }
        const respuesta = dice.find(({ tipo }) => RESPUESTAS.has(tipo));
        if (respuesta) responder(respuesta);
      };

      /** Responde a algo que no hace nada aquí. Se dice una vez; si falta la instrucción, sale después. */
      const responder = (respuesta: MensajeCajetin) =>
        narrador.narrar(decirDelCajetin(respuesta), {
          prioridad: porPublicar() ? 'resultado' : 'consigna',
        });

      hacer(primero, opciones);
    },
    [
      decirPendiente,
      fallarEnSilencio,
      guardar,
      interrumpidoRef,
      narrador,
      nuevoPedido,
      ordenarCelda,
      pedirInstruccion,
      porPublicar,
    ],
  );

  const esActual = useCallback(() => cajetinRef.current?.esActual === true, []);

  /** Usó uno de los cuatro botones de la página, o la tecla Repetir del dispositivo. */
  const accionar = useCallback(
    (accion: AccionDeControl) => {
      const actual = cajetinRef.current;
      if (!actual?.esActual || interrumpidoRef.current) return; // lo explica el aviso de conexión
      const { momento, menu, enPausa } = actual.estado;
      pedirConLaCeldaEnCamino(actual.estado);
      const deja = accion === 'siguiente' || accion === 'confirmar';
      // Todavía no se sabe qué hay que hacer: no se salta ni se dice que no hay más (caso 421).
      if (deja && porPublicar()?.retiene === true && menu === null && !enPausa) return;
      // Si el tono no sonó, Confirmar sigue desde ahí y Repetir lo intenta otra vez.
      const alDia = momento.tipo !== 'sonido' || accion === 'repetir';
      const paso = accionarEnElCajetin(
        alDia ? conLosSonidosAlDia(actual.estado) : actual.estado,
        accion,
      );
      if (!sigueEnLaPrueba(paso.estado)) narrador.olvidarPuntos();
      aplicar(paso);
    },
    [aplicar, conLosSonidosAlDia, interrumpidoRef, narrador, pedirConLaCeldaEnCamino, porPublicar],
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
      const seOyoTodo = narrador.yaNoSeOye && porPublicar() === null;
      // Sin botones nuevos es un `chord` de antes de volver a conectar: se descarta (caso 404).
      const roce = empieza && seOyoTodo && nuevosBotones !== 0 ? siRozaLosBotones(antes) : null;
      if (sigueEnLaPrueba(paso.estado) && !ignorado) {
        sonidos.clic(enPuntos(pulsados));
        narrador.decirPuntos(enPuntos(nuevosBotones), { sueltos: true });
      }
      aplicar(paso);
      if (roce) narrador.narrar(decirDelCajetin(roce));
    },
    [aplicar, narrador, porPublicar, sonidos],
  );

  const manejarPulsadores = useCallback(
    (nuevo: AcordeEnCurso) => {
      const actual = cajetinRef.current;
      // Al terminar el acorde o al interrumpirse llega vacío: lo atienden los otros avisos.
      if (nuevo.acorde !== 0) puedeSerDeAntesRef.current = false;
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
      const esDeAntes = puedeSerDeAntesRef.current;
      puedeSerDeAntesRef.current = false;
      if (actual !== null) {
        const recientes = esDeAntes ? 0 : acorde & ~vistosRef.current.acorde; // si se perdió el `press`
        vistosRef.current = SIN_ACORDE;
        const paso = soltarPuntos(actual.estado, 'botones', acorde);
        if (actual.esActual) atenderBotones(actual.estado, paso, recientes, 0);
        else guardar(paso.estado, false);
      }
      if (!actual?.esActual) acordeDeLasLetras(acorde);
    },
    [atenderBotones, guardar, acordeDeLasLetras],
  );

  /** El dispositivo dice si hay botones apoyados desde antes, y no entrega lo que se haga con ellos. */
  const olvidarLoDeAntes = useCallback(() => void (puedeSerDeAntesRef.current = false), []);

  /** Eligió el módulo 0 en la lista (casos 316 y 317). */
  const elegir = useCallback(() => {
    if (interrumpidoRef.current) return; // lo explica el aviso de conexión
    const actual = cajetinRef.current;
    const estadoAlDia = actual && conLosSonidosAlDia(actual.estado);
    if (estadoAlDia && actual.esActual && !estadoAlDia.enPausa) {
      pedirConLaCeldaEnCamino(estadoAlDia);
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
    pedirConLaCeldaEnCamino,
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
    olvidarPendiente();
  }, [actualizarLetra, aplicar, guardar, narrador, olvidarPendiente, setCeldaLevantada]);

  /**
   * Confirma algo que se pidió y que no mueve la celda ni cambia el paso. Si la instrucción todavía no se
   * publica, sale después y no lo corta.
   */
  const confirmarSinMover = useCallback(
    (texto: string) => {
      const falta = cajetinRef.current?.esActual === true && porPublicar() !== null;
      anunciarSinMover(texto, falta ? { prioridad: 'resultado' } : undefined);
    },
    [anunciarSinMover, porPublicar],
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
      // También antes de abrir el módulo 0: se puede entrar con el botón todavía apoyado.
      const pudoQuedarApoyado = actual !== null || puedeSerDeAntesRef.current;
      puedeSerDeAntesRef.current =
        pudoQuedarApoyado && !trasReinicio && !botonesSinSoltarRef.current;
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
      aplicar(paso, { seRehace: true });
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
      // Con la voz, esto corta la instrucción que ya se oía. La que falta sale otra vez sola.
      const seCorta = seEstaDiciendo();
      const soloLoQueFalta = yaSeAviso && !narrador.usaVoz;
      narrador.narrar(
        soloLoQueFalta ? SUELTE_LOS_BOTONES : `${soloListo(false)} ${SUELTE_LOS_BOTONES}`,
        { prioridad: 'conexion' },
      );
      if (seCorta) repetirLaCortada();
      return true;
    },
    [narrador, repetirLaCortada, seEstaDiciendo],
  );

  /** Se interrumpió el dispositivo: lo que se decía ya no vale. Recuerda el foco, para devolverlo. */
  const interrumpir = useCallback(() => {
    olvidarPendiente();
    puedeSerDeAntesRef.current = true; // si no era la primera conexión, algún botón pudo quedar apoyado
    focoAnteriorRef.current = esActual() ? (document.activeElement as HTMLElement | null) : null;
  }, [esActual, olvidarPendiente]);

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
  const cambiarOrientacion = useCallback(
    (nueva: Orientacion): boolean => {
      const actual = cajetinRef.current;
      if (actual === null) return false;
      const paso = orientarCajetin(actual.estado, nueva);
      if (!actual.esActual || interrumpidoRef.current || paso.dice.length === 0) {
        guardar(paso.estado, actual.esActual);
        return false;
      }
      pedirConLaCeldaEnCamino(paso.estado);
      aplicar(paso);
      return true;
    },
    [aplicar, guardar, interrumpidoRef, pedirConLaCeldaEnCamino],
  );
  /**
   * Cambió si se pueden oír los sonidos. Si se presentaba uno, la instrucción ya no es la misma y se dice otra
   * vez, después de `confirmacion`. Devuelve false si no hizo falta: entonces confirma quien llama.
   */
  const cambiarSonidos = useCallback(
    (confirmacion = ''): boolean => {
      const actual = cajetinRef.current;
      if (actual === null) return false;
      const { estado } = cambiarSonidosDelCajetin(
        actual.estado,
        conSonidosRef.current && sonidos.disponible,
      );
      const cambia = estado.suenan !== actual.estado.suenan;
      guardar(estado, actual.esActual);
      const sePresentaba =
        estado.momento.tipo === 'sonido' && estado.menu === null && !estado.enPausa;
      if (!cambia || !sePresentaba || !actual.esActual || interrumpidoRef.current) return false;
      pedirInstruccion({ cambiaElPaso: false }); // cambió si se oyen: el tono de antes ya no presenta este texto
      if (confirmacion !== '') narrador.narrar(confirmacion, { prioridad: 'resultado' });
      decirPendiente();
      return true;
    },
    [conSonidosRef, decirPendiente, guardar, interrumpidoRef, narrador, pedirInstruccion, sonidos],
  );
  // El navegador dejó de poder reproducirlos. Un instante después: el aviso puede llegar mientras se narra.
  useEffect(() => {
    let temporizador: number | undefined;
    const dejarDeOir = sonidos.suscribir(() => {
      window.clearTimeout(temporizador);
      const { silencios } = narrador;
      temporizador = window.setTimeout(() => {
        if (silencios === narrador.silencios) cambiarSonidos(); // si se calló todo, no se vuelve a hablar
      }, 0);
    });
    return () => {
      dejarDeOir();
      window.clearTimeout(temporizador);
    };
  }, [cambiarSonidos, narrador, sonidos]);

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
    olvidarLoDeAntes,
    interrumpir,
    renovarPendiente,
    decirPendiente,
    devolverElFoco,
    enfocar,
    cambiarOrientacion,
    cambiarSonidos,
    hayAvance,
  };
}

export type Cajetin = ReturnType<typeof useCajetin>;
