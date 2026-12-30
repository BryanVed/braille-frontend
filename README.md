# braille-frontend

Software de la **Solución basada en tecnología para promover la lectoescritura del sistema Braille en
estudiantes con discapacidad visual de Norte de Santander** (proyecto de grado, Ingeniería de
Sistemas, UFPS). Las decisiones de arquitectura están justificadas en el _Informe de selección
justificada de la solución basada en tecnología_.

Este repositorio contiene el **frontend** (aplicativo web) y el **firmware** del dispositivo. El
backend vive en su propio repositorio, `braille-backend`.

Un aplicativo web (PWA) controla por USB un dispositivo Braille basado en ESP32 mediante la Web
Serial API. El dispositivo solo mueve puntos y reporta pulsaciones; toda la lógica Braille vive en
el software.

## Estructura

```text
braille-frontend/
├─ apps/
│  └─ web/                  PWA (Vite + React). Hoy: entrada con una cuenta y demo de los módulos 1 a 3
├─ packages/
│  ├─ braille-core/         Celda, tabla de signos, traducción y evaluación de errores
│  ├─ protocol/             Contrato app ↔ ESP32: esquemas Zod, NDJSON y tiempos
│  └─ device/               Puerto DispositivoBraille + adaptadores (simulador, Web Serial)
├─ firmware/                Firmware PlatformIO del ESP32: cableado y pruebas en su README
├─ docs/PROTOCOLO.md        Contrato de comunicación: la fuente de verdad
├─ docs/PRUEBAS-NVDA.md     Protocolo de pruebas manuales con NVDA y su registro
└─ .github/workflows/ci.yml Lint, tipos, pruebas, build y recorrido en cada PR
```

Dependencias entre paquetes: `web → device → protocol` y `web → braille-core`. Ni `protocol` ni
`braille-core` dependen de la interfaz ni del hardware.

## Requisitos

- Node.js 22 LTS (22.22 o superior) y pnpm 10.
- Para el dispositivo real: Chrome o Edge de escritorio (Firefox 151+ también soporta Web Serial).
- Para el firmware: VS Code con PlatformIO.
- Para accesibilidad: NVDA (gratuito) y, si es posible, JAWS.

## Primera vez en Windows

1. Instalar Node.js 22 LTS desde nodejs.org.
2. En PowerShell como administrador: `corepack enable` (activa pnpm). Comprobar con `pnpm -v`.
3. Descomprimir el repositorio en una ruta corta, por ejemplo `C:\dev\braille-frontend`.
4. En esa carpeta: `pnpm install`, luego `pnpm test` (todo debe pasar) y `pnpm dev`.

## Comandos

| Comando          | Qué hace                                                        |
| ---------------- | --------------------------------------------------------------- |
| `pnpm install`   | Instala todo el monorepo                                        |
| `pnpm dev`       | Abre la demo en http://localhost:5173                           |
| `pnpm test`      | Pruebas de todos los paquetes (con cobertura en `braille-core`) |
| `pnpm lint`      | ESLint, incluidas las reglas de accesibilidad de `jsx-a11y`     |
| `pnpm typecheck` | TypeScript en modo estricto                                     |
| `pnpm build`     | Build de producción de la web                                   |
| `pnpm format`    | Formatea con Prettier                                           |

Para un solo paquete: `pnpm --filter @braille/core test`.

### Recorrido de la entrada

Playwright entra, recarga, sale y vuelve atrás con el build del sitio, la API y PostgreSQL reales. Necesita Google
Chrome, Docker en marcha y `braille-backend` junto a este repositorio; usa esa carpeta tal como esté.

| Comando                                       | Qué hace                                                            |
| --------------------------------------------- | ------------------------------------------------------------------- |
| `pnpm --filter @braille/web recorrido:api`    | Construye y levanta la API y la base (la primera vez tarda minutos) |
| `pnpm --filter @braille/web recorrido`        | Hace el build y corre la prueba                                     |
| `pnpm --filter @braille/web recorrido:apagar` | Detiene la API y la base; no borra nada                             |

Usa los puertos 4273 y 3100, y una base en memoria: puede correr con la API de desarrollo encendida. Solo se usan
cuentas ficticias, porque lo que se guarda al fallar incluye la contraseña y la cookie. Para tomar la API de otra
carpeta: `$env:RECORRIDO_API = "C:\ruta\de\otra\carpeta"`. Si la ruta es relativa, se cuenta desde la carpeta donde se
escribe el comando.

## Probar la demo

1. `pnpm dev` y abrir http://localhost:5173 en Chrome o Edge.
2. **Sin dispositivo:** presentar las 10 letras del módulo 1 para abrir la escritura; luego enfocar
   el área de escritura y escribir con F, D, S (puntos 1, 2, 3) y
   J, K, L (puntos 4, 5, 6); el acorde se confirma al soltar todas las teclas. También sirve la
   celda virtual.
3. **Con dispositivo:** cargar el firmware (`firmware/README.md`), **cerrar el monitor serie** de
   PlatformIO y usar "Conectar dispositivo por USB". Los seis botones van en pizarra (en espejo): la a
   se marca arriba a la derecha. En "Ajustes" se cambia a directa.
4. **Con lector de pantalla:** seguir `docs/PRUEBAS-NVDA.md`.
5. **Con una cuenta:** poner en marcha `braille-backend` en http://localhost:3000 y activar "Entrar". Con
   `pnpm dev` se puede practicar sin entrar; en el build hay que entrar.

El sitio usa siempre el puerto 5173, también con `preview`: es el único que la API acepta por defecto. Hay que
abrirlo como `localhost`, no como `127.0.0.1`.

La región de anuncios es ARIA _live_: con NVDA o JAWS activos, los mensajes se leen con la voz del
lector de pantalla.

## Estado de la tabla Braille

`pnpm --filter @braille/core test` muestra los signos pendientes como **todo**. Hoy 17 signos están
verificados contra una fuente independiente (lo que dictaron los tiflólogos en la Entrevista #1) y
28 están pendientes.

Para validar un signo:

1. Transcribirlo de la signografía oficial en `packages/braille-core/test/referencia.ts`, con su
   fuente. Idealmente lo hace el integrante que no escribió `src/tabla.ts`.
2. Validarlo con los tiflólogos en sesión táctil (en la celda física o en macrotipo).
3. Si la prueba falla, se corrige la tabla o la referencia, según cuál tenga el error.

## Relación con el backend

- El sitio usa la API solo para la sesión: entrar, consultarla y salir. En el build hay que entrar para
  practicar. El ciclo de práctica (acorde → evaluación → retroalimentación)
  ocurre en el navegador. El backend guarda usuarios, contenidos y progreso.
- El contrato entre ambos es el **OpenAPI** que publica `braille-backend` (`openapi.json`). Cuando
  se construya el cliente, sus tipos se generarán desde ese archivo con `openapi-typescript`, de modo
  que un cambio en la API que rompa el frontend se detecte al compilar.
- `braille-core` vive aquí. Si el backend llega a necesitarlo (por ejemplo, para validar contenidos),
  se publicará como paquete privado en GitHub Packages en vez de copiarlo.

## Cómo trabajamos

- Ramas cortas desde `main`, mensajes con _Conventional Commits_ (`feat:`, `fix:`, `test:`…).
- Todo cambio entra por PR revisado por el otro integrante y con el CI en verde.
- Un cambio al protocolo toca en el mismo PR: `docs/PROTOCOLO.md`, `packages/protocol` y el
  firmware. `packages/device/src/pruebas/firmware-falso.ts` es la referencia ejecutable de lo que
  debe hacer el firmware.

## Próximos pasos

- [x] Firmware PlatformIO que cumple la lista de verificación de `docs/PROTOCOLO.md`.
- [ ] Primera carga del firmware en la placa y calibración de los servos.
- [ ] Ejecutar `docs/PRUEBAS-NVDA.md` con NVDA y registrar los resultados.
- [ ] Antes de las pruebas con usuarios, repetir los casos clave con JAWS (sección 5 de la guía).
- [ ] Completar y validar la tabla de signos con los tiflólogos.
- [ ] Ampliar las pruebas de interfaz y sumar a Playwright los recorridos de la práctica (hoy solo la entrada, RF-56).
- [ ] Interfaz final con HTML nativo (ADR-0026) y la identidad visual definida en la ideación.
- [ ] Cliente del backend generado desde su contrato OpenAPI y sincronización sin conexión.
