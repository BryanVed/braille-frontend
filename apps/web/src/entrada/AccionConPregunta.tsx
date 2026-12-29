import { useEffect, useId, useRef, useState } from 'react';
import type { Narrador } from '../narracion/narrador';

interface PropsAccion {
  narrador: Narrador;
  /** Nombre del botón que siempre se ve. */
  etiqueta: string;
  pregunta: string;
  /** Nombre del botón que confirma. */
  confirmacion: string;
  /** Solo se pregunta si se perdería lo avanzado (P28). */
  hayQuePreguntar: () => boolean;
  /** Ya se está haciendo: el botón conserva el foco y no hace nada. */
  ocupada?: boolean;
  onHacer: () => void;
}

/** Una acción que cierra la práctica. La pregunta va en la misma página: mientras tanto, la práctica sigue. */
export function AccionConPregunta({
  narrador,
  etiqueta,
  pregunta,
  confirmacion,
  hayQuePreguntar,
  ocupada = false,
  onHacer,
}: PropsAccion) {
  const id = useId();
  const [preguntando, setPreguntando] = useState(false);
  const preguntaRef = useRef<HTMLParagraphElement>(null);
  const botonRef = useRef<HTMLButtonElement>(null);
  /** El foco vuelve al botón cuando desaparece la pregunta. */
  const estabaPreguntandoRef = useRef(false);

  useEffect(() => {
    if (preguntando) preguntaRef.current?.focus();
    else if (estabaPreguntandoRef.current) botonRef.current?.focus();
    estabaPreguntandoRef.current = preguntando;
  }, [preguntando]);

  function pedir() {
    if (ocupada) return;
    if (!hayQuePreguntar()) {
      onHacer();
      return;
    }
    setPreguntando(true);
    // El lector de pantalla lee la pregunta al recibir el foco.
    if (narrador.usaVoz) narrador.narrar(pregunta);
  }

  if (!preguntando) {
    return (
      <button type="button" ref={botonRef} aria-disabled={ocupada} onClick={pedir}>
        {etiqueta}
      </button>
    );
  }
  return (
    <div role="group" aria-labelledby={id}>
      <p id={id} ref={preguntaRef} tabIndex={-1}>
        {pregunta}
      </p>
      <div className="acciones">
        <button type="button" onClick={() => setPreguntando(false)}>
          Seguir practicando
        </button>
        <button
          type="button"
          aria-disabled={ocupada}
          onClick={() => {
            if (ocupada) return;
            setPreguntando(false);
            onHacer();
          }}
        >
          {confirmacion}
        </button>
      </div>
    </div>
  );
}
