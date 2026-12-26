/**
 * Modo de narración elegido (RF-18, ADR-0014). Hoy se guarda en este navegador; cuando haya cuentas,
 * el perfil del estudiante mandará sobre esto y se conectará aquí.
 */
export type ModoNarracion = 'lector' | 'voz';

const CLAVE = 'braille.narracion';

/** null si no se ha elegido, si lo guardado no se conoce o si el navegador no deja leerlo. */
export function leerPreferencia(): ModoNarracion | null {
  try {
    const guardado = localStorage.getItem(CLAVE);
    return guardado === 'lector' || guardado === 'voz' ? guardado : null;
  } catch {
    return null;
  }
}

/** false si el navegador no deja guardar: la elección vale solo para esta visita. */
export function guardarPreferencia(modo: ModoNarracion): boolean {
  try {
    localStorage.setItem(CLAVE, modo);
    return true;
  } catch {
    return false;
  }
}
