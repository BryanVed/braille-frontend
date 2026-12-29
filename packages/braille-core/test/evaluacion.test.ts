// Capa 4: clasificación de errores generada automáticamente para cada signo.
import { describe, expect, it } from 'vitest';
import {
  MODULOS,
  PUNTOS,
  TABLA,
  describirEvaluacion,
  espejo,
  evaluar,
  letrasDeModulo,
  mascaraAPuntos,
  mascaraDesdeCadena,
  signoPorId,
} from '../src';

const bit = (p: number) => 1 << (p - 1);

describe.each(TABLA)('signo $id', ({ mascara }) => {
  const presentes = mascaraAPuntos(mascara);
  const ausentes = PUNTOS.filter((p) => !presentes.includes(p));

  it('escribirlo igual es acierto', () => {
    expect(evaluar(mascara, mascara).tipo).toBe('acierto');
  });

  it.each(presentes)('quitar el punto %i es faltante', (p) => {
    const e = evaluar(mascara, mascara & ~bit(p));
    expect(e.tipo).toBe('faltante');
    expect(e.faltantes).toEqual([p]);
    expect(e.sobrantes).toEqual([]);
  });

  it.each(ausentes)('agregar el punto %i es sobrante', (p) => {
    const e = evaluar(mascara, mascara | bit(p));
    expect(e.tipo).toBe('sobrante');
    expect(e.sobrantes).toEqual([p]);
    expect(e.faltantes).toEqual([]);
  });

  it.runIf(espejo(mascara) !== mascara)('su espejo es error de espejo', () => {
    expect(evaluar(mascara, espejo(mascara)).tipo).toBe('espejo');
  });
});

describe('mensajes de retroalimentación', () => {
  const s = (id: string) => signoPorId(id)!;
  const mensaje = (esperado: string, recibida: number) =>
    describirEvaluacion(evaluar(s(esperado).mascara, recibida), s(esperado));

  it('acierto', () => {
    expect(mensaje('d', s('d').mascara)).toBe('Correcto: la de.');
  });

  it('espejo nombra la letra que escribió', () => {
    expect(mensaje('d', s('f').mascara)).toBe('Escribió la efe. Es la de, pero invertida.');
  });

  it('espejo sin letra reconocida no inventa una: dice los puntos (F5, caso 70)', () => {
    expect(mensaje('a', 0b001000)).toBe('Marcó el punto 4. Es la a, pero invertida.');
  });

  it('70: lo marcado no es ninguna letra: dice primero qué puntos se marcaron', () => {
    expect(mensaje('a', 0b011000)).toBe(
      'Marcó los puntos 4 y 5. Faltó el punto 1 y sobraron los puntos 4 y 5.',
    );
    expect(mensaje('c', 0b011000)).toBe(
      'Marcó los puntos 4 y 5. Faltó el punto 1 y sobró el punto 5.',
    );
  });

  it('sin ningún punto no dice qué se marcó', () => {
    expect(mensaje('a', 0)).toBe('Faltó el punto 1.');
  });

  it('faltante', () => {
    expect(mensaje('d', s('c').mascara)).toBe('Escribió la ce. Faltó el punto 5.');
  });

  it('sobrante con varios puntos', () => {
    expect(mensaje('a', s('m').mascara)).toBe('Escribió la eme. Sobraron los puntos 3 y 4.');
  });

  it('mixto', () => {
    expect(mensaje('c', s('b').mascara)).toBe(
      'Escribió la be. Faltó el punto 4 y sobró el punto 2.',
    );
  });

  it('sin signo reconocido no inventa una letra', () => {
    expect(mensaje('a', 0b111111)).toBe(
      'Marcó los puntos 1, 2, 3, 4, 5 y 6. Sobraron los puntos 2, 3, 4, 5 y 6.',
    );
  });
});

// ───────────────────────── F7: cada letra que se dicta contra toda respuesta ─────────────────────────

/**
 * La regla de RN-53 escrita otra vez, con listas de puntos: sin `evaluar`, `espejo` ni máscaras. Si las dos
 * se separan, estas pruebas fallan.
 */
const REFLEJO: Readonly<Record<number, number>> = { 1: 4, 2: 5, 3: 6, 4: 1, 5: 2, 6: 3 };
const mismos = (a: readonly number[], b: readonly number[]) =>
  a.length === b.length && a.every((p) => b.includes(p));
const menos = (a: readonly number[], b: readonly number[]) => a.filter((p) => !b.includes(p));

function claseSegunLaRegla(esperados: readonly number[], marcados: readonly number[]) {
  if (mismos(esperados, marcados)) return 'acierto';
  const reflejados = esperados.map((p) => REFLEJO[p]!);
  if (mismos(reflejados, marcados)) return 'espejo';
  const faltan = menos(esperados, marcados).length > 0;
  const sobran = menos(marcados, esperados).length > 0;
  if (faltan && sobran) return 'mixto';
  return faltan ? 'faltante' : 'sobrante';
}

/** Las 27 letras que se dictan: las de todos los módulos. */
const DICTADAS = MODULOS.flatMap(letrasDeModulo);
/** Las 64 combinaciones de puntos, también la vacía. */
const RESPUESTAS = Array.from({ length: 64 }, (_, mascara) => ({
  mascara,
  puntos: [1, 2, 3, 4, 5, 6].filter((_punto, i) => Math.floor(mascara / 2 ** i) % 2 === 1),
}));
const PARES = DICTADAS.flatMap((letra) =>
  RESPUESTAS.map(({ mascara, puntos }) => ({
    letra,
    esperados: RESPUESTAS[letra.mascara]!.puntos,
    mascara,
    marcados: puntos,
    caso: `${letra.id} con ${puntos.join('') || 'nada'}`,
  })),
);

describe('RF-15: todas las letras contra las 64 combinaciones', () => {
  it('se dictan las 27 letras del núcleo', () => {
    expect(DICTADAS.map((l) => l.id).join('')).toBe('abcdefghijklmnopqrstuvxyzñw');
  });

  it('236: cada respuesta recibe la clase, los faltantes y los sobrantes de la regla', () => {
    const segunElCodigo = PARES.map(({ letra, mascara, caso }) => {
      const { tipo, faltantes, sobrantes } = evaluar(letra.mascara, mascara);
      return { caso, tipo, faltantes, sobrantes };
    });
    const segunLaRegla = PARES.map(({ esperados, marcados, caso }) => ({
      caso,
      tipo: claseSegunLaRegla(esperados, marcados),
      faltantes: menos(esperados, marcados),
      sobrantes: menos(marcados, esperados),
    }));
    expect(segunElCodigo).toEqual(segunLaRegla);
  });

  it('250: el resultado solo nombra letras y dice exactamente los puntos que faltaron y sobraron', () => {
    // Las frases se arman aquí otra vez, completas: así falla cualquier palabra, punto o plural de más.
    const enumerar = (puntos: readonly number[]) => puntos.join(', ').replace(/, (\d)$/, ' y $1');
    const conVerbo = (uno: string, varios: string, puntos: readonly number[]) =>
      puntos.length === 0
        ? []
        : [
            `${puntos.length === 1 ? `${uno} el punto` : `${varios} los puntos`} ${enumerar(puntos)}`,
          ];
    const segunLaRegla = PARES.map(({ letra, esperados, mascara, marcados, caso }) => {
      const clase = claseSegunLaRegla(esperados, marcados);
      if (clase === 'acierto') return `${caso}: Correcto: la ${letra.nombre}.`;
      const escrita = TABLA.find(
        (s) => s.mascara === mascara && ['letra', 'letra-especial'].includes(s.categoria),
      );
      const loEscrito = escrita
        ? [`Escribió la ${escrita.nombre}`]
        : conVerbo('Marcó', 'Marcó', marcados);
      const diferencias = [
        ...conVerbo('faltó', 'faltaron', menos(esperados, marcados)),
        ...conVerbo('sobró', 'sobraron', menos(marcados, esperados)),
      ].join(' y ');
      const explicacion =
        clase === 'espejo'
          ? `Es la ${letra.nombre}, pero invertida`
          : diferencias.charAt(0).toUpperCase() + diferencias.slice(1);
      return `${caso}: ${[...loEscrito, explicacion].join('. ')}.`;
    });
    const segunElCodigo = PARES.map(
      ({ letra, mascara, caso }) =>
        `${caso}: ${describirEvaluacion(evaluar(letra.mascara, mascara), letra)}`,
    );
    expect(segunElCodigo).toEqual(segunLaRegla);
  });
});

/**
 * Las mismas respuestas del caso 343 de `braille-backend`
 * (`src/progreso/resultado.spec.ts`): la API y el sitio clasifican igual (RN-53). Quien
 * cambie una fila aquí debe cambiarla allá.
 */
describe('237: el sitio clasifica como la API (caso 343)', () => {
  it.each([
    ['145', '145', 'acierto'],
    ['145', '124', 'espejo'],
    ['145', '14', 'faltante'],
    ['145', '1456', 'sobrante'],
    ['145', '146', 'mixto'],
    ['1', '4', 'espejo'],
    ['14', '14', 'acierto'],
    ['1', '123456', 'sobrante'],
    ['15', '24', 'espejo'],
    ['24', '15', 'espejo'],
    ['124', '145', 'espejo'],
    ['125', '245', 'espejo'],
    ['245', '125', 'espejo'],
    ['3', '6', 'espejo'],
    ['6', '3', 'espejo'],
  ])('se piden los puntos %s y se marcan %s: %s', (esperados, marcados, tipo) => {
    expect(evaluar(mascaraDesdeCadena(esperados), mascaraDesdeCadena(marcados)).tipo).toBe(tipo);
  });
});

describe('RF-15: qué se dice de lo que se marcó', () => {
  const mensaje = (id: string, puntos: string) => {
    const letra = signoPorId(id)!;
    return describirEvaluacion(evaluar(letra.mascara, mascaraDesdeCadena(puntos)), letra);
  };

  it.each([
    ['238', 'd', '124', 'Escribió la efe. Es la de, pero invertida.'],
    ['239', 'c', '14', 'Correcto: la ce.'],
    ['239', 'g', '1245', 'Correcto: la ge.'],
    ['239', 'x', '1346', 'Correcto: la equis.'],
    [
      '244',
      'c',
      '26',
      'Marcó los puntos 2 y 6. Faltaron los puntos 1 y 4 y sobraron los puntos 2 y 6.',
    ],
    ['246', 'u', '346', 'Escribió la o con tilde. Es la u, pero invertida.'],
    ['248', 'a', '2', 'Marcó el punto 2. Faltó el punto 1 y sobró el punto 2.'],
    ['249', 'k', '46', 'Marcó los puntos 4 y 6. Es la ka, pero invertida.'],
    ['249', 'v', '3456', 'Marcó los puntos 3, 4, 5 y 6. Es la uve, pero invertida.'],
  ])('%s: se dicta la %s y se marcan los puntos %s', (_caso, id, puntos, texto) => {
    expect(mensaje(id, puntos)).toBe(texto);
  });
});
