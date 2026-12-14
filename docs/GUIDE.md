# virtual-scroll — usage guide

> Written so that a developer **or an AI coding agent** can integrate the package in another project by reading only this file. Version documented: `3.0.0-rc.0`. Everything here is verified against the source in `src/` and the tests in `test/`. Type definitions ship in `dist/index.d.ts`.

## 0. TL;DR

virtual-scroll is a small toolkit (zero runtime dependencies, TypeScript types included) to build custom smooth scrolling. It has five independent classes:

| Class              | Use it to…                                                                                                                |
| ------------------ | ------------------------------------------------------------------------------------------------------------------------- |
| `NativeScroll`     | **Smooth scrolling that keeps the browser's real scrollbar.** Recommended default for websites.                           |
| `VirtualScroll`    | Turn wheel / touch / keyboard into scroll _events_ and do the moving yourself (WebGL, custom scrollers, no real scroll).  |
| `ScrollPins`       | Freeze the page for X px of scroll when an element reaches the top (e.g. horizontal sections). Built into `NativeScroll`. |
| `VirtualSticky`    | Make `position: sticky` work when content is moved with `transform`.                                                      |
| `VirtualScrollbar` | A visible, draggable scrollbar for `VirtualScroll`.                                                                       |

**Pick one path:**

- Website with normal page content, you want smoothness + native scrollbar → **`NativeScroll`** (+ `VirtualSticky` if you use `position: sticky`, + `pin()` for pinned sections). Go to [§4](#4-nativescroll-recommended).
- You need full control of input (canvas/WebGL scroller, no native scrolling, custom limits) → **`VirtualScroll`** (+ `VirtualScrollbar`, `VirtualSticky`, `ScrollPins`). Go to [§5](#5-virtualscroll-input-events-you-move-the-content).

Minimal working example (native scrollbar, smooth):

```html
<style>
    body {
        margin: 0;
    }
    #content {
        box-sizing: border-box;
    } /* NativeScroll gives it position: fixed; width: 100% */
</style>
<div id="content">…all the page content…</div>
<script type="module">
    import { NativeScroll } from 'virtual-scroll'
    const scroll = new NativeScroll(document.getElementById('content'), {
        lerp: 0.1
    })
</script>
```

## 1. Install and import

The package is a private fork. Install it from the git repository or from a tarball:

```sh
# from git (the `prepare` script builds dist/ on install)
npm i git+https://github.com/antonfeijoomontenegro/virtual-scroll.git
# or pin a branch/tag
npm i git+https://github.com/antonfeijoomontenegro/virtual-scroll.git#master

# from a local checkout: run `npm run build` there first (dist/ is not versioned)
npm i ../virtual-scroll

# or from a tarball made with `npm pack`
npm i ./virtual-scroll-3.0.0-rc.0.tgz
```

After installing, this guide is at `node_modules/virtual-scroll/docs/GUIDE.md`, working demos at `node_modules/virtual-scroll/docs/demo/` and the types at `node_modules/virtual-scroll/dist/index.d.ts`.

**ESM / TypeScript** (preferred):

```ts
import VirtualScroll, {
    NativeScroll,
    ScrollPins,
    VirtualScrollbar,
    VirtualSticky
} from 'virtual-scroll'
// `VirtualScroll` is both the default export and a named export.
// Types: VirtualScrollOptions, VirtualScrollEvent, VirtualScrollCallback,
//        NativeScrollOptions, NativeScrollEvent, NativeScrollCallback,
//        PinOptions, VirtualScrollbarOptions, VirtualStickyOptions
```

**CommonJS:** `const { VirtualScroll, NativeScroll } = require('virtual-scroll')` (`require('virtual-scroll').default` is also the class). The legacy path `require('virtual-scroll/lib/virtualscroll.js')` returns the `VirtualScroll` class directly.

**Plain `<script>`:** `dist/virtual-scroll.umd.js` (also served by unpkg/jsDelivr through the `unpkg` field) defines the global `VirtualScroll` (the class) with the helpers as static properties:

```html
<script src="node_modules/virtual-scroll/dist/virtual-scroll.umd.js"></script>
<script>
    const scroll = new VirtualScroll.Native(content) // NativeScroll
    // VirtualScroll.Sticky, VirtualScroll.Scrollbar, VirtualScroll.Pins
</script>
```

**Requirements:** modern evergreen browsers. Uses `ResizeObserver`, Pointer Events (scrollbar) and the CSS `translate` property (sticky). No IE / legacy Edge.

**SSR / frameworks (Next.js, Nuxt, SvelteKit…):** importing the package on the server is safe. `new VirtualScroll()` is also safe (it binds nothing without a DOM). `NativeScroll`, `VirtualSticky` and `VirtualScrollbar` touch the DOM in their constructor, so create them **only on the client** (`useEffect`, `onMounted`, `onMount`) and call `destroy()` on cleanup. See the React example in [§8](#8-framework-recipes).

## 2. Concepts you must know

### 2.1 Sign convention

Everything that reports a position uses the convention **"the content moves"**: scrolling down gives **negative** values.

- `y` is **zero or negative**: `0` = top, `-1500` = scrolled 1500px. Apply it as `transform: translate3d(0, ${y}px, 0)`.
- `deltaY` is negative when the user scrolls down.
- Exception: `NativeScroll#scrollTo()` and `ScrollPins#map()/toScroll()` use **positive** distances from the top (like `window.scrollTo`).

### 2.2 Two coordinate spaces (only when you use pins)

- **Scroll position** — how far the user has scrolled, counting the extra distance of pins.
- **Content position** — how far the content layer is really moved up. During a pin the scroll position grows while the content position stays constant.

`NativeScroll` events report the content `y`, plus `scroll` (native position) and `limit`. Without pins both are the same thing.

### 2.3 Who moves what

- `VirtualScroll` **never moves anything and never knows your content size**. It only emits events. You accumulate, clamp to your limits, and apply the transform.
- `NativeScroll` **moves the content for you** (sets `transform` on it) and measures the limits itself.

### 2.4 Refreshing and destroying

**Late content.** `NativeScroll` and `VirtualSticky` refresh themselves when the window or their container changes size. If something loads late and moves things around without changing that size, refresh by hand:

```js
const refresh = () => {
    scroll.refresh() // re-measures the pins too
    sticky.refresh()
}

addEventListener('load', refresh) // images, iframes…
document.fonts.ready.then(refresh) // web fonts
loadMyContent().then(refresh) // your fetch, slider, etc.
```

| Class              | Refresh                              | Destroy     |
| ------------------ | ------------------------------------ | ----------- |
| `NativeScroll`     | `refresh()`                          | `destroy()` |
| `VirtualSticky`    | `refresh()`                          | `destroy()` |
| `ScrollPins`       | `refresh()`                          | `destroy()` |
| `VirtualScrollbar` | `update(y, max)`                     | `destroy()` |
| `VirtualScroll`    | none needed: it does not measure DOM | `destroy()` |

With `VirtualScroll` the limits are yours: recompute your maximum (and call `pins.refresh()` and `bar.update(y, max)` if you use them), then render.

**Removing the instances.** Each one is destroyed on its own:

```js
removeEventListener('load', refresh) // your own listeners
bar?.destroy() // removes the scrollbar from the DOM
sticky?.destroy() // removes the shifts and observers
scroll?.destroy() // NativeScroll: restores styles, removes spacer and listeners
scroller?.destroy() // VirtualScroll: removes subscriptions and DOM listeners
```

After `destroy()`, `NativeScroll` and `VirtualSticky` are dead: `refresh()`, `scrollTo()`, `pin()` and `hold()` do nothing, so a promise that resolves after a route change cannot restyle the page. Create a new instance to start again. `VirtualScroll` can be reused by calling `on()` again, unless it was created with an already aborted `signal`.

## 3. Choosing between NativeScroll and VirtualScroll

|                                              | `NativeScroll`                                                    | `VirtualScroll`                                          |
| -------------------------------------------- | ----------------------------------------------------------------- | -------------------------------------------------------- |
| Scrollbar                                    | The browser's real one                                            | None, or `VirtualScrollbar`                              |
| Keyboard, touch momentum, scroll restoration | Native                                                            | Emulated (arrows, Space, PageUp/Down; touch w/o inertia) |
| Anchors, find-in-page, focus by Tab          | **Don't scroll by themselves** (see §7) → use `scrollToElement()` | Not applicable (you own everything)                      |
| Limits / clamping                            | Automatic                                                         | You do it (see §5.3)                                     |
| Smoothing                                    | `lerp` option                                                     | `smooth` option                                          |
| Pins                                         | `scroll.pin()`                                                    | `ScrollPins` by hand                                     |
| Needs `overflow: hidden` on `html`/`body`    | No (must **not** have it)                                         | **Yes**, or the page also scrolls natively               |
| Best for                                     | Content websites                                                  | WebGL/canvas scenes, custom scrollers, full control      |

## 4. NativeScroll (recommended)

The page scrolls natively (through an invisible spacer element as tall as the content). Each `scroll` event stores the native position as a target, and every animation frame the content layer moves a fraction of the remaining distance towards it (`current += (target - current) * k`, frame-rate independent). So the browser's scrollbar, keyboard scrolling and touch momentum all work, and the page looks smooth.

### 4.1 Required HTML/CSS

```html
<body>
    <header class="fixed-ui">…</header>
    <!-- fixed UI OUTSIDE the content layer -->
    <div id="content">…all scrolling content…</div>
    <!-- exactly one wrapper -->
</body>
```

```css
body {
    margin: 0;
}
#content {
    box-sizing: border-box;
} /* it receives width: 100% */
```

Rules:

1. Put **all** scrolling content inside one wrapper element and pass it to the constructor.
2. `html`/`body` must **not** have `overflow: hidden` (the native scroll is what drives everything).
3. Anything `position: fixed` (headers, modals, cookie banners) must live **outside** the wrapper. A transformed ancestor makes fixed descendants behave like absolute ones.
4. Don't set `scroll-behavior: smooth` in CSS (two easings fight).
5. The constructor sets `position: fixed; top: 0; left: 0; width: 100%; will-change: transform` on the wrapper and restores the previous inline values on `destroy()`. Pass `fixContent: false` if your CSS already does that.
6. While it runs, `<html>` has the `scroll-loaded` class (added at the end of the constructor, removed by `destroy()`). Use it as a CSS hook: `.scroll-loaded .my-element { … }`.

### 4.2 Usage

```js
import { NativeScroll } from 'virtual-scroll'

const scroll = new NativeScroll(content, { lerp: 0.1 })

const off = scroll.on(({ y, deltaY, scroll: nativeY, progress, limit }) => {
    // fires once per animation frame while the content is moving
})

scroll.scrollTo(800) // native scroll jumps there, the content eases to it
scroll.scrollTo(0, { immediate: true }) // no easing
scroll.scrollToElement(section, { offset: 80 }) // scroll to an element (pin-aware)
scroll.lerp = 0.2 // change easing on the fly
scroll.refresh() // re-measure (e.g. after images load)
scroll.destroy() // restore styles, remove spacer and listeners
off() // unsubscribe a single callback
```

### 4.3 Options (`NativeScrollOptions`)

| Option                                                                         | Default | Description                                                                                                                                           |
| ------------------------------------------------------------------------------ | ------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| `lerp`                                                                         | `0.1`   | Share of the remaining distance covered per 60 Hz frame, in `(0, 1]`. Lower = smoother and slower. `1` = no easing. Invalid values throw `TypeError`. |
| `respectReducedMotion`                                                         | `true`  | Uses `lerp: 1` when `prefers-reduced-motion: reduce` matches.                                                                                         |
| `fixContent`                                                                   | `true`  | Apply the `position: fixed…` styles to the wrapper.                                                                                                   |
| `onInit`, `onScroll`, `onScrollStart`, `onScrollEnd`, `onRefresh`, `onDestroy` | —       | Lifecycle hooks, see §4.7.                                                                                                                            |

### 4.4 API

| Member                                         | Description                                                                                             |
| ---------------------------------------------- | ------------------------------------------------------------------------------------------------------- |
| `on(cb): () => void`                           | Subscribe; returns an unsubscribe function.                                                             |
| `off(cb)`                                      | Unsubscribe.                                                                                            |
| `y` (getter)                                   | Current position of the content layer (≤ 0).                                                            |
| `limit` (getter)                               | Maximum scroll distance = content height + pins' extra − viewport height.                               |
| `lerp` (get/set)                               | Easing factor, validated.                                                                               |
| `scrollTo(y, { immediate? })`                  | `y` positive from the top; clamped to `[0, limit]`.                                                     |
| `scrollToElement(el, { offset?, immediate? })` | Puts `el` `offset` px below the top of the viewport. Takes pins into account.                           |
| `pin(el, options): () => void`                 | Add a pinned section (see §6). Returns a remover.                                                       |
| `pins` (getter)                                | The underlying `ScrollPins` (`extra`, `remove`, `refresh`…).                                            |
| `refresh()`                                    | Re-measure. Runs automatically on window resize and when the wrapper's size changes (`ResizeObserver`). |
| `destroy()`                                    | Idempotent. Restores the wrapper, removes the spacer and all listeners. Later calls do nothing (§2.4).  |

### 4.5 Event (`NativeScrollEvent`)

```ts
{
    y: number // content layer position (≤ 0). Constant during an active pin.
    deltaY: number // change in y since the previous event
    scroll: number // native scroll position being chased (≥ 0)
    progress: number // 0..1 over the whole scroll, pins included
    limit: number // maximum scroll
}
```

### 4.6 Behaviours worth knowing

- Starts at the browser's current scroll position (restored scroll after reload doesn't animate).
- Never shows anything beyond the ends. If the content shrinks (or the viewport grows) the position snaps to the new end.
- Height is re-measured on resize and when the wrapper changes size. If content grows without the wrapper's box changing (rare) call `refresh()`.
- Nested overflow: the wrapper is a normal element; inner `overflow: auto` boxes keep scrolling natively on their own.

### 4.7 Hooks

```js
const scroll = new NativeScroll(content, {
    onInit: (scroll) => sticky.update(scroll.y),
    onScroll: ({ y }) => sticky.update(y),
    onScrollStart: () => document.body.classList.add('is-scrolling'),
    onScrollEnd: () => document.body.classList.remove('is-scrolling'),
    onRefresh: (scroll) => console.log(scroll.limit),
    onDestroy: () => sticky.destroy()
})
```

| Hook            | Receives            | When                                                                                                               |
| --------------- | ------------------- | ------------------------------------------------------------------------------------------------------------------ |
| `onInit`        | instance            | Once, at the end of the constructor. Use the argument: your variable is not assigned yet.                          |
| `onScroll`      | `NativeScrollEvent` | Same as subscribing with `on()` right after construction. No event is emitted for the initial position.            |
| `onScrollStart` | instance            | The content starts moving towards the scroll position.                                                             |
| `onScrollEnd`   | instance            | The content reaches it and stops. An `immediate` jump made while at rest moves nothing over time, so no start/end. |
| `onRefresh`     | instance            | After every `refresh()`: resizes, `pin()` and its remover, manual calls. Not for the initial measure.              |
| `onDestroy`     | instance            | Once, after `destroy()` restored the page. `onScrollEnd` is not called if it was still moving.                     |

## 5. VirtualScroll (input events, you move the content)

### 5.1 Basic usage

```css
html,
body {
    margin: 0;
    height: 100%;
    overflow: hidden;
} /* mandatory: no native scrolling */
```

```js
import VirtualScroll from 'virtual-scroll'

const scroller = new VirtualScroll({ preventTouch: true }) // preventTouch: stop native touch scrolling
const off = scroller.on((e) => {
    // e.deltaY is negative when scrolling down
    content.style.transform = `translate3d(0, ${e.y}px, 0)` // ← NO limits: see §5.3
})
scroller.destroy() // always on SPA route changes / component unmount
```

DOM listeners are attached with the first `on()` and removed with the last `off()` (or `destroy()`).

### 5.2 Options (`VirtualScrollOptions`)

| Option                            | Default                                         | Description                                                                                                                                                           |
| --------------------------------- | ----------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `el`                              | `window`                                        | Element receiving wheel/touch events. Keyboard is global unless `keyboardTarget` is set.                                                                              |
| `mouseMultiplier`                 | `1`                                             | Wheel delta multiplier.                                                                                                                                               |
| `touchMultiplier`                 | `2`                                             | Touch delta multiplier.                                                                                                                                               |
| `lineHeight`                      | `15`                                            | Pixels per line for wheel events with `deltaMode: 1` (mouse wheels in Firefox). `deltaMode: 2` (pages) uses `innerHeight`.                                            |
| `ignoreCtrlWheel`                 | `true`                                          | Ignore `ctrl + wheel` (trackpad pinch-zoom).                                                                                                                          |
| `useKeyboard`                     | `true`                                          | Arrow keys, Space / Shift+Space, PageUp/PageDown.                                                                                                                     |
| `keyStep`                         | `120`                                           | Pixels per arrow press.                                                                                                                                               |
| `pageOffset`                      | `40`                                            | Subtracted from `innerHeight` for Space/PageUp/PageDown (one "page").                                                                                                 |
| `useExtendedKeys`                 | `true`                                          | React to PageUp/PageDown.                                                                                                                                             |
| `keyboardTarget`                  | `document`                                      | Where `keydown` is listened. An element needs `tabindex` to receive keys.                                                                                             |
| `ignoreKeyboardTargets`           | `input, textarea, select, [contenteditable]`    | CSS selector of targets whose keys are ignored. Also ignored: events with ctrl/alt/meta or `defaultPrevented`.                                                        |
| `useTouch`                        | `true`                                          | Listen to touch events (tracked by touch `identifier`, `touchend`/`touchcancel` end the gesture; one finger only).                                                    |
| `preventTouch`                    | `false`                                         | `preventDefault()` on touchmove. Makes the touch listeners non-passive unless `passive` is set.                                                                       |
| `shouldPreventTouch`              | skips targets with class `vs-touchmove-allowed` | `(event: TouchEvent) => boolean`. Use it to let inner scrollers scroll natively.                                                                                      |
| `passive`                         | `undefined` (`false` with `preventTouch`)       | Passive flag for wheel/touch listeners.                                                                                                                               |
| `smooth`                          | `false`                                         | `true` ⇒ `0.1`; a number in `[0, 1]` = share of the remaining distance released per 60 Hz frame (lower = smoother). `0`/`false` off. Out-of-range throws `TypeError`. |
| `smoothTouch`                     | `false`                                         | Also smooth touch (normally touch should follow the finger).                                                                                                          |
| `signal`                          | —                                               | `AbortSignal`; aborting calls `destroy()`.                                                                                                                            |
| `onInit`, `onScroll`, `onDestroy` | —                                               | Lifecycle hooks, see §5.8.                                                                                                                                            |

Non-finite numeric options throw `TypeError`. The options object is never mutated.

### 5.3 Limits and resizing (you must do this)

`VirtualScroll` knows nothing about your content, so **clamp yourself**, and **re-clamp on resize** (limits change when the window or content changes). Stay anchored to the end if the user was there:

```js
const max = () => Math.max(0, content.offsetHeight - innerHeight)
let y = 0
let atEnd = false

function render() {
    const limit = max()
    y = atEnd ? -limit : Math.max(-limit, Math.min(0, y))
    atEnd = limit > 0 && y === -limit
    content.style.transform = `translate3d(0, ${y}px, 0)`
}

scroller.on((e) => {
    y += e.deltaY
    atEnd = false
    render()
})
addEventListener('resize', render)
```

(Same-offset-from-top when the window shrinks; anchored to the end if it was at the end; never out of bounds.)

### 5.4 Event (`VirtualScrollEvent`)

```ts
{
    x: number
    y: number // accumulated distance since creation/reset (negative = content moved up)
    deltaX: number
    deltaY: number // distance since the last event
    type: 'wheel' | 'touch' | 'key'
    target: EventTarget | null
    originalEvent: WheelEvent | TouchEvent | KeyboardEvent
}
```

`x`/`y` are the library's own accumulator and are **not clamped**. Many apps ignore them and accumulate `deltaY` themselves (as above).

### 5.5 Methods

| Method                     | Description                                                                                                              |
| -------------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| `on(cb, ctx?): () => void` | Subscribe; returns an unsubscribe function.                                                                              |
| `off(cb, ctx?)`            | Unsubscribe (removes DOM listeners when none are left).                                                                  |
| `reset(x = 0, y = 0)`      | Reset the accumulated `x`/`y` **and cancel any pending smooth movement**. Call it after you jump to a position yourself. |
| `destroy()`                | Remove all subscriptions and DOM listeners. Idempotent; the instance can be reused with `on()`.                          |

### 5.6 Smooth scrolling (`smooth`)

```js
new VirtualScroll({ smooth: 0.1 }) // true is the same as 0.1; 0 or false = off
```

Input distance is accumulated and released over the next animation frames (exponential ease-out, frame-rate independent). Consequences: events fire **once per animation frame** while moving; `deltaY` is the per-frame step; the sum of all steps equals the raw input; `type`/`originalEvent` belong to the latest input. `VirtualScroll`'s smooth does **not** look at `prefers-reduced-motion` — if you care, pass `smooth: matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 0.1`.

### 5.7 Visible scrollbar (`VirtualScrollbar`)

```js
import { VirtualScrollbar } from 'virtual-scroll'

const scrollbar = new VirtualScrollbar({
    onScroll(value) {
        // user dragged the thumb / clicked the track
        y = value // ≤ 0, same convention
        atEnd = false
        scroller.reset() // drop pending smooth movement
        render()
    }
})

// inside render() and on resize:
scrollbar.update(y, limit) // limit = content height − viewport height
```

| Option           | Default         | Description                  |
| ---------------- | --------------- | ---------------------------- |
| `onScroll`       | **required**    | `(y: number) => void`        |
| `parent`         | `document.body` | Where the track is appended. |
| `minThumbHeight` | `32`            | Minimum thumb height (px).   |

`update(y, max)`, `destroy()`, and `element` (the track). Hidden when `max <= 0`; has `role="scrollbar"` and `aria-valuenow`. Style with `.vs-scrollbar` (track) and `.vs-scrollbar-thumb` (inline styles are defaults → override with `!important`). Touches on the bar do not reach a `VirtualScroll` listening on `window`. With pins, pass `limit` **including** `pins.extra`.

### 5.8 Hooks

```js
const scroller = new VirtualScroll({
    onInit: (scroller) => {},
    onScroll: (e) => {}, // same as on(): attaches the DOM listeners right away
    onDestroy: (scroller) => {}
})
```

`onDestroy` runs on `destroy()` (also through `signal`). `onInit` and `onScroll` are not restored if you reuse a destroyed instance with `on()`. With an already aborted `signal` no hook runs.

## 6. Pinning: freeze the scroll for a distance

Use case: halfway down the page a wide section must slide sideways; the page should stop when the section reaches the top, stay still while it slides, then continue. Total scroll height grows by the slide distance. virtual-scroll handles the _stopping and the extra distance_; **you** do the sliding in `onUpdate`.

### 6.1 With NativeScroll

```js
const row = section.querySelector('.row') // wider than the viewport
const travel = () => Math.max(0, row.offsetWidth - innerWidth)

const removePin = scroll.pin(section, {
    distance: travel, // number or function; function is re-evaluated on resize/refresh
    offset: 0, // px from the top of the viewport where it pins (default 0)
    onUpdate: (p) => {
        row.style.transform = `translate3d(${-p * travel()}px, 0, 0)`
    }
})
```

- `onUpdate(progress)` gets `0..1` while the pin is running and always receives the final `0` / `1`, even if the scroll jumps over the whole pin. It is re-emitted after every `refresh()` so layouts stay in sync after a resize.
- Several pins are fine (any registration order); each adds its own distance. `removePin()` removes it.
- Example CSS for a horizontal section: `.hsection { height: 100vh; overflow: hidden }` `.row { display: flex; width: max-content }`.
- The pinned element must not be `position: sticky` itself, and its height must not depend on the scroll.

### 6.2 With VirtualScroll (manual)

```js
import { ScrollPins } from 'virtual-scroll'

const pins = new ScrollPins(content)
pins.add(section, { distance: travel, onUpdate: slide })

const max = () => Math.max(0, content.offsetHeight + pins.extra - innerHeight) // taller by `extra`

function render() {
    const limit = max()
    y = Math.max(-limit, Math.min(0, y)) // y = SCROLL position here
    const position = pins.map(-y) // content position (≥ 0)
    content.style.transform = `translate3d(0, ${-position}px, 0)`
    sticky?.update(-position) // sticky works on the content position
    scrollbar?.update(y, limit)
}
addEventListener('resize', () => {
    pins.refresh()
    render()
})
```

`ScrollPins` API: `add(el, { distance, offset?, onUpdate? }) → remove`, `remove(el)`, `refresh()` (call after layout changes and **before** reading `extra`), `extra`, `length`, `map(scroll) → contentPosition`, `toScroll(contentPosition) → scroll` (inverse, for "scroll to element"), `destroy()`.

Formula: `content = scroll − Σ clamp(scroll − pinScrollStart, 0, distance)`; pins are sorted by their position and each `pinScrollStart` is shifted by the distances of the earlier pins.

## 7. Sticky elements (`VirtualSticky`)

Native `position: sticky` stops working when the page is moved with `transform` (the document never scrolls, so sticky elements just travel with the content). `VirtualSticky` finds every `position: sticky` descendant of the container and shifts each one by what native sticky would do: honours `top` and `bottom` insets and stops at the end of its parent's content box. Vertical axis only.

```js
import { VirtualSticky } from 'virtual-scroll'

const sticky = new VirtualSticky(content) // or { selector: '.pinned', viewport: someElement }

// call it with the CONTENT position (≤ 0), the same value you translate the container by
scroll.on(({ y }) => sticky.update(y)) // NativeScroll
sticky.update(scroll.y) // initial state
```

- Keep `position: sticky; top: …` in your CSS as usual. The shift is applied with the CSS `translate` property, so an element's own `transform` is untouched. `will-change: transform` is added to them.
- `refresh()` re-detects and re-measures; it runs by itself on window resize and when the container resizes. Call it manually after adding/removing sticky elements or changing their styles.
- `elements` lists the detected elements. `destroy()` removes shifts and observers; later calls do nothing (§2.4).
- Options: `selector` (only these, they must still be sticky), `viewport` (element acting as the viewport; default window).

### Holding a sticky element for a fixed distance

By default a sticky element is released when its parent ends (native behaviour). To force it to stay stuck for exactly N px, give it a **hold**:

```js
const off = sticky.hold(title, 800) // number, or () => number (re-read on every refresh)
off() // back to normal sticky
```

```html
<h2 class="title" data-sticky-hold="800">…</h2>
```

Once the element reaches its sticky position it stays there while the content moves 800 px, ignoring its parent's end, and then travels with the content again. Elements without a hold behave exactly as before. The distance uses the same unit as `update(y)` (content position). If you also want the rest of the page to stand still meanwhile, combine it with a pin of the same distance.

## 8. Framework recipes

### React (client only, safe in StrictMode)

```tsx
import { useEffect, useRef } from 'react'
import { NativeScroll, VirtualSticky } from 'virtual-scroll'

export function Page({ children }: { children: React.ReactNode }) {
    const ref = useRef<HTMLDivElement>(null)

    useEffect(() => {
        const content = ref.current!
        const scroll = new NativeScroll(content, { lerp: 0.1 })
        const sticky = new VirtualSticky(content)
        const off = scroll.on(({ y }) => sticky.update(y))
        return () => {
            off()
            sticky.destroy()
            scroll.destroy() // restores the wrapper's styles; double mount is harmless
        }
    }, [])

    return (
        <div ref={ref} style={{ boxSizing: 'border-box' }}>
            {children}
        </div>
    )
}
```

Vue: create in `onMounted`, destroy in `onBeforeUnmount`. Svelte: `onMount(() => { …; return () => destroy })`. Next.js/Nuxt: component must be client-only (`'use client'`, `<ClientOnly>`).

### Accessibility helpers for NativeScroll

Fixed content cannot be scrolled into view by the browser, so Tab focus and anchors need help:

```js
// keyboard focus: bring the focused element into view
content.addEventListener('focusin', (e) => {
    const r = e.target.getBoundingClientRect()
    if (r.top < 0 || r.bottom > innerHeight) {
        scroll.scrollToElement(e.target, {
            offset: (innerHeight - r.height) / 2
        })
    }
})

// #hash links
document.addEventListener('click', (e) => {
    const a = e.target.closest('a[href^="#"]')
    const target = a && document.getElementById(a.hash.slice(1))
    if (target) {
        e.preventDefault()
        scroll.scrollToElement(target)
    }
})
```

## 9. Known limitations

- **`NativeScroll` and fixed content:** browser **find-in-page**, **`#hash` navigation** and **focus by Tab** do not scroll by themselves (the content is `position: fixed`). Use `scrollToElement()` (recipes above). Keyboard scrolling, the scrollbar, touch momentum and text selection work natively.
- `NativeScroll` supports the **window** scroll only (no custom scroll container).
- `VirtualScroll`: no touch inertia; one finger only; no Home/End keys.
- `VirtualSticky`: vertical only; sticky parents are assumed to be the direct parent element; nested sticky elements are not handled.
- Pins: vertical scroll only; the pinned element must not itself be sticky.
- Do not run `NativeScroll` and `VirtualScroll` on the same content.

## 10. Troubleshooting

| Symptom                                                               | Likely cause / fix                                                                                                                                                 |
| --------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `VirtualScroll`: page scrolls natively **and** with the transform     | Missing `overflow: hidden` on `html`/`body`.                                                                                                                       |
| `VirtualScroll`: layer scrolls past its end (shows blank space)       | You must clamp `y` yourself (§5.3), and again on `resize`.                                                                                                         |
| `VirtualScroll`: after resizing the window the layer is out of place  | Re-clamp in a `resize` listener (§5.3).                                                                                                                            |
| `VirtualScroll` on touch: page still scrolls natively                 | Use `preventTouch: true` (listeners become non-passive), and `overflow: hidden`.                                                                                   |
| `NativeScroll`: nothing scrolls / no scrollbar                        | Content height is 0 (images not loaded, absolute children) → give the wrapper real height or call `scroll.refresh()` later; or `html/body` has `overflow: hidden`. |
| `NativeScroll`: page jumps or seems double-eased                      | `scroll-behavior: smooth` in CSS; remove it.                                                                                                                       |
| `NativeScroll`: fixed header/modal moves with the content             | It is inside the wrapper. Move it outside.                                                                                                                         |
| `NativeScroll`: content wider than the viewport / horizontal overflow | Wrapper has padding without `box-sizing: border-box` (it gets `width: 100%`).                                                                                      |
| `position: sticky` elements don't stick                               | Use `VirtualSticky` and call `update(y)` with the content position on every move.                                                                                  |
| Pinned section: row jumps after resize                                | Use a function for `distance` and compute the same distance in `onUpdate`.                                                                                         |
| `TypeError: option "…" must be …`                                     | Invalid numeric option (`NaN`, out of range `smooth`/`lerp`).                                                                                                      |
| Error on server (`window is not defined`)                             | Created `NativeScroll`/`VirtualSticky`/`VirtualScrollbar` during SSR → create in a client-only hook.                                                               |
| Smooth feels too slow/fast                                            | `lerp` / `smooth`: 0.05 very smooth, 0.1 default, 0.2–0.3 snappy, `1` none.                                                                                        |

## 11. Complete example: native scrollbar + sticky + pinned horizontal section

```html
<style>
    body {
        margin: 0;
    }
    #content {
        box-sizing: border-box;
        padding: 96px 8vw;
    }
    .section h2 {
        position: sticky;
        top: 16px;
    }
    .hsection {
        height: 100vh;
        overflow: hidden;
        display: flex;
        align-items: center;
        margin: 0 -8vw;
    }
    .row {
        display: flex;
        gap: 24px;
        width: max-content;
        padding: 0 8vw;
    }
    .row .card {
        flex: 0 0 60vw;
        height: 60vh;
    }
</style>

<div id="content">
    <div class="section">
        <h2>Intro</h2>
        …
    </div>
    <div class="hsection">
        <div class="row">
            <div class="card"></div>
            …
        </div>
    </div>
    <div class="section">
        <h2>After</h2>
        …
    </div>
</div>

<script type="module">
    import { NativeScroll, VirtualSticky } from 'virtual-scroll'

    const content = document.getElementById('content')
    const section = content.querySelector('.hsection')
    const row = section.querySelector('.row')

    const scroll = new NativeScroll(content, { lerp: 0.1 })

    const travel = () => Math.max(0, row.offsetWidth - innerWidth)
    scroll.pin(section, {
        distance: travel,
        onUpdate: (p) =>
            (row.style.transform = `translate3d(${-p * travel()}px, 0, 0)`)
    })

    const sticky = new VirtualSticky(content)
    scroll.on(({ y }) => sticky.update(y))
    sticky.update(scroll.y)
</script>
```

Runnable versions of this and of the `VirtualScroll` + `VirtualScrollbar` flavour: `docs/demo/native.html` and `docs/demo/index.html` (they load `../../dist/virtual-scroll.umd.js`; run `npm run build` first when working in the repository).

## 12. Quick reference

```
NativeScroll(content, { lerp, respectReducedMotion, fixContent,
                        onInit, onScroll, onScrollStart, onScrollEnd, onRefresh, onDestroy })
  .on(cb) .off(cb) .y .limit .lerp .pins
  .scrollTo(y, {immediate}) .scrollToElement(el, {offset, immediate})
  .pin(el, {distance, offset, onUpdate}) .refresh() .destroy()

VirtualScroll(options)            // see §5.2; hooks: onInit, onScroll, onDestroy
  .on(cb, ctx) .off(cb, ctx) .reset(x, y) .destroy()

ScrollPins(container)
  .add(el, {distance, offset, onUpdate}) .remove(el) .refresh()
  .extra .length .map(scroll) .toScroll(content) .destroy()

VirtualSticky(container, {selector, viewport})
  .hold(el, distance | () => distance) -> off   // or data-sticky-hold="px"
  .update(y) .refresh() .elements .destroy()

VirtualScrollbar({onScroll, parent, minThumbHeight})
  .update(y, max) .element .destroy()
```

Migrating from 2.x: see `docs/migracion-v3.md`.
