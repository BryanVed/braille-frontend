/** Cuánto se espera a que la celda confirme que bajó antes de cerrar el puerto de todos modos. */
export const ESPERA_DE_BAJADA_MS = 1_500;

/** Lo que la práctica en pantalla deja hacer desde fuera. */
export interface AccionesDePractica {
  /** Deja de atender y de narrar en el acto. La promesa termina cuando el puerto queda cerrado. */
  cerrar: () => Promise<void>;
  /** Hay algo que se perdería al cerrarla: letras presentadas, aciertos o puntos marcados. */
  hayAvance: () => boolean;
  /** Pone el foco donde sigue el ejercicio. */
  enfocarEjercicio: () => void;
}

/**
 * Con qué el sitio cierra la práctica cuando se cierra la sesión o entra otra persona (RF-56). Cerrar es una
 * orden explícita: si se hiciera al desmontar, el montaje doble de StrictMode o una recarga en caliente
 * cerrarían el puerto (caso 225).
 */
export class ControlDePractica {
  private acciones: AccionesDePractica | null = null;
  private cierreEnCurso: Promise<void> = Promise.resolve();

  /** Termina cuando el puerto de la práctica anterior queda cerrado. Nunca falla. */
  get cierre(): Promise<void> {
    return this.cierreEnCurso;
  }

  /** La llama la práctica al mostrarse. Devuelve cómo dejar de estar a cargo. */
  registrar(acciones: AccionesDePractica): () => void {
    this.acciones = acciones;
    return () => {
      if (this.acciones === acciones) this.acciones = null;
    };
  }

  /** Cierra la práctica en pantalla, si hay una. Al volver, ya nada de ella suena ni se anuncia. */
  cerrar(): void {
    const acciones = this.acciones;
    this.acciones = null;
    if (!acciones) return;
    const anterior = this.cierreEnCurso;
    const actual = acciones.cerrar().catch(() => undefined);
    this.cierreEnCurso = Promise.all([anterior, actual]).then(() => undefined);
  }

  hayAvance(): boolean {
    return this.acciones?.hayAvance() ?? false;
  }

  enfocarEjercicio(): void {
    this.acciones?.enfocarEjercicio();
  }
}
