import type { ModoNarracion } from './narracion/preferencia';

interface PropsElegirNarracion {
  /** El modo activo; null si todavía no se ha elegido. */
  modo: ModoNarracion | null;
  /** Elemento que da nombre al grupo de botones. */
  idTitulo: string;
  onElegir: (modo: ModoNarracion) => void;
}

/**
 * Los dos modos de narración, equivalentes (RF-18, ADR-0014). Son botones y no una tecla suelta, que
 * chocaría con los atajos del lector de pantalla (ADR-0018).
 */
export function ElegirNarracion({ modo, idTitulo, onElegir }: PropsElegirNarracion) {
  return (
    <div className="acciones" role="group" aria-labelledby={idTitulo}>
      <button type="button" aria-pressed={modo === 'voz'} onClick={() => onElegir('voz')}>
        Usar la voz del sitio
      </button>
      <button type="button" aria-pressed={modo === 'lector'} onClick={() => onElegir('lector')}>
        Usar mi lector de pantalla
      </button>
    </div>
  );
}
