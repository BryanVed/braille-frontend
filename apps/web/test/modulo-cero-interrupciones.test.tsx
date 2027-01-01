// RF-44: lo que interrumpe el módulo 0: el cable, un reinicio, los ajustes y el foco. Los números son los de los
// casos aprobados. Las reglas están probadas en `braille-core`: aquí, lo que se oye y en qué orden, dónde queda
// el foco y lo que se le ordena a la celda.
import { act, cleanup, fireEvent, screen } from '@testing-library/react';
import axe from 'axe-core';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { FirmwareFalso } from '@braille/device/pruebas';
import { ESPERA, NOMBRE_BOTON_RECONECTAR, usarRelojSimulado, type Usuario } from './ayudas';
import * as t from './ayudas-cajetin';
import { enElCajetin, enElCajetinConVoz, usar } from './ayudas-cajetin';
import {
  cambiarOpciones,
  confirmar,
  fallar,
  ordenes,
  pasar,
  presionar,
  pulsar,
  soltar,
  tardarEnCerrarElPuerto,
} from './ayudas-escritura';
import { boton } from './ayudas-modulo';

usarRelojSimulado();
vi.setConfig({ testTimeout: 20_000 });

afterEach(() => {
  cleanup();
  localStorage.clear();
  vi.unstubAllGlobals();
});

const SIN_CONFIRMAR = { responderAck: false };
const LISTO = 'Dispositivo listo.';
const NO_BAJO = 'La celda no confirmó que bajó.';
const DESCONEXION =
  'Se desconectó el dispositivo. Revise el cable y active «Reconectar». Su ejercicio sigue donde lo dejó.';

async function retirarElCable(falso: FirmwareFalso) {
  falso.desconectarCable();
  await vi.waitFor(() => expect(t.region()).toBe(DESCONEXION), ESPERA);
  await pasar(600);
}
async function reconectar(usuario: Usuario) {
  await usuario.click(boton(NOMBRE_BOTON_RECONECTAR));
  await vi.waitFor(() => expect(boton('Menú')).toBeTruthy(), ESPERA);
  await pasar(1_500);
}
async function reiniciar(falso: FirmwareFalso) {
  falso.reiniciar();
  await pasar(1_500);
}
const sinFallasDeAxe = async () => {
  const { violations } = await axe.run(document.body, {
    rules: { 'color-contrast': { enabled: false } },
  });
  expect(violations.map((v) => v.id)).toEqual([]);
};

describe('RF-44 y RF-02: se retira el cable', () => {
  it('394, 407 y 409: queda solo Repetir, que repite el aviso; al volver levanta lo mismo y lo presenta', async () => {
    const { usuario, falso, anuncios } = await enElCajetin('punto 3');
    act(() => boton('Siguiente').focus());
    await retirarElCable(falso);
    expect(t.cuatroBotones()).toEqual(['Repetir']);
    expect(document.activeElement).toBe(boton(NOMBRE_BOTON_RECONECTAR));
    expect(t.seccion().textContent).not.toMatch(/Punto 3: /);
    await sinFallasDeAxe();
    await usuario.click(boton('Repetir'));
    await pasar(500);
    expect(anuncios).toEqual([DESCONEXION, DESCONEXION]);
    anuncios.length = 0;
    falso.recibidos.length = 0;
    await reconectar(usuario);
    expect(anuncios).toEqual([LISTO, t.PUNTO_3_COMPLETO]);
    expect(ordenes(falso)).toEqual([4]);
    expect(t.cuatroBotones()).toEqual(t.CUATRO);
  });

  it('394: no invita a tocar antes del ack', async () => {
    const { usuario, falso, anuncios } = await enElCajetin('punto 3');
    await retirarElCable(falso);
    cambiarOpciones(falso, SIN_CONFIRMAR);
    anuncios.length = 0;
    await usuario.click(boton(NOMBRE_BOTON_RECONECTAR));
    await vi.waitFor(() => expect(boton('Menú')).toBeTruthy(), ESPERA);
    await pasar(700);
    expect(anuncios).toEqual([LISTO]);
    await confirmar(falso);
    await pasar(700);
    expect(anuncios).toEqual([LISTO, t.PUNTO_3_COMPLETO]);
  });

  it.each([
    ['los seis', t.T36],
    ['los seis, descritos', t.T37],
    ['primera forma', t.T38],
    ['última forma, descrita', t.FORMA_1346],
  ] as const)(
    '394: en «%s» repite la pregunta, o la descripción si ya se oyó',
    async (paso, texto) => {
      const { usuario, falso, anuncios } = await enElCajetin(paso);
      await retirarElCable(falso);
      anuncios.length = 0;
      await reconectar(usuario);
      expect(anuncios).toEqual([LISTO, texto]);
    },
  );

  it('395: en la prueba vuelve a la prueba, y lo presionado se olvida', async () => {
    const { usuario, falso, anuncios } = await enElCajetin('prueba');
    await presionar(falso, 2);
    await pasar(500);
    await retirarElCable(falso);
    anuncios.length = 0;
    await reconectar(usuario);
    // El botón sigue presionado (caso 404).
    expect(anuncios).toEqual([`${LISTO} Suelte todos los botones.`, t.T7]);
    await soltar(falso, 2);
    await pulsar(falso, 5);
    await pasar(800);
    expect(anuncios.slice(2)).toEqual(['Cinco']);
  });

  it('396: repite el sonido en que iba', async () => {
    const { usuario, falso, audio, anuncios } = await enElCajetin('segundo sonido');
    await retirarElCable(falso);
    anuncios.length = 0;
    await reconectar(usuario);
    expect(audio.sonidos).toEqual(['otra vez']);
    expect(anuncios).toEqual([LISTO, t.T9]);
  });

  it('443: con la pregunta de Menú, se cancela y vuelve al paso', async () => {
    const { usuario, falso, anuncios } = await enElCajetin('punto 3');
    await usar(usuario, 'Menú', 'Siguiente');
    await retirarElCable(falso);
    anuncios.length = 0;
    await reconectar(usuario);
    expect(anuncios).toEqual([LISTO, t.PUNTO_3_COMPLETO]);
    await usar(usuario, 'Siguiente');
    expect(anuncios.at(-1)).toBe(t.PUNTO_4);
  });

  it('443 y 444: en pausa sigue en pausa, se oye T32 y el foco vuelve a la lista', async () => {
    const { usuario, falso, anuncios } = await enElCajetin('punto 3');
    await usar(usuario, 'Menú', 'Siguiente', 'Confirmar');
    act(() => boton(/^Módulo 1/).focus());
    await retirarElCable(falso);
    expect(t.cuatroBotones()).toEqual([]);
    anuncios.length = 0;
    falso.recibidos.length = 0;
    await usuario.click(boton(NOMBRE_BOTON_RECONECTAR));
    await vi.waitFor(() => expect(boton(/^Módulo 1/)).toBeTruthy(), ESPERA);
    await pasar(1_500);
    expect(anuncios).toEqual([LISTO, t.T32]);
    expect(ordenes(falso).filter((m) => m !== 0)).toEqual([]);
    expect(document.activeElement).toBe(boton(/^Módulo 1/));
  });

  it('403: en pausa mientras se practica el módulo 1, solo habla el módulo 1', async () => {
    const { usuario, falso, anuncios } = await enElCajetin('punto 3');
    await usuario.click(boton(/^Módulo 1/));
    await pasar(500);
    anuncios.length = 0;
    falso.recibidos.length = 0;
    await reiniciar(falso);
    expect(anuncios).toEqual([expect.stringMatching(/^Dispositivo listo\. Módulo 1, Serie 1\./)]);
    expect(ordenes(falso)).toEqual([]);
    await usuario.click(boton(/^Módulo 0/));
    await pasar(500);
    expect(anuncios.at(-1)).toBe(t.PUNTO_3_COMPLETO);
    expect(ordenes(falso)).toEqual([4]);
  });
});

describe('RF-44: el foco al volver el dispositivo', () => {
  it.each(['Siguiente', 'Menú'] as const)('444: vuelve a %s', async (nombre) => {
    const { usuario, falso } = await enElCajetin('punto 3');
    act(() => boton(nombre).focus());
    await retirarElCable(falso);
    await reconectar(usuario);
    expect(document.activeElement).toBe(boton(nombre));
  });

  it('444: vuelve al encabezado, si estaba ahí', async () => {
    const { usuario, falso } = await enElCajetin('punto 3');
    act(() => t.encabezado().focus());
    await retirarElCable(falso);
    await reconectar(usuario);
    expect(document.activeElement).toBe(t.encabezado());
  });

  it('444: vuelve al ajuste donde estaba', async () => {
    const { usuario, falso } = await enElCajetin('punto 3');
    const ajuste = () => screen.getByRole('checkbox', { name: 'Reproducir clics y tonos' });
    act(() => ajuste().focus());
    await retirarElCable(falso);
    await reconectar(usuario);
    expect(document.activeElement).toBe(ajuste());
  });

  it('444: si la persona lo llevó a otro control entretanto, no se mueve', async () => {
    const { usuario, falso } = await enElCajetin('punto 3');
    act(() => boton('Siguiente').focus());
    await retirarElCable(falso);
    cambiarOpciones(falso, { responderHello: false });
    await usuario.click(boton(NOMBRE_BOTON_RECONECTAR));
    await pasar(100);
    const orientacion = boton('Directa, sin espejo');
    act(() => orientacion.focus());
    cambiarOpciones(falso, { responderHello: true });
    await vi.waitFor(() => expect(boton('Menú')).toBeTruthy(), ESPERA);
    await pasar(500);
    expect(document.activeElement).toBe(orientacion);
  });
});

describe('RF-44: el dispositivo se reinicia', () => {
  it('403: no cambia la pantalla ni el foco, y los cuatro botones no se guardan ni dan T33', async () => {
    const { usuario, falso, anuncios } = await enElCajetin('punto 3');
    cambiarOpciones(falso, { responderHello: false });
    act(() => boton('Siguiente').focus());
    falso.reiniciar();
    await pasar(200);
    expect(t.cuatroBotones()).toEqual(t.CUATRO);
    for (const nombre of t.CUATRO) {
      await usuario.click(boton(nombre));
      await pasar(50);
    }
    act(() => boton('Siguiente').focus());
    expect(anuncios).toEqual([]);
    cambiarOpciones(falso, { responderHello: true });
    await pasar(2_500);
    expect(anuncios).toEqual([LISTO, t.PUNTO_3_COMPLETO]);
    expect(ordenes(falso)).toEqual([4]);
    expect(document.activeElement).toBe(boton('Siguiente'));
  });

  it('453: si se reinicia otra vez al levantar lo mismo, no insiste y dice que no respondió', async () => {
    const { usuario, falso, anuncios } = await enElCajetin('punto 1');
    cambiarOpciones(falso, SIN_CONFIRMAR);
    await usuario.click(boton('Siguiente'));
    await pasar(200);
    falso.reiniciar(); // sin dejar pasar 1,5 s: el cliente repetiría la orden
    await pasar(900);
    expect(ordenes(falso)).toEqual([2, 2]);
    expect(anuncios).toEqual([LISTO]);
    falso.reiniciar();
    await pasar(1_500);
    expect(ordenes(falso)).toEqual([2, 2]);
    expect(anuncios).toEqual([LISTO, LISTO, t.NO_RESPONDIO]);
    await usuario.click(boton('Repetir'));
    await pasar(200);
    expect(ordenes(falso)).toEqual([2, 2, 2]);
    await confirmar(falso);
    await pasar(500);
    expect(anuncios.at(-1)).toBe(t.PUNTO_2);
  });

  it('404: si vuelve con un botón presionado, pide soltarlo y no cuenta', async () => {
    const { falso, anuncios } = await enElCajetin('prueba');
    await presionar(falso, 2);
    await pasar(500);
    anuncios.length = 0;
    await reiniciar(falso);
    expect(anuncios[0]).toBe('Dispositivo listo. Suelte todos los botones.');
    expect(anuncios.at(-1)).toBe(t.T7);
    await soltar(falso, 2);
    await pasar(500);
    expect(anuncios.at(-1)).toBe(t.T7);
    await pulsar(falso, 5);
    await pasar(800);
    expect(anuncios.at(-1)).toBe('Cinco');
  });

  it('404: con la voz, el aviso de soltar no pierde qué hacer', async () => {
    const { falso, sintesis } = await enElCajetinConVoz('prueba');
    await presionar(falso, 2);
    await pasar(300);
    sintesis.terminar();
    sintesis.dichas.length = 0;
    await reiniciar(falso);
    const conAviso = 'Dispositivo listo. Suelte todos los botones.';
    expect(sintesis.sonando).toBe(conAviso); // cortó el primero, que todavía sonaba
    sintesis.terminar();
    await pasar(100);
    expect(sintesis.dichas).toEqual([LISTO, conAviso, t.T7]);
  });
});

describe('RF-44: los ajustes a la mitad', () => {
  const directa = () => boton('Directa, sin espejo');
  const casillaDeSonidos = () => screen.getByRole('checkbox', { name: 'Reproducir clics y tonos' });

  it('389: en la prueba descarta lo presionado, explica la orientación y repite qué hacer', async () => {
    const { usuario, falso, anuncios } = await enElCajetin('prueba');
    await presionar(falso, 2);
    await pasar(500);
    anuncios.length = 0;
    await usuario.click(directa());
    await pasar(500);
    expect(anuncios).toHaveLength(1);
    expect(anuncios[0]).toMatch(/mismo orden que la celda/);
    expect(anuncios[0]!.endsWith(t.T7)).toBe(true);
    await soltar(falso, 2);
    await pasar(500);
    expect(anuncios).toHaveLength(1);
    await pulsar(falso, 4); // en pizarra es el 4; ahora ese botón es el 1
    await pasar(1_500);
    expect(anuncios.slice(1)).toEqual(['Uno']);
  });

  it('462: con la celda confirmada, explica y repite la invitación sin moverla', async () => {
    const { usuario, falso, anuncios } = await enElCajetin('punto 3');
    await usuario.click(directa());
    await pasar(500);
    expect(anuncios).toHaveLength(1);
    expect(anuncios[0]!.endsWith(t.PUNTO_3_COMPLETO)).toBe(true);
    expect(ordenes(falso)).toEqual([]);
  });

  it('462: con la orden en camino, solo explica, y la invitación espera el ack sin cortarla', async () => {
    const { usuario, falso, sintesis } = await enElCajetinConVoz('punto 1');
    cambiarOpciones(falso, SIN_CONFIRMAR);
    await usuario.click(boton('Siguiente'));
    await pasar(100);
    await usuario.click(directa());
    await pasar(100);
    expect(sintesis.dichas.at(-1)).toBe('Listo.'); // la voz parte la explicación en frases
    await confirmar(falso);
    await pasar(100);
    expect(sintesis.dichas.at(-1)).toBe('Listo.');
    sintesis.dichas.length = 0;
    sintesis.terminaSola = true;
    sintesis.terminar();
    await pasar(300);
    expect(sintesis.dichas.at(-1)).toBe(t.PUNTO_2);
    const explicacion = sintesis.dichas.slice(0, -1).join(' ');
    expect(explicacion).toMatch(/mismo orden que la celda/);
    expect(explicacion).not.toMatch(/Toque/);
    expect(ordenes(falso)).toEqual([2]);
  });

  it('462: si la celda había fallado, repite el aviso y no invita', async () => {
    const { usuario, falso, anuncios } = await enElCajetin('punto 1');
    cambiarOpciones(falso, SIN_CONFIRMAR);
    await usuario.click(boton('Siguiente'));
    await pasar(100);
    await fallar(falso);
    await pasar(300);
    const aviso = anuncios.at(-1)!;
    anuncios.length = 0;
    await usuario.click(directa());
    await pasar(500);
    expect(anuncios).toHaveLength(1);
    expect(anuncios[0]!.endsWith(aviso)).toBe(true);
    expect(anuncios[0]).not.toMatch(/Toque la celda/);
  });

  it('389 y 407: sin dispositivo, un ajuste no invita a tocar; al volver rige el nuevo', async () => {
    const { usuario, falso, anuncios } = await enElCajetin('punto 3');
    await retirarElCable(falso);
    anuncios.length = 0;
    await usuario.click(directa());
    await usuario.click(casillaDeSonidos());
    await pasar(1_000);
    expect(anuncios.filter((a) => /Toque|pulse/.test(a))).toEqual([]);
    anuncios.length = 0;
    await reconectar(usuario);
    expect(anuncios.at(-1)).toBe(t.PUNTO_3_COMPLETO);
    await usar(usuario, 'Siguiente', 'Siguiente', 'Siguiente', 'Confirmar');
    expect(anuncios.at(-1)).toBe(t.T6);
  });

  it('392: al apagar los sonidos en la prueba no hay más clics, y los números siguen', async () => {
    const { usuario, falso, audio, anuncios } = await enElCajetin('prueba', {}, { audio: true });
    await usuario.click(casillaDeSonidos());
    await pasar(300);
    anuncios.length = 0;
    await pulsar(falso, 5);
    await pasar(500);
    expect(audio.sonidos).toEqual([]);
    expect(anuncios).toEqual(['Cinco']);
  });

  const PARA_SEGUIR = 'Para continuar, pulse Confirmar.';
  it.each(['primer sonido', 'segundo sonido'] as const)(
    '465: al apagarlos en el %s no avanza solo, y dice cómo seguir',
    async (paso) => {
      const { usuario, falso, audio, anuncios } = await enElCajetin(paso);
      await usuario.click(casillaDeSonidos());
      await pasar(500);
      expect(anuncios).toEqual([PARA_SEGUIR]);
      await usar(usuario, 'Repetir', 'Siguiente');
      expect(anuncios).toEqual([PARA_SEGUIR, PARA_SEGUIR, t.T33]);
      expect(audio.sonidos).toEqual([]);
      await usar(usuario, 'Confirmar');
      expect(anuncios.at(-1)).toBe(t.T10A_TRAS_LA_PRUEBA);
      expect(audio.sonidos).toEqual([]);
      expect(ordenes(falso)).toEqual([]);
    },
  );

  it('465: con la voz se confirma el ajuste y después se dice cómo seguir', async () => {
    const { usuario, sintesis } = await enElCajetinConVoz('primer sonido');
    await usuario.click(casillaDeSonidos());
    await pasar(500);
    sintesis.terminaSola = true;
    sintesis.terminar();
    await pasar(500);
    expect(sintesis.dichas.join(' ')).toMatch(
      /^.*(clics|sonidos|tonos).*\. Para continuar, pulse Confirmar\.$/i,
    );
  });

  it('465: si los activa otra vez antes de seguir, continúa en el mismo paso', async () => {
    const { usuario, audio, anuncios } = await enElCajetin('primer sonido');
    await usuario.click(casillaDeSonidos());
    await pasar(500);
    await usuario.click(casillaDeSonidos());
    await pasar(500);
    audio.notas.length = 0;
    anuncios.length = 0;
    await usar(usuario, 'Siguiente');
    expect(audio.sonidos).toEqual(['otra vez']);
    expect(anuncios).toEqual([t.T9]);
  });

  it('465: si el navegador deja de poder reproducirlos, no se habla de un sonido que no sonó', async () => {
    const { usuario, audio, anuncios } = await enElCajetin('prueba', {}, { audio: true });
    audio.fallaAlSonar = true;
    await usar(usuario, 'Confirmar');
    await pasar(1_000);
    expect(anuncios.filter((a) => a.includes('Este sonido'))).toEqual([]);
    expect(anuncios.at(-1)).toMatch(/Para continuar, pulse Confirmar\.$/);
  });

  it('393: del lector a la voz sigue en el mismo punto y nunca suenan los dos', async () => {
    const { usuario, falso, anuncios } = await enElCajetin('punto 3');
    const { SintesisFalsa, instalarSintesis } = await import('./sintesis-falsa');
    const sintesis = instalarSintesis(new SintesisFalsa());
    sintesis.terminaSola = true;
    await usuario.click(boton('Usar la voz del sitio'));
    await pasar(1_500);
    anuncios.length = 0;
    sintesis.dichas.length = 0;
    await usar(usuario, 'Siguiente');
    expect(sintesis.dichas).toEqual([t.PUNTO_4]);
    expect(anuncios).toEqual([]);
    expect(ordenes(falso)).toEqual([8]);
  });

  it('393: si la celda se movía, el paso sale por el modo nuevo', async () => {
    const { usuario, falso, sintesis, anuncios } = await enElCajetinConVoz('punto 1');
    sintesis.terminaSola = true;
    cambiarOpciones(falso, SIN_CONFIRMAR);
    await usuario.click(boton('Siguiente'));
    await pasar(100);
    await usuario.click(boton('Usar mi lector de pantalla'));
    await confirmar(falso);
    await pasar(1_500);
    expect(anuncios.at(-1)).toBe(t.PUNTO_2);
    expect(sintesis.dichas).not.toContain(t.PUNTO_2);
  });

  it('393: lo que la voz no alcanzó a empezar se dice por el lector, una vez', async () => {
    const { usuario, falso, sintesis, anuncios } = await enElCajetinConVoz('punto 1');
    sintesis.empiezaSola = false; // el navegador todavía no hace sonar el paso
    await usuario.click(boton('Siguiente'));
    await pasar(100);
    expect(sintesis.sonando).toBe(t.PUNTO_2);
    await usuario.click(boton('Usar mi lector de pantalla'));
    await pasar(1_500);
    expect(anuncios.filter((a) => a === t.PUNTO_2)).toHaveLength(1);
    expect(anuncios.at(-1)).toBe(t.PUNTO_2);
    expect(ordenes(falso)).toEqual([2]);
  });

  it('393 y 425: el aviso de que la celda no bajó tampoco se pierde', async () => {
    const { usuario, falso, sintesis, anuncios } = await enElCajetinConVoz('punto 1');
    cambiarOpciones(falso, SIN_CONFIRMAR);
    for (const nombre of ['Menú', 'Siguiente', 'Confirmar']) await usuario.click(boton(nombre));
    await pasar(100);
    await fallar(falso);
    await pasar(100);
    expect(sintesis.sonando).toBe(t.T32); // el aviso espera
    await usuario.click(boton('Usar mi lector de pantalla'));
    await pasar(1_500);
    expect(anuncios.at(-1)).toBe(t.NO_BAJO);
    expect(anuncios).not.toContain(t.T32); // ya se oía
  });
});

describe('RF-44 y P62: el nombre de los cuatro botones con la voz del sitio', () => {
  it('427, 429 y 430: se oye al llegar el foco, corta la instrucción y no cambia la pantalla', async () => {
    const { usuario, sintesis } = await enElCajetinConVoz('punto 1');
    await usar(usuario, 'Repetir');
    expect(sintesis.sonando).toBe(t.T2);
    const seVe = () => screen.queryAllByText(t.T2).length;
    const antes = seVe();
    sintesis.dichas.length = 0;
    for (const nombre of ['Siguiente', 'Confirmar', 'Menú']) {
      await usuario.tab();
      await pasar(100);
      expect(sintesis.sonando).toBe(nombre);
    }
    expect(sintesis.dichas).toEqual(['Siguiente', 'Confirmar', 'Menú']);
    expect(seVe()).toBe(antes);
    expect(t.region()).toBe('');
  });

  it('338 y 428: el nombre sale antes que «La celda no confirmó que bajó.», y no corta ese aviso', async () => {
    const { usuario, falso, sintesis } = await enElCajetinConVoz('punto 6');
    const siguienteControl = async () => {
      await usuario.tab();
      await pasar(100);
      return document.activeElement?.textContent ?? '';
    };
    cambiarOpciones(falso, SIN_CONFIRMAR);
    await usar(usuario, 'Confirmar');
    expect(sintesis.sonando).toMatch(/^Ahora, los botones de puntos/); // T5
    await fallar(falso);
    const primero = await siguienteControl();
    expect(primero).toBe('Repetir');
    expect(sintesis.sonando).toBe(primero); // corta la explicación, no el aviso que espera
    sintesis.terminar();
    await pasar(100);
    expect(sintesis.sonando).toBe(NO_BAJO);
    const segundo = await siguienteControl();
    expect(sintesis.sonando).toBe(NO_BAJO);
    sintesis.terminar();
    await pasar(100);
    expect(sintesis.sonando).toBe(segundo);
    sintesis.terminar();
    await pasar(1_000);
    expect(sintesis.dichas.filter((dicha) => dicha === NO_BAJO)).toHaveLength(1);
  });

  it('428: espera al número de un punto', async () => {
    const { usuario, falso, sintesis } = await enElCajetinConVoz('prueba');
    await pulsar(falso, 5);
    await pasar(100);
    act(() => boton('Repetir').focus());
    await usuario.tab();
    await pasar(100);
    expect(sintesis.sonando).toBe('Cinco');
    sintesis.terminar();
    await pasar(100);
    expect(sintesis.dichas).toEqual(['Cinco', 'Siguiente']);
  });

  it.each(['esperaba su turno', 'ya estaba en la voz'])(
    '428: si la placa se reinicia y el nombre %s, sale después de «Dispositivo listo»',
    async (donde) => {
      const { falso, sintesis } = await enElCajetinConVoz('prueba');
      falso.reiniciar();
      await vi.waitFor(() => expect(sintesis.sonando).toBe(LISTO));
      act(() => boton('Menú').focus());
      await pasar(400);
      expect(sintesis.sonando).toBe(LISTO);
      sintesis.empiezaSola = false; // el navegador todavía no hace sonar el nombre
      if (donde === 'ya estaba en la voz') {
        sintesis.terminar();
        await pasar(100);
        expect(sintesis.sonando).toBe('Menú');
      }
      sintesis.dichas.length = 0;
      sintesis.pedidas.length = 0;
      falso.reiniciar();
      await vi.waitFor(() => expect(sintesis.pedidas).toContain(LISTO));
      expect(document.activeElement).toBe(boton('Menú'));
      sintesis.empiezaSola = true;
      sintesis.terminaSola = true;
      sintesis.empezar();
      await pasar(3_000);
      expect(sintesis.dichas.slice(0, 2)).toEqual([LISTO, 'Menú']);
      expect(sintesis.dichas.slice(2).join(' ')).toBe(t.T7);
    },
  );

  it('428: si los botones desaparecen antes de que el nombre suene, no se dice', async () => {
    const { falso, sintesis } = await enElCajetinConVoz('punto 3');
    await tardarEnCerrarElPuerto();
    falso.desconectarCable();
    await pasar(100);
    sintesis.empiezaSola = false;
    act(() => boton('Menú').focus());
    await pasar(100);
    expect(sintesis.sonando).toBe('Menú');
    sintesis.empiezaSola = true;
    sintesis.dichas.length = 0;
    await pasar(600);
    expect(document.activeElement).toBe(boton(NOMBRE_BOTON_RECONECTAR));
    sintesis.terminaSola = true;
    sintesis.terminar();
    await pasar(1_000);
    expect(sintesis.dichas).toEqual([DESCONEXION]);
  });
});

describe('RF-44: el foco dentro del módulo', () => {
  it('431: si la persona lo tenía fuera del módulo, al cambiar de parte no se mueve', async () => {
    const { usuario } = await enElCajetin('punto 6');
    const ajuste = screen.getByRole('checkbox', { name: 'Reproducir clics y tonos' });
    act(() => ajuste.focus());
    fireEvent.click(boton('Confirmar')); // sin mover el foco
    await pasar(500);
    expect(t.region()).toBe(t.T5);
    expect(document.activeElement).toBe(ajuste);
    expect(usuario).toBeTruthy();
  });

  it('431: el foco llega al encabezado antes que el aviso', async () => {
    const { usuario } = await enElCajetin('punto 6');
    const focos: string[] = [];
    new MutationObserver(() => {
      if (t.region() === t.T5) focos.push(document.activeElement?.tagName ?? '');
    }).observe(screen.getByRole('status'), {
      childList: true,
      characterData: true,
      subtree: true,
    });
    await usar(usuario, 'Confirmar');
    expect(focos).toEqual(['H2']);
  });

  it('408: repetir con la orden en camino no manda otra; la invitación sale con ese ack', async () => {
    const { usuario, falso, anuncios } = await enElCajetin('punto 1');
    cambiarOpciones(falso, SIN_CONFIRMAR);
    await usuario.click(boton('Siguiente'));
    await pasar(100);
    await usuario.click(boton('Repetir'));
    act(() => falso.emitir({ t: 'key', k: 'repeat' }));
    await pasar(200);
    expect(ordenes(falso)).toEqual([2]);
    await confirmar(falso);
    await pasar(500);
    expect(anuncios).toEqual([t.PUNTO_2]);
  });

  it('408: repetir con un botón presionado no lo pierde ni lo duplica', async () => {
    const { usuario, falso, anuncios } = await enElCajetin('prueba');
    await presionar(falso, 5);
    await pasar(500);
    await usar(usuario, 'Repetir');
    await pasar(500);
    await soltar(falso, 5);
    await pasar(1_000);
    expect(anuncios).toEqual(['Cinco', t.T7]);
  });

  it('409: el módulo entero, solo con el teclado, sin perder nunca el foco', async () => {
    const { usuario, falso } = await enElCajetin('entrada', {}, { audio: true });
    const conTeclado = async (nombre: t.AccionDeLaPagina) => {
      for (let i = 0; i < 40 && document.activeElement !== boton(nombre); i += 1) {
        await usuario.tab();
      }
      expect(document.activeElement).toBe(boton(nombre));
      await usuario.keyboard('{Enter}');
      await pasar(400);
      expect(document.activeElement).not.toBe(document.body);
    };
    for (const nombre of t.HASTA['última forma, descrita']) await conTeclado(nombre);
    expect(t.region()).toBe(t.FORMA_1346);
    await conTeclado('Confirmar');
    expect(t.region()).toBe(t.T5);
    await conTeclado('Confirmar');
    expect(t.region()).toBe(t.T7);
    await conTeclado('Confirmar');
    await pasar(600);
    expect(t.region()).toBe(t.T8);
    await conTeclado('Siguiente');
    await pasar(600);
    expect(t.region()).toBe(t.T9);
    await conTeclado('Confirmar'); // empieza a buscar: el foco va al área
    expect(t.region()).toBe(t.T10A);
    expect(document.activeElement).toBe(t.area());
    await pasar(t.loQueTardaEnLeerse(t.T10A));
    expect(t.region()).toBe(t.T10B);
    await conTeclado('Menú');
    await conTeclado('Siguiente');
    await conTeclado('Confirmar');
    expect(t.region()).toBe(t.T32);
    expect(document.activeElement?.textContent).toBe('Módulos');
    await sinFallasDeAxe();
    expect(ordenes(falso).at(-1)).toBe(0);
  });

  it.each(['punto 1', 'primera forma', 'segundo sonido'] as const)(
    '409: la pregunta de Menú en «%s», sin fallas de axe',
    async (paso) => {
      const { usuario } = await enElCajetin(paso);
      await usar(usuario, 'Menú');
      await sinFallasDeAxe();
    },
  );
});
