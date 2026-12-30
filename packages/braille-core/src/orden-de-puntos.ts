import { PUNTOS, type Punto } from './celda';

/** Orden en que salen los seis puntos en un ejercicio del módulo 0. */
export type OrdenDePuntos = readonly Punto[];

const mismoOrden = (a: OrdenDePuntos, b: OrdenDePuntos) => a.every((punto, i) => punto === b[i]);

function exigirLosSeis(orden: OrdenDePuntos): void {
  if (orden.length !== PUNTOS.length || !PUNTOS.every((punto) => orden.includes(punto))) {
    throw new RangeError(
      `Orden inválido: ${orden.join(', ')}. Deben ser los seis puntos, una vez.`,
    );
  }
}

/**
 * El orden propuesto o, si no sirve, el mismo empezando más adelante. Siempre hay uno: de los seis
 * comienzos posibles, las reglas descartan tres como mucho.
 */
function primeroQueSirva(
  propuesto: OrdenDePuntos,
  sirve: (orden: OrdenDePuntos) => boolean,
): OrdenDePuntos {
  exigirLosSeis(propuesto);
  return propuesto
    .map((_, i) => [...propuesto.slice(i), ...propuesto.slice(0, i)])
    .find((orden) => !mismoOrden(orden, PUNTOS) && sirve(orden))!;
}

/** Al buscar: nunca del 1 al 6 (caso 346). El azar lo pone quien llama. */
export const ordenDeBuscar = (propuesto: OrdenDePuntos): OrdenDePuntos =>
  primeroQueSirva(propuesto, () => true);

/**
 * En el dictado: además, distinto del de buscar y sin empezar en el último punto que se buscó, para que
 * no se responda de memoria (caso 415).
 */
export const ordenDeDictado = (
  propuesto: OrdenDePuntos,
  buscado: OrdenDePuntos,
  ultimoBuscado: Punto,
): OrdenDePuntos =>
  primeroQueSirva(propuesto, (orden) => orden[0] !== ultimoBuscado && !mismoOrden(orden, buscado));
