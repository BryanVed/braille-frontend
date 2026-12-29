// RF-18: los textos salen de un guion central y tratan a la persona de «usted». Aquí están los que
// no comprueba ninguna otra prueba de la interfaz; los demás se prueban donde suenan.
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  MODULOS,
  describirEvaluacion,
  evaluar,
  letrasDeModulo,
  mascaraAPuntos,
  mascaraDesdeCadena,
  signoPorId,
  type Punto,
} from '@braille/core';
import { App } from '../src/App';
import * as guion from '../src/narracion/guion';
import { ESPERA, NOMBRE_BOTON_CONECTAR, puertoFalso, simularSerial } from './ayudas';
import { esNumero } from './numeros';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('RF-18: guion en «usted»', () => {
  it.each([
    [guion.CELDA_VIRTUAL_VACIA, 'La celda está vacía: marque al menos un punto.'],
    [guion.noConfirmoQueBajo(true), 'La celda no confirmó que bajó. Puede seguir escribiendo.'],
    [guion.noConfirmoQueBajo(false), 'La celda no confirmó que bajó.'],
    [guion.SIN_PUNTOS_ESCRITOS, 'Todavía no ha presionado ningún punto.'],
    [
      guion.acordeEnCurso({ presionados: 1, acorde: 3 }, 'teclado'),
      'Escribiendo con el teclado: puntos 1 y 2. Ya soltó punto 2, pero sigue en el acorde.',
    ],
    [
      guion.AREA_DE_ESCRITURA,
      'Área de escritura. Use F, D y S para los puntos 1, 2 y 3; J, K y L para los puntos 4, 5 y 6. Al escribir, suelte todas las teclas para confirmar. Espacio repite qué hacer.',
    ],
    [
      guion.NOTA_PRESENTACION,
      'Se levanta una letra en la celda para que la reconozca al tacto por su forma. Puede presentarla cuantas veces quiera.',
    ],
    [
      guion.NOTA_PUNTOS_SUELTOS,
      'Levante un solo punto, para reconocer su posición o revisar que cada servo sube y baja.',
    ],
    [guion.notaLectura(false), 'Elija un signo y levántelo en el simulador para tocarlo.'],
    [guion.CONSIGNA_ESCRITA, 'Escriba'],
    [guion.marcadosConElDispositivo(9), 'Marcados con el dispositivo: puntos 1 y 4.'],
    [
      guion.tiempoElegido(5),
      'Listo. La letra se cierra 5 segundos después de soltar el último botón.',
    ],
  ])('%s', (texto, esperado) => {
    expect(texto).toBe(esperado);
  });

  it.each<[Punto[], Punto[], string]>([
    [[1], [], 'Uno'],
    [[2], [], 'Dos'],
    [[3], [], 'Tres'],
    [[1, 4], [], 'Uno y cuatro'],
    [[1, 4, 5], [], 'Uno, cuatro y cinco'],
    [[5, 4], [], 'Cinco y cuatro'],
    [[], [4], 'El cuatro ya está marcado'],
    [[], [1, 4], 'El uno y el cuatro ya están marcados'],
    [[], [1, 2, 6], 'El uno, el dos y el seis ya están marcados'],
    [[5], [4], 'Cinco. El cuatro ya está marcado'],
  ])('RF-50: puntos nuevos %j y repetidos %j', (nuevos, repetidos, esperado) => {
    expect(guion.numerosDePuntos(nuevos, repetidos)).toBe(esperado);
  });

  it('RF-50: los que esperaron se resumen', () => {
    expect(guion.puntosMarcados([1, 4])).toBe('Puntos marcados: uno y cuatro');
    expect(guion.numerosQueEsperaron([1, 5], [4])).toBe(
      'Puntos marcados: uno y cinco. El cuatro ya está marcado',
    );
    expect(guion.numerosQueEsperaron([], [4])).toBe('El cuatro ya está marcado');
    expect(guion.puntosMarcados([3])).toBe('Punto marcado: tres');
  });

  it('RF-50: las pruebas reconocen cada texto de números, y ningún otro', () => {
    const conjuntos = Array.from({ length: 64 }, (_, mascara) => mascaraAPuntos(mascara));
    const textos = conjuntos.flatMap((nuevos, i) =>
      conjuntos
        .filter((_, j) => (i & j) === 0 && i + j > 0)
        .flatMap((repetidos) => [
          guion.numerosDePuntos(nuevos, repetidos),
          guion.numerosQueEsperaron(nuevos, repetidos),
        ]),
    );
    expect(textos.filter((texto) => !esNumero(texto))).toEqual([]);
    const ajenos = [
      'Uno, uno',
      'Uno, dos',
      'Puntos marcados: dos y dos',
      'Punto marcados: uno',
      'Puntos marcado: uno',
      'Puntos marcados: uno',
      'Punto marcado: uno y dos',
      'El dos ya están marcados',
      'Marcados con el dispositivo: puntos 1 y 4.',
    ];
    expect(ajenos.filter(esNumero)).toEqual([]);
  });

  it('258: ningún resultado se confunde con el número de un punto', () => {
    const resultados = MODULOS.flatMap(letrasDeModulo).flatMap((letra) =>
      Array.from({ length: 64 }, (_, mascara) =>
        describirEvaluacion(evaluar(letra.mascara, mascara), letra),
      ),
    );
    expect(resultados).toHaveLength(27 * 64);
    expect(resultados.filter(esNumero)).toEqual([]);
  });

  it('la falla del puerto ocupado también', async () => {
    const usuario = userEvent.setup();
    const { puerto } = puertoFalso({ puertoOcupado: true });
    simularSerial(() => Promise.resolve(puerto));
    render(<App permitirSimulador={false} />);

    await usuario.click(screen.getByRole('button', { name: NOMBRE_BOTON_CONECTAR }));

    const aviso = await screen.findByText(/^No se pudo conectar/, {}, ESPERA);
    expect(aviso.textContent).toBe(
      'No se pudo conectar: El puerto está ocupado o no responde. Cierre el monitor serie o la otra pestaña que lo use y vuelva a intentarlo.',
    );
  });
});

describe('RF-15: cómo se nombra lo que no es una letra', () => {
  const m = mascaraDesdeCadena;
  const signo = (id: string) => signoPorId(id)!;

  it.each([
    [
      '254',
      guion.ultimoAcorde(m('14'), 'dispositivo', 'pizarra'),
      'Última letra con el dispositivo, en pizarra: puntos 1 y 4, la ce.',
    ],
    [
      '254: con tilde también es letra',
      guion.ultimoAcorde(m('346'), 'teclado', 'pizarra'),
      'Último acorde con el teclado: puntos 3, 4 y 6, la o con tilde.',
    ],
    [
      '255: la coma, con los botones',
      guion.ultimoAcorde(m('2'), 'dispositivo', 'pizarra'),
      'Última letra con el dispositivo, en pizarra: punto 2, que no es ninguna letra.',
    ],
    [
      '255: ni siquiera es un signo, con el teclado',
      guion.ultimoAcorde(m('4'), 'teclado', 'pizarra'),
      'Último acorde con el teclado: punto 4, que no es ninguna letra.',
    ],
    [
      '255: el signo de mayúscula, con la celda virtual',
      guion.ultimoAcorde(m('46'), 'celda virtual', 'directa'),
      'Último acorde con la celda virtual: puntos 4 y 6, que no es ninguna letra.',
    ],
    ['256', guion.signoLevantado(signo('coma')), 'Coma: punto 2. Ya puede tocar la celda.'],
    [
      '256: con una letra no cambia',
      guion.signoLevantado(signo('c')),
      'La ce: puntos 1 y 4. Ya puede tocar la celda.',
    ],
    ['256', guion.celdaLevantada(m('2')), 'En la celda: punto 2, coma.'],
    ['256', guion.celdaLevantada(m('46')), 'En la celda: puntos 4 y 6, signo de mayúscula.'],
    [
      '256: con una letra no cambia',
      guion.celdaLevantada(m('14')),
      'En la celda: puntos 1 y 4, la ce.',
    ],
    [
      '256: sin signo no cambia',
      guion.celdaLevantada(m('4')),
      'En la celda: punto 4, que no corresponde a ningún signo.',
    ],
  ])('%s: «%s»', (_caso, texto, esperado) => {
    expect(texto).toBe(esperado);
  });
});
