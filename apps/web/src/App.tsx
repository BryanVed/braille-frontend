/**
 * VERSIÓN DE PRUEBA (no es la interfaz final).
 * Comprueba que braille-core, el simulador y el adaptador Web Serial encajan en los módulos por
 * series: lectura, luego escritura y aprobación (RF-48). El diseño visual llega después de la sesión de ideación; aquí solo
 * importan la semántica y la accesibilidad.
 */
import { useEffect, useRef, useState } from 'react';
import * as guion from './narracion/guion';
import {
  Narrador,
  RETARDO_AVISO_INICIAL_MS,
  type Escrito,
  type OpcionesMensaje,
} from './narracion/narrador';
import { guardarPreferencia, leerPreferencia, type ModoNarracion } from './narracion/preferencia';
import { VozDelNavegador } from './narracion/voz';
import { ControlDePractica } from './practica/ControlDePractica';
import { Practica } from './practica/Practica';
import { PreguntaNarracion } from './PreguntaNarracion';
import { Sonidos } from './sonido/sonidos';

interface PropsApp {
  /**
   * El simulador solo sirve para desarrollo y pruebas (ADR-0012): el estudiante siempre usa el
   * dispositivo. Por defecto solo se permite con `pnpm dev` y en las pruebas.
   */
  permitirSimulador?: boolean;
}

export function App({ permitirSimulador = import.meta.env.DEV }: PropsApp) {
  const [modo, setModo] = useState(leerPreferencia);
  /** El modo con que se abrió el sitio; null si hubo que preguntar. */
  const [modoInicial] = useState(modo);
  const [escrito, setEscrito] = useState<Escrito>({ region: '', texto: '' });
  const [voz] = useState(() => new VozDelNavegador());
  const [narrador] = useState(() => new Narrador(voz, setEscrito, modo));
  const [sonidos] = useState(() => new Sonidos());
  const [control] = useState(() => new ControlDePractica());
  /** La última elección: la voz puede tardar en estar lista y entretanto elegirse el lector. */
  const eleccionRef = useRef(0);

  useEffect(() => {
    if (modoInicial !== null) return;
    const temporizador = window.setTimeout(() => {
      if (eleccionRef.current === 0) narrador.narrar(guion.ELEGIR_NARRACION);
    }, RETARDO_AVISO_INICIAL_MS);
    return () => window.clearTimeout(temporizador);
  }, [modoInicial, narrador]);

  // El navegador solo deja sonar después de un clic o una tecla, y puede detener el audio más tarde. Va en
  // la fase de captura para estar listo antes de lo que ese clic haga. NVDA puede mandar solo el `click`.
  useEffect(() => {
    const preparar = () => sonidos.preparar();
    const gestos = ['pointerdown', 'keydown', 'click'] as const;
    gestos.forEach((gesto) => window.addEventListener(gesto, preparar, true));
    return () => gestos.forEach((gesto) => window.removeEventListener(gesto, preparar, true));
  }, [sonidos]);

  // Al cerrar o recargar no queda nada sonando ni por anunciar: el navegador podría terminar de
  // decirlo con la página ya cerrada.
  useEffect(() => {
    const callar = () => narrador.callar();
    window.addEventListener('pagehide', callar);
    return () => {
      window.removeEventListener('pagehide', callar);
      callar();
    };
  }, [narrador]);

  /**
   * Por defecto la confirmación es un resultado: lo que ya estaba en camino se narra después, por el modo
   * nuevo.
   */
  async function elegirNarracion(
    nuevo: ModoNarracion,
    prioridad: OpcionesMensaje['prioridad'] = 'resultado',
  ) {
    eleccionRef.current += 1;
    const eleccion = eleccionRef.current;
    if (nuevo === 'voz') {
      const hay = await voz.preparar();
      if (eleccion !== eleccionRef.current) return;
      if (!hay) {
        narrador.avisarPorRegion(guion.SIN_VOZ_EN_ESPANOL);
        return;
      }
    }
    narrador.cambiarModo(nuevo);
    setModo(nuevo);
    narrador.narrar(guion.narracionActiva(nuevo, guardarPreferencia(nuevo)), { prioridad });
  }

  return (
    <main>
      <header className="cabecera">
        <div className="titulo">
          <h1>Práctica de lectoescritura Braille</h1>
          <p className="etiqueta-prueba">Versión de prueba</p>
        </div>
        <p className="nota">
          Sirve para probar el núcleo Braille y el dispositivo. Todavía faltan las entidades de la
          base de datos, el backend y el diseño final.
        </p>
      </header>

      {/* Con la voz del sitio la región queda vacía: el mismo mensaje nunca sale por las dos. */}
      <div
        role="status"
        aria-live="polite"
        aria-atomic="true"
        className={modo === 'voz' && escrito.region === '' ? undefined : 'anuncio'}
      >
        {escrito.region}
      </div>
      {modo === 'voz' && <p className="anuncio">{escrito.texto}</p>}

      {modo === null ? (
        <PreguntaNarracion onElegir={elegirNarracion} />
      ) : (
        <Practica
          control={control}
          permitirSimulador={permitirSimulador}
          narrador={narrador}
          sonidos={sonidos}
          modoNarracion={modo}
          onElegirNarracion={elegirNarracion}
          enfocarAlEntrar={modoInicial === null}
        />
      )}
    </main>
  );
}
