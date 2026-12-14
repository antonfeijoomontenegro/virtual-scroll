# virtual-scroll

A tiny (~2.2 kB gzipped (~4.9 kB with the optional sticky, scrollbar and native-scroll helpers, which tree-shake)), dependency-free, low-level library to build custom scrollers. It turns wheel, touch and keyboard input into normalized scroll events; **you** decide what to do with them (CSS transforms, WebGL, canvas…).

Inspired by Bartek Drozdz's [VirtualScroll](http://www.everyday3d.com/blog/index.php/2014/08/18/smooth-scrolling-with-virtualscroll/). For higher-level libraries see [locomotive-scroll](https://github.com/locomotivemtl/locomotive-scroll).

- TypeScript types included, ESM + CJS + `<script>` builds
- Safe to import and instantiate during SSR
- Several instances on different elements
- Arrow keys, Space/Shift+Space and PageUp/PageDown, ignored inside form fields

> **Full documentation (usage, API, recipes, troubleshooting): [`docs/GUIDE.md`](docs/GUIDE.md).** It is written to be read by developers and AI coding agents alike; after `npm i` it lives at `node_modules/virtual-scroll/docs/GUIDE.md`.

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

| Option                            | Default                                     | Description                                                                                                                                                                                              |
| --------------------------------- | ------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `el`                              | `window`                                    | Element that receives wheel/touch events.                                                                                                                                                                |
| `mouseMultiplier`                 | `1`                                         | Multiplier for wheel deltas.                                                                                                                                                                             |
| `touchMultiplier`                 | `2`                                         | Multiplier for touch deltas.                                                                                                                                                                             |
| `lineHeight`                      | `15`                                        | Pixels per line for wheel events with `deltaMode: 1` (mouse wheels on Firefox). Pages use `innerHeight`.                                                                                                 |
| `ignoreCtrlWheel`                 | `true`                                      | Ignore `ctrl + wheel` (trackpad pinch-zoom).                                                                                                                                                             |
| `keyStep`                         | `120`                                       | Pixels per arrow key press.                                                                                                                                                                              |
| `pageOffset`                      | `40`                                        | Subtracted from `innerHeight` for Space/PageUp/PageDown.                                                                                                                                                 |
| `useKeyboard`                     | `true`                                      | Listen to the keyboard.                                                                                                                                                                                  |
| `useExtendedKeys`                 | `true`                                      | Also react to PageUp/PageDown.                                                                                                                                                                           |
| `keyboardTarget`                  | `document`                                  | Where `keydown` is listened to (an element needs `tabindex` to receive keys).                                                                                                                            |
| `ignoreKeyboardTargets`           | inputs, textareas, selects, contenteditable | CSS selector of targets whose key presses are ignored.                                                                                                                                                   |
| `useTouch`                        | `true`                                      | Listen to touch events.                                                                                                                                                                                  |
| `preventTouch`                    | `false`                                     | Call `preventDefault()` on `touchmove` (listeners become non-passive unless `passive` is set).                                                                                                           |
| `shouldPreventTouch`              | skips `.vs-touchmove-allowed` targets       | `(event) => boolean` deciding whether a touchmove is prevented.                                                                                                                                          |
| `smooth`                          | `false`                                     | Smooth wheel and keyboard input. `true` = `0.1`, or a number in `(0, 1]`: share of the remaining distance released per 60 Hz frame (lower = smoother/slower). See [Smooth scrolling](#smooth-scrolling). |
| `smoothTouch`                     | `false`                                     | Also smooth touch input (normally touch should follow the finger).                                                                                                                                       |
| `passive`                         | `undefined`                                 | Passive flag for wheel/touch listeners.                                                                                                                                                                  |
| `signal`                          | `undefined`                                 | `AbortSignal`; aborting destroys the instance.                                                                                                                                                           |
| `onInit`, `onScroll`, `onDestroy` | `undefined`                                 | Lifecycle hooks, see [Hooks](#hooks).                                                                                                                                                                    |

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

## Hooks

`VirtualScroll` and `NativeScroll` accept callbacks as options:

```js
const scroll = new NativeScroll(content, {
    onInit: (scroll) => {},
    onScroll: ({ y, progress }) => {}, // same event as on()
    onScrollStart: (scroll) => {},
    onScrollEnd: (scroll) => {},
    onRefresh: (scroll) => {},
    onDestroy: (scroll) => {}
})
```

| Hook            | Classes | When                                                                   |
| --------------- | ------- | ---------------------------------------------------------------------- |
| `onInit`        | both    | Once, at the end of the constructor.                                   |
| `onScroll`      | both    | On every scroll event, like a callback passed to `on()`.               |
| `onDestroy`     | both    | On `destroy()`, after the cleanup.                                     |
| `onScrollStart` | native  | The content starts moving towards the scroll position.                 |
| `onScrollEnd`   | native  | The content reaches it and stops.                                      |
| `onRefresh`     | native  | After every `refresh()`: resizes, pins added or removed, manual calls. |

The hooks run inside the constructor too (`onInit`), so use the instance they receive rather than the variable you are assigning.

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

## Native scrollbar version (`NativeScroll`)

The classes above intercept input and fake the scrolling. `NativeScroll` does the opposite: the page scrolls **natively** (the real scrollbar, keyboard scrolling and touch momentum keep working) and your content, pinned with `position: fixed`, chases the native position with a lerp.

```js
import { NativeScroll } from 'virtual-scroll'

const scroll = new NativeScroll(content, { lerp: 0.1 })
scroll.on(({ y, progress }) => {
    sticky.update(y) // optional, see VirtualSticky
})

scroll.scrollTo(800) // native scroll jumps, content eases to it
scroll.scrollTo(0, { immediate: true })
scroll.scrollToElement(section, { offset: 80 }) // pin-aware
scroll.lerp = 0.2 // can be changed at any time
```

How it works: an invisible spacer as tall as the content gives the document its scrollable height; on every native `scroll` the target is stored and each animation frame the content moves `current += (target - current) * k` (frame-rate independent, so it feels the same at 60 or 144 Hz) with `translate3d`.

| Option                 | Default | Description                                                                                |
| ---------------------- | ------- | ------------------------------------------------------------------------------------------ |
| `lerp`                 | `0.1`   | Share of the remaining distance covered per 60 Hz frame, in `(0, 1]`. `1` = no easing.     |
| `respectReducedMotion` | `true`  | Uses `lerp: 1` when the user prefers reduced motion.                                       |
| `fixContent`           | `true`  | Sets `position: fixed; top: 0; left: 0; width: 100%` on the content (restored on destroy). |

Events (`on(cb)`, returns an unsubscribe function): `{ y, deltaY, scroll, progress, limit }`, where `y` is the eased position (zero or negative, same convention as the rest), `scroll` the native position being chased and `limit` the maximum scroll. Also available: `scroll.y`, `scroll.limit`, `refresh()` and `destroy()`.

Notes:

- Because the content is `position: fixed`, the browser can't scroll it into view: `#hash` links, find-in-page and Tab focus don't scroll by themselves. Use `scroll.scrollToElement(el)` (recipes in the [guide](docs/GUIDE.md)).
- Window scroll only. Set `box-sizing: border-box` if the content has horizontal padding, since it gets `width: 100%`.
- Content height changes and window resizes are picked up automatically; the content never shows anything beyond the end.
- Don't combine it with CSS `scroll-behavior: smooth` (two easings fight each other).
- Demo: [`docs/demo/native.html`](docs/demo/native.html).

## Pinning: freeze the scroll for a distance (`ScrollPins`)

Say a section has to slide sideways in the middle of the page. You want the page to **stop when the section reaches the top, stay still for X pixels of scroll while you animate it, and then continue**. The total scroll height grows by X. `ScrollPins` does exactly that and nothing else: _you_ decide what moves during the pin.

With `NativeScroll` it is one call:

```js
const scroll = new NativeScroll(content)

scroll.pin(section, {
    // px of scroll during which nothing else moves. A function is re-evaluated
    // on resize, handy for "how much the row sticks out":
    distance: () => row.offsetWidth - innerWidth,
    // progress 0..1 while the pin runs; move whatever you like
    onUpdate: (p) =>
        (row.style.transform = `translate3d(${-p * (row.offsetWidth - innerWidth)}px, 0, 0)`)
})
```

You can pin as many elements as you want; each one adds its own distance. `scroll.pin()` returns a function that removes the pin.

Options of a pin:

| Option     | Description                                                                                                                  |
| ---------- | ---------------------------------------------------------------------------------------------------------------------------- |
| `distance` | Scroll distance (px) the content stays frozen. A number or a function (re-evaluated on every `refresh()`).                   |
| `offset`   | Distance from the top of the viewport where the element pins. Default `0`.                                                   |
| `onUpdate` | `(progress) => void`, progress from 0 to 1. It always gets the final `0`/`1`, even when the scroll jumps over the whole pin. |

**Two positions.** With pins there are two coordinates: the _scroll_ position (what the user scrolled, extra distance included) and the _content_ position (how far the layer is really moved). The events keep reporting the content `y`; `scroll` is the native position and `limit` includes the extra distance. Sticky elements and `VirtualSticky` keep working because they only care about the content position.

**With `VirtualScroll`** use `ScrollPins` directly: it converts your scroll position into the content position.

```js
import { ScrollPins } from 'virtual-scroll'

const pins = new ScrollPins(content)
pins.add(section, {
    distance: () => row.offsetWidth - innerWidth,
    onUpdate: slide
})

const max = () => content.offsetHeight + pins.extra - innerHeight // taller by `extra`
scroller.on((e) => {
    y = Math.max(-max(), Math.min(0, y + e.deltaY)) // y: scroll position
    content.style.transform = `translate3d(0, ${-pins.map(-y)}px, 0)`
})
addEventListener('resize', () => pins.refresh()) // before you read max()
```

Call `pins.refresh()` after layout changes (`NativeScroll` does it on resize and when its content resizes). Pins are sorted by their position, so the order you add them in does not matter. The section's own height must not depend on the scroll; a pinned element must not be `position: sticky` itself.

See both demos ([`index.html`](docs/demo/index.html), [`native.html`](docs/demo/native.html)): a full-height section whose row of cards slides sideways while the page is frozen.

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
- In a `<script>` build the helpers are `VirtualScroll.Sticky`, `VirtualScroll.Scrollbar`, `VirtualScroll.Native` and `VirtualScroll.Pins`.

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

## Refreshing and destroying

`NativeScroll` and `VirtualSticky` re-measure when the window or their container changes size. For late content that does not change it, call `refresh()`:

```js
addEventListener('load', () => {
    scroll.refresh()
    sticky.refresh()
})
```

Every class has `destroy()`; destroy each instance you created. After it, `refresh()` on `NativeScroll` and `VirtualSticky` does nothing, so late callbacks are harmless. Details in the [guide](docs/GUIDE.md#24-refreshing-and-destroying).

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
