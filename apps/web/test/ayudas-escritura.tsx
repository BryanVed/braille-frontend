// Ayudas de las pruebas de la escritura con los botones, punto por punto (RF-11). Los puntos se nombran
// como se leen: el sitio abre en pizarra.
import { fireEvent, screen, within } from '@testing-library/react';
import type { FirmwareFalso, OpcionesFirmwareFalso } from '@braille/device/pruebas';
import {
  adelantar,
  completarLectura,
  presionarPunto,
  registrarCadaAnuncio,
  soltarPunto,
  type Usuario,
} from './ayudas';
import { boton, montar } from './ayudas-modulo';
import { SintesisFalsa, instalarSintesis } from './sintesis-falsa';

export const MARCADOS = /^Marcados con el dispositivo:/;

/** Con la escritura abierta y la a dictada. Los avisos se cuentan desde aquí. */
export async function escribiendo(...opciones: Parameters<typeof montar>) {
  const todo = await montar(...opciones);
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

/** Cambia el comportamiento del firmware falso a mitad de la prueba. */
export const cambiarOpciones = (falso: FirmwareFalso, opciones: OpcionesFirmwareFalso) =>
  Object.assign(Reflect.get(falso, 'o') as OpcionesFirmwareFalso, opciones);

const movimientos = (falso: FirmwareFalso) =>
  falso.recibidos.filter((m) => m.t === 'cell' || m.t === 'clear');
/** Lo que se le pidió a la celda, en orden. 0 es bajar todos los puntos. */
export const ordenes = (falso: FirmwareFalso) =>
  movimientos(falso).map((m) => (m.t === 'cell' ? m.m : 0));
/** Responde a la última orden, con un firmware que no confirma solo. */
export async function confirmar(falso: FirmwareFalso) {
  falso.emitir({ t: 'ack', id: movimientos(falso).at(-1)!.id, ms: 5 });
  await adelantar(0);
}
export async function fallar(falso: FirmwareFalso) {
  falso.emitir({ t: 'err', id: movimientos(falso).at(-1)!.id, code: 'SERVO_TIMEOUT' });
  await adelantar(0);
}

/**
 * Con la voz del sitio, la escritura abierta y la a dictada. Cada frase termina sola hasta aquí; desde
 * aquí, cuando la prueba lo ordena.
 */
export async function escribiendoConVoz(...opciones: Parameters<typeof montar>) {
  localStorage.setItem('braille.narracion', 'voz');
  const sintesis = new SintesisFalsa();
  sintesis.terminaSola = true;
  instalarSintesis(sintesis);
  const todo = await escribiendo(...opciones);
  await adelantar(300);
  sintesis.terminaSola = false;
  sintesis.dichas.length = 0;
  sintesis.pedidas.length = 0;
  return { ...todo, sintesis };
}

/** El puerto tarda en cerrarse: tras retirar el cable, la práctica sigue un momento en la página. */
export async function tardarEnCerrarElPuerto() {
  const { serial } = navigator as unknown as {
    serial: { getPorts: () => Promise<{ close: () => Promise<void> }[]> };
  };
  const [puerto] = await serial.getPorts();
  const cerrarPuerto = puerto!.close.bind(puerto);
  puerto!.close = async () => {
    await new Promise((r) => setTimeout(r, 500));
    await cerrarPuerto();
  };
}

/**
 * Deja pasar un rato en pasos cortos, para que la pantalla se dibuje entre uno y otro: de un salto, dos
 * anuncios seguidos en la región se verían como uno.
 */
export async function pasar(ms: number) {
  for (let falta = ms; falta > 0; falta -= 50) await adelantar(Math.min(falta, 50));
}
