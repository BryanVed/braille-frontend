// RF-18, P62: la voz del sitio dice qué módulo de la lista tiene el foco, con su estado. Los números son los
// de los casos del sitio de RF-44. El orden con los demás mensajes está en `narrador.test.tsx`.
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { App } from '../src/App';
import {
  MASCARAS_A_J,
  NOMBRE_BOTON_CONECTAR,
  NOMBRE_BOTON_RECONECTAR,
  simularSerial,
  usarRelojSimulado,
} from './ayudas';
import { problema, type ApiFalsa } from './api-falsa';
import {
  cambiarOpciones,
  confirmar,
  escribiendo,
  escribiendoConVoz,
  fallar,
  pasar,
  pulsar,
  tardarEnCerrarElPuerto,
  tecla,
} from './ayudas-escritura';
import { boton, cerrarLetra, escribir, montar, PRESENTAR, SIGUIENTE } from './ayudas-modulo';
import { escribiendoAna, vencer } from './ayudas-sesion';
import { instalarSintesis, SintesisFalsa } from './sintesis-falsa';

usarRelojSimulado();

afterEach(() => {
  cleanup();
  localStorage.clear();
  vi.unstubAllGlobals();
});

const enfocar = async (nombre: string | RegExp) => {
  act(() => boton(nombre).focus());
  await pasar(100);
};
const ENTRADA_AL_1 = 'Módulo 1, Serie 1: de la a a la jota. Escriba la a.';
const CERRADO_EL_2 = 'Módulo 2 cerrado. Se abre al aprobar el módulo 1.';

/** Práctica abierta con la voz, sin presentar ninguna letra. */
async function alEmpezarConVoz() {
  localStorage.setItem('braille.narracion', 'voz');
  const sintesis = instalarSintesis(new SintesisFalsa());
  const todo = await montar();
  return { ...todo, sintesis };
}

describe('RF-18, P62: qué módulo tiene el foco, con la voz del sitio', () => {
  it('427: con Tabulador se oye cada módulo con su estado, y cada uno corta al anterior', async () => {
    const { usuario, sintesis } = await escribiendoConVoz({}, false, false);
    await enfocar(/^Módulo 0/);
    for (let n = 1; n <= 3; n += 1) {
      await usuario.tab();
      await pasar(100);
    }
    expect(sintesis.dichas).toEqual([
      'Módulo 0, todavía no disponible',
      'Módulo 1, abierto',
      'Módulo 2, cerrado',
      'Módulo 3, cerrado',
    ]);
    expect(sintesis.sonando).toBe('Módulo 3, cerrado');
  });

  it('427: el estado es el que se ve en la lista', async () => {
    const { falso, sintesis } = await escribiendoConVoz();
    sintesis.terminaSola = true;
    await escribir(falso, MASCARAS_A_J);
    await pasar(1_000);
    sintesis.dichas.length = 0;
    await enfocar(/^Módulo 1/);
    await enfocar(/^Módulo 2/);
    expect(sintesis.dichas).toEqual(['Módulo 1, aprobado', 'Módulo 2, abierto']);
  });

  it('427: los demás controles no se dicen', async () => {
    const { usuario, sintesis } = await escribiendoConVoz();
    await enfocar(PRESENTAR);
    await enfocar(SIGUIENTE);
    await enfocar('Directa, sin espejo');
    await usuario.tab();
    await pasar(100);
    expect(sintesis.dichas).toEqual([]);
  });

  it('427: activar con Enter el módulo enfocado dice lo de hoy, y corta el nombre', async () => {
    const { usuario, sintesis } = await escribiendoConVoz();
    await enfocar(/^Módulo 1/);
    await usuario.keyboard('{Enter}');
    await pasar(100);
    expect(sintesis.dichas).toEqual(['Módulo 1, abierto', ENTRADA_AL_1]);
    expect(sintesis.sonando).toBe(ENTRADA_AL_1);
    sintesis.terminar();
    await enfocar(/^Módulo 2/);
    await usuario.keyboard(' ');
    await pasar(100);
    expect(sintesis.dichas.slice(2)).toEqual(['Módulo 2, cerrado', CERRADO_EL_2]);
  });

  it('427: con el ratón solo se oye lo de hoy, y después el Tabulador sí dice el nombre', async () => {
    const { usuario, sintesis } = await escribiendoConVoz();
    await usuario.click(boton(/^Módulo 1/));
    await pasar(100);
    await usuario.click(boton(/^Módulo 1/)); // ya tenía el foco
    await pasar(100);
    expect(sintesis.pedidas).toEqual([ENTRADA_AL_1, ENTRADA_AL_1]);
    await usuario.tab();
    await pasar(100);
    expect(sintesis.dichas.at(-1)).toBe('Módulo 2, cerrado');
  });

  it('427: si el nombre todavía esperaba, activar el módulo no lo dice antes de lo de hoy', async () => {
    const { usuario, falso, sintesis } = await escribiendoConVoz();
    await escribir(falso, [1]);
    await pasar(300);
    await enfocar(/^Módulo 2/);
    await usuario.keyboard('{Enter}');
    await pasar(100);
    sintesis.terminar();
    await pasar(100);
    expect(sintesis.dichas).toEqual(['Correcto: la a. Ahora escriba la be.', CERRADO_EL_2]);
  });

  it('427: con el foco en un módulo, hacer clic en otro solo dice lo de hoy', async () => {
    const { usuario, sintesis } = await escribiendoConVoz({}, false, false);
    /** El foco llega al oprimir; el clic, al soltar. */
    const clicLento = async (nombre: RegExp) => {
      await usuario.pointer({ keys: '[MouseLeft>]', target: boton(nombre) });
      await pasar(100);
      await usuario.pointer('[/MouseLeft]');
      await pasar(100);
    };
    await enfocar(/^Módulo 0/);
    await usuario.tab();
    await pasar(100);
    await clicLento(/^Módulo 2/); // el foco había llegado con el Tabulador
    await clicLento(/^Módulo 1/); // y ahora, con el ratón
    expect(sintesis.pedidas).toEqual([
      'Módulo 0, todavía no disponible',
      'Módulo 1, abierto',
      CERRADO_EL_2,
      ENTRADA_AL_1,
    ]);
    await usuario.tab();
    await pasar(100);
    expect(sintesis.dichas.at(-1)).toBe('Módulo 2, cerrado');
  });

  it('427: si se oprime el ratón sin que el módulo reciba el foco, el Tabulador dice el nombre', async () => {
    const { usuario, sintesis } = await escribiendoConVoz();
    await enfocar(PRESENTAR); // fuera de la lista: ningún módulo pierde el foco al volver
    fireEvent.mouseDown(boton(/^Módulo 2/), { button: 2 });
    await pasar(100);
    await usuario.tab({ shift: true });
    await pasar(100);
    expect(sintesis.dichas).toEqual(['Módulo 3, cerrado']);
  });

  it('428: si el estado cambia mientras el nombre espera, se dice el vigente', async () => {
    const { falso, sintesis } = await escribiendoConVoz();
    sintesis.terminaSola = true;
    await escribir(falso, MASCARAS_A_J.slice(0, -1));
    await pasar(1_000);
    sintesis.terminaSola = false;
    sintesis.numerosAparte = false; // el número de la jota sigue sonando
    sintesis.dichas.length = 0;
    await pulsar(falso, 2, 4, 5);
    await enfocar(/^Módulo 2/);
    expect(sintesis.dichas).toHaveLength(1);
    await cerrarLetra();
    await pasar(500);
    sintesis.terminar();
    await pasar(100);
    expect(sintesis.dichas.slice(1)).toEqual([
      expect.stringMatching(/^Correcto: la jota\. Módulo 1 aprobado\. Se abrió el módulo 2/),
      'Módulo 2, abierto',
    ]);
  });

  it('429: si el resultado llega antes de que el nombre suene, se dice después con el estado vigente', async () => {
    const { falso, sintesis } = await escribiendoConVoz();
    sintesis.terminaSola = true;
    await escribir(falso, MASCARAS_A_J.slice(0, -1));
    await pasar(1_000);
    sintesis.terminaSola = false;
    await pulsar(falso, 2, 4, 5);
    act(() => boton(/^Módulo 1/).focus());
    await pasar(100);
    sintesis.dichas.length = 0;
    sintesis.empiezaSola = false; // el navegador todavía no hace sonar el nombre
    act(() => boton(/^Módulo 2/).focus());
    await pasar(100);
    expect(sintesis.sonando).toBe('Módulo 2, cerrado');
    sintesis.empiezaSola = true;
    await cerrarLetra();
    await pasar(500);
    sintesis.terminar();
    await pasar(100);
    expect(sintesis.dichas).toEqual([
      expect.stringMatching(/^Correcto: la jota\. Módulo 1 aprobado\. Se abrió el módulo 2/),
      'Módulo 2, abierto',
    ]);
  });

  it('429: si se pide repetir antes de que el nombre suene, se dice después', async () => {
    const { usuario, falso, sintesis } = await escribiendoConVoz();
    await usuario.click(boton(/^Módulo 1/));
    await pasar(100);
    sintesis.terminar();
    sintesis.dichas.length = 0;
    sintesis.empiezaSola = false;
    await enfocar(/^Módulo 2/);
    sintesis.empiezaSola = true;
    act(() => falso.emitir({ t: 'key', k: 'repeat' }));
    await pasar(100);
    expect(sintesis.dichas).toEqual(['Escriba la a.']);
    sintesis.terminar();
    await pasar(100);
    expect(sintesis.dichas).toEqual(['Escriba la a.', 'Módulo 2, cerrado']);
  });

  it('428: si el nombre ya se dijo, no se repite aunque cambie el estado', async () => {
    const { falso, sintesis } = await escribiendoConVoz();
    sintesis.terminaSola = true;
    await escribir(falso, MASCARAS_A_J.slice(0, -1));
    await pasar(1_000);
    sintesis.dichas.length = 0;
    await enfocar(/^Módulo 2/);
    await escribir(falso, MASCARAS_A_J.slice(-1));
    await pasar(1_000);
    expect(sintesis.dichas.filter((d) => d.startsWith('Módulo 2'))).toEqual(['Módulo 2, cerrado']);
  });

  it('428: espera al resultado; si el foco ya salió de la lista, no se dice', async () => {
    const { falso, sintesis } = await escribiendoConVoz();
    await escribir(falso, [1]);
    await pasar(300);
    const resultado = 'Correcto: la a. Ahora escriba la be.';
    expect(sintesis.sonando).toBe(resultado);
    await enfocar(/^Módulo 1/);
    await enfocar(/^Módulo 2/);
    expect(sintesis.dichas).toEqual([resultado]);
    sintesis.terminar();
    await pasar(100);
    expect(sintesis.dichas).toEqual([resultado, 'Módulo 2, cerrado']);

    sintesis.terminar();
    await escribir(falso, [3]);
    await pasar(300);
    await enfocar(/^Módulo 1/);
    await enfocar(PRESENTAR);
    sintesis.terminar();
    await pasar(100);
    expect(sintesis.dichas.slice(2)).toEqual(['Correcto: la be. Ahora escriba la ce.']);
  });

  it('428: espera a «Dispositivo listo», al conectar y al recuperarse de un reinicio', async () => {
    const { falso, sintesis } = await alEmpezarConVoz();
    const comprobar = async () => {
      await vi.waitFor(() => expect(sintesis.sonando).toMatch(/^Dispositivo listo\./));
      const aviso = sintesis.sonando;
      await enfocar(/^Módulo 1/);
      expect(sintesis.sonando).toBe(aviso);
      while (sintesis.sonando !== '' && !sintesis.sonando.startsWith('Módulo 1, ')) {
        sintesis.terminar();
        await pasar(100);
      }
      expect(sintesis.sonando).toBe('Módulo 1, abierto');
    };
    await comprobar();
    act(() => boton(/^Módulo 1/).blur());
    falso.reiniciar();
    await pasar(1_000);
    await comprobar();
  });

  describe('428: la placa se reinicia con el nombre sin oírse y el foco todavía en el módulo', () => {
    /** «Dispositivo listo…» suena tras un reinicio, y el nombre del módulo 2 espera. */
    async function conElNombreEsperando() {
      const todo = await escribiendoConVoz();
      const { falso, sintesis } = todo;
      falso.reiniciar();
      await vi.waitFor(() => expect(sintesis.sonando).toMatch(/^Dispositivo listo\./));
      await enfocar(/^Módulo 2/);
      expect(sintesis.sonando).toMatch(/^Dispositivo listo\./);
      sintesis.dichas.length = 0;
      return todo;
    }
    const terminarTodo = async (sintesis: SintesisFalsa) => {
      sintesis.terminaSola = true;
      if (sintesis.sonando !== '') sintesis.terminar();
      await pasar(3_000);
    };
    const LISTO = expect.stringMatching(/^Dispositivo listo\./) as string;

    it('si esperaba su turno, se dice una vez', async () => {
      const { falso, sintesis } = await conElNombreEsperando();
      falso.reiniciar();
      await pasar(1_000);
      await terminarTodo(sintesis);
      expect(sintesis.dichas).toContainEqual(LISTO);
      expect(sintesis.dichas.filter((d) => d.startsWith('Módulo 2'))).toEqual([
        'Módulo 2, cerrado',
      ]);
    });

    it.each(['esperaba su turno', 'ya estaba en la voz'])(
      'si %s y «Dispositivo listo» llega antes de que suene, sale después',
      async (donde) => {
        const { falso, sintesis } = await conElNombreEsperando();
        sintesis.empiezaSola = false; // el navegador todavía no hace sonar el nombre
        if (donde === 'ya estaba en la voz') {
          sintesis.terminar();
          await pasar(100);
          expect(sintesis.sonando).toBe('Módulo 2, cerrado');
        }
        sintesis.pedidas.length = 0;
        falso.reiniciar();
        await vi.waitFor(() => expect(sintesis.pedidas).toContainEqual(LISTO));
        sintesis.empiezaSola = true;
        sintesis.empezar();
        await terminarTodo(sintesis);
        expect(sintesis.dichas).toEqual([LISTO, 'Módulo 2, cerrado']);
      },
    );

    it('si ya sonaba, se corta y no vuelve', async () => {
      const { falso, sintesis } = await conElNombreEsperando();
      sintesis.terminar();
      await pasar(100);
      expect(sintesis.dichas).toEqual(['Módulo 2, cerrado']);
      falso.reiniciar();
      await pasar(1_000);
      await terminarTodo(sintesis);
      expect(sintesis.dichas).toEqual(['Módulo 2, cerrado', LISTO]);
    });

    it('si en lugar de reiniciarse se desconecta, se olvida', async () => {
      const { falso, sintesis } = await conElNombreEsperando();
      await tardarEnCerrarElPuerto();
      falso.desconectarCable();
      await pasar(100);
      expect(boton(/^Módulo 2/)).toBe(document.activeElement);
      await pasar(1_000);
      await terminarTodo(sintesis);
      expect(sintesis.dichas).toEqual([expect.stringMatching(/^Se desconectó el dispositivo\./)]);
    });

    it('si el foco sale durante el reinicio, no se dice', async () => {
      const { falso, sintesis } = await conElNombreEsperando();
      sintesis.empiezaSola = false;
      falso.reiniciar();
      act(() => boton(PRESENTAR).focus());
      sintesis.empiezaSola = true;
      await pasar(1_000);
      await terminarTodo(sintesis);
      expect(sintesis.dichas).toEqual([LISTO]);
    });

    it('si el foco sale cuando la placa ya se está reconociendo, tampoco se dice', async () => {
      const { falso, sintesis } = await conElNombreEsperando();
      sintesis.empiezaSola = false;
      sintesis.pedidas.length = 0;
      cambiarOpciones(falso, { responderHello: false });
      falso.recibidos.length = 0;
      falso.reiniciar();
      await pasar(100);
      expect(falso.recibidos).toContainEqual(expect.objectContaining({ t: 'hello' })); // conectando
      expect(sintesis.pedidas).not.toContainEqual(LISTO);
      act(() => boton(PRESENTAR).focus());
      cambiarOpciones(falso, { responderHello: true });
      sintesis.empiezaSola = true;
      await pasar(3_000); // el saludo se repite
      await terminarTodo(sintesis);
      expect(sintesis.dichas).toEqual([LISTO]);
    });
  });

  it('428: si la lista desaparece antes de que el nombre suene, no se dice', async () => {
    const { falso, sintesis } = await escribiendoConVoz();
    await tardarEnCerrarElPuerto();
    falso.desconectarCable();
    await pasar(100);
    sintesis.empiezaSola = false; // el navegador todavía no hace sonar el nombre
    act(() => boton(/^Módulo 2/).focus());
    await pasar(100);
    expect(sintesis.sonando).toBe('Módulo 2, cerrado');
    sintesis.empiezaSola = true;
    sintesis.dichas.length = 0;
    await pasar(600);
    expect(screen.queryByRole('button', { name: /^Módulo 2/ })).toBeNull();
    expect(document.activeElement).toBe(boton(NOMBRE_BOTON_RECONECTAR));
    sintesis.terminaSola = true;
    sintesis.terminar();
    await pasar(1_000);
    expect(sintesis.dichas).toEqual([expect.stringMatching(/^Se desconectó el dispositivo\./)]);
  });

  it('428: espera al aviso de que no se abrió ningún puerto', async () => {
    localStorage.setItem('braille.narracion', 'voz');
    const sintesis = instalarSintesis(new SintesisFalsa());
    simularSerial(() =>
      Promise.reject(new DOMException('No port selected by the user.', 'NotFoundError')),
    );
    render(<App />); // con el simulador, la lista sigue en la página
    await pasar(100);
    await userEvent.setup().click(boton(NOMBRE_BOTON_CONECTAR));
    await vi.waitFor(() => expect(sintesis.sonando).toMatch(/^No se abrió ningún puerto: /));
    const aviso = sintesis.sonando;
    await enfocar(/^Módulo 1/);
    expect(sintesis.sonando).toBe(aviso);
    sintesis.terminar();
    await pasar(100);
    expect(sintesis.sonando).toBe('Módulo 1, abierto');
  });

  it.each([
    ['sigue en la lista', /^Módulo 2/, 'Módulo 2, cerrado'],
    ['ya salió de la lista, y no se dice', PRESENTAR, ''],
  ])('428: espera a que se diga que la celda no bajó; el foco %s', async (_, foco, despues) => {
    const { falso, sintesis } = await escribiendoConVoz();
    cambiarOpciones(falso, { responderAck: false });
    tecla('keyDown', 'f');
    tecla('keyUp', 'f');
    await pasar(100);
    await fallar(falso);
    await pasar(500);
    sintesis.terminar();
    await pasar(100);
    const noBajo = 'La celda no confirmó que bajó. Puede seguir escribiendo.';
    expect(sintesis.sonando).toBe(noBajo);
    await enfocar(/^Módulo 1/);
    await enfocar(foco);
    expect(sintesis.sonando).toBe(noBajo);
    sintesis.terminar();
    await pasar(500);
    expect(sintesis.sonando).toBe(despues);
  });

  /** Tras un error, un botón baja la celda para volver a intentar. */
  async function volviendoAIntentar() {
    const todo = await escribiendoConVoz();
    const { falso, sintesis } = todo;
    sintesis.terminaSola = true;
    cambiarOpciones(falso, { responderAck: false });
    await pulsar(falso, 1, 2);
    await cerrarLetra();
    await confirmar(falso);
    await pasar(700);
    sintesis.terminaSola = false;
    await pulsar(falso, 1);
    sintesis.dichas.length = 0;
    return todo;
  }

  it('428: espera a que se diga que la celda no bajó y qué letra escribir', async () => {
    const { falso, sintesis } = await volviendoAIntentar();
    await fallar(falso);
    await pasar(100);
    const noBajo =
      'La celda no confirmó que bajó: Los servos no llegaron a su posición a tiempo. Puede escribir igual. Escriba la a.';
    expect(sintesis.sonando).toBe(noBajo);
    await enfocar(/^Módulo 1/);
    expect(sintesis.sonando).toBe(noBajo);
    sintesis.terminar();
    await pasar(100);
    expect(sintesis.dichas).toEqual([noBajo, 'Módulo 1, abierto']);
  });

  it('429: si la celda bajó, la instrucción de escribir se corta', async () => {
    const { falso, sintesis } = await volviendoAIntentar();
    await confirmar(falso);
    await pasar(100);
    expect(sintesis.sonando).toBe('Escriba la a.');
    await enfocar(/^Módulo 1/);
    expect(sintesis.sonando).toBe('Módulo 1, abierto');
  });

  it.each([
    ['se cerró', vencer, /^Su sesión ya no está abierta\./],
    [
      'no se pudo comprobar',
      async (api: ApiFalsa) => {
        api.responde.GET = () => problema(500);
        fireEvent(window, new PageTransitionEvent('pagehide', { persisted: true }));
        fireEvent(window, new PageTransitionEvent('pageshow', { persisted: true }));
        await pasar(200);
      },
      /^No se pudo comprobar su sesión\./,
    ],
  ])('428: espera al aviso de que la sesión %s', async (_, provocar, texto) => {
    const sintesis = instalarSintesis(new SintesisFalsa());
    sintesis.terminaSola = true;
    const { api } = await escribiendoAna({ modo: 'voz' });
    await pasar(1_000);
    sintesis.terminaSola = false;
    sintesis.dichas.length = 0;
    await provocar(api);
    await pasar(500);
    expect(sintesis.sonando).toMatch(texto);
    const aviso = sintesis.sonando;
    await enfocar(/^Módulo 1/);
    expect(sintesis.sonando).toBe(aviso);
    sintesis.terminar();
    await pasar(3_000);
    expect(sintesis.dichas).toEqual([aviso, 'Módulo 1, abierto']);
  });

  it('429: corta la presentación que ya se oye, y la letra cuenta como presentada', async () => {
    const { usuario, falso, sintesis } = await alEmpezarConVoz();
    sintesis.terminaSola = true;
    await pasar(300);
    sintesis.terminaSola = false;
    cambiarOpciones(falso, { responderAck: false });
    await usuario.click(boton(PRESENTAR));
    await confirmar(falso);
    await pasar(100);
    expect(sintesis.sonando).toMatch(/^Letra 1 de 10\./);
    await enfocar(/^Módulo 1/);
    expect(sintesis.sonando).toBe('Módulo 1, abierto');
    sintesis.terminar();
    await usuario.keyboard('{Enter}');
    await pasar(100);
    expect(sintesis.sonando).toMatch(/Faltan 9 letras por presentar\./);
  });

  it('430: no se escribe en la región ni cambia el texto que se ve', async () => {
    const { usuario, sintesis } = await escribiendoConVoz();
    await usuario.click(boton(/^Módulo 1/));
    await pasar(100);
    const seVe = () => screen.queryAllByText(ENTRADA_AL_1).length;
    expect(seVe()).toBe(1);
    await enfocar(/^Módulo 2/);
    expect(sintesis.sonando).toBe('Módulo 2, cerrado');
    expect(seVe()).toBe(1);
    expect(screen.getByRole('status').textContent).toBe('');
    expect(screen.queryByText('Módulo 2, cerrado')).toBeNull();
  });

  it('430: con el lector de pantalla no se dice nada', async () => {
    const sintesis = instalarSintesis();
    const { anuncios } = await escribiendo();
    await enfocar(/^Módulo 1/);
    await enfocar(/^Módulo 2/);
    await pasar(1_000);
    expect(anuncios).toEqual([]);
    expect(sintesis.pedidas).toEqual([]);
  });
});
