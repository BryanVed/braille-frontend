import type { Ref } from 'react';
import { webSerialDisponible, type EstadoConexion } from '@braille/device';

const TEXTO_ESTADO: Record<EstadoConexion, string> = {
  desconectado: 'desconectado',
  conectando: 'conectando…',
  listo: 'listo',
  moviendo: 'moviendo la celda…',
  error: 'error de conexión',
};

interface PropsDispositivo {
  estado: EstadoConexion;
  /** false mientras se usa el simulador o todavía no se eligió un puerto. */
  esFisico: boolean;
  usandoSimulador: boolean;
  permitirSimulador: boolean;
  /** Donde sigue el ejercicio si no hay práctica en pantalla (RF-56). */
  refTitulo: Ref<HTMLHeadingElement>;
  /** Para llevar el foco aquí al perder el dispositivo. */
  refReconectar: Ref<HTMLButtonElement>;
  onConectar: () => void;
  onReconectar: () => void;
  onVolverAlSimulador: () => void;
}

/** Estado de la conexión y cómo conectar (RF-01, RF-02, RF-34). */
export function SeccionDispositivo({
  estado,
  esFisico,
  usandoSimulador,
  permitirSimulador,
  refTitulo,
  refReconectar,
  onConectar,
  onReconectar,
  onVolverAlSimulador,
}: PropsDispositivo) {
  return (
    <section aria-labelledby="t-dispositivo" className="barra-dispositivo">
      <h2 id="t-dispositivo" ref={refTitulo} tabIndex={-1}>
        Dispositivo
      </h2>
      <p>
        {usandoSimulador ? 'Usando el simulador' : 'Dispositivo por USB'}:{' '}
        <span className="estado-conexion" data-estado={estado}>
          {TEXTO_ESTADO[estado]}
        </span>
        .
      </p>
      {usandoSimulador && <p className="nota">Modo de desarrollo: simulador</p>}
      {esFisico ? (
        <div className="acciones">
          {(estado === 'desconectado' || estado === 'error') && (
            <button type="button" className="principal" ref={refReconectar} onClick={onReconectar}>
              Reconectar
            </button>
          )}
          {permitirSimulador && (
            <button type="button" onClick={onVolverAlSimulador}>
              Volver al simulador
            </button>
          )}
        </div>
      ) : webSerialDisponible() ? (
        <button type="button" onClick={onConectar}>
          Conectar dispositivo por USB
        </button>
      ) : (
        <p>Este navegador no permite conectar el dispositivo por USB.</p>
      )}
    </section>
  );
}
