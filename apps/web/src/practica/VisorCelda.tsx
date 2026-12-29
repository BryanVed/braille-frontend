import { PUNTOS, type LetraEnCurso, type Mascara } from '@braille/core';
import type { AcordeEnCurso } from '@braille/device';
import * as guion from '../narracion/guion';
import { bit } from './bit';
import type { AcordeEscrito } from './useEntradas';

type EstadoPunto = 'presionado' | 'soltado' | 'escrito' | 'vacio';

interface PropsVisor {
  /** Acorde en curso con el teclado de seis teclas de esta pantalla. */
  teclado: AcordeEnCurso;
  /** Letra que se marca con los botones del dispositivo, ya en puntos según la orientación. */
  letra: LetraEnCurso;
  celdaVirtual: Mascara;
  ultimo: AcordeEscrito | null;
}

/**
 * Visor de la celda: muestra los puntos de lo que se está escribiendo (teclado de seis teclas, botones
 * del dispositivo o celda virtual) y, cuando no hay nada en curso, lo último que se escribió desde
 * cualquier entrada, hasta que se elige otra letra u otro módulo (RF-35). Con los botones se dibuja todo
 * lo marcado, también lo que ya se soltó. El texto no es región live: los anuncios siguen saliendo por una
 * sola voz.
 */
export function VisorCelda({ teclado, letra, celdaVirtual, ultimo }: PropsVisor) {
  let enCurso: AcordeEnCurso | null = null;
  if (teclado.acorde !== 0) enCurso = teclado;
  else if (letra.marcados !== 0) {
    enCurso = { presionados: letra.presionados, acorde: letra.marcados };
  }

  function estadoDe(p: number): EstadoPunto {
    if (enCurso) {
      if (enCurso.presionados & bit(p)) return 'presionado';
      return enCurso.acorde & bit(p) ? 'soltado' : 'vacio';
    }
    if (celdaVirtual !== 0) return celdaVirtual & bit(p) ? 'presionado' : 'vacio';
    return ultimo && ultimo.mascara & bit(p) ? 'escrito' : 'vacio';
  }

  let texto = guion.SIN_PUNTOS_ESCRITOS;
  if (teclado.acorde !== 0) texto = guion.acordeEnCurso(teclado, 'teclado');
  else if (letra.marcados !== 0) texto = guion.marcadosConElDispositivo(letra.marcados);
  else if (celdaVirtual !== 0) texto = guion.marcandoEnCeldaVirtual(celdaVirtual);
  else if (ultimo) texto = guion.ultimoAcorde(ultimo.mascara, ultimo.origen, ultimo.orientacion);

  return (
    <section aria-labelledby="t-visor" className="bloque">
      <h4 id="t-visor">Visor de la celda</h4>
      <div className="celda celda-grande celda-visor" aria-hidden="true">
        {PUNTOS.map((p) => (
          <span key={p} className="punto" data-estado={estadoDe(p)}>
            <span className="numero">{p}</span>
          </span>
        ))}
      </div>
      <p className="estado-celda">{texto}</p>
    </section>
  );
}
