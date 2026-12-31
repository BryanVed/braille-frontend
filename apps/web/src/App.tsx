/**
 * VERSIÓN DE PRUEBA (no es la interfaz final).
 * Comprueba que braille-core, el simulador y el adaptador Web Serial encajan en los módulos por
 * series: lectura, luego escritura y aprobación (RF-48). El diseño visual llega después de la sesión de ideación; aquí solo
 * importan la semántica y la accesibilidad.
 */
import { useEffect, useRef, useState } from 'react';
import { BrowserRouter, Route, Routes, useLocation } from 'react-router';
import { RUTA_DE_ENTRADA } from './entrada/usePantalla';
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
import { Principal } from './Principal';
import { useSesion } from './sesion/useSesion';
import { Sonidos } from './sonido/sonidos';

interface PropsApp {
  /**
   * El simulador solo sirve para desarrollo y pruebas (ADR-0012): el estudiante siempre usa el
   * dispositivo. Por defecto solo se permite con `pnpm dev` y en las pruebas.
   */
  permitirSimulador?: boolean;
  /** Practicar sin una cuenta. Solo en desarrollo y en las pruebas: en el build hay que entrar (P24). */
  permitirSinEntrar?: boolean;
  /**
   * Elegir el módulo 0. Le faltan los ejercicios: en el build sigue «todavía no está disponible» y se
   * empieza en el módulo 1 (RF-44, caso 416).
   */
  permitirModuloCero?: boolean;
}

export function App({
  permitirSimulador = import.meta.env.DEV,
  permitirSinEntrar = import.meta.env.DEV,
  permitirModuloCero = import.meta.env.DEV,
}: PropsApp) {
  return (
    // Sin transiciones: React no aplaza el cambio de dirección, y el foco se mueve cuando ya se ve.
    <BrowserRouter useTransitions={false}>
      <Sitio
        permitirSimulador={permitirSimulador}
        permitirSinEntrar={permitirSinEntrar}
        permitirModuloCero={permitirModuloCero}
      />
    </BrowserRouter>
  );
}

/** Los dueños que no se desmontan al cambiar de dirección: la narración, los sonidos y la sesión. */
function Sitio({ permitirSimulador, permitirSinEntrar, permitirModuloCero }: Required<PropsApp>) {
  const { pathname } = useLocation();
  const [modo, setModo] = useState(leerPreferencia);
  /** El modo con que se abrió el sitio; null si hubo que preguntar. */
  const [modoInicial] = useState(modo);
  const [escrito, setEscrito] = useState<Escrito>({ region: '', texto: '' });
  const [voz] = useState(() => new VozDelNavegador());
  const [narrador] = useState(() => new Narrador(voz, setEscrito, modo));
  const [sonidos] = useState(() => new Sonidos());
  const [control] = useState(() => new ControlDePractica());
  const { sesion, instantanea } = useSesion({
    narrador,
    control,
    sinEntrar: permitirSinEntrar && pathname !== RUTA_DE_ENTRADA,
  });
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

  const principal = (
    <Principal
      permitirSimulador={permitirSimulador}
      permitirSinEntrar={permitirSinEntrar}
      permitirModuloCero={permitirModuloCero}
      sesion={sesion}
      instantanea={instantanea}
      narrador={narrador}
      sonidos={sonidos}
      control={control}
      escrito={escrito}
      modo={modo}
      onElegirNarracion={elegirNarracion}
    />
  );
  return (
    <Routes>
      <Route element={principal}>
        <Route path="/" element={null} />
        <Route path={RUTA_DE_ENTRADA} element={null} />
        <Route path="*" element={null} />
      </Route>
    </Routes>
  );
}
