// Estructura de cada módulo (RF-48): lectura, luego escritura, y aprobación. Las letras están
// escritas a mano para que la prueba no repita el error del código.
import { describe, expect, it } from 'vitest';
import {
  MODULOS,
  PROGRESO_INICIAL,
  escrituraHabilitada,
  letrasDeModulo,
  moduloAbierto,
  moduloAprobado,
  pendientesDeEscribir,
  pendientesDePresentar,
  registrarAcierto,
  registrarPresentacion,
  signoPorId,
  type Modulo,
  type Progreso,
  type Signo,
} from '../src';

const [M0, M1, M2, M3] = MODULOS as readonly [Modulo, Modulo, Modulo, Modulo];
/** Mientras RF-44 no exista, el módulo 0 no se puede practicar. */
const SIN_MODULO_0 = [M1, M2, M3];

const ids = (signos: readonly Signo[]) => signos.map((s) => s.id).join('');
const signo = (id: string) => signoPorId(id)!;

const presentar = (progreso: Progreso, modulo: Modulo, letras: string) =>
  [...letras].reduce((p, id) => registrarPresentacion(p, modulo, signo(id)), progreso);
const acertar = (progreso: Progreso, modulo: Modulo, letras: string) =>
  [...letras].reduce((p, id) => registrarAcierto(p, modulo, signo(id)), progreso);

describe('fase de lectura (RF-48)', () => {
  it('C1: al empezar, la escritura está cerrada y faltan las 10 letras', () => {
    expect(escrituraHabilitada(PROGRESO_INICIAL, M1)).toBe(false);
    expect(ids(pendientesDePresentar(PROGRESO_INICIAL, M1))).toBe('abcdefghij');
  });

  it('C2: con 9 de 10 presentadas sigue cerrada y falta la j', () => {
    const progreso = presentar(PROGRESO_INICIAL, M1, 'abcdefghi');

    expect(escrituraHabilitada(progreso, M1)).toBe(false);
    expect(ids(pendientesDePresentar(progreso, M1))).toBe('j');
  });

  it('C3: al presentar la décima se abre la escritura, sin aprobar el módulo', () => {
    const progreso = presentar(PROGRESO_INICIAL, M1, 'abcdefghij');

    expect(escrituraHabilitada(progreso, M1)).toBe(true);
    expect(moduloAprobado(progreso, M1)).toBe(false);
    expect(ids(pendientesDeEscribir(progreso, M1))).toBe('abcdefghij');
  });

  it('C4: repetir una letra ya presentada no reemplaza a la que falta', () => {
    const progreso = presentar(PROGRESO_INICIAL, M1, 'abcdefghia');

    expect(escrituraHabilitada(progreso, M1)).toBe(false);
    expect(ids(pendientesDePresentar(progreso, M1))).toBe('j');
  });

  it('C5: el orden en que se presentan no importa', () => {
    expect(escrituraHabilitada(presentar(PROGRESO_INICIAL, M1, 'jihgfedcba'), M1)).toBe(true);
  });
});

describe('fase de escritura y aprobación (RF-48)', () => {
  /** Módulo 1 con la lectura completa y ningún acierto. */
  const leerModulo1 = () => presentar(PROGRESO_INICIAL, M1, 'abcdefghij');

  it('C6: con aciertos en 9 de 10 el módulo no se aprueba y el siguiente sigue cerrado', () => {
    const progreso = acertar(leerModulo1(), M1, 'abcdefghi');

    expect(moduloAprobado(progreso, M1)).toBe(false);
    expect(ids(pendientesDeEscribir(progreso, M1))).toBe('j');
    expect(moduloAbierto(progreso, M2, SIN_MODULO_0)).toBe(false);
  });

  it('C7: con el décimo acierto se aprueba y solo se abre el módulo siguiente', () => {
    const progreso = acertar(leerModulo1(), M1, 'abcdefghij');

    expect(moduloAprobado(progreso, M1)).toBe(true);
    expect(moduloAbierto(progreso, M2, SIN_MODULO_0)).toBe(true);
    expect(moduloAbierto(progreso, M3, SIN_MODULO_0)).toBe(false);
    expect(escrituraHabilitada(progreso, M2)).toBe(false);
  });

  it('C8: repetir un acierto no reemplaza al que falta', () => {
    const progreso = acertar(leerModulo1(), M1, 'abcdefghia');

    expect(moduloAprobado(progreso, M1)).toBe(false);
    expect(ids(pendientesDeEscribir(progreso, M1))).toBe('j');
  });

  it('C9: un acierto con la lectura incompleta no cuenta', () => {
    const conAcierto = acertar(presentar(PROGRESO_INICIAL, M1, 'abcdefghi'), M1, 'a');
    const progreso = presentar(conAcierto, M1, 'j');

    expect(ids(pendientesDeEscribir(progreso, M1))).toBe('abcdefghij');
  });

  it('C10: una letra de otro módulo no cambia nada', () => {
    const leido = leerModulo1();
    const progreso = acertar(presentar(leido, M1, 'k'), M1, 'k');

    expect(progreso).toEqual(leido);
    expect(ids(pendientesDePresentar(progreso, M2))).toBe('klmnopqrst');
  });

  it('C13: un módulo aprobado sigue aprobado si se vuelve a practicar', () => {
    const aprobado = acertar(leerModulo1(), M1, 'abcdefghij');
    const progreso = acertar(presentar(aprobado, M1, 'a'), M1, 'a');

    expect(moduloAprobado(progreso, M1)).toBe(true);
    expect(moduloAbierto(progreso, M2, SIN_MODULO_0)).toBe(true);
  });

  it('registrar no modifica el progreso anterior', () => {
    const leido = leerModulo1();
    acertar(leido, M1, 'a');

    expect(ids(pendientesDeEscribir(leido, M1))).toBe('abcdefghij');
    expect(ids(pendientesDePresentar(PROGRESO_INICIAL, M1))).toBe('abcdefghij');
  });
});

describe('bloque 2 del módulo 3 (RF-48)', () => {
  it('C11: con u, v, x, y, z presentadas faltan la ñ y la w', () => {
    const progreso = presentar(PROGRESO_INICIAL, M3, 'uvxyz');

    expect(escrituraHabilitada(progreso, M3)).toBe(false);
    expect(ids(pendientesDePresentar(progreso, M3))).toBe('ñw');
    expect(escrituraHabilitada(presentar(progreso, M3, 'ñ'), M3)).toBe(false);
    expect(escrituraHabilitada(presentar(progreso, M3, 'ñw'), M3)).toBe(true);
  });

  it('C12: sin el acierto de la w no se aprueba; con él, sí', () => {
    const sinLaW = acertar(presentar(PROGRESO_INICIAL, M3, 'uvxyzñw'), M3, 'uvxyzñ');

    expect(moduloAprobado(sinLaW, M3)).toBe(false);
    expect(moduloAprobado(acertar(sinLaW, M3, 'w'), M3)).toBe(true);
  });
});

describe('módulo 0 sin contenido todavía (RF-48, RF-44)', () => {
  it('C14: fuera de los disponibles, el 1 está abierto y el 0 no figura como aprobado', () => {
    expect(moduloAbierto(PROGRESO_INICIAL, M1, SIN_MODULO_0)).toBe(true);
    expect(moduloAbierto(PROGRESO_INICIAL, M0, SIN_MODULO_0)).toBe(false);
    expect(moduloAprobado(PROGRESO_INICIAL, M0)).toBe(false);
  });

  it('C15: cuando esté disponible, el 1 queda cerrado hasta aprobar el 0', () => {
    expect(moduloAbierto(PROGRESO_INICIAL, M0, MODULOS)).toBe(true);
    expect(moduloAbierto(PROGRESO_INICIAL, M1, MODULOS)).toBe(false);
  });

  it('el módulo 0 no tiene letras y no abre ninguna escritura', () => {
    expect(letrasDeModulo(M0)).toEqual([]);
    expect(escrituraHabilitada(PROGRESO_INICIAL, M0)).toBe(false);
  });
});
