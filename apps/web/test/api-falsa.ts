// API falsa: reemplaza `fetch`. Ninguna prueba llama a la red. Las respuestas copian las de
// `braille-backend` (`sesion-acceso.controller.ts` y `problem-details.filter.ts`).
import { vi } from 'vitest';

export const ID_ANA = '0b8f3a52-6c1e-4a57-9d0b-1f2e3d4c5b6a';
export const ID_LUIS = '7c9e6679-7425-40de-944b-e07fc1f90ae7';

/** Lo que devuelve la API al entrar y al consultar. Los nombres son ficticios. */
export const sesionDe = (nombre = 'Ana Ruiz', id = ID_ANA, segundos = 3_600) => ({
  usuario: { id, nombre },
  roles: ['TUTOR'],
  segundosParaInactividad: segundos,
  segundosParaLimite: 86_400,
});

export const json = (estado: number, cuerpo: unknown) =>
  new Response(JSON.stringify(cuerpo), {
    status: estado,
    headers: { 'content-type': 'application/json' },
  });
export const problema = (estado: number, extra: Record<string, unknown> = {}) =>
  new Response(JSON.stringify({ type: 'about:blank', title: 'Error', status: estado, ...extra }), {
    status: estado,
    headers: { 'content-type': 'application/problem+json' },
  });
export const sinContenido = () => new Response(null, { status: 204 });

export const DETALLE_401 =
  'El correo o la contraseña no son correctos. Revíselos e intente otra vez.';
export const DETALLE_429 = 'Demasiados intentos. Espere 15 minutos y vuelva a intentarlo.';
export const sinSesion = () => problema(401, { detail: 'Inicie sesión para continuar.' });
export const sinRed = () => Promise.reject(new TypeError('Failed to fetch'));

export interface Peticion {
  metodo: string;
  ruta: string;
  cuerpo: unknown;
  opciones: RequestInit;
}
type Respuesta = Response | Promise<Response>;
type Metodo = 'GET' | 'POST' | 'DELETE';

/** Una respuesta que llega cuando la prueba lo ordena. Si la petición se cancela, falla como `fetch`. */
export function pendiente() {
  let resolver!: (respuesta: Response) => void;
  let rechazar!: (error: unknown) => void;
  const promesa = new Promise<Response>((si, no) => {
    resolver = si;
    rechazar = no;
  });
  return { promesa, resolver, rechazar };
}

export class ApiFalsa {
  readonly peticiones: Peticion[] = [];
  /** Cómo responde cada operación hasta que la prueba lo cambie. */
  responde: Record<Metodo, () => Respuesta> = {
    GET: sinSesion,
    POST: () => json(201, sesionDe()),
    DELETE: sinContenido,
  };

  readonly fetch = vi.fn((direccion: string, opciones: RequestInit = {}): Promise<Response> => {
    const metodo = (opciones.method ?? 'GET') as Metodo;
    this.peticiones.push({
      metodo,
      ruta: direccion,
      cuerpo: typeof opciones.body === 'string' ? JSON.parse(opciones.body) : undefined,
      opciones,
    });
    const cancelada = new Promise<never>((_, rechazar) => {
      opciones.signal?.addEventListener('abort', () =>
        rechazar(new DOMException('Cancelada', 'AbortError')),
      );
    });
    return Promise.race([Promise.resolve(this.responde[metodo]()), cancelada]);
  });

  /** Cuántas veces se llamó esa operación. */
  veces(metodo: Metodo) {
    return this.peticiones.filter((p) => p.metodo === metodo).length;
  }
}

export function instalarApi(api = new ApiFalsa()): ApiFalsa {
  vi.stubGlobal('fetch', api.fetch);
  return api;
}
