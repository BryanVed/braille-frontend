import { useCallback, useEffect, useRef, useState, type RefObject } from 'react';
import { flushSync } from 'react-dom';
import {
  CELDA_VACIA,
  LETRA_SIN_EMPEZAR,
  PUNTOS,
  accionar as accionarEnElCajetin,
  cambiarOrientacion as orientarCajetin,
  cambiarSonidos as cambiarSonidosDelCajetin,
  empezarCajetin,
  faltaAvisarQueNoBajo,
  instruccionDelPaso,
  ordenDeBuscar,
  ordenDeDictado,
  pausarCajetin,
  reconectar,
  registrarPuntoDictado,
  resolverCelda,
  terminarEspera,
  volverAlCajetin,
  type AccionDeControl,
  type EstadoCajetin,
  type Mascara,
  type MensajeCajetin,
  type Orientacion,
  type OrdenesDelCajetin,
  type PasoCajetin,
} from '@braille/core';
import { SUELTE_LOS_BOTONES, soloListo } from '../narracion/guion';
import { decirDelCajetin, hayArea, parteDe, volvioAlCajetin } from '../narracion/guion-cajetin';
import type { Narrador } from '../narracion/narrador';
import { ESPERA_DEL_TONO_MS, type Sonidos } from '../sonido/sonidos';
import { MODULO_CERO } from './ejercicio';
import type { Ajustes } from './useAjustes';
import type { Botones } from './useBotones';
import { esUnError, sigueEnLaPrueba, useBotonesDelCajetin } from './useBotonesDelCajetin';
import type { Celda } from './useCelda';
import type { EstadoDelDispositivo } from './useDispositivo';
import type { EjercicioEnCurso } from './useEjercicio';
import type { Entradas } from './useEntradas';
import { useInstruccionPendiente } from './useInstruccionPendiente';
import type { Pedidos } from './usePedidos';

interface PartesDelCajetin {
  narrador: Narrador;
  sonidos: Sonidos;
  estadoDelDispositivo: EstadoDelDispositivo;
  /** Aquí solo se registran los puntos acertados en el dictado: son los que aprueban el módulo (RN-31). */
  enCurso: EjercicioEnCurso;
  ajustes: Ajustes;
  pedidos: Pedidos;
  entradas: Entradas;
  celda: Celda;
  botones: Botones;
  /** Pasa al módulo 1. Es de `Practica`, y va en una referencia porque se arma en cada render. */
  irAlModulo1Ref: Readonly<RefObject<() => void>>;
}

/** El avance del módulo 0. `esActual` es false mientras se practica otro módulo. */
export interface CajetinEnCurso {
  estado: EstadoCajetin;
  esActual: boolean;
}

/**
 * Acompaña a la instrucción: confirma un ajuste o dice cómo quedó la celda. En el dictado, que la celda no bajó es
 * parte de la consigna: va en el mismo mensaje (casos 369 y 374).
 */
const acompana = (mensaje: MensajeCajetin) =>
  mensaje.tipo === 'orientacion' || (mensaje.tipo === 'noBajo' && !mensaje.puedeResponder);
/** Dicen cómo le fue. El estado no los conserva: si algo los quita antes de oírse, se guardan aparte. */
const RESULTADOS: ReadonlySet<MensajeCajetin['tipo']> = new Set([
  'errorAlBuscar',
  'errorAlDictar',
  'aciertoAlDictar',
  'dejadoAlDictar',
]);
/** Desde que se publican se puede pulsar un botón de puntos, no antes (casos 371 y 466). */
const ABREN_LOS_BOTONES: ReadonlySet<MensajeCajetin['tipo']> = new Set([
  'dictar',
  'comparar',
  'noPudoMostrar',
]);
/** Responden a un botón que aquí no hace nada. */
const RESPUESTAS: ReadonlySet<MensajeCajetin['tipo']> = new Set(['noHayMas', 'botonesDespues']);

interface OpcionesDePaso {
  /** Lleva el foco al encabezado aunque la persona lo tuviera fuera del módulo: lo acaba de elegir. */
  enfocar?: boolean;
  /** Es el mismo paso, pero empieza de nuevo: volvió el dispositivo. */
  seRehace?: boolean;
  /** Se dice enseguida, en un mensaje aparte que la instrucción no corta. */
  frase?: string;
  /** La persona usó un control: si este paso dice algo, se corta lo que la voz decía del anterior. */
  loPidio?: boolean;
  /** Acaba de responder. `sono`: su tono se oye, y el texto lo espera. */
  respondio?: { sono: boolean };
  /** Eligió con Confirmar algo tras lo que se responde: el foco pasa al área, si estaba en los cuatro botones. */
  eligio?: boolean;
}

/** Se responde con los botones de puntos o con las teclas: al buscar y en el dictado. */
const esUnEjercicio = ({ momento }: EstadoCajetin) =>
  momento.tipo === 'buscar' || momento.tipo === 'dictado';

/**
 * Lo que se elige ahora con Confirmar abre una respuesta: seguir, dejar el punto, repasar, otra vuelta o seguir
 * practicando (caso 432).
 */
const abreUnaRespuesta = (estado: EstadoCajetin) => {
  const { momento, menu, enPausa } = estado;
  if (enPausa) return false;
  if (menu !== null) return menu === 1 && esUnEjercicio(estado);
  if (momento.tipo === 'final') {
    return momento.oferta?.opcion === 1 && momento.oferta.cual !== 'practicar';
  }
  const fase = { buscar: 'responder', dictado: 'comparar' } as const;
  return (
    (momento.tipo === 'buscar' || momento.tipo === 'dictado') &&
    momento.fase === fase[momento.tipo] &&
    momento.oferta !== null
  );
};

/** Está diciendo cómo le fue o qué viene, antes de mover la celda. */
const esUnAviso = ({ momento }: EstadoCajetin) =>
  momento.tipo === 'buscar' && momento.fase === 'aviso';

/** El último error sigue escrito: al buscar, hasta el aviso; en el dictado, mientras se compara (413 y 414). */
const sigueElError = ({ momento }: EstadoCajetin) =>
  momento.tipo === 'buscar'
    ? momento.fase !== 'aviso'
    : momento.tipo === 'dictado' && (momento.fase === 'mostrar' || momento.fase === 'comparar');

const alAzar = () =>
  PUNTOS.map((punto) => ({ punto, orden: Math.random() }))
    .sort((a, b) => a.orden - b.orden)
    .map(({ punto }) => punto);

function sortearOrdenes(): OrdenesDelCajetin {
  const buscar = ordenDeBuscar(alAzar());
  return { buscar, dictado: ordenDeDictado(alAzar(), buscar, buscar.at(-1)!) };
}

/** Qué paso es: si cambia, tiene otra instrucción. */
function pasoDe({ momento, menu, enPausa }: EstadoCajetin): string {
  let detalle = '';
  if (momento.tipo === 'conocer') detalle = `${momento.elemento} ${momento.descrito}`;
  if (momento.tipo === 'sonido') detalle = momento.cual;
  if (momento.tipo === 'buscar') {
    // Cada aparición de un punto es otro paso, aunque sea el mismo punto en la vuelta final.
    const { fase, esVueltaFinal, cola, oferta, siguiendo } = momento;
    detalle = `${fase === 'aviso'} ${esVueltaFinal} ${cola.length} ${oferta} ${siguiendo}`;
  }
  if (momento.tipo === 'dictado') {
    const { fase, enEspera, modo, esPrimera, cola, oferta } = momento;
    detalle = `${fase} ${enEspera} ${modo} ${esPrimera} ${cola.length} ${oferta}`;
  }
  if (momento.tipo === 'final') {
    detalle = `${momento.cierre} ${momento.oferta?.cual} ${momento.oferta?.opcion}`;
  }
  return `${enPausa} ${menu} ${momento.tipo} ${detalle}`;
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
  enCurso: { ejercicioRef, actualizarEjercicio },
  ajustes,
  pedidos,
  entradas,
  celda,
  botones,
  irAlModulo1Ref,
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
  const {
    celdaRef,
    entregarAviso,
    fallarEnSilencio,
    ordenarCelda,
    setCeldaLevantada,
    sinEscrituraRef,
  } = celda;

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

  /** El último error del punto que se busca o se dicta, para dejarlo escrito (casos 413 y 414). */
  const [ultimoError, setUltimoError] = useState<MensajeCajetin | null>(null);

  const seccionRef = useRef<HTMLElement>(null);
  const tituloRef = useRef<HTMLHeadingElement>(null);
  /** Donde se responde con el teclado: ver `hayArea`. */
  const areaRef = useRef<HTMLDivElement>(null);
  /** Encabezado de la lista de módulos: ahí va el foco al salir (caso 425). */
  const tituloDeModulosRef = useRef<HTMLHeadingElement>(null);
  /** Dónde estaba el foco cuando se interrumpió el dispositivo (caso 444). */
  const focoAnteriorRef = useRef<HTMLElement | null>(null);

  /** true cuando ya se presentó un punto o se respondió: desde ahí hay avance que perder al salir (caso 406). */
  const presentadoRef = useRef(false);
  const alPresentar = useCallback(() => void (presentadoRef.current = true), []);
  /** Cuántas órdenes ha dado este módulo: solo el resultado de la última cuenta. */
  const ordenesRef = useRef(0);

  /** El avance, con los sonidos como están ahora: el audio pudo fallar solo un momento (caso 465). */
  const conLosSonidosAlDia = useCallback(
    (estado: EstadoCajetin): EstadoCajetin => ({
      ...estado,
      suenan: conSonidosRef.current && sonidos.disponible,
    }),
    [conSonidosRef, sonidos],
  );

  /** Lo que sigue a la espera de lectura: necesita `aplicar`, que se arma más abajo. */
  const seguirTrasLaEsperaRef = useRef<() => void>(() => undefined);
  const alCumplirLaEspera = useCallback(() => seguirTrasLaEsperaRef.current(), []);

  const {
    decirPendiente,
    enCurso,
    porPublicar,
    renovarPendiente,
    faltaLoCallado,
    retomarLoCallado,
    pedirConLaCeldaEnCamino,
    decirLoRenovado,
    pedirInstruccion,
    soltarPendiente,
    anotarQueNoBajo,
    saldraTrasElResultado,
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
    alCumplirLaEspera,
    entregarAviso,
  });

  /** Aplica un paso, en este orden: el foco, la celda y lo que se dice. */
  const aplicar = useCallback(
    (primero: PasoCajetin, opciones?: OpcionesDePaso) => {
      /** Lo que se ve del paso: dónde queda el foco, qué teclas se olvidan y qué sigue escrito. */
      const colocar = (
        { estado, dice }: PasoCajetin,
        { enfocar = false, eligio = false }: OpcionesDePaso = {},
      ) => {
        const anterior = cajetinRef.current;
        const sale = estado.enPausa && anterior?.estado.enPausa === false;
        const cambiaDeParte = anterior !== null && parteDe(anterior.estado) !== parteDe(estado);
        const { activeElement } = document;
        const tieneElFoco =
          activeElement === document.body || seccionRef.current?.contains(activeElement) === true;
        if (enfocar || ((sale || cambiaDeParte) && tieneElFoco)) {
          flushSync(() => guardar(estado, true));
          // Si lo eligió en la lista, el encabezado dice el módulo y la parte. Si no, se responde en el área (431).
          const empiezaUnEjercicio = !enfocar && !estado.enPausa && esUnEjercicio(estado);
          const destino = empiezaUnEjercicio ? areaRef : tituloRef;
          (estado.enPausa ? tituloDeModulosRef : destino).current?.focus();
        } else {
          guardar(estado, true);
          const estabaEnUnBoton =
            activeElement?.tagName === 'BUTTON' && seccionRef.current?.contains(activeElement);
          if (eligio && estabaEnUnBoton) areaRef.current?.focus();
        }

        // Al quitar el área no llega un `blur`: las teclas que sigan presionadas se olvidan aquí.
        if (anterior && hayArea(anterior.estado) && !hayArea(estado))
          lectorRef.current?.reiniciar();
        // Lo que decía cuál era el punto no queda escrito mientras se busca el siguiente (RF-35).
        if (anterior && esUnAviso(anterior.estado) && !esUnAviso(estado))
          narrador.retirarRespuesta();
        const error = dice.find(esUnError);
        if (error) setUltimoError(error);
        else if (!sigueElError(estado)) setUltimoError(null);
      };

      const terminar = (numero: number, silencios: number, confirmo: boolean) => {
        const actual = cajetinRef.current;
        if (numero !== ordenesRef.current || actual === null) return;
        const paso = resolverCelda(actual.estado, confirmo);
        // Lo que se iba a decir ya no se dice, salvo que después se haya pedido otra vez.
        const seCallo = silencios !== narrador.silencios && enCurso() === null;
        if (actual.esActual && !seCallo && !saldraTrasElResultado(confirmo)) {
          hacer(paso);
          return;
        }
        // Lo que se dice espera, o se calla. Lo que se ve, no: el área puede desaparecer con el foco dentro.
        if (actual.esActual) colocar(paso);
        else guardar(paso.estado, false);
        // Se calla lo que se dice, no lo que sigue: sin esta orden el ejercicio quedaría detenido (caso 363).
        if (actual.esActual && paso.celda !== null) mover(paso.celda, silencios);
        if (saldraTrasElResultado(confirmo)) return;
        // Lo dice el módulo que se practica ahora (caso 405).
        if (!confirmo && !seCallo) fallarEnSilencio({ insiste: true });
      };

      /** Da una orden a la celda. `silencios`: los de cuando se pidió; una orden encadenada conserva los suyos. */
      const mover = (mascara: Mascara, silencios: number) => {
        nuevoPedido(); // retira la invitación a tocar lo que estaba arriba
        const numero = (ordenesRef.current += 1);
        // Si el dispositivo está volviendo, la orden se rechazaría: se da otra vez cuando vuelva.
        if (interrumpidoRef.current) return;
        void ordenarCelda(mascara, {
          sinNombrarla: true,
          // Si la celda se mueve, subir espera su turno: si entretanto se ordenó otra cosa, ya no se envía (405).
          ...(mascara !== CELDA_VACIA && { sigueVigente: () => numero === ordenesRef.current }),
          alQuedarQuieta: () => terminar(numero, silencios, true),
          alFallar: () => terminar(numero, silencios, false),
        });
      };

      const hacer = (
        paso: PasoCajetin,
        {
          seRehace = false,
          frase = '',
          loPidio = false,
          respondio,
          eligio = false,
          enfocar = false,
        }: OpcionesDePaso = {},
      ) => {
        const { estado, dice, celda: mascara, espera } = paso;
        const anterior = cajetinRef.current;
        if (paso.acierto !== null) {
          const { progreso } = ejercicioRef.current;
          actualizarEjercicio({
            progreso: registrarPuntoDictado(progreso, MODULO_CERO, paso.acierto),
          });
        }
        colocar(paso, { enfocar, eligio });
        const resultado = dice.find(({ tipo }) => RESULTADOS.has(tipo)) ?? null;
        if (respondio) alPresentar();

        const habiaInstruccion = enCurso() !== null;
        // Recién ahora se va a saber que la celda no respondió: lo que se pulse antes de decirlo no cuenta (461).
        const diraQueNoRespondio = dice.some(({ tipo }) => tipo === 'noRespondio');
        const acabaDeFallar = diraQueNoRespondio && anterior?.estado.celda.estado !== 'fallida';
        const cambiaElPaso =
          seRehace ||
          mascara !== null ||
          acabaDeFallar ||
          anterior?.esActual !== true ||
          pasoDe(anterior.estado) !== pasoDe(estado);
        const instruccion = dice.filter(
          (mensaje) => !acompana(mensaje) && !RESPUESTAS.has(mensaje.tipo),
        );
        const instruye = instruccion.length > 0;
        const loDiraLaCelda = cambiaElPaso && instruccionDelPaso(estado).length === 0;
        let quedaPorDecir = false;
        const pideOtra = instruye || mascara !== null || loDiraLaCelda;
        if (pideOtra) {
          quedaPorDecir = pedirInstruccion({
            cambiaElPaso,
            sinSaberQueFallo: diraQueNoRespondio && cambiaElPaso,
            abreLosBotones: instruccion.some(({ tipo }) => ABREN_LOS_BOTONES.has(tipo)),
            dice: instruccion.filter((mensaje) => mensaje !== resultado),
            resultado,
            reciente: respondio ? { esperaMs: respondio.sono ? ESPERA_DEL_TONO_MS : 0 } : null,
            espera,
            mueve: mascara !== null,
            cortaLoQueSuena: loPidio && (instruye || eligio),
          }).faltaQueNoBajo;
        } else if (cambiaElPaso) olvidarPendiente(); // cerró una oferta con un botón: no hay nada que decir (360)

        if (mascara !== null) mover(mascara, narrador.silencios);
        if (frase !== '') narrador.narrar(frase, { prioridad: 'resultado', delCajetin: true });
        const cambio = decirDelCajetin(
          dice.filter(({ tipo }) => tipo === 'orientacion'),
          estado.celda.estado,
        ).texto;
        const faltaUnResultado = porPublicar()?.resultado != null;
        if (instruye && !habiaInstruccion && !faltaUnResultado) decirPendiente(cambio);
        else {
          // Si falta la instrucción, sale después y aparte: no corta la explicación (caso 462), y que esta empiece
          // a oírse no cuenta como haberla dado (caso 421).
          if (cambio !== '') {
            narrador.narrar(cambio, {
              prioridad: enCurso() ? 'resultado' : 'consigna',
              delCajetin: true,
            });
          }
          // Aunque el paso no diga nada, el resultado que faltaba sale ya, con el texto que no invita a tocar.
          if (instruye || (pideOtra && faltaUnResultado)) decirPendiente();
        }
        const noBajo =
          dice.some((mensaje) => mensaje.tipo === 'noBajo' && acompana(mensaje)) &&
          !anotarQueNoBajo();
        if (noBajo || quedaPorDecir) fallarEnSilencio({ insiste: true });
        const respuesta = dice.find(({ tipo }) => RESPUESTAS.has(tipo));
        if (respuesta) responder(respuesta);
      };

      /**
       * Responde a algo que no hace nada aquí. Se dice una vez. Si falta la instrucción, esta sale después; si lo
       * que falta es el resultado de una respuesta, al revés (caso 419).
       */
      const responder = (respuesta: MensajeCajetin) =>
        narrador.narrar(decirDelCajetin([respuesta], 'confirmada').texto, {
          prioridad: enCurso()?.prioridad === 'consigna' ? 'resultado' : 'consigna',
          delCajetin: true,
        });

      hacer(primero, opciones);
    },
    [
      actualizarEjercicio,
      alPresentar,
      anotarQueNoBajo,
      decirPendiente,
      ejercicioRef,
      enCurso,
      fallarEnSilencio,
      guardar,
      interrumpidoRef,
      lectorRef,
      narrador,
      nuevoPedido,
      olvidarPendiente,
      ordenarCelda,
      pedirInstruccion,
      porPublicar,
      saldraTrasElResultado,
    ],
  );

  useEffect(() => {
    seguirTrasLaEsperaRef.current = () => {
      const actual = cajetinRef.current;
      if (actual?.esActual) aplicar(terminarEspera(actual.estado));
    };
  }, [aplicar]);

  const esActual = useCallback(() => cajetinRef.current?.esActual === true, []);

  /** Usó uno de los cuatro botones de la página, o la tecla Repetir del dispositivo. */
  const accionar = useCallback(
    (accion: AccionDeControl) => {
      const actual = cajetinRef.current;
      if (!actual?.esActual || interrumpidoRef.current) return; // lo explica el aviso de conexión
      const { momento, enPausa } = actual.estado;
      // También con la pregunta de Menú: no se sale ni se sigue sin haber oído la opción.
      const deja = (accion === 'siguiente' || accion === 'confirmar') && !enPausa;
      if (deja && retomarLoCallado()) return;
      pedirConLaCeldaEnCamino(actual.estado);
      // Todavía no se sabe qué hay que hacer: no se salta ni se dice que no hay más (caso 421).
      if (deja && porPublicar()?.retiene === true) return;
      // Si el tono no sonó, Confirmar sigue desde ahí y Repetir lo intenta otra vez.
      const alDia = momento.tipo !== 'sonido' || accion === 'repetir';
      const paso = accionarEnElCajetin(
        alDia ? conLosSonidosAlDia(actual.estado) : actual.estado,
        accion,
      );
      if (!sigueEnLaPrueba(paso.estado)) narrador.olvidarPuntos();
      if (paso.irAlModulo1) {
        // No pasa por `aplicar`, que lo tomaría como salir con Menú: la celda ya está abajo o bajando (caso 441).
        guardar(paso.estado, true);
        irAlModulo1Ref.current();
        // Nadie más lo diría: el final no avisa que la celda no bajó.
        if (faltaAvisarQueNoBajo(paso.estado)) fallarEnSilencio({ insiste: true });
        return;
      }
      // Practicarlo desde el principio sortea otra vez el orden (P81).
      const empiezaOtraVez = momento.tipo === 'final' && paso.estado.momento.tipo === 'entrada';
      const conSuOrden = empiezaOtraVez
        ? { ...paso, estado: { ...paso.estado, ordenes: sortearOrdenes() } }
        : paso;
      const eligio = accion === 'confirmar' && abreUnaRespuesta(actual.estado);
      aplicar(conSuOrden, { loPidio: true, eligio });
      decirLoRenovado();
    },
    [
      aplicar,
      conLosSonidosAlDia,
      decirLoRenovado,
      fallarEnSilencio,
      guardar,
      interrumpidoRef,
      irAlModulo1Ref,
      narrador,
      pedirConLaCeldaEnCamino,
      porPublicar,
      retomarLoCallado,
    ],
  );

  const {
    manejarPulsadores,
    manejarAcorde,
    manejarTeclas,
    manejarAcordeDelTeclado,
    olvidarLoDeAntes,
    interrumpirBotones,
    volverABotones,
  } = useBotonesDelCajetin({
    narrador,
    sonidos,
    botonesSinSoltarRef,
    interrumpidoRef,
    botones,
    cajetinRef,
    guardar,
    aplicar,
    porPublicar,
    faltaLoCallado,
    retomarLoCallado,
  });

  /** Eligió el módulo 0 en la lista (casos 316 y 317). */
  const elegir = useCallback(() => {
    if (interrumpidoRef.current) return; // lo explica el aviso de conexión
    const actual = cajetinRef.current;
    const estadoAlDia = actual && conLosSonidosAlDia(actual.estado);
    if (estadoAlDia && actual.esActual && !estadoAlDia.enPausa) {
      pedirConLaCeldaEnCamino(estadoAlDia);
      aplicar(volverAlCajetin(estadoAlDia), { loPidio: true });
      decirLoRenovado();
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
      const frase = narrador.usaVoz ? volvioAlCajetin(paso.estado) : '';
      aplicar(paso, { enfocar: true, frase });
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
    decirLoRenovado,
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
    // Antes que lo demás, y en este orden: con la instrucción todavía pendiente, al cortarla se volvería a decir.
    soltarPendiente();
    narrador.retirarDelCajetin({ mueveLaCelda: !enPausa });
    actualizarLetra({ ...LETRA_SIN_EMPEZAR, ignorado: grupos.botones !== 'suelto' });
    if (!enPausa) aplicar({ ...pausarCajetin(actual.estado), dice: [] });
    guardar(cajetinRef.current!.estado, false);
    setCeldaLevantada(null);
    olvidarPendiente();
  }, [
    actualizarLetra,
    aplicar,
    guardar,
    narrador,
    olvidarPendiente,
    setCeldaLevantada,
    soltarPendiente,
  ]);

  /**
   * Confirma algo que se pidió y que no mueve la celda ni cambia el paso. Si la instrucción todavía no se
   * publica, o es un aviso que se está oyendo, sale después y no lo corta.
   */
  const confirmarSinMover = useCallback(
    (texto: string) => {
      const delCajetin = esActual();
      const falta = delCajetin && enCurso() !== null;
      anunciarSinMover(texto, { delCajetin, ...(falta && { prioridad: 'resultado' }) });
    },
    [anunciarSinMover, enCurso, esActual],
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
      volverABotones(trasReinicio);
      if (esActual()) {
        // Lo que se presionó entretanto no es una respuesta, tampoco al soltarlo (caso 398). Sin el cable, el área
        // salió de la página y no se supo si se soltó: se olvida.
        if (trasReinicio) lectorRef.current?.descartar();
        else lectorRef.current?.reiniciar();
      }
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
      aplicar(paso, { seRehace: true });
      return true;
    },
    [aplicar, botonesSinSoltarRef, esActual, guardar, lectorRef, narrador, volverABotones],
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
    interrumpirBotones();
    focoAnteriorRef.current = esActual() ? (document.activeElement as HTMLElement | null) : null;
  }, [esActual, interrumpirBotones, olvidarPendiente]);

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
      // En el descanso también está el área, pero no hay nada que responder.
      else if (cajetinRef.current && esUnEjercicio(cajetinRef.current.estado) && areaRef.current)
        areaRef.current.focus();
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
      decirLoRenovado();
      return true;
    },
    [aplicar, decirLoRenovado, guardar, interrumpidoRef, pedirConLaCeldaEnCamino],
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
      if (confirmacion !== '')
        narrador.narrar(confirmacion, { prioridad: 'resultado', delCajetin: true });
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
    ultimoError,
    seccionRef,
    tituloRef,
    tituloDeModulosRef,
    areaRef,
    esActual,
    accionar,
    elegir,
    dejar,
    confirmarSinMover,
    manejarPulsadores,
    manejarAcorde,
    manejarTeclas,
    manejarAcordeDelTeclado,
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
