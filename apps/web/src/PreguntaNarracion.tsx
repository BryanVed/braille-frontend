import { useEffect, useRef } from 'react';
import { ElegirNarracion } from './ElegirNarracion';
import type { ModoNarracion } from './narracion/preferencia';

/** Primera visita, sin un modo guardado (RF-18): solo se pregunta, y la voz del sitio no suena. */
export function PreguntaNarracion({ onElegir }: { onElegir: (modo: ModoNarracion) => void }) {
  const tituloRef = useRef<HTMLHeadingElement>(null);
  useEffect(() => tituloRef.current?.focus(), []);
  return (
    <section aria-labelledby="t-narracion" className="barra-ajustes">
      <h2 id="t-narracion" ref={tituloRef} tabIndex={-1}>
        Cómo quiere oír el sitio
      </h2>
      <ElegirNarracion modo={null} idTitulo="t-narracion" onElegir={onElegir} />
    </section>
  );
}
