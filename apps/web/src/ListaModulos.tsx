import { moduloAbierto, moduloAprobado, type Modulo, type Progreso } from '@braille/core';

interface PropsListaModulos {
  modulos: readonly Modulo[];
  /** Los que ya se pueden practicar, en orden de enseñanza. */
  disponibles: readonly Modulo[];
  progreso: Progreso;
  actual: Modulo;
  onElegir: (modulo: Modulo) => void;
}

/**
 * Módulos en orden de enseñanza (RF-08, RF-48). Los cerrados también reciben el foco, con
 * `aria-disabled` en lugar de `disabled`: así se llega a ellos con Tab y, al activarlos, `Practica`
 * narra cómo se abren.
 */
export function ListaModulos({
  modulos,
  disponibles,
  progreso,
  actual,
  onElegir,
}: PropsListaModulos) {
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
              onClick={() => onElegir(modulo)}
            >
              {`Módulo ${modulo.numero}, ${modulo.nombre}, ${estadoDe(modulo)}`}
            </button>
          </li>
        ))}
      </ol>
    </section>
  );
}
