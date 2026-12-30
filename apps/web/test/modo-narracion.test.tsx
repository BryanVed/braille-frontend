// RF-18: la persona elige cómo quiere oír el sitio, la voz propia o su lector de pantalla, y nunca
// suenan los dos. Los nombres E, V, P y C son los de los casos aprobados; los de `voz.test.tsx` y
// `narrador.test.tsx` prueban lo mismo sin la interfaz. Cómo suena de verdad: N-33 a N-51.
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import axe from 'axe-core';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { FirmwareFalso } from '@braille/device/pruebas';
import { App } from '../src/App';
import {
  ESPERA,
  adelantar,
  NOMBRE_BOTON_CONECTAR,
  conectarDispositivo,
  emitirAcorde,
  presionarPunto,
  puertoFalso,
  registrarCadaAnuncio,
  simularSerial,
  pasarVentana,
  soltarPunto,
  usarRelojSimulado,
} from './ayudas';
import {
  PRESENTAR,
  SIGUIENTE,
  boton,
  cerrarLetra,
  escritura,
  hayAreaDeEscritura,
  pausa,
} from './ayudas-modulo';
import { SintesisFalsa, instalarSintesis, voz } from './sintesis-falsa';

vi.setConfig({ testTimeout: 20_000 });
usarRelojSimulado();

const CLAVE = 'braille.narracion';
const USAR_VOZ = 'Usar la voz del sitio';
const USAR_LECTOR = 'Usar mi lector de pantalla';
const PREGUNTA =
  'Elija cómo quiere oír las instrucciones. Hay dos opciones: usar la voz del sitio o usar su lector de pantalla';
const VOZ_ACTIVA = 'La voz del sitio está activa. Puede cambiarla en Ajustes cuando quiera';
const LECTOR_ACTIVO = 'Listo. El sitio le hablará por su lector de pantalla';
const SIN_VOZ =
  'Este navegador no tiene una voz en español. Puede continuar con su lector de pantalla. Para seguir, active Usar mi lector de pantalla';
const NO_SE_GUARDO =
  'No se pudo guardar la elección en este navegador. La próxima vez se le preguntará de nuevo.';
const FALLO_LA_VOZ =
  'La voz del sitio no funcionó. Active «Usar la voz del sitio» para intentarlo otra vez, o «Usar mi lector de pantalla».';
const SIN_DISPOSITIVO =
  'No hay un dispositivo conectado. Conecte el cable USB y active «Conectar dispositivo por USB». Si no funciona, pida ayuda a su tutor.';
const DESCONEXION =
  'Se desconectó el dispositivo. Revise el cable y active «Reconectar». Su ejercicio sigue donde lo dejó.';
const LISTO = 'Dispositivo listo. Módulo 1, Serie 1. Faltan 10 letras por presentar.';
const LETRA_A = 'Letra 1 de 10. Toque la celda. Esta es la a.';
const FALTAN_10 = /Faltan 10 letras por presentar\.$/;
const FALTAN_9 = /Faltan 9 letras por presentar\. La primera que falta es la be\.$/;
const REPOSO_MS = 200;
const PIZARRA = 'Pizarra, en espejo';
const DIRECTA = 'Directa, sin espejo';
/** Sale en dos partes: la voz no dice más de 160 caracteres seguidos. */
const ELIGIO_DIRECTA = [
  'Listo.',
  'Los botones van sin espejo, en el mismo orden que la celda: los puntos 1, 2 y 3 se marcan con los de la izquierda, y los puntos 4, 5 y 6, con los de la derecha.',
];

/** La placa de la prueba en curso. */
let placa: FirmwareFalso | null = null;

afterEach(async () => {
  cleanup();
  // Una orden sin confirmar vencería durante la prueba siguiente, y su aviso sonaría en ella.
  placa?.desconectarCable();
  await pausa(0);
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

interface Entrada {
  preferencia?: string | null;
  sintesis?: SintesisFalsa;
}

/** Abre el sitio como en producción, sin simulador, con lo que haya guardado el navegador. */
function entrar({ preferencia = null, sintesis = new SintesisFalsa() }: Entrada = {}) {
  if (preferencia === null) localStorage.removeItem(CLAVE);
  else localStorage.setItem(CLAVE, preferencia);
  const { falso, puerto } = puertoFalso({ responderAck: false });
  placa = falso;
  simularSerial(() => Promise.resolve(puerto), [puerto]);
  instalarSintesis(sintesis);
  render(<App permitirSimulador={false} />);
  const region = screen.getByRole('status');
  return {
    usuario: userEvent.setup(),
    falso,
    puerto,
    sintesis,
    region,
    anuncios: registrarCadaAnuncio(region),
  };
}

/** Entra y conecta. Con la voz, el aviso de conexión queda dicho hasta el final. */
async function practicar(preferencia: 'voz' | 'lector', letras = 0) {
  const todo = entrar({ preferencia });
  await conectarDispositivo(todo.usuario);
  if (preferencia === 'voz') await sonar(todo.sintesis, LISTO);
  for (let n = 1; n <= letras; n += 1) {
    if (n > 1) await todo.usuario.click(boton(SIGUIENTE));
    await todo.usuario.click(boton(PRESENTAR));
    await confirmar(todo.falso);
    const toque = new RegExp(`^Letra ${n} de 10\\. Toque`);
    await screen.findByText(toque, {}, ESPERA);
    // Con la voz cuenta cuando empieza a sonar.
    if (preferencia === 'voz') {
      await vi.waitFor(() => expect(todo.sintesis.dichas.at(-1)).toMatch(toque), ESPERA);
    }
  }
  if (letras > 0 && preferencia === 'voz') await terminarTodo(todo.sintesis);
  if (letras === 10) await screen.findByRole('application', {}, ESPERA);
  todo.anuncios.length = 0;
  todo.sintesis.dichas.length = 0;
  todo.sintesis.pedidas.length = 0;
  todo.falso.recibidos.length = 0;
  return todo;
}

/** Deja terminar lo que suena, con todas sus partes. */
async function terminarTodo(sintesis: SintesisFalsa) {
  while (sintesis.sonando !== '') {
    sintesis.terminar();
    await pausa(0);
  }
}

/** Espera a que suene ese texto y lo deja terminar. */
async function sonar(sintesis: SintesisFalsa, texto: string) {
  await vi.waitFor(() => expect(sintesis.sonando).toBe(texto), ESPERA);
  sintesis.terminar();
}
const esperarDichas = (sintesis: SintesisFalsa, dichas: string[]) =>
  vi.waitFor(() => expect(sintesis.dichas).toEqual(dichas), ESPERA);
const esperarAnuncio = (anuncios: string[], texto: string | RegExp) =>
  vi.waitFor(() => expect(anuncios.at(-1)).toMatch(texto), ESPERA);

/** Confirma la última orden a la celda, cuando haya una sin confirmar. */
const confirmadas = new WeakMap<FirmwareFalso, Set<number>>();
async function confirmar(falso: FirmwareFalso) {
  const hechas = confirmadas.get(falso) ?? new Set<number>();
  confirmadas.set(falso, hechas);
  const pendiente = () => {
    const orden = falso.recibidos.findLast((m) => m.t === 'cell' || m.t === 'clear');
    return orden && !hechas.has(orden.id) ? orden.id : undefined;
  };
  // `vi.waitFor` adelanta 50 ms el reloj simulado antes de mirar: solo si todavía no llegó.
  const id =
    pendiente() ??
    (await vi.waitFor(() => {
      const encontrado = pendiente();
      if (encontrado === undefined) throw new Error('No hay un cell sin confirmar.');
      return encontrado;
    }, ESPERA));
  hechas.add(id);
  falso.emitir({ t: 'ack', id, ms: 5 });
  await adelantar(0); // llega a la app
}
/** Con el primer botón baja lo que estaba arriba (F5, P8): confirma esa orden, si la hubo. */
async function confirmarBajada(falso: FirmwareFalso) {
  await adelantar(0);
  const orden = falso.recibidos.findLast((m) => m.t === 'cell' || m.t === 'clear');
  if (orden?.t === 'clear' && !confirmadas.get(falso)?.has(orden.id)) await confirmar(falso);
}
/** Responde con los botones y espera a que la letra se cierre. */
async function responder(falso: FirmwareFalso, mascara: number) {
  emitirAcorde(falso, mascara);
  await confirmarBajada(falso);
  await cerrarLetra();
}
const celdas = (falso: FirmwareFalso) => falso.recibidos.filter((m) => m.t === 'cell');
const listaDeLetras = () => screen.getByRole('combobox', { name: 'Letra que se dicta' });
const guardado = () => localStorage.getItem(CLAVE);
const pregunta = () => screen.queryByRole('region', { name: 'Cómo quiere oír el sitio' });

describe('RF-18: primera visita', () => {
  it('E1: pregunta por escrito y en la región, sin voz y sin práctica', async () => {
    const { anuncios, sintesis } = entrar();

    expect(document.activeElement).toBe(
      screen.getByRole('heading', { name: 'Cómo quiere oír el sitio' }),
    );
    expect(boton(USAR_VOZ)).toBeTruthy();
    expect(boton(USAR_LECTOR)).toBeTruthy();
    expect(screen.queryByRole('region', { name: 'Dispositivo' })).toBeNull();
    expect(screen.queryByRole('button', { name: NOMBRE_BOTON_CONECTAR })).toBeNull();
    await vi.waitFor(() => expect(anuncios).toEqual([PREGUNTA]), ESPERA);
    await pausa(REPOSO_MS);
    expect(sintesis.pedidas).toEqual([]);
  });

  it('E2: con Tab y Enter elige el lector: se guarda y la voz no suena nunca', async () => {
    const { usuario, anuncios, sintesis } = entrar();
    while (document.activeElement !== boton(USAR_LECTOR)) await usuario.tab();
    await usuario.keyboard('{Enter}');

    await esperarAnuncio(anuncios, LECTOR_ACTIVO);
    expect(guardado()).toBe('lector');
    expect(pregunta()).toBeNull();
    expect(document.activeElement).toBe(screen.getByRole('heading', { level: 1 }));
    await esperarAnuncio(anuncios, SIN_DISPOSITIVO);
    await conectarDispositivo(usuario);
    expect(sintesis.pedidas).toEqual([]);
  });

  it('si elige antes de que se narre la pregunta, ya no se narra', async () => {
    const { usuario, anuncios } = entrar();
    await pausa(500); // para que los dos avisos no coincidan
    await usuario.click(boton(USAR_LECTOR));
    await vi.waitFor(() => expect(anuncios.at(-1)).toBe(SIN_DISPOSITIVO), ESPERA);
    expect(anuncios).toEqual([LECTOR_ACTIVO, SIN_DISPOSITIVO]);
  });

  it('E3: elige la voz: suena la confirmación, se guarda y la región queda vacía', async () => {
    const { usuario, anuncios, sintesis, region } = entrar();
    await vi.waitFor(() => expect(anuncios).toEqual([PREGUNTA]), ESPERA);
    await usuario.click(boton(USAR_VOZ));

    await esperarDichas(sintesis, [VOZ_ACTIVA]);
    expect(guardado()).toBe('voz');
    expect(region.textContent).toBe('');
    expect(screen.getByText(VOZ_ACTIVA)).toBeTruthy();
    expect(document.activeElement).toBe(screen.getByRole('heading', { level: 1 }));
    await pausa(1_800); // el aviso de «sin dispositivo» espera a que termine la confirmación
    expect(sintesis.dichas).toEqual([VOZ_ACTIVA]);
    sintesis.terminar();
    await esperarDichas(sintesis, [VOZ_ACTIVA, SIN_DISPOSITIVO]);
    expect(anuncios).toEqual([PREGUNTA]);
  });

  it('E4: otra tecla, como V, no elige ni suena', async () => {
    const { usuario, sintesis } = entrar();
    await usuario.keyboard('v');
    await pausa(REPOSO_MS);

    expect(pregunta()).toBeTruthy();
    expect(guardado()).toBeNull();
    expect(sintesis.pedidas).toEqual([]);
  });

  it('E8: un valor guardado que no se conoce equivale a no tener', () => {
    entrar({ preferencia: 'megafono' });
    expect(pregunta()).toBeTruthy();
  });

  it.each([
    [USAR_LECTOR, LECTOR_ACTIVO],
    [USAR_VOZ, VOZ_ACTIVA],
  ])(
    'E9: con el almacenamiento bloqueado, «%s» sirve en esa visita y lo dice',
    async (nombre, confirmacion) => {
      const negar = () => {
        throw new DOMException('Bloqueado', 'SecurityError');
      };
      const { usuario, anuncios, sintesis } = entrar();
      sintesis.terminaSola = true; // el mensaje sale en dos trozos
      vi.spyOn(Storage.prototype, 'setItem').mockImplementation(negar);
      vi.spyOn(Storage.prototype, 'getItem').mockImplementation(negar);
      await usuario.click(boton(nombre));

      const donde = nombre === USAR_VOZ ? sintesis.dichas : anuncios;
      await vi.waitFor(() => expect(donde.join(' ')).toContain(NO_SE_GUARDO), ESPERA);
      expect(donde.join(' ').indexOf(confirmacion)).toBeLessThan(
        donde.join(' ').indexOf(NO_SE_GUARDO),
      );
      expect(pregunta()).toBeNull();
    },
  );

  it('E9: si tampoco se puede leer, pregunta', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new DOMException('Bloqueado', 'SecurityError');
    });
    entrar();
    expect(pregunta()).toBeTruthy();
  });
});

describe('RF-18: con la elección guardada', () => {
  it('E5: con el lector no pregunta, y avisa por la región', async () => {
    const { anuncios, sintesis } = entrar({ preferencia: 'lector' });
    expect(pregunta()).toBeNull();
    await vi.waitFor(() => expect(anuncios).toEqual([SIN_DISPOSITIVO]), ESPERA);
    expect(sintesis.pedidas).toEqual([]);
  });

  it('E6: con la voz, el aviso se ve escrito y suena una vez tras la primera tecla', async () => {
    const sintesis = new SintesisFalsa();
    sintesis.bloqueada = true;
    const { usuario, anuncios } = entrar({ preferencia: 'voz', sintesis });
    await screen.findByText(SIN_DISPOSITIVO, {}, ESPERA);
    await pausa(REPOSO_MS);
    expect(sintesis.dichas).toEqual([]);

    sintesis.bloqueada = false;
    await usuario.tab();
    await esperarDichas(sintesis, [SIN_DISPOSITIVO]);
    sintesis.terminar();
    await usuario.tab();
    await pausa(REPOSO_MS);
    expect(sintesis.dichas).toEqual([SIN_DISPOSITIVO]);
    expect(anuncios).toEqual([]);
  });

  it('E7: si la primera interacción trae otro mensaje, suena solo el nuevo', async () => {
    const sintesis = new SintesisFalsa();
    sintesis.bloqueada = true;
    const { usuario } = entrar({ preferencia: 'voz', sintesis });
    await screen.findByText(SIN_DISPOSITIVO, {}, ESPERA);

    sintesis.bloqueada = false;
    await conectarDispositivo(usuario);
    await esperarDichas(sintesis, [LISTO]);
    await pausa(REPOSO_MS);
    expect(sintesis.dichas).toEqual([LISTO]);
  });
});

describe('RF-18: sin voz o con fallas', () => {
  it('V1: sin voz en español lo dice, no guarda y sigue preguntando', async () => {
    const { usuario, anuncios, sintesis } = entrar({ sintesis: new SintesisFalsa([voz('en-US')]) });
    await usuario.click(boton(USAR_VOZ));

    await esperarAnuncio(anuncios, SIN_VOZ);
    expect(guardado()).toBeNull();
    expect(pregunta()).toBeTruthy();
    expect(sintesis.pedidas).toEqual([]);
    await usuario.click(boton(USAR_LECTOR));
    await esperarAnuncio(anuncios, LECTOR_ACTIVO);
  });

  it('V1: desde Ajustes, el modo lector sigue activo y guardado', async () => {
    const { usuario, anuncios } = entrar({
      preferencia: 'lector',
      sintesis: new SintesisFalsa([]),
    });
    await usuario.click(boton(USAR_VOZ));
    await esperarAnuncio(anuncios, SIN_VOZ);
    expect(guardado()).toBe('lector');
    expect(boton(USAR_LECTOR).getAttribute('aria-pressed')).toBe('true');
  });

  it('V2: las voces que llegan tarde sirven', async () => {
    const { usuario, sintesis } = entrar({ sintesis: new SintesisFalsa([]) });
    await usuario.click(boton(USAR_VOZ));
    await pausa(1_000);
    sintesis.llegarVoces([voz('es-ES')]);
    await esperarDichas(sintesis, [VOZ_ACTIVA]);
  });

  it('mientras llegan las voces, elegir el lector gana', async () => {
    const { usuario, sintesis, anuncios } = entrar({ sintesis: new SintesisFalsa([]) });
    await usuario.click(boton(USAR_VOZ));
    await usuario.click(boton(USAR_LECTOR));
    await esperarAnuncio(anuncios, LECTOR_ACTIVO);
    sintesis.llegarVoces([voz('es-ES')]);
    await pausa(REPOSO_MS);
    expect(guardado()).toBe('lector');
    expect(sintesis.pedidas).toEqual([]);
  });

  it('V3: si la voz guardada ya no existe, avisa, ofrece los dos botones y no borra', async () => {
    const { usuario, anuncios } = entrar({ preferencia: 'voz', sintesis: new SintesisFalsa([]) });
    await vi.waitFor(() => expect(anuncios).toEqual([SIN_VOZ]), { timeout: 5_000 });
    expect(guardado()).toBe('voz');
    expect(boton(USAR_VOZ)).toBeTruthy();
    await pausa(2_500); // el aviso de «sin dispositivo» tampoco puede sonar: no lo repite
    expect(anuncios).toEqual([SIN_VOZ]);

    await usuario.click(boton(USAR_LECTOR));
    await esperarAnuncio(anuncios, LECTOR_ACTIVO);
    expect(guardado()).toBe('lector');
  });

  it('V4: si la voz falla, el mensaje queda escrito y se dice cómo seguir', async () => {
    const { usuario, falso, sintesis, anuncios } = await practicar('voz');
    sintesis.empiezaSola = false;
    await usuario.click(boton(PRESENTAR));
    await confirmar(falso);
    await vi.waitFor(() => expect(sintesis.sonando).toBe(LETRA_A), ESPERA);
    sintesis.fallar();

    await vi.waitFor(() => expect(anuncios).toEqual([FALLO_LA_VOZ]), ESPERA);
    expect(screen.getByText(LETRA_A)).toBeTruthy();
    expect(escritura().getByText(FALTAN_10)).toBeTruthy(); // no sonó: no cuenta

    // La práctica no queda bloqueada: con el lector se puede presentar otra vez y cuenta.
    await usuario.click(boton(USAR_LECTOR));
    await esperarAnuncio(anuncios, LECTOR_ACTIVO);
    await usuario.click(boton(PRESENTAR));
    await confirmar(falso);
    await esperarAnuncio(anuncios, LETRA_A);
    expect(escritura().getByText(FALTAN_9)).toBeTruthy();
  });

  it('si la última letra no llega a sonar, no queda escrito que se abrió la escritura', async () => {
    const { usuario, falso, sintesis } = await practicar('voz', 9);
    await usuario.click(boton(SIGUIENTE));
    sintesis.empiezaSola = false;
    await usuario.click(boton(PRESENTAR));
    await confirmar(falso);
    await vi.waitFor(() => expect(sintesis.sonando).toMatch(/Se abrió la escritura/), ESPERA);
    sintesis.fallar();

    await screen.findByText(
      /^Letra 10 de 10\. Toque la celda\. Esta es la jota\..* Falta presentar la jota\.$/,
    );
    expect(screen.queryByText(/Se abrió la escritura/)).toBeNull();
    expect(hayAreaDeEscritura()).toBe(false);
  });

  it('V4: «Usar la voz del sitio» lo intenta otra vez', async () => {
    const { usuario, sintesis, region } = await practicar('voz');
    sintesis.empiezaSola = false;
    await usuario.click(boton(SIGUIENTE));
    sintesis.fallar();
    await vi.waitFor(() => expect(region.textContent).toBe(FALLO_LA_VOZ), ESPERA);

    sintesis.empiezaSola = true;
    await usuario.click(boton(USAR_VOZ));
    await esperarDichas(sintesis, [VOZ_ACTIVA]);
    expect(region.textContent).toBe('');
  });
});

describe('RF-18: practicar con la voz del sitio', () => {
  it('RF-04 y RF-48: la letra suena tras el ack y cuenta cuando empieza a sonar', async () => {
    const { usuario, falso, sintesis, anuncios } = await practicar('voz');
    sintesis.empiezaSola = false;
    await usuario.click(boton(PRESENTAR));
    await vi.waitFor(() => expect(celdas(falso)).toHaveLength(1), ESPERA);
    await pausa(REPOSO_MS);
    expect(sintesis.pedidas).toEqual([]);
    await confirmar(falso);

    await vi.waitFor(() => expect(sintesis.pedidas).toEqual([LETRA_A]), ESPERA);
    expect(escritura().getByText(FALTAN_10)).toBeTruthy();
    sintesis.empezar();
    await vi.waitFor(() => expect(escritura().getByText(FALTAN_9)).toBeTruthy(), ESPERA);
    expect(anuncios).toEqual([]);
  });

  it('U1 y U2: pedir la siguiente mientras sube una letra calla la anterior', async () => {
    const { usuario, falso, sintesis } = await practicar('voz');
    await usuario.click(boton(PRESENTAR));
    await vi.waitFor(() => expect(celdas(falso)).toHaveLength(1), ESPERA);
    await usuario.click(boton(SIGUIENTE));
    await confirmar(falso);
    await usuario.click(boton(PRESENTAR));
    await confirmar(falso);

    await esperarDichas(sintesis, [
      'Letra 2 de 10.',
      'Letra 2 de 10. Toque la celda. Esta es la be.',
    ]);
  });

  it('P1 y P2: el resultado corta la consigna, y lo pedido después lo espera', async () => {
    const { usuario, falso, sintesis } = await practicar('voz', 10);
    await usuario.click(boton('Repetir instrucción'));
    await esperarDichas(sintesis, ['Escriba la a.']);
    await responder(falso, 1);
    await esperarDichas(sintesis, ['Escriba la a.', 'Correcto: la a. Ahora escriba la be.']);
    await usuario.click(boton('Repetir instrucción'));
    await pausa(REPOSO_MS);
    expect(sintesis.dichas).toHaveLength(2);

    sintesis.terminar();
    await vi.waitFor(() => expect(sintesis.dichas.at(-1)).toBe('Escriba la be.'), ESPERA);
  });

  it('P1: también un error termina antes de lo que se pide después', async () => {
    const { usuario, falso, sintesis } = await practicar('voz', 10);
    await responder(falso, 2);
    await vi.waitFor(() => expect(sintesis.sonando).toMatch(/^Marcó el punto 2\./), ESPERA);
    await usuario.selectOptions(listaDeLetras(), 'c');
    await pausa(REPOSO_MS);
    expect(sintesis.dichas).toHaveLength(1);
    sintesis.terminar();
    await vi.waitFor(() => expect(sintesis.sonando).toBe('Escriba la ce.'), ESPERA);
  });

  it('elegir otra letra calla la que se mostró para escribirla y dice la instrucción', async () => {
    const { usuario, falso, sintesis } = await practicar('voz', 10);
    await usuario.click(boton('Mostrar en la celda'));
    await confirmar(falso);
    await vi.waitFor(() => expect(sintesis.sonando).toMatch(/^La a: .*escríbala\.$/), ESPERA);
    const mostrada = sintesis.sonando;
    await usuario.selectOptions(listaDeLetras(), 'c');
    expect(sintesis.sonando).not.toBe(mostrada);
    await esperarDichas(sintesis, [mostrada, 'Escriba la ce.']);
  });

  it('elegir otra letra para dictar cambia la instrucción que esperaba', async () => {
    const { usuario, falso, sintesis } = await practicar('voz', 10);
    await responder(falso, 1);
    await esperarDichas(sintesis, ['Correcto: la a. Ahora escriba la be.']);
    await usuario.click(boton('Repetir instrucción'));
    await usuario.selectOptions(listaDeLetras(), 'c');
    await pausa(REPOSO_MS);
    expect(sintesis.dichas).toHaveLength(1); // el resultado termina antes
    sintesis.terminar();
    await vi.waitFor(() => expect(sintesis.sonando).toBe('Escriba la ce.'), ESPERA);
    sintesis.terminar();
    await pausa(REPOSO_MS);
    expect(sintesis.dichas).toEqual(['Correcto: la a. Ahora escriba la be.', 'Escriba la ce.']);
    await usuario.click(boton('Repetir instrucción'));
    await vi.waitFor(() => expect(sintesis.sonando).toBe('Escriba la ce.'), ESPERA);
  });

  it('al recargar o cerrar la página no sigue sonando', async () => {
    const { usuario, sintesis } = await practicar('voz');
    await usuario.click(boton(SIGUIENTE));
    await vi.waitFor(() => expect(sintesis.sonando).toBe('Letra 2 de 10.'), ESPERA);
    fireEvent(window, new Event('pagehide'));
    expect(sintesis.sonando).toBe('');
  });

  it('una letra que espera a que termine el resultado no cuenta si se pide otra cosa', async () => {
    const { usuario, falso, sintesis } = await practicar('voz', 9);
    await usuario.click(boton(SIGUIENTE));
    // Sin escritura abierta no hay resultados: la confirmación del modo ocupa su lugar.
    await usuario.click(boton(USAR_VOZ));
    await vi.waitFor(() => expect(sintesis.sonando).toBe(VOZ_ACTIVA), ESPERA);
    await usuario.click(boton(PRESENTAR));
    await confirmar(falso);
    await pausa(REPOSO_MS);
    await usuario.click(boton(SIGUIENTE));
    sintesis.terminar();
    await vi.waitFor(() => expect(sintesis.sonando).toMatch(/^Volvió a la primera/), ESPERA);

    expect(sintesis.dichas.filter((d) => /jota/.test(d))).toEqual([]);
    expect(hayAreaDeEscritura()).toBe(false);
  });

  it('P4: presentar otra vez calla la invitación y la dice de nuevo tras el ack', async () => {
    const { usuario, falso, sintesis } = await practicar('voz');
    await usuario.click(boton(PRESENTAR));
    await confirmar(falso);
    await vi.waitFor(() => expect(sintesis.sonando).toBe(LETRA_A), ESPERA);

    fireEvent.click(boton(PRESENTAR));
    expect(sintesis.sonando).toBe('');
    expect(screen.queryByText(LETRA_A)).toBeNull();
    await confirmar(falso);
    await esperarDichas(sintesis, [LETRA_A, LETRA_A]);
  });
});

describe('RF-18: con la voz, un roce de los pulsadores no corta la letra que suena', () => {
  const NO_SE_PUEDE = /^Todavía no se puede escribir\./;
  const rozar = (falso: FirmwareFalso) => {
    presionarPunto(falso, 1);
    soltarPunto(falso, 1);
  };
  /** Presenta la letra actual y la deja sonando. */
  async function dejarSonando({ usuario, falso, sintesis }: ReturnType<typeof entrar>) {
    await usuario.click(boton(PRESENTAR));
    await confirmar(falso);
    await vi.waitFor(() => expect(sintesis.sonando).toMatch(/Toque la celda/), ESPERA);
    return sintesis.sonando;
  }

  it('se ignora mientras suena, y al terminar vuelve a valer', async () => {
    const todo = await practicar('voz');
    const { falso, sintesis } = todo;
    await dejarSonando(todo);
    rozar(falso);
    await pausa(REPOSO_MS);
    expect(sintesis.sonando).toBe(LETRA_A);
    sintesis.terminar();
    await pausa(REPOSO_MS);
    expect(sintesis.dichas).toEqual([LETRA_A]);
    expect(escritura().getByText(FALTAN_9)).toBeTruthy(); // cuenta desde que empezó

    rozar(falso);
    await vi.waitFor(() => expect(sintesis.sonando).toMatch(NO_SE_PUEDE), ESPERA);
  });

  it('un acorde que empieza mientras suena y se suelta después tampoco cuenta', async () => {
    const todo = await practicar('voz');
    const { falso, sintesis } = todo;
    await dejarSonando(todo);
    presionarPunto(falso, 1);
    await pausa(REPOSO_MS);
    sintesis.terminar();
    soltarPunto(falso, 1);
    await pausa(REPOSO_MS);
    expect(sintesis.dichas).toEqual([LETRA_A]);
  });

  it.each(['otra petición', 'una falla de la voz', 'un cambio de modo'])(
    'si la corta %s, deja de ignorarse',
    async (causa) => {
      const todo = await practicar('voz');
      const { usuario, falso, sintesis, anuncios } = todo;
      await dejarSonando(todo);
      if (causa === 'otra petición') await usuario.click(boton(SIGUIENTE));
      else if (causa === 'una falla de la voz') sintesis.fallar();
      else await usuario.click(boton(USAR_LECTOR));
      await pausa(REPOSO_MS);

      rozar(falso);
      const salida = () =>
        causa === 'un cambio de modo' ? (anuncios.at(-1) ?? '') : sintesis.sonando;
      await vi.waitFor(() => expect(salida()).toMatch(NO_SE_PUEDE), ESPERA);
    },
  );

  it('si la corta una desconexión, al reconectar los pulsadores valen', async () => {
    const todo = await practicar('voz');
    const { falso, sintesis } = todo;
    await dejarSonando(todo);
    falso.desconectarCable();
    await vi.waitFor(() => expect(sintesis.sonando).toBe(DESCONEXION), ESPERA);
    fireEvent.click(boton('Reconectar'));
    await vi.waitFor(() => expect(sintesis.sonando).toMatch(/^Dispositivo listo/), ESPERA);
    await pasarVentana();
    rozar(falso);
    await vi.waitFor(() => expect(sintesis.sonando).toMatch(NO_SE_PUEDE), ESPERA);
  });

  it('con la última letra, que abre la escritura, no se evalúa hasta que termine', async () => {
    const todo = await practicar('voz', 9);
    const { usuario, falso, sintesis } = todo;
    await usuario.click(boton(SIGUIENTE));
    const jota = await dejarSonando(todo);
    expect(jota).toMatch(
      /Se abrió la escritura\. Los botones van en espejo, como en la pizarra\.$/,
    ); // y sigue en una segunda parte
    await vi.waitFor(() => expect(hayAreaDeEscritura()).toBe(true), ESPERA);
    await responder(falso, 1); // la respuesta correcta, aunque se pierda el `press`
    expect(sintesis.sonando).toBe(jota);

    const segunda =
      'Marque los puntos uno por uno; la letra se cierra 3 segundos después de soltar. Escriba la a.';
    await sonar(sintesis, jota);
    await vi.waitFor(() => expect(sintesis.sonando).toBe(segunda), ESPERA);
    rozar(falso);
    await pausa(REPOSO_MS);
    expect(sintesis.sonando).toBe(segunda);

    sintesis.terminar();
    rozar(falso);
    await cerrarLetra();
    await vi.waitFor(() => expect(sintesis.sonando).toMatch(/^Correcto: la a\./), ESPERA);
  });

  it('con la escritura abierta, tampoco; el teclado y la tecla Repetir siguen igual', async () => {
    const todo = await practicar('voz', 10);
    const { falso, sintesis } = todo;
    const jota = await dejarSonando(todo);
    const pedidas = celdas(falso).length;
    rozar(falso);
    await pausa(REPOSO_MS);
    expect(sintesis.sonando).toBe(jota);
    expect(celdas(falso)).toHaveLength(pedidas);

    falso.emitir({ t: 'key', k: 'repeat' });
    await confirmar(falso);
    await vi.waitFor(() => expect(sintesis.dichas).toEqual([jota, jota]), ESPERA);

    const area = screen.getByRole('application');
    fireEvent.keyDown(area, { key: 'f', code: 'KeyF' });
    fireEvent.keyUp(area, { key: 'f', code: 'KeyF' });
    await vi.waitFor(() => expect(sintesis.sonando).toMatch(/^Correcto: la a\./), ESPERA);
  });
});

describe('RF-18: elegir la letra que se dicta', () => {
  const RESULTADO = 'Correcto: la a. Ahora escriba la be.';
  const JOTA = /^Letra 10 de 10\. Toque la celda\. Esta es la jota\./;

  it('con la voz dice la instrucción, la deja escrita y no mueve el foco', async () => {
    const { usuario, sintesis, anuncios } = await practicar('voz', 10);
    await usuario.selectOptions(listaDeLetras(), 'c');

    await esperarDichas(sintesis, ['Escriba la ce.']);
    expect(screen.getByText('Escriba la ce.')).toBeTruthy();
    expect(document.activeElement).toBe(listaDeLetras());
    await pausa(REPOSO_MS); // la región escribe con retardo
    expect(anuncios).toEqual([]);
  });

  it('al recorrer la lista, cada letra corta a la anterior y la última suena completa', async () => {
    const { usuario, sintesis } = await practicar('voz', 10);
    await usuario.click(boton('Repetir instrucción'));
    await esperarDichas(sintesis, ['Escriba la a.']);
    await usuario.selectOptions(listaDeLetras(), 'b');
    await esperarDichas(sintesis, ['Escriba la a.', 'Escriba la be.']);
    // Más rápido de lo que la voz alcanza a empezar: solo suena la última.
    fireEvent.change(listaDeLetras(), { target: { value: 'c' } });
    fireEvent.change(listaDeLetras(), { target: { value: 'd' } });
    fireEvent.change(listaDeLetras(), { target: { value: 'e' } });

    await esperarDichas(sintesis, ['Escriba la a.', 'Escriba la be.', 'Escriba la e.']);
    await pausa(REPOSO_MS);
    expect(sintesis.sonando).toBe('Escriba la e.'); // nada la corta
    sintesis.terminar();
    await pausa(REPOSO_MS);
    expect(sintesis.dichas).toHaveLength(3);
  });

  it('un resultado termina antes, y después suena solo la última letra elegida', async () => {
    const { usuario, falso, sintesis } = await practicar('voz', 10);
    await responder(falso, 1);
    await esperarDichas(sintesis, [RESULTADO]);
    await usuario.selectOptions(listaDeLetras(), 'c');
    await usuario.selectOptions(listaDeLetras(), 'd');
    await pausa(REPOSO_MS);
    expect(sintesis.sonando).toBe(RESULTADO);

    sintesis.terminar();
    await esperarDichas(sintesis, [RESULTADO, 'Escriba la de.']);
    sintesis.terminar();
    await pausa(REPOSO_MS);
    expect(sintesis.dichas).toHaveLength(2);
  });

  it.each(['voz', 'lector'] as const)(
    'en modo %s, la tecla y el botón de repetir dicen la instrucción de la letra elegida',
    async (modo) => {
      const { usuario, falso, sintesis, anuncios } = await practicar(modo, 10);
      await usuario.selectOptions(listaDeLetras(), 'c');
      if (modo === 'voz') await sonar(sintesis, 'Escriba la ce.');
      falso.emitir({ t: 'key', k: 'repeat' });

      if (modo === 'voz') await esperarDichas(sintesis, ['Escriba la ce.', 'Escriba la ce.']);
      else await vi.waitFor(() => expect(anuncios).toEqual(['Escriba la ce.']), ESPERA);
      expect(celdas(falso)).toEqual([]); // no vuelve a presentar la última letra
      expect(document.activeElement).toBe(listaDeLetras());

      const salida = modo === 'voz' ? sintesis.dichas : anuncios;
      const antes = salida.length;
      await usuario.click(boton('Repetir instrucción'));
      await vi.waitFor(() => expect(salida).toHaveLength(antes + 1), ESPERA);
      expect(salida.at(-1)).toBe('Escriba la ce.');
    },
  );

  it.each([
    ['una letra que se presenta', PRESENTAR],
    ['la letra que se muestra para escribirla', 'Mostrar en la celda'],
  ])('%s no pisa la instrucción cuando la celda confirma', async (_caso, nombre) => {
    const { usuario, falso, sintesis } = await practicar('voz', 10);
    await usuario.click(boton(nombre));
    await vi.waitFor(() => expect(celdas(falso)).toHaveLength(1), ESPERA);
    await usuario.selectOptions(listaDeLetras(), 'c');
    await usuario.selectOptions(listaDeLetras(), 'a'); // la misma del principio también es nueva
    await vi.waitFor(() => expect(sintesis.sonando).toBe('Escriba la a.'), ESPERA);
    await confirmar(falso);
    await pausa(REPOSO_MS);

    expect(sintesis.sonando).toBe('Escriba la a.');
    sintesis.terminar();
    await pausa(REPOSO_MS);
    expect(sintesis.dichas.at(-1)).toBe('Escriba la a.');

    // La presentación no queda a medias: se puede pedir otra vez.
    await usuario.click(boton(PRESENTAR));
    await confirmar(falso);
    await vi.waitFor(() => expect(sintesis.sonando).toMatch(JOTA), ESPERA);
  });

  it('una letra presentada que espera a que termine el resultado ya no suena', async () => {
    const { usuario, falso, sintesis } = await practicar('voz', 10);
    await responder(falso, 1);
    await usuario.click(boton(PRESENTAR));
    await confirmar(falso);
    await pausa(REPOSO_MS);
    expect(sintesis.sonando).toBe(RESULTADO);
    await usuario.selectOptions(listaDeLetras(), 'c');
    sintesis.terminar();
    await esperarDichas(sintesis, [RESULTADO, 'Escriba la ce.']);
    sintesis.terminar();
    await pausa(REPOSO_MS);
    expect(sintesis.dichas).toHaveLength(2);
  });

  it('corta una letra presentada que suena, y los pulsadores vuelven a valer', async () => {
    const { usuario, falso, sintesis } = await practicar('voz', 10);
    await usuario.click(boton(PRESENTAR));
    await confirmar(falso);
    await vi.waitFor(() => expect(sintesis.sonando).toMatch(JOTA), ESPERA);
    await usuario.selectOptions(listaDeLetras(), 'c');
    await vi.waitFor(() => expect(sintesis.sonando).toBe('Escriba la ce.'), ESPERA);
    await responder(falso, 9);
    await vi.waitFor(() => expect(sintesis.sonando).toMatch(/^Correcto: la ce\./), ESPERA);
  });

  describe('RF-48: con pulsadores presionados', () => {
    const EN_CURSO = /^Marcados con el dispositivo:/;
    /** Con la escritura abierta en la a y el punto 1 presionado. */
    async function conElPunto1() {
      const todo = await practicar('voz', 10);
      presionarPunto(todo.falso, 1);
      await screen.findByText(EN_CURSO, {}, ESPERA);
      await confirmarBajada(todo.falso);
      return todo;
    }
    async function soltarElPunto1(falso: FirmwareFalso) {
      soltarPunto(falso, 1);
      await cerrarLetra();
      expect(screen.queryByText(EN_CURSO)).toBeNull();
    }

    it('si se elige otra letra, soltarlos no corta la instrucción', async () => {
      const { usuario, falso, sintesis, anuncios } = await conElPunto1();
      await usuario.selectOptions(listaDeLetras(), 'c');
      await esperarDichas(sintesis, ['Escriba la ce.']);
      await soltarElPunto1(falso);

      expect(sintesis.sonando).toBe('Escriba la ce.');
      expect(sintesis.pedidas).toEqual(['Escriba la ce.']); // tampoco queda nada esperando
      expect(anuncios).toEqual([]);
      expect(celdas(falso)).toEqual([]);

      presionarPunto(falso, 1);
      presionarPunto(falso, 4);
      soltarPunto(falso, 1);
      soltarPunto(falso, 4);
      await cerrarLetra();
      await vi.waitFor(() => expect(sintesis.sonando).toMatch(/^Correcto: la ce\./), ESPERA);
    });

    it('si se vuelve a la letra inicial, el acorde vale', async () => {
      const { usuario, falso, sintesis } = await conElPunto1();
      await usuario.selectOptions(listaDeLetras(), 'c');
      await usuario.selectOptions(listaDeLetras(), 'a');
      await soltarElPunto1(falso);
      expect(sintesis.sonando).toBe(RESULTADO);
    });

    it('si se acierta con el teclado, soltarlos no corta el resultado', async () => {
      const { falso, sintesis } = await conElPunto1();
      const area = screen.getByRole('application');
      fireEvent.keyDown(area, { key: 'f', code: 'KeyF' });
      fireEvent.keyUp(area, { key: 'f', code: 'KeyF' });
      await esperarDichas(sintesis, [RESULTADO]);
      await soltarElPunto1(falso);
      expect(sintesis.sonando).toBe(RESULTADO);
      expect(sintesis.pedidas).toEqual([RESULTADO]);
    });
  });

  it('vale el modo que ya usa el narrador, aunque la pantalla no se haya actualizado', async () => {
    const { usuario, sintesis } = await practicar('lector', 10);
    const voces = sintesis.getVoices;
    sintesis.getVoices = () => [];
    await usuario.click(boton(USAR_VOZ));
    sintesis.getVoices = voces;
    sintesis.llegarVoces([voz('es-MX')]);
    for (let n = 0; n < 50 && sintesis.pedidas.length === 0; n += 1) await Promise.resolve();
    expect(sintesis.pedidas).toEqual([VOZ_ACTIVA]);
    expect(boton(USAR_VOZ).getAttribute('aria-pressed')).toBe('false'); // todavía no
    fireEvent.change(listaDeLetras(), { target: { value: 'c' } });

    await sonar(sintesis, VOZ_ACTIVA);
    await esperarDichas(sintesis, [VOZ_ACTIVA, 'Escriba la ce.']);
  });

  it('con el lector no se escribe nada nuevo y se retira la instrucción que esperaba', async () => {
    const { usuario, sintesis, anuncios } = await practicar('lector', 10);
    await usuario.selectOptions(listaDeLetras(), 'c');
    await pausa(REPOSO_MS);
    expect(anuncios).toEqual([]);

    await usuario.selectOptions(listaDeLetras(), 'a');
    // Con el teclado se evalúa en el acto: lo que sigue ocurre antes de que salga el resultado.
    const area = screen.getByRole('application');
    fireEvent.keyDown(area, { key: 'f', code: 'KeyF' });
    fireEvent.keyUp(area, { key: 'f', code: 'KeyF' });
    fireEvent.click(boton('Repetir instrucción')); // espera al resultado
    fireEvent.change(listaDeLetras(), { target: { value: 'd' } });
    await pausa(1_000);
    expect(anuncios).toEqual([RESULTADO]);
    expect(sintesis.pedidas).toEqual([]);
  });

  it('con el lector, la letra que se está presentando se anuncia igual que antes', async () => {
    const { usuario, falso, anuncios } = await practicar('lector', 10);
    await usuario.click(boton(PRESENTAR));
    await vi.waitFor(() => expect(celdas(falso)).toHaveLength(1), ESPERA);
    await usuario.selectOptions(listaDeLetras(), 'c');
    await confirmar(falso);
    await esperarAnuncio(anuncios, JOTA);
    // No se borra sola: se pidió. La borra el cambio de letra siguiente, porque da la respuesta (caso 303).
    await pausa(500 + REPOSO_MS);
    expect(screen.getByRole('status').textContent).toMatch(JOTA);
    await usuario.selectOptions(listaDeLetras(), 'd');
    await pausa(500 + REPOSO_MS);
    expect(anuncios).toHaveLength(1);
    expect(screen.getByRole('status').textContent).toBe('');
  });
});

describe('RF-18: cambiar de modo', () => {
  it('P5: al pasar al lector la voz se calla y confirma por la región', async () => {
    const { usuario, sintesis, anuncios } = await practicar('voz');
    await usuario.click(boton(SIGUIENTE));
    await vi.waitFor(() => expect(sintesis.sonando).toBe('Letra 2 de 10.'), ESPERA);
    await usuario.click(boton(USAR_LECTOR));

    expect(sintesis.sonando).toBe('');
    await vi.waitFor(() => expect(anuncios).toEqual([LECTOR_ACTIVO]), ESPERA);
    expect(document.activeElement).toBe(boton(USAR_LECTOR));
    expect(guardado()).toBe('lector');
    expect(sintesis.dichas).toEqual(['Letra 2 de 10.']);
  });

  it('P6: al pasar a la voz, lo pendiente no llega a la región, que se vacía', async () => {
    const { sintesis, anuncios, region } = await practicar('lector');
    fireEvent.click(boton(SIGUIENTE));
    fireEvent.click(boton(USAR_VOZ));

    await esperarDichas(sintesis, [VOZ_ACTIVA]);
    await pausa(REPOSO_MS);
    expect(anuncios).toEqual([]);
    expect(region.textContent).toBe('');
  });

  it.each([
    ['voz', USAR_LECTOR],
    ['lector', USAR_VOZ],
  ] as const)(
    'P7: una letra pedida en modo %s se narra solo por el nuevo, tras la confirmación',
    async (antes, nombre) => {
      const { usuario, falso, sintesis, anuncios } = await practicar(antes);
      await usuario.click(boton(PRESENTAR));
      await usuario.click(boton(nombre));
      await confirmar(falso);
      if (antes === 'lector') await sonar(sintesis, VOZ_ACTIVA);

      const nuevo = antes === 'lector' ? sintesis.dichas : anuncios;
      const viejo = antes === 'lector' ? anuncios : sintesis.dichas;
      const confirmacion = antes === 'lector' ? VOZ_ACTIVA : LECTOR_ACTIVO;
      await vi.waitFor(() => expect(nuevo).toEqual([confirmacion, LETRA_A]), ESPERA);
      expect(viejo).toEqual([]);
      await escritura().findByText(FALTAN_9, {}, ESPERA);
    },
  );

  it('P8: activar el modo que ya está activo lo confirma otra vez, sin alternar', async () => {
    const { usuario, sintesis } = await practicar('voz');
    expect(boton(USAR_VOZ).getAttribute('aria-pressed')).toBe('true');
    await usuario.click(boton(USAR_VOZ));
    await sonar(sintesis, VOZ_ACTIVA);
    await usuario.click(boton(USAR_VOZ));
    await esperarDichas(sintesis, [VOZ_ACTIVA, VOZ_ACTIVA]);
    expect(boton(USAR_VOZ).getAttribute('aria-pressed')).toBe('true');
    expect(boton(USAR_LECTOR).getAttribute('aria-pressed')).toBe('false');
  });
});

describe('RF-18 y RF-02: la conexión con la voz del sitio', () => {
  it('C1 y C2: la desconexión descarta todo; reconectar la calla y dice dónde sigue', async () => {
    const { usuario, falso, sintesis, anuncios } = await practicar('voz', 10);
    await responder(falso, 1);
    await esperarDichas(sintesis, ['Correcto: la a. Ahora escriba la be.']);
    await usuario.click(boton('Repetir instrucción')); // queda en espera
    falso.desconectarCable();
    await vi.waitFor(() => expect(sintesis.sonando).toBe(DESCONEXION), ESPERA);

    fireEvent.click(boton('Reconectar'));
    expect(sintesis.sonando).toBe('');
    await vi.waitFor(
      () => expect(sintesis.sonando).toBe('Dispositivo listo. Escriba la be.'),
      ESPERA,
    );
    expect(sintesis.dichas).toEqual([
      'Correcto: la a. Ahora escriba la be.',
      DESCONEXION,
      'Dispositivo listo. Escriba la be.',
    ]);
    expect(anuncios).toEqual([]);
  });

  it('C3: si la placa se reinicia, la invitación se calla antes de que vuelva', async () => {
    const { usuario, falso, sintesis } = await practicar('voz');
    await usuario.click(boton(PRESENTAR));
    await confirmar(falso);
    await vi.waitFor(() => expect(sintesis.sonando).toBe(LETRA_A), ESPERA);

    // Se retiene la respuesta al saludo: así se ve qué pasa mientras vuelve a conectarse.
    const emitir = falso.emitir.bind(falso);
    const retenidos: Parameters<typeof emitir>[0][] = [];
    const espia = vi.spyOn(falso, 'emitir').mockImplementation((m) => {
      if (m.t === 'info') retenidos.push(m);
      else emitir(m);
    });
    falso.reiniciar();
    await vi.waitFor(() => expect(retenidos).not.toEqual([]), ESPERA);
    expect(sintesis.sonando).toBe('');
    expect(screen.queryByText(LETRA_A)).toBeNull();
    espia.mockRestore();
    retenidos.forEach(emitir);
    await vi.waitFor(() => expect(sintesis.sonando).toMatch(/^Dispositivo listo\./), ESPERA);
    expect(sintesis.sonando).toMatch(FALTAN_9); // alcanzó a empezar: cuenta
  });

  it.each(['voz', 'lector'] as const)(
    'C4: en modo %s nada invita a tocar sin el ack, y la falla se avisa',
    async (modo) => {
      const { usuario, sintesis, anuncios } = await practicar(modo);
      await usuario.click(boton(PRESENTAR));
      const salida = modo === 'voz' ? sintesis.dichas : anuncios;
      await vi.waitFor(() => expect(salida.at(-1)).toMatch(/^La celda no respondió: /), {
        timeout: 8_000,
      });
      expect(salida).toHaveLength(1);
      expect(modo === 'voz' ? anuncios : sintesis.dichas).toEqual([]);
    },
  );
});

describe('RF-18 y RNF-01: accesibilidad', () => {
  const violaciones = async () =>
    (
      await axe.run(document.body, { rules: { 'color-contrast': { enabled: false } } })
    ).violations.map((v) => `${v.id}: ${v.help}`);
  const niveles = () => screen.getAllByRole('heading').map((h) => Number(h.tagName.slice(1)));

  it('C6: la pregunta no tiene violaciones y sus encabezados no saltan', async () => {
    entrar();
    expect(await violaciones()).toEqual([]);
    expect(niveles()).toEqual([1, 2]);
  });

  it('C6: con la voz, Ajustes va después de Dispositivo y se alcanza con Tab', async () => {
    const { usuario } = await practicar('voz');
    expect(await violaciones()).toEqual([]);
    const ajustes = within(screen.getByRole('region', { name: 'Ajustes' }));
    const grupo = ajustes.getByRole('group', { name: 'Cómo quiere oír el sitio' });
    expect(
      within(grupo)
        .getAllByRole('button')
        .map((b) => b.textContent),
    ).toEqual([USAR_VOZ, USAR_LECTOR]);
    (document.activeElement as HTMLElement | null)?.blur();
    const recorrido: string[] = [];
    for (let i = 0; i < 10; i += 1) {
      await usuario.tab();
      const foco = document.activeElement;
      if (foco instanceof HTMLSelectElement) recorrido.push(foco.value);
      else if (foco instanceof HTMLInputElement) recorrido.push(foco.labels![0]!.textContent);
      else recorrido.push(foco?.textContent ?? '');
    }
    // El primero es el enlace de la cabecera, que solo existe en desarrollo (RF-56). El sexto es la lista del tiempo para cerrar la letra, con su valor.
    expect(recorrido.slice(0, 8)).toEqual([
      'Entrar',
      USAR_VOZ,
      USAR_LECTOR,
      PIZARRA,
      DIRECTA,
      '3',
      'Decir el número de cada punto',
      'Reproducir clics y tonos',
    ]);
    expect(recorrido[8]).toMatch(/^Módulo 0/);
    niveles()
      .slice(1)
      .forEach((n, i) => expect(n).toBeLessThanOrEqual(niveles()[i]! + 1));
  });
});

describe('RF-10 y RF-11: la letra punto por punto con la voz del sitio', () => {
  const listaDeTiempo = () =>
    screen.getByRole('combobox', { name: 'Segundos después de soltar el último botón' });

  it('23: elegir el tiempo lo confirma, y al recorrer rápido solo suena el último', async () => {
    const { usuario, sintesis, anuncios } = await practicar('voz', 10);
    await usuario.selectOptions(listaDeTiempo(), '1');
    const uno = 'Listo. La letra se cierra 1 segundo después de soltar el último botón.';
    await esperarDichas(sintesis, [uno]);
    fireEvent.change(listaDeTiempo(), { target: { value: '4' } });
    fireEvent.change(listaDeTiempo(), { target: { value: '5' } });
    const cinco = 'Listo. La letra se cierra 5 segundos después de soltar el último botón.';
    await esperarDichas(sintesis, [uno, cinco]);
    await pausa(REPOSO_MS);
    expect(sintesis.sonando).toBe(cinco);
    expect(anuncios).toEqual([]);
    expect(document.activeElement).toBe(listaDeTiempo());
  });

  it('67: marcar no corta la consigna; el resultado, al cerrarse la letra, sí', async () => {
    const { usuario, falso, sintesis } = await practicar('voz', 10);
    await usuario.click(boton('Repetir instrucción'));
    await esperarDichas(sintesis, ['Escriba la a.']);
    emitirAcorde(falso, 1);
    await adelantar(2_000);
    expect(sintesis.sonando).toBe('Escriba la a.');
    await adelantar(1_100);
    expect(sintesis.sonando).toBe('Correcto: la a. Ahora escriba la be.');
  });

  it('50: al retirar el cable, lo que suena se calla antes de cerrar el puerto', async () => {
    const { usuario, falso, puerto, sintesis } = await practicar('voz', 10);
    const cerrar = puerto.close.bind(puerto);
    puerto.close = async () => {
      await new Promise((r) => setTimeout(r, 2_000));
      await cerrar();
    };
    emitirAcorde(falso, 1);
    await adelantar(0);
    await usuario.click(boton('Repetir instrucción'));
    await vi.waitFor(() => expect(sintesis.sonando).toBe('Escriba la a.'), ESPERA);
    falso.desconectarCable();
    await adelantar(100);
    expect(sintesis.sonando).toBe('');
    await adelantar(2_000);
    expect(sintesis.sonando).toBe(DESCONEXION);
  });

  it('59: al cambiar de modo con la letra a medias, el resultado sale por el modo nuevo', async () => {
    const { usuario, falso, sintesis, anuncios } = await practicar('voz', 10);
    emitirAcorde(falso, 1);
    await adelantar(0);
    await usuario.click(boton(USAR_LECTOR));
    await adelantar(3_100);
    expect(anuncios.at(-1)).toBe('Correcto: la a. Ahora escriba la be.');
    expect(sintesis.dichas).toEqual([]);
  });

  it('59: también al pasar del lector a la voz', async () => {
    const { usuario, falso, sintesis, anuncios } = await practicar('lector', 10);
    emitirAcorde(falso, 1);
    await adelantar(0);
    await usuario.click(boton(USAR_VOZ));
    await adelantar(1_000);
    await terminarTodo(sintesis); // la confirmación del modo
    await adelantar(2_100);
    expect(sintesis.sonando).toBe('Correcto: la a. Ahora escriba la be.');
    expect(anuncios).toEqual([]);
  });

  it('53: con botones apoyados desde antes del reinicio, pide soltarlos', async () => {
    const { falso, sintesis } = await practicar('voz', 10);
    presionarPunto(falso, 1);
    presionarPunto(falso, 2);
    await adelantar(0);
    falso.reiniciar();
    await adelantar(1_000);
    expect(sintesis.sonando).toBe(
      'Dispositivo listo. Los puntos que había marcado se borraron. Suelte todos los botones y luego escriba la a.',
    );
  });
});

describe('RF-13: elegir la orientación de los botones con la voz del sitio', () => {
  /** Los pulsadores se nombran aquí por su cableado: el 4 es el de arriba a la derecha. */
  const pulsar = async (falso: FirmwareFalso, pulsador: number) => {
    falso.presionarPunto(pulsador);
    falso.soltarPunto(pulsador);
    await cerrarLetra();
  };

  it('19: suena una sola confirmación, la región queda vacía y el foco no se mueve', async () => {
    const { usuario, sintesis, region, anuncios } = await practicar('voz');
    await usuario.click(boton(DIRECTA));
    await vi.waitFor(() => expect(sintesis.sonando).toBe('Listo.'), ESPERA);
    await terminarTodo(sintesis);
    await pausa(REPOSO_MS);
    expect(sintesis.pedidas).toEqual(ELIGIO_DIRECTA);
    expect(region.textContent).toBe('');
    expect(anuncios).toEqual([]);
    expect(document.activeElement).toBe(boton(DIRECTA));
  });

  it('12: con un pulsador presionado, soltarlo no corta la confirmación', async () => {
    const { usuario, falso, sintesis } = await practicar('voz', 10);
    falso.presionarPunto(4);
    await screen.findByText(/^Marcados con el dispositivo:/, {}, ESPERA);
    await confirmarBajada(falso);
    await usuario.click(boton(DIRECTA));
    await sonar(sintesis, 'Listo.');
    await esperarDichas(sintesis, ELIGIO_DIRECTA);
    falso.soltarPunto(4);
    await cerrarLetra();
    expect(sintesis.sonando).toBe(ELIGIO_DIRECTA[1]);
    expect(sintesis.pedidas).toEqual(ELIGIO_DIRECTA);
    expect(celdas(falso)).toEqual([]);

    await pulsar(falso, 1);
    await vi.waitFor(() => expect(sintesis.sonando).toMatch(/^Correcto: la a\./), ESPERA);
  });

  it('14: con una letra subiendo suena la confirmación, y la letra ni se narra ni cuenta', async () => {
    const { usuario, falso, sintesis } = await practicar('voz');
    await usuario.click(boton(PRESENTAR));
    await vi.waitFor(() => expect(celdas(falso)).toHaveLength(1), ESPERA);
    await usuario.click(boton(DIRECTA));
    await sonar(sintesis, 'Listo.');
    await esperarDichas(sintesis, ELIGIO_DIRECTA);
    await confirmar(falso);
    await pausa(REPOSO_MS);
    expect(sintesis.sonando).toBe(ELIGIO_DIRECTA[1]);
    await terminarTodo(sintesis);
    await pausa(REPOSO_MS);
    expect(sintesis.pedidas).toEqual(ELIGIO_DIRECTA);
    expect(escritura().getByText(FALTAN_10)).toBeTruthy();

    await usuario.click(boton(PRESENTAR)); // se puede pedir otra vez
    await confirmar(falso);
    await vi.waitFor(() => expect(sintesis.sonando).toBe(LETRA_A), ESPERA);
  });

  it('15: un resultado termina antes, y después suena solo la última elegida', async () => {
    const { usuario, falso, sintesis } = await practicar('voz', 10);
    await pulsar(falso, 4);
    const resultado = 'Correcto: la a. Ahora escriba la be.';
    await esperarDichas(sintesis, [resultado]);
    await usuario.click(boton(PIZARRA));
    await usuario.click(boton(DIRECTA));
    await pausa(REPOSO_MS);
    expect(sintesis.sonando).toBe(resultado);
    await terminarTodo(sintesis);
    await pausa(REPOSO_MS);
    expect(sintesis.dichas).toEqual([resultado, ...ELIGIO_DIRECTA]);
  });

  it('15 y 17: sin dispositivo también se elige, cuando termina el aviso de conexión', async () => {
    const { usuario, falso, sintesis } = await practicar('voz', 10);
    falso.desconectarCable();
    await vi.waitFor(() => expect(sintesis.sonando).toBe(DESCONEXION), ESPERA);
    await usuario.click(boton(DIRECTA));
    await pausa(REPOSO_MS);
    expect(sintesis.sonando).toBe(DESCONEXION);
    expect(boton(DIRECTA).getAttribute('aria-pressed')).toBe('true');
    await terminarTodo(sintesis);
    expect(sintesis.dichas).toEqual([DESCONEXION, ...ELIGIO_DIRECTA]);
  });

  it.each([
    ['una letra presentada', PRESENTAR, /^Letra 1 de 10\. Toque/],
    ['una consigna', 'Repetir instrucción', /^Escriba la a\.$/],
  ])('15: %s se corta', async (_caso, nombre, sonaba) => {
    const { usuario, falso, sintesis } = await practicar('voz', 10);
    if (nombre === PRESENTAR) await usuario.click(boton(SIGUIENTE));
    await usuario.click(boton(nombre));
    if (nombre === PRESENTAR) await confirmar(falso);
    await vi.waitFor(() => expect(sintesis.sonando).toMatch(sonaba), ESPERA);
    await usuario.click(boton(DIRECTA));
    await vi.waitFor(() => expect(sintesis.sonando).toBe('Listo.'), ESPERA);
    await terminarTodo(sintesis);
    await pausa(REPOSO_MS);
    expect(sintesis.dichas.slice(-2)).toEqual(ELIGIO_DIRECTA);

    await pulsar(falso, 1); // y los pulsadores vuelven a valer
    await vi.waitFor(() => expect(sintesis.sonando).toMatch(/^Correcto: la a\./), ESPERA);
  });
});
