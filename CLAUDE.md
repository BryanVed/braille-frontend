# braille-frontend

Aplicativo web, paquetes compartidos y firmware del ESP32 del proyecto de grado **Solución basada en
tecnología para promover la lectoescritura del sistema Braille en estudiantes con discapacidad
visual de Norte de Santander** (Ingeniería de Sistemas, UFPS; Omar Jaimes y Bryan Vera). La API vive
en el repositorio hermano `braille-backend` (normalmente en `../braille-backend`).

<!-- Mantener por debajo de ~200 líneas. Si cambia una decisión descrita aquí, actualizar este
archivo en el mismo PR. Lo personal va en CLAUDE.local.md (no versionado). -->

## Contexto que el código no muestra

- **Usuarios:** estudiantes con discapacidad visual (la mayoría con baja visión; pocos ciegos) y
  docentes tiflólogos. También personas videntes: docentes, familias y compañeros.
- **Qué se enseña:** braille integral en español por series del código generador: a–j, k–t (+
  punto 3), u–z (+ puntos 3 y 6). La estenografía está fuera del alcance.
- **Errores que importan:** espejo (1↔4, 2↔5, 3↔6), punto faltante y punto sobrante.
- **Validación pedagógica:** los signos y el contenido los validan los tiflólogos. No se decide
  nada sobre signos o pedagogía solo desde el código; ante la duda, preguntar.
- Metas clave: WCAG 2.2 AA (RNF-01); celda confirmada ≤ 1 s y sonido de una pulsación ≤ 100 ms, valor
  por revisar (RNF-04); desconexión detectada (RNF-09: cable retirado al instante; dispositivo que
  calla, ~5,5 s por el latido); pruebas automatizadas en cada componente (RNF-07), con cobertura
  ≥ 80 % en `braille-core` (umbral de `vitest.config.ts`).

## Etapa actual: versión de prueba

- Lo que hay hoy es una **versión de prueba**: la entrada con una cuenta (RF-56: entrar, consultar la sesión y salir) y la práctica (`apps/web/src/practica/`), con
  lectura (levantar un signo en la celda) y presentación de letras por su forma, organizadas en zonas (Aprender, Practicar y, solo en desarrollo, Herramientas de prueba), módulos por series en los que la lectura abre la escritura y el módulo se aprueba con un acierto por letra (RF-48, progreso solo en memoria), escritura con los botones punto por punto, en pizarra o directa (RF-13), que cierra la letra sola tras unos segundos (RF-10, RF-11), la letra correcta en la celda tras un error (RF-16), clics al marcar y un tono por resultado (RF-36), el número de cada punto que se marca con los botones (RF-50),
  el módulo 0 completo (RF-44, solo con `pnpm dev`: conocer los puntos, prueba libre, sonidos, buscar el punto, dictado, aprobación y repaso), visor de la celda y conexión al ESP32 (el simulador solo existe con `pnpm dev` y en las pruebas). No hay
  registro de progreso, ni renovación de la sesión, ni PWA todavía.
- Los PR de esta etapa llevan la etiqueta **`prototipo`** (también en `braille-backend`); las ramas
  siguen el flujo normal (ver Convenciones). La interfaz muestra "Versión de prueba" junto al título.

## Stack (versiones exactas en cada `package.json`)

Monorepo pnpm 10.28 + Turborepo 2 · Node.js ≥ 22.22 · TypeScript 6 estricto · React 19 · Vite 8 ·
React Router 8 declarativo (en `web`) · Zod 4 (en `protocol` y `web`) · Vitest 5 (+ cobertura v8 en `braille-core`) · ESLint 10 con
`typescript-eslint`, `jsx-a11y` (estricto) y `react-hooks` · Prettier · Firmware: PlatformIO,
Arduino, ArduinoJson 7 y ESP32Servo 3.

## Estructura actual

```text
apps/web/                 @braille/web: Vite + React; estilos.css, main.tsx, App.tsx (dueños que no se desmontan: narración, sonidos,
│                         sesión), Principal.tsx (qué pantalla se ve y la región de avisos), PreguntaNarracion.tsx y los
│                         controles que solo dibujan (ListaModulos, PresentacionLetras, Elegir…). BotonNarrado.tsx: botón cuyo
│                         nombre dice la voz del sitio al recibir el foco
├── recorrido/            Recorrido de la entrada con Playwright y compose.yml de su API y su base (RF-56)
├── src/api/              cliente.ts (único `fetch`, sin excepciones de red) y sesion-acceso.ts (ADR-0027)
├── src/sesion/           sesion.ts: único dueño de la sesión y de quién es la práctica; useSesion.ts la narra
├── src/entrada/          Formulario, «Entrar otra vez», «Cerrar sesión» y usePantalla.ts (dirección, título y foco)
├── src/practica/         Practica.tsx (la pantalla), los hooks `use…` con su estado (un dueño por cada uno), sus
│                         secciones, sin efectos ni estado (salvo el signo elegido en SeccionLectura), y
│                         ejercicio.ts (qué letra sigue). useCajetin.ts: dueño del módulo 0 (RF-44), con
│                         useInstruccionPendiente.ts (lo que falta decir) y useBotonesDelCajetin.ts (`press` y `chord`)
├── src/sonido/           sonidos.ts: clics y tonos con Web Audio; único que usa el audio (RF-36)
└── src/narracion/        guion.ts y guion-cajetin.ts (textos), narrador.ts (qué suena y qué espera), voz.ts (speechSynthesis),
                          preferencia.ts (modo guardado en el navegador)
packages/
├── braille-core/         @braille/core: celda.ts, tabla.ts (45 signos), modulos.ts, progreso.ts, traduccion.ts, evaluacion.ts, orientacion.ts, letra-por-puntos.ts, presentacion.ts,
│   │                     cajetin*.ts, orden-de-puntos.ts y respuesta-por-grupo.ts (módulo 0, RF-44)
│   └── test/             Pruebas, oráculo independiente (referencia.ts) y umbral de cobertura 80 %
├── protocol/             @braille/protocol: mensajes.ts (Zod), codec.ts (NDJSON), constantes.ts, ejemplos.ts
└── device/               @braille/device: puerto.ts (DispositivoBraille), simulador.ts, web-serial.ts,
    │                     teclado-seis-teclas.ts
    └── src/pruebas/      firmware-falso.ts, exportado como `@braille/device/pruebas`
firmware/                 PlatformIO: src/main.cpp, include/configuracion.h, platformio.ini
docs/                     PROTOCOLO.md (contrato con el ESP32) y PRUEBAS-NVDA.md (pruebas manuales)
```

Los paquetes exportan su `src/index.ts` directamente (sin paso de compilación).

## Arquitectura (no romper)

- **La práctica son hooks con orden fijo (`apps/web/src/practica/`):** `Practica` los llama a todos y conserva
  su estado aunque la práctica salga de la pantalla. Ese orden es también el de los efectos y su limpieza: no
  cambiarlo. Cada hook desarma lo que recibe y pone en sus dependencias cada función o referencia, nunca el
  objeto completo, que es nuevo en cada render. Si una dependencia de la suscripción de `useConexion` deja de
  ser estable, el sitio reconecta solo tras retirar el cable (lo vigila `test/ciclo-de-vida.test.tsx`). Por eso
  no se acepta la sugerencia de ESLint de poner `narrador.usaVoz` en lugar de `narrador`.
- **La sesión y la práctica (RF-56, ADR-0027):** la pantalla la decide `Sesion`, no la dirección, que se corrige
  después. Que la sesión venza o que falle una consulta nunca desmonta la práctica: solo la quitan salir, terminarla u
  otra persona. Con `pagehide` el nombre se oculta (`porConfirmar`) hasta que la API lo
  confirme; si falla, `SesionSinConfirmar` ocupa el lugar de la barra (caso 230). `Principal` es una sola ruta para todas las direcciones, y `Practica` va siempre en el mismo lugar: no
  envolverla ni moverla. Una ruta fuera de `Principal` la desmontaría con el puerto abierto.
- **Cerrar la práctica:** solo con `ControlDePractica.cerrar()`, antes de quitarla de la pantalla. Nunca en la
  limpieza de un efecto: StrictMode cortaría una conexión buena. Lo que quede en camino en `useConexion` debe
  mirar `cerradaRef`.
- **Recorrido (`apps/web/recorrido/`):** corre contra el build, con la API en el 3100, y Chrome lleva ahí el 3000 con
  `--host-resolver-rules`. Nunca cuentas ni datos reales: la CI publica la traza si falla. Sin reintentos: si falla a
  ratos, se busca la causa. También comprueba que el módulo 0 no se puede elegir en el build (caso 416), con una
  placa falsa dentro de la página. No cubre `pagehide` ni el caso 230, que siguen a mano.
- **Practicar sin entrar** es un permiso aparte del simulador: `App` recibe `permitirSinEntrar`, por defecto
  `import.meta.env.DEV`. En las pruebas `fetch` siempre es la API falsa (`test/preparacion.ts`, `test/api-falsa.ts`).
- **El dispositivo es un periférico sin lógica de dominio:** mueve puntos y reporta acordes. Toda
  la lógica Braille vive en `packages/braille-core`.
- **Dependencias permitidas:** `apps/web → packages/device → packages/protocol` y
  `apps/web → packages/braille-core`. `braille-core` y `protocol` no importan React, el DOM ni nada
  del hardware.
- **Puertos y adaptadores:** la interfaz solo conoce el puerto `DispositivoBraille`
  (`packages/device/src/puerto.ts`). Adaptadores: `SimuladorDispositivo` (solo desarrollo y pruebas, ADR-0012; `test/contrato-dispositivo.test.ts` lo compara con el real) y `DispositivoWebSerial`;
  a futuro, Bluetooth.
- **Escritura con los botones (RF-11, ADR-0019):** la app suma `press.p`, `press.m` y `chord.m` en
  `letra-por-puntos.ts` (puntos marcados y hora límite, sin reloj propio); los hooks de `src/practica/`
  le pasan la hora y `useEntradas` pone el temporizador; manda la hora límite, no el temporizador. Un `chord` no es una respuesta: solo empieza
  la cuenta. El teclado y la celda virtual responden de una vez. Las pruebas que escriben con los botones
  usan `usarRelojSimulado` y `cerrarLetra` (`apps/web/test/`).
- **Qué muestra la celda al escribir (RF-16, ADR-0019):** nunca lo escrito. Tras un acierto no se mueve.
  Tras un error levanta la letra pedida (`Comparacion` en `usePedidos.ts`): el siguiente botón o tecla solo la
  baja y no marca. Después de una presentación o de «Mostrar en la celda», el primero la baja en silencio y
  sí marca. Todo pedido que calle la invitación debe dejar la fase en `lista` (lo hace `nuevoPedido`); lo
  que no mueve la celda se anuncia con `anunciarSinMover`. Que la celda no confirmó que bajó solo lo recuerda
  `useCelda`: no reponer ese aviso desde otro lugar.
- **Dictar y explicar el error (RF-15):** la clase sale de `evaluar` (`braille-core`) en el orden de RN-53, el mismo de
  `resultadoDeEscritura` en la API: si cambia uno, cambia el otro y sus pruebas. Al responder solo se nombran letras;
  cualquier otro signo se dice por sus puntos. Los puntos de la letra que se dicta son la respuesta: no van en la
  consigna ni en la lista (`OpcionesDeSignos` los oculta salvo con `conPuntos`). El visor se vacía al elegir cualquier otra letra o módulo
  (`setUltimoAcorde(null)`), no solo si coincide con lo escrito: eso daría una pista.
- **Borrar lo escrito si da la respuesta (RF-35):** todo mensaje que diga cómo se escribe una letra, o cuál quedó
  levantada, lleva `daLaRespuesta`; al elegir otra letra, `narrador.retirarRespuesta` lo borra sin callar nada ni
  tocar lo que todavía no sale. La falla de la celda sale por el mismo camino que la invitación y no la lleva: si se
  repite lo pendiente (`Comparacion.porDecir`), se conserva la marca que tenía.
- **Clics y tonos (RF-36, ADR-0025):** si suena un clic, el botón contó: mirar antes todo lo que lo ignora.
  Las pulsaciones que llegan en los 50 ms siguientes a un clic no agregan otro, y ninguno se programa para
  después.
  Qué se pulsó lo dice `puntosPulsados` (`braille-core`). El texto del resultado espera al tono con
  `esperaMs`, una opción del narrador: no usar otro temporizador. Sin audio no hay espera.
- **Saber cuándo terminó de oírse un mensaje (RF-44):** con `alTerminarDeOirse`, una opción del narrador; no usar otro
  temporizador. Dice `terminó` o `cortado`, y solo si el mensaje se publicó. Con el lector, o si la voz falla, el
  final es calculado. Quien narre desde ese aviso compara antes `narrador.silencios`: si subió, se calló todo y no
  dice nada. Desde `alPublicar`, `alResolver` y `alLlegarSuTurno` nunca se llama al narrador enseguida, porque un
  mensaje se puede perder: solo se anota, o se espera un instante con un temporizador.
- **Número de cada punto (RF-50):** lo dice `narrador.decirPuntos`, nunca `narrar`: va aparte de la cola, no corta
  nada y los que esperan se juntan en una frase. Qué quedó marcado lo dice `puntosRecienMarcados`
  (`braille-core`), que incluye lo recuperado de un mensaje perdido. `actualizarLetra` los descarta cuando no
  queda nada marcado; si lo marcado queda en pausa, `dejarLetra`. En la prueba libre del módulo 0 van `sueltos`: no
  se resumen («Punto marcado…») y el que ya empezó no se repite. En las pruebas, `anuncios` y `sintesis.dichas`
  no traen los números (`apps/web/test/numeros.ts`): para verlos, `registrarCadaAnuncio(region, true)` o
  `sintesis.numerosAparte = false`.
- **Módulo 0 (RF-44, ADR-0028):** `cajetin.ts` (`braille-core`) decide y `useCajetin` cumple lo que su comentario pide a
  quien lo llama. Cada paso sale en este orden: foco, celda, aviso; nunca se invita a tocar antes del `ack` ni tras una
  falla. Las formas no se nombran como letras, tampoco en la pantalla. Solo se elige con `permitirModuloCero`, por
  defecto `import.meta.env.DEV`. Mientras se practica otro módulo sigue recibiendo los botones, sin decir ni mover nada.
  La instrucción que falta (`pendienteRef`, solo de `useInstruccionPendiente`) no guarda su texto: `instruccionDelPaso` lo arma al decirla, con el estado
  de ese momento, y si otro mensaje la quita se dice otra vez. Una confirmación nunca se repite y va aparte. En un
  cambio de paso, y con la pregunta de Menú, Siguiente y Confirmar esperan mientras falte (caso 421). Todo lo que narre
  el módulo 0 lleva `delCajetin`: al elegir otro módulo, `retirarDelCajetin` lo calla sin borrar lo demás que espera; antes va
  `soltarPendiente`, porque al cortarla la instrucción se diría otra vez. La entrada lleva `dejaTerminarElAviso`: sale después de
  un aviso con `elNombreLoEspera`. Un aviso así, o una forma de salir, se agrega a
  `test/modulo-cero-avisos-al-salir.test.tsx`. `narrador.callar()` cancela la
  instrucción que falta (`silencios`), que no sale sola después; un aviso de conexión sí puede salir. Si luego la persona
  pide algo con la celda en camino, o falla la conexión por USB, `renovarPendiente` hace que falte otra vez. Si `tono()` devuelve false, no se habla del tono.
  `test/tabla-modulo-cero.ts` cruza cada paso con cada evento; `test/tabla-buscar.ts` hace lo mismo al buscar y en
  el descanso, y `test/tabla-dictado.ts`, en el dictado: un paso o un evento nuevo se agrega ahí. Las tres
  exigen el texto exacto de todo lo que se oye: no comparar por partes ni con listas de parecidos.
- **Buscar el punto (RF-44):** tras un aviso de que la celda se va a mover, la orden sale cuando se termina de oír
  (`espera`): si lo cortan, se dice otra vez, sin tono, y la espera empieza de nuevo. Solo `useInstruccionPendiente`
  lleva esa cuenta. Tras un error los botones no cuentan hasta que pasen 400 ms **y** el resultado se publique
  (`protege`); Siguiente y Confirmar miran `retiene`. El resultado que falta pasa al registro que lo reemplaza. Si
  sale solo, lo que lo sigue lleva `dejaTomarLoEscrito`: con el lector no lo borra de la región antes de 500 ms. Con la
  celda en movimiento no se habla de «el que está levantado». Antes del segundo error, ni la voz ni la pantalla dicen
  cuál es el punto. Subir la celda lleva `sigueVigente`: lo que no se alcanzó a enviar se descarta si después se
  ordenó otra cosa. El lector de teclas se crea una sola vez: lo que llama va en una referencia. Al reiniciarse
  la placa, y al volver, lo que tuviera presionado se ignora hasta soltarlo todo.
- **Dictado y final (RF-44):** lo que falta oír y el estado conserva (por qué empezó una vuelta, la invitación a comparar,
  cómo terminó, que la celda no bajó) lo consume `seOyo` solo con lo que se publicó. Lo que no conserva
  (`RESULTADOS`) se guarda en `useInstruccionPendiente` hasta publicarse. Si la celda se resuelve con un resultado por
  oírse, `colocar` mueve enseguida el foco, las teclas y lo escrito, y solo espera lo que se dice. Una consigna o una
  invitación de un paso nuevo protege hasta publicarse (`ABREN_LOS_BOTONES`, caso 466); repetir o alternar, no. Lo que se
  calló sin oírse (`faltaLoCallado`) es lo primero que se dice al pulsar cualquier cosa, que no elige ni responde. «La
  celda no confirmó que bajó» va en el mismo mensaje que la consigna; aparte, solo si no se puede responder. Cada acierto
  del dictado se registra con `registrarPuntoDictado`: aprobar no abre ni cierra otro módulo. Ir al módulo 1 no pasa
  por `aplicar`: lo hace `Practica`, con el foco antes del aviso.
- **Sin red en el ciclo de práctica:** respuesta → evaluación → retroalimentación ocurre en el
  navegador. El backend solo recibirá el progreso ya registrado.
- **Sin dispositivo no hay práctica (ADR-0012, RF-34):** Lectura y Escritura solo existen con el
  dispositivo `listo`; sin él se anuncia qué revisar y a quién pedir ayuda. El simulador solo
  existe con `pnpm dev` y en las pruebas: `App` recibe `permitirSimulador`, por defecto
  `import.meta.env.DEV`. La celda virtual y la entrada de seis teclas (F D S = puntos 1 2 3;
  J K L = puntos 4 5 6) son entradas con el dispositivo conectado, siempre sin espejo. En el build de
  producción el simulador sigue dentro del paquete, pero la interfaz no lo alcanza.

## Comandos (PowerShell, en la raíz)

| Comando                                | Qué hace                                                                                     |
| -------------------------------------- | -------------------------------------------------------------------------------------------- |
| `pnpm install`                         | Instala el monorepo (usar pnpm, nunca npm)                                                   |
| `pnpm dev`                             | Web en http://localhost:5173                                                                 |
| `pnpm build`                           | Build de producción de la web (turbo)                                                        |
| `pnpm --filter @braille/web preview`   | Previsualiza el build                                                                        |
| `pnpm test`                            | Pruebas de los paquetes y de la web (jsdom + axe)                                            |
| `pnpm --filter @braille/core test`     | Un solo paquete (con cobertura en braille-core)                                              |
| `pnpm lint` / `pnpm typecheck`         | ESLint / TypeScript en cada paquete (turbo)                                                  |
| `pnpm format` / `pnpm format:check`    | Prettier                                                                                     |
| `pnpm --filter @braille/web recorrido` | Recorrido con sitio, API y base reales; antes, `recorrido:api`; al final, `recorrido:apagar` |
| `pio run` (en `firmware/`)             | Compila el firmware (requiere PlatformIO Core)                                               |

No hay `test:watch` en la raíz: usar `pnpm --filter <paquete> exec vitest`. El CI corre
`format:check`, `lint`, `typecheck`, `test` y `build`, y en otros dos trabajos `pio run` y el recorrido.

**Qué pruebas correr:** mientras se trabaja, solo las afectadas; antes de avisar que se terminó, esos cinco, una vez, en
ese orden y sobre el commit final, con las pruebas sin caché (`pnpm test --force`). Una sola suite a la vez.

- Un archivo: `pnpm --filter @braille/web exec vitest run test/sonidos.test.tsx`.
- Las que importan lo que cambió: `pnpm --filter @braille/web exec vitest run --changed` (con `origin/develop` al
  final, toda la rama). Cambiar casi cualquier archivo de `apps/web/src` elige casi todas, porque importan `App`:
  mientras se trabaja, elegir los archivos a mano.
- Los paquetes que cambiaron y los que los usan: `pnpm exec turbo run test --filter='...[HEAD]'`. Solo ve lo que no
  está en un commit: si todo lo está, corre 0 pruebas y sale en verde. Para toda la rama, `'...[origin/develop]'`.

`--changed` sigue las importaciones y no dice qué comportamiento cambió. Corre todas si cambia un `package.json`, la
configuración de Vite o de Vitest, o `test/preparacion.ts`; no ve el CSS ni `tsconfig.base.json`. Si cambia la
configuración, el reloj de las pruebas o una ayuda que usan muchas, se corren todas. Mientras se trabaja, `pnpm test` no
necesita `--force`: la huella de Turbo cuenta los paquetes que se usan y la configuración de la raíz (`turbo.json`). Sí
hace falta al final, para repetir una corrida y si cambió la versión instalada de Node, que la huella no ve.

## Accesibilidad (requisito, no adorno)

- Meta WCAG 2.2 AA; la Resolución 1519 de 2020 exige como mínimo WCAG 2.1 AA.
- **Una sola voz a la vez (ADR-0014):** la persona elige entre dos modos equivalentes, lector de
  pantalla (región `role="status"` `aria-live="polite"` de la app) y voz del sitio
  (`speechSynthesis`), y nunca suenan los dos. Todo lo que se narra pasa por el narrador (`narrar`,
  `decirPuntos` para el número de un punto y `decirControl` para el nombre del control enfocado), que decide la
  salida y el orden (conexión, resultado, consigna, aviso y, cuando no espera nada más, los números): no escribir
  en la región ni usar `speechSynthesis` desde otro lugar. Con la voz, el texto se ve escrito fuera de la región; por la
  región solo sale entonces el aviso de que la voz no sirve.
- **Límite de la voz del sitio:** del control que tiene el foco, solo dice los módulos de la lista, con su
  estado, y los cuatro botones del módulo 0 (`BotonNarrado`, RF-44). En el resto de la página, quien no ve y no usa lector de pantalla necesita ayuda para moverse.
- **Nombre del control enfocado:** corta una instrucción o un aviso, salvo que lleven `elNombreLoEspera` (lo que no
  se puede perder), y espera a un resultado, a la conexión y a los números. `decirControl` recibe una función, que se
  llama al decirlo: el estado puede cambiar mientras espera. Si otro mensaje lo desplaza antes de oírse, sale después. Un reinicio de la placa tampoco
  lo descarta (`callar({ conservaElControl: true })`). Con `esperaConOtros`, dos avisos que no se pueden perder se
  esperan en lugar de reemplazarse. Si ya no está el foco, `olvidarControl`.
- Las teclas F D S J K L solo se capturan dentro del área con `role="application"`; fuera de ella
  pertenecen a la navegación rápida de NVDA y JAWS. El bloque `eslint-disable` de `jsx-a11y`
  alrededor de esa área es intencional: no quitarlo ni ampliarlo.
- Celda virtual: cada punto es un botón conmutador (`aria-pressed`) llamado "Punto 1"…"Punto 6".
- Nada solo visual: acierto y error se comunican con relieve, sonido y texto (tono, texto
  anunciado y, tras un error, la letra correcta en la celda). Textos en español
  claro y de «usted», escritos para ser escuchados y reunidos en `apps/web/src/narracion/guion.ts`; traducir los errores del navegador antes de anunciarlos.
- Contraste ≥ 4,5:1 en texto y ≥ 3:1 en componentes; controles ≥ 24 × 24 px (meta 44 × 44); respetar
  `prefers-reduced-motion`, `prefers-contrast` y `forced-colors`. No relajar reglas de `jsx-a11y`.
- Claude no puede probar con NVDA ni con el hardware. Al terminar un cambio de interacción, decir
  qué casos de `docs/PRUEBAS-NVDA.md` hay que repetir a mano.

## braille-core

- Máscara de 6 bits: el bit _i_ − 1 es el punto _i_ (c = puntos 1 y 4 = 9).
- `src/tabla.ts` tiene 45 signos. Solo 17 están verificados contra una fuente independiente (a–n,
  v, x y el signo de mayúscula, dictados en la Entrevista #1); los demás aparecen como `todo`.
- Las pruebas comparan la tabla contra un oráculo independiente (`test/referencia.ts`) que cita su
  fuente. Nunca cambiar `tabla.ts` y `referencia.ts` a la vez para que una prueba pase, y nunca
  inventar un signo: sin fuente, se queda en `todo`.
- La cobertura mínima de 80 % (`vitest.config.ts`) bloquea el CI.

## Protocolo app ↔ ESP32

- `press` y `chord` traen botones según su cableado, no puntos: `letra-por-puntos.ts`
  (`braille-core`) los traduce una sola vez con `puntosDeBotones` según la orientación (RF-13). `useBotones`
  le pasa los botones sin traducir; la evaluación y el visor reciben puntos.
- La fuente de verdad es `docs/PROTOCOLO.md` (versión 1): leerlo antes de tocar
  `packages/protocol`, `packages/device` o `firmware/`.
- NDJSON a 115200 baudios (8N1). App → dispositivo: `hello`, `cell`, `clear`, `ping`. Dispositivo →
  app: `boot`, `info`, `ack`, `chord`, `press` (acorde en curso), `key`, `pong` y `err`.
- `proto` es la versión del protocolo y solo sube con cambios incompatibles; `fw` es la versión del
  firmware (hoy `0.2.2`).
- Tiempos y límites en `packages/protocol/src/constantes.ts`; no duplicar esos números en otro lado.
- Un cambio al protocolo toca en el mismo PR: `docs/PROTOCOLO.md`, `packages/protocol`,
  `packages/device/src/pruebas/firmware-falso.ts` (especificación ejecutable del firmware) y
  `firmware/`.

## Firmware (`firmware/`)

- PlatformIO, placa `esp32dev`, framework Arduino. No bloqueante: todo con `millis()`, nunca
  `delay()` en el lazo principal. No traduce Braille ni decide aciertos.
- Pines, ángulos y tiempos solo en `include/configuracion.h`. Hoy solo la tecla "repetir" tiene pin
  (GPIO 4); espacio, borrar y confirmar están sin asignar (`-1`).
- Servos escalonados y alimentados con fuente externa de 5 V. Evitar los GPIO de arranque (0, 2, 5,
  12, 15), los de la flash (6–11) y los del puerto serie (1 y 3).
- Cargar la placa, el monitor serie y la calibración los hace una persona con la placa conectada.
  Solo un programa a la vez abre el puerto COM: cerrar el monitor serie para que la app se conecte.

## Convenciones de código

- Español en identificadores, comentarios, textos de interfaz, documentación y commits; inglés solo
  donde lo exige una API o librería.
- TypeScript estricto con `noUncheckedIndexedAccess` y `verbatimModuleSyntax` (usar `import type`);
  sin `any`. Pruebas con Vitest en `packages/*/test/*.test.ts`.
- No cambiar versiones mayores de dependencias salvo en un PR dedicado.
- Git Flow (fuente: `../../docs/metodologia/flujo-de-trabajo.md`): cada RF va en
  `feature/RF-xx-descripcion` desde `develop`; las tareas sin RF, en `chore/`, `docs/`, `ci/` o
  `fix/`. `release/X.Y.Z` y `hotfix/X.Y.Z` se integran en `main` y en `develop`.
- _Conventional Commits_ en español con `(RF-xx)`; tipos y alcances en
  `.github/workflows/pr-title.yml`. Todo cambio entra por PR a `develop`, con el CI en verde y
  squash merge; la aprobación del otro integrante es opcional. Sin enlaces de sesión en commits ni PRs.
- Entorno: Windows con PowerShell, finales de línea LF. Si turbo reporta
  `recursive_turbo_invocations`, falta `pnpm-workspace.yaml` o `turbo.json`.

## Relación con el backend

- El contrato es `openapi.json` de `braille-backend`. El cliente (`apps/web/src/api/`) solo tiene las tres
  operaciones de la sesión, con tipos a mano y Zod; `openapi-typescript` llega en la etapa 2.
- Sin proxy: el sitio en `localhost:5173` llama a `localhost:3000/v1`. Vite usa `strictPort` porque la API
  rechaza otro origen.
- Cada intento llevará un UUID generado en el cliente y el backend hará _upsert_.
- Si el backend necesita `braille-core`, se publica como paquete privado en GitHub Packages; no se
  copia.

## Diferencias con la propuesta del espacio de trabajo

ADR-0006, ADR-0007 y ADR-0008 ya resolvieron la forma del repositorio, el puerto del dispositivo,
el dominio Braille y la ubicación del firmware; el protocolo se rige por `docs/PROTOCOLO.md`.
Registrar las que siguen no cambia ni el código ni la propuesta. Las que tocan arquitectura o el
contrato con el dispositivo exigen un ADR para resolverse.

| Tema                | Propuesta (`braille-web` y docs del espacio de trabajo)                          | Código actual                                                                                                                             |
| ------------------- | -------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| Gestor de paquetes  | npm (`npm run …`)                                                                | pnpm (`npm` no se usa)                                                                                                                    |
| Narración           | Dos modos equivalentes con un guion central (ADR-0014, RF-18)                    | Los dos modos; la elección se guarda solo en el navegador, sin perfil ni sesión guiada                                                    |
| Escritura           | Modos formación/simultáneo y orientación pizarra/directa (sin espejo) (ADR-0005) | Los botones en formación y el teclado en simultáneo, sin poder elegir el modo (RF-12, RF-54); orientación y tiempo de cierre, sin guardar |
| Cliente de la API   | `shared/api` con tipos de `npm run api:types`                                    | `apps/web/src/api/`, con tipos a mano y Zod hasta la etapa 2 (ADR-0027)                                                                   |
| Pruebas de interfaz | Testing Library + axe; dispositivo falso en `src/test/`                          | Testing Library + axe en `apps/web/test/`; doble en `@braille/device/pruebas`; la entrada, con Playwright                                 |
| Comandos            | `test:watch`, `api:types`, `preview` en la raíz                                  | No existen en la raíz                                                                                                                     |
