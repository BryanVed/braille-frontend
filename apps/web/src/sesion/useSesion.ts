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
  const [{ sesion, avisos }] = useState(() => {
    const nueva: Sesion = new Sesion({
      sinEntrar,
      cerrarPractica: () => control.cerrar(),
      alOcurrir: (novedad) => avisos.narrar(novedad),
    });
    const avisos = new AvisosDeSesion(narrador, () => nueva.instantanea);
    return { sesion: nueva, avisos };
  });
  useEffect(() => sesion.iniciar(), [sesion]);
  useEffect(() => {
    const pausar = () => avisos.pausar();
    const alRecuperar = (evento: PageTransitionEvent) => {
      // Es la misma consulta que acaba de pedir la sesión: primero se sabe si el aviso sigue siendo cierto.
      if (evento.persisted) void sesion.consultar().then(() => avisos.reanudar());
    };
    avisos.reanudar();
    window.addEventListener('pagehide', pausar);
    window.addEventListener('pageshow', alRecuperar);
    return () => {
      window.removeEventListener('pagehide', pausar);
      window.removeEventListener('pageshow', alRecuperar);
      pausar();
    };
  }, [sesion, avisos]);
  const instantanea = useSyncExternalStore(sesion.suscribir, () => sesion.instantanea);
  return { sesion, instantanea };
}

/** Lo que se dice de la sesión. Con la página cerrada o guardada no repite nada ni deja escrito un nombre. */
class AvisosDeSesion {
  private activo = false;
  private repeticion: number | undefined;
  /** Cuántas veces falta decir que la sesión se cerró, si nadie lo ha oído. */
  private quedan = 0;
  /** Ya se le pasó al narrador, que todavía no lo ha dicho ni descartado. */
  private enCamino = false;
  private conNombre: string | null = null;
  private readonly narrador: Narrador;
  private readonly actual: () => Instantanea;

  constructor(narrador: Narrador, actual: () => Instantanea) {
    this.narrador = narrador;
    this.actual = actual;
  }

  narrar(novedad: Novedad): void {
    switch (novedad.tipo) {
      case 'entró':
        this.nombrar(guion.entro(novedad.nombre));
        return;
      case 'había':
        this.nombrar(guion.haySesionDe(novedad.nombre));
        return;
      case 'salió':
        this.nombrar(guion.salio(novedad.nombre));
        return;
      case 'venció':
        this.quedan = AVISOS_COMO_MAXIMO;
        this.avisarQueSeCerro();
    }
  }

  pausar(): void {
    this.activo = false;
    window.clearTimeout(this.repeticion);
    if (this.conNombre !== null) this.narrador.retirar(this.conNombre);
    this.conNombre = null;
  }

  reanudar(): void {
    if (this.activo) return;
    this.activo = true;
    if (this.quedan > 0 && !this.enCamino) this.repetir();
  }

  private nombrar(texto: string): void {
    this.conNombre = texto;
    this.narrador.narrar(texto, { prioridad: 'resultado' });
  }

  /** Nadie lo pidió: espera a todo lo demás. Si no alcanza a oírse, se repite mientras siga siendo cierto. */
  private avisarQueSeCerro(): void {
    this.quedan -= 1;
    this.enCamino = true;
    this.narrador.narrar(guion.SESION_CERRADA, {
      prioridad: 'aviso',
      alResolver: (sono) => {
        this.enCamino = false;
        if (sono) this.quedan = 0;
        else if (this.quedan > 0) this.repetir();
      },
    });
  }

  private repetir(): void {
    window.clearTimeout(this.repeticion);
    if (!this.activo) return;
    this.repeticion = window.setTimeout(() => {
      const { estado, practica } = this.actual();
      if (estado.tipo === 'sin sesión' && practica) this.avisarQueSeCerro();
      else this.quedan = 0;
    }, REINTENTO_DEL_AVISO_MS);
  }
}
