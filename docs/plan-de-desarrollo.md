# Plan de desarrollo — virtual-scroll

Estado actual: v2.2.1 · ~290 líneas de código fuente · 1 dependencia (`tiny-emitter`)
Fecha de la revisión: 2026-11-29

## 0. Resumen ejecutivo

La librería emite eventos de scroll "virtuales" (rueda, touch, teclado) para que el usuario implemente el scroll por su cuenta. La idea es válida y la API es pequeña, pero el código y el tooling son de ~2017 y arrastran:

1. **Bugs de comportamiento** (eventos duplicados probables, `NaN` en touch, teclado que dispara en inputs, estado que no se puede resetear).
2. **Dependencia de APIs obsoletas** (`wheelDelta*`, `keyCode`, `MSPointer*`, `msTouchAction`, `mousewheel`, sniffing de User-Agent).
3. **Compatibilidad SSR incompleta** (el constructor accede a `window` directamente).
4. **Tooling caducado** (browserify 14, smokestack, tape 4, microbundle 0.13, sin CI, sin lint, sin tipos).
5. **Tests débiles** (prueban el build `lib/` y no `src/`, no verifican deltas, no cubren touch).
6. **Empaquetado anticuado** (solo UMD, sin `exports`, sin `module`, sin `.d.ts`, `lib/` versionado en git).

Estrategia: **primero tests de caracterización y tooling (red de seguridad), después bugfixes sin cambios de API (v2.x), y por último modernización con cambios de API agrupados en una v3.0.**

Cada tarea tiene ID para referenciarla en commits/PRs. Prioridad: **P0** bug o bloqueo, **P1** importante, **P2** mejora, **P3** opcional. Esfuerzo: S (<2h), M (½–1 día), L (>1 día).

---

## 1. Hallazgos de la revisión

Referencias a `src/index.js` salvo que se indique otra cosa. Los marcados con ⚠ son hipótesis que hay que **confirmar con un test o en navegador** antes de arreglar.

### 1.1 Bugs y comportamiento incorrecto

| ID   | Hallazgo                                           | Detalle                                                                                                                                                                                                                                                                                                                                       |
| ---- | -------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| B1 ⚠ | Eventos duplicados de rueda                        | `_bind` registra `wheel` **y** `mousewheel` si ambos existen (`support.hasWheelEvent` / `hasMouseWheelEvent`). Chrome y Safari soportan los dos y disparan ambos por cada gesto, así que cada paso de rueda podría emitir dos eventos. Debe ser `wheel` con fallback a `mousewheel` solo si no existe `wheel`.                                |
| B2   | `NaN` en touch                                     | `_onTouchMove` usa `#touchStart.x/y` (inicializados a `null`). Si llega un `touchmove` sin `touchstart` previo (listener añadido durante un gesto, o `useTouch` activado tarde), `evt.deltaX` es `NaN` y `x`/`y` quedan **permanentemente en NaN**.                                                                                           |
| B3   | Teclado dispara dentro de campos editables         | `_onKeyDown` no comprueba `e.target`. Escribir un espacio o mover el cursor con flechas en `<input>`, `<textarea>`, `[contenteditable]`, `<select>` o un `<button>` emite scroll. Además se ignoran `ctrl/alt/meta` (Ctrl+flecha, Cmd+flecha, etc.).                                                                                          |
| B4   | Flechas izquierda/derecha mueven el eje Y          | `LEFT`→`deltaY = +keyStep`, `RIGHT`→`deltaY = -keyStep`. Probablemente intencional (scroll horizontal mapeado a vertical) pero no está documentado y no es configurable.                                                                                                                                                                      |
| B5   | `windowHeight - 40` hardcodeado                    | Salto de Space/PageDown con un `40` mágico. Sin `PageUp/PageDown/Home/End`.                                                                                                                                                                                                                                                                   |
| B6   | `keydown` siempre en `document`                    | La opción `el` se ignora para teclado; con varias instancias en distintos `el`, todas reaccionan a cualquier tecla.                                                                                                                                                                                                                           |
| B7   | `preventTouch` puede no funcionar                  | En Chrome/Safari modernos `touchstart`/`touchmove` en `window`/`document`/`body` son **passive por defecto**. Con `preventTouch: true` y sin `passive: false` explícito, `preventDefault()` se ignora y se lanza un warning en consola. El default de `passive` debería derivarse de `preventTouch`.                                          |
| B8   | Cálculo de delta de rueda inconsistente            | `e.wheelDeltaX \|\| e.deltaX * -1`: `wheelDelta` está deprecado y su magnitud difiere entre navegadores (±120 por notch en Chrome/Safari vs. `deltaY` en píxeles/líneas). Solo se compensa `deltaMode === 1` en Firefox; `deltaMode === 2` (páginas) no se trata. Si `wheelDeltaY` es `0` legítimo, cae a `deltaY * -1` (mezcla de unidades). |
| B9   | Gesto de pinch-zoom en trackpad                    | Chrome/Edge emiten `wheel` con `ctrlKey: true` para pinch-zoom; se convierte en scroll. Debería ignorarse (o exponerse con flag).                                                                                                                                                                                                             |
| B10  | `_unbind` sin guarda                               | `off()` y `destroy()` llaman a `_unbind()` aunque no se haya hecho `_bind()`. En el ramo MSPointer, `#bodyTouchAction` es `null` → `document.body.style.msTouchAction = null`, pisando el valor original. Llamar `destroy()` dos veces repite el problema.                                                                                    |
| B11  | `_unbind` ignora `useTouch`                        | Quita listeners aunque no se hayan añadido (inofensivo, pero revela falta de un registro único de listeners).                                                                                                                                                                                                                                 |
| B12  | `delete options.el`                                | Muta el objeto `options` del usuario: reutilizarlo para una segunda instancia pierde `el`.                                                                                                                                                                                                                                                    |
| B13  | Eventos `touchend`/`touchcancel` no manejados      | No hay reseteo del gesto, ni soporte de multitouch (se toma siempre `targetTouches[0]`; al levantar un dedo el delta del siguiente `touchmove` puede dar un salto).                                                                                                                                                                           |
| B14  | `x`/`y` acumulados sin reset                       | No hay forma de reiniciar `x`, `y` (p. ej. al cambiar de ruta en una SPA sin destruir la instancia).                                                                                                                                                                                                                                          |
| B15  | Estado compartido mutable                          | `#event` se reutiliza; `_notify` copia, pero `deltaX/deltaY` de la última interacción persisten entre eventos de distinto tipo (p. ej. tras `_onMouseWheel`).                                                                                                                                                                                 |
| B16  | `on`/`off` dependen de internals de `tiny-emitter` | Se lee `this.#emitter.e` (propiedad interna, no documentada) para saber cuándo hacer bind/unbind. Frágil ante actualizaciones. Además `off()` evalúa `events[EVT_ID]` sin comprobar que `events` existe.                                                                                                                                      |
| B17  | Sniffing de User-Agent                             | `navigator.userAgent.indexOf('Firefox')` para multiplicar por 15 si `deltaMode === 1`. `deltaMode` ya describe la unidad; el multiplicador debería aplicarse a **cualquier** `deltaMode === 1`, sin mirar el navegador.                                                                                                                       |
| B18  | Compatibilidad SSR rota                            | El commit `d340f55` movió `getSupport` a función, pero el constructor aún hace `this.#el = window`. `new VirtualScroll()` en Node/SSR lanza `ReferenceError`.                                                                                                                                                                                 |

### 1.2 Código obsoleto / deuda técnica

| ID  | Hallazgo                                                                                                                                                                                                                    |
| --- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| D1  | Soporte de IE/Edge legacy: `MSPointerDown/Move`, `msTouchAction`, `msMaxTouchPoints`, `msPointerEnabled`, `mousewheel`. Código muerto en cualquier navegador soportado hoy.                                                 |
| D2  | `keyCode` deprecado → `e.key` / `e.code`.                                                                                                                                                                                   |
| D3  | `var` mezclado con `class` y campos privados `#`; `Object.assign` ok. Sin linter ni formateador.                                                                                                                            |
| D4  | Métodos "privados" con prefijo `_` (`_notify`, `_bind`, `_onWheel`…) son públicos de hecho, y `listenerOptions` es una propiedad pública que los tests usan. No hay API pública explícita ni contrato de lo que es estable. |
| D5  | `on()` no devuelve nada (no hay función de desuscripción) y `off()` exige conservar la referencia exacta.                                                                                                                   |
| D6  | Separación `support.js`/`keycodes.js` mínima: `keycodes.js` desaparece al pasar a `e.key`.                                                                                                                                  |
| D7  | `tiny-emitter` es CJS con `export default` interop; está **empaquetado** (`--external none`) y a la vez declarado como `dependency` (el usuario lo instala sin usarlo).                                                     |
| D8  | `README` dice "2kb gzipped": hay que verificarlo; `lib/virtualscroll.js` mide ~5.2 KB minificado.                                                                                                                           |
| D9  | Los `touchstart`/`keydown` usan `pageX/pageY` (afectado por scroll de la página) en lugar de `clientX/clientY`.                                                                                                             |

### 1.3 Tooling, tests y empaquetado

| ID  | Hallazgo                                                                                                                                                                                          |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| T1  | `test/index.js` hace `require('../')` → carga `lib/virtualscroll.js` (el build), no `src/`. Para probar un cambio hay que reconstruir antes.                                                      |
| T2  | Tests solo comprueban "se disparó un evento"; **no verifican valores** de `deltaX/Y`, `x/y`, multiplicadores, `preventTouch`, `useKeyboard:false`, `useTouch:false`, ni touch alguno.             |
| T3  | Los tests simulan teclado con `initKeyboardEvent`/`initKeyEvent` (APIs deprecadas) y `tiny-trigger` (sin mantenimiento).                                                                          |
| T4  | Runner `browserify                                                                                                                                                                                | smokestack | faucet`requiere un navegador real/Electron; es lento, frágil y no corre en CI. Test final llama a`window.close()`. |
| T5  | Dependencias de desarrollo con 8+ años (browserify 14, budo 9, tape 4, microbundle 0.13) → vulnerabilidades conocidas en el árbol, node moderno incompatible en algunos casos.                    |
| T6  | Solo se genera UMD; sin build ESM/CJS separados, sin campo `module`, `exports`, `types`, `sideEffects`, `files`, `engines`. Los bundlers modernos no pueden hacer tree-shaking ni resolver tipos. |
| T7  | `lib/` está versionado en git (los commits "Build file" ensucian el historial).                                                                                                                   |
| T8  | Sin TypeScript types (`.d.ts`), sin CI, sin CHANGELOG, sin lint, sin `.editorconfig`/prettier, sin `.npmignore`/`files`. `.gitignore` mínimo.                                                     |
| T9  | Sin demo ni documentación de ejemplos reales (solo 6 líneas en el README).                                                                                                                        |

---

## 2. Decisiones de diseño a tomar antes de empezar

Cada una condiciona fases posteriores. Valores recomendados entre paréntesis.

1. **¿Cuál es el objetivo de compatibilidad?** (Navegadores evergreen: últimos 2 años; sin IE/Edge Legacy.) Esto permite borrar D1 y usar Pointer Events.
2. **¿Mantener la API actual en v2 y romperla solo en v3?** (Sí: bugfixes en 2.x, cambios en 3.0 con guía de migración.)
3. **¿Migrar a TypeScript?** (Sí, `src/*.ts` + `.d.ts` generado; la superficie es pequeña y el beneficio en tipos de opciones/evento es alto.)
4. **¿Eliminar `tiny-emitter`?** (Sí: un emitter propio de ~15 líneas o `EventTarget`/callback set interno. Quita una dependencia y el acceso a `.e`.)
5. **¿Mantener la compatibilidad con los forks/wrappers** (`locomotive-scroll`, `smooth-scrolling`) **que consumen esta librería?** Revisar qué usan antes de cambiar nombres de eventos o campos.
6. **Gestor de paquetes y runtime** (pnpm o npm; Node ≥ 20 LTS).
7. **Runner de tests** (Vitest con modo browser —Playwright— para los tests que necesitan eventos reales, y jsdom/happy-dom para los unitarios).
8. **Semántica del signo de `deltaY`** (se mantiene: positivo = rueda hacia arriba. Documentarlo).

---

## 3. Fases

### Fase 0 — Preparación y red de seguridad (1–2 días)

Objetivo: poder cambiar código con confianza. **Sin cambios de comportamiento.**

- [x] **0.1 (P0, S)** Crear rama `modernize`. Fijar versión de Node (`.nvmrc`, `engines`).
- [~] **0.2 (P0, M)** Migrar tooling de tests: Vitest + Playwright (Chromium, Firefox, WebKit) para tests de navegador, o happy-dom para unitarios. Quitar `browserify`, `smokestack`, `faucet`, `budo`, `tape`, `tiny-trigger`. Scripts: `test`, `test:browser`, `test:watch`. _Hecho con Vitest + happy-dom; sin Playwright (tests en navegadores reales no hechos)._
- [x] **0.3 (P0, M)** Hacer que los tests importen **`src/`**, no `lib/` (T1).
- [x] **0.4 (P0, L)** **Tests de caracterización** del comportamiento actual (incluidos los bugs, marcados con `it.fails`/`todo` cuando se confirmen):
    - Rueda: `deltaY` para `wheel` con `deltaMode` 0/1/2, con y sin `wheelDelta`; multiplicadores; Firefox.
    - Rueda: un único evento emitido por gesto (confirma/descarta **B1**).
    - Touch: start→move→move produce deltas y `x/y` acumulados correctos (con `touchMultiplier`); move sin start (**B2**).
    - Teclado: flechas, Space, Shift+Space; `useKeyboard:false`; target `input` (**B3**).
    - `el` personalizado: solo reacciona a eventos de ese elemento.
    - `on/off/destroy`: bind/unbind una sola vez, `off` dentro de callback, `destroy` doble (**B10**), reuso de `options` (**B12**), re-`on` tras `destroy`.
    - `passive` y `preventTouch` (**B7**), `unpreventTouchClass`.
- [~] **0.5 (P1, S)** Usar utilidades de eventos modernas en tests: `new WheelEvent`, `new KeyboardEvent`, `new TouchEvent`/`Touch` (en Playwright, `dispatchEvent` o `page.mouse.wheel`, `touchscreen.tap`). _Se usan `WheelEvent`/`KeyboardEvent`/`Event` en happy-dom; sin eventos táctiles reales._
- [x] **0.6 (P1, S)** ESLint (flat config) + Prettier + `.editorconfig`. Un único commit de formateo aparte.
- [x] **0.7 (P1, S)** CI en GitHub Actions: lint + test (matriz de 3 navegadores) + build + `npm pack --dry-run`. Ver Fase 5.
- [x] **0.8 (P2, S)** Medir tamaño actual (bundle min+gz) como línea base; añadir `size-limit`.

**Criterio de salida:** `npm test` corre en CI sobre `src/`, la suite pasa con el comportamiento actual y los bugs confirmados están documentados como tests marcados.

---

### Fase 1 — Correcciones sin cambio de API (release 2.3.0 / 2.2.2, 2–3 días)

Cada fix = un commit + su test de la Fase 0 que pasa de "esperado fallo" a normal.

- [x] **1.1 (P0, S)** **B1:** registrar `wheel` y usar `mousewheel` solo como fallback si no existe `wheel`. Test: un gesto → un evento en Chromium/WebKit.
- [x] **1.2 (P0, S)** **B2/B13:** inicializar `touchStart` en `touchstart`; ignorar `touchmove` si no hay gesto activo; añadir `touchend`/`touchcancel` que lo reseteen; ignorar multitouch (usar el `identifier` del primer toque).
- [x] **1.3 (P0, S)** **B18:** guardar `typeof window === 'undefined'` en el constructor (`el` = `null`; `on()` no hace bind en SSR). Test en entorno Node.
- [x] **1.4 (P0, S)** **B10/B11/B16:** llevar un flag interno `#bound` (y una lista de listeners registrados) para que `_bind`/`_unbind` sean idempotentes; dejar de leer `emitter.e` y contar listeners propios.
- [x] **1.5 (P1, S)** **B12:** no mutar `options` (copiar y extraer `el`).
- [x] **1.6 (P1, S)** **B3:** ignorar `keydown` si `e.defaultPrevented`, si hay `ctrl/alt/meta`, o si el target es editable (`input`, `textarea`, `select`, `[contenteditable]`, `button`/`a` para Space). Opción nueva `ignoreKeyboardTargets` (selector, con valor por defecto sensato).
- [x] **1.7 (P1, S)** **B7:** si `preventTouch` es `true` y `passive` es `undefined`, usar `passive: false` para `touchstart/touchmove`. Documentarlo.
- [x] **1.8 (P1, S)** **B9:** ignorar `wheel` con `ctrlKey` (pinch-zoom) por defecto; opción `ignoreCtrlWheel` (default `true`).
- [x] **1.9 (P1, M)** **B8/B17:** normalizar rueda con `deltaMode`: píxeles (0), líneas (1, multiplicador `lineHeight` configurable; mantener `firefoxMultiplier` como alias deprecado), páginas (2, `innerHeight`). Dejar de usar `wheelDelta*` y de mirar el User-Agent. Comparar resultados con el comportamiento actual en Chrome/Firefox/Safari y documentar diferencias en CHANGELOG (es un cambio ligeramente visible: valorar dejarlo tras una opción `normalizeWheel` hasta v3).
- [x] **1.10 (P1, S)** **D9:** usar `clientX/clientY` en touch.
- [~] **1.11 (P2, S)** **B5:** `windowHeight - 40` → opción `pageOffset` (default 40) y soportar `PageUp/PageDown/Home/End` bajo opción `useExtendedKeys` (default `false` para no cambiar comportamiento). _`pageOffset` y PageUp/PageDown hechos; Home/End no implementados._
- [x] **1.12 (P2, S)** **B14:** añadir método `reset(x = 0, y = 0)`.
- [~] **1.13 (P2, S)** **B6:** que el teclado use `el` cuando esta es un elemento (con `tabindex`), manteniendo `document` por defecto cuando `el === window`. _Hecho como opt-in con `keyboardTarget` (el default sigue siendo `document`)._
- [x] **1.14 (P2, S)** **D5:** `on()` devuelve una función `off`. (Aditivo, no rompe.)

**Criterio de salida:** todos los tests pasan; sin cambios rotos de API; CHANGELOG con cada fix; publicar 2.3.0.

---

### Fase 2 — Modernización interna (3–4 días)

Objetivo: código limpio y pequeño. Se puede entregar como 2.4 si la API pública no cambia, pero se recomienda juntarla con la 3.0.

- [x] **2.1 (P1, M)** Migrar a **TypeScript** (`strict`). Archivos: `types.ts`, `options.ts` (defaults + validación), `normalize.ts` (wheel/touch/key → delta), `index.ts`.
- [~] **2.2 (P1, M)** **D1:** eliminar todo el soporte MS/IE (`MSPointer*`, `msTouchAction`, `mousewheel`). Sustituir touch por **Pointer Events** (`pointerdown/move/up/cancel`, `setPointerCapture` opcional, `touch-action` documentado) manteniendo el modo `touch*` como fallback si algún objetivo de compatibilidad lo exige. _Eliminado el soporte MS/IE; se mantienen Touch Events, no se migró a Pointer Events._
- [x] **2.3 (P1, S)** **D2:** `keyCode` → `e.key` (`ArrowUp`, `ArrowDown`, `ArrowLeft`, `ArrowRight`, `' '`, `PageUp`, `PageDown`, `Home`, `End`). Borrar `keycodes.js`.
- [x] **2.4 (P1, S)** **D7:** reemplazar `tiny-emitter` por un emitter interno (Set de callbacks + contexto opcional). Cero dependencias en runtime.
- [x] **2.5 (P1, S)** **D4:** API pública explícita (`on`, `off`, `destroy`, `reset`, `enable`, `disable`). Métodos internos con `#private`. `listenerOptions` pasa a ser interno (actualizar el test que lo lee).
- [x] **2.6 (P2, S)** **D3:** `const`/`let`, sin `var`; funciones puras para la normalización (testables por separado sin DOM).
- [x] **2.7 (P2, S)** Soporte de `AbortSignal` en el constructor (`options.signal`) para desuscripción automática.
- [x] **2.8 (P2, S)** Validar opciones (tipos y rangos) en desarrollo; mensajes de error claros.
- [ ] **2.9 (P3, M)** Evaluar `requestAnimationFrame` batching opcional (`options.rafBatch`) para coalescer varios eventos de rueda en un solo callback por frame. _⬜ No implementado (opcional)._

**Criterio de salida:** sin dependencias en runtime, sin código MS legacy, tipos incluidos, misma suite de tests verde, tamaño ≤ línea base.

---

### Fase 3 — Build y empaquetado (1–2 días)

- [x] **3.1 (P0, M)** Reemplazar `microbundle@0.13` por **tsup** o **Vite library mode** / **unbuild**. Salidas: ESM (`dist/index.mjs`), CJS (`dist/index.cjs`), UMD/IIFE minificado para `<script>` (`dist/virtual-scroll.umd.js`), `dist/index.d.ts`.
- [x] **3.2 (P0, S)** `package.json`: `type`, `exports` (con condición `types` primero), `main`, `module`, `types`, `unpkg`/`jsdelivr`, `sideEffects: false`, `files: ["dist"]`, `engines`.
- [x] **3.3 (P1, S)** **T7:** dejar de versionar el build: eliminar `lib/` del repo, añadir `dist/` a `.gitignore`, publicar desde CI.
- [x] **3.4 (P1, S)** Mantener un shim de compatibilidad en `lib/virtualscroll.js`? Decidir: los usuarios con `require('virtual-scroll/lib/virtualscroll.js')` rompen. Si se quiere evitarlo, exponer `exports["./lib/virtualscroll.js"]` apuntando al UMD.
- [~] **3.5 (P1, S)** `size-limit` en CI con presupuesto (objetivo ≤ 1.5 KB gz). _Script `scripts/size.mjs` (presupuesto 2 KB) en lugar de `size-limit`._
- [~] **3.6 (P2, S)** Verificar con `publint` y `@arethetypeswrong/cli`. _`publint` pasa con un aviso sobre `./lib/virtualscroll.js`; `attw` OK para la entrada principal._
- [x] **3.7 (P2, S)** Generar sourcemaps (hoy `--no-sourcemap`).
- [x] **3.8 (P2, S)** Test de consumo: proyecto mínimo importando como ESM, CJS y `<script>`.

---

### Fase 4 — API v3.0 (cambios que rompen compatibilidad) (2–3 días)

Agrupar aquí solo lo que no se pueda hacer sin romper:

- [x] **4.1 (P1, S)** Requisito mínimo de navegador evergreen; Node ≥ 20 para tooling.
- [x] **4.2 (P1, S)** Eliminar `firefoxMultiplier` (reemplazado por `lineHeight`) y alias deprecados; eliminar `unpreventTouchClass` a favor de `shouldPreventTouch(event) => boolean` (mantener la clase como valor por defecto).
- [x] **4.3 (P1, S)** Cambiar defaults: `ignoreCtrlWheel: true`, `normalizeWheel: true`, `useExtendedKeys: true` (decidir según resultado de pruebas y feedback).
- [x] **4.4 (P1, S)** Export con nombre además del default (`import { VirtualScroll } from 'virtual-scroll'`).
- [~] **4.5 (P2, S)** Evento enriquecido: añadir `type` (`'wheel' | 'touch' | 'key'`), `target`, y opcionalmente `velocity` de touch. _Añadidos `type` y `target`; `velocity` no._
- [ ] **4.6 (P2, M)** Opción de inercia de touch (`touchend` con velocidad), desactivada por defecto. _⬜ No implementado (opcional)._
- [~] **4.7 (P2, S)** **Guía de migración 2.x → 3.0** (`docs/migracion-v3.md`) y avisos de deprecación en la 2.x final (console.warn solo en desarrollo). _Guía `docs/migracion-v3.md` hecha; sin avisos de deprecación en una 2.x final._
- [-] **4.8 (P2, S)** Coordinar con los consumidores conocidos (`locomotive-scroll`, `smooth-scrolling`) abriendo issues/PR con la guía. _No aplica: fork de uso privado._

---

### Fase 5 — Calidad continua, docs y release (1–2 días)

- [~] **5.1 (P0, S)** GitHub Actions: `ci.yml` (lint, tipos, tests en 3 navegadores, build, size-limit, publint) y `release.yml` (publicar en tag con `npm publish --provenance`). _`ci.yml` hecho; `release.yml` eliminado (fork privado)._
- [ ] **5.2 (P1, S)** **Changesets** o `release-please` para versionado y CHANGELOG automático. Crear `CHANGELOG.md` con historial retroactivo mínimo. _⬜ No implementado: CHANGELOG manual._
- [x] **5.3 (P1, M)** Reescribir **README**: instalación (npm/CDN), ejemplo ESM, tabla de opciones con defaults reales, semántica del signo de `deltaX/Y`, notas SSR, notas de accesibilidad, sección de migración, tamaño real.
- [x] **5.4 (P1, M)** **Demo** en `docs/demo/` o GitHub Pages: scroll con `transform`, visualizador de eventos (rueda/touch/teclado), ejemplo con `el` personalizado, ejemplo con `preventTouch`.
- [~] **5.5 (P1, S)** **Accesibilidad:** documentar que al reemplazar el scroll nativo se pierde scroll por teclado/lector de pantalla/`find-in-page`; respetar `prefers-reduced-motion` en ejemplos; no secuestrar teclas en campos editables (ya cubierto en 1.6). _Documentado en el README (sección Accessibility)._
- [~] **5.6 (P2, S)** Plantillas de issue/PR, `CONTRIBUTING.md`, `SECURITY.md`. _Plantilla de bug, `CONTRIBUTING.md` y `SECURITY.md`; sin plantilla de PR._
- [x] **5.7 (P2, S)** Dependabot/Renovate para devDependencies y acciones.
- [x] **5.8 (P2, S)** Actualizar `package.json` (`repository`, `bugs`, `keywords`, `author`) — confirmar con el mantenedor si el repo `ayamflow/virtual-scroll` sigue siendo el upstream.

---

## 4. Matriz de pruebas objetivo

| Área                 | Caso                                                                                 | Tipo                              |
| -------------------- | ------------------------------------------------------------------------------------ | --------------------------------- |
| Rueda                | `deltaMode` 0/1/2, signo, multiplicadores, `shiftKey` horizontal, `ctrlKey` ignorado | unit                              |
| Rueda                | Un único evento por gesto real en Chromium/Firefox/WebKit                            | browser                           |
| Touch                | start/move/end, multitouch, cancel, move sin start, multiplicador                    | unit + browser (emulación táctil) |
| Touch                | `preventTouch` + `passive`, clase de excepción                                       | browser                           |
| Teclado              | flechas, Space, Shift+Space, PageUp/Down, Home/End, modificadores, targets editables | unit                              |
| Ciclo de vida        | `on/off/destroy` idempotentes, re-uso, `off` dentro del callback, `AbortSignal`      | unit                              |
| Opciones             | no mutación, validación, defaults                                                    | unit                              |
| Múltiples instancias | `el` distintos no se interfieren                                                     | browser                           |
| SSR                  | `import` y `new VirtualScroll()` en Node sin errores                                 | node                              |
| Empaquetado          | ESM/CJS/UMD consumibles; tipos válidos                                               | integración                       |
| Rendimiento          | tamaño bundle ≤ presupuesto; sin asignaciones por evento innecesarias                | size-limit / bench simple         |

## 5. Riesgos

| Riesgo                                                                                    | Mitigación                                                                            |
| ----------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------- |
| Cambiar la normalización de rueda altera la "sensación" en librerías que dependen de ella | Hacerlo tras opción en 2.x, comparar valores reales por navegador/SO, publicar en 3.0 |
| Romper consumidores que importan `lib/virtualscroll.js`                                   | Mantener ruta en `exports`; avisar en CHANGELOG                                       |
| Diferencias de Pointer Events vs. Touch Events (scroll nativo, `touch-action`)            | Prototipar en demo antes de sustituir; conservar fallback touch si hace falta         |
| Los tests de navegador son lentos/inestables                                              | Mayoría unitarios con happy-dom; solo los imprescindibles en Playwright               |
| Alcance excesivo                                                                          | Publicar por fases; Fase 1 aporta valor por sí sola                                   |

## 6. Calendario orientativo

| Fase      | Duración        | Entregable                 |
| --------- | --------------- | -------------------------- |
| 0         | 1–2 días        | Tests y CI base            |
| 1         | 2–3 días        | 2.3.0 con bugfixes         |
| 2         | 3–4 días        | Código TS sin dependencias |
| 3         | 1–2 días        | Build moderno y `exports`  |
| 4         | 2–3 días        | 3.0.0-rc                   |
| 5         | 1–2 días        | Docs, demo, release 3.0.0  |
| **Total** | **~10–16 días** |                            |

## 7. Orden recomendado de ejecución inmediata

1. Responder las decisiones de la sección 2 (sobre todo 1, 2, 3, 4).
2. Fase 0 completa.
3. Confirmar con tests los hallazgos marcados ⚠ (B1 primero: si se confirma, es el bug más impactante).
4. Fase 1 en el orden 1.1 → 1.2 → 1.3 → 1.4 → resto.

---

## 8. Estado de ejecución (2026-11-29)

Leyenda de las casillas de las fases: `[x]` hecho · `[~]` hecho en parte o de otra forma (ver nota) · `[ ]` no hecho · `[-]` no aplica.

Resumen de las 55 tareas: **39 hechas** (`[x]`), **12 hechas en parte o de otra forma** (`[~]`), **3 sin hacer** (`[ ]`: 2.9, 4.6 y 5.2, todas opcionales) y **1 que no aplica** (`[-]`: 4.8). Fases 0–5 mergeadas en `master`, un commit por fase. Versión `3.0.0-rc.0` (no publicada, fork privado en `antonfeijoomontenegro/virtual-scroll`).

**Añadido después de las fases**

- Opción `smooth` / `smoothTouch` (suavizado exponencial independiente del frame rate, vía rAF) con tests, README y checkbox en la demo. El presupuesto de tamaño pasó a 2,5 KB gz (build actual ≈ 2,2 KB).
- `VirtualSticky` (helper que emula `position: sticky` con transforms, con auto-detección de elementos) y `VirtualScrollbar` (barra de scroll visible y arrastrable), ambos con tests, README y demo (secciones con título sticky y barra). Presupuesto de tamaño del build IIFE: 5 KB gz (núcleo ≈ 2,2 KB; los helpers hacen tree-shaking en ESM).
- `NativeScroll`: versión con la barra de scroll nativa (contenido `fixed` que sigue con lerp la posición del scroll nativo; spacer invisible para la altura; `scrollTo`, `lerp` editable, respeta `prefers-reduced-motion`), con tests, README y `docs/demo/native.html`.
- `ScrollPins` / `NativeScroll#pin()`: secciones ancladas (el contenido se congela durante X px de scroll al llegar arriba el elemento y la altura total crece X, con varios pins y `onUpdate(progress)`), con tests, README y sección horizontal en ambas demos.
- `docs/GUIDE.md` (guía completa para desarrolladores y agentes, incluida en el paquete), `scrollToElement()`/`toScroll()` y script `prepare` para instalar desde git. Se corrigió una afirmación errónea del README: con `NativeScroll` los anclas, buscar en la página y el foco con Tab no hacen scroll solos (contenido `fixed`).
- Demo: se re-aplica el clamp en `resize` y se mantiene el anclaje al final del scroll (límites fuera de la librería; documentado en el README, sección "Limits and resizing"). Probado manualmente.

**Desviaciones respecto al plan**

- **Tests de navegador (Playwright):** no se añadieron; toda la suite corre en happy-dom (33 tests). Consecuencia: **B1 (eventos duplicados `wheel`+`mousewheel`) no se pudo reproducir en un navegador real**; se corrigió por construcción (solo se registra `wheel`) y se verifica que no se registre `mousewheel`. Conviene una pasada manual con `docs/demo` en Chrome/Safari/Firefox, y con touch real para `preventTouch`.
- **Pointer Events:** se mantuvieron Touch Events (con seguimiento por `identifier`, `touchend`, `touchcancel`) para no alterar la interacción con `touch-action`. Queda como mejora futura.
- **Home/End:** no implementados (la semántica de "ir al extremo" no tiene sentido sin conocer la altura del contenido). PageUp/PageDown sí.
- **Inercia táctil (4.6) y batching con rAF (2.9):** no implementados; opcionales.
- **Normalización de rueda (1.9):** se introdujo tras `normalizeWheel` en la Fase 1 y pasó a ser el único comportamiento en la 3.0.
- **Presupuesto de tamaño:** 2 KB gz (build IIFE actual ≈ 1.8 KB) en lugar de 1.5 KB.
- **Teclado en `el` (B6):** opt-in mediante `keyboardTarget`, no cambia el default (document).
- **Changesets/release-please:** se dejó un `CHANGELOG.md` manual. El workflow de release se eliminó (fork privado).
