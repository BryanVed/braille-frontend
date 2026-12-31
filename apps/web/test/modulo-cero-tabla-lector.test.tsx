// RF-44: tabla de cruces del módulo 0, con el lector de pantalla. La tabla y lo que comprueba están en `tabla-modulo-cero.ts`.
import { cleanup } from '@testing-library/react';
import { afterEach, vi } from 'vitest';
import { usarRelojSimulado } from './ayudas';
import { probarLaTabla } from './tabla-modulo-cero';

usarRelojSimulado();
vi.setConfig({ testTimeout: 30_000 });

afterEach(() => {
  cleanup();
  localStorage.clear();
  vi.unstubAllGlobals();
});

probarLaTabla('lector');
