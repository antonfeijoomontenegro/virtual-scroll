# virtual-scroll

A tiny (~2.2 kB gzipped (~3.7 kB with the optional sticky and scrollbar helpers, which tree-shake)), dependency-free, low-level library to build custom scrollers. It turns wheel, touch and keyboard input into normalized scroll events; **you** decide what to do with them (CSS transforms, WebGL, canvas…).

Inspired by Bartek Drozdz's [VirtualScroll](http://www.everyday3d.com/blog/index.php/2014/08/18/smooth-scrolling-with-virtualscroll/). For higher-level libraries see [locomotive-scroll](https://github.com/locomotivemtl/locomotive-scroll).

- TypeScript types included, ESM + CJS + `<script>` builds
- Safe to import and instantiate during SSR
- Several instances on different elements
- Arrow keys, Space/Shift+Space and PageUp/PageDown, ignored inside form fields

> Upgrading from 2.x? Read the [migration guide](docs/migracion-v3.md).

## Install

```sh
npm i virtual-scroll
```

```html
<script src="https://unpkg.com/virtual-scroll"></script>
<!-- exposes window.VirtualScroll -->
```

## Usage

```js
import VirtualScroll from 'virtual-scroll' // or { VirtualScroll }

const scroller = new VirtualScroll()
const off = scroller.on((event) => {
    wrapper.style.transform = `translate3d(0, ${event.y}px, 0)`
})

// later
off() // or scroller.off(cb) / scroller.destroy()
```

A live demo lives in [`docs/demo`](docs/demo/index.html) (run `npm run build` first).

## Options

| Option                  | Default                                     | Description                                                                                                                                                                                              |
| ----------------------- | ------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `el`                    | `window`                                    | Element that receives wheel/touch events.                                                                                                                                                                |
| `mouseMultiplier`       | `1`                                         | Multiplier for wheel deltas.                                                                                                                                                                             |
| `touchMultiplier`       | `2`                                         | Multiplier for touch deltas.                                                                                                                                                                             |
| `lineHeight`            | `15`                                        | Pixels per line for wheel events with `deltaMode: 1` (mouse wheels on Firefox). Pages use `innerHeight`.                                                                                                 |
| `ignoreCtrlWheel`       | `true`                                      | Ignore `ctrl + wheel` (trackpad pinch-zoom).                                                                                                                                                             |
| `keyStep`               | `120`                                       | Pixels per arrow key press.                                                                                                                                                                              |
| `pageOffset`            | `40`                                        | Subtracted from `innerHeight` for Space/PageUp/PageDown.                                                                                                                                                 |
| `useKeyboard`           | `true`                                      | Listen to the keyboard.                                                                                                                                                                                  |
| `useExtendedKeys`       | `true`                                      | Also react to PageUp/PageDown.                                                                                                                                                                           |
| `keyboardTarget`        | `document`                                  | Where `keydown` is listened to (an element needs `tabindex` to receive keys).                                                                                                                            |
| `ignoreKeyboardTargets` | inputs, textareas, selects, contenteditable | CSS selector of targets whose key presses are ignored.                                                                                                                                                   |
| `useTouch`              | `true`                                      | Listen to touch events.                                                                                                                                                                                  |
| `preventTouch`          | `false`                                     | Call `preventDefault()` on `touchmove` (listeners become non-passive unless `passive` is set).                                                                                                           |
| `shouldPreventTouch`    | skips `.vs-touchmove-allowed` targets       | `(event) => boolean` deciding whether a touchmove is prevented.                                                                                                                                          |
| `smooth`                | `false`                                     | Smooth wheel and keyboard input. `true` = `0.1`, or a number in `(0, 1]`: share of the remaining distance released per 60 Hz frame (lower = smoother/slower). See [Smooth scrolling](#smooth-scrolling). |
| `smoothTouch`           | `false`                                     | Also smooth touch input (normally touch should follow the finger).                                                                                                                                       |
| `passive`               | `undefined`                                 | Passive flag for wheel/touch listeners.                                                                                                                                                                  |
| `signal`                | `undefined`                                 | `AbortSignal`; aborting destroys the instance.                                                                                                                                                           |

Invalid numeric options throw a `TypeError`.

## API

- `on(callback, context?)` → subscribes and returns an unsubscribe function. DOM listeners are attached with the first subscription.
- `off(callback, context?)` → removes a subscription. DOM listeners are removed with the last one.
- `reset(x = 0, y = 0)` → resets the accumulated `x`/`y`.
- `destroy()` → removes every subscription and DOM listener. Always call it in SPAs.

### Event

```ts
{
    x: number // accumulated distance on x
    y: number // accumulated distance on y
    deltaX: number // distance since last event
    deltaY: number
    type: 'wheel' | 'touch' | 'key'
    target: EventTarget | null
    originalEvent: WheelEvent | TouchEvent | KeyboardEvent
}
```

Deltas follow the "content moves" convention: wheeling **down** gives a **negative** `deltaY`, so `translate3d(0, ${y}px, 0)` scrolls the way users expect.

## Smooth scrolling

```js
const scroller = new VirtualScroll({ smooth: 0.1 })
```

With `smooth` on, the input distance is accumulated and released over the following animation frames with an exponential ease-out. The easing is frame-rate independent (same feel at 60 or 144 Hz). Things to know:

- Events are emitted **once per animation frame** while moving, not once per input. `deltaX/deltaY` are the per-frame steps and `x/y` the smoothed totals; the sum of all steps equals the raw input.
- `type`/`originalEvent` belong to the latest input that fed the animation.
- Touch is not smoothed unless `smoothTouch: true`.
- `reset()`, `off()` of the last callback and `destroy()` cancel the animation.
- Clamping to your limits is still yours: clamp in the callback as usual.

## Sticky elements

Native `position: sticky` stops working when you move content with transforms: the page never scrolls, so sticky elements just travel with their container. `VirtualSticky` detects them (any `position: sticky` descendant of the container) and shifts each one by what native sticky would do, including `top`/`bottom` insets and being released at the end of its parent.

```js
import { VirtualScroll, VirtualSticky } from 'virtual-scroll'

const sticky = new VirtualSticky(content) // or { selector: '.pinned', viewport: el }
scroller.on((e) => {
    content.style.transform = `translate3d(0, ${e.y}px, 0)`
    sticky.update(e.y)
})
```

- Call `sticky.refresh()` after adding/removing sticky elements or changing their styles. It runs by itself when the container or the window resize.
- Only the vertical axis is handled. The shift uses the CSS `translate` property, so an element's own `transform` is left alone.
- `sticky.destroy()` removes the shifts.
- In a `<script>` build these helpers are `VirtualScroll.Sticky` and `VirtualScroll.Scrollbar`.

## Scrollbar

`VirtualScrollbar` draws a visible, draggable scrollbar so people can tell where they are and jump around. It only reports where the user wants to go; you move the content.

```js
import { VirtualScrollbar } from 'virtual-scroll'

const scrollbar = new VirtualScrollbar({
    onScroll(value) {
        y = value // zero or negative, same convention as the events
        scroller.reset() // cancel any pending smooth movement
        render()
    }
})

// on every render and on resize:
scrollbar.update(y, contentHeight - innerHeight)
```

It is hidden when there is nothing to scroll, supports dragging the thumb and clicking the track, and exposes `role="scrollbar"` with `aria-valuenow`. Style it with the `.vs-scrollbar` / `.vs-scrollbar-thumb` classes (inline styles are only defaults, so use `!important` to override). Options: `parent` (default `document.body`) and `minThumbHeight` (default 32).

## Limits and resizing

The library only reports input; it knows nothing about your content, so clamping to `[-(contentHeight - viewportHeight), 0]` is up to you. Limits change when the window is resized, so **re-clamp on `resize` too**, not only inside the scroll callback. Otherwise the layer sits out of bounds until the next scroll. To stay anchored to the end when the window grows, remember whether you were at the end before clamping. See [`docs/demo`](docs/demo/index.html) for a working example.

## Accessibility

Replacing native scrolling removes browser features such as find-in-page, scrolling by assistive tech and anchor navigation. Keep keyboard support enabled, respect `prefers-reduced-motion` in any smoothing you add, and prefer native scrolling when you don't need the effect.

## Development

```sh
npm ci
npm test          # vitest (happy-dom)
npm run lint && npm run typecheck
npm run build     # tsup -> dist/
npm run size && npm run smoke
```

See [CONTRIBUTING.md](CONTRIBUTING.md) and [docs/plan-de-desarrollo.md](docs/plan-de-desarrollo.md).

## License

MIT
