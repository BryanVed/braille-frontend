import { useRef, useState } from 'react';
import type { ControlDePractica } from '../practica/ControlDePractica';
import * as guion from '../narracion/guion';
import type { Narrador } from '../narracion/narrador';
import type { ResultadoDeSalir, Sesion } from '../sesion/sesion';
import { AccionConPregunta } from './AccionConPregunta';
import { useAlPerderElFoco } from './useAlPerderElFoco';

interface PropsBarra {
  sesion: Sesion;
  nombre: string;
  narrador: Narrador;
  control: ControlDePractica;
  /** La sesión venció con el foco aquí (caso 229). */
  onPerderElFoco: () => void;
}

/** De quién es la sesión y cómo cerrarla. */
export function BarraDeSesion({ sesion, nombre, narrador, control, onPerderElFoco }: PropsBarra) {
  const parteRef = useAlPerderElFoco<HTMLDivElement>(onPerderElFoco);
  const [cerrando, setCerrando] = useState(false);
  const cerrandoRef = useRef(false);

  async function cerrar() {
    if (cerrandoRef.current) return;
    cerrandoRef.current = true;
    setCerrando(true);
    narrador.narrar(guion.CERRANDO_LA_SESION);
    const resultado = await sesion.salir();
    cerrandoRef.current = false;
    setCerrando(false);
    if (resultado.tipo === 'ignorada') narrador.retirar(guion.CERRANDO_LA_SESION);
    const problema = problemaAlSalir(resultado);
    if (problema !== null) narrador.narrar(problema, { prioridad: 'resultado' });
  }

  return (
    <div ref={parteRef} className="barra-de-sesion">
      <p>
        Sesión de <strong>{nombre}</strong>
      </p>
      <AccionConPregunta
        narrador={narrador}
        etiqueta="Cerrar sesión"
        pregunta={guion.CONFIRMAR_SALIDA}
        confirmacion="Cerrar la sesión"
        hayQuePreguntar={() => control.hayAvance()}
        ocupada={cerrando}
        onHacer={() => void cerrar()}
      />
    </div>
  );
}

interface PropsSinConfirmar {
  sesion: Sesion;
  /** Ya se pidió y no ha respondido. */
  comprobando: boolean;
  onPerderElFoco: () => void;
}

/** En el lugar de la barra: no se sabe de quién es la sesión, y sin saberlo no se puede cerrar (caso 230). */
export function SesionSinConfirmar({ sesion, comprobando, onPerderElFoco }: PropsSinConfirmar) {
  const parteRef = useAlPerderElFoco<HTMLDivElement>(onPerderElFoco);
  return (
    <div ref={parteRef} className="barra-de-sesion">
      <p>{guion.SESION_SIN_CONFIRMAR}</p>
      <button type="button" aria-disabled={comprobando} onClick={() => sesion.volverAComprobar()}>
        Volver a comprobar
      </button>
    </div>
  );
}

/** null si se cerró o si el intento se ignoró. */
function problemaAlSalir(resultado: ResultadoDeSalir): string | null {
  switch (resultado.tipo) {
    case 'salió':
    case 'ignorada':
      return null;
    case 'rechazada':
      return resultado.estado < 500 && resultado.detalle !== null
        ? resultado.detalle
        : guion.FALLO_EL_SERVIDOR_AL_SALIR;
    case 'respuesta inválida':
      return guion.FALLO_EL_SERVIDOR_AL_SALIR;
    default:
      return guion.NO_SE_CONFIRMO_LA_SALIDA;
  }
}
