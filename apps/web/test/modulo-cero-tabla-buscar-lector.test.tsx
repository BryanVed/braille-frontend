// RF-44: tabla de cruces al buscar el punto, con el lector de pantalla. La tabla y lo que comprueba están en `tabla-buscar.ts`.
import { cleanup } from '@testing-library/react';
import { afterEach, beforeEach, vi } from 'vitest';
import { usarRelojSimulado } from './ayudas';
import { conElOrdenFijo } from './ayudas-cajetin';
import { probarLaTablaAlBuscar } from './tabla-buscar';

usarRelojSimulado();
vi.setConfig({ testTimeout: 30_000 });

beforeEach(() => void conElOrdenFijo());
afterEach(() => {
  cleanup();
  localStorage.clear();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

probarLaTablaAlBuscar('lector');
