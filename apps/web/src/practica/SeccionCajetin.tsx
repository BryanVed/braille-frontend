import type { KeyboardEvent, Ref } from 'react';
import {
  queSeVeDeLoConocido,
  type AccionDeControl,
  type EstadoCajetin,
  type MensajeCajetin,
} from '@braille/core';
import type { LectorSeisTeclas } from '@braille/device';
import { BotonNarrado } from '../BotonNarrado';
import {
  AREA_DEL_CAJETIN,
  BOTONES_DEL_CAJETIN,
  consignaEscrita,
  hayArea,
  opcionesEscritas,
  resultadoEscrito,
  resultadoEscritoAlDictar,
  tituloDelCajetin,
  verDelCajetin,
} from '../narracion/guion-cajetin';
import type { Narrador } from '../narracion/narrador';

interface PropsSeccionCajetin {
  estado: EstadoCajetin;
  /** El último error del punto que se busca o se dicta, o null. */
  ultimoError: MensajeCajetin | null;
  /** Sin él solo queda Repetir, que dice qué pasa con el dispositivo (caso 407). */
  hayDispositivo: boolean;
  /** false también mientras se reinicia: lo que estaba arriba ya no está, y los botones siguen (caso 403). */
  celdaLista: boolean;
  narrador: Pick<Narrador, 'decirControl' | 'olvidarControl'>;
  refSeccion: Ref<HTMLElement>;
  refTitulo: Ref<HTMLHeadingElement>;
  refArea: Ref<HTMLDivElement>;
  /** Solo se llama desde los manejadores de teclado. */
  lector: () => LectorSeisTeclas;
  onAccionar: (accion: AccionDeControl) => void;
}

/** Con Enter sostenido el navegador repite el clic: solo cuenta la primera vez (caso 324). */
function ignorarRepetido(evento: KeyboardEvent) {
  if (evento.repeat && evento.key === 'Enter') evento.preventDefault();
}

/** El último error, con lo que se puede decir de él en ese ejercicio (casos 413 y 414). */
function errorEscrito({ momento, celda }: EstadoCajetin, error: MensajeCajetin | null) {
  if (momento.tipo === 'buscar' && error?.tipo === 'errorAlBuscar')
    return resultadoEscrito(error, celda.estado);
  return momento.tipo === 'dictado' && error?.tipo === 'errorAlDictar'
    ? resultadoEscritoAlDictar(error)
    : null;
}

/**
 * Módulo 0 (RF-44): qué parte es, qué hay arriba en la celda y los cuatro botones, siempre en el mismo orden.
 * Un botón que no tiene nada que hacer lo dice, y así el foco nunca se pierde. Lo que está arriba se escribe
 * solo cuando la celda lo confirma. El último error y las dos opciones también quedan escritos, fuera de la región de
 * avisos: el lector ya los dijo (casos 357, 413 y 414).
 */
export function SeccionCajetin({
  estado,
  ultimoError,
  hayDispositivo,
  celdaLista,
  narrador,
  refSeccion,
  refTitulo,
  refArea,
  lector,
  onAccionar,
}: PropsSeccionCajetin) {
  const { menu } = estado;
  const enLaCelda = celdaLista ? verDelCajetin(queSeVeDeLoConocido(estado)) : null;
  const resultado = celdaLista && menu === null ? errorEscrito(estado, ultimoError) : null;
  const consigna = celdaLista ? consignaEscrita(estado) : null;
  const opciones = celdaLista ? opcionesEscritas(estado) : null;
  const botones = BOTONES_DEL_CAJETIN.filter(
    ({ accion }) => hayDispositivo || accion === 'repetir',
  );

  return (
    <section aria-labelledby="t-cajetin" className="zona" ref={refSeccion}>
      <h2 id="t-cajetin" className="zona-titulo" ref={refTitulo} tabIndex={-1}>
        {tituloDelCajetin(estado)}
      </h2>
      {enLaCelda !== null && <p className="en-la-celda">{enLaCelda}</p>}
      {consigna !== null && <p className="consigna-del-dictado">{consigna}</p>}
      {resultado !== null && <p className="resultado-al-buscar">{resultado}</p>}
      {opciones !== null && (
        <ul className="opciones-al-buscar" aria-label="Opciones">
          {opciones.textos.map((texto, i) => (
            <li key={texto} aria-current={opciones.actual === i + 1 ? 'true' : undefined}>
              {texto}
            </li>
          ))}
        </ul>
      )}
      {hayDispositivo && hayArea(estado) && (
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
            if (lector().teclaAbajo(evento.code, evento.repeat)) evento.preventDefault();
            else if (evento.code === 'Space') {
              evento.preventDefault();
              if (!evento.repeat) onAccionar('repetir');
            }
          }}
          onKeyUp={(evento) => {
            if (lector().teclaArriba(evento.code)) evento.preventDefault();
          }}
          onBlur={() => lector().reiniciar()}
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
