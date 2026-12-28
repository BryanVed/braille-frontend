// Los números de los puntos (RF-50) salen mezclados con los demás mensajes. Las pruebas anteriores a RF-50
// siguen exigiendo exactamente los mismos avisos: los números se separan aquí, por su texto exacto, y se
// comprueban en `narrador.test.tsx` y `numeros-practica.test.tsx`.
const NUMERO = '(uno|dos|tres|cuatro|cinco|seis)';
const VARIOS = (parte: string) => `${parte}(, ${parte})* y ${parte}`;
const NUEVOS = `(${NUMERO}|${VARIOS(NUMERO)}|Punto marcado: ${NUMERO}|Puntos marcados: ${VARIOS(NUMERO)})`;
const EL = `el ${NUMERO}`;
const REPETIDOS = `(${EL} ya está marcado|${VARIOS(EL)} ya están marcados)`;

const TEXTO = new RegExp(`^(${NUEVOS}|(${NUEVOS}\\. )?${REPETIDOS})$`, 'i');

/** Exacto: ni una concordancia mala ni un punto dos veces pasan por un número. */
export function esNumero(texto: string): boolean {
  // Por palabras enteras: «marcados» termina en «dos».
  const puntos = texto.toLowerCase().match(new RegExp(`\\b${NUMERO}\\b`, 'g')) ?? [];
  return TEXTO.test(texto) && new Set(puntos).size === puntos.length;
}
