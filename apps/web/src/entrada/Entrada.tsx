import { useEffect, useRef, useState, type Ref } from 'react';
import { ElegirNarracion } from '../ElegirNarracion';
import * as guion from '../narracion/guion';
import { RETARDO_AVISO_INICIAL_MS, type Narrador } from '../narracion/narrador';
import type { ModoNarracion } from '../narracion/preferencia';
import type { ControlDePractica } from '../practica/ControlDePractica';
import type { EstadoDeSesion, Sesion } from '../sesion/sesion';
import { AccionConPregunta } from './AccionConPregunta';
import { FormularioDeEntrada } from './FormularioDeEntrada';
import { useAlPerderElFoco } from './useAlPerderElFoco';

interface PropsEntrada {
  sesion: Sesion;
  estado: EstadoDeSesion;
  narrador: Narrador;
  modoNarracion: ModoNarracion;
  onElegirNarracion: (modo: ModoNarracion) => Promise<void>;
  enfocarTitulo: () => void;
}

/** Pantalla de entrada, provisional (RF-56). El título es el `h1` de la página. */
export function Entrada({
  sesion,
  estado,
  narrador,
  modoNarracion,
  onElegirNarracion,
  enfocarTitulo,
}: PropsEntrada) {
  const motivo = estado.tipo === 'sin respuesta' ? estado.motivo : null;
  /** Al mostrarse; si después cambia el modo o la respuesta, no se dice otra vez. */
  const [alMostrar] = useState(() => {
    if (motivo !== null) return guion.sinSaberDeLaSesion(motivo);
    // El lector de pantalla ya lee el título. La voz del sitio no sabe dónde está el foco (E4-07).
    return narrador.usaVoz ? guion.PANTALLA_DE_ENTRADA : null;
  });
  const [motivoInicial] = useState(motivo);
  /** Ya se envió el formulario o se reintentó: lo que se dice es eso, no el aviso inicial. */
  const [seIntento, setSeIntento] = useState(false);
  const vigente = !seIntento && motivo === motivoInicial;
  useEffect(() => {
    if (alMostrar === null || !vigente) return;
    const temporizador = window.setTimeout(
      () => narrador.narrar(alMostrar),
      RETARDO_AVISO_INICIAL_MS,
    );
    return () => window.clearTimeout(temporizador);
  }, [alMostrar, narrador, vigente]);

  return (
    <>
      {motivo !== null && (
        <SinRespuesta
          sesion={sesion}
          motivo={motivo}
          narrador={narrador}
          enfocarTitulo={enfocarTitulo}
          onIntentar={() => setSeIntento(true)}
        />
      )}
      <FormularioDeEntrada
        sesion={sesion}
        narrador={narrador}
        nivel={2}
        onIntentar={() => setSeIntento(true)}
      />
      <section aria-labelledby="t-ajustes" className="barra-ajustes">
        <h2 id="t-ajustes">Ajustes</h2>
        <h3 id="t-narracion">Cómo quiere oír el sitio</h3>
        <ElegirNarracion
          modo={modoNarracion}
          idTitulo="t-narracion"
          onElegir={(modo) => void onElegirNarracion(modo)}
        />
      </section>
    </>
  );
}

interface PropsSinRespuesta {
  sesion: Sesion;
  motivo: 'red' | 'servidor';
  narrador: Narrador;
  enfocarTitulo: () => void;
  onIntentar: () => void;
}

/** No se sabe si hay una sesión: nunca se dice que no la hay (caso 171). */
function SinRespuesta({ sesion, motivo, narrador, enfocarTitulo, onIntentar }: PropsSinRespuesta) {
  const parteRef = useAlPerderElFoco<HTMLDivElement>(enfocarTitulo);
  const consultandoRef = useRef(false);
  const [consultando, setConsultando] = useState(false);

  async function intentarOtraVez() {
    if (consultandoRef.current) return;
    consultandoRef.current = true;
    onIntentar();
    setConsultando(true);
    narrador.narrar(guion.COMPROBANDO);
    const respondio = await sesion.consultar();
    consultandoRef.current = false;
    setConsultando(false);
    if (!respondio) return; // se empezó a entrar: ya se dice otra cosa
    const { estado } = sesion.instantanea;
    if (estado.tipo === 'sin respuesta') narrador.narrar(guion.sinSaberDeLaSesion(estado.motivo));
    else narrador.retirar(guion.COMPROBANDO);
  }

  return (
    <div ref={parteRef} className="barra-de-sesion">
      <p>{guion.sinSaberDeLaSesion(motivo)}</p>
      <button type="button" aria-disabled={consultando} onClick={() => void intentarOtraVez()}>
        Intentar otra vez
      </button>
    </div>
  );
}

/** La primera consulta no ha respondido: todavía no se muestra el formulario (caso 170). */
export function Comprobando({ narrador }: { narrador: Narrador }) {
  useEffect(() => {
    const temporizador = window.setTimeout(
      () => narrador.narrar(guion.COMPROBANDO),
      RETARDO_AVISO_INICIAL_MS,
    );
    return () => {
      window.clearTimeout(temporizador);
      narrador.retirar(guion.COMPROBANDO);
    };
  }, [narrador]);
  return <p>{guion.COMPROBANDO}</p>;
}

interface PropsEntrarOtraVez {
  sesion: Sesion;
  narrador: Narrador;
  control: ControlDePractica;
  /** Recibe el foco de lo que desaparece cuando la sesión vence (caso 229). */
  refTitulo: Ref<HTMLHeadingElement>;
}

/** La sesión venció con la práctica abierta: el ejercicio sigue y el formulario aparece arriba (caso 190). */
export function EntrarOtraVez({ sesion, narrador, control, refTitulo }: PropsEntrarOtraVez) {
  const parteRef = useAlPerderElFoco<HTMLElement>(() => control.enfocarEjercicio());
  /** Mientras se entra no se puede terminar: la respuesta abriría otra práctica, o su problema se perdería. */
  const [entrando, setEntrando] = useState(false);

  function terminar() {
    sesion.dejarPractica(); // ya no hay sesión que cerrar en el servidor (caso 228)
    narrador.narrar(guion.PRACTICA_TERMINADA, { prioridad: 'resultado' });
  }

  return (
    <section ref={parteRef} aria-labelledby="t-entrar-otra-vez" className="barra-ajustes">
      <h2 id="t-entrar-otra-vez" ref={refTitulo} tabIndex={-1}>
        Entrar otra vez
      </h2>
      <p>{guion.SESION_CERRADA}</p>
      <FormularioDeEntrada sesion={sesion} narrador={narrador} nivel={3} onEnviando={setEntrando} />
      <div className="terminar-practica">
        <AccionConPregunta
          narrador={narrador}
          etiqueta="Terminar la práctica"
          pregunta={guion.CONFIRMAR_TERMINAR}
          confirmacion="Terminar la práctica"
          hayQuePreguntar={() => control.hayAvance()}
          ocupada={entrando}
          onHacer={terminar}
        />
      </div>
    </section>
  );
}
