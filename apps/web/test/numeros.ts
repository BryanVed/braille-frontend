// Los números de los puntos (RF-50) salen mezclados con los demás mensajes. Las pruebas anteriores a RF-50
// siguen exigiendo exactamente los mismos avisos: los números se separan aquí, por su texto exacto, y se
// comprueban en `narrador.test.tsx` y `numeros-practica.test.tsx`.
const NUMERO = '(uno|dos|tres|cuatro|cinco|seis)';
const lista = (parte: string) => `${parte}(, ${parte})*( y ${parte})?`;
const NUEVOS = lista(NUMERO);
const REPETIDOS = `${lista(`el ${NUMERO}`)} ya está(n marcados| marcado)`;

const TEXTO = new RegExp(
  `^(${NUEVOS}|(${NUEVOS}\\. )?${REPETIDOS}|Puntos? marcados?: ${NUEVOS})$`,
  'i',
);

export const esNumero = (texto: string) => TEXTO.test(texto);
