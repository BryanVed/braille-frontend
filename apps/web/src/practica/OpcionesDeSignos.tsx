import { describirPuntos, esLetra, type Signo } from '@braille/core';

export interface GrupoDeSignos {
  titulo: string;
  signos: readonly Signo[];
}

interface PropsOpciones {
  grupos: readonly GrupoDeSignos[];
  /** Solo donde no se pide escribir el signo: al dictar, los puntos son la respuesta (RF-35). */
  conPuntos?: boolean;
}

/** "d" o "signo de mayúscula"; con sus puntos, "d: puntos 1, 4 y 5". */
function etiquetaDeSigno(signo: Signo, conPuntos: boolean): string {
  const nombre = esLetra(signo) ? signo.id : signo.nombre;
  return conPuntos ? `${nombre}: ${describirPuntos(signo.mascara)}` : nombre;
}

export function OpcionesDeSignos({ grupos, conPuntos = false }: PropsOpciones) {
  return grupos.map(({ titulo, signos }) => (
    <optgroup key={titulo} label={titulo}>
      {signos.map((s) => (
        <option key={s.id} value={s.id}>
          {etiquetaDeSigno(s, conPuntos)}
        </option>
      ))}
    </optgroup>
  ));
}
