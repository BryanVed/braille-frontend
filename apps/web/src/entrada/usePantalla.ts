import { useCallback, useEffect, useRef } from 'react';
import { useLocation, useNavigate, useNavigationType } from 'react-router';
import type { ModoNarracion } from '../narracion/preferencia';
import type { Instantanea, Sesion } from '../sesion/sesion';

export type Pantalla = 'narración' | 'comprobando' | 'entrada' | 'práctica';

/**
 * Qué pantalla se ve. Manda la sesión, no la dirección. Con una práctica abierta siempre es la práctica: ni
 * una consulta ni una sesión vencida la reemplazan (caso 227).
 */
export function pantallaDe(
  { estado, practica }: Instantanea,
  modo: ModoNarracion | null,
): Pantalla {
  if (modo === null) return 'narración';
  if (practica) return 'práctica';
  return estado.tipo === 'consultando' ? 'comprobando' : 'entrada';
}

/**
 * Al cambiar de pantalla lleva el foco al encabezado principal y cambia el título de la pestaña, que React
 * Router no hace. `clave` cambia con la pantalla y con cada práctica nueva, no con la dirección (caso 211).
 */
export function useTituloYFoco(clave: string, pantalla: Pantalla, tituloDePestana: string) {
  const tituloRef = useRef<HTMLHeadingElement>(null);
  const anteriorRef = useRef({ clave, pantalla });

  const enfocarTitulo = useCallback(() => {
    tituloRef.current?.blur(); // si ya lo tenía, el lector no leería el título nuevo
    tituloRef.current?.focus();
  }, []);

  useEffect(() => {
    document.title = tituloDePestana;
  }, [tituloDePestana]);
  useEffect(() => {
    const anterior = anteriorRef.current;
    anteriorRef.current = { clave, pantalla };
    if (anterior.clave === clave) return;
    // La primera respuesta todavía es parte de cargar la página: el foco no se mueve solo (caso 166).
    const cargando = anterior.pantalla === 'comprobando';
    if (cargando && document.activeElement !== tituloRef.current) return;
    enfocarTitulo();
  }, [clave, pantalla, enfocarTitulo]);

  return { tituloRef, enfocarTitulo };
}

interface PartesDeDireccion {
  sesion: Sesion;
  instantanea: Instantanea;
  permitirSinEntrar: boolean;
}

export const RUTA_DE_ENTRADA = '/entrar';

/**
 * Corrige la dirección después de decidir la pantalla: `/` con la práctica y `/entrar` sin ella. Solo en
 * desarrollo la dirección también decide: `/entrar` deja la práctica sin sesión y `/` abre otra (caso 226).
 */
export function useDireccion({ sesion, instantanea, permitirSinEntrar }: PartesDeDireccion) {
  const { key, pathname } = useLocation();
  const tipo = useNavigationType();
  const navegar = useNavigate();
  const { estado, practica } = instantanea;
  const claveRef = useRef(key);

  useEffect(() => {
    const cambioLaDireccion = claveRef.current !== key;
    claveRef.current = key;
    if (practica) {
      const pideEntrar = cambioLaDireccion && tipo === 'PUSH' && pathname === RUTA_DE_ENTRADA;
      if (permitirSinEntrar && practica.de === null && pideEntrar) sesion.dejarPractica();
      else if (pathname !== '/') void navegar('/', { replace: true });
      return;
    }
    if (permitirSinEntrar && cambioLaDireccion && pathname === '/') sesion.practicarSinEntrar();
    else if (estado.tipo !== 'consultando' && pathname !== RUTA_DE_ENTRADA) {
      void navegar(RUTA_DE_ENTRADA, { replace: true });
    }
  }, [key, pathname, tipo, navegar, sesion, estado.tipo, practica, permitirSinEntrar]);
}
