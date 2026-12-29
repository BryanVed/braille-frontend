import type { Ref } from 'react';
import {
  escrituraHabilitada,
  letrasDeModulo,
  nombreConArticulo,
  type LetraEnCurso,
  type Mascara,
} from '@braille/core';
import type { AcordeEnCurso, LectorSeisTeclas } from '@braille/device';
import * as guion from '../narracion/guion';
import { CeldaVirtual } from './CeldaVirtual';
import type { Ejercicio } from './ejercicio';
import { OpcionesDeSignos } from './OpcionesDeSignos';
import type { AcordeEscrito } from './useEntradas';
import { VisorCelda } from './VisorCelda';

interface PropsEscritura {
  ejercicio: Ejercicio;
  /** Tiempo para cerrar la letra que se escribe con los botones (RF-10). */
  segundos: number;
  /** El dispositivo acepta órdenes a la celda. */
  celdaHabilitada: boolean;
  teclado: AcordeEnCurso;
  letra: LetraEnCurso;
  celdaVirtual: Mascara;
  ultimoAcorde: AcordeEscrito | null;
  /** Para devolver el foco al área al reconectar durante la escritura. */
  refArea: Ref<HTMLDivElement>;
  /** Solo se llama desde los eventos del área. */
  lector: () => LectorSeisTeclas;
  onDictar: (id: string) => void;
  onRepetir: () => void;
  onMostrar: () => void;
  onAlternarPunto: (punto: number) => void;
  onEnviarCelda: () => void;
}

/**
 * Escritura: qué falta para abrirla o, ya abierta, la letra que se dicta, el área del teclado, el visor y
 * la celda virtual (RF-10 a RF-14, RF-48). No guarda nada: lo que se escribe es de `Practica`, y sigue
 * cuando esta sección sale de la pantalla.
 */
export function SeccionEscritura({
  ejercicio,
  segundos,
  celdaHabilitada,
  teclado,
  letra,
  celdaVirtual,
  ultimoAcorde,
  refArea,
  lector,
  onDictar,
  onRepetir,
  onMostrar,
  onAlternarPunto,
  onEnviarCelda,
}: PropsEscritura) {
  const { modulo, progreso, objetivo } = ejercicio;
  const escrituraAbierta = escrituraHabilitada(progreso, modulo);
  return (
    <section aria-labelledby="t-escritura" className="panel">
      <h3 id="t-escritura">Escritura</h3>
      {!escrituraAbierta && (
        <p className="nota">
          {guion.NOTA_ESCRITURA_CERRADA} {guion.porPresentar(ejercicio)}
        </p>
      )}
      {escrituraAbierta && (
        <>
          <p className="nota">{guion.porEscribir(ejercicio)}</p>
          <p className="nota">{guion.notaDeLosBotones(segundos)}</p>

          <section aria-labelledby="t-ejercicio">
            <h4 id="t-ejercicio">Ejercicio</h4>
            <div className="formulario">
              <label className="campo">
                Letra que se dicta
                <select value={objetivo.id} onChange={(e) => onDictar(e.target.value)}>
                  <OpcionesDeSignos
                    grupos={[
                      {
                        titulo: `Módulo ${modulo.numero}, ${modulo.nombre}`,
                        signos: letrasDeModulo(modulo),
                      },
                    ]}
                  />
                </select>
              </label>
            </div>
            <p className="consigna">
              {guion.CONSIGNA_ESCRITA} <strong>{nombreConArticulo(objetivo)}</strong>.
            </p>
            <div className="acciones">
              <button type="button" onClick={onRepetir}>
                Repetir instrucción
              </button>
              <button type="button" onClick={onMostrar} disabled={!celdaHabilitada}>
                Mostrar en la celda
              </button>
            </div>

            {/*
              role="application" hace que NVDA y JAWS pasen a modo foco y dejen llegar F D S J K L
              (en modo exploración esas letras son atajos de navegación). jsx-a11y lo trata como rol
              no interactivo; la excepción es deliberada y debe validarse con NVDA y JAWS reales.
            */}
            {/* eslint-disable jsx-a11y/no-noninteractive-element-interactions, jsx-a11y/no-noninteractive-tabindex */}
            <div
              ref={refArea}
              className="area-escritura"
              role="application"
              tabIndex={0}
              aria-label={guion.AREA_DE_ESCRITURA}
              onKeyDown={(e) => {
                if (lector().teclaAbajo(e.code, e.repeat)) e.preventDefault();
                else if (e.code === 'Space') {
                  e.preventDefault();
                  onRepetir();
                }
              }}
              onKeyUp={(e) => {
                if (lector().teclaArriba(e.code)) e.preventDefault();
              }}
              onBlur={() => lector().reiniciar()}
            >
              Área de escritura con teclado: F D S · J K L
            </div>
            {/* eslint-enable jsx-a11y/no-noninteractive-element-interactions, jsx-a11y/no-noninteractive-tabindex */}
          </section>

          <div className="rejilla-escritura">
            <VisorCelda
              teclado={teclado}
              letra={letra}
              celdaVirtual={celdaVirtual}
              ultimo={ultimoAcorde}
            />

            <CeldaVirtual
              marcados={celdaVirtual}
              onAlternar={onAlternarPunto}
              onEnviar={onEnviarCelda}
            />
          </div>
        </>
      )}
    </section>
  );
}
