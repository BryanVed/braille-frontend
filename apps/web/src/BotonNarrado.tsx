import { useLayoutEffect, useRef, type ComponentProps } from 'react';
import type { Narrador } from './narracion/narrador';

interface PropsBotonNarrado extends Omit<
  ComponentProps<'button'>,
  'type' | 'onMouseDown' | 'onFocus' | 'onBlur' | 'onClick'
> {
  narrador: Pick<Narrador, 'decirControl' | 'olvidarControl'>;
  /** Lo que se oye al recibir el foco. */
  nombre: string;
  onActivar: () => void;
}

/** Botón cuyo nombre dice la voz del sitio cuando recibe el foco (P62). */
export function BotonNarrado({ narrador, nombre, onActivar, ...resto }: PropsBotonNarrado) {
  /**
   * El ratón enfoca y activa a la vez: el nombre solo estorbaría a lo que se dice al activar. Solo vale
   * mientras se atiende el `mousedown`, que es cuando el navegador mueve el foco.
   */
  const conRatonRef = useRef(false);
  const tieneElFocoRef = useRef(false);
  /** El nombre puede esperar su turno, y entretanto cambiar: un módulo se abre o se aprueba. */
  const nombreRef = useRef(nombre);
  useLayoutEffect(() => {
    nombreRef.current = nombre;
  });
  // Si el botón desaparece con el foco puesto, React no avisa con `onBlur`: su nombre ya no se dice.
  useLayoutEffect(
    () => () => {
      if (tieneElFocoRef.current) narrador.olvidarControl();
    },
    [narrador],
  );

  return (
    <button
      {...resto}
      type="button"
      onMouseDown={() => {
        conRatonRef.current = true;
        window.setTimeout(() => (conRatonRef.current = false), 0);
      }}
      onFocus={() => {
        tieneElFocoRef.current = true;
        if (!conRatonRef.current) narrador.decirControl(() => nombreRef.current);
      }}
      onBlur={() => {
        tieneElFocoRef.current = false;
        narrador.olvidarControl();
      }}
      onClick={() => {
        narrador.olvidarControl(); // si todavía esperaba, saldría antes que la respuesta
        onActivar();
      }}
    />
  );
}
