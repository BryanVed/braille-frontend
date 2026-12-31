import { useRef } from 'react';
import { Link } from 'react-router';
import { BarraDeSesion, SesionSinConfirmar } from './entrada/BarraDeSesion';
import { Comprobando, Entrada, EntrarOtraVez } from './entrada/Entrada';
import { useAlPerderElFoco } from './entrada/useAlPerderElFoco';
import { RUTA_DE_ENTRADA, pantallaDe, useDireccion, useTituloYFoco } from './entrada/usePantalla';
import * as guion from './narracion/guion';
import type { Escrito, Narrador, OpcionesMensaje } from './narracion/narrador';
import type { ModoNarracion } from './narracion/preferencia';
import type { ControlDePractica } from './practica/ControlDePractica';
import { Practica } from './practica/Practica';
import { PreguntaNarracion } from './PreguntaNarracion';
import type { Instantanea, Sesion } from './sesion/sesion';
import type { Sonidos } from './sonido/sonidos';

interface PropsPrincipal {
  permitirSimulador: boolean;
  permitirSinEntrar: boolean;
  permitirModuloCero: boolean;
  sesion: Sesion;
  instantanea: Instantanea;
  narrador: Narrador;
  sonidos: Sonidos;
  control: ControlDePractica;
  escrito: Escrito;
  /** null hasta que se elige en la primera visita. */
  modo: ModoNarracion | null;
  onElegirNarracion: (
    modo: ModoNarracion,
    prioridad?: OpcionesMensaje['prioridad'],
  ) => Promise<void>;
}

/**
 * Las pantallas del sitio. Es una sola ruta para todas las direcciones: así cambiar de una a otra no
 * desmonta la práctica, que conserva el ejercicio y el puerto (ADR-0027).
 */
export function Principal({
  permitirSimulador,
  permitirSinEntrar,
  permitirModuloCero,
  sesion,
  instantanea,
  narrador,
  sonidos,
  control,
  escrito,
  modo,
  onElegirNarracion,
}: PropsPrincipal) {
  const { estado, practica } = instantanea;
  const pantalla = pantallaDe(instantanea, modo);
  const enEntrada = pantalla === 'entrada';
  const { tituloRef, enfocarTitulo } = useTituloYFoco(
    pantalla === 'práctica' ? `${pantalla} ${practica?.numero}` : pantalla,
    pantalla,
    enEntrada ? guion.PESTANA_DE_LA_ENTRADA : guion.PESTANA_DE_LA_PRACTICA,
  );
  const entrarOtraVezRef = useRef<HTMLHeadingElement>(null);
  useDireccion({ sesion, instantanea, permitirSinEntrar });

  const enPractica = pantalla === 'práctica' && practica !== null;
  const abierta = estado.tipo === 'abierta';
  const alPerderElFoco = () => (entrarOtraVezRef.current ?? tituloRef.current)?.focus();

  return (
    <main>
      <header className="cabecera">
        <div className="titulo">
          <h1 ref={tituloRef} tabIndex={-1}>
            {enEntrada ? guion.TITULO_DE_LA_ENTRADA : guion.TITULO_DE_LA_PRACTICA}
          </h1>
          <p className="etiqueta-prueba">Versión de prueba</p>
        </div>
        <p className="nota">
          Sirve para probar el núcleo Braille, el dispositivo y la entrada con una cuenta. Todavía
          no se guarda lo que se practica y falta el diseño final.
        </p>
        {/* Una por práctica: la pregunta que abrió una persona no puede cerrar la sesión de otra. */}
        {enPractica && abierta && !estado.porConfirmar && (
          <BarraDeSesion
            key={practica.numero}
            sesion={sesion}
            nombre={estado.persona.nombre}
            narrador={narrador}
            control={control}
            onPerderElFoco={alPerderElFoco}
          />
        )}
        {enPractica && abierta && estado.porConfirmar && estado.porConfirmar !== 'consultando' && (
          <SesionSinConfirmar
            sesion={sesion}
            comprobando={estado.porConfirmar === 'pedida'}
            onPerderElFoco={alPerderElFoco}
          />
        )}
        {enPractica && !abierta && practica.de === null && (
          <EnlaceParaEntrar enfocarTitulo={enfocarTitulo} />
        )}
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

      {pantalla === 'narración' && <PreguntaNarracion onElegir={onElegirNarracion} />}
      {pantalla === 'comprobando' && <Comprobando narrador={narrador} />}
      {enEntrada && modo !== null && (
        <Entrada
          sesion={sesion}
          estado={estado}
          narrador={narrador}
          modoNarracion={modo}
          onElegirNarracion={onElegirNarracion}
          enfocarTitulo={enfocarTitulo}
        />
      )}
      {enPractica && practica.de !== null && estado.tipo === 'sin sesión' && (
        <EntrarOtraVez
          sesion={sesion}
          narrador={narrador}
          control={control}
          refTitulo={entrarOtraVezRef}
        />
      )}
      {/* Siempre en el mismo lugar: lo de arriba aparece a su lado y no la vuelve a montar. */}
      {enPractica && modo !== null && (
        <Practica
          key={practica.numero}
          control={control}
          permitirSimulador={permitirSimulador}
          permitirModuloCero={permitirModuloCero}
          narrador={narrador}
          sonidos={sonidos}
          modoNarracion={modo}
          onElegirNarracion={onElegirNarracion}
        />
      )}
    </main>
  );
}

/** Solo en desarrollo, donde se practica sin entrar (P24). */
function EnlaceParaEntrar({ enfocarTitulo }: { enfocarTitulo: () => void }) {
  const parteRef = useAlPerderElFoco<HTMLParagraphElement>(enfocarTitulo);
  return (
    <p ref={parteRef} className="barra-de-sesion">
      <Link to={RUTA_DE_ENTRADA}>Entrar</Link>
    </p>
  );
}
