import type { KeyboardEvent, Ref } from 'react';
import { queSeVeDeLoConocido, type AccionDeControl, type EstadoCajetin } from '@braille/core';
import { BotonNarrado } from '../BotonNarrado';
import {
  AREA_DEL_CAJETIN,
  BOTONES_DEL_CAJETIN,
  parteDe,
  tituloDelCajetin,
  verDelCajetin,
} from '../narracion/guion-cajetin';
import type { Narrador } from '../narracion/narrador';

interface PropsSeccionCajetin {
  estado: EstadoCajetin;
  /** Sin él solo queda Repetir, que dice qué pasa con el dispositivo (caso 407). */
  hayDispositivo: boolean;
  /** false también mientras se reinicia: lo que estaba arriba ya no está, y los botones siguen (caso 403). */
  celdaLista: boolean;
  narrador: Pick<Narrador, 'decirControl' | 'olvidarControl'>;
  refSeccion: Ref<HTMLElement>;
  refTitulo: Ref<HTMLHeadingElement>;
  refArea: Ref<HTMLDivElement>;
  onAccionar: (accion: AccionDeControl) => void;
}

/** Con Enter sostenido el navegador repite el clic: solo cuenta la primera vez (caso 324). */
function ignorarRepetido(evento: KeyboardEvent) {
  if (evento.repeat && evento.key === 'Enter') evento.preventDefault();
}

/**
 * Módulo 0 (RF-44): qué parte es, qué hay arriba en la celda y los cuatro botones, siempre en el mismo orden.
 * Un botón que no tiene nada que hacer lo dice, y así el foco nunca se pierde. Lo que está arriba se escribe
 * solo cuando la celda lo confirma.
 */
export function SeccionCajetin({
  estado,
  hayDispositivo,
  celdaLista,
  narrador,
  refSeccion,
  refTitulo,
  refArea,
  onAccionar,
}: PropsSeccionCajetin) {
  const enLaCelda = celdaLista ? verDelCajetin(queSeVeDeLoConocido(estado)) : null;
  const botones = BOTONES_DEL_CAJETIN.filter(
    ({ accion }) => hayDispositivo || accion === 'repetir',
  );

  return (
    <section aria-labelledby="t-cajetin" className="zona" ref={refSeccion}>
      <h2 id="t-cajetin" className="zona-titulo" ref={refTitulo} tabIndex={-1}>
        {tituloDelCajetin(estado)}
      </h2>
      {enLaCelda !== null && <p className="en-la-celda">{enLaCelda}</p>}
      {hayDispositivo && parteDe(estado) === 'buscar' && (
        /* Área de aplicación: el lector de pantalla pasa las teclas de los puntos al sitio. Está antes de los
           cuatro botones (caso 418) y tiene `id` para devolverle el foco al volver el dispositivo (caso 444). */
        /* eslint-disable jsx-a11y/no-noninteractive-element-interactions, jsx-a11y/no-noninteractive-tabindex */
        <div
          ref={refArea}
          id="cajetin-area"
          className="area-escritura"
          role="application"
          tabIndex={0}
          aria-label={AREA_DEL_CAJETIN}
          onKeyDown={(evento) => {
            if (evento.code !== 'Space') return;
            evento.preventDefault();
            if (!evento.repeat) onAccionar('repetir');
          }}
        >
          {AREA_DEL_CAJETIN}
        </div>
        /* eslint-enable jsx-a11y/no-noninteractive-element-interactions, jsx-a11y/no-noninteractive-tabindex */
      )}
      <div className="acciones">
        {botones.map(({ accion, nombre }) => (
          <BotonNarrado
            key={accion}
            narrador={narrador}
            nombre={nombre}
            id={`cajetin-${accion}`}
            onKeyDown={ignorarRepetido}
            onActivar={() => onAccionar(accion)}
          >
            {nombre}
          </BotonNarrado>
        ))}
      </div>
    </section>
  );
}
