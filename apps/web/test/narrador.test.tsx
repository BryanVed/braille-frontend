// RF-18: qué mensaje suena, cuál espera y cuál se descarta. Los nombres P y C son los de los casos
// aprobados. Orden de urgencia: conexión, resultado, consigna.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Narrador, type Escrito } from '../src/narracion/narrador';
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
