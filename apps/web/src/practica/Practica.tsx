import { useCallback, useEffect, useRef } from 'react';
import {
  MODULOS,
  letrasDeModulo,
  moduloAbierto,
  registrarPresentacion,
  signoPorId,
  type Mascara,
  type Modulo,
  type Orientacion,
  type Signo,
} from '@braille/core';
import { crearLectorSeisTeclas, type LectorSeisTeclas } from '@braille/device';
import { ListaModulos } from '../ListaModulos';
import * as guion from '../narracion/guion';
import type { OrigenAcorde } from '../narracion/guion';
import type { Narrador, OpcionesMensaje } from '../narracion/narrador';
import type { ModoNarracion } from '../narracion/preferencia';
import { PresentacionLetras } from '../PresentacionLetras';
import type { Sonidos } from '../sonido/sonidos';
import { bit } from './bit';
import { MODULOS_DISPONIBLES, ejercicioDe } from './ejercicio';
import { SeccionAjustes } from './SeccionAjustes';
import { SeccionDispositivo } from './SeccionDispositivo';
import { SeccionEscritura } from './SeccionEscritura';
import { SeccionLectura } from './SeccionLectura';
import { useAjustes } from './useAjustes';
import { useBotones } from './useBotones';
import { useCelda, type OpcionesMovimiento } from './useCelda';
import { useConexion } from './useConexion';
import { puedeMoverCelda, useDispositivo } from './useDispositivo';
import { useEjercicio } from './useEjercicio';
import { useEntradas } from './useEntradas';
import { usePedidos } from './usePedidos';
import { useRespuesta } from './useRespuesta';

/** Una tecla o un punto virtual: siempre es un punto nuevo (RF-36). */
const PUNTO_NUEVO = { nuevos: 1, repetidos: 0 };

interface PropsPractica {
  permitirSimulador: boolean;
  narrador: Narrador;
  sonidos: Sonidos;
  modoNarracion: ModoNarracion;
  /** `prioridad`: la de la confirmación del modo. */
  onElegirNarracion: (
    modo: ModoNarracion,
    prioridad?: OpcionesMensaje['prioridad'],
  ) => Promise<void>;
  /** true si se acaba de elegir el modo: el foco sigue en «Dispositivo», y no se pierde. */
  enfocarAlEntrar: boolean;
}

/** Conexión del dispositivo, ajustes y práctica: todo lo que viene después de elegir el modo. */
export function Practica({
  permitirSimulador,
  narrador,
  sonidos,
  modoNarracion,
  onElegirNarracion,
  enfocarAlEntrar,
}: PropsPractica) {
  const estadoDelDispositivo = useDispositivo();
  const enCurso = useEjercicio();
  const ajustes = useAjustes(sonidos);
  const pedidos = usePedidos(narrador);
  const entradas = useEntradas(narrador);
  const celda = useCelda({ estadoDelDispositivo, enCurso, pedidos, entradas });
  const respuesta = useRespuesta({
    narrador,
    sonidos,
    estadoDelDispositivo,
    enCurso,
    ajustes,
    pedidos,
    entradas,
    celda,
  });
  const botones = useBotones({
    narrador,
    sonidos,
    enCurso,
    ajustes,
    pedidos,
    entradas,
    celda,
    respuesta,
  });
  const { simulador, dispositivo, estado, practicaDisponible, interrumpidoRef } =
    estadoDelDispositivo;
  const { ejercicio, ejercicioRef, actualizarEjercicio, ultimaActividadRef } = enCurso;
  const {
    orientacion,
    setOrientacion,
    orientacionRef,
    segundos,
    setSegundos,
    segundosRef,
    conSonidos,
    setConSonidos,
    conNumeros,
    setConNumeros,
    conNumerosRef,
    hayAudio,
  } = ajustes;
  const {
    anunciar,
    levantandoRef,
    comparacionRef,
    pedidoRef,
    nuevoPedido,
    anunciarYComoSeguir,
    anunciarSinMover,
  } = pedidos;
  const {
    celdaVirtual,
    celdaVirtualRef,
    actualizarCeldaVirtual,
    teclado,
    setTeclado,
    tecladoRef,
    lectorRef,
    letra,
    descartarMarcados,
    dejarLetra,
    ultimoAcorde,
  } = entradas;
  const { celdaLevantada, moverCelda, bajarAlEscribir } = celda;
  const {
    anunciarComparacion,
    mostrarLaCorrecta,
    evaluarRespuesta,
    volverAIntentar,
    cerrarSiVencio,
    repetirInstruccion,
  } = respuesta;
  const { modulo, progreso, objetivo } = ejercicio;
  const esFisico = dispositivo !== simulador;
  /**
   * Con la práctica en pantalla, `conectando` es un reinicio del dispositivo que se recupera solo.
   * Los botones siguen habilitados para no perder el foco: lo que se pida entonces se cancela y lo
   * explica el aviso de conexión.
   */
  const celdaHabilitada = puedeMoverCelda(estado) || estado === 'conectando';
  const usandoSimulador = !esFisico && permitirSimulador;

  /** Rige de inmediato. Como todo pedido, deja sin efecto lo que se pidió antes (RF-18). */
  function elegirOrientacion(nueva: Orientacion) {
    if (nueva !== orientacionRef.current) dejarLetra();
    orientacionRef.current = nueva;
    setOrientacion(nueva);
    anunciarSinMover(guion.orientacionElegida(nueva));
  }

  /**
   * Rige desde la siguiente letra: la que está a medias termina con el tiempo que tenía. Con el lector de
   * pantalla no se anuncia nada: la lista ya dice cada valor al recorrerla.
   */
  function elegirSegundos(nuevos: number) {
    segundosRef.current = nuevos;
    setSegundos(nuevos);
    if (!narrador.usaVoz) return;
    anunciarSinMover(guion.tiempoElegido(nuevos));
  }

  /**
   * Confirma un ajuste que no cambia lo que se pide. Si la invitación a comparar todavía no se oye, no se
   * la salta: sale después de la confirmación.
   */
  function confirmarAjuste(texto: string) {
    const comparacion = comparacionRef.current;
    if (comparacion?.fase !== 'invitando') {
      anunciarSinMover(texto);
      return;
    }
    comparacion.confirmacion = texto;
    narrador.retirarConsigna(); // si la invitación ya esperaba, sale otra vez con la confirmación
    if (comparacion.porDecir === null) return; // la letra todavía sube
    anunciarComparacion(comparacion, comparacion.porDecir, { sobreLaCelda: true });
  }

  /** Las dos casillas rigen de inmediato. Con el lector no se anuncia nada: ya dice cómo quedaron. */
  function elegirNumeros(activados: boolean) {
    conNumerosRef.current = activados;
    setConNumeros(activados);
    if (!activados) narrador.olvidarPuntos();
    if (narrador.usaVoz) confirmarAjuste(guion.numerosElegidos(activados));
  }

  function elegirSonidos(activados: boolean) {
    if (sonidos.disponible) {
      sonidos.activar(activados);
      setConSonidos(activados);
    }
    if (!narrador.usaVoz) return;
    confirmarAjuste(
      sonidos.disponible ? guion.sonidosElegidos(activados) : guion.sinAudio(modoNarracion),
    );
  }

  /** Lo que cambiar de modo calló de la comparación se dice una vez, por el modo nuevo (RF-16). */
  async function elegirNarracion(modo: ModoNarracion) {
    // Lo que se diga cuando la celda termine de bajar, aunque sea un resultado, espera a la confirmación.
    const bajando = comparacionRef.current?.fase === 'bajando';
    await onElegirNarracion(modo, bajando ? 'conexion' : 'resultado');
    const comparacion = comparacionRef.current;
    // Con el lector no se confirma: ya dice cómo quedó cada control.
    if (comparacion && modo === 'lector') comparacion.confirmacion = null;
    if (!comparacion?.porDecir) return;
    anunciarComparacion(comparacion, comparacion.porDecir, { sobreLaCelda: true });
  }

  /** Se reemplaza en cada render: así la tecla Repetir presenta la letra actual, no una vieja. */
  const presentarLetraRef = useRef<() => Promise<void>>(() => Promise.resolve());

  /** Tecla Repetir del dispositivo: repite lo último, la presentación o la instrucción (RF-07). */
  const repetirUltimo = useCallback(() => {
    if (interrumpidoRef.current) return; // lo explica el aviso de conexión
    // Mientras la celda baja para un nuevo intento, es la misma espera, aunque se cambiara de letra.
    if (comparacionRef.current?.fase === 'bajando') return;
    if (ultimaActividadRef.current === 'presentacion') void presentarLetraRef.current();
    else repetirInstruccion();
  }, [repetirInstruccion, comparacionRef, interrumpidoRef, ultimaActividadRef]);

  const {
    areaEscrituraRef,
    presentarRef,
    reconectarRef,
    tituloDispositivoRef,
    conectarUsb,
    reconectar,
    volverAlSimulador,
  } = useConexion({
    permitirSimulador,
    enfocarAlEntrar,
    narrador,
    estadoDelDispositivo,
    enCurso,
    pedidos,
    entradas,
    celda,
    respuesta,
    botones,
    repetirUltimo,
  });

  /** Lo que se escribe en pantalla es una respuesta completa y siempre directa (RF-14). */
  const escribir = useCallback(
    (mascara: Mascara, origen: OrigenAcorde) => {
      descartarMarcados();
      // Si después de empezar a escribir se levantó otra letra, baja ahora.
      bajarAlEscribir();
      evaluarRespuesta(mascara, origen, 'directa');
    },
    [bajarAlEscribir, descartarMarcados, evaluarRespuesta],
  );
  /** Cambiaron las teclas de puntos presionadas; `esNueva`: se presionó otra. Durante la comparación no escribe: empieza el nuevo intento. */
  const alPresionarTecla = useCallback(
    (esNueva: boolean) => {
      cerrarSiVencio();
      descartarMarcados();
      const comparacion = comparacionRef.current;
      if (!comparacion) {
        if (esNueva && !interrumpidoRef.current) sonidos.clic(PUNTO_NUEVO);
        bajarAlEscribir();
        return;
      }
      lectorRef.current?.descartar();
      if (comparacion.fase === 'lista') volverAIntentar(comparacion);
    },
    [
      bajarAlEscribir,
      cerrarSiVencio,
      descartarMarcados,
      sonidos,
      volverAIntentar,
      comparacionRef,
      interrumpidoRef,
      lectorRef,
    ],
  );
  const escribirRef = useRef(escribir);
  const alPresionarTeclaRef = useRef(alPresionarTecla);
  useEffect(() => {
    escribirRef.current = escribir;
    alPresionarTeclaRef.current = alPresionarTecla;
  }, [alPresionarTecla, escribir]);
  /** Solo se llama desde manejadores de eventos (nunca durante el render). */
  function lector(): LectorSeisTeclas {
    lectorRef.current ??= crearLectorSeisTeclas(
      (m) => escribirRef.current(m, 'teclado'),
      (enCurso) => {
        const esNueva = (enCurso.presionados & ~tecladoRef.current.presionados) !== 0;
        tecladoRef.current = enCurso;
        setTeclado(enCurso);
        if (enCurso.acorde !== 0) alPresionarTeclaRef.current(esNueva);
      },
    );
    return lectorRef.current;
  }

  function elegirModulo(nuevo: Modulo) {
    const actual = ejercicioRef.current;
    const posicion = MODULOS_DISPONIBLES.indexOf(nuevo);
    if (posicion === -1) {
      anunciarSinMover(guion.moduloNoDisponible(nuevo));
      return;
    }
    if (!moduloAbierto(actual.progreso, nuevo, MODULOS_DISPONIBLES)) {
      const anterior = MODULOS_DISPONIBLES[posicion - 1]!;
      anunciarSinMover(guion.moduloCerrado(nuevo, anterior));
      return;
    }
    ultimaActividadRef.current = 'instruccion';
    if (nuevo === actual.modulo && comparacionRef.current) {
      anunciarSinMover(guion.letrasDelModulo(nuevo)); // la comparación sigue: todavía no se escribe
      return;
    }
    nuevoPedido();
    comparacionRef.current = null;
    if (nuevo !== actual.modulo) {
      descartarMarcados();
      actualizarEjercicio(ejercicioDe(nuevo, actual.progreso));
      actualizarCeldaVirtual(0);
    }
    anunciar(guion.entradaAlModulo(ejercicioRef.current));
  }

  /**
   * Fija la letra del módulo que se va a escribir. Con la voz del sitio dice la nueva instrucción,
   * que es lo último que se pidió (RF-18). Con el lector de pantalla no anuncia nada: el cuadro
   * combinado ya dice la letra al cambiarla, y así recorrerlo con las flechas no llena la región live.
   */
  function dictarLetra(id: string) {
    comparacionRef.current = null;
    dejarLetra();
    actualizarEjercicio({ objetivo: signoPorId(id)! });
    if (narrador.usaVoz) {
      repetirInstruccion();
      return;
    }
    ultimaActividadRef.current = 'instruccion';
    narrador.retirarConsigna();
  }

  /**
   * Levanta una letra para tocarla. Hasta que `narrar` la dice, o falla, los botones se ignoran. `narrar`
   * recibe `terminar`, que los vuelve a aceptar.
   */
  async function levantarParaTocar(
    letra: Signo,
    para: 'presentar' | 'mostrar',
    narrar: (terminar: () => void) => void,
    opciones?: OpcionesMovimiento,
  ) {
    let porSonar = false;
    const movimiento = moverCelda(
      letra.mascara,
      () => {
        porSonar = true;
        narrar(terminar);
      },
      opciones,
    );
    const pedido = pedidoRef.current;
    levantandoRef.current = { pedido, para };
    const terminar = () => {
      if (levantandoRef.current?.pedido === pedido) levantandoRef.current = null;
    };
    await movimiento;
    if (!porSonar) terminar();
  }

  /**
   * RF-06: levanta la letra y solo cuando la celda quedó quieta (ack) invita a tocarla. Cuenta como
   * presentada (RF-48) cuando la narración llega a sonar. Pedirla otra vez antes de eso es la misma
   * orden: suena una sola vez (RF-18).
   */
  async function presentarLetra() {
    ultimaActividadRef.current = 'presentacion';
    if (levantandoRef.current?.para === 'presentar') return;
    const { modulo: actual, indicePresentacion } = ejercicioRef.current;
    const letra = letrasDeModulo(actual)[indicePresentacion]!;
    const narrar = (terminar: () => void) => {
      const antes = ejercicioRef.current;
      const progreso = registrarPresentacion(antes.progreso, antes.modulo, letra);
      const botones = { orientacion: orientacionRef.current, segundos: segundosRef.current };
      anunciarYComoSeguir(guion.presentacion(letra, antes, { ...antes, progreso }, botones), {
        sobreLaCelda: true,
        esPresentacion: true,
        // Sin sonar no cuenta: no puede quedar escrito que se abrió la escritura.
        siNoSuena: guion.presentacion(letra, antes, antes, botones),
        alResolver: (sono) => {
          terminar();
          if (sono) actualizarEjercicio({ progreso });
        },
      });
    };
    await levantarParaTocar(letra, 'presentar', narrar, { omitirSiVieja: true });
  }

  useEffect(() => {
    presentarLetraRef.current = presentarLetra;
  });

  function siguienteLetra() {
    ultimaActividadRef.current = 'presentacion';
    descartarMarcados();
    const { modulo: actual, indicePresentacion } = ejercicioRef.current;
    const letras = letrasDeModulo(actual);
    const siguiente = (indicePresentacion + 1) % letras.length;
    actualizarEjercicio({ indicePresentacion: siguiente });
    anunciarSinMover(guion.cambioDeLetra(actual, letras[siguiente]!));
  }

  /** Durante la comparación es la misma letra: la levanta otra vez e invita a compararla. */
  async function mostrarEnCelda() {
    ultimaActividadRef.current = 'instruccion';
    const comparacion = comparacionRef.current;
    if (comparacion) {
      if (comparacion.fase !== 'invitando' && !interrumpidoRef.current) {
        mostrarLaCorrecta(comparacion);
      }
      return;
    }
    await levantarParaTocar(objetivo, 'mostrar', (terminar) => {
      if (ejercicioRef.current.objetivo !== objetivo) {
        terminar(); // ya se pide otra letra
        return;
      }
      anunciar(guion.letraMostrada(objetivo), {
        sobreLaCelda: true,
        sobreElObjetivo: true,
        esPresentacion: true,
        alResolver: terminar,
      });
    });
  }

  async function levantarSigno(signo: Signo) {
    await moverCelda(signo.mascara, () =>
      anunciar(guion.signoLevantado(signo), { sobreLaCelda: true }),
    );
  }

  async function levantarPunto(punto: number) {
    await moverCelda(bit(punto), () =>
      anunciar(guion.puntoLevantado(bit(punto)), { sobreLaCelda: true }),
    );
  }

  async function bajarCelda() {
    await moverCelda(0, () => anunciar(guion.PUNTOS_ABAJO, { sobreLaCelda: true }));
  }

  /** Marcar un punto es empezar a escribir. En la comparación queda marcado, a diferencia de un botón. */
  function alternarPunto(punto: number) {
    const nueva = celdaVirtualRef.current ^ bit(punto);
    const seMarca = nueva > celdaVirtualRef.current;
    actualizarCeldaVirtual(nueva);
    if (!seMarca) return;
    sonidos.clic(PUNTO_NUEVO);
    const comparacion = comparacionRef.current;
    if (!comparacion) bajarAlEscribir();
    else if (comparacion.fase === 'lista') volverAIntentar(comparacion, true);
  }

  function enviarCeldaVirtual() {
    const enviada = celdaVirtualRef.current;
    const anterior = comparacionRef.current;
    cerrarSiVencio(); // el temporizador pudo atrasarse
    const comparacion = comparacionRef.current;
    if (enviada === 0) {
      if (comparacion) anunciarSinMover(guion.CELDA_VIRTUAL_VACIA);
      else anunciar(guion.CELDA_VIRTUAL_VACIA); // no detiene una letra que se esté presentando
      return;
    }
    if (comparacion && !interrumpidoRef.current) {
      if (comparacion !== anterior) return; // era para la letra que se acaba de cerrar con un error
      if (comparacion.fase !== 'bajando') volverAIntentar(comparacion);
      comparacion.envio = enviada;
      return;
    }
    escribir(enviada, 'celda virtual');
    actualizarCeldaVirtual(0); // también si el dispositivo se está reiniciando y no se evaluó
  }

  return (
    <>
      <SeccionDispositivo
        estado={estado}
        esFisico={esFisico}
        usandoSimulador={usandoSimulador}
        permitirSimulador={permitirSimulador}
        refTitulo={tituloDispositivoRef}
        refReconectar={reconectarRef}
        onConectar={conectarUsb}
        onReconectar={reconectar}
        onVolverAlSimulador={volverAlSimulador}
      />

      <SeccionAjustes
        modoNarracion={modoNarracion}
        onElegirNarracion={elegirNarracion}
        orientacion={orientacion}
        onElegirOrientacion={elegirOrientacion}
        segundos={segundos}
        onElegirSegundos={elegirSegundos}
        numeros={conNumeros}
        onElegirNumeros={elegirNumeros}
        sonidos={conSonidos}
        onElegirSonidos={elegirSonidos}
        hayAudio={hayAudio}
      />

      {practicaDisponible && (
        <ListaModulos
          modulos={MODULOS}
          disponibles={MODULOS_DISPONIBLES}
          progreso={progreso}
          actual={modulo}
          onElegir={elegirModulo}
        />
      )}

      {practicaDisponible && (
        <div className="zonas">
          <section aria-labelledby="t-aprender" className="zona">
            <h2 id="t-aprender" className="zona-titulo">
              Aprender: lectura
            </h2>
            <PresentacionLetras
              habilitada={celdaHabilitada}
              refPresentar={presentarRef}
              onPresentar={presentarLetra}
              onSiguiente={siguienteLetra}
            />
          </section>

          <section aria-labelledby="t-practicar" className="zona">
            <h2 id="t-practicar" className="zona-titulo">
              Practicar: escritura
            </h2>
            <SeccionEscritura
              ejercicio={ejercicio}
              segundos={segundos}
              celdaHabilitada={celdaHabilitada}
              teclado={teclado}
              letra={letra}
              celdaVirtual={celdaVirtual}
              ultimoAcorde={ultimoAcorde}
              refArea={areaEscrituraRef}
              lector={lector}
              onDictar={dictarLetra}
              onRepetir={repetirInstruccion}
              onMostrar={mostrarEnCelda}
              onAlternarPunto={alternarPunto}
              onEnviarCelda={enviarCeldaVirtual}
            />
          </section>

          {permitirSimulador && (
            <section aria-labelledby="t-herramientas" className="zona zona-herramientas">
              <h2 id="t-herramientas" className="zona-titulo">
                Herramientas de prueba
              </h2>
              <SeccionLectura
                levantada={celdaLevantada}
                esFisico={esFisico}
                habilitada={celdaHabilitada}
                onLevantar={levantarSigno}
                onLevantarPunto={levantarPunto}
                onBajar={bajarCelda}
              />
            </section>
          )}
        </div>
      )}
    </>
  );
}
