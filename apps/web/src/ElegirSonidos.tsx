import * as guion from './narracion/guion';
import type { ModoNarracion } from './narracion/preferencia';

interface PropsElegirSonidos {
  /** El número de cada punto (RF-50). */
  numeros: boolean;
  onElegirNumeros: (activados: boolean) => void;
  /** Los clics y los tonos (RF-36). */
  sonidos: boolean;
  /** Se llama también sin audio: entonces no cambia nada, pero se explica el motivo. */
  onElegirSonidos: (activados: boolean) => void;
  /** false si el navegador no tiene audio o falló. */
  hayAudio: boolean;
  modoNarracion: ModoNarracion;
  /** Se practica el módulo 0: allí la nota es otra (RF-44). */
  enElModuloCero: boolean;
}

/**
 * Qué se oye al escribir: el número de cada punto (RF-50), y los clics y los tonos (RF-36). Es provisional
 * y no se guarda, como los demás ajustes de la escritura. La nota es del grupo, para que el lector de
 * pantalla no la repita en cada casilla. Sin audio la segunda queda sin efecto, pero no se deshabilita: así
 * el lector la encuentra y dice por qué.
 */
export function ElegirSonidos({
  numeros,
  onElegirNumeros,
  sonidos,
  onElegirSonidos,
  hayAudio,
  modoNarracion,
  enElModuloCero,
}: PropsElegirSonidos) {
  return (
    <>
      <h3 id="t-sonidos">Qué se oye al escribir</h3>
      <p id="nota-sonidos" className="nota">
        {guion.notaAlEscribir(enElModuloCero)}
      </p>
      <div role="group" aria-labelledby="t-sonidos" aria-describedby="nota-sonidos">
        <label className="casilla">
          <input
            type="checkbox"
            checked={numeros}
            onChange={(e) => onElegirNumeros(e.target.checked)}
          />
          Decir el número de cada punto
        </label>
        <label className="casilla">
          <input
            type="checkbox"
            checked={sonidos && hayAudio}
            aria-disabled={!hayAudio}
            aria-describedby={hayAudio ? undefined : 'sin-audio'}
            onChange={(e) => onElegirSonidos(e.target.checked)}
          />
          Reproducir clics y tonos
        </label>
        {!hayAudio && <p id="sin-audio">{guion.sinAudio(modoNarracion)}</p>}
      </div>
    </>
  );
}
