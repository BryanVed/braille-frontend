// RF-10 y RF-11: con los botones, la letra se escribe punto por punto y se cierra sola. Los números
// son los de los casos aprobados de F5. La regla de acumulación se prueba sin la interfaz en
// `letra-por-puntos.test.ts`; lo que interrumpe o cambia una letra, en `letra-a-medias.test.tsx`; y la
// voz del sitio, en `modo-narracion.test.tsx`.
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import axe from 'axe-core';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { App } from '../src/App';
import {
  ESPERA,
  MASCARAS_A_J,
  NOMBRE_BOTON_RECONECTAR,
  adelantar,
  completarLectura,
  conElRelojQuieto,
  conectarDispositivo,
  emitirAcorde,
  presentarLetras,
  puertoFalso,
  simularSerial,
  usarRelojSimulado,
} from './ayudas';
import {
  MARCADOS,
  dictar,
  elegirTiempo,
  enviarVirtual,
  escribiendo,
  listaDeTiempo,
  pasar,
  presionar,
  pulsar,
  soltar,
  tecla,
} from './ayudas-escritura';
import { boton, celdas, cerrarLetra, escritura, esperarAnuncio, montar } from './ayudas-modulo';

vi.setConfig({ testTimeout: 20_000 });
usarRelojSimulado();

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('RF-11: marcar los puntos', () => {
  it('1: uno por uno: nada se evalúa al soltar cada botón', async () => {
    const { usuario, falso, anuncios } = await escribiendo();
    await dictar(usuario, 'd');
    for (const punto of [1, 4, 5]) {
      await pulsar(falso, punto);
      await adelantar(2_000);
    }
    expect(anuncios).toEqual([]);
    expect(celdas(falso)).toEqual([]);
    await adelantar(1_100);
    expect(anuncios).toEqual(['Correcto: la de. Ahora escriba la e.']);
  });

  it('2: todos a la vez da lo mismo', async () => {
    const { usuario, falso, anuncios } = await escribiendo();
    await dictar(usuario, 'd');
    await pulsar(falso, 1, 4, 5);
    await adelantar(2_000);
    expect(anuncios).toEqual([]);
    await adelantar(1_100);
    expect(anuncios).toEqual(['Correcto: la de. Ahora escriba la e.']);
  });

  it('4 y 6: quedan los tres aunque el chord traiga dos, y el que sobra no se quita', async () => {
    const { falso, anuncios } = await escribiendo();
    await presionar(falso, 1, 2);
    await soltar(falso, 1);
    await presionar(falso, 3);
    await soltar(falso, 2, 3);
    await cerrarLetra();
    expect(anuncios).toEqual(['Escribió la ele. Sobraron los puntos 2 y 3.']);
  });

  it('8 y 9: un press o un chord perdidos no pierden los puntos', async () => {
    const { usuario, falso, anuncios } = await escribiendo();
    await dictar(usuario, 'c');
    falso.emitir({ t: 'press', p: 8, m: 8 }); // el punto 1 en pizarra; su chord se pierde
    await adelantar(10_000);
    expect(anuncios).toEqual([]);
    falso.emitir({ t: 'chord', m: 1 }); // el punto 4; su press se pierde
    await cerrarLetra();
    expect(anuncios).toEqual(['Correcto: la ce. Ahora escriba la de.']);
  });

  it('11: con la escritura cerrada avisa al soltar, sin esperar', async () => {
    const { usuario, falso } = await montar();
    await presentarLetras(usuario, 1);
    await adelantar(500);
    await pulsar(falso, 1);
    await adelantar(100);
    expect(screen.getByRole('status').textContent).toMatch(/^Todavía no se puede escribir\./);
  });

  it('12: el visor dibuja todo lo marcado, también durante la cuenta', async () => {
    const { usuario, falso, anuncios } = await escribiendo();
    await dictar(usuario, 'd');
    await pulsar(falso, 1);
    await presionar(falso, 4);
    expect(screen.getByText('Marcados con el dispositivo: puntos 1 y 4.')).toBeTruthy();
    const visor = screen.getByRole('region', { name: 'Visor de la celda' });
    const estados = () =>
      [...visor.querySelectorAll('.punto')].map((p) => p.getAttribute('data-estado'));
    expect(estados()).toEqual(['soltado', 'vacio', 'vacio', 'presionado', 'vacio', 'vacio']);
    await soltar(falso, 4);
    expect(estados()).toEqual(['soltado', 'vacio', 'vacio', 'soltado', 'vacio', 'vacio']);
    expect(anuncios).toEqual([]);
    await cerrarLetra();
    expect(
      screen.getByText('Última letra con el dispositivo, en pizarra: puntos 1 y 4, la ce.'),
    ).toBeTruthy();
  });

  it('dice por escrito cómo se cierra la letra, con el tiempo elegido', async () => {
    const { usuario } = await escribiendo();
    const nota = (tiempo: string) =>
      `Con los botones, marque los puntos uno por uno. La letra se cierra ${tiempo} después de soltar el último.`;
    expect(escritura().getByText(nota('3 segundos'))).toBeTruthy();
    await elegirTiempo(usuario, 1);
    expect(escritura().getByText(nota('1 segundo'))).toBeTruthy();
  });
});

describe('RF-11: cerrar la letra', () => {
  it('14 y 15: un botón detiene la cuenta, y apoyado no se cierra nunca', async () => {
    const { falso, anuncios } = await escribiendo();
    await pulsar(falso, 1);
    await adelantar(2_500);
    await presionar(falso, 1);
    await adelantar(35_000);
    expect(anuncios).toEqual([]);
    await soltar(falso, 1);
    await adelantar(2_000);
    expect(anuncios).toEqual([]);
    await adelantar(1_100);
    expect(anuncios).toEqual(['Correcto: la a. Ahora escriba la be.']);
  });

  it('16: con uno todavía presionado no hay cuenta', async () => {
    const { falso, anuncios } = await escribiendo();
    await presionar(falso, 1, 2, 4);
    await soltar(falso, 1, 2);
    await adelantar(10_000);
    expect(anuncios).toEqual([]);
  });

  it('18: después de un acierto, el botón marca la letra siguiente', async () => {
    const { falso, anuncios } = await escribiendo();
    await pulsar(falso, 1);
    await cerrarLetra();
    await pulsar(falso, 1);
    await pulsar(falso, 2);
    await cerrarLetra();
    expect(anuncios).toEqual([
      'Correcto: la a. Ahora escriba la be.',
      'Correcto: la be. Ahora escriba la ce.',
    ]);
  });

  it('17, 18 y 62: con el temporizador atrasado, un botón cierra primero la letra vencida', async () => {
    const { falso, anuncios } = await escribiendo();
    await pulsar(falso, 1);
    const real = performance.now.bind(performance);
    vi.spyOn(performance, 'now').mockImplementation(() => real() + 3_500);
    await pulsar(falso, 1); // primer punto de la be
    await pulsar(falso, 2);
    await adelantar(100);
    expect(anuncios).toEqual(['Correcto: la a. Ahora escriba la be.']);
    await cerrarLetra();
    expect(anuncios).toEqual([
      'Correcto: la a. Ahora escriba la be.',
      'Correcto: la be. Ahora escriba la ce.',
    ]);
  });

  it.each(['una tecla', '«Enviar celda»'])(
    '18, 32 y 62: con el temporizador atrasado, %s también cierra primero la letra vencida',
    async (entrada) => {
      const { usuario, falso, anuncios } = await escribiendo();
      await pulsar(falso, 1);
      if (entrada !== 'una tecla') {
        // Los puntos se marcan antes: aquí solo importa el momento de enviar.
        const celda = within(screen.getByRole('region', { name: 'Celda virtual' }));
        fireEvent.click(celda.getByRole('button', { name: '1' }));
        fireEvent.click(celda.getByRole('button', { name: '2' }));
      }
      const real = performance.now.bind(performance);
      vi.spyOn(performance, 'now').mockImplementation(() => real() + 3_500);
      if (entrada === 'una tecla') tecla('keyDown', 'f');
      else await usuario.click(boton('Enviar celda'));
      if (entrada === 'una tecla') {
        await adelantar(100);
        expect(anuncios).toEqual(['Correcto: la a. Ahora escriba la be.']);
        tecla('keyDown', 'd');
        tecla('keyUp', 'd');
        tecla('keyUp', 'f');
      }
      await adelantar(1_000);
      expect(anuncios.at(-1)).toBe('Correcto: la be. Ahora escriba la ce.');
    },
  );

  it('17: un botón que llega antes del límite vale para la misma letra', async () => {
    const { usuario, falso, anuncios } = await escribiendo();
    await dictar(usuario, 'c');
    await conElRelojQuieto(async () => {
      await pulsar(falso, 1);
      await adelantar(2_990);
      await pulsar(falso, 4);
    });
    await cerrarLetra();
    expect(anuncios).toEqual(['Correcto: la ce. Ahora escriba la de.']);
  });

  it('62: si el temporizador se adelanta, espera a la hora límite', async () => {
    const { falso, anuncios } = await escribiendo();
    await pulsar(falso, 1);
    const real = performance.now.bind(performance);
    vi.spyOn(performance, 'now').mockImplementation(() => real() - 1_000);
    await adelantar(3_300);
    expect(anuncios).toEqual([]);
    await adelantar(1_000);
    expect(anuncios).toEqual(['Correcto: la a. Ahora escriba la be.']);
  });

  it('20: evalúa una vez, sin esperar a la celda ni mover el foco', async () => {
    const { usuario, falso, anuncios } = await montarSinConfirmar();
    boton('Repetir instrucción').focus();
    await pulsar(falso, 1);
    await cerrarLetra();
    expect(anuncios).toEqual(['Correcto: la a. Ahora escriba la be.']);
    expect(document.activeElement).toBe(boton('Repetir instrucción'));
    expect(escritura().getByText('Faltan 9 letras por escribir.')).toBeTruthy();
    expect(usuario).toBeTruthy();
  });

  /** La escritura abierta y, desde ahí, un firmware que no confirma ninguna orden. */
  async function montarSinConfirmar() {
    const todo = await escribiendo();
    Object.assign(Reflect.get(todo.falso, 'o') as object, { responderAck: false });
    return todo;
  }
});

describe('RF-10: el tiempo para cerrar', () => {
  it('21 y 22: una lista de 1 a 30 en «Ajustes», en 3, con nombre, descripción y encabezado', async () => {
    await montar();
    const ajustes = within(screen.getByRole('region', { name: 'Ajustes' }));
    expect(ajustes.getAllByRole('heading', { level: 3 }).map((h) => h.textContent)).toEqual([
      'Cómo quiere oír el sitio',
      'Botones de escritura del dispositivo',
      'Tiempo para cerrar la letra',
      'Qué se oye al escribir',
    ]);
    const lista = listaDeTiempo();
    expect(lista.value).toBe('3');
    const opciones = within(lista).getAllByRole<HTMLOptionElement>('option');
    expect(opciones.map((o) => o.value)).toEqual(Array.from({ length: 30 }, (_, i) => `${i + 1}`));
    expect([opciones[0]!.text, opciones[1]!.text, opciones[29]!.text]).toEqual([
      '1 segundo',
      '2 segundos',
      '30 segundos',
    ]);
    const nota = document.getElementById(lista.getAttribute('aria-describedby')!)!;
    expect(nota.textContent).toBe(
      'Ajuste provisional: vuelve a 3 segundos al recargar la página. Rige desde la siguiente letra y solo para los botones del dispositivo.',
    );
    expect(nota.compareDocumentPosition(lista)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    vi.useRealTimers(); // axe espera con el reloj
    const { violations } = await axe.run(document.body, {
      rules: { 'color-contrast': { enabled: false } },
    });
    expect(violations.map((v) => v.id)).toEqual([]);
  });

  it.each([1, 30])('13: con %i s no se cierra antes', async (segundos) => {
    const { usuario, falso, anuncios } = await escribiendo();
    await elegirTiempo(usuario, segundos);
    await pulsar(falso, 1);
    await adelantar(segundos * 1_000 - 600);
    expect(anuncios).toEqual([]);
    await adelantar(700);
    expect(anuncios).toEqual(['Correcto: la a. Ahora escriba la be.']);
  });

  it('23 y 26: con el lector no anuncia nada, y no se guarda en el navegador', async () => {
    const { usuario, anuncios } = await escribiendo();
    const guardar = vi.spyOn(Storage.prototype, 'setItem');
    await elegirTiempo(usuario, 5);
    await adelantar(1_000);
    expect(anuncios).toEqual([]);
    expect(document.activeElement).toBe(listaDeTiempo());
    expect(guardar).not.toHaveBeenCalled();
    cleanup();
    await montar();
    expect(listaDeTiempo().value).toBe('3');
  });

  it('24: una letra a medias termina con el tiempo que tenía; la siguiente toma el nuevo', async () => {
    const { usuario, falso, anuncios } = await escribiendo();
    await pulsar(falso, 1);
    await elegirTiempo(usuario, 1);
    await adelantar(2_000);
    expect(anuncios).toEqual([]);
    await adelantar(1_100);
    expect(anuncios).toEqual(['Correcto: la a. Ahora escriba la be.']);
    await pulsar(falso, 1, 2);
    await adelantar(1_100);
    expect(anuncios.at(-1)).toBe('Correcto: la be. Ahora escriba la ce.');
  });

  it('25 y 69: el que se elige sin dispositivo rige al conectar y sigue al cambiar de módulo', async () => {
    const usuario = userEvent.setup();
    const { falso, puerto } = puertoFalso();
    simularSerial(() => Promise.resolve(puerto));
    render(<App permitirSimulador={false} />);
    await elegirTiempo(usuario, 1);
    await conectarDispositivo(usuario);
    await completarLectura(usuario);
    expect(screen.getByRole('status').textContent).toMatch(
      /la letra se cierra 1 segundo después de soltar\. Escriba la a\.$/, // 69
    );
    for (const mascara of MASCARAS_A_J) {
      emitirAcorde(falso, mascara);
      await adelantar(0);
      await adelantar(1_100);
    }
    expect(screen.getByRole('status').textContent).toMatch(/Módulo 1 aprobado/);
    await usuario.click(boton(/^Módulo 2/));
    expect(listaDeTiempo().value).toBe('1');
    await usuario.click(boton(/^Módulo 1/));
    await pulsar(falso, 1);
    await adelantar(1_100);
    expect(
      escritura().getByText(/^Última letra con el dispositivo, en pizarra: punto 1/),
    ).toBeTruthy();
  });

  it('25: sigue al reiniciar la placa y reconectar', async () => {
    const { usuario, falso } = await escribiendo();
    await elegirTiempo(usuario, 1);
    falso.reiniciar();
    await esperarAnuncio('Dispositivo listo. Escriba la a.');
    falso.desconectarCable();
    await screen.findByText(/^Se desconectó/, {}, ESPERA);
    expect(listaDeTiempo().value).toBe('1');
    await usuario.click(boton(NOMBRE_BOTON_RECONECTAR));
    await esperarAnuncio('Dispositivo listo. Escriba la a.');
    await adelantar(400);
    await pulsar(falso, 1);
    await adelantar(1_100);
    expect(screen.getByRole('status').textContent).toBe('Correcto: la a. Ahora escriba la be.');
  });
});

describe('RF-11: con el teclado y la celda virtual', () => {
  it('32 a: una tecla descarta lo marcado con los botones, también los que siguen apoyados', async () => {
    const { falso, anuncios } = await escribiendo();
    await pulsar(falso, 2);
    await presionar(falso, 3);
    tecla('keyDown', 'f');
    expect(screen.queryByText(MARCADOS)).toBeNull();
    tecla('keyUp', 'f');
    await adelantar(100);
    await presionar(falso, 4);
    await soltar(falso, 3, 4);
    await adelantar(5_000);
    expect(anuncios).toEqual(['Correcto: la a. Ahora escriba la be.']);
    await pulsar(falso, 1, 2); // y el grupo siguiente vale
    await cerrarLetra();
    expect(anuncios.at(-1)).toBe('Correcto: la be. Ahora escriba la ce.');
  });

  it('32 a: una tecla cancela la cuenta que ya corría', async () => {
    const { falso, anuncios } = await escribiendo();
    await pulsar(falso, 2);
    await adelantar(1_000);
    tecla('keyDown', 'f');
    await adelantar(5_000);
    expect(anuncios).toEqual([]);
    tecla('keyUp', 'f');
    await adelantar(100);
    expect(anuncios).toEqual(['Correcto: la a. Ahora escriba la be.']);
  });

  it('32 b: con teclas apoyadas, los botones mandan y las teclas se ignoran hasta soltarlas', async () => {
    const { falso, anuncios } = await escribiendo();
    tecla('keyDown', 's');
    await presionar(falso, 1);
    tecla('keyDown', 'd');
    expect(screen.getByText('Marcados con el dispositivo: punto 1.')).toBeTruthy();
    tecla('keyUp', 's');
    tecla('keyUp', 'd');
    await soltar(falso, 1);
    await cerrarLetra();
    expect(anuncios).toEqual(['Correcto: la a. Ahora escriba la be.']);
  });

  it('32 b: un grupo que se ignora no descarta lo que se escribe con las teclas', async () => {
    const { falso, anuncios } = await escribiendo();
    await presionar(falso, 2);
    tecla('keyDown', 'f'); // descarta el botón 2, que sigue apoyado
    await presionar(falso, 3);
    tecla('keyUp', 'f');
    await adelantar(100);
    expect(anuncios).toEqual(['Correcto: la a. Ahora escriba la be.']);
  });

  it('32 c y 33: «Enviar celda» descarta los botones; vacía, no', async () => {
    const { usuario, falso, anuncios } = await escribiendo();
    await pulsar(falso, 1);
    await usuario.click(boton('Enviar celda'));
    await pasar(3_100); // en pasos: entre el aviso y el resultado sale el número del punto
    expect(anuncios).toEqual([
      'La celda está vacía: marque al menos un punto.',
      'Correcto: la a. Ahora escriba la be.',
    ]);

    anuncios.length = 0;
    await presionar(falso, 4);
    await enviarVirtual(usuario, 1, 2);
    await soltar(falso, 4);
    await adelantar(5_000);
    expect(anuncios).toEqual(['Correcto: la be. Ahora escriba la ce.']);
  });

  it('33: al cerrarse una letra se borra lo marcado en la celda virtual', async () => {
    const { usuario, falso } = await escribiendo();
    const celda = within(screen.getByRole('region', { name: 'Celda virtual' }));
    await usuario.click(celda.getByRole('button', { name: '6' }));
    await pulsar(falso, 1);
    await cerrarLetra();
    expect(escritura().getByText('Marcados: ninguno')).toBeTruthy();
    await usuario.click(celda.getByRole('button', { name: '6' }));
    tecla('keyDown', 'f');
    tecla('keyUp', 'f');
    expect(escritura().getByText('Marcados: ninguno')).toBeTruthy();
  });
});
