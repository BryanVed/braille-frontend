import type { AcordeEnCurso, Mascara } from './puerto';

/**
 * Entrada de seis teclas estilo Perkins: F, D, S = puntos 1, 2, 3; J, K, L = puntos 4, 5, 6.
 * Se usa `KeyboardEvent.code` (posición física), así funciona igual con teclado español o inglés.
 */
export const TECLA_A_PUNTO: Readonly<Record<string, number>> = {
  KeyF: 1,
  KeyD: 2,
  KeyS: 3,
  KeyJ: 4,
  KeyK: 5,
  KeyL: 6,
};

export interface LectorSeisTeclas {
  /** Devuelve true si la tecla es de puntos (para que la interfaz llame a preventDefault). */
  teclaAbajo(codigo: string, repetida?: boolean): boolean;
  teclaArriba(codigo: string): boolean;
  /** Olvida lo que se escribía. Las teclas que sigan presionadas se ignoran hasta soltarlas todas. */
  descartar(): void;
  /** true si quedan presionadas teclas que se ignoran. */
  readonly sinSoltar: boolean;
  reiniciar(): void;
}

/**
 * Emite el acorde cuando se sueltan todas las teclas, igual que el firmware con los pulsadores
 * (docs/PROTOCOLO.md § 4, Escritura). El acorde son las teclas que estaban presionadas a la vez
 * justo después de la última que se presionó: soltarlas una por una no las quita, pero una tecla
 * que se soltó antes de presionar otra ya no cuenta (así se corrige una tecla equivocada).
 */
export function crearLectorSeisTeclas(
  onAcorde: (mascara: Mascara) => void,
  onCambio?: (estado: AcordeEnCurso) => void,
): LectorSeisTeclas {
  const presionadas = new Set<string>();
  let acorde = 0;
  /** true si las teclas presionadas se descartaron: no escriben nada hasta soltarlas todas. */
  let ignoradas = false;

  function mascaraPresionada(): Mascara {
    let mascara = 0;
    for (const codigo of presionadas) mascara |= 1 << (TECLA_A_PUNTO[codigo]! - 1);
    return mascara;
  }

  function avisar() {
    onCambio?.({ presionados: ignoradas ? 0 : mascaraPresionada(), acorde });
  }

  return {
    teclaAbajo(codigo, repetida = false) {
      if (TECLA_A_PUNTO[codigo] === undefined) return false;
      if (!repetida) {
        presionadas.add(codigo);
        if (!ignoradas) acorde = mascaraPresionada();
        avisar();
      }
      return true;
    },
    teclaArriba(codigo) {
      if (TECLA_A_PUNTO[codigo] === undefined) return false;
      presionadas.delete(codigo);
      if (presionadas.size === 0 && acorde > 0) {
        const mascara = acorde;
        acorde = 0;
        onAcorde(mascara);
      }
      if (presionadas.size === 0) ignoradas = false;
      avisar();
      return true;
    },
    descartar() {
      ignoradas = presionadas.size > 0;
      acorde = 0;
      avisar();
    },
    get sinSoltar() {
      return ignoradas;
    },
    reiniciar() {
      presionadas.clear();
      ignoradas = false;
      acorde = 0;
      avisar();
    },
  };
}
