// RF-18: los textos salen de un guion central y tratan a la persona de «usted». Aquí están los que
// no comprueba ninguna otra prueba de la interfaz; los demás se prueban donde suenan.
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { mascaraAPuntos, type Punto } from '@braille/core';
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
