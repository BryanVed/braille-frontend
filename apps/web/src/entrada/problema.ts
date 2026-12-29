import type { DatosDeEntrada } from '../api/sesion-acceso';
import * as guion from '../narracion/guion';
import type { ResultadoDeEntrar } from '../sesion/sesion';

export type Campo = keyof DatosDeEntrada;

/** Lo que se muestra en el resumen y junto a cada campo cuando no se pudo entrar. */
export interface Problema {
  /** Lo que no es de un campo del formulario. */
  generales: string[];
  campos: Partial<Record<Campo, string>>;
}

const esCampo = (campo: string): campo is Campo => campo === 'correo' || campo === 'contrasena';

/** Solo se comprueba que no estén vacíos: lo demás lo valida la API. null si están los dos. */
export function camposVacios({ correo, contrasena }: DatosDeEntrada): Problema | null {
  const campos: Problema['campos'] = {
    ...(correo.trim() === '' && { correo: guion.FALTA_EL_CORREO }),
    ...(contrasena === '' && { contrasena: guion.FALTA_LA_CONTRASENA }),
  };
  return Object.keys(campos).length > 0 ? { generales: [], campos } : null;
}

/** null si se entró o si el intento se ignoró. */
export function problemaAlEntrar(resultado: ResultadoDeEntrar): Problema | null {
  const general = (texto: string): Problema => ({ generales: [texto], campos: {} });
  switch (resultado.tipo) {
    case 'entró':
    case 'ignorada':
      return null;
    case 'sin respuesta':
      return general(guion.SIN_CONEXION_AL_ENTRAR);
    case 'respuesta inválida':
      return general(guion.FALLO_EL_SERVIDOR);
    case 'rechazada': {
      if (resultado.estado >= 500) return general(guion.FALLO_EL_SERVIDOR);
      const problema: Problema = { generales: [], campos: {} };
      for (const { campo, mensaje } of resultado.errores) {
        if (esCampo(campo) && problema.campos[campo] === undefined) {
          problema.campos[campo] = mensaje;
        } else problema.generales.push(mensaje);
      }
      return resultado.errores.length > 0
        ? problema
        : general(resultado.detalle ?? guion.FALLO_EL_SERVIDOR);
    }
  }
}

/** La contraseña no sirvió, o ya se comprobó: hay que escribirla otra vez. */
export const borraLaContrasena = (resultado: ResultadoDeEntrar) =>
  resultado.tipo === 'entró' ||
  (resultado.tipo === 'rechazada' && (resultado.estado === 401 || resultado.estado === 403));
