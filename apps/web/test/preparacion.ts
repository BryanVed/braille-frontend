// La mayoría de las pruebas son del modo lector de pantalla (RF-18). Sin una preferencia guardada, la
// app pregunta primero cómo quiere oír el sitio; las pruebas de esa pregunta la borran.
import { beforeEach } from 'vitest';

beforeEach(() => {
  localStorage.setItem('braille.narracion', 'lector');
});
