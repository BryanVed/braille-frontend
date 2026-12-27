// Ayudas de las pruebas de la escritura con los botones, punto por punto (RF-11). Los puntos se nombran
// como se leen: el sitio abre en pizarra.
import { fireEvent, screen, within } from '@testing-library/react';
import type { FirmwareFalso } from '@braille/device/pruebas';
import {
  adelantar,
  completarLectura,
  presionarPunto,
  registrarCadaAnuncio,
  soltarPunto,
  type Usuario,
} from './ayudas';
import { boton, montar } from './ayudas-modulo';

export const MARCADOS = /^Marcados con el dispositivo:/;

/** Con la escritura abierta y la a dictada. Los avisos se cuentan desde aquí. */
export async function escribiendo(opciones: Parameters<typeof montar>[0] = {}) {
  const todo = await montar(opciones);
  await completarLectura(todo.usuario);
  await adelantar(100);
  todo.falso.recibidos.length = 0;
  return { ...todo, anuncios: registrarCadaAnuncio(screen.getByRole('status')) };
}
export const listaDeLetras = () =>
  screen.getByRole<HTMLSelectElement>('combobox', { name: 'Letra que se dicta' });
export const listaDeTiempo = () =>
  screen.getByRole<HTMLSelectElement>('combobox', {
    name: 'Segundos después de soltar el último botón',
  });
export const dictar = (usuario: Usuario, letra: string) =>
  usuario.selectOptions(listaDeLetras(), letra);
export const elegirTiempo = (usuario: Usuario, segundos: number) =>
  usuario.selectOptions(listaDeTiempo(), String(segundos));

/** Los puntos se nombran como se leen; el sitio está en pizarra. */
export async function presionar(falso: FirmwareFalso, ...puntos: number[]) {
  puntos.forEach((p) => presionarPunto(falso, p));
  await adelantar(0);
}
export async function soltar(falso: FirmwareFalso, ...puntos: number[]) {
  puntos.forEach((p) => soltarPunto(falso, p));
  await adelantar(0);
}
export async function pulsar(falso: FirmwareFalso, ...puntos: number[]) {
  await presionar(falso, ...puntos);
  await soltar(falso, ...puntos);
}
export const enviarVirtual = async (usuario: Usuario, ...puntos: number[]) => {
  const celda = within(screen.getByRole('region', { name: 'Celda virtual' }));
  for (const p of puntos) await usuario.click(celda.getByRole('button', { name: `${p}` }));
  await usuario.click(boton('Enviar celda'));
};
export const tecla = (tipo: 'keyDown' | 'keyUp', letra: string) =>
  fireEvent[tipo](screen.getByRole('application'), {
    key: letra,
    code: `Key${letra.toUpperCase()}`,
  });
