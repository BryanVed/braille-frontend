# Changelog

Formato basado en [Keep a Changelog](https://keepachangelog.com/es-ES/1.1.0/) y versionado semántico.
Cada `release/*` mueve lo de "Sin publicar" a su versión.

## [Sin publicar]

### Agregado

- Estructura de cada módulo (RF-48): la escritura se abre al presentar todas las letras del módulo, el módulo se aprueba con al menos un acierto en cada una y entonces se abre el siguiente. Reglas puras en `packages/braille-core/src/progreso.ts`. La interfaz ofrece los módulos 0 a 3 en el orden de `MODULOS` (RF-08), incluidas la ñ y la w, y narra qué falta y qué se abrió. El progreso vive en memoria y se pierde al recargar. El módulo 0 figura como «todavía no disponible»: no cuenta como aprobado y no bloquea el 1 hasta que exista su contenido (RF-44). Pruebas en `packages/braille-core/test/progreso.test.ts`, `apps/web/test/estructura-modulo.test.tsx` y `apps/web/test/errores-modulo.test.tsx`; casos N-28 a N-30 en `docs/PRUEBAS-NVDA.md`.
- Módulos por series (RF-08): `MODULOS` en `braille-core` define la secuencia por defecto, con el módulo 0 (los seis puntos), el 1 (a–j), el 2 (k–t) y el 3 (u, v, x, y, z y, en un bloque aparte, ñ y w): las 27 letras del núcleo. Pruebas en `packages/braille-core/test/modulos.test.ts`.
- Flujo `.github/workflows/seguridad.yml`: Gitleaks revisa secretos en el historial y `pnpm audit --audit-level high` revisa vulnerabilidades en dependencias, en cada PR y en cada push a `main`.
- Repetir la presentación de la letra (RF-07): "Presentar la letra" se puede activar cuantas veces se quiera y la tecla Repetir del dispositivo repite lo último: si fue presentar o avanzar letra, vuelve a levantar la letra actual y la narra tras el `ack`; si fue escritura o una reconexión, repite la instrucción. La nota de la sección lo dice. Pruebas en `apps/web/test/repetir-presentacion.test.tsx` (incluye la tecla Repetir en escritura, que no tenía pruebas) y caso N-27 en `docs/PRUEBAS-NVDA.md`. El firmware ya lee la tecla en el GPIO 4, pero el pulsador aún no está montado en la placa: hasta entonces se repite desde la pantalla y N-27 queda pendiente.
- Presentación de letras (RF-06): sección "Presentación de letras" con "Presentar la letra" y "Siguiente letra". Levanta la letra, espera el `ack` y narra «Letra 4 de 10. Toque la celda. Esta es la de. Su forma: codo a la derecha.», sin números de puntos y sin evaluar ni generar intentos. Las letras sin `figura` solo se nombran. `describirPresentacion` en `braille-core` y pruebas en `apps/web/test/presentar-letra.test.tsx`.
- Pruebas de la verificación del dispositivo al entrar, de la práctica ligada al dispositivo listo, de los mensajes de sin dispositivo, sin Web Serial, desconexión y firmware incompatible, del foco y de la accesibilidad (`apps/web/test/verificar-dispositivo.test.tsx`) (RF-34).
- Pruebas de interfaz en `apps/web` (Vitest + jsdom + Testing Library + axe-core) y pruebas de la conexión por USB: acción explícita, anuncios en español y accesibilidad (RF-01).
- `docs/PRUEBAS-NVDA.md`: requisito de tener una voz en español y el cambio automático de idioma en NVDA, porque una voz en inglés lee «la be» como «la bi».
- `docs/PRUEBAS-NVDA.md`: resultados de N-03, N-10, N-22 y N-23 con NVDA en Chrome 157 (RF-01).
- Pruebas de lo que levanta cada botón de la sección Lectura (cada signo de la lista, "Mostrar en la celda", los seis puntos sueltos y "Bajar todos los puntos"), de la celda dibujada y de su accesibilidad (`apps/web/test/levantar-celda.test.tsx`); comprobado con la placa: cada punto sube por separado y un signo de cinco puntos (la a con tilde) sube a la vez (RF-05).
- Pruebas de que nada que suponga la celda levantada se narra antes del `ack` de `cell`, ni cuando el `ack` no llega o el firmware responde `err` (`apps/web/test/esperar-ack.test.tsx` y `packages/device`) y resultado de N-11 con la placa y NVDA (RF-04).
- Pruebas de contrato (`packages/device/test/contrato-dispositivo.test.ts`): los mismos escenarios corren contra el simulador y contra el dispositivo real con el firmware falso (RF-03).
- Pruebas de la desconexión y la reconexión (`apps/web/test/reconectar-dispositivo.test.tsx` y `packages/device`) y resultados de N-13, N-14 y N-21 con NVDA (RF-02).
- Pruebas de `packages/device` para navegador sin Web Serial, falta de permiso, reintento y segunda conexión (RF-01).

### Cambiado

- El selector de series se reemplaza por la lista de módulos (RF-48). "Letra que se dicta" solo ofrece las letras del módulo, después de un acierto se dicta la siguiente letra sin acierto, y al reconectar durante la lectura el foco va a "Presentar la letra". No se evalúa un acorde que llega mientras se conecta el dispositivo, ni uno que se empezó a presionar antes de abrirse la escritura o en otro módulo; "Mostrar en la celda" ya no narra una letra que dejó de pedirse.
- Los alcances válidos en el título del PR (`.github/workflows/pr-title.yml`) son los de `docs/metodologia/flujo-de-trabajo.md`, iguales en los dos repos: se agrega `api` y se quitan `firmware` y `protocolo` (usar `dispositivo`).
- `CLAUDE.md`: alineado con la especificación 0.6.2 y los ADR aceptados: los dos modos de voz del ADR-0014, la orientación «directa (sin espejo)» y las metas de RNF vigentes. La aprobación del otro integrante en los PR pasa a ser opcional.
- `CLAUDE.md`: las ramas siguen Git Flow desde `develop` (`feature/RF-xx-…`) en lugar de ramas `prototipo/` desde `main`. La etiqueta `prototipo` se mantiene.
- La pantalla se organiza en zonas (RF-06): "Aprender: lectura" (presentación de letras), "Practicar: escritura" y, solo en desarrollo, "Herramientas de prueba" con la lectura técnica de signos y puntos sueltos. En escritorio, Aprender y Practicar van lado a lado. Los encabezados quedan sin saltos de nivel (las zonas son h2; las secciones, h3; sus subsecciones, h4), y la lectura técnica deja de verse en producción.
- El dispositivo es obligatorio (ADR-0012, RF-34): Lectura y Escritura solo se muestran con el dispositivo listo, y si se pierde la práctica se pausa y conserva la serie y la letra. Al entrar sin dispositivo se anuncia qué revisar y a quién pedir ayuda, sin abrir el puerto sin un clic.
- El simulador solo está disponible con `pnpm dev` y en las pruebas (`App` recibe `permitirSimulador`). En producción desaparecen "Volver al simulador" y la caída al simulador cuando falla la conexión.
- Mensajes nuevos de sin dispositivo, sin Web Serial, desconexión (ya no ofrece "seguir con la celda virtual") y firmware incompatible ("El dispositivo necesita una actualización. Pide ayuda a tu tutor.").

### Corregido

- Confirmación lenta de la celda (RF-04, ADR-0019): si el `ack` tarda más de 1,5 s, la app reintenta una vez y conserva los dos `id` durante 3 s; el `ack` de cualquiera confirma. Un `BUSY` del reintento ya no anuncia «La celda no respondió» cuando la celda sí se levanta. Los `id` no se reinician al reconectar, así que un `ack` atrasado no confirma otro signo. El firmware falso cancela el movimiento y baja la celda al reiniciarse, como el real. Pruebas en `packages/device/test/ventana-ack.test.ts` y `apps/web/test/ack-lento.test.tsx`.
- `docs/PROTOCOLO.md`, `mensajes.ts` y `configuracion.h` citaban RNF-03 en la meta de 1 s; es RNF-04. El firmware no cambia de comportamiento.
- Reinicio del ESP32 con la conexión abierta (RF-02): un `boot` ya no cuenta como `pong` perdido ni puede dar una desconexión falsa; las órdenes en curso y en cola se cancelan sin enviarse después; `press` y `chord` se ignoran hasta volver a estar listo, y la versión del protocolo se comprueba también en ese saludo. Al recuperarse se anuncia «Dispositivo listo.» con la instrucción actual, en vez de «La celda no respondió»; la letra interrumpida no cuenta como presentada, la pantalla deja de mostrarla levantada y los botones conservan el foco. Pruebas en `packages/device/test/reinicio-y-cierre.test.ts` y `apps/web/test/reinicio-dispositivo.test.tsx`; caso N-31 en `docs/PRUEBAS-NVDA.md`.
- Dos cierres a la vez de la conexión (retirar el cable durante el saludo, o `desconectar()` repetido) fallaban con un `TypeError` en inglés que la interfaz podía anunciar. Ahora comparten un solo cierre y hay un solo aviso (RF-02).
- Al desconectar, las órdenes en cola se rechazan con `ErrorConexionCerrada`, también en el simulador; antes daban «El dispositivo no está listo.» y se anunciaban como falla de la celda (RF-02).
- El check "Conventional Commits" no corría en ningún PR: `.github/workflows/pr-title.yml` usaba `pull_request_target`, que GitHub toma de la rama por defecto (`main`), donde el flujo no existe. Ahora usa `pull_request`.
- Pruebas de `esperar-ack.test.tsx` más estables: el `ack` falso pasó de 300 ms a 1 s, porque con la máquina cargada el clic tardaba más que la mitad del `ack` y fallaban de forma intermitente (RF-06).
- El aviso de "sin dispositivo" al entrar espera 1,5 s: NVDA descartaba el que llegaba justo al cargar la página y solo se oía al señalarlo con el mouse. Si la persona ya empezó a conectar, el aviso no se repite (RF-34).
- `mostrarCelda` rechaza al instante una máscara que no sea un entero de 0 a 63 (`ErrorProtocolo`), en el dispositivo real y en el simulador. Antes el firmware respondía `BAD_MESSAGE` sin `id` y la app tardaba dos timeouts en decir "no confirmó a tiempo" (RF-05).
- El simulador se comporta como el dispositivo real: pasa por `conectando`, rechaza conectar dos veces, pone las órdenes en cola, usa los mismos errores y, si se desconecta durante un movimiento, rechaza la orden con `ErrorConexionCerrada` sin volver a `listo` (RF-03).
- Al retirar el cable con una orden en curso, el adaptador ya no pasa por el estado `listo` y la orden se rechaza con `ErrorConexionCerrada`; la interfaz no anuncia ese fallo además del aviso de desconexión (RF-02).
- Si falla una reconexión, la pantalla conserva el dispositivo con el botón "Reconectar" en vez de volver al simulador; al reconectar con éxito el foco pasa al área de escritura y el ejercicio (serie y letra) se conserva (RF-02).
- Los errores del navegador se traducen aunque el `DOMException` venga de otro contexto (iframe), donde no cumple `instanceof Error` (RF-01).

### Seguridad

- Sin vulnerabilidades altas ni críticas en `pnpm audit`, solo en el lockfile y con versiones compatibles: `cross-spawn` 7.0.6 → 7.1.2 (GHSA-ghv9-86vm-4v8m, GHSA-m6qr-m48x-3xhh, GHSA-w3gc-668g-rf8f) y `parse5` 8.1.0 → 8.1.1 (GHSA-wp8c-jm64-5g84).
- Sin vulnerabilidades altas en `pnpm audit`: `zod` 4.6.5 → 4.6.7 (GHSA-mrhx-c7xc-m3w5) y `vite` 8.3.1 → 8.3.7, ambas parches. Las transitivas `zod` (peer de `eslint-plugin-react-hooks`) y `source-map-js` (de `magicast`) se fuerzan con `overrides` en `pnpm-workspace.yaml`, limitados a los rangos vulnerables.
