# Contrato de comunicación app ↔ ESP32

**Versión del protocolo:** 1 · **Estado:** borrador para acordar entre firmware y app.
Cuando ambos integrantes lo aprueben, cambien el estado a **congelado** y registren la fecha en el
historial del final.

Este documento es la fuente de verdad del contrato. El código que lo implementa del lado de la app
está en `packages/protocol` (esquemas Zod, codificación y constantes). El firmware debe cumplir lo
mismo; `packages/device/src/pruebas/firmware-falso.ts` es una implementación de referencia
ejecutable de su comportamiento.

## 1. Transporte

| Aspecto                  | Valor                                                                                                              |
| ------------------------ | ------------------------------------------------------------------------------------------------------------------ |
| Enlace                   | USB ↔ UART (puente CP2102 de la placa)                                                                             |
| Velocidad                | 115200 baudios, 8N1                                                                                                |
| Codificación             | UTF-8                                                                                                              |
| Formato                  | NDJSON: un objeto JSON por línea, terminado en `\n` (se tolera `\r\n`)                                             |
| Longitud máxima de línea | 256 caracteres; las más largas se descartan                                                                        |
| Líneas no JSON           | Se ignoran. Al reiniciarse, el ROM del ESP32 imprime su registro de arranque en texto plano a esta misma velocidad |

## 2. Convenciones

- `t`: tipo de mensaje (obligatorio en todos).
- `id`: entero de 0 a 65535 que asigna la app; la respuesta repite el mismo `id`. La cuenta no se
  reinicia al reconectar: así, una respuesta atrasada de la conexión anterior no confirma otra orden.
- `m`: máscara de la celda, entero de 0 a 63. **El bit (i − 1) representa el punto i.**

  | Punto | 1   | 2   | 3   | 4   | 5   | 6   |
  | ----- | --- | --- | --- | --- | --- | --- |
  | Bit   | 0   | 1   | 2   | 3   | 4   | 5   |
  | Valor | 1   | 2   | 4   | 8   | 16  | 32  |

  Ejemplo: la c (puntos 1 y 4) es 1 + 8 = **9**; la d (puntos 1, 4 y 5) es 1 + 8 + 16 = **25**.

- En `press` y `chord`, el bit (i − 1) es **el botón cableado como punto i**: 1, 2 y 3 en la columna
  izquierda, de arriba abajo, y 4, 5 y 6 en la derecha. Qué punto marca cada botón depende de la
  orientación, pizarra (en espejo) o directa (sin espejo), y lo decide la app (RF-13, ADR-0005). El
  firmware no conoce la orientación.
- El firmware **no sabe qué letra es cada máscara**: solo mueve puntos y reporta pulsaciones.
  Toda la lógica Braille vive en `packages/braille-core`.

## 3. Mensajes

### App → dispositivo

| `t`     | Campos    | Ejemplo                     | Qué debe hacer el firmware                                                                             |
| ------- | --------- | --------------------------- | ------------------------------------------------------------------------------------------------------ |
| `hello` | `id`      | `{"t":"hello","id":1}`      | Responder `info` con el mismo `id`                                                                     |
| `cell`  | `id`, `m` | `{"t":"cell","id":7,"m":9}` | Subir los puntos de `m`, bajar los demás y responder `ack` **cuando los servos terminaron de moverse** |
| `clear` | `id`      | `{"t":"clear","id":8}`      | Bajar todos los puntos y responder `ack`                                                               |
| `ping`  | `id`      | `{"t":"ping","id":9}`       | Responder `pong` con el mismo `id`                                                                     |

### Dispositivo → app

| `t`     | Campos                      | Ejemplo                                                                            | Cuándo se envía                                                                                                        |
| ------- | --------------------------- | ---------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| `boot`  | `fw`                        | `{"t":"boot","fw":"0.1.0"}`                                                        | Al terminar `setup()`, en cada arranque o reinicio                                                                     |
| `info`  | `id`, `proto`, `fw`, `keys` | `{"t":"info","id":1,"proto":1,"fw":"0.1.0","keys":["space","back","repeat","ok"]}` | En respuesta a `hello`; `keys` lista las teclas de control que existen físicamente                                     |
| `ack`   | `id`, `ms` (opcional)       | `{"t":"ack","id":7,"ms":420}`                                                      | Al terminar un `cell` o `clear`; `ms` = duración real de la actuación                                                  |
| `chord` | `m` (1–63)                  | `{"t":"chord","m":9}`                                                              | Al soltar **todas** las teclas de puntos; `m` = botones presionados a la vez tras la última pulsación (§ 4, Escritura) |
| `press` | `p` (1–63), `m` (1–63)      | `{"t":"press","p":1,"m":9}`                                                        | Al cambiar las teclas de puntos presionadas, salvo al soltar la última; `p` = presionadas, `m` = acorde en curso       |
| `key`   | `k`                         | `{"t":"key","k":"space"}`                                                          | Al soltar una tecla de control (`space`, `back`, `repeat`, `ok`)                                                       |
| `pong`  | `id`                        | `{"t":"pong","id":9}`                                                              | En respuesta a `ping`                                                                                                  |
| `err`   | `id` (opcional), `code`     | `{"t":"err","id":7,"code":"SERVO_TIMEOUT"}`                                        | Cuando un comando no se pudo cumplir                                                                                   |

Códigos de error definidos: `SERVO_TIMEOUT`, `BUSY` (llegó un `cell`/`clear` mientras otro estaba en
curso), `BAD_MESSAGE` (JSON inválido o campos faltantes), `UNKNOWN_TYPE`.

`BUSY` dice que el firmware no atendió **ese** `id` porque todavía mueve la celda. No dice que la orden
anterior fallara: su `ack` llega cuando termine (§ 5, Confirmación lenta).

## 4. Secuencias

### Conexión

1. La app abre el puerto a 115200 baudios y fija DTR y RTS en falso (`port.setSignals`).
   Abrir el puerto puede reiniciar el ESP32 igualmente.
2. La app envía `hello` cada 1 s durante un máximo de 3 s. Si llega `boot`, reenvía `hello` de
   inmediato.
3. El dispositivo responde `info`. Si `proto` no es igual a la versión de la app, la app informa
   "firmware incompatible" y no envía más comandos.
4. Con `info` válido, el estado pasa a **listo** y empieza el latido.

### Lectura (mostrar un signo)

1. App → `cell` con la máscara del signo.
2. El firmware mueve los servos (se recomienda escalonarlos para limitar el pico de corriente).
3. Cuando todos llegaron a su posición y se estabilizaron, firmware → `ack`.
4. Solo entonces la app anuncia el signo: la persona toca la celda cuando ya no se mueve.

### Escritura (responder un ejercicio)

Los pasos valen para las letras. En los ejercicios del módulo 0 cambian tres cosas: el `chord` cierra la
respuesta (paso 4), no se dice el número de cada punto al presionar (paso 3) y la comparación tras un
error no sigue los pasos 6 a 8, sino sus propias reglas (RF-44, ADR-0028). Los mensajes son los mismos.

1. La persona presiona una o varias teclas de puntos.
2. Cada vez que se presiona una tecla (con antirrebote de ~25 ms por tecla), el firmware toma como
   acorde las teclas que están presionadas en ese momento. Soltarlas una por una no las quita del
   acorde; una tecla que se soltó antes de presionar otra ya no cuenta. Es la regla de `m`, no la de la
   letra: al escribir punto por punto, la app conserva los puntos de los acordes anteriores (paso 5).
3. Mientras quede alguna presionada, cada cambio (presionar o soltar una tecla) se reporta con
   `press`: `p` son las teclas presionadas en ese momento y `m` el acorde en curso. La app marca esos
   puntos, los dibuja y detiene la cuenta para cerrar la letra. Un punto que está en `p` y no estaba en
   el `p` anterior del grupo es una pulsación. Suena un clic, que comparten las que llegan en los 50 ms siguientes (RF-36,
   ADR-0019 y ADR-0025), y se dice el número del punto (RF-50). Un punto que solo llega en `m`, aquí o en
   `chord`, se dice sin clic.
4. Cuando **todas** las teclas de puntos están sueltas, firmware → `chord` con ese acorde (sin
   `press` final). Al escribir letras no es la respuesta completa: con él empieza la cuenta. En los
   ejercicios del módulo 0 sí cierra la respuesta, que es la misma unión del paso 5, sin cuenta
   (ADR-0028).
5. La app traduce los botones a puntos según la orientación y los suma: los puntos de la letra son la
   unión de `press.p`, `press.m` y `chord.m` (RF-11, ADR-0019). Así, un `press` perdido se recupera con
   el `m` siguiente. Si pasa el tiempo elegido (de 1 a 30 s; 3 s al empezar, RF-10) sin otra tecla, la
   letra se cierra, la app la evalúa con `braille-core` y da la retroalimentación. Si se pierde un
   `chord`, la cuenta no empieza: la letra sigue abierta hasta el siguiente.
6. Con un acierto la app no envía nada: la celda no se mueve. Con un error envía `cell` con la letra
   **pedida**, nunca con lo escrito, para que la persona la toque y la compare (RF-16, ADR-0019). No
   espera el `ack` para dar la retroalimentación del paso 5, pero sí para invitar a tocar la celda.
7. Después de esa invitación, la primera tecla de puntos no escribe: la app envía `clear` y vuelve a
   aceptar la escritura cuando llega el `ack` o cuando la orden falla.
8. Si la celda muestra una letra que se presentó o se pidió ver, la app envía `clear` con la primera
   tecla de puntos de la respuesta, que sí cuenta. No espera el `ack` para seguir ni para evaluar.

### Reinicio con la conexión abierta

Un `boot` con la conexión ya establecida significa que el ESP32 se reinició: bajó la celda y olvidó la
orden que tenía. La app:

1. Cancela la orden en curso y las que esperan en cola. No las envía después ni anuncia una falla de
   la celda: rige el aviso de conexión. Un `ack` anterior al `boot` no confirma nada.
2. Descarta los puntos marcados y la cuenta para cerrar la letra. No entrega `press` ni `chord` hasta
   volver a estar **lista**, pero anota si queda alguna tecla presionada (abajo).
3. Saluda otra vez con las reglas de la conexión, incluida la comprobación de `proto`. Si no hay
   respuesta en 3 s o la versión es otra, da el dispositivo por desconectado.
4. Empieza de cero la cuenta de `pong` perdidos: un `ping` interrumpido por el `boot` no cuenta.
5. Si se estaba comparando la letra correcta tras un error, la envía otra vez con `cell`, una sola vez por
   comparación: si levantar la letra reinicia la placa, el ciclo se corta.

**Teclas que siguen presionadas.** La placa informa como nueva, unos 25 ms después del `boot`, una tecla
que ya estaba presionada. Para que un dedo apoyado no escriba un punto, tras una conexión o un `boot` la
app ignora un grupo de teclas completo, hasta que se sueltan todas, en estos dos casos:

- el grupo se abrió durante el saludo y sigue abierto al quedar lista; o
- su primer `press` llega en los 300 ms siguientes a quedar lista.

Un primer `chord` sin `press` sí cuenta, porque puede ser un `press` perdido. **Límite aceptado:** si se
abre la conexión sin que la placa se reinicie y hay una tecla presionada desde antes, la placa no la
informa hasta que se suelta, y ese `chord` cuenta.

### Latido

La app envía `ping` cada 2 s. Tras 2 `pong` perdidos seguidos, la app considera el dispositivo
desconectado y lo anuncia. El navegador también emite el evento `disconnect` si se retira el cable.

## 5. Tiempos y reglas

| Regla                               | Valor                                                                                                                                                       |
| ----------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Espera de `ack` antes de reintentar | 1,5 s; la app reintenta **una vez**, con otro `id`                                                                                                          |
| Ventana de confirmación             | 3 s desde el primer envío; luego informa el error. Valor inicial, por ajustar con la placa                                                                  |
| Comandos en curso                   | Uno a la vez: la app no envía otro `cell`/`clear` hasta que se confirme, falle o se cierre la ventana. El reintento de la misma orden es la única excepción |
| Meta de tiempo por signo (RNF-04)   | ≤ 1 s desde `cell` hasta `ack`                                                                                                                              |
| Antirrebote de pulsadores           | ~25 ms (en el firmware)                                                                                                                                     |
| Teclas presionadas al quedar lista  | 300 ms: un grupo cuyo primer `press` llega en ese tiempo se ignora hasta soltarlo. Valor inicial, por revisar con la placa                                  |
| Acorde vacío                        | No se envía (`m` siempre ≥ 1)                                                                                                                               |

### Confirmación lenta

La app envía una orden dos veces como máximo y conserva los dos `id`. Los tiempos se cuentan desde el
primer envío (ADR-0019):

| Suceso                                  | Qué hace la app                                                                  |
| --------------------------------------- | -------------------------------------------------------------------------------- |
| Pasan 1,5 s sin `ack`                   | Envía el reintento con un `id` nuevo. Si el primero no se cerró, sigue pendiente |
| `ack` de cualquiera de los dos          | Confirma la orden y cierra ambos                                                 |
| `BUSY` del primero, antes del reintento | Cierra ese `id`. El reintento sale a los 1,5 s                                   |
| `BUSY` de uno, con los dos enviados     | Cierra ese `id` y sigue esperando el otro                                        |
| `BUSY` de los dos                       | Informa el error: no queda nada por confirmar                                    |
| Otro `err` de cualquiera de los dos     | Cierra ambos e informa el error                                                  |
| Se cumplen 3 s                          | Cierra ambos e informa el error. Un `ack` posterior se ignora                    |
| Desconexión o `boot`                    | Cancela ambos y las órdenes en cola. Rige el aviso de conexión                   |

## 6. Versionado

- Agregar un campo **opcional** o un código de error nuevo es compatible: no cambia `proto`.
- Agregar un mensaje del dispositivo que la app pueda ignorar sin perder funciones también es
  compatible: una app anterior descarta los tipos que no conoce.
- Cambiar el significado de un campo, quitarlo o volverlo obligatorio es **incompatible**: sube `proto`
  en `packages/protocol/src/constantes.ts` y en el firmware, en el mismo PR.
- Todo cambio se anota en el historial de abajo.

## 7. Lista de verificación para el firmware

- [ ] Envía `boot` al terminar `setup()`.
- [ ] Responde `hello` con `info` (`proto` = 1) y el mismo `id`.
- [ ] `cell` y `clear` responden `ack` solo después de que los servos se detienen.
- [ ] Responde `err` con `BUSY` si llega un `cell`/`clear` durante otro.
- [ ] Emite `chord` al soltar todas las teclas de puntos, nunca con `m` = 0.
- [ ] Emite `press` en cada cambio de las teclas de puntos mientras el acorde sigue abierto.
- [ ] Emite `key` al soltar una tecla de control.
- [ ] Responde `ping` con `pong`.
- [ ] Ignora líneas inválidas y responde `err` con `BAD_MESSAGE` si traen un `id` legible.
- [ ] No contiene tablas Braille ni lógica de ejercicios.

## Historial

| Fecha      | Versión      | Cambio                                                                                                                                                                                  |
| ---------- | ------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 2026-09-27 | 1 (borrador) | Primera propuesta                                                                                                                                                                       |
| 2026-09-30 | 1 (borrador) | `chord`: una tecla soltada antes de presionar otra ya no cuenta                                                                                                                         |
| 2026-10-07 | 1 (borrador) | Nuevo mensaje `press`: el acorde en curso, para dibujarlo mientras se escribe                                                                                                           |
| 2026-12-25 | 1 (borrador) | Se describe qué hace la app ante un `boot` con la conexión abierta. Los mensajes no cambian                                                                                             |
| 2026-12-25 | 1 (borrador) | Confirmación lenta: ventana de 3 s, dos envíos y qué significa `BUSY` (ADR-0019). Los mensajes no cambian                                                                               |
| 2026-12-27 | 1 (borrador) | Se aclara que `press` y `chord` reportan botones y que la app los traduce a puntos (RF-13). Los mensajes no cambian                                                                     |
| 2026-12-27 | 1 (borrador) | Escritura punto por punto: la app suma los acordes y cierra la letra por tiempo (RF-10, RF-11), e ignora las teclas que ya estaban presionadas al quedar lista. Los mensajes no cambian |
| 2026-12-27 | 1 (borrador) | Tras un error la app levanta la letra correcta y no lo escrito, y baja la celda al empezar a escribir (RF-16). Los mensajes no cambian                                                  |
| 2026-12-28 | 1 (borrador) | La app reconoce cada pulsación comparando `press.p` y la confirma con un clic, que comparten las casi simultáneas (RF-36, ADR-0025). Los mensajes no cambian                            |
| 2026-12-28 | 1 (borrador) | La app dice el número de cada punto que se marca, también el que se recupera de `m` (RF-50). Los mensajes no cambian                                                                    |
| 2026-12-30 | 1 (borrador) | Módulo 0: el `chord` cierra la respuesta; decir los números y comparar tras un error son pasos de las letras (RF-44, ADR-0028). Los mensajes no cambian                                 |
