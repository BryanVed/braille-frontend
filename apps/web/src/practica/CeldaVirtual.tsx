import { PUNTOS, mascaraAPuntos, type Mascara } from '@braille/core';
import { bit } from './bit';

interface PropsCeldaVirtual {
  marcados: Mascara;
  onAlternar: (punto: number) => void;
  onEnviar: () => void;
}

/** Seis puntos que se marcan y se quitan en pantalla, siempre sin espejo (RF-14). */
export function CeldaVirtual({ marcados, onAlternar, onEnviar }: PropsCeldaVirtual) {
  return (
    <section aria-labelledby="t-celda" className="bloque">
      <h4 id="t-celda">Celda virtual</h4>
      <div className="celda celda-virtual" role="group" aria-labelledby="t-celda">
        {PUNTOS.map((p) => (
          <button
            key={p}
            type="button"
            className="punto"
            aria-pressed={(marcados & bit(p)) !== 0}
            onClick={() => onAlternar(p)}
          >
            {p}
          </button>
        ))}
      </div>
      <p className="estado-celda">
        Marcados: {marcados === 0 ? 'ninguno' : mascaraAPuntos(marcados).join(', ')}
      </p>
      <button type="button" onClick={onEnviar}>
        Enviar celda
      </button>
    </section>
  );
}
