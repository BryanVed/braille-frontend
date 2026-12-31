import { useEffect, useState, useSyncExternalStore } from 'react';
import * as guion from '../narracion/guion';
import type { Narrador } from '../narracion/narrador';
import type { ControlDePractica } from '../practica/ControlDePractica';
import { Sesion, type Instantanea, type Novedad } from './sesion';

/** Cada cuánto y cuántas veces se vuelve a decir un aviso de la sesión, si algo más urgente lo calló. */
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
    const avisos = new AvisosDeSesion(narrador, nueva);
    return { sesion: nueva, avisos };
  });
  useEffect(() => sesion.iniciar(), [sesion]);
  useEffect(() => {
    const pausar = () => avisos.pausar();
    const alRecuperar = (evento: PageTransitionEvent) => {
      if (evento.persisted) avisos.reanudar();
    };
    avisos.reanudar();
    const dejarDeMirar = sesion.suscribir(() => avisos.retirarLoQueCambio());
    window.addEventListener('pagehide', pausar);
    window.addEventListener('pageshow', alRecuperar);
    return () => {
      window.removeEventListener('pagehide', pausar);
      window.removeEventListener('pageshow', alRecuperar);
      dejarDeMirar();
      pausar();
    };
  }, [sesion, avisos]);
  const instantanea = useSyncExternalStore(sesion.suscribir, () => sesion.instantanea);
  return { sesion, instantanea };
}

/** Un aviso que nadie pidió. */
interface Aviso {
  texto: string;
  sigueSiendoCierto: (instantanea: Instantanea) => boolean;
}
const SE_CERRO: Aviso = {
  texto: guion.SESION_CERRADA,
  sigueSiendoCierto: ({ estado, practica }) => estado.tipo === 'sin sesión' && practica !== null,
};
const SIN_CONFIRMAR: Aviso = {
  texto: guion.SESION_SIN_CONFIRMAR,
  sigueSiendoCierto: ({ estado }) => estado.tipo === 'abierta' && estado.porConfirmar === 'falló',
};

/** Lo que se dice de la sesión. Con la página cerrada o guardada no repite nada ni deja escrito un nombre. */
class AvisosDeSesion {
  private activo = false;
  private repeticion: number | undefined;
  /** El aviso que nadie ha oído todavía y cuántas veces más se puede decir. */
  private pendiente: { aviso: Aviso; quedan: number; enCamino: boolean } | null = null;
  private sinConfirmar = false;
  private conNombre: string | null = null;
  private readonly narrador: Narrador;
  private readonly sesion: Sesion;

  constructor(narrador: Narrador, sesion: Sesion) {
    this.narrador = narrador;
    this.sesion = sesion;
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
        this.avisar(SE_CERRO);
        return;
      case 'sin confirmar':
        this.sinConfirmar = true;
        this.avisar(SIN_CONFIRMAR);
    }
  }

  /** Se pidió comprobar otra vez, se supo de quién es la sesión o se guardó la página. */
  retirarLoQueCambio(): void {
    if (!this.sinConfirmar || SIN_CONFIRMAR.sigueSiendoCierto(this.sesion.instantanea)) return;
    this.sinConfirmar = false;
    if (this.pendiente?.aviso === SIN_CONFIRMAR) this.olvidar();
    this.narrador.retirar(SIN_CONFIRMAR.texto);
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
    if (this.pendiente && !this.pendiente.enCamino) this.repetir();
  }

  private nombrar(texto: string): void {
    this.conNombre = texto;
    this.narrador.narrar(texto, { prioridad: 'resultado' });
  }

  private avisar(aviso: Aviso): void {
    this.olvidar();
    this.pendiente = { aviso, quedan: AVISOS_COMO_MAXIMO, enCamino: false };
    this.decirPendiente();
  }

  private olvidar(): void {
    window.clearTimeout(this.repeticion);
    this.pendiente = null;
  }

  /** Espera a todo lo demás. Si no alcanza a oírse, se repite mientras siga siendo cierto. */
  private decirPendiente(): void {
    const { pendiente } = this;
    if (!pendiente) return;
    pendiente.quedan -= 1;
    pendiente.enCamino = true;
    this.narrador.narrar(pendiente.aviso.texto, {
      prioridad: 'aviso',
      elNombreLoEspera: true,
      alResolver: (sono) => {
        if (this.pendiente !== pendiente) return; // ya se dice otro o dejó de ser cierto
        pendiente.enCamino = false;
        if (sono || pendiente.quedan === 0) this.pendiente = null;
        else this.repetir();
      },
    });
  }

  private repetir(): void {
    window.clearTimeout(this.repeticion);
    if (!this.activo) return;
    this.repeticion = window.setTimeout(() => {
      if (this.sesion.averiguando) this.repetir();
      else if (this.pendiente?.aviso.sigueSiendoCierto(this.sesion.instantanea)) {
        this.decirPendiente();
      } else this.pendiente = null;
    }, REINTENTO_DEL_AVISO_MS);
  }
}
