import { SEGUNDOS_DE_CIERRE } from '@braille/core';
import * as guion from './narracion/guion';

const { minimo, maximo } = SEGUNDOS_DE_CIERRE;
const OPCIONES = Array.from({ length: maximo - minimo + 1 }, (_, i) => minimo + i);

interface PropsElegirTiempoDeCierre {
  segundos: number;
  onElegir: (segundos: number) => void;
}

/**
 * Tiempo para cerrar la letra que se escribe con los botones (RF-10). Es provisional y no se guarda,
 * como la orientación: en un equipo compartido, la siguiente persona encontraría la letra muy lenta o
 * muy rápida sin saber por qué. Una lista no admite valores inválidos.
 */
export function ElegirTiempoDeCierre({ segundos, onElegir }: PropsElegirTiempoDeCierre) {
  return (
    <>
      <h3 id="t-cierre">Tiempo para cerrar la letra</h3>
      <p id="nota-cierre" className="nota">
        {guion.NOTA_TIEMPO_DE_CIERRE}
      </p>
      <label className="campo">
        Segundos después de soltar el último botón
        <select
          value={segundos}
          aria-describedby="nota-cierre"
          onChange={(e) => onElegir(Number(e.target.value))}
        >
          {OPCIONES.map((n) => (
            <option key={n} value={n}>
              {guion.enSegundos(n)}
            </option>
          ))}
        </select>
      </label>
    </>
  );
}
