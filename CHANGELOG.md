# Changelog

## 3.0.0-rc.0

See [docs/migracion-v3.md](docs/migracion-v3.md) for the full migration guide.

### Breaking

- Rewritten in TypeScript; builds are ESM, CJS and IIFE (`dist/`). `lib/` is no longer versioned.
- Removed `firefoxMultiplier`, `unpreventTouchClass`, `wheelDelta`/`mousewheel` handling, `keyCode`, IE/MSPointer code and User-Agent sniffing.
- CJS `require('virtual-scroll')` returns `{ default, VirtualScroll }`.
- PageUp/PageDown scroll by default (`useExtendedKeys`).
- Internals are `#private`.

### Fixed

- Calling `refresh()`, `scrollTo()`, `pin()` or `hold()` on a destroyed `NativeScroll` / `VirtualSticky` restyled the page or re-attached state; these calls now do nothing.
- Wheel events could fire twice (`wheel` + `mousewheel`).
- Touch: `touchmove` without `touchstart` produced jumps; no `touchend`/`touchcancel`; multitouch glitches.
- Keyboard scrolled while typing in inputs/textareas and with modifier keys.
- `preventTouch` was ignored on passive-by-default targets.
- Pinch-zoom (`ctrl + wheel`) produced scroll.
- `destroy()`/`off()` could unbind twice and clobber state; options object was mutated.
- Importing/instantiating in SSR threw.

### Added

- Hooks as constructor options: `onInit`, `onScroll` and `onDestroy` in `VirtualScroll` and `NativeScroll`, plus `onScrollStart`, `onScrollEnd` and `onRefresh` in `NativeScroll`.
- `NativeScroll` adds the `scroll-loaded` class to `<html>` once started and removes it on `destroy()`.
- `NativeScroll#scrollToElement()` and `ScrollPins#toScroll()`.
- `docs/GUIDE.md`: complete usage guide shipped with the package; `prepare` script so installs from git build `dist/`.

- `ScrollPins` and `NativeScroll#pin()`: freeze the page for a scroll distance when an element reaches the top (the scroll height grows by that distance), with progress callbacks.

- `NativeScroll`: smooth scrolling that keeps the native scrollbar (fixed content eased with a frame-rate independent lerp towards the native scroll).

- `VirtualSticky`: makes `position: sticky` elements work with transform-based scrolling.
- `VirtualScrollbar`: visible, draggable scrollbar.

- `smooth` / `smoothTouch` options: frame-rate independent smooth scrolling for wheel and keyboard (and optionally touch).

- Type definitions, named export, `type`/`target` in events, `reset()`, `signal`, `on()` returns an unsubscribe function, `lineHeight`, `pageOffset`, `keyboardTarget`, `ignoreKeyboardTargets`, `ignoreCtrlWheel`, `shouldPreventTouch`.
- Zero runtime dependencies.
