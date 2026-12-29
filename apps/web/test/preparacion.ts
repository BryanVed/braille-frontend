// La mayoría de las pruebas son del modo lector de pantalla (RF-18). Sin una preferencia guardada, la
// app pregunta primero cómo quiere oír el sitio; las pruebas de esa pregunta la borran.
// Ninguna llama a la red: sin otra cosa, la API falsa responde que no hay una sesión (RF-56).
import { beforeEach } from 'vitest';
import { instalarApi } from './api-falsa';

beforeEach(() => {
  localStorage.setItem('braille.narracion', 'lector');
  window.history.replaceState(null, '', '/');
  instalarApi();
});
