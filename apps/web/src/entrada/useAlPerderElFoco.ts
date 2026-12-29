import { useLayoutEffect, useRef, type RefObject } from 'react';

/**
 * Lo que tenía el foco va a desaparecer con esta parte de la pantalla: el foco pasa a `destino` y no se
 * pierde. La limpieza ocurre antes de quitarla del documento, y por eso todavía se sabe si lo tenía. Se mueve
 * después, cuando ya está lo que la reemplaza, y solo si nadie más lo tomó.
 */
export function useAlPerderElFoco<T extends HTMLElement>(destino: () => void): RefObject<T | null> {
  const parteRef = useRef<T>(null);
  const destinoRef = useRef(destino);
  useLayoutEffect(() => {
    destinoRef.current = destino;
  });
  useLayoutEffect(() => {
    const parte = parteRef.current;
    return () => {
      if (!parte?.contains(document.activeElement)) return;
      queueMicrotask(() => {
        if (document.activeElement === document.body) destinoRef.current();
      });
    };
  }, []);
  return parteRef;
}
