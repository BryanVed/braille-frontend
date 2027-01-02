// RF-18: qué mensaje suena, cuál espera y cuál se descarta. Los nombres P y C son los de los casos
// aprobados. Orden de urgencia: conexión, resultado, consigna.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { puntosAMascara as m } from '@braille/core';
import { Narrador, type Escrito, type OpcionesMensaje } from '../src/narracion/narrador';
import type { ModoNarracion } from '../src/narracion/preferencia';
import type { EventosDeVoz } from '../src/narracion/voz';

const RESULTADO = { prioridad: 'resultado' } as const;
const CONEXION = { prioridad: 'conexion' } as const;

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

function montar(modo: ModoNarracion | null) {
  const dichas: string[] = [];
  const region: string[] = [];
  let eventos: EventosDeVoz | null = null;
  const voz = {
    preparar: () => Promise.resolve(true),
    decir: (texto: string, e: EventosDeVoz) => {
      dichas.push(texto);
      eventos = e;
    },
    callar: vi.fn(() => {
      eventos = null;
    }),
  };
  let escrito: Escrito = { region: '', texto: '' };
  const narrador = new Narrador(
    voz,
    (nuevo) => {
      if (nuevo.region !== '' && nuevo.region !== escrito.region) region.push(nuevo.region);
      escrito = nuevo;
    },
    modo,
  );
  return {
    narrador,
    voz,
    dichas,
    region,
    escrito: () => escrito,
    empezar: () => eventos!.alEmpezar(),
    terminar: () => {
      const e = eventos!;
      eventos = null;
      e.alTerminar();
    },
    fallar: (motivo: 'falla' | 'sin voz' = 'falla') => {
      const e = eventos!;
      eventos = null;
      e.alFallar(motivo);
    },
    callada: () => eventos === null,
  };
}

describe('RF-18: prioridad con la voz del sitio', () => {
  it('P1: lo que se pide durante un resultado espera a que termine', () => {
    const { narrador, dichas, terminar } = montar('voz');
    narrador.narrar('Correcto: la a.', RESULTADO);
    narrador.narrar('Escriba la be.');
    expect(dichas).toEqual(['Correcto: la a.']);
    terminar();
    expect(dichas).toEqual(['Correcto: la a.', 'Escriba la be.']);
  });

  it('P2: un resultado corta una consigna, que no vuelve', () => {
    const { narrador, dichas, terminar, voz } = montar('voz');
    narrador.narrar('Escriba la a.');
    narrador.narrar('Correcto: la a.', RESULTADO);
    expect(voz.callar).toHaveBeenCalled();
    terminar();
    expect(dichas).toEqual(['Escriba la a.', 'Correcto: la a.']);
  });

  it('P3: de dos consignas en espera suena solo la última', () => {
    const { narrador, dichas, terminar } = montar('voz');
    const alResolver = vi.fn();
    narrador.narrar('Correcto.', RESULTADO);
    narrador.narrar('Una.', { alResolver });
    narrador.narrar('Dos.');
    expect(alResolver).toHaveBeenCalledExactlyOnceWith(false);
    terminar();
    terminar();
    expect(dichas).toEqual(['Correcto.', 'Dos.']);
  });

  it('una consigna nueva reemplaza a la que suena', () => {
    const { narrador, dichas, terminar } = montar('voz');
    narrador.narrar('Una.');
    narrador.narrar('Dos.');
    terminar();
    expect(dichas).toEqual(['Una.', 'Dos.']);
  });

  it('un resultado nuevo descarta la consigna que esperaba: respondía a lo anterior', () => {
    const { narrador, dichas, terminar } = montar('voz');
    narrador.narrar('Correcto: la a.', RESULTADO);
    narrador.narrar('Escriba la be.');
    narrador.narrar('Correcto: la be.', RESULTADO);
    terminar();
    expect(dichas).toEqual(['Correcto: la a.', 'Correcto: la be.']);
  });

  it('C1: una desconexión descarta lo que suena y lo que espera', () => {
    const { narrador, dichas, terminar } = montar('voz');
    narrador.narrar('Correcto.', RESULTADO);
    narrador.narrar('Escriba la be.');
    narrador.narrar('Se desconectó.', CONEXION);
    terminar();
    expect(dichas).toEqual(['Correcto.', 'Se desconectó.']);
  });
});

describe('RF-18: la conexión es lo más urgente', () => {
  it('una consigna no reemplaza a un resultado que espera: sale después de él', () => {
    const { narrador, dichas, empezar, terminar } = montar('voz');
    narrador.narrar('Se desconectó.', CONEXION);
    empezar();
    narrador.narrar('Correcto.', RESULTADO);
    narrador.narrar('Letra 1.');
    narrador.narrar('Escriba la be.');
    terminar();
    terminar();
    expect(dichas).toEqual(['Se desconectó.', 'Correcto.', 'Escriba la be.']);
  });

  it('un resultado que llega durante el aviso espera a que termine', () => {
    const { narrador, dichas, terminar } = montar('voz');
    narrador.narrar('Se desconectó.', CONEXION);
    narrador.narrar('Correcto.', RESULTADO);
    expect(dichas).toEqual(['Se desconectó.']);
    terminar();
    expect(dichas).toEqual(['Se desconectó.', 'Correcto.']);
  });
});

describe('RF-18: con la voz del sitio la letra cuenta cuando empieza a sonar', () => {
  it('avisa una sola vez, al empezar, y no antes', () => {
    const { narrador, empezar, terminar } = montar('voz');
    const alResolver = vi.fn();
    narrador.narrar('Letra.', { alResolver });
    expect(alResolver).not.toHaveBeenCalled();
    empezar();
    expect(alResolver).toHaveBeenCalledExactlyOnceWith(true);
    terminar();
    narrador.callar();
    expect(alResolver).toHaveBeenCalledOnce();
  });

  it('si la cortan después de empezar, sigue contando', () => {
    const { narrador, empezar } = montar('voz');
    const alResolver = vi.fn();
    narrador.narrar('Letra.', { alResolver });
    empezar();
    narrador.narrar('Otra.');
    expect(alResolver).toHaveBeenCalledExactlyOnceWith(true);
  });

  it.each(['otro mensaje', 'una falla', 'callar', 'un cambio de modo'])(
    'si lo impide %s, no sonó',
    (causa) => {
      const { narrador, fallar } = montar('voz');
      const alResolver = vi.fn();
      narrador.narrar('Letra.', { alResolver });
      if (causa === 'otro mensaje') narrador.narrar('Otra.');
      else if (causa === 'una falla') fallar();
      else if (causa === 'callar') narrador.callar();
      else narrador.cambiarModo('lector');
      expect(alResolver).toHaveBeenCalledExactlyOnceWith(false);
    },
  );
});

describe('RF-18: saber si la voz está diciendo una letra presentada', () => {
  const LETRA = { esPresentacion: true };

  it.each(['terminar', 'otro mensaje', 'una falla', 'callar', 'un cambio de modo'])(
    'lo está hasta %s',
    (causa) => {
      const { narrador, empezar, terminar, fallar } = montar('voz');
      narrador.narrar('Letra.', LETRA);
      empezar();
      expect(narrador.diciendoPresentacion).toBe(true);
      if (causa === 'terminar') terminar();
      else if (causa === 'otro mensaje') narrador.narrar('Otra.');
      else if (causa === 'una falla') fallar();
      else if (causa === 'callar') narrador.callar();
      else narrador.cambiarModo('lector');
      expect(narrador.diciendoPresentacion).toBe(false);
    },
  );

  it('con el lector de pantalla nunca: no se sabe cuándo termina', () => {
    const { narrador } = montar('lector');
    narrador.narrar('Letra.', LETRA);
    expect(narrador.diciendoPresentacion).toBe(false);
  });
});

describe('RF-04: la invitación a tocar vale solo con la celda quieta', () => {
  it('P4: se calla de inmediato y se quita de la pantalla', () => {
    const { narrador, callada, empezar, escrito } = montar('voz');
    narrador.narrar('Toque la celda.', { sobreLaCelda: true });
    empezar();
    narrador.retirarInvitacion();
    expect(callada()).toBe(true);
    expect(escrito()).toEqual({ region: '', texto: '' });
  });

  it('si esperaba, no suena después', () => {
    const { narrador, dichas, terminar } = montar('voz');
    narrador.narrar('Correcto.', RESULTADO);
    narrador.narrar('Toque la celda.', { sobreLaCelda: true });
    narrador.retirarInvitacion();
    terminar();
    expect(dichas).toEqual(['Correcto.']);
  });

  it('no calla un resultado ni una consigna', () => {
    const { narrador, callada } = montar('voz');
    narrador.narrar('Correcto.', RESULTADO);
    narrador.retirarInvitacion();
    expect(callada()).toBe(false);
  });

  it('si ya terminó de sonar, se quita el texto', () => {
    const { narrador, terminar, escrito } = montar('voz');
    narrador.narrar('Toque la celda.', { sobreLaCelda: true });
    terminar();
    expect(escrito().texto).toBe('Toque la celda.');
    narrador.retirarInvitacion();
    expect(escrito().texto).toBe('');
  });
});

describe('RF-18: una consigna deja de valer si cambia la letra que se dicta', () => {
  const CONSIGNA = { sobreElObjetivo: true };

  it('si esperaba a que terminara el resultado, no suena', () => {
    const { narrador, dichas, terminar } = montar('voz');
    narrador.narrar('Correcto: la a.', RESULTADO);
    narrador.narrar('Escriba la be.', CONSIGNA);
    narrador.retirarConsigna();
    terminar();
    expect(dichas).toEqual(['Correcto: la a.']);
  });

  it('si estaba sonando, se calla y se quita el texto', () => {
    const { narrador, empezar, callada, escrito } = montar('voz');
    narrador.narrar('Escriba la be.', CONSIGNA);
    empezar();
    narrador.retirarConsigna();
    expect(callada()).toBe(true);
    expect(escrito().texto).toBe('');
  });

  it('no calla una letra que se está presentando ni un resultado', () => {
    const { narrador, dichas, callada, terminar } = montar('voz');
    narrador.narrar('Correcto.', RESULTADO);
    narrador.narrar('Toque la celda.', { sobreLaCelda: true });
    narrador.retirarConsigna();
    expect(callada()).toBe(false);
    terminar();
    narrador.retirarConsigna();
    expect(callada()).toBe(false);
    expect(dichas).toEqual(['Correcto.', 'Toque la celda.']);
  });
});

describe('RF-18: una sola salida por mensaje', () => {
  it('C5: con la voz, el texto se ve pero no llega a la región', () => {
    const { narrador, dichas, region, escrito } = montar('voz');
    narrador.narrar('Escriba la a.');
    vi.advanceTimersByTime(1_000);
    expect(dichas).toEqual(['Escriba la a.']);
    expect(escrito().texto).toBe('Escriba la a.');
    expect(region).toEqual([]);
  });

  it.each(['lector', null] as const)('C5: con el modo %s, solo la región', (modo) => {
    const { narrador, dichas, region, escrito } = montar(modo);
    narrador.narrar('Escriba la a.');
    vi.advanceTimersByTime(100);
    expect(region).toEqual(['Escriba la a.']);
    expect(escrito().texto).toBe('');
    expect(dichas).toEqual([]);
  });

  it('P5: al pasar al lector, la voz se calla y lo pendiente se descarta', () => {
    const { narrador, dichas, region, callada, escrito } = montar('voz');
    narrador.narrar('Correcto.', RESULTADO);
    narrador.narrar('Escriba la be.');
    narrador.cambiarModo('lector');
    expect(callada()).toBe(true);
    expect(escrito().texto).toBe('');
    narrador.narrar('Listo.', RESULTADO);
    vi.advanceTimersByTime(5_000);
    expect(region).toEqual(['Listo.']);
    expect(dichas).toEqual(['Correcto.']);
  });

  it('P6: al pasar a la voz, el anuncio pendiente no llega y la región se vacía', () => {
    const { narrador, dichas, region, escrito } = montar('lector');
    narrador.narrar('Primero.');
    vi.advanceTimersByTime(100);
    narrador.narrar('Pendiente.');
    narrador.cambiarModo('voz');
    narrador.narrar('Activa.', RESULTADO);
    vi.advanceTimersByTime(5_000);
    expect(region).toEqual(['Primero.']);
    expect(escrito().region).toBe('');
    expect(dichas).toEqual(['Activa.']);
  });
});

describe('RF-18: al cambiar de modo no queda nada del anterior', () => {
  it('lo que ya decía la región se borra', () => {
    const { narrador, escrito } = montar('lector');
    narrador.narrar('Escriba la a.');
    vi.advanceTimersByTime(100);
    expect(escrito().region).toBe('Escriba la a.');
    narrador.cambiarModo('voz');
    expect(escrito().region).toBe('');
  });

  it('el aviso de falla que no había llegado a la región no llega', () => {
    const { narrador, region, fallar } = montar('voz');
    narrador.narrar('Una.');
    fallar();
    narrador.cambiarModo('lector');
    vi.advanceTimersByTime(1_000);
    expect(region).toEqual([]);
  });

  it('elegir la voz otra vez y que vuelva a fallar se avisa de nuevo', () => {
    const { narrador, region, fallar } = montar('voz');
    narrador.narrar('Una.');
    fallar();
    vi.advanceTimersByTime(100);
    narrador.cambiarModo('voz');
    narrador.narrar('Activa.', RESULTADO);
    fallar();
    vi.advanceTimersByTime(100);
    expect(region).toHaveLength(2);
  });
});

describe('RF-18: prioridad con el lector de pantalla', () => {
  it('P7: lo que llega antes que la confirmación a la región sale después de ella', () => {
    const { narrador, region } = montar('lector');
    narrador.narrar('Listo.', RESULTADO);
    narrador.narrar('Letra 1.');
    vi.advanceTimersByTime(100);
    expect(region).toEqual(['Listo.']);
    vi.advanceTimersByTime(1_000);
    expect(region).toEqual(['Listo.', 'Letra 1.']);
  });

  it('con el resultado ya en la región, una consigna sale enseguida', () => {
    const { narrador, region } = montar('lector');
    narrador.narrar('Correcto.', RESULTADO);
    vi.advanceTimersByTime(100);
    narrador.narrar('Escriba la be.');
    vi.advanceTimersByTime(100);
    expect(region).toEqual(['Correcto.', 'Escriba la be.']);
  });

  it('un mensaje idéntico se vuelve a anunciar: la región se vacía antes', () => {
    const { narrador, region } = montar('lector');
    narrador.narrar('Escriba la a.');
    vi.advanceTimersByTime(100);
    narrador.narrar('Escriba la a.');
    vi.advanceTimersByTime(100);
    expect(region).toEqual(['Escriba la a.', 'Escriba la a.']);
  });
});

describe('RF-18: la voz falla', () => {
  const FALLO = /^La voz del sitio no funcionó\./;

  it('V4: el mensaje queda escrito y la falla se avisa una vez por la región', () => {
    const { narrador, region, escrito, fallar } = montar('voz');
    narrador.narrar('Escriba la a.');
    fallar();
    vi.advanceTimersByTime(100);
    expect(escrito().texto).toBe('Escriba la a.');
    narrador.narrar('Escriba la be.');
    fallar();
    vi.advanceTimersByTime(100);
    expect(region).toHaveLength(1);
    expect(region[0]).toMatch(FALLO);
  });

  it('si no llegó a sonar, queda escrito lo que sigue siendo cierto', () => {
    const { narrador, escrito, fallar, empezar } = montar('voz');
    const mensaje = ['Letra 10. Se abrió la escritura.', { siNoSuena: 'Letra 10.' }] as const;
    narrador.narrar(...mensaje);
    fallar();
    expect(escrito().texto).toBe('Letra 10.');
    narrador.narrar(...mensaje);
    empezar();
    fallar();
    expect(escrito().texto).toBe('Letra 10. Se abrió la escritura.');
  });

  it('V4: lo que esperaba también se intenta', () => {
    const { narrador, dichas, fallar } = montar('voz');
    narrador.narrar('Correcto.', RESULTADO);
    narrador.narrar('Escriba la be.');
    fallar();
    expect(dichas).toEqual(['Correcto.', 'Escriba la be.']);
  });

  it.each(['alPublicar', 'alResolver'] as const)(
    'lo que se narra desde `%s` al fallar la voz ocupa su lugar: una consigna lo espera',
    (aviso) => {
      const { narrador, dichas, fallar, empezar, terminar } = montar('voz');
      narrador.narrar('Una.', { [aviso]: () => narrador.narrar('Correcto.', RESULTADO) });
      narrador.narrar('La sesión va a vencer.', { prioridad: 'aviso' });
      fallar();
      empezar();
      narrador.narrar('Escriba la be.');
      expect(dichas).toEqual(['Una.', 'Correcto.']);
      terminar();
      expect(dichas).toEqual(['Una.', 'Correcto.', 'Escriba la be.']);
    },
  );

  it('lo menos urgente que se narra al fallar la voz sale una vez, después de lo que esperaba', () => {
    const { narrador, dichas, fallar, terminar } = montar('voz');
    const aviso = { prioridad: 'aviso' } as const;
    narrador.narrar('Correcto.', {
      ...RESULTADO,
      alPublicar: () => narrador.narrar('La sesión va a vencer.', aviso),
    });
    narrador.narrar('Escriba la be.');
    fallar();
    terminar();
    terminar();
    expect(dichas).toEqual(['Correcto.', 'Escriba la be.', 'La sesión va a vencer.']);
  });

  it('si vuelve a sonar, el aviso se quita; una falla posterior se avisa de nuevo', () => {
    const { narrador, region, escrito, fallar, empezar } = montar('voz');
    narrador.narrar('Una.');
    fallar();
    vi.advanceTimersByTime(100);
    narrador.narrar('Dos.');
    empezar();
    expect(escrito().region).toBe('');
    narrador.narrar('Tres.');
    fallar();
    vi.advanceTimersByTime(100);
    expect(region).toHaveLength(2);
  });

  it('V3: si no hay voz en español, lo dice una vez', () => {
    const { narrador, region, fallar } = montar('voz');
    for (const texto of ['Una.', 'Dos.']) {
      narrador.narrar(texto);
      fallar('sin voz');
      vi.advanceTimersByTime(100);
    }
    expect(region).toHaveLength(1);
    expect(region[0]).toMatch(/^Este navegador no tiene una voz en español\./);
  });
});

describe('RF-36: el resultado espera a su tono dentro del narrador (P17)', () => {
  const CON_TONO = { ...RESULTADO, esperaMs: 250 };

  it('115: con la voz sale 250 ms después, y no antes', () => {
    const { narrador, dichas } = montar('voz');
    const alResolver = vi.fn();
    narrador.narrar('Correcto.', { ...CON_TONO, alResolver });
    vi.advanceTimersByTime(249);
    expect(dichas).toEqual([]);
    expect(alResolver).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(dichas).toEqual(['Correcto.']);
  });

  it('115: con el lector, la región se vacía de una vez y el texto llega a los 250 ms', () => {
    const { narrador, region, escrito } = montar('lector');
    const alResolver = vi.fn();
    narrador.narrar('Escriba la a.');
    vi.advanceTimersByTime(100);
    narrador.narrar('Correcto.', { ...CON_TONO, alResolver });
    expect(escrito().region).toBe('');
    vi.advanceTimersByTime(249);
    expect(region).toEqual(['Escriba la a.']);
    expect(alResolver).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(region).toEqual(['Escriba la a.', 'Correcto.']);
    expect(alResolver).toHaveBeenCalledExactlyOnceWith(true);
  });

  it('115: lo que sonaba se calla cuando suena el tono, no cuando sale el texto', () => {
    const { narrador, callada, empezar } = montar('voz');
    narrador.narrar('Escriba la a.');
    empezar();
    narrador.narrar('Correcto.', CON_TONO);
    expect(callada()).toBe(true);
  });

  it.each(['voz', 'lector'] as const)(
    '159: con el modo %s, lo menos urgente que llega durante la espera sale después',
    (modo) => {
      const { narrador, dichas, region, terminar } = montar(modo);
      const alInvitar = vi.fn();
      narrador.narrar('Escribió la be.', CON_TONO);
      vi.advanceTimersByTime(100);
      narrador.narrar('Toque la celda.', { sobreLaCelda: true, alResolver: alInvitar });
      narrador.narrar('La celda no bajó.', { prioridad: 'aviso' });
      vi.advanceTimersByTime(150);
      const sonaron = modo === 'voz' ? dichas : region;
      expect(sonaron).toEqual(['Escribió la be.']);
      expect(alInvitar).not.toHaveBeenCalled();
      if (modo === 'voz') terminar();
      else vi.advanceTimersByTime(600);
      expect(sonaron).toEqual(['Escribió la be.', 'Toque la celda.']);
    },
  );

  it.each(['callar', 'un aviso de conexión', 'otro resultado', 'un cambio de modo'])(
    '161 y 164: %s cancela la espera, y el resultado no sale después',
    (causa) => {
      for (const modo of ['voz', 'lector'] as const) {
        const { narrador, dichas, region } = montar(modo);
        const alResolver = vi.fn();
        narrador.narrar('Correcto.', { ...CON_TONO, alResolver });
        vi.advanceTimersByTime(200);
        if (causa === 'callar') narrador.callar();
        else if (causa === 'un aviso de conexión') narrador.narrar('Se desconectó.', CONEXION);
        else if (causa === 'otro resultado') narrador.narrar('Otro.', CON_TONO);
        else narrador.cambiarModo(modo === 'voz' ? 'lector' : 'voz');
        expect(alResolver).toHaveBeenCalledExactlyOnceWith(false);
        vi.advanceTimersByTime(2_000);
        expect([...dichas, ...region]).not.toContain('Correcto.');
      }
    },
  );

  it('162: elegir otra letra no lo descarta, y lo que se pide después sale después', () => {
    const { narrador, dichas, terminar } = montar('voz');
    narrador.narrar('Correcto: la a.', CON_TONO);
    vi.advanceTimersByTime(100);
    narrador.retirarConsigna();
    narrador.retirarInvitacion();
    narrador.narrar('Escriba la ce.', { sobreElObjetivo: true });
    vi.advanceTimersByTime(150);
    terminar();
    expect(dichas).toEqual(['Correcto: la a.', 'Escriba la ce.']);
  });

  it('si tuvo que esperar a un mensaje más urgente, el tono ya pasó: sale enseguida', () => {
    const { narrador, dichas, terminar } = montar('voz');
    narrador.narrar('Se desconectó.', CONEXION);
    narrador.narrar('Correcto.', CON_TONO);
    vi.advanceTimersByTime(1_000);
    terminar();
    expect(dichas).toEqual(['Se desconectó.', 'Correcto.']);
  });

  it('una invitación a tocar que se retira durante la espera se borra de la pantalla', () => {
    const { narrador, terminar, escrito } = montar('voz');
    narrador.narrar('Toque la celda.', { sobreLaCelda: true });
    terminar();
    narrador.narrar('Correcto.', CON_TONO);
    narrador.retirarInvitacion();
    expect(escrito().texto).toBe('');
    vi.advanceTimersByTime(250);
    expect(escrito().texto).toBe('Correcto.');
  });
});

/** Se pulsaron estos puntos; `repetidos`: los que ya estaban marcados. */
const marcar = (narrador: Narrador, nuevos: number[], repetidos: number[] = []) =>
  narrador.decirPuntos({ nuevos: m(nuevos), repetidos: m(repetidos) });

describe('RF-50: el número de cada punto, con la voz del sitio', () => {
  it('93 y 94: se dice enseguida; varios a la vez, en una frase y de menor a mayor', () => {
    const { narrador, dichas, terminar } = montar('voz');
    marcar(narrador, [1]);
    expect(dichas).toEqual(['Uno']);
    terminar();
    marcar(narrador, [5, 4]);
    expect(dichas).toEqual(['Uno', 'Cuatro y cinco']);
  });

  it('sin ningún punto no dice nada', () => {
    const { narrador, dichas } = montar('voz');
    marcar(narrador, []);
    expect(dichas).toEqual([]);
  });

  it('96: el que suena termina y los demás se juntan, en el orden en que se marcaron', () => {
    const { narrador, dichas, terminar } = montar('voz');
    marcar(narrador, [1]);
    marcar(narrador, [5]);
    marcar(narrador, [4]);
    expect(dichas).toEqual(['Uno']);
    terminar();
    expect(dichas).toEqual(['Uno', 'Cinco y cuatro']);
    terminar();
    expect(dichas).toHaveLength(2);
  });

  it('98: un punto repetido muchas veces se dice una vez, y otra al terminar', () => {
    const { narrador, dichas, terminar } = montar('voz');
    marcar(narrador, [], [4]);
    marcar(narrador, [], [4]);
    marcar(narrador, [], [4]);
    terminar();
    terminar();
    expect(dichas).toEqual(['El cuatro ya está marcado', 'El cuatro ya está marcado']);
  });

  it('99 y 100: primero los nuevos; si se repite uno pendiente, solo que ya está marcado', () => {
    const { narrador, dichas, terminar } = montar('voz');
    marcar(narrador, [1]);
    marcar(narrador, [4]);
    marcar(narrador, [], [4]);
    marcar(narrador, [5]);
    terminar();
    expect(dichas).toEqual(['Uno', 'Cinco. El cuatro ya está marcado']);
  });

  it('100: si se repite cuando su frase todavía no empieza a sonar, solo que ya está marcado', () => {
    const { narrador, dichas, empezar, terminar } = montar('voz');
    marcar(narrador, [1, 4]);
    marcar(narrador, [], [4]); // la voz tarda en empezar: se pide otra vez
    marcar(narrador, [], [4]); // otra pulsación: espera a que termine esta frase
    expect(dichas).toEqual(['Uno y cuatro', 'Uno. El cuatro ya está marcado']);
    empezar();
    marcar(narrador, [5]);
    marcar(narrador, [], [5]);
    terminar();
    expect(dichas.slice(2)).toEqual(['El cuatro y el cinco ya están marcados']);
  });

  it('97 y 100: si ya empezó a sonar, el repetido se dice después', () => {
    const { narrador, dichas, empezar, terminar } = montar('voz');
    marcar(narrador, [4]);
    empezar();
    marcar(narrador, [], [4]);
    expect(dichas).toEqual(['Cuatro']);
    terminar();
    expect(dichas).toEqual(['Cuatro', 'El cuatro ya está marcado']);
  });

  it('97 y 99: aunque esperen más de 2 s, los repetidos se siguen diciendo como repetidos', () => {
    const { narrador, dichas, terminar } = montar('voz');
    narrador.narrar('Mensaje.');
    marcar(narrador, [], [4]);
    vi.advanceTimersByTime(2_500);
    terminar();
    expect(dichas.at(-1)).toBe('El cuatro ya está marcado');
    terminar();
    narrador.narrar('Mensaje.');
    marcar(narrador, [1, 5], [4]);
    vi.advanceTimersByTime(2_500);
    terminar();
    expect(dichas.at(-1)).toBe('Puntos marcados: uno y cinco. El cuatro ya está marcado');
  });

  it.each(['conexion', 'resultado', 'consigna', 'aviso'] as const)(
    '123, 124 y 127: no corta un mensaje de prioridad %s; sale después',
    (prioridad) => {
      const { narrador, dichas, terminar } = montar('voz');
      narrador.narrar('Mensaje.', { prioridad });
      marcar(narrador, [1]);
      marcar(narrador, [2]);
      expect(dichas).toEqual(['Mensaje.']);
      terminar();
      expect(dichas).toEqual(['Mensaje.', 'Uno y dos']);
    },
  );

  it.each([
    [2_000, 'Uno y cuatro'],
    [2_001, 'Puntos marcados: uno y cuatro'],
  ])('123: tras esperar %i ms se dice «%s»', (ms, texto) => {
    const { narrador, dichas, terminar } = montar('voz');
    narrador.narrar('Mensaje.');
    marcar(narrador, [1]);
    vi.advanceTimersByTime(100);
    marcar(narrador, [4]);
    vi.advanceTimersByTime(ms - 100); // cuenta desde el primero
    terminar();
    expect(dichas.at(-1)).toBe(texto);
  });

  it('123: el número no reemplaza el texto que se ve, y sigue sin salir por la región', () => {
    const { narrador, dichas, region, escrito, terminar } = montar('voz');
    narrador.narrar('Escriba la a.');
    terminar();
    marcar(narrador, [1]);
    expect(dichas.at(-1)).toBe('Uno');
    expect(escrito().texto).toBe('Escriba la a.');
    vi.advanceTimersByTime(1_000);
    expect(region).toEqual([]);
  });

  it('123: una invitación que se retira después de un número también se borra', () => {
    const { narrador, escrito, terminar } = montar('voz');
    narrador.narrar('Toque la celda.', { sobreLaCelda: true });
    terminar();
    marcar(narrador, [1]);
    narrador.retirarInvitacion();
    expect(escrito().texto).toBe('');
  });

  it.each(['resultado', 'conexion'] as const)(
    '125, 139 y 157: un mensaje de prioridad %s corta el número y descarta los pendientes',
    (prioridad) => {
      const { narrador, dichas, terminar, voz } = montar('voz');
      marcar(narrador, [1]);
      marcar(narrador, [4]);
      narrador.narrar('Mensaje.', { prioridad });
      expect(voz.callar).toHaveBeenCalled();
      terminar();
      vi.advanceTimersByTime(3_000);
      expect(dichas).toEqual(['Uno', 'Mensaje.']);
    },
  );

  it('125: también los que esperaban a otro mensaje, aunque el resultado tenga que esperar', () => {
    const { narrador, dichas, terminar } = montar('voz');
    narrador.narrar('Dispositivo listo.', CONEXION);
    marcar(narrador, [1]);
    narrador.narrar('Correcto.', RESULTADO);
    terminar();
    terminar();
    expect(dichas).toEqual(['Dispositivo listo.', 'Correcto.']);
  });

  it('126: una consigna corta el número; los de esa frase salen después con los que esperaban', () => {
    const { narrador, dichas, terminar } = montar('voz');
    marcar(narrador, [1, 4]);
    marcar(narrador, [5]);
    narrador.narrar('Escriba la de.');
    expect(dichas).toEqual(['Uno y cuatro', 'Escriba la de.']);
    terminar();
    expect(dichas.at(-1)).toBe('Puntos marcados: uno, cuatro y cinco');
  });

  it('98, 99 y 126: los repetidos que cortó una consigna también se resumen, sin decirse dos veces', () => {
    const { narrador, dichas, terminar } = montar('voz');
    marcar(narrador, [5], [4]);
    marcar(narrador, [], [5]);
    narrador.narrar('Escriba la de.');
    narrador.narrar('Escriba la e.'); // una segunda no los pierde
    terminar();
    expect(dichas.at(-1)).toBe('Puntos marcados: cinco y cuatro');
  });

  it('127: un aviso que ya esperaba sale antes que los números', () => {
    const { narrador, dichas, terminar } = montar('voz');
    narrador.narrar('Correcto.', RESULTADO);
    narrador.narrar('La celda no confirmó que bajó.', { prioridad: 'aviso' });
    marcar(narrador, [1]);
    terminar();
    terminar();
    expect(dichas).toEqual(['Correcto.', 'La celda no confirmó que bajó.', 'Uno']);
  });

  it('127: un aviso no corta el número que suena, y va antes que los pendientes', () => {
    const { narrador, dichas, terminar } = montar('voz');
    marcar(narrador, [1]);
    narrador.narrar('La celda no confirmó que bajó.', { prioridad: 'aviso' });
    marcar(narrador, [2]);
    terminar();
    terminar();
    expect(dichas).toEqual(['Uno', 'La celda no confirmó que bajó.', 'Dos']);
  });

  it('127: si el aviso se retira, los números que lo esperaban se dicen', () => {
    const { narrador, dichas } = montar('voz');
    narrador.narrar('La celda no confirmó.', { prioridad: 'aviso', sobreLaCelda: true });
    marcar(narrador, [1]);
    narrador.retirarInvitacion();
    vi.advanceTimersByTime(0);
    expect(dichas).toEqual(['La celda no confirmó.', 'Uno']);
  });

  it('128: si la voz falla con un número, se avisa una sola vez por la región', () => {
    const { narrador, dichas, region, fallar } = montar('voz');
    marcar(narrador, [1]);
    marcar(narrador, [2]);
    fallar();
    fallar();
    vi.advanceTimersByTime(1_000);
    expect(dichas).toEqual(['Uno', 'Dos']);
    expect(region).toEqual([expect.stringMatching(/^La voz del sitio no funcionó\./)]);
  });
});

describe('RF-50: el número de cada punto, con el lector de pantalla', () => {
  it('129: con la región libre llega enseguida', () => {
    const { narrador, region, dichas } = montar('lector');
    marcar(narrador, [3]);
    vi.advanceTimersByTime(60);
    expect(region).toEqual(['Tres']);
    expect(dichas).toEqual([]);
  });

  it('130: entre un número y el siguiente pasan 700 ms, y lo que llega se junta', () => {
    const { narrador, region } = montar('lector');
    marcar(narrador, [1]);
    vi.advanceTimersByTime(60);
    marcar(narrador, [4]);
    vi.advanceTimersByTime(200);
    marcar(narrador, [5]);
    vi.advanceTimersByTime(490);
    expect(region).toEqual(['Uno']);
    vi.advanceTimersByTime(70);
    expect(region).toEqual(['Uno', 'Cuatro y cinco']);
  });

  it('130: tras una frase larga la pausa es de 70 ms por letra', () => {
    const { narrador, region } = montar('lector');
    marcar(narrador, [], [4]); // «El cuatro ya está marcado»: 25 letras, 1750 ms
    vi.advanceTimersByTime(60);
    marcar(narrador, [5]);
    vi.advanceTimersByTime(1_740);
    expect(region).toEqual(['El cuatro ya está marcado']);
    vi.advanceTimersByTime(70);
    expect(region).toEqual(['El cuatro ya está marcado', 'Cinco']);
  });

  it('131: tras otro mensaje espera 500 ms, aunque no hubiera nada en espera', () => {
    const { narrador, region, escrito } = montar('lector');
    narrador.narrar('Escriba la a.');
    vi.advanceTimersByTime(60);
    marcar(narrador, [1]);
    vi.advanceTimersByTime(490);
    expect(escrito().region).toBe('Escriba la a.');
    vi.advanceTimersByTime(70);
    expect(region).toEqual(['Escriba la a.', 'Uno']);
  });

  it('131: también si el mensaje todavía no llegó a la región', () => {
    const { narrador, region } = montar('lector');
    narrador.narrar('Correcto.', { ...RESULTADO, esperaMs: 250 });
    marcar(narrador, [1]);
    vi.advanceTimersByTime(740);
    expect(region).toEqual(['Correcto.']);
    vi.advanceTimersByTime(70);
    expect(region).toEqual(['Correcto.', 'Uno']);
  });

  it('132: los que no se escribieron se descartan y el resultado sale de último', () => {
    const { narrador, region } = montar('lector');
    marcar(narrador, [1]);
    vi.advanceTimersByTime(60);
    marcar(narrador, [2]);
    narrador.narrar('Correcto.', RESULTADO);
    vi.advanceTimersByTime(5_000);
    expect(region).toEqual(['Uno', 'Correcto.']);
  });

  it('126: una consigna no repite un número que ya llegó a la región, pero sí uno que no', () => {
    const { narrador, region } = montar('lector');
    marcar(narrador, [1]);
    vi.advanceTimersByTime(60);
    marcar(narrador, [2]);
    narrador.narrar('Escriba la be.');
    vi.advanceTimersByTime(2_000);
    expect(region).toEqual(['Uno', 'Escriba la be.', 'Dos']);
    marcar(narrador, [3]);
    narrador.narrar('Escriba la be.');
    vi.advanceTimersByTime(2_000);
    expect(region.slice(3)).toEqual(['Escriba la be.', 'Punto marcado: tres']);
  });

  it('127: el aviso que esperaba va antes que los números', () => {
    const { narrador, region } = montar('lector');
    marcar(narrador, [1]);
    narrador.narrar('La celda no confirmó.', { prioridad: 'aviso' });
    marcar(narrador, [2]);
    vi.advanceTimersByTime(3_000);
    expect(region).toEqual(['Uno', 'La celda no confirmó.', 'Dos']);
  });

  it('126: si una consigna reemplaza al aviso, ningún número se repite ni se pierde', () => {
    const { narrador, region } = montar('lector');
    marcar(narrador, [1]);
    narrador.narrar('La celda no confirmó.', { prioridad: 'aviso' });
    marcar(narrador, [2]);
    vi.advanceTimersByTime(100);
    narrador.narrar('Escriba la be.');
    vi.advanceTimersByTime(3_000);
    expect(region).toEqual(['Uno', 'Escriba la be.', 'Dos']);
  });

  it('100: si se repite antes de que su número llegue a la región, solo que ya está marcado', () => {
    const { narrador, region } = montar('lector');
    marcar(narrador, [4]);
    vi.advanceTimersByTime(30);
    marcar(narrador, [], [4]);
    vi.advanceTimersByTime(3_000);
    expect(region).toEqual(['El cuatro ya está marcado']);
  });

  it('100 y 126: si se repite tras cortarla una consigna, el resumen se dice una sola vez', () => {
    const { narrador, region } = montar('lector');
    marcar(narrador, [4]);
    vi.advanceTimersByTime(30);
    narrador.narrar('Escriba la a.');
    vi.advanceTimersByTime(580); // la consigna ya está en la región y el resumen va a salir
    marcar(narrador, [], [4]);
    vi.advanceTimersByTime(3_000);
    expect(region).toEqual(['Escriba la a.', 'Punto marcado: cuatro']);
  });

  it('131 y 135: al cambiar de letra, una frase larga no atrasa el número de la nueva', () => {
    const { narrador, region } = montar('lector');
    marcar(narrador, [], [1, 4]); // la pausa sería de 2,5 s
    vi.advanceTimersByTime(100);
    narrador.olvidarPuntos();
    marcar(narrador, [2]);
    vi.advanceTimersByTime(490);
    expect(region).toHaveLength(1);
    vi.advanceTimersByTime(80);
    expect(region).toEqual(['El uno y el cuatro ya están marcados', 'Dos']);
  });

  it('134: el mismo número se vuelve a anunciar: la región se vacía antes', () => {
    const { narrador, region } = montar('lector');
    marcar(narrador, [1]);
    vi.advanceTimersByTime(1_000);
    marcar(narrador, [1]);
    vi.advanceTimersByTime(1_000);
    expect(region).toEqual(['Uno', 'Uno']);
  });
});

describe('RF-50: lo que descarta los números', () => {
  it.each(['voz', 'lector'] as const)('135: con el modo %s, olvidarlos los calla', (modo) => {
    const { narrador, dichas, region, callada } = montar(modo);
    marcar(narrador, [1]);
    marcar(narrador, [2]);
    narrador.olvidarPuntos();
    expect(callada()).toBe(true);
    vi.advanceTimersByTime(3_000);
    expect([...dichas, ...region]).toEqual(modo === 'voz' ? ['Uno'] : []);
  });

  it('135: olvidarlos no calla otro mensaje, ni pierde el aviso que esperaba', () => {
    const { narrador, dichas, callada, terminar } = montar('voz');
    narrador.narrar('Escriba la a.');
    marcar(narrador, [1]);
    narrador.olvidarPuntos();
    expect(callada()).toBe(false);
    terminar();
    marcar(narrador, [2]);
    narrador.narrar('La celda no confirmó.', { prioridad: 'aviso' });
    narrador.olvidarPuntos();
    marcar(narrador, [3]);
    vi.advanceTimersByTime(0);
    terminar();
    expect(dichas).toEqual(['Escriba la a.', 'Dos', 'La celda no confirmó.', 'Tres']);
  });

  it.each(['callar', 'cambiar de modo'])('138, 139 y 141: %s también', (causa) => {
    for (const modo of ['voz', 'lector'] as const) {
      const { narrador, dichas, region } = montar(modo);
      narrador.narrar('Escriba la a.');
      marcar(narrador, [1]);
      if (causa === 'callar') narrador.callar();
      else narrador.cambiarModo(modo === 'voz' ? 'lector' : 'voz');
      vi.advanceTimersByTime(3_000);
      expect([...dichas, ...region]).not.toContain('Uno');
    }
  });

  it('138: los siguientes salen por el modo nuevo, después de la confirmación', () => {
    const { narrador, region, dichas } = montar('voz');
    marcar(narrador, [1]);
    narrador.cambiarModo('lector');
    narrador.narrar('Listo.', RESULTADO);
    marcar(narrador, [2]);
    vi.advanceTimersByTime(2_000);
    expect(dichas).toEqual(['Uno']);
    expect(region).toEqual(['Listo.', 'Dos']);
  });
});

// Los números son los de los casos aprobados del borrado del aviso escrito.
describe('RF-35 y RF-18: borrar lo escrito si da la respuesta', () => {
  const ERROR = { ...RESULTADO, daLaRespuesta: true } as const;

  it.each(['lector', null] as const)('283: con el modo %s, borra lo que ya se leyó', (modo) => {
    const { narrador, region, escrito } = montar(modo);
    narrador.narrar('La ce: puntos 1 y 4.', { daLaRespuesta: true });
    vi.advanceTimersByTime(60 + 500);
    narrador.retirarRespuesta();
    expect(escrito().region).toBe('');
    vi.advanceTimersByTime(3_000);
    expect(region).toEqual(['La ce: puntos 1 y 4.']);
  });

  it.each([
    ['el último mensaje', 'Dispositivo listo.', CONEXION],
    ['aunque el anterior sí la diera', 'Escriba la a.', {}],
  ])('298 a 301: si no da la respuesta, se queda: %s', (_caso, texto, opciones) => {
    const { narrador, escrito } = montar('lector');
    narrador.narrar('Faltó el punto 4.', ERROR);
    vi.advanceTimersByTime(1_000);
    narrador.narrar(texto, opciones);
    vi.advanceTimersByTime(1_000);
    narrador.retirarRespuesta();
    vi.advanceTimersByTime(1_000);
    expect(escrito().region).toBe(texto);
  });

  it('289: los números la dan siempre', () => {
    const { narrador, escrito } = montar('lector');
    marcar(narrador, [1]);
    vi.advanceTimersByTime(1_000);
    expect(escrito().region).toBe('Uno');
    narrador.retirarRespuesta();
    expect(escrito().region).toBe('');
  });

  it('291: lo que todavía no sale no se toca, y se borra con el pedido siguiente', () => {
    const { narrador, escrito } = montar('lector');
    narrador.narrar('Faltó el punto 4.', { ...ERROR, esperaMs: 250 });
    vi.advanceTimersByTime(100);
    narrador.retirarRespuesta();
    vi.advanceTimersByTime(5_000);
    expect(escrito().region).toBe('Faltó el punto 4.');
    narrador.retirarRespuesta();
    expect(escrito().region).toBe('');
  });

  it('292 y 294: borra a los 500 ms de escrito, aunque se pida varias veces', () => {
    const { narrador, region, escrito } = montar('lector');
    narrador.narrar('Faltó el punto 4.', ERROR);
    vi.advanceTimersByTime(60);
    for (let i = 0; i < 4; i += 1) {
      narrador.retirarRespuesta();
      vi.advanceTimersByTime(100);
    }
    vi.advanceTimersByTime(99);
    expect(escrito().region).toBe('Faltó el punto 4.');
    vi.advanceTimersByTime(1);
    expect(escrito().region).toBe('');
    expect(region).toEqual(['Faltó el punto 4.']);
  });

  it('292: tras un número la espera también es de 500 ms, no la de su lectura', () => {
    const { narrador, escrito } = montar('lector');
    marcar(narrador, [1, 2, 3, 4]); // se tarda más de un segundo en leerse
    vi.advanceTimersByTime(60);
    narrador.retirarRespuesta();
    vi.advanceTimersByTime(499);
    expect(escrito().region).not.toBe('');
    vi.advanceTimersByTime(1);
    expect(escrito().region).toBe('');
  });

  it.each([
    ['293: una consigna', 'Escriba la ce.', {}],
    ['293: un aviso de conexión', 'Dispositivo listo.', CONEXION],
    ['312: el mismo texto', 'Faltó el punto 4.', ERROR],
  ])('%s cancela el borrado que esperaba y se queda', (_caso, texto, opciones) => {
    // Hasta el último milisegundo antes del borrado.
    for (const ms of [0, 100, 440, 499]) {
      const { narrador, region, escrito } = montar('lector');
      narrador.narrar('Faltó el punto 4.', ERROR);
      vi.advanceTimersByTime(60);
      narrador.retirarRespuesta();
      vi.advanceTimersByTime(ms);
      narrador.narrar(texto, opciones);
      vi.advanceTimersByTime(3_000);
      expect(escrito().region).toBe(texto);
      expect(region).toEqual(['Faltó el punto 4.', texto]);
    }
  });

  it('293: un número que esperaba sale después del borrado y se queda', () => {
    const { narrador, region, escrito } = montar('lector');
    narrador.narrar('Faltó el punto 4.', ERROR);
    vi.advanceTimersByTime(60);
    narrador.retirarRespuesta();
    vi.advanceTimersByTime(100);
    marcar(narrador, [4]);
    vi.advanceTimersByTime(3_000);
    expect(region).toEqual(['Faltó el punto 4.', 'Cuatro']);
    expect(escrito().region).toBe('Cuatro');
  });

  it('293: lo que ya esperaba su turno sale igual', () => {
    const { narrador, region, escrito } = montar('lector');
    narrador.narrar('Faltó el punto 4.', ERROR);
    narrador.narrar('Módulo 2.');
    vi.advanceTimersByTime(60);
    narrador.retirarRespuesta();
    vi.advanceTimersByTime(3_000);
    expect(region).toEqual(['Faltó el punto 4.', 'Módulo 2.']);
    expect(escrito().region).toBe('Módulo 2.');
  });

  it('295: con la voz, borra el párrafo si nada suena ni espera', () => {
    const { narrador, dichas, escrito, empezar, terminar } = montar('voz');
    narrador.narrar('Faltó el punto 4.', ERROR);
    empezar();
    terminar();
    narrador.retirarRespuesta();
    expect(escrito().texto).toBe('');
    expect(dichas).toEqual(['Faltó el punto 4.']);
  });

  it('297: con la voz, no borra ni corta lo que suena o está por sonar', () => {
    const { narrador, dichas, escrito, empezar, terminar, callada } = montar('voz');
    narrador.narrar('Faltó el punto 4.', ERROR);
    empezar();
    narrador.retirarRespuesta();
    narrador.narrar('Escriba la de.');
    narrador.retirarRespuesta();
    vi.advanceTimersByTime(3_000);
    expect(callada()).toBe(false);
    expect(escrito().texto).toBe('Faltó el punto 4.');
    terminar();
    expect(dichas).toEqual(['Faltó el punto 4.', 'Escriba la de.']);
    narrador.retirarRespuesta();
    expect(escrito().texto).toBe('Escriba la de.');
  });

  /** El error suena, se eligió otra letra y su instrucción espera. */
  function conLaInstruccionEnEspera(instruccion: string, opciones = {}) {
    const todo = montar('voz');
    todo.narrador.narrar('Faltó el punto 4.', ERROR);
    todo.empezar();
    todo.narrador.narrar(instruccion, opciones);
    todo.narrador.retirarRespuesta();
    expect(todo.escrito().texto).toBe('Faltó el punto 4.');
    return todo;
  }

  it('297: con la voz, si se calla después de elegir otra letra, se borra', () => {
    const { narrador, dichas, escrito } = conLaInstruccionEnEspera('Escriba la de.');
    narrador.callar();
    expect(escrito().texto).toBe('');
    vi.advanceTimersByTime(3_000);
    expect(escrito().texto).toBe('');
    expect(dichas).toEqual(['Faltó el punto 4.']);
  });

  it.each([
    ['a su tono', { esperaMs: 250 }],
    ['a un aviso de conexión', {}],
  ])('297: también si el error esperaba %s cuando se eligió la letra', (caso, opciones) => {
    const { narrador, escrito, empezar, terminar } = montar('voz');
    if (caso === 'a un aviso de conexión') narrador.narrar('Dispositivo listo.', CONEXION);
    narrador.narrar('Faltó el punto 4.', { ...ERROR, ...opciones });
    narrador.narrar('Escriba la de.');
    narrador.retirarRespuesta();
    if (caso === 'a un aviso de conexión') terminar();
    vi.advanceTimersByTime(250);
    empezar();
    expect(escrito().texto).toBe('Faltó el punto 4.');
    narrador.callar();
    expect(escrito().texto).toBe('');
  });

  it('297: también si se calla mientras un resultado nuevo espera a su tono', () => {
    const { narrador, escrito } = conLaInstruccionEnEspera('Escriba la de.');
    narrador.narrar('Correcto: la de.', { ...RESULTADO, esperaMs: 250 });
    vi.advanceTimersByTime(100);
    narrador.callar();
    expect(escrito().texto).toBe('');
  });

  it('295: si se calla sin elegir otra letra, se queda', () => {
    const { narrador, escrito, empezar } = montar('voz');
    narrador.narrar('Faltó el punto 4.', ERROR);
    empezar();
    narrador.callar();
    expect(escrito().texto).toBe('Faltó el punto 4.');
  });

  it('295: haber elegido otra letra no vale para el error siguiente', () => {
    const { narrador, escrito, empezar } = conLaInstruccionEnEspera('Escriba la de.');
    narrador.narrar('Faltó el punto 5.', ERROR);
    empezar();
    narrador.callar();
    expect(escrito().texto).toBe('Faltó el punto 5.');
  });

  it.each([
    ['retirar', {}, (n: Narrador) => n.retirar('Lo que sigue.')],
    ['retirarConsigna', { sobreElObjetivo: true }, (n: Narrador) => n.retirarConsigna()],
    ['retirarInvitacion', { sobreLaCelda: true }, (n: Narrador) => n.retirarInvitacion()],
  ])('297: si %s quita lo que iba a reemplazarlo, se borra al terminar', (_c, opciones, quitar) => {
    const { narrador, dichas, escrito, terminar } = conLaInstruccionEnEspera(
      'Lo que sigue.',
      opciones,
    );
    quitar(narrador);
    expect(escrito().texto).toBe('Faltó el punto 4.'); // todavía suena
    terminar();
    expect(escrito().texto).toBe('');
    expect(dichas).toEqual(['Faltó el punto 4.']);
  });

  it('297: si la voz falla, la instrucción nueva lo reemplaza aunque tampoco suene', () => {
    const { escrito, fallar } = conLaInstruccionEnEspera('Escriba la de.');
    fallar();
    expect(escrito().texto).toBe('Escriba la de.');
    fallar();
    expect(escrito().texto).toBe('Escriba la de.');
  });

  it('302: al callar la voz, el aviso de que falló se queda en la región', () => {
    const { narrador, escrito, fallar } = montar('voz');
    narrador.narrar('Escriba la a.');
    fallar();
    vi.advanceTimersByTime(1_000);
    const { region } = escrito();
    expect(region).not.toBe('');
    narrador.narrar('Faltó el punto 4.', ERROR); // todavía no empieza a sonar
    narrador.narrar('Escriba la de.');
    narrador.retirarRespuesta();
    narrador.callar();
    vi.advanceTimersByTime(1_000);
    expect(escrito()).toEqual({ region, texto: '' });
  });

  it('RF-04: retirar la invitación cancela el borrado que esperaba', () => {
    const { narrador, escrito } = montar('lector');
    narrador.narrar('Toque la celda.', { sobreLaCelda: true, daLaRespuesta: true });
    vi.advanceTimersByTime(60);
    narrador.retirarRespuesta();
    narrador.retirarInvitacion();
    expect(escrito().region).toBe('');
    expect(vi.getTimerCount()).toBe(0);
  });

  it.each([
    ['lector', 'retirarInvitacion'],
    ['lector', 'callar'],
    ['voz', 'retirarInvitacion'],
    ['voz', 'callar'],
  ] as const)(
    'RF-35: con el modo %s, una invitación ya borrada no se borra otra vez con %s',
    (modo, quitar) => {
      const { narrador, escrito, empezar, terminar } = montar(modo);
      narrador.narrar('Toque la celda.', { sobreLaCelda: true, daLaRespuesta: true });
      if (modo === 'voz') {
        empezar();
        terminar();
      }
      vi.advanceTimersByTime(1_000);
      narrador.retirarRespuesta();
      const borrado = escrito();
      expect(borrado).toEqual({ region: '', texto: '' });
      narrador[quitar]();
      expect(escrito()).toBe(borrado); // el mismo objeto: no se volvió a escribir
    },
  );

  it('302: con la voz, el aviso de que falló se queda en la región', () => {
    const { narrador, escrito, fallar } = montar('voz');
    narrador.narrar('Faltó el punto 4.', ERROR);
    fallar();
    vi.advanceTimersByTime(1_000);
    const { region } = escrito();
    expect(region).not.toBe('');
    narrador.retirarRespuesta();
    vi.advanceTimersByTime(1_000);
    expect(escrito()).toEqual({ region, texto: '' });
  });

  it.each(['lector', 'voz'] as const)('311: cambiar al modo %s cancela el borrado', (modo) => {
    const { narrador, escrito } = montar('lector');
    narrador.narrar('Faltó el punto 4.', ERROR);
    vi.advanceTimersByTime(60);
    narrador.retirarRespuesta();
    narrador.cambiarModo(modo);
    // Sin otro mensaje por el medio: el aviso de la voz no pasa por la cola.
    narrador.avisarPorRegion('Listo.');
    vi.advanceTimersByTime(3_000);
    expect(escrito().region).toBe('Listo.');
  });
});

describe('RF-18, P62: el nombre del control que tiene el foco, con la voz del sitio', () => {
  it('427: se dice enseguida, y cada nombre corta al anterior', () => {
    const { narrador, dichas, empezar, terminar, callada } = montar('voz');
    narrador.decirControl(() => 'Módulo 1, abierto');
    empezar();
    narrador.decirControl(() => 'Módulo 2, cerrado');
    expect(dichas).toEqual(['Módulo 1, abierto', 'Módulo 2, cerrado']);
    terminar();
    expect(callada()).toBe(true);
    expect(dichas).toHaveLength(2);
  });

  it.each([
    ['un resultado', 'Correcto: la a.', RESULTADO],
    ['un aviso de conexión', 'Se desconectó el dispositivo.', CONEXION],
    ['la vuelta del dispositivo', 'Dispositivo listo. Escriba la a.', { elNombreLoEspera: true }],
    ['un resultado que espera a su tono', 'Correcto: la a.', { ...RESULTADO, esperaMs: 250 }],
  ])('428: espera a que termine %s, y solo queda el último', (_, texto, opciones) => {
    const { narrador, dichas, terminar } = montar('voz');
    narrador.narrar(texto, opciones);
    narrador.decirControl(() => 'Módulo 1, abierto');
    narrador.decirControl(() => 'Módulo 2, cerrado');
    vi.advanceTimersByTime(250);
    expect(dichas).toEqual([texto]);
    terminar();
    expect(dichas).toEqual([texto, 'Módulo 2, cerrado']);
  });

  it('428: espera al número que suena, y los que seguían salen después', () => {
    const { narrador, dichas, empezar, terminar } = montar('voz');
    marcar(narrador, [1]);
    empezar();
    marcar(narrador, [2]);
    narrador.decirControl(() => 'Módulo 1, abierto');
    expect(dichas).toEqual(['Uno']);
    terminar();
    expect(dichas).toEqual(['Uno', 'Módulo 1, abierto']);
    terminar();
    expect(dichas).toEqual(['Uno', 'Módulo 1, abierto', 'Dos']);
  });

  it('428: no quita la instrucción ni el aviso que esperaban, y sale antes que ellos', () => {
    const { narrador, dichas, terminar } = montar('voz');
    narrador.narrar('Correcto: la a.', RESULTADO);
    narrador.narrar('Escriba la be.');
    narrador.narrar('La celda no confirmó que bajó.', { prioridad: 'aviso' });
    narrador.decirControl(() => 'Módulo 1, abierto');
    for (let i = 0; i < 4; i += 1) terminar();
    expect(dichas).toEqual([
      'Correcto: la a.',
      'Módulo 1, abierto',
      'Escriba la be.',
      'La celda no confirmó que bajó.',
    ]);
  });

  it('428: espera al aviso protegido que suena, y se olvida si el foco sale antes', () => {
    const { narrador, dichas, empezar, terminar } = montar('voz');
    const noBajo = { prioridad: 'aviso', elNombreLoEspera: true } as const;
    narrador.narrar('La celda no confirmó que bajó.', noBajo);
    empezar();
    narrador.decirControl(() => 'Módulo 1, abierto');
    narrador.decirControl(() => 'Módulo 2, cerrado');
    expect(dichas).toEqual(['La celda no confirmó que bajó.']);
    terminar();
    expect(dichas).toEqual(['La celda no confirmó que bajó.', 'Módulo 2, cerrado']);
    terminar();
    narrador.narrar('La celda no confirmó que bajó.', noBajo);
    narrador.decirControl(() => 'Módulo 1, abierto');
    narrador.olvidarControl();
    terminar();
    vi.advanceTimersByTime(1_000);
    expect(dichas).toHaveLength(3);
  });

  it('428: si ese aviso todavía espera, el nombre sale antes y el aviso no se pierde', () => {
    const { narrador, dichas, empezar, terminar } = montar('voz');
    narrador.narrar('Escriba la a.');
    empezar();
    narrador.narrar('La celda no confirmó que bajó.', {
      prioridad: 'aviso',
      elNombreLoEspera: true,
    });
    narrador.decirControl(() => 'Módulo 1, abierto');
    terminar();
    terminar();
    expect(dichas).toEqual([
      'Escriba la a.',
      'Módulo 1, abierto',
      'La celda no confirmó que bajó.',
    ]);
  });

  it('428: si «Dispositivo listo» todavía espera, sale antes que el nombre', () => {
    const { narrador, dichas, terminar } = montar('voz');
    narrador.narrar('Se desconectó el dispositivo.', CONEXION);
    narrador.narrar('Dispositivo listo. Escriba la a.', { elNombreLoEspera: true });
    narrador.decirControl(() => 'Módulo 1, abierto');
    terminar();
    terminar();
    expect(dichas.slice(1)).toEqual(['Dispositivo listo. Escriba la a.', 'Módulo 1, abierto']);
  });

  it('428: si después de la conexión espera un resultado, también lo espera', () => {
    const { narrador, dichas, terminar } = montar('voz');
    narrador.narrar('Dispositivo listo.', CONEXION);
    narrador.narrar('Correcto: la a.', RESULTADO);
    narrador.decirControl(() => 'Módulo 1, abierto');
    terminar();
    terminar();
    expect(dichas).toEqual(['Dispositivo listo.', 'Correcto: la a.', 'Módulo 1, abierto']);
  });

  it('428: si el foco ya salió, no se dice, y lo que esperaba sale igual', () => {
    const { narrador, dichas, terminar } = montar('voz');
    narrador.narrar('Correcto: la a.', RESULTADO);
    narrador.narrar('Escriba la be.');
    narrador.decirControl(() => 'Módulo 1, abierto');
    narrador.olvidarControl();
    terminar();
    expect(dichas).toEqual(['Correcto: la a.', 'Escriba la be.']);
  });

  it('428: se dice lo que vale en ese momento, y una sola vez', () => {
    const { narrador, dichas, empezar, terminar } = montar('voz');
    let estado = 'cerrado';
    narrador.narrar('Correcto: la jota.', RESULTADO);
    narrador.decirControl(() => `Módulo 2, ${estado}`);
    estado = 'abierto';
    terminar();
    expect(dichas).toEqual(['Correcto: la jota.', 'Módulo 2, abierto']);
    empezar();
    estado = 'aprobado';
    terminar();
    vi.advanceTimersByTime(1_000);
    expect(dichas).toHaveLength(2);
  });

  it('428: un aviso que llega justo al salir el foco no borra la instrucción que esperaba', () => {
    const { narrador, dichas, terminar } = montar('voz');
    const alResolver = vi.fn();
    narrador.narrar('Escriba la a.', { alResolver });
    narrador.decirControl(() => 'Módulo 1, abierto');
    narrador.olvidarControl();
    narrador.narrar('Su sesión se cerró.', { prioridad: 'aviso' });
    expect(alResolver).not.toHaveBeenCalled();
    vi.advanceTimersByTime(0);
    expect(dichas.slice(2)).toEqual(['Escriba la a.']);
    terminar();
    expect(dichas.slice(2)).toEqual(['Escriba la a.', 'Su sesión se cerró.']);
  });

  it('428: una instrucción nueva en ese instante sí reemplaza a la que esperaba', () => {
    const { narrador, dichas, terminar } = montar('voz');
    narrador.narrar('Escriba la a.');
    narrador.decirControl(() => 'Módulo 1, abierto');
    narrador.olvidarControl();
    narrador.narrar('Escriba la be.');
    terminar();
    vi.advanceTimersByTime(1_000);
    expect(dichas.slice(2)).toEqual(['Escriba la be.']);
  });

  it('428: un aviso que llega justo al olvidar los números espera al nombre', () => {
    const { narrador, dichas, empezar, terminar } = montar('voz');
    marcar(narrador, [1]);
    empezar();
    narrador.decirControl(() => 'Módulo 1, abierto');
    narrador.olvidarPuntos();
    narrador.narrar('Su sesión se cerró.', { prioridad: 'aviso' });
    vi.advanceTimersByTime(0);
    terminar();
    expect(dichas).toEqual(['Uno', 'Módulo 1, abierto', 'Su sesión se cerró.']);
  });

  it('428: si el foco sale antes de que el nombre suene, se calla y sigue lo que esperaba', () => {
    const { narrador, dichas, empezar, callada, voz } = montar('voz');
    narrador.narrar('Escriba la a.');
    narrador.decirControl(() => 'Módulo 1, abierto');
    narrador.olvidarControl();
    vi.advanceTimersByTime(0);
    expect(dichas).toEqual(['Escriba la a.', 'Módulo 1, abierto', 'Escriba la a.']);
    empezar();
    narrador.decirControl(() => 'Módulo 2, cerrado');
    empezar();
    voz.callar.mockClear();
    narrador.olvidarControl(); // ya se oye: termina
    vi.advanceTimersByTime(0);
    expect(voz.callar).not.toHaveBeenCalled();
    expect(callada()).toBe(false);
    expect(dichas.slice(3)).toEqual(['Módulo 2, cerrado']);
  });

  it('429: corta la instrucción que suena, que no se retoma y sigue contando como dicha', () => {
    const { narrador, dichas, empezar, terminar } = montar('voz');
    const alResolver = vi.fn();
    narrador.narrar('Toque la celda. Esta es la a.', {
      sobreLaCelda: true,
      esPresentacion: true,
      alResolver,
    });
    empezar();
    narrador.decirControl(() => 'Módulo 1, abierto');
    expect(narrador.diciendoPresentacion).toBe(false);
    terminar();
    vi.advanceTimersByTime(1_000);
    expect(dichas).toEqual(['Toque la celda. Esta es la a.', 'Módulo 1, abierto']);
    expect(alResolver.mock.calls).toEqual([[true]]);
  });

  it('429: la instrucción que todavía no se oía no se pierde: sale después del nombre', () => {
    const { narrador, dichas, empezar, terminar } = montar('voz');
    const alResolver = vi.fn();
    narrador.narrar('Toque la celda. Esta es la a.', { esPresentacion: true, alResolver });
    narrador.decirControl(() => 'Módulo 1, abierto');
    empezar();
    expect(alResolver).not.toHaveBeenCalled();
    terminar();
    expect(dichas.at(-1)).toBe('Toque la celda. Esta es la a.');
    empezar();
    expect(alResolver.mock.calls).toEqual([[true]]);
  });

  it('429: si esa instrucción se descarta mientras espera, se resuelve una vez como no dicha', () => {
    const { narrador, dichas, terminar } = montar('voz');
    const alResolver = vi.fn();
    narrador.narrar('Toque la celda. Esta es la a.', { sobreLaCelda: true, alResolver });
    narrador.decirControl(() => 'Módulo 1, abierto');
    narrador.retirarInvitacion();
    terminar();
    vi.advanceTimersByTime(1_000);
    expect(dichas).toEqual(['Toque la celda. Esta es la a.', 'Módulo 1, abierto']);
    expect(alResolver.mock.calls).toEqual([[false]]);
  });

  it.each([
    ['una instrucción', {}],
    ['un resultado', RESULTADO],
    ['un aviso de conexión', CONEXION],
  ])('429: %s que llega después corta el nombre, que no vuelve', (_, opciones) => {
    const { narrador, dichas, empezar, terminar } = montar('voz');
    narrador.decirControl(() => 'Módulo 1, abierto');
    empezar();
    narrador.narrar('Escriba la be.', opciones);
    expect(dichas).toEqual(['Módulo 1, abierto', 'Escriba la be.']);
    terminar();
    vi.advanceTimersByTime(1_000);
    expect(dichas).toHaveLength(2);
  });

  it.each([
    ['una instrucción', {}],
    ['un resultado', RESULTADO],
    ['un aviso de conexión', CONEXION],
  ])(
    '429: si todavía no se oía, %s que llega sale primero y el nombre después, una vez',
    (_, opciones) => {
      const { narrador, dichas, empezar, terminar } = montar('voz');
      let estado = 'cerrado';
      narrador.decirControl(() => `Módulo 2, ${estado}`);
      narrador.narrar('Correcto: la jota.', opciones);
      estado = 'abierto';
      empezar();
      terminar();
      empezar();
      terminar();
      vi.advanceTimersByTime(1_000);
      expect(dichas).toEqual(['Módulo 2, cerrado', 'Correcto: la jota.', 'Módulo 2, abierto']);
    },
  );

  it.each([
    ['si el foco sale', (n: Narrador) => n.olvidarControl()],
    ['al callar', (n: Narrador) => n.callar()],
    ['al cambiar de modo', (n: Narrador) => n.cambiarModo('voz')],
  ])('429: desplazado antes de oírse, %s se olvida', (_, olvidar) => {
    const { narrador, dichas, terminar } = montar('voz');
    narrador.decirControl(() => 'Módulo 1, abierto');
    narrador.narrar('Correcto: la a.', RESULTADO);
    olvidar(narrador);
    narrador.narrar('Escriba la be.', RESULTADO);
    terminar();
    vi.advanceTimersByTime(1_000);
    expect(dichas).toEqual(['Módulo 1, abierto', 'Correcto: la a.', 'Escriba la be.']);
  });

  it.each([
    ['al callar', (n: Narrador) => n.callar()],
    ['al cambiar de modo', (n: Narrador) => n.cambiarModo('voz')],
  ])('429: %s justo antes de que el nombre se oiga, no vuelve', (_, callar) => {
    const { narrador, dichas, terminar } = montar('voz');
    narrador.decirControl(() => 'Módulo 1, abierto');
    callar(narrador);
    narrador.narrar('Escriba la be.');
    terminar();
    vi.advanceTimersByTime(1_000);
    expect(dichas).toEqual(['Módulo 1, abierto', 'Escriba la be.']);
  });

  it('429: desplazado antes de oírse, lo reemplaza el nombre del control siguiente', () => {
    const { narrador, dichas, terminar } = montar('voz');
    narrador.decirControl(() => 'Módulo 1, abierto');
    narrador.narrar('Correcto: la a.', RESULTADO);
    narrador.decirControl(() => 'Módulo 2, cerrado');
    terminar();
    terminar();
    vi.advanceTimersByTime(1_000);
    expect(dichas).toEqual(['Módulo 1, abierto', 'Correcto: la a.', 'Módulo 2, cerrado']);
  });

  it('428: un segundo aviso, justo al olvidar los números, tampoco se adelanta al nombre', () => {
    const { narrador, dichas, empezar, terminar } = montar('voz');
    marcar(narrador, [1]);
    empezar();
    narrador.narrar('Aviso 1.', { prioridad: 'aviso' });
    narrador.decirControl(() => 'Módulo 1, abierto');
    narrador.olvidarPuntos();
    narrador.narrar('Aviso 2.', { prioridad: 'aviso' });
    vi.advanceTimersByTime(0);
    terminar();
    expect(dichas).toEqual(['Uno', 'Módulo 1, abierto', 'Aviso 2.']);
  });

  it('428: dos avisos que llegan justo al retirar el que sonaba esperan al nombre', () => {
    const { narrador, dichas, empezar, terminar } = montar('voz');
    narrador.narrar('La celda no confirmó que bajó.', {
      prioridad: 'aviso',
      sobreLaCelda: true,
      elNombreLoEspera: true,
    });
    empezar();
    narrador.decirControl(() => 'Módulo 1, abierto');
    narrador.retirarInvitacion();
    narrador.narrar('Aviso 1.', { prioridad: 'aviso' });
    narrador.narrar('Aviso 2.', { prioridad: 'aviso' });
    vi.advanceTimersByTime(0);
    terminar();
    expect(dichas.slice(1)).toEqual(['Módulo 1, abierto', 'Aviso 2.']);
  });

  it.each([
    ['olvidar los números', (n: Narrador) => marcar(n, [1]), (n: Narrador) => n.olvidarPuntos()],
    [
      'retirar lo que sonaba',
      (n: Narrador) => n.narrar('Entrando…', RESULTADO),
      (n: Narrador) => n.retirar('Entrando…'),
    ],
  ])('428: un número que llega justo al %s espera al nombre y no se pierde', (_, antes, quitar) => {
    const { narrador, dichas, empezar, terminar } = montar('voz');
    antes(narrador);
    empezar();
    narrador.decirControl(() => 'Módulo 1, abierto');
    quitar(narrador);
    marcar(narrador, [2]);
    vi.advanceTimersByTime(0);
    terminar();
    terminar();
    vi.advanceTimersByTime(1_000);
    expect(dichas.slice(1)).toEqual(['Módulo 1, abierto', 'Dos']);
  });

  it('428: un aviso y un número que llegan después esperan a que termine el nombre', () => {
    const { narrador, dichas, empezar, terminar } = montar('voz');
    narrador.decirControl(() => 'Módulo 1, abierto');
    empezar();
    narrador.narrar('Su sesión se cerró.', { prioridad: 'aviso' });
    marcar(narrador, [1]);
    expect(dichas).toEqual(['Módulo 1, abierto']);
    terminar();
    terminar();
    expect(dichas).toEqual(['Módulo 1, abierto', 'Su sesión se cerró.', 'Uno']);
  });

  it('430: no cambia lo que se ve ni sale por la región', () => {
    const { narrador, region, escrito, empezar, terminar } = montar('voz');
    narrador.narrar('Toque la celda. Esta es la a.', { sobreLaCelda: true });
    empezar();
    narrador.decirControl(() => 'Módulo 1, abierto');
    empezar();
    expect(escrito()).toEqual({ region: '', texto: 'Toque la celda. Esta es la a.' });
    terminar();
    expect(escrito().texto).toBe('Toque la celda. Esta es la a.');
    narrador.retirarInvitacion(); // la celda se mueve: lo escrito sigue siendo una invitación
    expect(escrito().texto).toBe('');
    expect(region).toEqual([]);
  });

  it.each(['lector', null] as const)('430: con el modo %s no se dice ni cambia nada', (modo) => {
    const { narrador, region, dichas } = montar(modo);
    marcar(narrador, [1]);
    vi.advanceTimersByTime(100);
    narrador.narrar('Escriba la a.');
    narrador.decirControl(() => 'Módulo 1, abierto');
    narrador.olvidarControl();
    marcar(narrador, [2]);
    vi.advanceTimersByTime(60);
    expect(region).toEqual(['Uno', 'Escriba la a.']);
    vi.advanceTimersByTime(499);
    expect(region).toHaveLength(2);
    vi.advanceTimersByTime(61);
    expect(region).toEqual(['Uno', 'Escriba la a.', 'Dos']);
    expect(dichas).toEqual([]);
  });

  it.each([
    ['al callar', (n: Narrador) => n.callar()],
    ['al cambiar de modo', (n: Narrador) => n.cambiarModo('voz')],
  ])('%s, el nombre que esperaba se olvida', (_, callar) => {
    const { narrador, dichas, terminar } = montar('voz');
    narrador.narrar('Correcto: la a.', RESULTADO);
    narrador.decirControl(() => 'Módulo 1, abierto');
    callar(narrador);
    narrador.narrar('Escriba la be.');
    terminar();
    vi.advanceTimersByTime(1_000);
    expect(dichas).toEqual(['Correcto: la a.', 'Escriba la be.']);
  });

  it.each(['esperaba', 'ya estaba en la voz'])(
    '428: al callar sin olvidar el control, el nombre que %s sale, y lo que llega después no se detiene',
    (donde) => {
      const { narrador, dichas, empezar, terminar } = montar('voz');
      const alResolver = vi.fn();
      let estado = 'cerrado';
      if (donde === 'esperaba') narrador.narrar('Dispositivo listo.', CONEXION);
      narrador.decirControl(() => `Módulo 2, ${estado}`);
      narrador.narrar('Descartado.', { prioridad: 'aviso', alResolver });
      marcar(narrador, [3]);
      dichas.length = 0;
      narrador.callar({ conservaElControl: true });
      expect(alResolver).toHaveBeenCalledExactlyOnceWith(false);
      estado = 'abierto';
      narrador.narrar('Aviso.', { prioridad: 'aviso' });
      marcar(narrador, [1]);
      for (let i = 0; i < 3; i += 1) {
        vi.advanceTimersByTime(0);
        empezar();
        terminar();
      }
      vi.advanceTimersByTime(3_000);
      expect(dichas).toEqual(['Módulo 2, abierto', 'Aviso.', 'Uno']);
    },
  );

  it('429: al callar sin olvidar el control, el nombre que ya sonaba no vuelve', () => {
    const { narrador, dichas, empezar, callada } = montar('voz');
    narrador.decirControl(() => 'Módulo 1, abierto');
    empezar();
    narrador.callar({ conservaElControl: true });
    vi.advanceTimersByTime(3_000);
    expect(callada()).toBe(true);
    expect(dichas).toEqual(['Módulo 1, abierto']);
  });

  it('al pasar al lector de pantalla, el nombre que esperaba no sale por la voz ni por la región', () => {
    const { narrador, dichas, region } = montar('voz');
    narrador.narrar('Correcto: la a.', RESULTADO);
    narrador.decirControl(() => 'Módulo 1, abierto');
    narrador.cambiarModo('lector');
    narrador.narrar('Escriba la be.');
    vi.advanceTimersByTime(3_000);
    expect(dichas).toEqual(['Correcto: la a.']);
    expect(region).toEqual(['Escriba la be.']);
  });

  it('si la voz falla con el nombre y no hay nada más, no se vuelve a intentar', () => {
    const { narrador, dichas, fallar } = montar('voz');
    narrador.decirControl(() => 'Módulo 1, abierto');
    fallar();
    vi.advanceTimersByTime(3_000);
    narrador.narrar('Escriba la a.');
    fallar();
    vi.advanceTimersByTime(3_000);
    expect(dichas).toEqual(['Módulo 1, abierto', 'Escriba la a.']);
  });

  it('si la voz falla con el nombre, se avisa una vez por la región y sigue lo que esperaba', () => {
    const { narrador, region, dichas, escrito, fallar } = montar('voz');
    narrador.narrar('Escriba la a.');
    narrador.decirControl(() => 'Módulo 1, abierto');
    fallar();
    expect(dichas.at(-1)).toBe('Escriba la a.');
    vi.advanceTimersByTime(60);
    expect(region).toHaveLength(1);
    expect(escrito().texto).toBe('Escriba la a.');
  });
});

describe('RF-35: la respuesta escrita, si el nombre de un control se dice antes que la letra nueva', () => {
  it('se borra al empezar el nombre: no espera a que termine', () => {
    const { narrador, escrito, terminar } = montar('voz');
    narrador.narrar('Así se escribe la a: punto uno.', { ...RESULTADO, daLaRespuesta: true });
    narrador.narrar('Escriba la be.', { sobreElObjetivo: true });
    narrador.retirarRespuesta();
    narrador.decirControl(() => 'Módulo 2, cerrado');
    expect(escrito().texto).toBe('Así se escribe la a: punto uno.'); // todavía suena
    terminar();
    expect(escrito().texto).toBe('');
    terminar();
    expect(escrito().texto).toBe('Escriba la be.');
  });
});

describe('RF-44, casos 331 a 335: los números sueltos de la prueba libre', () => {
  const SUELTOS = { sueltos: true };
  const cinco = { nuevos: m([5]), repetidos: 0 };

  it('el que no alcanzó a sonar sale después, solo, aunque lo corte una consigna o un resultado', () => {
    const { narrador, dichas, terminar } = montar('voz');
    narrador.decirPuntos(cinco, SUELTOS);
    narrador.narrar('Pulse un botón de puntos.');
    narrador.narrar('Listo.', RESULTADO);
    vi.advanceTimersByTime(5_000); // con las letras, después de tanto se resumirían
    terminar();
    expect(dichas).toEqual(['Cinco', 'Pulse un botón de puntos.', 'Listo.', 'Cinco']);
  });

  it('el que ya empezó y se cortó no se repite; los que esperaban sí salen', () => {
    const { narrador, dichas, empezar, terminar } = montar('voz');
    narrador.decirPuntos(cinco, SUELTOS);
    empezar();
    narrador.decirPuntos({ nuevos: m([2]), repetidos: 0 }, SUELTOS);
    narrador.narrar('Pulse un botón de puntos.');
    terminar();
    expect(dichas).toEqual(['Cinco', 'Pulse un botón de puntos.', 'Dos']);
  });

  it('332: cada pulsación cuenta: un punto repetido empieza otra frase', () => {
    const { narrador, dichas, terminar } = montar('voz');
    narrador.narrar('Pulse un botón de puntos.');
    for (const punto of [5, 2, 5, 5] as const) {
      narrador.decirPuntos({ nuevos: m([punto]), repetidos: 0 }, SUELTOS);
    }
    for (let vez = 0; vez < 4; vez += 1) terminar();
    vi.advanceTimersByTime(10_000);
    expect(dichas).toEqual(['Pulse un botón de puntos.', 'Cinco y dos', 'Cinco', 'Cinco']);
  });

  it('332: si algo corta la primera frase sin empezar, salen todas y en orden', () => {
    const { narrador, dichas, empezar, terminar } = montar('voz');
    narrador.decirPuntos(cinco, SUELTOS);
    narrador.decirPuntos(cinco, SUELTOS);
    narrador.narrar('Listo.', RESULTADO);
    empezar();
    for (let vez = 0; vez < 3; vez += 1) terminar();
    expect(dichas).toEqual(['Cinco', 'Listo.', 'Cinco', 'Cinco']);
  });

  it('las letras siguen en una sola frase', () => {
    const { narrador, dichas, terminar } = montar('voz');
    narrador.narrar('Escriba la e.');
    narrador.decirPuntos(cinco);
    narrador.decirPuntos({ nuevos: m([1]), repetidos: 0 });
    narrador.decirPuntos({ nuevos: 0, repetidos: m([5]) });
    terminar();
    terminar();
    expect(dichas).toEqual(['Escriba la e.', 'Uno. El cinco ya está marcado']);
  });

  it('al cambiar de modo, el que falta sale por el nuevo', () => {
    const { narrador, region } = montar('voz');
    narrador.narrar('Pulse un botón de puntos.');
    narrador.decirPuntos(cinco, SUELTOS);
    narrador.cambiarModo('lector');
    vi.advanceTimersByTime(2_000);
    expect(region).toEqual(['Cinco']);
  });

  it('se olvidan al pedirlo y al interrumpirse el dispositivo', () => {
    for (const olvidar of ['olvidarPuntos', 'callar'] as const) {
      const { narrador, dichas, terminar } = montar('voz');
      narrador.narrar('Pulse un botón de puntos.');
      for (let vez = 0; vez < 4; vez += 1) narrador.decirPuntos(cinco, SUELTOS);
      narrador[olvidar]();
      // La frase que los tapaba termina: si alguno siguiera esperando, saldría ahora.
      if (olvidar === 'olvidarPuntos') terminar();
      else narrador.narrar('Listo.');
      if (olvidar === 'callar') terminar();
      vi.advanceTimersByTime(10_000);
      expect(dichas).toEqual([
        'Pulse un botón de puntos.',
        ...(olvidar === 'callar' ? ['Listo.'] : []),
      ]);
    }
  });
});

describe('RF-44: saber por qué no se dijo algo', () => {
  it('`silencios` cambia al callar todo, antes de avisar a lo que se quitó, y con nada más', () => {
    const { narrador } = montar('voz');
    const alQuitarlo: number[] = [];
    narrador.narrar('Toque la celda.', { alResolver: () => alQuitarlo.push(narrador.silencios) });
    narrador.narrar('Listo.', RESULTADO); // la reemplaza
    narrador.narrar('Toque la celda.', { alResolver: () => alQuitarlo.push(narrador.silencios) });
    narrador.olvidarPuntos();
    expect(narrador.silencios).toBe(0);
    narrador.callar();
    expect(narrador.silencios).toBe(1);
    expect(alQuitarlo.at(-1)).toBe(1);
  });

  it('`estaDiciendo` solo es true mientras la voz lo dice', () => {
    const { narrador, empezar, terminar } = montar('voz');
    narrador.narrar('Toque la celda.');
    expect(narrador.estaDiciendo('Toque la celda.')).toBe(false);
    empezar();
    expect(narrador.estaDiciendo('Toque la celda.')).toBe(true);
    expect(narrador.estaDiciendo('Otra cosa.')).toBe(false);
    terminar();
    expect(narrador.estaDiciendo('Toque la celda.')).toBe(false);
    const conLector = montar('lector').narrador;
    conLector.narrar('Toque la celda.');
    vi.advanceTimersByTime(200);
    expect(conLector.estaDiciendo('Toque la celda.')).toBe(false);
  });
});

describe('RF-44, casos 338, 393 y 425: un aviso que no se puede perder', () => {
  const NO_BAJO = 'La celda no confirmó que bajó.';
  const PROTEGIDO = { prioridad: 'aviso', elNombreLoEspera: true } as const;
  const INSISTE = { ...PROTEGIDO, esperaConOtros: true } as const;

  it.each([
    ['primero él', NO_BAJO, 'Su sesión venció.'],
    ['primero el otro', 'Su sesión venció.', NO_BAJO],
  ])('espera con otro protegido y se dicen los dos: %s', (_cual, uno, otro) => {
    const { narrador, dichas, terminar } = montar('voz');
    const opciones = (texto: string) => (texto === NO_BAJO ? INSISTE : PROTEGIDO);
    narrador.narrar('Ahora, los botones.');
    narrador.narrar(uno, opciones(uno));
    narrador.narrar(otro, opciones(otro));
    terminar();
    terminar();
    expect(dichas).toEqual(['Ahora, los botones.', uno, otro]);
  });

  it('tampoco corta al que ya suena', () => {
    const { narrador, dichas, terminar } = montar('voz');
    narrador.narrar('Su sesión venció.', PROTEGIDO);
    narrador.narrar(NO_BAJO, INSISTE);
    expect(dichas).toEqual(['Su sesión venció.']);
    terminar();
    expect(dichas).toEqual(['Su sesión venció.', NO_BAJO]);
  });

  it('entre dos avisos corrientes, o el mismo dos veces, vale el último', () => {
    const { narrador, dichas, terminar } = montar('voz');
    narrador.narrar('Ahora, los botones.');
    narrador.narrar(NO_BAJO, INSISTE);
    narrador.narrar(NO_BAJO, INSISTE);
    terminar();
    terminar();
    vi.advanceTimersByTime(100);
    expect(dichas).toEqual(['Ahora, los botones.', NO_BAJO]);
    narrador.narrar('Uno.', PROTEGIDO);
    narrador.narrar('Dos.', PROTEGIDO);
    expect(dichas.at(-1)).toBe('Dos.');
  });
});

describe('RF-44, caso 405: salir del módulo 0 sin perder un aviso', () => {
  const SESION = 'Su sesión venció.';
  const NO_BAJO = 'La celda no confirmó que bajó.';
  const ENTRADA = 'Módulo 1.';
  const PROTEGIDO = { prioridad: 'aviso', elNombreLoEspera: true } as const;
  const DEL_CERO = { delCajetin: true } as const;
  const ESPERA = { dejaTerminarElAviso: true } as const;
  const terminarTodo = ({ callada, empezar, terminar }: ReturnType<typeof montar>) => {
    for (let i = 0; i < 10; i += 1) {
      vi.advanceTimersByTime(0);
      if (callada()) return;
      empezar();
      terminar();
    }
  };

  it('retirarDelCajetin calla lo del módulo 0 y conserva lo demás que espera', () => {
    const todo = montar('voz');
    const { narrador, dichas, empezar, voz } = todo;
    const alTerminarDeOirse = vi.fn();
    const [deSesion, deConsigna] = [vi.fn(), vi.fn()];
    narrador.narrar('Resultado.', { ...RESULTADO, ...DEL_CERO, alTerminarDeOirse });
    empezar();
    narrador.narrar('Consigna.', { ...DEL_CERO, alResolver: deConsigna });
    narrador.narrar(SESION, { ...PROTEGIDO, alResolver: deSesion });
    narrador.retirarDelCajetin();
    expect(voz.callar).toHaveBeenCalled();
    expect(alTerminarDeOirse).toHaveBeenCalledExactlyOnceWith('cortado');
    expect(deConsigna).toHaveBeenCalledExactlyOnceWith(false);
    terminarTodo(todo);
    expect(dichas).toEqual(['Resultado.', SESION]);
    expect(deSesion).toHaveBeenCalledExactlyOnceWith(true);
  });

  it('retirarDelCajetin no toca lo que suena si no es del módulo 0', () => {
    const { narrador, dichas, empezar, callada } = montar('voz');
    narrador.narrar('Dispositivo listo.', CONEXION);
    empezar();
    narrador.narrar('Consigna.', DEL_CERO);
    narrador.retirarDelCajetin();
    expect(callada()).toBe(false);
    expect(dichas).toEqual(['Dispositivo listo.']);
  });

  it.each([
    ['sonando', [] as [string, OpcionesMensaje][]],
    ['detrás de un resultado', [['Resultado.', RESULTADO]]],
    ['detrás de una consigna', [['Consigna.', {}]]],
    ['detrás de la conexión', [['Dispositivo listo.', CONEXION]]],
  ] as [string, [string, OpcionesMensaje][]][])(
    'dejaTerminarElAviso: con el aviso %s, se oye entero y después la entrada',
    (_, antes) => {
      const todo = montar('voz');
      const { narrador, dichas, empezar } = todo;
      const alResolver = vi.fn();
      antes.forEach(([texto, opciones]) => narrador.narrar(texto, opciones));
      narrador.narrar(SESION, { ...PROTEGIDO, alResolver });
      empezar();
      narrador.narrar(ENTRADA, ESPERA);
      terminarTodo(todo);
      expect(dichas).toEqual([...antes.map(([texto]) => texto), SESION, ENTRADA]);
      expect(alResolver).toHaveBeenCalledExactlyOnceWith(true);
    },
  );

  it('dejaTerminarElAviso: también con el nombre de un control por delante', () => {
    const todo = montar('voz');
    const { narrador, dichas, empezar } = todo;
    narrador.narrar('Resultado.', { ...RESULTADO, ...DEL_CERO });
    empezar();
    narrador.narrar(SESION, PROTEGIDO);
    narrador.decirControl(() => 'Módulo 1, abierto');
    narrador.retirarDelCajetin();
    narrador.narrar(ENTRADA, ESPERA);
    terminarTodo(todo);
    expect(dichas.filter((texto) => texto !== 'Módulo 1, abierto')).toEqual([
      'Resultado.',
      SESION,
      ENTRADA,
    ]);
  });

  it('dejaTerminarElAviso: no espera a un aviso corriente, ni otra consigna al protegido', () => {
    const { narrador, dichas, empezar } = montar('voz');
    narrador.narrar('Corriente.', { prioridad: 'aviso' });
    empezar();
    narrador.narrar(ENTRADA, ESPERA);
    expect(dichas.at(-1)).toBe(ENTRADA);
    narrador.callar();
    narrador.narrar(SESION, PROTEGIDO);
    empezar();
    narrador.narrar('Escriba la a.');
    expect(dichas.at(-1)).toBe('Escriba la a.');
  });

  it('con el lector, el que todavía no llega a la región sale antes de la entrada', () => {
    const { narrador, region } = montar('lector');
    narrador.narrar(SESION, PROTEGIDO);
    narrador.narrar(ENTRADA, ESPERA);
    vi.advanceTimersByTime(2_000);
    expect(region).toEqual([SESION, ENTRADA]);
  });

  describe('el aviso de que la celda no bajó', () => {
    const DE_LA_CELDA = { ...PROTEGIDO, sobreLaCelda: true, esperaConOtros: true } as const;

    it('retirarDelCajetin, si salir mueve la celda: calla también su aviso y conserva otro que esperaba', () => {
      const todo = montar('voz');
      const { narrador, dichas, empezar, callada } = todo;
      const alResolver = vi.fn();
      narrador.narrar(NO_BAJO, DE_LA_CELDA);
      empezar();
      narrador.narrar(SESION, { ...PROTEGIDO, alResolver });
      narrador.retirarDelCajetin();
      expect(callada()).toBe(false);
      narrador.retirarDelCajetin({ mueveLaCelda: true });
      narrador.retirarInvitacion(); // la orden de bajarla: ya no corta nada
      expect(callada()).toBe(true);
      terminarTodo(todo);
      expect(dichas).toEqual([NO_BAJO, SESION]);
      expect(alResolver).toHaveBeenCalledExactlyOnceWith(true);
    });

    it('en otro momento, mover la celda descarta lo que esperaba: quien lo pidió lo repite después', () => {
      const { narrador, empezar } = montar('voz');
      const alResolver = vi.fn();
      narrador.narrar(NO_BAJO, DE_LA_CELDA);
      empezar();
      narrador.narrar(SESION, { ...PROTEGIDO, alResolver });
      narrador.retirarInvitacion();
      expect(alResolver).toHaveBeenCalledExactlyOnceWith(false);
    });

    it('si la celda no se mueve, deja terminar el aviso que suena, pero no una invitación', () => {
      const { narrador, empezar, callada, escrito } = montar('voz');
      narrador.narrar(NO_BAJO, DE_LA_CELDA);
      empezar();
      narrador.retirarInvitacion({ dejaTerminarElAviso: true });
      expect(callada()).toBe(false);
      expect(escrito().texto).toBe(NO_BAJO);
      narrador.callar();
      narrador.narrar('Toque la celda.', { sobreLaCelda: true });
      empezar();
      narrador.retirarInvitacion({ dejaTerminarElAviso: true });
      expect(callada()).toBe(true);
      expect(escrito().texto).toBe('');
    });
  });
});

describe('RF-44: el mensaje que presenta un sonido o cuenta como dicho', () => {
  it('340: el tono suena cuando le llega el turno a su texto, no sobre otra frase', () => {
    const { narrador, dichas, terminar } = montar('voz');
    const alLlegarSuTurno = vi.fn(() => 300);
    narrador.narrar('Correcto.', RESULTADO);
    narrador.narrar('Este sonido dice que acertó.', { alLlegarSuTurno });
    expect(alLlegarSuTurno).not.toHaveBeenCalled();
    terminar();
    expect(alLlegarSuTurno).toHaveBeenCalledOnce();
    expect(dichas).toEqual(['Correcto.']);
    vi.advanceTimersByTime(300);
    expect(dichas).toEqual(['Correcto.', 'Este sonido dice que acertó.']);
    expect(alLlegarSuTurno).toHaveBeenCalledOnce();
  });

  it('341: con el lector, el texto llega a la región después del tono', () => {
    const { narrador, region } = montar('lector');
    narrador.narrar('Este sonido dice que acertó.', { alLlegarSuTurno: () => 300 });
    vi.advanceTimersByTime(299);
    expect(region).toEqual([]);
    vi.advanceTimersByTime(1);
    expect(region).toEqual(['Este sonido dice que acertó.']);
  });

  it('340: si algo lo reemplaza antes de su turno, el tono no suena', () => {
    const { narrador, terminar } = montar('voz');
    const alLlegarSuTurno = vi.fn(() => 300);
    narrador.narrar('Correcto.', RESULTADO);
    narrador.narrar('Este sonido dice que acertó.', { alLlegarSuTurno });
    narrador.narrar('Para continuar, pulse Confirmar.');
    terminar();
    expect(alLlegarSuTurno).not.toHaveBeenCalled();
  });

  it('406: cuenta como publicado al llegar a la región', () => {
    const { narrador } = montar('lector');
    const alPublicar = vi.fn();
    narrador.narrar('Este es el punto uno.', { alPublicar });
    expect(alPublicar).not.toHaveBeenCalled();
    vi.advanceTimersByTime(60);
    expect(alPublicar).toHaveBeenCalledOnce();
  });

  it('406: con la voz, al empezar a sonar; si falla, cuando queda escrito', () => {
    const { narrador, empezar, terminar, fallar, escrito } = montar('voz');
    const alPublicar = vi.fn();
    narrador.narrar('Uno.', { alPublicar });
    expect(alPublicar).not.toHaveBeenCalled();
    empezar();
    terminar();
    expect(alPublicar).toHaveBeenCalledOnce();
    const alFallar = vi.fn();
    narrador.narrar('Dos.', { alPublicar: alFallar });
    fallar();
    expect(alFallar).toHaveBeenCalledOnce();
    expect(escrito().texto).toBe('Dos.');
  });

  it('406: si otro lo reemplaza antes, no se publicó', () => {
    const { narrador, empezar } = montar('voz');
    const alPublicar = vi.fn();
    narrador.narrar('Uno.', { alPublicar });
    narrador.narrar('Dos.');
    empezar();
    expect(alPublicar).not.toHaveBeenCalled();
  });
});

describe('RF-44: cuándo ya no se oye nada (casos 326 y 439)', () => {
  it('con la voz, hasta que termina todo lo que espera', () => {
    const { narrador, empezar, terminar } = montar('voz');
    expect(narrador.yaNoSeOye).toBe(true);
    narrador.narrar('Correcto.', RESULTADO);
    narrador.narrar('Escriba la be.');
    empezar();
    expect(narrador.yaNoSeOye).toBe(false);
    terminar();
    empezar();
    expect(narrador.yaNoSeOye).toBe(false);
    terminar();
    expect(narrador.yaNoSeOye).toBe(true);
  });

  it('con el lector, lo que se calcula que tarda en leerlo: 70 ms por letra, y mínimo 700', () => {
    const { narrador } = montar('lector');
    narrador.narrar('x'.repeat(100));
    expect(narrador.yaNoSeOye).toBe(false);
    vi.advanceTimersByTime(60 + 6_999);
    expect(narrador.yaNoSeOye).toBe(false);
    vi.advanceTimersByTime(1);
    expect(narrador.yaNoSeOye).toBe(true);
    narrador.narrar('Uno');
    vi.advanceTimersByTime(60 + 699);
    expect(narrador.yaNoSeOye).toBe(false);
    vi.advanceTimersByTime(1);
    expect(narrador.yaNoSeOye).toBe(true);
  });
});

describe('RF-44: cómo terminó de oírse un mensaje', () => {
  const TEXTO = 'Toque el punto 1 de la celda.';
  const LECTURA_MS = 70 * TEXTO.length;

  /** Narra `TEXTO` y anota cada aviso, junto con lo que el narrador ya había dicho entonces. */
  function montarConAviso(modo: ModoNarracion, opciones: OpcionesMensaje = {}) {
    const partes = montar(modo);
    const avisos: string[] = [];
    const alTerminarDeOirse = vi.fn((como: string) => {
      avisos.push(`${como} tras ${partes.dichas.at(-1) ?? 'nada'}`);
    });
    partes.narrador.narrar(TEXTO, { ...opciones, alTerminarDeOirse });
    return { ...partes, alTerminarDeOirse, avisos };
  }

  it('con la voz, avisa al terminar ese mensaje, cuando ya se dice el que esperaba', () => {
    const { narrador, empezar, terminar, alTerminarDeOirse, avisos } = montarConAviso('voz');
    empezar();
    narrador.narrar('La sesión va a vencer.', { prioridad: 'aviso' });
    vi.advanceTimersByTime(LECTURA_MS * 2);
    expect(alTerminarDeOirse).not.toHaveBeenCalled();
    terminar();
    expect(avisos).toEqual(['terminó tras La sesión va a vencer.']);
    terminar();
    vi.advanceTimersByTime(LECTURA_MS * 2);
    expect(alTerminarDeOirse).toHaveBeenCalledOnce();
  });

  it.each([
    ['antes de sonar', false],
    ['a mitad de la frase', true],
  ])('si la voz falla %s, cuenta el tiempo del lector desde la falla', (_, empezo) => {
    const { empezar, fallar, alTerminarDeOirse } = montarConAviso('voz');
    if (empezo) empezar();
    vi.advanceTimersByTime(1_000);
    fallar();
    vi.advanceTimersByTime(LECTURA_MS - 1);
    expect(alTerminarDeOirse).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(alTerminarDeOirse).toHaveBeenCalledExactlyOnceWith('terminó');
  });

  it('con el lector, cuenta 70 ms por letra desde que llega a la región', () => {
    const { region, alTerminarDeOirse } = montarConAviso('lector');
    vi.advanceTimersByTime(60);
    expect(region).toEqual([TEXTO]);
    vi.advanceTimersByTime(LECTURA_MS - 1);
    expect(alTerminarDeOirse).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(alTerminarDeOirse).toHaveBeenCalledExactlyOnceWith('terminó');
  });

  it('con el lector, un texto corto cuenta 700 ms', () => {
    const { narrador } = montar('lector');
    const alTerminarDeOirse = vi.fn();
    narrador.narrar('Sí.', { alTerminarDeOirse });
    vi.advanceTimersByTime(60 + 699);
    expect(alTerminarDeOirse).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(alTerminarDeOirse).toHaveBeenCalledExactlyOnceWith('terminó');
  });

  it('con la voz, otro mensaje lo corta: avisa enseguida, cuando el otro ya se dice', () => {
    const { narrador, empezar, terminar, alTerminarDeOirse, avisos } = montarConAviso('voz');
    empezar();
    narrador.narrar('Se desconectó.', CONEXION);
    expect(avisos).toEqual(['cortado tras Se desconectó.']);
    terminar();
    expect(alTerminarDeOirse).toHaveBeenCalledOnce();
  });

  it.each([60, 60 + 600])(
    'con el lector, otro mensaje a los %i ms no lo corta: el tiempo sigue',
    (cuando) => {
      const { narrador, alTerminarDeOirse } = montarConAviso('lector');
      vi.advanceTimersByTime(cuando);
      narrador.narrar('Se desconectó.', CONEXION);
      vi.advanceTimersByTime(60 + LECTURA_MS - cuando - 1);
      expect(alTerminarDeOirse).not.toHaveBeenCalled();
      vi.advanceTimersByTime(1);
      expect(alTerminarDeOirse).toHaveBeenCalledExactlyOnceWith('terminó');
    },
  );

  it('tras una falla de la voz, otro mensaje no lo corta: el tiempo sigue', () => {
    const { narrador, empezar, fallar, alTerminarDeOirse } = montarConAviso('voz');
    empezar();
    fallar();
    narrador.narrar('Se desconectó.', CONEXION);
    vi.advanceTimersByTime(LECTURA_MS - 1);
    expect(alTerminarDeOirse).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(alTerminarDeOirse).toHaveBeenCalledExactlyOnceWith('terminó');
  });

  describe.each([
    ['callar', (narrador: Narrador) => narrador.callar()],
    ['cambiar al lector', (narrador: Narrador) => narrador.cambiarModo('lector')],
    ['cambiar a la voz', (narrador: Narrador) => narrador.cambiarModo('voz')],
  ])('%s', (_, detener) => {
    it('corta lo que dice la voz: avisa enseguida', () => {
      const { narrador, empezar, alTerminarDeOirse } = montarConAviso('voz');
      empezar();
      detener(narrador);
      expect(alTerminarDeOirse).toHaveBeenCalledExactlyOnceWith('cortado');
    });

    it('corta el tiempo que ya corría, con el lector', () => {
      const { narrador, alTerminarDeOirse } = montarConAviso('lector');
      vi.advanceTimersByTime(60 + 600);
      detener(narrador);
      expect(alTerminarDeOirse).toHaveBeenCalledExactlyOnceWith('cortado');
      vi.advanceTimersByTime(LECTURA_MS);
      expect(alTerminarDeOirse).toHaveBeenCalledOnce();
    });

    it('corta el tiempo que ya corría, tras una falla de la voz', () => {
      const { narrador, fallar, alTerminarDeOirse } = montarConAviso('voz');
      fallar();
      detener(narrador);
      expect(alTerminarDeOirse).toHaveBeenCalledExactlyOnceWith('cortado');
      vi.advanceTimersByTime(LECTURA_MS);
      expect(alTerminarDeOirse).toHaveBeenCalledOnce();
    });
  });

  it('al callar todo, `silencios` ya subió cuando avisa', () => {
    const { narrador, empezar } = montar('voz');
    const vistos: number[] = [];
    narrador.narrar(TEXTO, { alTerminarDeOirse: () => vistos.push(narrador.silencios) });
    empezar();
    narrador.callar();
    expect(vistos).toEqual([1]);
  });

  it.each<[string, OpcionesMensaje, (narrador: Narrador) => void]>([
    ['retirar', {}, (narrador) => narrador.retirar(TEXTO)],
    ['retirarInvitacion', { sobreLaCelda: true }, (narrador) => narrador.retirarInvitacion()],
    ['retirarConsigna', { sobreElObjetivo: true }, (narrador) => narrador.retirarConsigna()],
    ['decirControl', {}, (narrador) => narrador.decirControl(() => 'Siguiente, botón')],
  ])('con la voz, %s también lo corta', (_, opciones, cortar) => {
    const { narrador, empezar, alTerminarDeOirse } = montarConAviso('voz', opciones);
    empezar();
    cortar(narrador);
    expect(alTerminarDeOirse).toHaveBeenCalledExactlyOnceWith('cortado');
  });

  it.each<ModoNarracion>(['voz', 'lector'])(
    'en modo %s no avisa si lo quitan antes de publicarse: eso lo dice `alResolver`',
    (modo) => {
      const alResolver = vi.fn();
      const { narrador, alTerminarDeOirse } = montarConAviso(modo, { alResolver });
      narrador.narrar('Se desconectó.', CONEXION);
      narrador.callar();
      vi.advanceTimersByTime(LECTURA_MS * 2);
      expect(alResolver).toHaveBeenCalledExactlyOnceWith(false);
      expect(alTerminarDeOirse).not.toHaveBeenCalled();
    },
  );

  it('con la voz, el nombre de un control no lo corta si todavía no suena: sale después', () => {
    const { narrador, empezar, terminar, alTerminarDeOirse, avisos } = montarConAviso('voz');
    narrador.decirControl(() => 'Siguiente, botón');
    empezar();
    terminar();
    expect(alTerminarDeOirse).not.toHaveBeenCalled();
    empezar();
    terminar();
    expect(avisos).toEqual([`terminó tras ${TEXTO}`]);
  });

  it('se puede narrar desde el aviso: no se cruza con lo que ya seguía', () => {
    const { narrador, dichas, empezar, terminar } = montar('voz');
    narrador.narrar(TEXTO, { alTerminarDeOirse: () => narrador.narrar('Escriba la a.') });
    empezar();
    narrador.narrar('Se desconectó.', CONEXION);
    terminar();
    expect(dichas).toEqual([TEXTO, 'Se desconectó.', 'Escriba la a.']);
  });

  it.each<[string, OpcionesMensaje, (narrador: Narrador) => void]>([
    ['otro mensaje', {}, (narrador) => narrador.narrar('Se desconectó.', CONEXION)],
    ['retirar', {}, (narrador) => narrador.retirar(TEXTO)],
    ['retirarInvitacion', { sobreLaCelda: true }, (narrador) => narrador.retirarInvitacion()],
    ['retirarConsigna', { sobreElObjetivo: true }, (narrador) => narrador.retirarConsigna()],
    ['decirControl', {}, (narrador) => narrador.decirControl(() => 'Siguiente, botón')],
    ['callar', {}, (narrador) => narrador.callar()],
    ['cambiar a la voz', {}, (narrador) => narrador.cambiarModo('voz')],
  ])('lo que se narra desde el aviso al cortarlo %s ocupa su lugar', (_, opciones, cortar) => {
    const { narrador, dichas, empezar, callada } = montar('voz');
    const alResolver = vi.fn();
    narrador.narrar(TEXTO, {
      ...opciones,
      alTerminarDeOirse: () => narrador.narrar('Correcto.', { ...CONEXION, alResolver }),
    });
    empezar();
    cortar(narrador);
    vi.advanceTimersByTime(0);
    expect(dichas.at(-1)).toBe('Correcto.');
    expect(callada()).toBe(false);
    empezar();
    narrador.narrar('Escriba la a.');
    vi.advanceTimersByTime(LECTURA_MS);
    expect(dichas.at(-1)).toBe('Correcto.');
    expect(alResolver).toHaveBeenCalledExactlyOnceWith(true);
  });

  it('sin modo elegido cuenta como con el lector: todo sale por la región', () => {
    const { narrador } = montar(null);
    const alTerminarDeOirse = vi.fn();
    narrador.narrar(TEXTO, { alTerminarDeOirse });
    vi.advanceTimersByTime(60 + LECTURA_MS - 1);
    expect(alTerminarDeOirse).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(alTerminarDeOirse).toHaveBeenCalledExactlyOnceWith('terminó');
  });

  it('si no hay voz en español, cuenta el tiempo del lector desde que se supo', () => {
    const { fallar, alTerminarDeOirse } = montarConAviso('voz');
    vi.advanceTimersByTime(2_000);
    fallar('sin voz');
    vi.advanceTimersByTime(LECTURA_MS - 1);
    expect(alTerminarDeOirse).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(alTerminarDeOirse).toHaveBeenCalledExactlyOnceWith('terminó');
  });

  it.each([
    ['más corto', 'Toque el punto 1.'],
    ['más largo', `${TEXTO} Pida ayuda si no lo encuentra.`],
  ])('si la voz no llega a sonar y queda escrito un texto %s, cuenta el que quedó', (_, otro) => {
    const { fallar, escrito, alTerminarDeOirse } = montarConAviso('voz', { siNoSuena: otro });
    fallar();
    expect(escrito().texto).toBe(otro);
    vi.advanceTimersByTime(70 * otro.length - 1);
    expect(alTerminarDeOirse).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(alTerminarDeOirse).toHaveBeenCalledExactlyOnceWith('terminó');
  });

  it('si la voz falla a mitad de la frase, queda escrito el texto entero y cuenta ese', () => {
    const { empezar, fallar, escrito, alTerminarDeOirse } = montarConAviso('voz', {
      siNoSuena: 'Toque.',
    });
    empezar();
    fallar();
    expect(escrito().texto).toBe(TEXTO);
    vi.advanceTimersByTime(LECTURA_MS - 1);
    expect(alTerminarDeOirse).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(alTerminarDeOirse).toHaveBeenCalledExactlyOnceWith('terminó');
  });

  it('con la voz, el mismo texto dos veces seguidas avisa por separado: cortado y terminó', () => {
    const { narrador, empezar, terminar } = montar('voz');
    const avisos: string[] = [];
    narrador.narrar(TEXTO, { alTerminarDeOirse: (como) => avisos.push(`primero ${como}`) });
    empezar();
    narrador.narrar(TEXTO, { alTerminarDeOirse: (como) => avisos.push(`segundo ${como}`) });
    expect(avisos).toEqual(['primero cortado']);
    empezar();
    terminar();
    expect(avisos).toEqual(['primero cortado', 'segundo terminó']);
  });

  it('con el lector, el mismo texto dos veces seguidas avisa por separado, cada uno a su hora', () => {
    const { narrador, region } = montar('lector');
    const avisos: string[] = [];
    narrador.narrar(TEXTO, { alTerminarDeOirse: (como) => avisos.push(`primero ${como}`) });
    vi.advanceTimersByTime(60 + 600);
    narrador.narrar(TEXTO, { alTerminarDeOirse: (como) => avisos.push(`segundo ${como}`) });
    vi.advanceTimersByTime(LECTURA_MS - 600);
    expect(region).toEqual([TEXTO, TEXTO]);
    expect(avisos).toEqual(['primero terminó']);
    vi.advanceTimersByTime(600 + 60 - 1);
    expect(avisos).toEqual(['primero terminó']);
    vi.advanceTimersByTime(1);
    expect(avisos).toEqual(['primero terminó', 'segundo terminó']);
  });

  it.each<ModoNarracion>(['voz', 'lector'])(
    'en modo %s no avisa si otro lo reemplaza mientras esperaba en la cola',
    (modo) => {
      const { narrador, dichas, region, empezar, terminar } = montar(modo);
      const alTerminarDeOirse = vi.fn();
      const alResolver = vi.fn();
      narrador.narrar('Se desconectó.', CONEXION);
      if (modo === 'voz') empezar();
      narrador.narrar(TEXTO, { alTerminarDeOirse, alResolver });
      narrador.narrar('Escriba la a.');
      expect(alResolver).toHaveBeenCalledExactlyOnceWith(false);
      if (modo === 'voz') terminar();
      vi.advanceTimersByTime(LECTURA_MS * 2);
      expect(modo === 'voz' ? dichas : region).toEqual(['Se desconectó.', 'Escriba la a.']);
      expect(alTerminarDeOirse).not.toHaveBeenCalled();
    },
  );

  it('con la voz, lo que se narra al terminar respeta la cola: espera al resultado que seguía', () => {
    const { narrador, dichas, empezar, terminar } = montar('voz');
    narrador.narrar('Se desconectó.', {
      ...CONEXION,
      alTerminarDeOirse: () => narrador.narrar('Escriba la a.'),
    });
    empezar();
    narrador.narrar('Correcto.', RESULTADO);
    narrador.narrar('La sesión va a vencer.', { prioridad: 'aviso', elNombreLoEspera: true });
    for (let i = 0; i < 3; i += 1) terminar();
    expect(dichas).toEqual(['Se desconectó.', 'Correcto.', 'Escriba la a.']);
  });

  it('con el lector, lo que se narra al terminar respeta la cola: espera al resultado que seguía', () => {
    const { narrador, region } = montar('lector');
    narrador.narrar('Listo.', {
      ...CONEXION,
      alTerminarDeOirse: () => narrador.narrar('Escriba la a.'),
    });
    narrador.narrar('Correcto.', RESULTADO);
    narrador.narrar('Otra consigna.');
    vi.advanceTimersByTime(60 + 700); // «Correcto.» ya salió y «Otra consigna.» espera
    expect(region).toEqual(['Listo.', 'Correcto.']);
    vi.advanceTimersByTime(5_000);
    expect(region).toEqual(['Listo.', 'Correcto.', 'Escriba la a.']);
  });

  /** Un mensaje que ya llegó a la persona y se supone leyendo: no hay nada que la voz pueda cortar. */
  const SE_SUPONE_LEYENDO: [string, ModoNarracion, (p: ReturnType<typeof montar>) => void][] = [
    ['con el lector', 'lector', () => vi.advanceTimersByTime(60)],
    ['tras una falla de la voz', 'voz', ({ fallar }) => fallar()],
  ];

  describe.each(SE_SUPONE_LEYENDO)('lo que se supone leyendo, %s', (_, modo, publicar) => {
    describe.each<[string, OpcionesMensaje, (narrador: Narrador) => void]>([
      ['retirar', {}, (narrador) => narrador.retirar(TEXTO)],
      ['retirarInvitacion', { sobreLaCelda: true }, (narrador) => narrador.retirarInvitacion()],
      ['retirarConsigna', { sobreElObjetivo: true }, (narrador) => narrador.retirarConsigna()],
    ])('%s', (_nombre, opciones, retirar) => {
      it('lo corta: avisa enseguida y una sola vez', () => {
        const partes = montarConAviso(modo, opciones);
        publicar(partes);
        vi.advanceTimersByTime(600);
        retirar(partes.narrador);
        expect(partes.alTerminarDeOirse).toHaveBeenCalledExactlyOnceWith('cortado');
        vi.advanceTimersByTime(LECTURA_MS);
        expect(partes.alTerminarDeOirse).toHaveBeenCalledOnce();
      });

      it.each([
        ['esté por salir', false],
        ['ya se diga', true],
      ])('lo corta aunque otro %s, y ese no se corta', (_cuando, yaSeDice) => {
        const partes = montarConAviso(modo, opciones);
        const { narrador, dichas, region, callada, alTerminarDeOirse } = partes;
        const salir = () => (modo === 'voz' ? partes.empezar() : vi.advanceTimersByTime(60));
        publicar(partes);
        const alResolver = vi.fn();
        const finDelOtro = vi.fn();
        const otro = { ...RESULTADO, alResolver, alTerminarDeOirse: finDelOtro };
        narrador.narrar('Correcto.', otro);
        if (yaSeDice) salir();
        retirar(narrador);
        expect(alTerminarDeOirse).toHaveBeenCalledExactlyOnceWith('cortado');
        if (modo === 'voz') expect(callada()).toBe(false);
        if (!yaSeDice) {
          expect(alResolver).not.toHaveBeenCalled();
          salir();
        }
        expect(alResolver).toHaveBeenCalledExactlyOnceWith(true);
        if (modo === 'voz') partes.terminar();
        else vi.advanceTimersByTime(700);
        expect(finDelOtro).toHaveBeenCalledExactlyOnceWith('terminó');
        expect((modo === 'voz' ? dichas : region).filter((t) => t === 'Correcto.')).toHaveLength(1);
      });

      it('no toca al que no le corresponde: ese termina a su hora', () => {
        const partes = montar(modo);
        const alTerminarDeOirse = vi.fn();
        partes.narrador.narrar('Otro mensaje cualquiera.', { alTerminarDeOirse });
        publicar(partes);
        retirar(partes.narrador);
        expect(alTerminarDeOirse).not.toHaveBeenCalled();
        vi.advanceTimersByTime(70 * 'Otro mensaje cualquiera.'.length);
        expect(alTerminarDeOirse).toHaveBeenCalledExactlyOnceWith('terminó');
      });

      it('se puede narrar desde el aviso: sale una sola vez', () => {
        const partes = montar(modo);
        const { narrador, dichas, region } = partes;
        const alTerminarDeOirse = () => narrador.narrar('Escriba la a.');
        narrador.narrar(TEXTO, { ...opciones, alTerminarDeOirse });
        publicar(partes);
        retirar(narrador);
        vi.advanceTimersByTime(LECTURA_MS * 2);
        const salieron = modo === 'voz' ? dichas : region;
        expect(salieron).toEqual([TEXTO, 'Escriba la a.']);
      });
    });

    it('al callar todo, `silencios` ya subió cuando avisa', () => {
      const partes = montar(modo);
      const vistos: number[] = [];
      const alTerminarDeOirse = () => vistos.push(partes.narrador.silencios);
      partes.narrador.narrar(TEXTO, { alTerminarDeOirse });
      publicar(partes);
      partes.narrador.callar();
      expect(vistos).toEqual([1]);
    });
  });

  it('con el lector, retirar uno con otro en la cola lo corta una sola vez', () => {
    const { narrador, alTerminarDeOirse } = montarConAviso('lector');
    narrador.narrar('La sesión va a vencer.', { prioridad: 'aviso' });
    vi.advanceTimersByTime(60); // ya se publicó, y sigue siendo el actual hasta que salga el otro
    narrador.retirar(TEXTO);
    vi.advanceTimersByTime(LECTURA_MS * 2);
    expect(alTerminarDeOirse).toHaveBeenCalledExactlyOnceWith('cortado');
  });

  it.each<[string, (narrador: Narrador) => void]>([
    ['callar', (narrador) => narrador.callar()],
    ['cambiar al lector', (narrador) => narrador.cambiarModo('lector')],
  ])('%s avisa a todos en el orden en que se dijeron: el que sonaba, al final', (_, detener) => {
    const { narrador, fallar, empezar } = montar('voz');
    const avisos: string[] = [];
    for (const texto of ['Uno.', 'Dos.', 'Tres.']) {
      narrador.narrar(texto, { alTerminarDeOirse: (como) => avisos.push(`${texto} ${como}`) });
      if (texto === 'Tres.') empezar();
      else fallar();
    }
    detener(narrador);
    vi.advanceTimersByTime(5_000);
    expect(avisos).toEqual(['Uno. cortado', 'Dos. cortado', 'Tres. cortado']);
  });

  it('con el lector, callar corta todas las lecturas a la vez, también si un aviso vuelve a callar', () => {
    const { narrador } = montar('lector');
    const avisos: string[] = [];
    for (const texto of ['Uno.', 'Dos.']) {
      narrador.narrar(texto, {
        alTerminarDeOirse: (como) => {
          avisos.push(`${texto} ${como}`);
          narrador.callar();
        },
      });
      vi.advanceTimersByTime(60);
    }
    narrador.callar();
    vi.advanceTimersByTime(5_000);
    expect(avisos).toEqual(['Uno. cortado', 'Dos. cortado']);
  });
});

describe('RF-44, P73: con el lector, lo escrito dura 500 ms antes de lo que lo sigue', () => {
  const SIGUE = { dejaTomarLoEscrito: true };

  it('lo que sigue a un mensaje recién escrito no lo borra antes', () => {
    const { narrador, region, escrito } = montar('lector');
    narrador.narrar('Marcó el punto cinco.', RESULTADO);
    vi.advanceTimersByTime(61);
    narrador.narrar('Toque la celda.', SIGUE);
    vi.advanceTimersByTime(490);
    expect(escrito().region).toBe('Marcó el punto cinco.');
    vi.advanceTimersByTime(80);
    expect(region).toEqual(['Marcó el punto cinco.', 'Toque la celda.']);
  });

  it('si ya pasó ese tiempo, sale enseguida', () => {
    const { narrador, region } = montar('lector');
    narrador.narrar('Marcó el punto cinco.');
    vi.advanceTimersByTime(600);
    narrador.narrar('Toque la celda.', SIGUE);
    vi.advanceTimersByTime(60);
    expect(region.at(-1)).toBe('Toque la celda.');
  });

  it('mientras espera lo reemplaza otro mensaje, y avisa que no salió', () => {
    const { narrador, region } = montar('lector');
    const alResolver = vi.fn();
    narrador.narrar('Marcó el punto cinco.');
    vi.advanceTimersByTime(61);
    narrador.narrar('Toque la celda.', { ...SIGUE, alResolver });
    vi.advanceTimersByTime(100);
    narrador.narrar('Dispositivo desconectado.', CONEXION);
    expect(alResolver).toHaveBeenCalledExactlyOnceWith(false);
    vi.advanceTimersByTime(2_000);
    expect(region).toEqual(['Marcó el punto cinco.', 'Dispositivo desconectado.']);
  });

  it('con la voz no espera: ahí se sabe cuándo termina', () => {
    const { narrador, dichas } = montar('voz');
    narrador.narrar('Marcó el punto cinco.');
    narrador.narrar('Toque la celda.', SIGUE);
    expect(dichas.at(-1)).toBe('Toque la celda.');
  });
});
