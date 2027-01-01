import { useCallback, useRef, type RefObject } from 'react';
import {
  presionarPuntos,
  puntosDeBotones,
  siRozaLosBotones,
  soltarPuntos,
  type EstadoCajetin,
  type Mascara,
  type PasoCajetin,
} from '@braille/core';
import { SIN_ACORDE, type AcordeEnCurso } from '@braille/device';
import { decirDelCajetin } from '../narracion/guion-cajetin';
import type { Narrador } from '../narracion/narrador';
import type { Sonidos } from '../sonido/sonidos';
import type { Botones } from './useBotones';
import type { CajetinEnCurso } from './useCajetin';
import type { EstadoDelDispositivo } from './useDispositivo';

interface PartesDeLosBotones {
  narrador: Narrador;
  sonidos: Sonidos;
  botonesSinSoltarRef: EstadoDelDispositivo['botonesSinSoltarRef'];
  /** Los reciben las letras cuando se practica otro módulo. */
  botones: Botones;
  /** El avance es de `useCajetin`: aquí se lee, y cambia con `aplicar` o, con otro módulo, con `guardar`. */
  cajetinRef: Readonly<RefObject<CajetinEnCurso | null>>;
  guardar: (estado: EstadoCajetin, esActual: boolean) => void;
  aplicar: (paso: PasoCajetin) => void;
  /** Lo que falta decir en el paso, o null: mientras falte, un roce no se responde. */
  porPublicar: () => object | null;
}

/** Los números de la prueba libre valen mientras se siga en ella (casos 331 a 335). */
export const sigueEnLaPrueba = ({ momento, menu, enPausa }: EstadoCajetin) =>
  momento.tipo === 'prueba' && menu === null && !enPausa;

/**
 * Los botones de puntos en el módulo 0 (RF-44): convierte cada `press` y cada `chord` en un paso, y decide si
 * suena el clic, si se dice el número y si fue un roce. Con otro módulo los entrega también a las letras.
 */
export function useBotonesDelCajetin({
  narrador,
  sonidos,
  botonesSinSoltarRef,
  botones,
  cajetinRef,
  guardar,
  aplicar,
  porPublicar,
}: PartesDeLosBotones) {
  const { manejarPulsadores: pulsadoresDeLasLetras, manejarAcorde: acordeDeLasLetras } = botones;

  /** Lo último que llegó de los botones, según su cableado: para saber cuál es nuevo. */
  const vistosRef = useRef<AcordeEnCurso>(SIN_ACORDE);
  /**
   * Volvió el dispositivo sin reiniciarse y todavía no llega nada de los botones. Un `chord` sin `press` puede ser
   * de lo que se tenía presionado antes: se descarta (caso 404).
   */
  const puedeSerDeAntesRef = useRef(false);

  /**
   * Llegó algo de los botones de puntos. En la prueba suena el clic y se dice el número, aunque el ajuste de
   * los números esté apagado (caso 335). Donde no se usan, un roce no corta nada (casos 326 y 439). Un grupo
   * ignorado se ignora entero, también lo que solo se sabe al soltarlo (caso 389). `pulsados`: los que llegaron
   * por `press`; los demás ya se soltaron y no hacen clic (docs/PROTOCOLO.md).
   */
  const atenderBotones = useCallback(
    (antes: EstadoCajetin, paso: PasoCajetin, nuevosBotones: Mascara, pulsados: Mascara) => {
      const { grupos, orientacion } = paso.estado;
      const enPuntos = (botones: Mascara) => ({
        nuevos: puntosDeBotones(botones, orientacion),
        repetidos: 0,
      });
      const ignorado = [antes.grupos, grupos].some(({ botones: grupo }) => grupo === 'ignorado');
      const empieza = antes.grupos.botones === 'suelto';
      const seOyoTodo = narrador.yaNoSeOye && porPublicar() === null;
      // Sin botones nuevos es un `chord` de antes de volver a conectar: se descarta (caso 404).
      const roce = empieza && seOyoTodo && nuevosBotones !== 0 ? siRozaLosBotones(antes) : null;
      if (sigueEnLaPrueba(paso.estado) && !ignorado) {
        sonidos.clic(enPuntos(pulsados));
        narrador.decirPuntos(enPuntos(nuevosBotones), { sueltos: true });
      }
      aplicar(paso);
      if (roce) narrador.narrar(decirDelCajetin([roce], antes.celda.estado).texto);
    },
    [aplicar, narrador, porPublicar, sonidos],
  );

  const manejarPulsadores = useCallback(
    (nuevo: AcordeEnCurso) => {
      const actual = cajetinRef.current;
      // Al terminar el acorde o al interrumpirse llega vacío: lo atienden los otros avisos.
      if (nuevo.acorde !== 0) puedeSerDeAntesRef.current = false;
      if (actual !== null && nuevo.acorde !== 0) {
        const { presionados, acorde } = vistosRef.current;
        vistosRef.current = nuevo;
        const paso = presionarPuntos(actual.estado, 'botones', nuevo);
        if (actual.esActual) {
          const pulsados = nuevo.presionados & ~presionados;
          atenderBotones(actual.estado, paso, pulsados | (nuevo.acorde & ~acorde), pulsados);
        } else guardar(paso.estado, false);
      }
      if (!actual?.esActual) pulsadoresDeLasLetras(nuevo);
    },
    [atenderBotones, cajetinRef, guardar, pulsadoresDeLasLetras],
  );

  const manejarAcorde = useCallback(
    (acorde: Mascara) => {
      const actual = cajetinRef.current;
      const esDeAntes = puedeSerDeAntesRef.current;
      puedeSerDeAntesRef.current = false;
      if (actual !== null) {
        const recientes = esDeAntes ? 0 : acorde & ~vistosRef.current.acorde; // si se perdió el `press`
        vistosRef.current = SIN_ACORDE;
        const paso = soltarPuntos(actual.estado, 'botones', acorde);
        if (actual.esActual) atenderBotones(actual.estado, paso, recientes, 0);
        else guardar(paso.estado, false);
      }
      if (!actual?.esActual) acordeDeLasLetras(acorde);
    },
    [atenderBotones, cajetinRef, guardar, acordeDeLasLetras],
  );

  /** El dispositivo dice si hay botones apoyados desde antes, y no entrega lo que se haga con ellos. */
  const olvidarLoDeAntes = useCallback(() => void (puedeSerDeAntesRef.current = false), []);

  /** Se interrumpió el dispositivo: si no era la primera conexión, algún botón pudo quedar apoyado. */
  const interrumpirBotones = useCallback(() => void (puedeSerDeAntesRef.current = true), []);

  /** Volvió el dispositivo: nada de lo que se había visto sigue, salvo que un botón quedara apoyado. */
  const volverABotones = useCallback(
    (trasReinicio: boolean) => {
      vistosRef.current = SIN_ACORDE;
      // También antes de abrir el módulo 0: se puede entrar con el botón todavía apoyado.
      const pudoQuedarApoyado = cajetinRef.current !== null || puedeSerDeAntesRef.current;
      puedeSerDeAntesRef.current =
        pudoQuedarApoyado && !trasReinicio && !botonesSinSoltarRef.current;
    },
    [botonesSinSoltarRef, cajetinRef],
  );

  return {
    manejarPulsadores,
    manejarAcorde,
    olvidarLoDeAntes,
    interrumpirBotones,
    volverABotones,
  };
}
