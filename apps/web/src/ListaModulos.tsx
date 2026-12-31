import type { Ref } from 'react';
import { moduloAbierto, moduloAprobado, type Modulo, type Progreso } from '@braille/core';
import { BotonNarrado } from './BotonNarrado';
import { moduloEnfocado } from './narracion/guion';
import type { Narrador } from './narracion/narrador';

interface PropsListaModulos {
  modulos: readonly Modulo[];
  /** Los de letras que ya se pueden practicar, en orden de enseñanza. */
  disponibles: readonly Modulo[];
  /** El módulo 0, si se puede elegir: no depende de otro y todavía no se aprueba (RF-44). */
  cajetin: Modulo | null;
  progreso: Progreso;
  actual: Modulo;
  narrador: Pick<Narrador, 'decirControl' | 'olvidarControl'>;
  /** Para llevar el foco aquí al salir del módulo 0 (caso 425). */
  refTitulo: Ref<HTMLHeadingElement>;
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
  cajetin,
  progreso,
  actual,
  narrador,
  refTitulo,
  onElegir,
}: PropsListaModulos) {
  function estadoDe(modulo: Modulo): string {
    if (modulo === cajetin) return 'abierto';
    if (!disponibles.includes(modulo)) return 'todavía no disponible';
    if (moduloAprobado(progreso, modulo)) return 'aprobado';
    return moduloAbierto(progreso, modulo, disponibles) ? 'abierto' : 'cerrado';
  }
  const sePuedeElegir = (modulo: Modulo) =>
    modulo === cajetin || moduloAbierto(progreso, modulo, disponibles);

  return (
    <section aria-labelledby="t-modulos" className="modulos">
      <h2 id="t-modulos" ref={refTitulo} tabIndex={-1}>
        Módulos
      </h2>
      <ol>
        {modulos.map((modulo) => (
          <li key={modulo.numero}>
            <BotonNarrado
              narrador={narrador}
              nombre={moduloEnfocado(modulo, estadoDe(modulo))}
              id={`modulo-${modulo.numero}`}
              aria-current={modulo === actual ? 'true' : undefined}
              aria-disabled={sePuedeElegir(modulo) ? undefined : 'true'}
              onActivar={() => onElegir(modulo)}
            >
              {`Módulo ${modulo.numero}, ${modulo.nombre}, ${estadoDe(modulo)}`}
            </BotonNarrado>
          </li>
        ))}
      </ol>
    </section>
  );
}
