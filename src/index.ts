import { getSupport, type Support } from './support'
import type {
    VirtualScrollCallback,
    VirtualScrollEvent,
    VirtualScrollOptions
} from './types'

export { ScrollPins } from './pins'
export type { PinOptions } from './pins'
export { NativeScroll } from './native'
export type {
    NativeScrollCallback,
    NativeScrollEvent,
    NativeScrollHook,
    NativeScrollOptions
} from './native'
export { VirtualScrollbar } from './scrollbar'
export type { VirtualScrollbarOptions } from './scrollbar'
export { VirtualSticky } from './sticky'
export type { VirtualStickyOptions, StickyHold } from './sticky'
export type { VirtualScrollCallback, VirtualScrollEvent, VirtualScrollOptions }

const DEFAULTS = {
    mouseMultiplier: 1,
    touchMultiplier: 2,
    keyStep: 120,
    preventTouch: false,
    useKeyboard: true,
    useTouch: true,
    lineHeight: 15,
    ignoreCtrlWheel: true,
    pageOffset: 40,
    useExtendedKeys: true,
    smoothTouch: false,
    ignoreKeyboardTargets:
        'input, textarea, select, [contenteditable=""], [contenteditable="true"]'
}

/** Factor used when `smooth: true`. */
const DEFAULT_SMOOTH = 0.1
const FRAME_MS = 1000 / 60
const EPSILON = 0.1

const NUMERIC = [
    'mouseMultiplier',
    'touchMultiplier',
    'keyStep',
    'lineHeight',
    'pageOffset'
] as const

type Resolved = typeof DEFAULTS & VirtualScrollOptions

const defaultShouldPreventTouch = (e: TouchEvent) => {
    const target = e.target as Element | null
    return !target?.classList?.contains('vs-touchmove-allowed')
}
type Listener = { cb: VirtualScrollCallback<any>; ctx?: unknown }
type DomListener = [
    EventTarget,
    string,
    EventListener,
    AddEventListenerOptions | undefined
]
type TouchLike = { identifier?: number; clientX: number; clientY: number }

const hasDOM = typeof window !== 'undefined'
let support: Support | undefined

export class VirtualScroll {
    #options: Resolved
    #el: EventTarget | null
    #support: Support
    #listeners: Listener[] = []
    #domListeners: DomListener[] = []
    #bound = false
    #x = 0
    #y = 0
    #deltaX = 0
    #deltaY = 0
    #touchStart: { x: number; y: number } = { x: 0, y: 0 }
    #touchId: number | null = null
    #listenerOptions: AddEventListenerOptions | undefined
    #destroyed = false
    #smooth = 0
    #remainingX = 0
    #remainingY = 0
    #frame: number | null = null
    #lastTime = 0
    #last: {
        e: VirtualScrollEvent['originalEvent']
        type: VirtualScrollEvent['type']
    } | null = null

    constructor(options?: VirtualScrollOptions) {
        const { el, signal, ...rest } = options || {}
        this.#el = el || (hasDOM ? window : null)
        this.#support = support ??= getSupport()
        this.#options = { ...DEFAULTS, ...rest }

        for (const key of NUMERIC) {
            if (!Number.isFinite(this.#options[key])) {
                throw new TypeError(
                    `VirtualScroll: option "${key}" must be a finite number`
                )
            }
        }

        const { smooth } = this.#options
        if (smooth === true) {
            this.#smooth = DEFAULT_SMOOTH
        } else if (typeof smooth === 'number') {
            if (!(smooth >= 0 && smooth <= 1)) {
                throw new TypeError(
                    'VirtualScroll: option "smooth" must be a boolean or a number between 0 and 1'
                )
            }
            this.#smooth = smooth
        }

        const { passive, preventTouch } = this.#options
        if (passive !== undefined) {
            this.#listenerOptions = { passive }
        } else if (preventTouch) {
            // touch listeners on window/document are passive by default in
            // modern browsers, which makes preventDefault() a no-op.
            this.#listenerOptions = { passive: false }
        }

        if (signal) {
            if (signal.aborted) {
                this.#el = null
                return
            }
            signal.addEventListener('abort', () => this.destroy(), {
                once: true
            })
        }

        const { onScroll, onInit } = this.#options
        if (onScroll) this.on(onScroll)
        onInit?.(this)
    }

    #notify(
        e: VirtualScrollEvent['originalEvent'],
        type: VirtualScrollEvent['type']
    ) {
        if (
            this.#smooth > 0 &&
            (type !== 'touch' || this.#options.smoothTouch)
        ) {
            // accumulate the distance and release it over the next frames
            this.#remainingX += this.#deltaX
            this.#remainingY += this.#deltaY
            this.#last = { e, type }
            if (this.#frame === null) {
                this.#lastTime = 0
                this.#frame = requestAnimationFrame(this.#tick)
            }
            return
        }

        this.#emit(this.#deltaX, this.#deltaY, e, type)
    }

    #emit(
        deltaX: number,
        deltaY: number,
        e: VirtualScrollEvent['originalEvent'],
        type: VirtualScrollEvent['type']
    ) {
        this.#x += deltaX
        this.#y += deltaY

        const event: VirtualScrollEvent = {
            x: this.#x,
            y: this.#y,
            deltaX,
            deltaY,
            type,
            target: e.target,
            originalEvent: e
        }

        // iterate over a copy: callbacks may call off()/destroy()
        for (const listener of this.#listeners.slice()) {
            if (this.#listeners.includes(listener)) {
                listener.cb.call(listener.ctx, event)
            }
        }
    }

    #tick = (time: number) => {
        this.#frame = null
        const last = this.#last
        if (!last) return

        // frame-rate independent easing: same feel at 60, 120 or 144 Hz
        const dt = this.#lastTime
            ? Math.min(time - this.#lastTime, 100)
            : FRAME_MS
        this.#lastTime = time
        const k = 1 - Math.pow(1 - this.#smooth, dt / FRAME_MS)

        let dx = this.#remainingX * k
        let dy = this.#remainingY * k
        // release whatever is left once it is imperceptible
        if (Math.abs(this.#remainingX) < EPSILON) dx = this.#remainingX
        if (Math.abs(this.#remainingY) < EPSILON) dy = this.#remainingY
        this.#remainingX -= dx
        this.#remainingY -= dy

        const done = this.#remainingX === 0 && this.#remainingY === 0
        if (!done) this.#frame = requestAnimationFrame(this.#tick)
        else this.#last = null

        this.#emit(dx, dy, last.e, last.type)
    }

    #cancelSmooth() {
        if (this.#frame !== null) cancelAnimationFrame(this.#frame)
        this.#frame = null
        this.#remainingX = this.#remainingY = 0
        this.#last = null
    }

    #onWheel = (e: WheelEvent) => {
        const options = this.#options
        if (options.ignoreCtrlWheel && e.ctrlKey) return

        let unit = 1
        if (e.deltaMode === 1) unit = options.lineHeight
        else if (e.deltaMode === 2) unit = window.innerHeight
        const dx = -e.deltaX * unit
        const dy = -e.deltaY * unit

        this.#deltaX = dx * options.mouseMultiplier
        this.#deltaY = dy * options.mouseMultiplier

        this.#notify(e, 'wheel')
    }

    #onTouchStart = (e: TouchEvent) => {
        // ignore additional fingers while a gesture is active
        if (this.#touchId !== null) return
        const t: TouchLike | undefined = e.targetTouches[0]
        if (!t) return
        this.#touchId = t.identifier ?? 0
        this.#touchStart.x = t.clientX
        this.#touchStart.y = t.clientY
    }

    #onTouchMove = (e: TouchEvent) => {
        if (this.#touchId === null) return

        const options = this.#options
        const t = findTouch(e.targetTouches, this.#touchId)
        if (!t) return

        const shouldPrevent =
            options.shouldPreventTouch ?? defaultShouldPreventTouch
        if (options.preventTouch && shouldPrevent(e)) e.preventDefault()

        this.#deltaX =
            (t.clientX - this.#touchStart.x) * options.touchMultiplier
        this.#deltaY =
            (t.clientY - this.#touchStart.y) * options.touchMultiplier

        this.#touchStart.x = t.clientX
        this.#touchStart.y = t.clientY

        this.#notify(e, 'touch')
    }

    #onTouchEnd = (e: TouchEvent) => {
        if (this.#touchId === null) return
        if (findTouch(e.changedTouches, this.#touchId)) this.#touchId = null
    }

    #onKeyDown = (e: KeyboardEvent) => {
        if (e.defaultPrevented || e.ctrlKey || e.altKey || e.metaKey) return

        const options = this.#options
        const target = e.target as Element | null
        if (
            options.ignoreKeyboardTargets &&
            target?.closest?.(options.ignoreKeyboardTargets)
        ) {
            return
        }

        const page = window.innerHeight - options.pageOffset
        let deltaY: number

        switch (e.key) {
            case 'ArrowLeft':
            case 'ArrowUp':
                deltaY = options.keyStep
                break
            case 'ArrowRight':
            case 'ArrowDown':
                deltaY = -options.keyStep
                break
            case ' ':
            case 'Spacebar':
                deltaY = page * (e.shiftKey ? 1 : -1)
                break
            case 'PageUp':
                if (!options.useExtendedKeys) return
                deltaY = page
                break
            case 'PageDown':
                if (!options.useExtendedKeys) return
                deltaY = -page
                break
            default:
                return
        }

        this.#deltaX = 0
        this.#deltaY = deltaY
        this.#notify(e, 'key')
    }

    #bind() {
        if (this.#bound || !this.#el) return
        this.#bound = true

        const el = this.#el
        const opts = this.#listenerOptions
        const sup = this.#support
        const add = (
            target: EventTarget,
            type: string,
            fn: (e: any) => void,
            o?: AddEventListenerOptions
        ) => {
            target.addEventListener(type, fn, o)
            this.#domListeners.push([target, type, fn, o])
        }

        if (sup.hasWheelEvent) add(el, 'wheel', this.#onWheel, opts)

        if (sup.hasTouch && this.#options.useTouch) {
            add(el, 'touchstart', this.#onTouchStart, opts)
            add(el, 'touchmove', this.#onTouchMove, opts)
            add(el, 'touchend', this.#onTouchEnd)
            add(el, 'touchcancel', this.#onTouchEnd)
        }

        if (sup.hasKeyDown && this.#options.useKeyboard) {
            add(
                this.#options.keyboardTarget || document,
                'keydown',
                this.#onKeyDown
            )
        }
    }

    #unbind() {
        if (!this.#bound) return
        this.#bound = false

        for (const [target, type, fn, o] of this.#domListeners) {
            target.removeEventListener(type, fn, o)
        }
        this.#domListeners = []
        this.#touchId = null
        this.#cancelSmooth()
    }

    /** Subscribe to scroll events. Returns a function that unsubscribes. */
    on<C = unknown>(cb: VirtualScrollCallback<C>, ctx?: C): () => void {
        this.#destroyed = false
        this.#listeners.push({ cb, ctx })
        this.#bind()
        return () => this.off(cb, ctx)
    }

    /** Remove a subscription. DOM listeners are removed with the last one. */
    off<C = unknown>(cb: VirtualScrollCallback<C>, ctx?: C): void {
        this.#listeners = this.#listeners.filter(
            (l) => l.cb !== cb || (ctx !== undefined && l.ctx !== ctx)
        )
        if (this.#listeners.length === 0) this.#unbind()
    }

    /** Reset the accumulated `x`/`y` values. */
    reset(x = 0, y = 0): void {
        this.#cancelSmooth()
        this.#x = x
        this.#y = y
    }

    /** Remove every subscription and DOM listener. */
    destroy(): void {
        const first = !this.#destroyed
        this.#destroyed = true
        this.#listeners = []
        this.#unbind()
        if (first) this.#options.onDestroy?.(this)
    }
}

function findTouch(list: TouchList | undefined, id: number): Touch | undefined {
    if (!list) return undefined
    for (let i = 0; i < list.length; i++) {
        if ((list[i].identifier ?? 0) === id) return list[i]
    }
    return undefined
}

export default VirtualScroll
