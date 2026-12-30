import { useRef } from 'react';
import { moduloAbierto, moduloAprobado, type Modulo, type Progreso } from '@braille/core';
import { moduloEnfocado } from './narracion/guion';
import type { Narrador } from './narracion/narrador';

interface PropsListaModulos {
  modulos: readonly Modulo[];
  /** Los que ya se pueden practicar, en orden de enseñanza. */
  disponibles: readonly Modulo[];
  progreso: Progreso;
  actual: Modulo;
  narrador: Pick<Narrador, 'decirControl' | 'olvidarControl'>;
  onElegir: (modulo: Modulo) => void;
}

/**
 * Módulos en orden de enseñanza (RF-08, RF-48). Los cerrados también reciben el foco, con
 * `aria-disabled` en lugar de `disabled`: así se llega a ellos con Tab y, al activarlos, `Practica`
 * narra cómo se abren. Con la voz del sitio se oye cuál tiene el foco (P62).
 */
export function ListaModulos({
  modulos,
  disponibles,
  progreso,
  actual,
  narrador,
  onElegir,
}: PropsListaModulos) {
  /** El ratón enfoca y activa a la vez: el nombre solo estorbaría a lo que se dice al activar. */
  const conRatonRef = useRef(false);

  function estadoDe(modulo: Modulo): string {
    if (!disponibles.includes(modulo)) return 'todavía no disponible';
    if (moduloAprobado(progreso, modulo)) return 'aprobado';
    return moduloAbierto(progreso, modulo, disponibles) ? 'abierto' : 'cerrado';
  }

  return (
    <section aria-labelledby="t-modulos" className="modulos">
      <h2 id="t-modulos">Módulos</h2>
      <ol>
        {modulos.map((modulo) => (
          <li key={modulo.numero}>
            <button
              type="button"
              aria-current={modulo === actual ? 'true' : undefined}
              aria-disabled={moduloAbierto(progreso, modulo, disponibles) ? undefined : 'true'}
              onMouseDown={() => (conRatonRef.current = true)}
              onFocus={() => {
                if (!conRatonRef.current)
                  narrador.decirControl(moduloEnfocado(modulo, estadoDe(modulo)));
              }}
              onBlur={() => {
                conRatonRef.current = false;
                narrador.olvidarControl();
              }}
              onClick={() => {
                narrador.olvidarControl(); // si todavía esperaba, saldría antes que la respuesta
                onElegir(modulo);
              }}
            >
              {`Módulo ${modulo.numero}, ${modulo.nombre}, ${estadoDe(modulo)}`}
            </button>
          </li>
        ))}
      </ol>
    </section>
  );
}
