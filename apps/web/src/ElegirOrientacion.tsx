import type { Orientacion } from '@braille/core';
import * as guion from './narracion/guion';

interface PropsElegirOrientacion {
  orientacion: Orientacion;
  onElegir: (orientacion: Orientacion) => void;
}

/**
 * Orientación de los botones físicos de escritura (RF-13). Es un control provisional: cuando haya
 * cuentas, la elegirá el tutor y vendrá en el perfil del estudiante. Por eso no se guarda en el
 * navegador: en un equipo compartido, la siguiente persona escribiría invertido sin saber por qué.
 */
export function ElegirOrientacion({ orientacion, onElegir }: PropsElegirOrientacion) {
  return (
    <>
      <h3 id="t-orientacion">Botones de escritura del dispositivo</h3>
      <p className="nota">{guion.NOTA_ORIENTACION}</p>
      <div className="acciones" role="group" aria-labelledby="t-orientacion">
        <button
          type="button"
          aria-pressed={orientacion === 'pizarra'}
          onClick={() => onElegir('pizarra')}
        >
          Pizarra, en espejo
        </button>
        <button
          type="button"
          aria-pressed={orientacion === 'directa'}
          onClick={() => onElegir('directa')}
        >
          Directa, sin espejo
        </button>
      </div>
    </>
  );
}
