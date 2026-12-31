import type { Orientacion } from '@braille/core';
import { ElegirNarracion } from '../ElegirNarracion';
import { ElegirOrientacion } from '../ElegirOrientacion';
import { ElegirSonidos } from '../ElegirSonidos';
import { ElegirTiempoDeCierre } from '../ElegirTiempoDeCierre';
import type { ModoNarracion } from '../narracion/preferencia';

interface PropsAjustes {
  modoNarracion: ModoNarracion;
  onElegirNarracion: (modo: ModoNarracion) => void;
  orientacion: Orientacion;
  onElegirOrientacion: (orientacion: Orientacion) => void;
  segundos: number;
  onElegirSegundos: (segundos: number) => void;
  numeros: boolean;
  onElegirNumeros: (activados: boolean) => void;
  sonidos: boolean;
  onElegirSonidos: (activados: boolean) => void;
  hayAudio: boolean;
  enElModuloCero: boolean;
}

/** «Ajustes»: la narración y los controles provisionales de la escritura. */
export function SeccionAjustes({
  modoNarracion,
  onElegirNarracion,
  orientacion,
  onElegirOrientacion,
  segundos,
  onElegirSegundos,
  numeros,
  onElegirNumeros,
  sonidos,
  onElegirSonidos,
  hayAudio,
  enElModuloCero,
}: PropsAjustes) {
  return (
    <section aria-labelledby="t-ajustes" className="barra-ajustes">
      <h2 id="t-ajustes">Ajustes</h2>
      <h3 id="t-narracion">Cómo quiere oír el sitio</h3>
      <ElegirNarracion modo={modoNarracion} idTitulo="t-narracion" onElegir={onElegirNarracion} />
      <ElegirOrientacion orientacion={orientacion} onElegir={onElegirOrientacion} />
      <ElegirTiempoDeCierre segundos={segundos} onElegir={onElegirSegundos} />
      <ElegirSonidos
        numeros={numeros}
        onElegirNumeros={onElegirNumeros}
        sonidos={sonidos}
        onElegirSonidos={onElegirSonidos}
        hayAudio={hayAudio}
        modoNarracion={modoNarracion}
        enElModuloCero={enElModuloCero}
      />
    </section>
  );
}
