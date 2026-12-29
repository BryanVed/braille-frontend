/** La sesión de acceso (RF-56). Contrato: `sesion-acceso.controller.ts` de `braille-backend`. */
import { z } from 'zod';
import { pedir } from './cliente';

const RUTA = '/sesion-acceso';

/** Escrito a mano hasta la etapa 2, que genera los tipos del contrato. Los campos de más se descartan. */
const esquemaSesion = z.object({
  usuario: z.object({ id: z.string().min(1), nombre: z.string().min(1) }),
  roles: z.array(z.enum(['ESTUDIANTE', 'TUTOR', 'ADMINISTRADOR'])).min(1),
  segundosParaInactividad: z.number(),
  segundosParaLimite: z.number(),
});
export type SesionDeAcceso = z.infer<typeof esquemaSesion>;

export interface DatosDeEntrada {
  correo: string;
  /** Va tal como se escribió, con sus espacios. */
  contrasena: string;
}

export const entrar = (cuerpo: DatosDeEntrada) =>
  pedir({ metodo: 'POST', ruta: RUTA, cuerpo, esquema: esquemaSesion });

/** No cuenta como actividad: consultar no alarga la sesión. */
export const consultarSesion = (senal?: AbortSignal) =>
  pedir({ metodo: 'GET', ruta: RUTA, esquema: esquemaSesion, senal });

/** Se puede repetir: responde bien aunque la sesión ya no exista. */
export const salir = () => pedir({ metodo: 'DELETE', ruta: RUTA, esquema: null });
