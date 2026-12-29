import { useEffect, useState, useSyncExternalStore } from 'react';
import * as guion from '../narracion/guion';
import type { Narrador } from '../narracion/narrador';
import type { ControlDePractica } from '../practica/ControlDePractica';
import { Sesion, type Instantanea, type Novedad } from './sesion';

/** Cada cuánto y cuántas veces se vuelve a decir que la sesión se cerró, si algo más urgente lo calló. */
export const REINTENTO_DEL_AVISO_MS = 2_000;
const AVISOS_COMO_MAXIMO = 5;

interface PartesDeSesion {
  narrador: Narrador;
  control: ControlDePractica;
  /** La práctica se abre sin entrar. Solo en desarrollo (P24). */
  sinEntrar: boolean;
}

/** Crea la sesión, la deja escuchando y narra lo que pasa con ella (RF-56). */
export function useSesion({ narrador, control, sinEntrar }: PartesDeSesion) {
  const [sesion] = useState(() => {
    const nueva: Sesion = new Sesion({
      sinEntrar,
      cerrarPractica: () => control.cerrar(),
      alOcurrir: (novedad) => narrarNovedad(narrador, novedad, () => nueva.instantanea),
    });
    return nueva;
  });
  useEffect(() => sesion.iniciar(), [sesion]);
  const instantanea = useSyncExternalStore(sesion.suscribir, () => sesion.instantanea);
  return { sesion, instantanea };
}

function narrarNovedad(narrador: Narrador, novedad: Novedad, actual: () => Instantanea) {
  switch (novedad.tipo) {
    case 'entró':
      narrador.narrar(guion.entro(novedad.nombre), { prioridad: 'resultado' });
      return;
    case 'había':
      narrador.narrar(guion.haySesionDe(novedad.nombre), { prioridad: 'resultado' });
      return;
    case 'salió':
      narrador.narrar(guion.salio(novedad.nombre), { prioridad: 'resultado' });
      return;
    case 'venció':
      avisarQueSeCerro(narrador, actual, AVISOS_COMO_MAXIMO);
  }
}

/** Nadie lo pidió: espera a todo lo demás. Si no alcanza a oírse, se repite mientras siga siendo cierto. */
function avisarQueSeCerro(narrador: Narrador, actual: () => Instantanea, quedan: number) {
  narrador.narrar(guion.SESION_CERRADA, {
    prioridad: 'aviso',
    alResolver: (sono) => {
      if (sono || quedan <= 1) return;
      window.setTimeout(() => {
        const { estado, practica } = actual();
        if (estado.tipo === 'sin sesión' && practica) {
          avisarQueSeCerro(narrador, actual, quedan - 1);
        }
      }, REINTENTO_DEL_AVISO_MS);
    },
  });
}
