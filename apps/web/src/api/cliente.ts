/**
 * Único lugar que usa `fetch` (ADR-0027). Dice qué pasó con cada petición, sin excepciones de red: no
 * narra, no navega, no guarda nada y no reintenta. Se decide por el número de estado, nunca por el texto.
 */
import { z } from 'zod';

/** Fija hasta el ADR de despliegue. Siempre `localhost`: con `127.0.0.1` la cookie es de otro sitio. */
const API = 'http://localhost:3000/v1';
/** `fetch` no tiene un límite propio. */
export const TIEMPO_MAXIMO_MS = 15_000;

/** Problem Details de la API. Si algo no tiene la forma esperada, se toma como si no viniera. */
const esquemaProblema = z.object({
  detail: z.string().nullable().catch(null).default(null),
  errores: z
    .array(z.object({ campo: z.string(), mensaje: z.string() }))
    .catch([])
    .default([]),
});
export type ErrorDeCampo = z.infer<typeof esquemaProblema>['errores'][number];

export interface Rechazada {
  tipo: 'rechazada';
  estado: number;
  /** Texto de la API, ya escrito para oírse; null si no lo trae. */
  detalle: string | null;
  errores: ErrorDeCampo[];
}
export type Resultado<T> =
  | { tipo: 'bien'; datos: T }
  | Rechazada
  /** La API aceptó, pero lo que devolvió no se entiende. */
  | { tipo: 'respuesta inválida' }
  /** Sin red, API apagada, origen no permitido o tiempo agotado: el navegador no deja distinguirlos. */
  | { tipo: 'sin respuesta' }
  /** La canceló el propio sitio: no hay nada que decir. */
  | { tipo: 'cancelada' };

interface Peticion<T> {
  metodo: 'GET' | 'POST' | 'DELETE';
  ruta: string;
  cuerpo?: unknown;
  /** null: solo está bien un `204`, que no trae nada que leer. */
  esquema: z.ZodType<T> | null;
  senal?: AbortSignal | undefined;
}

function leerJson(texto: string): unknown {
  try {
    return JSON.parse(texto);
  } catch {
    return undefined;
  }
}

export async function pedir<T = null>({
  metodo,
  ruta,
  cuerpo,
  esquema,
  senal,
}: Peticion<T>): Promise<Resultado<T>> {
  if (senal?.aborted) return { tipo: 'cancelada' };
  const control = new AbortController();
  const cancelar = () => control.abort();
  senal?.addEventListener('abort', cancelar);
  const limite = setTimeout(cancelar, TIEMPO_MAXIMO_MS);
  try {
    const respuesta = await fetch(`${API}${ruta}`, {
      method: metodo,
      credentials: 'include',
      cache: 'no-store',
      signal: control.signal,
      ...(cuerpo !== undefined && {
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(cuerpo),
      }),
    });
    const contenido = leerJson(await respuesta.text()); // también puede cortarse o tardar
    if (!respuesta.ok) {
      const { data } = esquemaProblema.safeParse(contenido);
      return {
        tipo: 'rechazada',
        estado: respuesta.status,
        detalle: data?.detail ?? null,
        errores: data?.errores ?? [],
      };
    }
    if (esquema === null) {
      return respuesta.status === 204
        ? { tipo: 'bien', datos: null as T }
        : { tipo: 'respuesta inválida' };
    }
    const leida = esquema.safeParse(contenido);
    return leida.success ? { tipo: 'bien', datos: leida.data } : { tipo: 'respuesta inválida' };
  } catch {
    return { tipo: senal?.aborted ? 'cancelada' : 'sin respuesta' };
  } finally {
    clearTimeout(limite);
    senal?.removeEventListener('abort', cancelar);
  }
}
