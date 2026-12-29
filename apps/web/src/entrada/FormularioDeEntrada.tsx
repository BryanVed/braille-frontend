import { useEffect, useId, useRef, useState, type FormEvent, type MouseEvent } from 'react';
import * as guion from '../narracion/guion';
import type { Narrador } from '../narracion/narrador';
import type { Sesion } from '../sesion/sesion';
import {
  borraLaContrasena,
  camposVacios,
  problemaAlEntrar,
  type Campo,
  type Problema,
} from './problema';

interface PropsFormulario {
  sesion: Sesion;
  narrador: Narrador;
  /** Nivel del título del resumen: sigue al del encabezado que tiene encima. */
  nivel: 2 | 3;
  /** Se activó «Entrar», aunque falten datos. */
  onIntentar?: () => void;
  /** Empezó o terminó de enviar. */
  onEnviando?: (enviando: boolean) => void;
}

const CAMPOS: readonly Campo[] = ['correo', 'contrasena'];
const ETIQUETAS: Record<Campo, string> = { correo: 'Correo', contrasena: 'Contraseña' };

/**
 * Entrar con correo y contraseña (RF-56). Lo escrito solo vive en los campos: no pasa por el estado de React
 * ni por la dirección (caso 189).
 */
export function FormularioDeEntrada({
  sesion,
  narrador,
  nivel,
  onIntentar,
  onEnviando,
}: PropsFormulario) {
  const id = useId();
  const [problema, setProblema] = useState<Problema | null>(null);
  const [enviando, setEnviando] = useState(false);
  const [visible, setVisible] = useState(false);
  const enviandoRef = useRef(false);
  const resumenRef = useRef<HTMLDivElement>(null);
  const correoRef = useRef<HTMLInputElement>(null);
  const contrasenaRef = useRef<HTMLInputElement>(null);

  // Cada problema es un objeto nuevo: dos fallas iguales seguidas también llevan el foco al resumen.
  useEffect(() => {
    if (problema) resumenRef.current?.focus();
  }, [problema]);

  function mostrar(nuevo: Problema) {
    setProblema(nuevo);
    // El lector de pantalla lee el resumen al recibir el foco; la voz del sitio no lo sabe (E4-07).
    if (narrador.usaVoz) narrador.narrar(guion.problemaParaOir(textosDe(nuevo)));
  }

  async function enviar(evento: FormEvent) {
    evento.preventDefault();
    if (enviandoRef.current) return;
    onIntentar?.();
    const campoDeContrasena = contrasenaRef.current!; // al entrar, el formulario ya no está en pantalla
    const datos = { correo: correoRef.current!.value, contrasena: campoDeContrasena.value };
    setVisible(false);
    const faltan = camposVacios(datos);
    if (faltan) {
      mostrar(faltan);
      return;
    }
    setProblema(null);
    enviandoRef.current = true;
    setEnviando(true);
    onEnviando?.(true);
    narrador.narrar(guion.ENTRANDO);
    const resultado = await sesion.entrar(datos);
    enviandoRef.current = false;
    setEnviando(false);
    onEnviando?.(false);
    if (borraLaContrasena(resultado)) campoDeContrasena.value = '';
    const nuevo = problemaAlEntrar(resultado);
    if (!nuevo) return;
    narrador.retirar(guion.ENTRANDO);
    mostrar(nuevo);
  }

  /** Sin cambiar la dirección: así Atrás no gana un paso (caso 224). */
  function irAlCampo(evento: MouseEvent, campo: Campo) {
    evento.preventDefault();
    (campo === 'correo' ? correoRef : contrasenaRef).current?.focus();
  }

  function alternarContrasena() {
    setVisible(!visible);
    if (narrador.usaVoz) narrador.narrar(guion.contrasenaVisible(!visible));
  }

  const idCampo = (campo: Campo) => `${id}-${campo}`;
  const idError = (campo: Campo) => `${id}-${campo}-error`;
  const comunes = (campo: Campo) => ({
    id: idCampo(campo),
    name: campo,
    'aria-required': true,
    'aria-invalid': problema?.campos[campo] !== undefined,
    'aria-describedby': problema?.campos[campo] !== undefined ? idError(campo) : undefined,
  });
  const error = (campo: Campo) =>
    problema?.campos[campo] !== undefined && (
      <p id={idError(campo)} className="error-de-campo">
        Error: {problema.campos[campo]}
      </p>
    );
  const Titulo = nivel === 2 ? 'h2' : 'h3';

  return (
    <>
      {problema && (
        <div
          ref={resumenRef}
          role="group"
          tabIndex={-1}
          aria-labelledby={`${id}-resumen`}
          aria-describedby={`${id}-detalle`}
          className="resumen-de-errores"
        >
          <Titulo id={`${id}-resumen`}>{guion.NO_SE_PUDO_ENTRAR}</Titulo>
          <div id={`${id}-detalle`}>
            {problema.generales.map((texto) => (
              <p key={texto}>{texto}</p>
            ))}
            {CAMPOS.some((campo) => problema.campos[campo] !== undefined) && (
              <ul>
                {CAMPOS.map(
                  (campo) =>
                    problema.campos[campo] !== undefined && (
                      <li key={campo}>
                        <a href={`#${idCampo(campo)}`} onClick={(e) => irAlCampo(e, campo)}>
                          {problema.campos[campo]}
                        </a>
                      </li>
                    ),
                )}
              </ul>
            )}
          </div>
        </div>
      )}
      <form className="formulario entrada" noValidate onSubmit={(e) => void enviar(e)}>
        <div className="campo">
          <label htmlFor={idCampo('correo')}>{ETIQUETAS.correo}</label>
          <input
            {...comunes('correo')}
            ref={correoRef}
            type="email"
            autoComplete="username"
            autoCapitalize="none"
            spellCheck={false}
          />
          {error('correo')}
        </div>
        <div className="campo">
          <label htmlFor={idCampo('contrasena')}>{ETIQUETAS.contrasena}</label>
          <input
            {...comunes('contrasena')}
            ref={contrasenaRef}
            type={visible ? 'text' : 'password'}
            autoComplete="current-password"
            autoCapitalize="none"
            spellCheck={false}
          />
          {error('contrasena')}
        </div>
        <div className="acciones">
          <button type="button" aria-pressed={visible} onClick={alternarContrasena}>
            Mostrar la contraseña
          </button>
          <button type="submit" className="principal" aria-disabled={enviando}>
            Entrar
          </button>
        </div>
      </form>
    </>
  );
}

const textosDe = ({ generales, campos }: Problema): string[] => [
  ...generales,
  ...CAMPOS.flatMap((campo) => campos[campo] ?? []),
];
