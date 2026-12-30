import { useEffect, type RefObject } from 'react';
import { letrasDeModulo, registrarPresentacion, type Signo } from '@braille/core';
import * as guion from '../narracion/guion';
import { bit } from './bit';
import type { Ajustes } from './useAjustes';
import type { Celda, OpcionesMovimiento } from './useCelda';
import type { EstadoDelDispositivo } from './useDispositivo';
import type { EjercicioEnCurso } from './useEjercicio';
import type { Entradas } from './useEntradas';
import type { Pedidos } from './usePedidos';
import type { Respuesta } from './useRespuesta';

interface PartesDeLectura {
  estadoDelDispositivo: EstadoDelDispositivo;
  enCurso: EjercicioEnCurso;
  ajustes: Ajustes;
  pedidos: Pedidos;
  entradas: Entradas;
  celda: Celda;
  respuesta: Respuesta;
  /** Donde la tecla Repetir encuentra la presentación al día. */
  presentarLetraRef: RefObject<() => Promise<void>>;
}

/** Lo que se levanta en la celda para tocarlo: la presentación, la letra pedida y los signos sueltos. */
export function useLectura({
  estadoDelDispositivo,
  enCurso,
  ajustes,
  pedidos,
  entradas,
  celda,
  respuesta,
  presentarLetraRef,
}: PartesDeLectura) {
  const { interrumpidoRef } = estadoDelDispositivo;
  const { ejercicio, ejercicioRef, actualizarEjercicio, ultimaActividadRef } = enCurso;
  const { orientacionRef, segundosRef } = ajustes;
  const {
    anunciar,
    anunciarSinMover,
    anunciarYComoSeguir,
    comparacionRef,
    levantandoRef,
    pedidoRef,
  } = pedidos;
  const { descartarMarcados } = entradas;
  const { moverCelda } = celda;
  const { mostrarLaCorrecta } = respuesta;
  const { objetivo } = ejercicio;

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
        daLaRespuesta: true,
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
        daLaRespuesta: true,
        esPresentacion: true,
        alResolver: terminar,
      });
    });
  }

  async function levantarSigno(signo: Signo) {
    await moverCelda(signo.mascara, () =>
      anunciar(guion.signoLevantado(signo), { sobreLaCelda: true, daLaRespuesta: true }),
    );
  }

  async function levantarPunto(punto: number) {
    await moverCelda(bit(punto), () =>
      anunciar(guion.puntoLevantado(bit(punto)), { sobreLaCelda: true, daLaRespuesta: true }),
    );
  }

  async function bajarCelda() {
    await moverCelda(0, () => anunciar(guion.PUNTOS_ABAJO, { sobreLaCelda: true }));
  }

  return {
    presentarLetra,
    siguienteLetra,
    mostrarEnCelda,
    levantarSigno,
    levantarPunto,
    bajarCelda,
  };
}
