// RF-35 y RF-18: al elegir otra letra para escribir, se borra el último mensaje escrito si da la respuesta.
// Los números son los de los casos aprobados. Qué cancela un borrado en espera, al milisegundo, se comprueba
// en `narrador.test.tsx`.
import { cleanup, fireEvent, screen } from '@testing-library/react';
import axe from 'axe-core';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { FirmwareFalso } from '@braille/device/pruebas';
import {
  MASCARAS_A_J,
  adelantar,
  conElRelojQuieto,
  emitirAcorde,
  registrarCadaAnuncio,
  usarRelojSimulado,
} from './ayudas';
import {
  MARCADOS,
  cambiarOpciones,
  confirmar,
  enviarVirtual,
  escribiendo,
  escribiendoConVoz,
  fallar,
  listaDeLetras,
  ordenes,
  pasar,
  presionar,
  pulsar,
} from './ayudas-escritura';
import { PRESENTAR, SIGUIENTE, boton, cerrarLetra, escribir } from './ayudas-modulo';
import { escribiendoAna, vencer } from './ayudas-sesion';
import { instalarAudio } from './audio-falso';
import { SintesisFalsa, instalarSintesis } from './sintesis-falsa';
import { FALLO_LA_VOZ, SESION_CERRADA } from '../src/narracion/guion';

vi.setConfig({ testTimeout: 30_000 });
usarRelojSimulado();

const MOSTRAR = 'Mostrar en la celda';
const REPETIR = 'Repetir instrucción';
const LA_CE = 'La ce: puntos 1 y 4. Tóquela y luego escríbala.';
const ERROR = 'Escribió la be. Sobró el punto 2.';
const INVITACION = /^Esta es la a\. Toque la celda y compare\./;
const ACIERTO = 'Correcto: la a. Ahora escriba la be.';
const JOTA = /^Letra 10 de 10\. Toque la celda\. Esta es la jota/;
const NO_BAJO = 'La celda no confirmó que bajó. Puede seguir escribiendo.';
/** Más de lo que tardan en salir dos mensajes seguidos, y más que la espera del borrado. */
const LEIDO_MS = 1_050;

afterEach(() => {
  cleanup();
  localStorage.clear();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

type Contexto = Awaited<ReturnType<typeof escribiendo>>;

const region = () => screen.getByRole('status').textContent;
/** Con la voz del sitio, lo que se dice queda escrito en este párrafo. */
const parrafo = () => document.querySelector('p.anuncio')?.textContent ?? '';
/** Elige la letra en el acto, sin que pase el tiempo. */
const elegir = (letra: string) => fireEvent.change(listaDeLetras(), { target: { value: letra } });

async function pedir(nombre: string | RegExp) {
  fireEvent.click(boton(nombre));
  await pasar(LEIDO_MS);
}
/** Se dicta la ce y se levanta en la celda: queda escrito con qué puntos se escribe. */
async function mostrarLaCe() {
  const contexto = await escribiendo();
  elegir('c');
  await pedir(MOSTRAR);
  expect(region()).toBe(LA_CE);
  return contexto;
}
/** Con la a dictada se escribe la be. Desde aquí la celda solo responde cuando la prueba lo ordena. */
async function escribirMal(falso: FirmwareFalso, ...puntos: number[]) {
  await pulsar(falso, ...puntos);
  await adelantar(200); // termina de bajar lo que estuviera arriba
  falso.recibidos.length = 0;
  cambiarOpciones(falso, { responderAck: false });
  await cerrarLetra();
}
async function equivocarse<T extends Contexto>(contexto: T): Promise<T> {
  await escribirMal(contexto.falso, 1, 2);
  return contexto;
}
/** Y la celda ya muestra la a, con la invitación leída. */
async function comparando() {
  const contexto = await equivocarse(await escribiendo());
  await confirmar(contexto.falso);
  await pasar(LEIDO_MS);
  expect(region()).toMatch(INVITACION);
  return contexto;
}
/** Avanza de a poco hasta que se cumpla. */
async function hasta(cumple: () => boolean) {
  for (let i = 0; i < 250 && !cumple(); i += 1) await adelantar(20);
  expect(cumple()).toBe(true);
}
/** La letra se cerró con error, el tono ya suena y el texto todavía no sale. */
async function conElErrorPendiente(hacer: (contexto: Contexto) => Promise<void>) {
  const audio = instalarAudio();
  const contexto = await escribiendo();
  await pulsar(contexto.falso, 1, 2);
  await adelantar(200);
  cambiarOpciones(contexto.falso, { responderAck: false });
  await conElRelojQuieto(async () => {
    await hasta(() => screen.queryByText(MARCADOS) === null);
    expect(audio.sonidos.at(-1)).toBe('otra vez');
    expect(contexto.anuncios).toEqual([]);
    await hacer(contexto);
  });
  return contexto;
}
/** El error acaba de llegar a la región. */
async function conElErrorReciente(hacer: (contexto: Contexto) => Promise<void>) {
  const contexto = await escribiendo();
  await pulsar(contexto.falso, 1, 2);
  await adelantar(200);
  cambiarOpciones(contexto.falso, { responderAck: false });
  await conElRelojQuieto(async () => {
    await hasta(() => region() === ERROR);
    await hacer(contexto);
  });
  return contexto;
}

describe('RF-35: con el lector, elegir otra letra borra lo que da la respuesta', () => {
  it('283: la letra que se mostró en la celda', async () => {
    await mostrarLaCe();
    elegir('d');
    expect(region()).toBe('');
  });

  it.each([
    ['a la jota', ['j']],
    ['a la de y otra vez a la ce', ['d', 'c']],
  ])('284: se borra con el primer cambio y no reaparece: %s', async (_caso, letras) => {
    const { anuncios } = await mostrarLaCe();
    const dichos = [...anuncios];
    for (const letra of letras) {
      elegir(letra);
      expect(region()).toBe('');
      await pasar(LEIDO_MS);
      expect(region()).toBe('');
    }
    expect(anuncios).toEqual(dichos);
  });

  it.each([
    ['invertida', 'a', [4], 'Marcó el punto 4. Es la a, pero invertida.'],
    ['falta', 'c', [1], 'Escribió la a. Faltó el punto 4.'],
    ['sobra', 'a', [1, 2], ERROR],
    ['falta y sobra', 'c', [1, 2], 'Escribió la be. Faltó el punto 4 y sobró el punto 2.'],
  ] as const)('285: un error ya leído: %s', async (_clase, dictada, puntos, texto) => {
    const { falso, anuncios } = await escribiendo();
    if (dictada !== 'a') elegir(dictada);
    await escribirMal(falso, ...puntos);
    await pasar(LEIDO_MS);
    expect(region()).toBe(texto);

    elegir('f');
    expect(region()).toBe('');
    await confirmar(falso);
    await pasar(LEIDO_MS);

    expect(region()).toBe('');
    expect(anuncios).toEqual([texto]); // la invitación no llega
  });

  it('286: la invitación a comparar', async () => {
    await comparando();
    elegir('f');
    expect(region()).toBe('');
  });

  it('287: una letra presentada con su forma', async () => {
    await escribiendo();
    await pedir(PRESENTAR);
    expect(region()).toMatch(JOTA);
    elegir('c');
    expect(region()).toBe('');
  });

  it('288: también una presentada que no tiene forma', async () => {
    await escribiendo();
    await pedir(SIGUIENTE);
    await pedir(SIGUIENTE);
    await pedir(PRESENTAR);
    expect(region()).toBe('Letra 2 de 10. Toque la celda. Esta es la be.');
    elegir('c');
    expect(region()).toBe('');
  });

  it('289: el número de un punto; si el botón sigue presionado, el visor todavía lo muestra', async () => {
    const { falso } = await escribiendo();
    await pasar(LEIDO_MS);
    await presionar(falso, 1);
    await pasar(LEIDO_MS);
    expect(region()).toBe('Uno');

    elegir('c');

    expect(region()).toBe('');
    expect(screen.getByText(MARCADOS).textContent).toMatch(/punto 1\b/);
  });

  it.each(['Levantar en la celda', 'Levantar el punto 4'])(
    '290: en desarrollo, lo que se levantó con «%s»',
    async (nombre) => {
      await escribiendo({}, true);
      await pedir(nombre);
      expect(region()).toMatch(/punto.* Ya puede tocar la celda\.$/i);
      elegir('c');
      expect(region()).toBe('');
    },
  );
});

describe('RF-18: con el lector, el borrado no corta lo que sale', () => {
  it.each([
    ['otra', 'd'],
    ['la primera', 'a'],
  ])(
    '291: un error que espera a su tono sale completo, y se borra al elegir %s',
    async (_cual, despues) => {
      const { anuncios } = await conElErrorPendiente(async () => {
        elegir('c');
        await pasar(LEIDO_MS);
        expect(region()).toBe(ERROR);
        await pasar(LEIDO_MS);
        expect(region()).toBe(ERROR);
      });
      elegir(despues);
      expect(region()).toBe('');
      expect(anuncios).toEqual([ERROR]);
    },
  );

  it('292: un error que acaba de llegar se borra a los 500 ms, y no antes', async () => {
    await conElErrorReciente(async () => {
      elegir('c');
      expect(region()).toBe(ERROR);
      await pasar(400);
      expect(region()).toBe(ERROR);
      await pasar(150);
      expect(region()).toBe('');
    });
  });

  it('293: lo que se pide mientras espera el borrado queda escrito', async () => {
    await conElErrorReciente(async ({ anuncios }) => {
      elegir('c');
      await pasar(100);
      fireEvent.click(boton(REPETIR));
      await pasar(2 * LEIDO_MS);
      expect(region()).toBe('Escriba la ce.');
      expect(anuncios).toEqual([ERROR, 'Escriba la ce.']);
    });
  });

  it('293: también un aviso de conexión', async () => {
    await conElErrorReciente(async ({ falso, anuncios }) => {
      elegir('c');
      await pasar(100);
      falso.reiniciar();
      await pasar(2 * LEIDO_MS);
      expect(region()).toBe('Dispositivo listo. Escriba la ce.');
      expect(anuncios).toEqual([ERROR, 'Dispositivo listo. Escriba la ce.']);
    });
  });

  it('293: un número marcado entonces sale después del borrado, y también queda', async () => {
    await conElErrorReciente(async ({ falso }) => {
      const todo = registrarCadaAnuncio(screen.getByRole('status'), true);
      elegir('c');
      await pasar(100);
      await presionar(falso, 4);
      await pasar(250);
      expect(region()).toBe(ERROR);
      await pasar(2 * LEIDO_MS);
      expect(region()).toBe('Cuatro');
      expect(todo).toEqual(['Cuatro']);
    });
  });

  it('294: recorrer varias letras lo borra una sola vez, sin volver a empezar la cuenta', async () => {
    await conElErrorReciente(async () => {
      const valores: string[] = [];
      new MutationObserver(() => valores.push(region() ?? '')).observe(screen.getByRole('status'), {
        childList: true,
        characterData: true,
        subtree: true,
      });
      for (const letra of ['c', 'd', 'e', 'f']) {
        elegir(letra);
        await pasar(100);
        expect(region()).toBe(ERROR);
      }
      elegir('g');
      await pasar(150);
      expect(region()).toBe('');
      await pasar(LEIDO_MS);
      expect(valores).toEqual(['']);
    });
  });
});

describe('RF-35 y RF-18: con la voz del sitio', () => {
  /** La placa se reinicia y no termina de volver hasta que la prueba lo ordena. */
  async function empezarAReiniciar(falso: FirmwareFalso) {
    cambiarOpciones(falso, { responderHello: false });
    falso.reiniciar();
    await pasar(100);
  }
  async function terminarDeReiniciar(falso: FirmwareFalso) {
    cambiarOpciones(falso, { responderHello: true, responderAck: true });
    falso.reiniciar();
    await pasar(LEIDO_MS);
  }

  it('295: si la placa se está reiniciando, el error escrito se borra y no se oye nada', async () => {
    const { falso, sintesis } = await equivocarse(await escribiendoConVoz());
    sintesis.terminar();
    await empezarAReiniciar(falso);
    expect(parrafo()).toBe(ERROR);

    elegir('c');
    await pasar(300);

    expect(parrafo()).toBe('');
    expect(sintesis.pedidas).toEqual([ERROR]);
    await terminarDeReiniciar(falso);
    expect(sintesis.pedidas).toEqual([ERROR, 'Dispositivo listo. Escriba la ce.']);
  });

  it('295: con el lector pasa lo mismo', async () => {
    const { falso, anuncios } = await equivocarse(await escribiendo());
    await pasar(LEIDO_MS);
    await empezarAReiniciar(falso);
    expect(region()).toBe(ERROR);

    elegir('c');

    expect(region()).toBe('');
    expect(anuncios).toEqual([ERROR]);
    await terminarDeReiniciar(falso);
    expect(anuncios).toEqual([ERROR, 'Dispositivo listo. Escriba la ce.']);
  });

  it('296: la instrucción nueva reemplaza un error que ya terminó de sonar', async () => {
    const { sintesis } = await equivocarse(await escribiendoConVoz());
    sintesis.terminar();
    await adelantar(0);
    elegir('d');
    await pasar(300);
    expect(sintesis.dichas).toEqual([ERROR, 'Escriba la de.']);
    expect(parrafo()).toBe('Escriba la de.');
  });

  it('297: un error que está sonando se oye completo, con su texto', async () => {
    const { sintesis } = await equivocarse(await escribiendoConVoz());
    elegir('d');
    await pasar(LEIDO_MS);
    expect(sintesis.sonando).toBe(ERROR);
    expect(parrafo()).toBe(ERROR);
    sintesis.terminar();
    await pasar(300);
    expect(sintesis.dichas).toEqual([ERROR, 'Escriba la de.']);
    expect(parrafo()).toBe('Escriba la de.');
  });

  it('297: si la placa se reinicia mientras suena, el error se borra', async () => {
    const { falso, sintesis } = await equivocarse(await escribiendoConVoz());
    elegir('c');
    await pasar(300);
    expect(sintesis.sonando).toBe(ERROR);
    await empezarAReiniciar(falso);

    expect(sintesis.sonando).toBe('');
    expect(parrafo()).toBe('');
    await terminarDeReiniciar(falso);
    expect(sintesis.pedidas).toEqual([ERROR, 'Dispositivo listo. Escriba la ce.']);
    expect(parrafo()).toBe('Dispositivo listo. Escriba la ce.');
  });

  it('295: si se reinicia mientras suena y no se eligió otra letra, el error se queda', async () => {
    const { falso, sintesis } = await equivocarse(await escribiendoConVoz());
    expect(sintesis.sonando).toBe(ERROR);
    await empezarAReiniciar(falso);
    expect(sintesis.sonando).toBe('');
    expect(parrafo()).toBe(ERROR);
  });

  it('302: el aviso de que la voz falló se queda en la región', async () => {
    const { falso, sintesis } = await equivocarse(await escribiendoConVoz());
    sintesis.fallar();
    await pasar(300);
    expect(region()).toBe(FALLO_LA_VOZ);
    await empezarAReiniciar(falso);

    elegir('d');
    await pasar(LEIDO_MS);

    expect(parrafo()).toBe('');
    expect(region()).toBe(FALLO_LA_VOZ);
  });

  it('304: al elegir otra vez la misma letra, el texto se queda y la instrucción no se repite', async () => {
    const { sintesis } = await escribiendoConVoz();
    sintesis.terminaSola = true;
    elegir('c');
    await pedir(MOSTRAR);
    expect(parrafo()).toBe(LA_CE);
    sintesis.pedidas.length = 0;
    elegir('c');
    await pasar(LEIDO_MS);
    expect(listaDeLetras().value).toBe('c');
    expect(parrafo()).toBe(LA_CE);
    expect(sintesis.pedidas).toEqual([]);
  });
});

describe('RF-18: con el lector, lo que no da la respuesta se queda', () => {
  const sinResponder = (falso: FirmwareFalso) => cambiarOpciones(falso, { responderAck: false });

  const CASOS: [string, string | RegExp, (contexto: Contexto) => Promise<unknown>][] = [
    [
      '298: un acierto',
      ACIERTO,
      async ({ falso }) => {
        await pulsar(falso, 1);
        await cerrarLetra();
      },
    ],
    ['298: una instrucción', 'Escriba la a.', () => pedir(REPETIR)],
    [
      '299: el aviso de conexión',
      'Dispositivo listo. Escriba la a.',
      async ({ falso }) => {
        falso.reiniciar();
        await pasar(LEIDO_MS);
      },
    ],
    [
      '300: la celda no pudo mostrar la letra correcta',
      /^La celda no pudo mostrar la a: /,
      async (contexto) => {
        await equivocarse(contexto);
        await fallar(contexto.falso);
      },
    ],
    [
      '300: la celda no respondió al mostrar la letra',
      /^La celda no respondió/,
      async ({ falso }) => {
        sinResponder(falso);
        await pedir(MOSTRAR);
        await fallar(falso);
      },
    ],
    [
      '300: la celda no respondió al presentar',
      /^La celda no respondió/,
      async ({ falso }) => {
        sinResponder(falso);
        await pedir(PRESENTAR);
        await fallar(falso);
      },
    ],
    [
      '300: la celda no bajó para volver a intentar',
      /^La celda no confirmó que bajó: /,
      async (contexto) => {
        await equivocarse(contexto);
        await confirmar(contexto.falso);
        await pasar(LEIDO_MS);
        await pulsar(contexto.falso, 1);
        await fallar(contexto.falso);
      },
    ],
    [
      '300: la celda no confirmó que bajó',
      NO_BAJO,
      async ({ falso }) => {
        sinResponder(falso);
        await pulsar(falso, 1); // baja la jota
        await fallar(falso);
        await cerrarLetra();
      },
    ],
    [
      '301: la entrada a un módulo',
      'Módulo 1, Serie 1: de la a a la jota. Escriba la a.',
      () => pedir(/^Módulo 1/),
    ],
    [
      '301: otra letra para presentar',
      'Letra 5 de 10.',
      async () => {
        for (let i = 0; i < 5; i += 1) await pedir(SIGUIENTE);
      },
    ],
    ['301: un ajuste', /^Listo\. Los botones van sin espejo/, () => pedir('Directa, sin espejo')],
    [
      '301: la celda virtual vacía',
      'La celda está vacía: marque al menos un punto.',
      ({ usuario }) => enviarVirtual(usuario),
    ],
  ];

  it.each(CASOS)('%s', async (_caso, texto, hacer) => {
    const contexto = await escribiendo();
    await hacer(contexto);
    await pasar(LEIDO_MS);
    if (typeof texto === 'string') expect(region()).toBe(texto);
    else expect(region()).toMatch(texto);
    const quedo = region();
    const dichos = [...contexto.anuncios];

    elegir('f');
    await pasar(LEIDO_MS);

    expect(region()).toBe(quedo);
    expect(contexto.anuncios).toEqual(dichos);
  });

  it('301: un aviso de la sesión', async () => {
    const { api } = await escribiendoAna();
    await vencer(api);
    await pasar(LEIDO_MS);
    expect(region()).toBe(SESION_CERRADA);
    elegir('f');
    await pasar(LEIDO_MS);
    expect(region()).toBe(SESION_CERRADA);
  });

  it('303: una presentación que se pidió sale igual, y se borra con el cambio siguiente', async () => {
    const { falso, anuncios } = await escribiendo();
    sinResponder(falso);
    await pedir(PRESENTAR);
    elegir('c');
    await pasar(LEIDO_MS);
    expect(anuncios).toEqual([]);
    await confirmar(falso);
    await pasar(2 * LEIDO_MS);
    expect(anuncios).toEqual([expect.stringMatching(JOTA)]);
    expect(region()).toMatch(JOTA);

    elegir('d');
    expect(region()).toBe('');
  });

  it('304: entrar en la lista y salir sin cambiar la letra no borra nada', async () => {
    const { usuario } = await mostrarLaCe();
    await usuario.click(listaDeLetras());
    await usuario.keyboard('{Enter}');
    await usuario.tab();
    await pasar(LEIDO_MS);
    expect(listaDeLetras().value).toBe('c');
    expect(region()).toBe(LA_CE);
  });

  // `elegir` dispara `change` aunque la opción ya esté elegida. Chrome y Edge no lo hacen; así se prueba
  // que tampoco cambia nada con un navegador o una tecnología de apoyo que sí lo haga.
  it('304: elegir otra vez la misma letra no borra ni anuncia nada', async () => {
    const { anuncios } = await mostrarLaCe();
    elegir('c');
    await pasar(LEIDO_MS);
    expect(listaDeLetras().value).toBe('c');
    expect(region()).toBe(LA_CE);
    expect(anuncios).toEqual([LA_CE]);
  });
});

describe('RF-18: los otros controles reemplazan el mensaje', () => {
  it('305: un módulo cerrado', async () => {
    const { anuncios } = await mostrarLaCe();
    await pedir(/^Módulo 2/);
    expect(anuncios).toEqual([LA_CE, 'Módulo 2 cerrado. Se abre al aprobar el módulo 1.']);
    expect(region()).toBe('Módulo 2 cerrado. Se abre al aprobar el módulo 1.');
  });

  it('305: otro módulo', async () => {
    const { falso, anuncios } = await escribiendo();
    await escribir(falso, MASCARAS_A_J);
    await pedir(MOSTRAR);
    expect(region()).toMatch(/: puntos? .* Tóquela y luego escríbala\.$/);
    const dichos = [...anuncios];
    await pedir(/^Módulo 2/);
    const entrada = 'Módulo 2, Serie 2: de la ka a la te. Faltan 10 letras por presentar.';
    expect(anuncios).toEqual([...dichos, entrada]);
    expect(region()).toBe(entrada);
  });

  it('306: con un error pendiente, sale el error y después la entrada al módulo', async () => {
    const audio = instalarAudio();
    const { falso, anuncios } = await escribiendo();
    await escribir(falso, MASCARAS_A_J);
    await pasar(LEIDO_MS);
    anuncios.length = 0;
    cambiarOpciones(falso, { responderAck: false });
    emitirAcorde(falso, 5); // la ka
    await conElRelojQuieto(async () => {
      await hasta(() => audio.sonidos.at(-1) === 'otra vez');
      expect(anuncios).toEqual([]);
      fireEvent.click(boton(/^Módulo 2/));
      await pasar(2 * LEIDO_MS);
    });
    const entrada = 'Módulo 2, Serie 2: de la ka a la te. Faltan 10 letras por presentar.';
    expect(anuncios).toEqual([expect.stringMatching(/^Escribió la ka\./), entrada]);
    expect(region()).toBe(entrada);
  });

  it.each([
    [SIGUIENTE, 'Volvió a la primera letra del módulo. Letra 1 de 10.'],
    [REPETIR, 'Escriba la ce.'],
  ])('307: «%s»', async (nombre, texto) => {
    const { anuncios } = await mostrarLaCe();
    await pedir(nombre);
    expect(anuncios).toEqual([LA_CE, texto]);
    expect(region()).toBe(texto);
  });

  it('307: en una comparación, «Repetir instrucción» repite la invitación', async () => {
    const { falso, anuncios } = await comparando();
    fireEvent.click(boton(REPETIR));
    await adelantar(0);
    await confirmar(falso);
    await pasar(LEIDO_MS);
    expect(anuncios).toEqual([
      ERROR,
      expect.stringMatching(INVITACION),
      expect.stringMatching(INVITACION),
    ]);
    expect(region()).toMatch(INVITACION);
  });
});

describe('RNF-01: borrar no hace nada más', () => {
  it('308: ni anuncia, ni suena, ni mueve el foco o la celda', async () => {
    const audio = instalarAudio();
    const { falso, anuncios } = await mostrarLaCe();
    const antes = [[...anuncios], ordenes(falso), [...audio.sonidos]];
    listaDeLetras().focus();

    elegir('d');
    expect(region()).toBe('');
    await pasar(LEIDO_MS);

    expect([anuncios, ordenes(falso), audio.sonidos]).toEqual(antes);
    expect(document.activeElement).toBe(listaDeLetras());
    const resultados = await axe.run(document.body);
    expect(resultados.violations.map((v) => v.id)).toEqual([]);
  });

  it('309: al volver a mostrar la misma letra, se anuncia otra vez completa', async () => {
    const { anuncios } = await mostrarLaCe();
    elegir('d');
    await pasar(LEIDO_MS);
    elegir('c');
    await pedir(MOSTRAR);
    expect(anuncios).toEqual([LA_CE, LA_CE]);
    expect(region()).toBe(LA_CE);
  });

  // 310: la invitación o la falla que un cambio calló, y que salió otra vez, conserva lo que era.
  const DE_LA_CELDA = [
    ['la invitación se borra', confirmar, INVITACION, true],
    ['la falla de la celda se queda', fallar, /^La celda no pudo mostrar la a: /, false],
  ] as const;

  it.each(
    DE_LA_CELDA.flatMap((caso) => [
      { antes: 'el modo de narración', caso },
      { antes: 'un ajuste y el modo de narración', caso },
    ]),
  )('310: tras cambiar $antes, $caso.0', async ({ antes, caso: [, responder, texto, seBorra] }) => {
    const { falso, sintesis } = await equivocarse(await escribiendoConVoz());
    await responder(falso); // espera a que termine el resultado
    if (antes.startsWith('un ajuste')) {
      fireEvent.click(screen.getByRole('checkbox', { name: 'Decir el número de cada punto' }));
      await adelantar(0);
    }
    fireEvent.click(boton('Usar mi lector de pantalla'));
    await pasar(2 * LEIDO_MS);
    expect(sintesis.dichas).toEqual([ERROR]);
    expect(region()).toMatch(texto);

    elegir('c');
    await pasar(LEIDO_MS);

    if (seBorra) expect(region()).toBe('');
    else expect(region()).toMatch(texto);
  });

  it('310: con la voz, tras cambiar un ajuste, la instrucción nueva reemplaza la invitación', async () => {
    const { falso, sintesis } = await equivocarse(await escribiendoConVoz());
    await confirmar(falso);
    fireEvent.click(screen.getByRole('checkbox', { name: 'Decir el número de cada punto' }));
    sintesis.terminaSola = true;
    sintesis.terminar(); // el resultado; siguen la confirmación y la invitación
    await pasar(LEIDO_MS);
    expect(sintesis.dichas.slice(0, 3)).toEqual([
      ERROR,
      'Listo. Ya no se dirá el número de cada punto.',
      expect.stringMatching(INVITACION),
    ]);
    expect(parrafo()).toMatch(INVITACION);
    elegir('c');
    await pasar(LEIDO_MS);
    expect(parrafo()).toBe('Escriba la ce.');
  });

  it('311: al pasar a la voz con un borrado en espera, lo nuevo se queda', async () => {
    await conElErrorReciente(async () => {
      const sintesis = new SintesisFalsa();
      instalarSintesis(sintesis);
      elegir('c');
      fireEvent.click(boton('Usar la voz del sitio'));
      await adelantar(0);
      expect(sintesis.sonando).toMatch(/^La voz del sitio está activa\./);
      sintesis.fallar(); // el aviso sale por la región, que es lo que iba a borrarse
      await pasar(2 * LEIDO_MS);
      expect(region()).toBe(FALLO_LA_VOZ);
      expect(parrafo()).not.toBe('');
      expect(document.body.textContent).not.toContain(ERROR);
    });
  });

  it('311: con un borrado en espera, la confirmación del modo nuevo se queda', async () => {
    await conElErrorReciente(async () => {
      elegir('c');
      fireEvent.click(boton('Usar mi lector de pantalla'));
      await pasar(2 * LEIDO_MS);
      expect(region()).toMatch(/^Listo\. El sitio le hablará por su lector/);
    });
  });
});
