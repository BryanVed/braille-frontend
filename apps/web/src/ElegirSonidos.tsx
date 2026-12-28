import * as guion from './narracion/guion';
import type { ModoNarracion } from './narracion/preferencia';

interface PropsElegirSonidos {
  activados: boolean;
  /** false si el navegador no tiene audio o falló. */
  disponible: boolean;
  modoNarracion: ModoNarracion;
  /** Se llama también sin audio: entonces no cambia nada, pero se explica el motivo. */
  onElegir: (activados: boolean) => void;
}

/**
 * Apaga los clics y los tonos (RF-36). Es provisional y no se guarda, como los demás ajustes de la
 * escritura. Sin audio la casilla queda sin efecto, pero no se deshabilita: así el lector de pantalla la
 * encuentra y dice por qué.
 */
export function ElegirSonidos({
  activados,
  disponible,
  modoNarracion,
  onElegir,
}: PropsElegirSonidos) {
  return (
    <>
      <h3 id="t-sonidos">Qué se oye al escribir</h3>
      <p id="nota-sonidos" className="nota">
        {guion.NOTA_SONIDOS}
      </p>
      {!disponible && <p id="sin-audio">{guion.sinAudio(modoNarracion)}</p>}
      <label className="casilla">
        <input
          type="checkbox"
          checked={activados && disponible}
          aria-disabled={!disponible}
          aria-describedby={disponible ? 'nota-sonidos' : 'sin-audio nota-sonidos'}
          onChange={(e) => onElegir(e.target.checked)}
        />
        Reproducir clics y tonos
      </label>
    </>
  );
}
