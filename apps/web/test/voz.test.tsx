// RF-18: adaptador de la voz del navegador. Los nombres V son los de los casos aprobados.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { VozDelNavegador, enTrozos } from '../src/narracion/voz';
import { SintesisFalsa, instalarSintesis, voz as vozDe } from './sintesis-falsa';

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

function montar(sintesis = new SintesisFalsa()) {
  instalarSintesis(sintesis);
  const eventos = { alEmpezar: vi.fn(), alTerminar: vi.fn(), alFallar: vi.fn() };
  return { sintesis, eventos, salida: new VozDelNavegador() };
}
const pasar = (ms: number) => vi.advanceTimersByTimeAsync(ms);

describe('RF-18: elegir una voz en español', () => {
  it('prefiere una local y, entre las locales, la de Colombia', async () => {
    const { sintesis, eventos, salida } = montar(
      new SintesisFalsa([
        vozDe('en-US'),
        vozDe('es-CO', false, 'en línea'),
        vozDe('es-ES'),
        vozDe('es_CO', true, 'local'),
      ]),
    );
    salida.decir('Hola.', eventos);
    await pasar(0);
    expect(sintesis.frase?.voice).toMatchObject({ name: 'local' });
  });

  it('sin una local, usa la que haya en español', async () => {
    const { sintesis, eventos, salida } = montar(
      new SintesisFalsa([vozDe('en-US'), vozDe('es-ES', false)]),
    );
    salida.decir('Hola.', eventos);
    await pasar(0);
    expect(sintesis.frase?.voice).toMatchObject({ lang: 'es-ES' });
  });

  it('V1: con voces solo en otros idiomas, no hay voz y nada suena en inglés', async () => {
    const { sintesis, eventos, salida } = montar(new SintesisFalsa([vozDe('en-US')]));
    salida.decir('Hola.', eventos);
    await pasar(2_100);
    expect(eventos.alFallar).toHaveBeenCalledExactlyOnceWith('sin voz');
    expect(sintesis.pedidas).toEqual([]);
  });

  it('V1: un navegador sin síntesis de voz responde enseguida que no hay', async () => {
    vi.stubGlobal('speechSynthesis', undefined);
    await expect(new VozDelNavegador().preparar()).resolves.toBe(false);
  });

  it('mientras llegan las voces, vale solo lo último que se pidió', async () => {
    const { sintesis, eventos, salida } = montar(new SintesisFalsa([]));
    salida.decir('Una.', eventos);
    salida.decir('Dos.', { ...eventos });
    sintesis.llegarVoces([vozDe('es-MX')]);
    await pasar(0);
    expect(sintesis.pedidas).toEqual(['Dos.']);
  });

  it('si la voz en español desaparece entre dos trozos, no sigue con otra', async () => {
    const { sintesis, eventos, salida } = montar();
    salida.decir(`${'Una frase larga de prueba. '.repeat(10)}Fin.`, eventos);
    await pasar(0);
    sintesis.llegarVoces([vozDe('en-US')]);
    sintesis.terminar();
    await pasar(0);
    expect(sintesis.pedidas).toHaveLength(1);
    expect(eventos.alFallar).toHaveBeenCalledExactlyOnceWith('sin voz');
  });

  it('V2: espera las voces que llegan a los 1,9 s', async () => {
    const { sintesis, salida } = montar(new SintesisFalsa([]));
    const lista = salida.preparar();
    await pasar(1_900);
    sintesis.llegarVoces([vozDe('es-MX')]);
    await expect(lista).resolves.toBe(true);
  });

  it('V2: a los 2,1 s sin voces, no hay', async () => {
    const { salida } = montar(new SintesisFalsa([]));
    const alSaber = vi.fn();
    void salida.preparar().then(alSaber);
    await pasar(1_900);
    expect(alSaber).not.toHaveBeenCalled();
    await pasar(200);
    expect(alSaber).toHaveBeenCalledExactlyOnceWith(false);
  });
});

describe('RF-18: la voz no deja la práctica muda ni bloqueada', () => {
  it('V4: avisa la falla si el navegador da un error', async () => {
    const { sintesis, eventos, salida } = montar();
    salida.decir('Hola.', eventos);
    await pasar(0);
    sintesis.fallar();
    expect(eventos.alFallar).toHaveBeenCalledExactlyOnceWith('falla');
    expect(eventos.alTerminar).not.toHaveBeenCalled();
  });

  it('V4: también si pasan 5 s sin empezar', async () => {
    const { sintesis, eventos, salida } = montar();
    sintesis.empiezaSola = false;
    salida.decir('Hola.', eventos);
    await pasar(4_900);
    expect(eventos.alFallar).not.toHaveBeenCalled();
    await pasar(200);
    expect(eventos.alFallar).toHaveBeenCalledExactlyOnceWith('falla');
  });

  it('V5: si el navegador nunca avisa que terminó, se da por terminada', async () => {
    const { sintesis, eventos, salida } = montar();
    salida.decir('Escriba la be.', eventos);
    await pasar(2_000);
    expect(eventos.alTerminar).not.toHaveBeenCalled();
    await pasar(10_000);
    expect(eventos.alTerminar).toHaveBeenCalledOnce();
    expect(sintesis.sonando).toBe('');
  });

  it('si avisa que terminó sin haber avisado que empezó, cuenta como que sonó', async () => {
    const { sintesis, eventos, salida } = montar();
    sintesis.empiezaSola = false;
    salida.decir('Hola.', eventos);
    await pasar(0);
    sintesis.terminar();
    expect(eventos.alEmpezar).toHaveBeenCalledOnce();
    expect(eventos.alTerminar).toHaveBeenCalledOnce();
    await pasar(20_000);
    expect(eventos.alFallar).not.toHaveBeenCalled();
  });

  it('callar corta de inmediato, y el corte no se toma como falla ni como final', async () => {
    const { sintesis, eventos, salida } = montar();
    salida.decir('Hola.', eventos);
    await pasar(0);
    salida.callar();
    expect(sintesis.sonando).toBe('');
    await pasar(60_000);
    expect(eventos.alFallar).not.toHaveBeenCalled();
    expect(eventos.alTerminar).not.toHaveBeenCalled();
  });

  it('decir otra cosa corta lo anterior y solo da eventos de lo nuevo', async () => {
    const { sintesis, eventos, salida } = montar();
    salida.decir('Una.', eventos);
    await pasar(0);
    const nuevos = { alEmpezar: vi.fn(), alTerminar: vi.fn(), alFallar: vi.fn() };
    salida.decir('Dos.', nuevos);
    await pasar(100);
    expect(sintesis.sonando).toBe('Dos.');
    sintesis.terminar();
    expect(nuevos.alTerminar).toHaveBeenCalledOnce();
    expect(eventos.alTerminar).not.toHaveBeenCalled();
    expect(eventos.alFallar).not.toHaveBeenCalled();
  });
});

describe('RF-18: el navegador al cortar una frase', () => {
  it('si pierde lo que se le pide apenas se corta, igual suena lo nuevo', async () => {
    const { sintesis, eventos, salida } = montar();
    sintesis.pierdeTrasCancelar = true;
    salida.decir('Una.', eventos);
    await pasar(0);
    salida.decir('Dos.', eventos);
    await pasar(100);
    expect(sintesis.sonando).toBe('Dos.');
  });

  it('lo que se corta antes de mandarlo a decir no suena', async () => {
    const { sintesis, eventos, salida } = montar();
    salida.decir('Una.', eventos);
    await pasar(0);
    salida.decir('Dos.', eventos);
    salida.callar();
    await pasar(1_000);
    expect(sintesis.pedidas).toEqual(['Una.']);
  });

  it('V5: si avisa el corte en el acto, no se toma como falla', async () => {
    const { sintesis, eventos, salida } = montar();
    sintesis.cancelaEnElActo = true;
    salida.decir('Escriba la be.', eventos);
    await pasar(12_000);
    expect(eventos.alTerminar).toHaveBeenCalledOnce();
    expect(eventos.alFallar).not.toHaveBeenCalled();
  });
});

describe('RF-18: el navegador exige una tecla o un clic', () => {
  it.each(['responde «not-allowed»', 'dice que no hubo interacción'])(
    'E6: si %s, el mensaje espera y suena una vez tras la primera',
    async (forma) => {
      const { sintesis, eventos, salida } = montar();
      if (forma.startsWith('responde')) sintesis.bloqueada = true;
      else vi.stubGlobal('navigator', { userActivation: { hasBeenActive: false } });
      salida.decir('Hola.', eventos);
      await pasar(20_000);
      expect(sintesis.dichas).toEqual([]);
      expect(eventos.alFallar).not.toHaveBeenCalled();

      sintesis.bloqueada = false;
      vi.stubGlobal('navigator', { userActivation: { hasBeenActive: true } });
      window.dispatchEvent(new KeyboardEvent('keyup', { key: 'Tab' }));
      await pasar(10);
      expect(sintesis.dichas).toEqual(['Hola.']);
      sintesis.terminar();
      window.dispatchEvent(new MouseEvent('click'));
      await pasar(10);
      expect(sintesis.dichas).toEqual(['Hola.']);
    },
  );

  it('si después de esa interacción el navegador la sigue negando, es una falla', async () => {
    const { sintesis, eventos, salida } = montar();
    sintesis.bloqueada = true;
    salida.decir('Hola.', eventos);
    await pasar(0);
    expect(eventos.alFallar).not.toHaveBeenCalled();
    window.dispatchEvent(new MouseEvent('click'));
    await pasar(10);
    expect(eventos.alFallar).toHaveBeenCalledExactlyOnceWith('falla');
  });

  it('si mientras espera se pide otra cosa, suena solo lo último', async () => {
    const { sintesis, eventos, salida } = montar();
    sintesis.bloqueada = true;
    salida.decir('Una.', eventos);
    await pasar(0);
    salida.decir('Dos.', eventos);
    await pasar(0);
    sintesis.bloqueada = false;
    window.dispatchEvent(new MouseEvent('click'));
    await pasar(10);
    expect(sintesis.dichas).toEqual(['Dos.']);
  });

  it('E7: si esa interacción calla el mensaje, no suena', async () => {
    const { sintesis, eventos, salida } = montar();
    sintesis.bloqueada = true;
    salida.decir('Hola.', eventos);
    await pasar(0);
    sintesis.bloqueada = false;
    window.dispatchEvent(new MouseEvent('click'));
    salida.callar();
    await pasar(100);
    expect(sintesis.dichas).toEqual([]);
  });
});

describe('RF-18: textos largos', () => {
  const FRASE = 'Conecte el cable USB al computador y active el botón que dice conectar.';
  it('V6: salen en trozos de frases completas de hasta 160 caracteres, sin perder ni repetir', () => {
    const texto = Array.from({ length: 5 }, (_, i) => `${i + 1}. ${FRASE}`).join(' ');
    const trozos = enTrozos(texto);
    expect(trozos.length).toBeGreaterThan(1);
    for (const t of trozos) {
      expect(t.length).toBeLessThanOrEqual(160);
      expect(t).toMatch(/\.$/);
    }
    expect(trozos.join(' ')).toBe(texto);
  });

  it('V6: una frase de más de 160 caracteres se parte entre palabras', () => {
    const texto = `${'palabra '.repeat(50).trim()}.`;
    const trozos = enTrozos(texto);
    expect(Math.max(...trozos.map((t) => t.length))).toBeLessThanOrEqual(160);
    expect(trozos.join(' ')).toBe(texto);
  });

  it('un texto corto sale entero', () => {
    expect(enTrozos('Letra 1 de 10. Toque la celda. Esta es la a.')).toEqual([
      'Letra 1 de 10. Toque la celda. Esta es la a.',
    ]);
  });

  it('V6: empieza y termina una sola vez, y cada trozo espera al anterior', async () => {
    const { sintesis, eventos, salida } = montar();
    const texto = `${FRASE} ${FRASE} ${FRASE}`;
    salida.decir(texto, eventos);
    await pasar(0);
    expect(sintesis.pedidas).toHaveLength(1);
    sintesis.terminar();
    await pasar(0);
    expect(eventos.alTerminar).not.toHaveBeenCalled();
    sintesis.terminar();
    expect(eventos.alEmpezar).toHaveBeenCalledOnce();
    expect(eventos.alTerminar).toHaveBeenCalledOnce();
    expect(sintesis.dichas.join(' ')).toBe(texto);
  });
});
