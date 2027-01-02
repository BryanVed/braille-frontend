import { useCallback, useRef, type RefObject } from 'react';
import {
  presionarPuntos,
  puntosDeBotones,
  siRozaLosBotones,
  soltarPuntos,
  type EntradaDePuntos,
  type EstadoCajetin,
  type Mascara,
  type MensajeCajetin,
  type PasoCajetin,
} from '@braille/core';
import { SIN_ACORDE, type AcordeEnCurso } from '@braille/device';
import { decirDelCajetin, parteDe } from '../narracion/guion-cajetin';
import type { Narrador } from '../narracion/narrador';
import type { Sonidos } from '../sonido/sonidos';
import type { Botones } from './useBotones';
import type { CajetinEnCurso } from './useCajetin';
import type { EstadoDelDispositivo } from './useDispositivo';

interface PartesDeLosBotones {
  narrador: Narrador;
  sonidos: Sonidos;
  botonesSinSoltarRef: EstadoDelDispositivo['botonesSinSoltarRef'];
  interrumpidoRef: EstadoDelDispositivo['interrumpidoRef'];
  /** Los reciben las letras cuando se practica otro módulo. */
  botones: Botones;
  /** El avance es de `useCajetin`: aquí se lee, y cambia con `aplicar` o, con otro módulo, con `guardar`. */
  cajetinRef: Readonly<RefObject<CajetinEnCurso | null>>;
  guardar: (estado: EstadoCajetin, esActual: boolean) => void;
  aplicar: (paso: PasoCajetin, opciones?: { respondio: { sono: boolean } }) => void;
  /**
   * Lo que falta decir en el paso, o null: mientras falte, un roce no se responde y, si `protege`, los botones de
   * puntos no cuentan.
   */
  porPublicar: () => { protege: boolean } | null;
  /** Se calló todo con algo por oír: los botones de puntos tampoco cuentan, y lo primero que se pulse lo pide. */
  faltaLoCallado: () => boolean;
  retomarLoCallado: () => boolean;
}

/** Tras un error, lo mínimo que tarda en valer el siguiente botón, aunque el texto ya haya salido (caso 356). */
const PROTECCION_MS = 400;

export const esUnError = ({ tipo }: MensajeCajetin) =>
  tipo === 'errorAlBuscar' || tipo === 'errorAlDictar';
const esUnAcierto = ({ tipo }: MensajeCajetin) =>
  tipo === 'aciertoAlBuscar' || tipo === 'aciertoAlDictar';

/** Desde que empieza a buscar, los botones de puntos responden o hacen seguir el ejercicio. */
const enLosEjercicios = (estado: EstadoCajetin) =>
  !['conocer', 'botones'].includes(parteDe(estado));

/** Lo que va de la respuesta que se está dando con esa entrada, en puntos. */
function respuestaEnCurso({ grupos }: EstadoCajetin, entrada: EntradaDePuntos): Mascara {
  const grupo = grupos[entrada];
  return typeof grupo === 'object' && grupo.uso === 'responder' ? grupo.puntos : 0;
}

/** Los números de la prueba libre valen mientras se siga en ella (casos 331 a 335). */
export const sigueEnLaPrueba = ({ momento, menu, enPausa }: EstadoCajetin) =>
  momento.tipo === 'prueba' && menu === null && !enPausa;

/**
 * Los botones de puntos en el módulo 0 (RF-44): convierte cada `press` y cada `chord` en un paso, y decide si
 * suena el clic, si se dice el número y si fue un roce. Con otro módulo los entrega también a las letras. En los
 * ejercicios atiende también el teclado de seis teclas.
 */
export function useBotonesDelCajetin({
  narrador,
  sonidos,
  botonesSinSoltarRef,
  interrumpidoRef,
  botones,
  cajetinRef,
  guardar,
  aplicar,
  porPublicar,
  faltaLoCallado,
  retomarLoCallado,
}: PartesDeLosBotones) {
  const { manejarPulsadores: pulsadoresDeLasLetras, manejarAcorde: acordeDeLasLetras } = botones;

  /** Lo último que llegó de los botones, según su cableado: para saber cuál es nuevo. */
  const vistosRef = useRef<AcordeEnCurso>(SIN_ACORDE);
  /**
   * Volvió el dispositivo sin reiniciarse y todavía no llega nada de los botones. Un `chord` sin `press` puede ser
   * de lo que se tenía presionado antes: se descarta (caso 404).
   */
  const puedeSerDeAntesRef = useRef(false);
  /** Hasta cuándo no cuenta lo que se pulse, tras un error. */
  const protegidoHastaRef = useRef(0);

  /** En un ejercicio, todavía no se sabe qué pasó o qué hay que hacer: lo que se empiece a pulsar no cuenta. */
  const estaProtegido = useCallback(
    (estado: EstadoCajetin) =>
      enLosEjercicios(estado) &&
      (performance.now() < protegidoHastaRef.current ||
        porPublicar()?.protege === true ||
        faltaLoCallado()),
    [faltaLoCallado, porPublicar],
  );

  /**
   * Empezó a pulsar, sin que cuente, con algo que se calló: se dice ahora, y lo siguiente ya cuenta (caso 421).
   * Devuelve false si no había nada que decir.
   */
  const pedirLoCallado = useCallback(
    (antes: EstadoCajetin, entrada: EntradaDePuntos): boolean =>
      enLosEjercicios(antes) &&
      antes.menu === null &&
      !antes.enPausa &&
      antes.grupos[entrada] === 'suelto' &&
      retomarLoCallado(),
    [retomarLoCallado],
  );

  /** Qué responder si con esto empieza a rozar los puntos donde no se usan. Nunca corta nada (casos 326 y 439). */
  const respuestaAlRoce = useCallback(
    (antes: EstadoCajetin, entrada: EntradaDePuntos): MensajeCajetin | null => {
      const seOyoTodo = narrador.yaNoSeOye && porPublicar() === null;
      return antes.grupos[entrada] === 'suelto' && seOyoTodo ? siRozaLosBotones(antes) : null;
    },
    [narrador, porPublicar],
  );
  const responderAlRoce = useCallback(
    (roce: MensajeCajetin | null, { celda }: EstadoCajetin) => {
      if (roce) narrador.narrar(decirDelCajetin([roce], celda.estado).texto, { delCajetin: true });
    },
    [narrador],
  );

  /**
   * Cumple el paso que dio lo pulsado en un ejercicio: el clic de cada punto nuevo de la respuesta y, si con esto se
   * respondió, su tono. `pulsados`, en puntos: los que se acaban de presionar.
   */
  const responder = useCallback(
    (antes: EstadoCajetin, paso: PasoCajetin, entrada: EntradaDePuntos, pulsados: Mascara) => {
      const nuevos =
        pulsados & respuestaEnCurso(paso.estado, entrada) & ~respuestaEnCurso(antes, entrada);
      sonidos.clic({ nuevos, repetidos: 0 });
      const fallo = paso.dice.some(esUnError);
      // En el dictado no hace falta: los botones esperan a que se invite a comparar (caso 371).
      if (fallo && paso.estado.momento.tipo === 'buscar') {
        protegidoHastaRef.current = performance.now() + PROTECCION_MS;
      }
      if (fallo || paso.dice.some(esUnAcierto)) {
        aplicar(paso, { respondio: { sono: sonidos.tono(fallo ? 'otra vez' : 'acierto') } });
      } else aplicar(paso);
    },
    [aplicar, sonidos],
  );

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
      // Sin botones nuevos es un `chord` de antes de volver a conectar: se descarta (caso 404).
      const roce = nuevosBotones === 0 ? null : respuestaAlRoce(antes, 'botones');
      if (sigueEnLaPrueba(paso.estado) && !ignorado) {
        sonidos.clic(enPuntos(pulsados));
        narrador.decirPuntos(enPuntos(nuevosBotones), { sueltos: true });
      }
      responder(antes, paso, 'botones', enPuntos(pulsados).nuevos);
      if (nuevosBotones !== 0 && pedirLoCallado(antes, 'botones')) return;
      responderAlRoce(roce, antes);
    },
    [narrador, pedirLoCallado, responder, responderAlRoce, respuestaAlRoce, sonidos],
  );

  const manejarPulsadores = useCallback(
    (nuevo: AcordeEnCurso) => {
      const actual = cajetinRef.current;
      // Al terminar el acorde o al interrumpirse llega vacío: lo atienden los otros avisos.
      if (nuevo.acorde !== 0) puedeSerDeAntesRef.current = false;
      if (actual !== null && nuevo.acorde !== 0) {
        const { presionados, acorde } = vistosRef.current;
        vistosRef.current = nuevo;
        const paso = presionarPuntos(actual.estado, 'botones', nuevo, estaProtegido(actual.estado));
        if (actual.esActual) {
          const pulsados = nuevo.presionados & ~presionados;
          atenderBotones(actual.estado, paso, pulsados | (nuevo.acorde & ~acorde), pulsados);
        } else guardar(paso.estado, false);
      }
      if (!actual?.esActual) pulsadoresDeLasLetras(nuevo);
    },
    [atenderBotones, cajetinRef, estaProtegido, guardar, pulsadoresDeLasLetras],
  );

  const manejarAcorde = useCallback(
    (acorde: Mascara) => {
      const actual = cajetinRef.current;
      const esDeAntes = puedeSerDeAntesRef.current;
      puedeSerDeAntesRef.current = false;
      if (actual !== null) {
        const recientes = esDeAntes ? 0 : acorde & ~vistosRef.current.acorde; // si se perdió el `press`
        vistosRef.current = SIN_ACORDE;
        const paso = soltarPuntos(actual.estado, 'botones', acorde, estaProtegido(actual.estado));
        if (actual.esActual) atenderBotones(actual.estado, paso, recientes, 0);
        else guardar(paso.estado, false);
      }
      if (!actual?.esActual) acordeDeLasLetras(acorde);
    },
    [atenderBotones, cajetinRef, estaProtegido, guardar, acordeDeLasLetras],
  );

  /**
   * Cambiaron las teclas de puntos, con este módulo a la vista. `nuevas`: las que se acaban de presionar. Vacío
   * después del acorde, o porque se descartaron: no hay nada que cumplir.
   */
  const manejarTeclas = useCallback(
    (enCurso: AcordeEnCurso, nuevas: Mascara) => {
      const { estado } = cajetinRef.current!;
      const protegido = interrumpidoRef.current || estaProtegido(estado);
      const paso = presionarPuntos(estado, 'teclado', enCurso, protegido);
      if (enCurso.acorde === 0) {
        guardar(paso.estado, true);
        return;
      }
      const roce = interrumpidoRef.current ? null : respuestaAlRoce(estado, 'teclado');
      responder(estado, paso, 'teclado', nuevas);
      if (!pedirLoCallado(estado, 'teclado')) responderAlRoce(roce, estado);
    },
    [
      cajetinRef,
      estaProtegido,
      guardar,
      interrumpidoRef,
      pedirLoCallado,
      responder,
      responderAlRoce,
      respuestaAlRoce,
    ],
  );

  /** Soltó todas las teclas. Si no se vio empezar, se presionaron antes de que volviera el dispositivo. */
  const manejarAcordeDelTeclado = useCallback(
    (acorde: Mascara) => {
      const { estado } = cajetinRef.current!;
      if (estado.grupos.teclado === 'suelto') return;
      responder(estado, soltarPuntos(estado, 'teclado', acorde), 'teclado', 0);
    },
    [cajetinRef, responder],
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
    manejarTeclas,
    manejarAcordeDelTeclado,
    olvidarLoDeAntes,
    interrumpirBotones,
    volverABotones,
  };
}
