# Migración 2.x → 3.0

## Requisitos

- Navegadores evergreen (Chrome/Edge/Firefox/Safari actuales). Se eliminó todo el soporte de IE/Edge Legacy (`MSPointer*`, `mousewheel`).
- Node ≥ 20 para el tooling de desarrollo. En runtime la librería es segura para SSR (no toca `window` hasta `on()`).

## Cambios que rompen compatibilidad

| 2.x                                                                  | 3.0                                                                                                                                                                                                                   |
| -------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `require('virtual-scroll')` devolvía la clase                        | Devuelve `{ default, VirtualScroll }`. Usa `import VirtualScroll from 'virtual-scroll'` o `require('virtual-scroll').default`. La ruta `virtual-scroll/lib/virtualscroll.js` sigue devolviendo la clase directamente. |
| `<script>` con `lib/virtualscroll.js` (UMD)                          | Usa `dist/virtual-scroll.umd.js` (unpkg/jsdelivr lo resuelven solos); expone `window.VirtualScroll`.                                                                                                                  |
| `firefoxMultiplier` + detección de Firefox por User-Agent            | Eliminado. Los eventos con `deltaMode === 1` (líneas) usan `lineHeight` (default 15) en **todos** los navegadores; `deltaMode === 2` (páginas) usa `window.innerHeight`.                                              |
| Uso de `wheelDeltaX/Y` y `wheelDelta`                                | Eliminado. Siempre se usa `deltaX/deltaY` normalizados. Puede cambiar ligeramente la magnitud en Chrome/Safari respecto a 2.x: ajusta `mouseMultiplier` si hace falta.                                                |
| `unpreventTouchClass`                                                | `shouldPreventTouch(event) => boolean`. Por defecto sigue respetando la clase `vs-touchmove-allowed`.                                                                                                                 |
| `useExtendedKeys` no existía                                         | PageUp/PageDown ahora emiten scroll por defecto. Desactívalo con `useExtendedKeys: false`.                                                                                                                            |
| Eventos `keyCode`                                                    | Se usa `e.key`.                                                                                                                                                                                                       |
| Instancia exponía `_notify`, `_bind`, `_onWheel`, `listenerOptions`… | Todo lo interno es `#private`. Solo `on`, `off`, `reset`, `destroy` son API pública.                                                                                                                                  |
| Se aceptaba cualquier valor en opciones numéricas                    | Valores no finitos lanzan `TypeError`.                                                                                                                                                                                |

## Cambios de comportamiento (ya presentes en las últimas 2.x del plan, aquí por defecto)

- `ctrl + rueda` (pinch-zoom del trackpad) se ignora (`ignoreCtrlWheel: true`).
- El teclado se ignora dentro de `input`, `textarea`, `select`, `[contenteditable]` (`ignoreKeyboardTargets`), con `ctrl/alt/meta`, y si el evento ya fue `defaultPrevented`.
- Con `preventTouch: true` los listeners táctiles son `passive: false` salvo que indiques `passive`.
- Los gestos táctiles se siguen por `identifier`; `touchend`/`touchcancel` los terminan; no hay saltos por multitouch ni `NaN`.
- Un único listener de `wheel` por instancia (antes podía duplicarse con `mousewheel`).

## Novedades

- Export con nombre: `import { VirtualScroll } from 'virtual-scroll'`.
- Tipos TypeScript incluidos (`VirtualScrollOptions`, `VirtualScrollEvent`).
- El evento incluye `type` (`'wheel' | 'touch' | 'key'`) y `target`.
- `on()` devuelve una función para cancelar la suscripción.
- `reset(x, y)`, `options.signal` (AbortSignal), `keyboardTarget`, `pageOffset`, `lineHeight`.
- Sin dependencias en runtime (se eliminó `tiny-emitter`).

## No incluido

- Inercia táctil y `requestAnimationFrame` batching (planificados como opcionales; ver `plan-de-desarrollo.md` 2.9 y 4.6).
