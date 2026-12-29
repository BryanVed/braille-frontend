/**
 * Único dueño de lo que el sitio sabe de la sesión y de quién es la práctica (ADR-0027). Decide cuándo
 * consultar y descarta lo que llega tarde. No narra ni dibuja: avisa con `alOcurrir`.
 */
import {
  consultarSesion,
  entrar,
  salir,
  type DatosDeEntrada,
  type SesionDeAcceso,
} from '../api/sesion-acceso';
import type { Rechazada } from '../api/cliente';

/**
 * El navegador recuperó la página guardada y todavía no se sabe de quién es la sesión: el nombre no se ve
 * (casos 208 y 230). Primero se consulta en silencio; si falla se avisa, y la persona puede pedirla otra vez.
 */
export type PorConfirmar = 'consultando' | 'falló' | 'pedida';

export type EstadoDeSesion =
  | { tipo: 'consultando' }
  | { tipo: 'abierta'; persona: SesionDeAcceso['usuario']; porConfirmar?: PorConfirmar }
  | { tipo: 'sin sesión' }
  /** Nunca se supone «sin sesión» porque falló la red. */
  | { tipo: 'sin respuesta'; motivo: 'red' | 'servidor' };

export interface Practica {
  /** Cambia con cada práctica nueva: la pantalla lo usa para no mezclar dos. */
  numero: number;
  /** El `id` de la persona; null si se practica sin entrar (P24). */
  de: string | null;
}

export interface Instantanea {
  estado: EstadoDeSesion;
  /** Sigue aunque la sesión venza (ADR-0021): solo la quitan la salida y otra persona. */
  practica: Practica | null;
}

export type Novedad =
  | { tipo: 'entró' | 'salió'; nombre: string }
  /** Una consulta encontró una sesión: puede ser de otra persona. */
  | { tipo: 'había'; nombre: string }
  | { tipo: 'venció' }
  /** Una consulta que la persona espera no dijo de quién es la sesión (caso 230). */
  | { tipo: 'sin confirmar' };

/** `ignorada`: ya se estaba entrando o saliendo. */
export type ResultadoDeEntrar =
  Rechazada | { tipo: 'entró' | 'ignorada' | 'sin respuesta' | 'respuesta inválida' };
export type ResultadoDeSalir =
  Rechazada | { tipo: 'salió' | 'ignorada' | 'sin respuesta' | 'respuesta inválida' };

interface Opciones {
  /** Empieza con una práctica abierta sin entrar. Solo en desarrollo (P24). */
  sinEntrar: boolean;
  /** Se llama antes de cambiar nada, para que lo pendiente ya no pueda hablar ni mover la celda. */
  cerrarPractica: () => void;
  alOcurrir: (novedad: Novedad) => void;
}

/** Vencer, volver a la pestaña y recuperar la red suelen coincidir al despertar el equipo: basta una consulta. */
const CONSULTAS_JUNTAS_MS = 1_000;

/** Sin red la consulta falla en el acto: el segundo clic de un doble clic no pide otra. */
const DOBLE_CLIC_MS = 500;

const SIN_SESION: EstadoDeSesion = { tipo: 'sin sesión' };

export class Sesion {
  private actual: Instantanea;
  private practicas = 0;
  private readonly oyentes = new Set<() => void>();
  private consulta: AbortController | null = null;
  /** La última consulta pedida desde fuera, para no repetirla si acaba de salir. */
  private reciente: { desde: number; respuesta: Promise<boolean> } | null = null;
  private pedidaDesde = -Infinity;
  private vencimiento: ReturnType<typeof setTimeout> | undefined;
  /** Se está entrando o saliendo: manda esa respuesta, no la de una consulta. */
  private ocupada = false;
  private consultarDespues = false;

  constructor(private readonly opciones: Opciones) {
    this.actual = {
      estado: { tipo: 'consultando' },
      practica: opciones.sinEntrar ? this.nuevaPractica(null) : null,
    };
  }

  /** Para `useSyncExternalStore`: es el mismo objeto mientras no cambie nada. */
  get instantanea(): Instantanea {
    return this.actual;
  }

  /** Lo que se sabe de la sesión puede cambiar en un momento. */
  get averiguando(): boolean {
    return this.ocupada || this.consulta !== null;
  }

  readonly suscribir = (oyente: () => void) => {
    this.oyentes.add(oyente);
    return () => {
      this.oyentes.delete(oyente);
    };
  };

  /** Consulta y se queda atenta a la pestaña y a la red. Devuelve cómo dejar de hacerlo. */
  iniciar(): () => void {
    const consultar = () => void this.consultar();
    const alMostrar = () => document.visibilityState === 'visible' && consultar();
    const alRecuperar = (evento: PageTransitionEvent) => evento.persisted && consultar();
    const alGuardar = () => this.guardarPagina();
    document.addEventListener('visibilitychange', alMostrar);
    window.addEventListener('online', consultar);
    window.addEventListener('pagehide', alGuardar);
    window.addEventListener('pageshow', alRecuperar);
    consultar();
    return () => {
      document.removeEventListener('visibilitychange', alMostrar);
      window.removeEventListener('online', consultar);
      window.removeEventListener('pagehide', alGuardar);
      window.removeEventListener('pageshow', alRecuperar);
      this.cancelarConsulta();
      clearTimeout(this.vencimiento);
    };
  }

  /** Devuelve false si se descartó, porque después se pidió otra cosa: su resultado no dice nada. */
  async consultar(): Promise<boolean> {
    if (this.ocupada) {
      this.consultarDespues = true;
      return false;
    }
    const ahora = performance.now();
    if (this.consulta && this.reciente && ahora - this.reciente.desde < CONSULTAS_JUNTAS_MS) {
      return this.reciente.respuesta;
    }
    const respuesta = this.preguntar(false).then((resultado) => resultado !== 'descartada');
    this.reciente = { desde: ahora, respuesta };
    return respuesta;
  }

  /** La persona pide comprobar otra vez de quién es la sesión (caso 230). */
  volverAComprobar(): void {
    const { estado } = this.actual;
    if (estado.tipo !== 'abierta' || estado.porConfirmar !== 'falló') return;
    const ahora = performance.now();
    if (ahora - this.pedidaDesde < DOBLE_CLIC_MS) return;
    this.pedidaDesde = ahora;
    this.cambiar({ estado: { ...estado, porConfirmar: 'pedida' } });
    void this.consultar();
  }

  /** `trasUnIntento`: no se sabe si se alcanzó a entrar. */
  private async preguntar(trasUnIntento: boolean): Promise<'abierta' | 'otra' | 'descartada'> {
    this.cancelarConsulta();
    const consulta = new AbortController();
    this.consulta = consulta;
    const resultado = await consultarSesion(consulta.signal);
    if (this.consulta !== consulta) return 'descartada'; // después se pidió otra cosa
    this.consulta = null;
    if (resultado.tipo === 'bien') {
      this.abrir(resultado.datos, trasUnIntento ? 'había' : this.comoSeDice(resultado.datos));
      return 'abierta';
    }
    if (resultado.tipo === 'rechazada' && resultado.estado === 401) {
      const vencio = this.actual.estado.tipo === 'abierta';
      this.cambiar({ estado: SIN_SESION });
      if (vencio) this.opciones.alOcurrir({ tipo: 'venció' });
      return 'otra';
    }
    // Lo que ya se sabía sigue valiendo; se vuelve a consultar al volver la red o la pestaña.
    const { estado } = this.actual;
    if (estado.tipo === 'consultando' || estado.tipo === 'sin respuesta') {
      const motivo = resultado.tipo === 'sin respuesta' ? 'red' : 'servidor';
      this.cambiar({ estado: { tipo: 'sin respuesta', motivo } });
    } else if (estado.tipo === 'abierta' && estado.porConfirmar) {
      const yaSeDijo = estado.porConfirmar === 'falló';
      this.cambiar({ estado: { ...estado, porConfirmar: 'falló' } });
      if (!yaSeDijo) this.opciones.alOcurrir({ tipo: 'sin confirmar' });
    }
    return 'otra';
  }

  async entrar(datos: DatosDeEntrada): Promise<ResultadoDeEntrar> {
    if (this.ocupada) return { tipo: 'ignorada' };
    return this.ocupar(async () => {
      const resultado = await entrar(datos);
      if (resultado.tipo === 'bien') {
        this.abrir(resultado.datos, 'entró');
        return { tipo: 'entró' };
      }
      if (resultado.tipo === 'rechazada') {
        // La API ya responde: se averigua lo que antes no se pudo saber.
        if (this.actual.estado.tipo === 'sin respuesta') this.consultarDespues = true;
        return resultado;
      }
      if ((await this.preguntar(true)) === 'abierta') return { tipo: 'entró' };
      return { tipo: resultado.tipo === 'respuesta inválida' ? resultado.tipo : 'sin respuesta' };
    });
  }

  /** Primero el servidor (P25): hasta que confirma, la práctica no cambia. */
  async salir(): Promise<ResultadoDeSalir> {
    const { estado } = this.actual;
    if (this.ocupada || estado.tipo !== 'abierta') return { tipo: 'ignorada' };
    return this.ocupar(async () => {
      const resultado = await salir();
      if (resultado.tipo === 'rechazada') return resultado;
      if (resultado.tipo !== 'bien') {
        return { tipo: resultado.tipo === 'respuesta inválida' ? resultado.tipo : 'sin respuesta' };
      }
      clearTimeout(this.vencimiento);
      this.consultarDespues = false;
      this.opciones.cerrarPractica();
      this.cambiar({ estado: SIN_SESION, practica: null });
      this.opciones.alOcurrir({ tipo: 'salió', nombre: estado.persona.nombre });
      return { tipo: 'salió' };
    });
  }

  /** Solo en desarrollo: lo decide quien la llama. */
  practicarSinEntrar(): void {
    if (!this.actual.practica) this.cambiar({ practica: this.nuevaPractica(null) });
  }

  /** Cierra la práctica sin sesión para ir a la entrada (caso 226). */
  dejarPractica(): void {
    if (!this.actual.practica) return;
    this.opciones.cerrarPractica();
    this.cambiar({ practica: null });
  }

  private async ocupar<T>(hacer: () => Promise<T>): Promise<T> {
    this.ocupada = true;
    this.cancelarConsulta();
    try {
      return await hacer();
    } finally {
      this.ocupada = false;
      if (this.consultarDespues) {
        this.consultarDespues = false;
        void this.consultar();
      }
    }
  }

  private abrir(sesion: SesionDeAcceso, novedad: 'entró' | 'había' | null): void {
    const { id, nombre } = sesion.usuario;
    let { practica } = this.actual;
    if (practica && practica.de !== null && practica.de !== id) {
      this.opciones.cerrarPractica();
      practica = null;
    }
    if (practica === null) practica = this.nuevaPractica(id);
    else if (practica.de === null) practica = { ...practica, de: id };
    this.programarVencimiento(sesion);
    this.cambiar({ estado: { tipo: 'abierta', persona: { id, nombre } }, practica });
    if (novedad) this.opciones.alOcurrir({ tipo: novedad, nombre });
  }

  /** Qué se dice de una sesión que encontró una consulta; null si no es una novedad. */
  private comoSeDice({ usuario }: SesionDeAcceso): 'entró' | 'había' | null {
    const { estado, practica } = this.actual;
    if (estado.tipo === 'consultando') return null; // al abrir el sitio
    if (estado.tipo === 'abierta' && estado.persona.id === usuario.id) return null;
    return practica?.de ? 'entró' : 'había';
  }

  /** La API redondea los segundos hacia abajo: con uno más, nunca se consulta antes ni sin parar. */
  private programarVencimiento(sesion: SesionDeAcceso): void {
    clearTimeout(this.vencimiento);
    const segundos = Math.min(sesion.segundosParaInactividad, sesion.segundosParaLimite);
    this.vencimiento = setTimeout(() => void this.consultar(), (Math.max(segundos, 0) + 1) * 1_000);
  }

  /** El navegador puede guardar la página y mostrarla después de que otra persona usó el equipo. */
  private guardarPagina(): void {
    this.cancelarConsulta(); // lo que responda ya no sirve para confirmar a nadie
    clearTimeout(this.vencimiento); // al recuperarla se consulta de todos modos
    const { estado } = this.actual;
    if (estado.tipo === 'abierta')
      this.cambiar({ estado: { ...estado, porConfirmar: 'consultando' } });
  }

  private cancelarConsulta(): void {
    this.consulta?.abort();
    this.consulta = null;
  }

  private nuevaPractica(de: string | null): Practica {
    this.practicas += 1;
    return { numero: this.practicas, de };
  }

  private cambiar(cambio: Partial<Instantanea>): void {
    const nueva = { ...this.actual, ...cambio };
    if (JSON.stringify(nueva) === JSON.stringify(this.actual)) return;
    this.actual = nueva;
    this.oyentes.forEach((oyente) => oyente());
  }
}
