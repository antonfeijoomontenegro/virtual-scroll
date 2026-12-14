import { ScrollPins, type PinOptions } from './pins'

export interface NativeScrollOptions {
    /**
     * Share of the remaining distance covered each 60 Hz frame, in `(0, 1]`.
     * Lower is smoother and slower; `1` follows the native scroll with no
     * easing. Frame-rate independent. Default 0.1.
     */
    lerp?: number
    /** Use `lerp: 1` when the user prefers reduced motion. Default true. */
    respectReducedMotion?: boolean
    /**
     * Style the content as `position: fixed; top: 0; left: 0; width: 100%`.
     * Turn it off if your CSS already pins the content. Default true.
     */
    fixContent?: boolean
    /** Called once, at the end of the constructor. */
    onInit?: NativeScrollHook
    /** Same as subscribing with `on()` right after construction. */
    onScroll?: NativeScrollCallback
    /** Called when the content starts moving towards the scroll position. */
    onScrollStart?: NativeScrollHook
    /** Called when the content reaches the scroll position and stops. */
    onScrollEnd?: NativeScrollHook
    /** Called after every `refresh()`: resizes, pins added or removed... */
    onRefresh?: NativeScrollHook
    /** Called once by `destroy()`, after the cleanup. */
    onDestroy?: NativeScrollHook
}

export type NativeScrollHook = (scroll: NativeScroll) => void

export interface NativeScrollEvent {
    /**
     * Current (eased) position of the content layer, zero or negative. While a
     * pin is active it stays constant even though `scroll` keeps growing.
     */
    y: number
    /** Distance moved since the previous event. */
    deltaY: number
    /** Where the native scroll is (the position being eased towards). */
    scroll: number
    /** Eased progress of the whole scroll, from 0 to 1 (pins included). */
    progress: number
    /** Maximum scroll distance (content height plus pin distances minus viewport height). */
    limit: number
}

export type NativeScrollCallback = (event: NativeScrollEvent) => void

const FRAME_MS = 1000 / 60
const EPSILON = 0.1
/** Added to `<html>` while a `NativeScroll` is running, as a CSS hook. */
const LOADED_CLASS = 'scroll-loaded'
const FIXED_STYLES = ['position', 'top', 'left', 'width', 'willChange'] as const

/**
 * Smooth scrolling that keeps the browser's native scrollbar, keyboard,
 * find-in-page and anchors. The page scrolls natively (through an invisible
 * spacer as tall as your content) while the content, pinned with
 * `position: fixed`, chases the native position with a lerp.
 *
 * ```js
 * const scroll = new NativeScroll(content, { lerp: 0.1 })
 * scroll.on(({ y }) => sticky.update(y)) // optional: see VirtualSticky
 * ```
 *
 * While it runs, `<html>` has the `scroll-loaded` class.
 *
 * It works with the window scroll. Pair it with `VirtualSticky` for sticky
 * elements: call `sticky.update(e.y)` in the callback.
 */
export class NativeScroll {
    #content: HTMLElement
    #pins: ScrollPins
    #lerp: number
    #spacer: HTMLElement
    #saved: Partial<Record<(typeof FIXED_STYLES)[number], string>> = {}
    #fixed: boolean
    #listeners: NativeScrollCallback[] = []
    #observer: ResizeObserver | null = null
    #limit = 0
    #target = 0
    #current = 0
    /** Content position (how far the layer is moved up). */
    #position = 0
    #lastTime = 0
    #frame: number | null = null
    #destroyed = false
    #moving = false
    #hooks: NativeScrollOptions

    constructor(content: HTMLElement, options: NativeScrollOptions = {}) {
        const {
            lerp = 0.1,
            respectReducedMotion = true,
            fixContent = true
        } = options
        if (!(lerp > 0 && lerp <= 1)) {
            throw new TypeError(
                'NativeScroll: option "lerp" must be a number in (0, 1]'
            )
        }

        const reduce =
            respectReducedMotion &&
            typeof matchMedia === 'function' &&
            matchMedia('(prefers-reduced-motion: reduce)').matches
        this.#lerp = reduce ? 1 : lerp
        this.#content = content
        this.#pins = new ScrollPins(content)
        this.#fixed = fixContent
        this.#hooks = options

        if (fixContent) {
            for (const key of FIXED_STYLES)
                this.#saved[key] = content.style[key]
            Object.assign(content.style, {
                position: 'fixed',
                top: '0',
                left: '0',
                width: '100%',
                willChange: 'transform'
            })
        }

        // invisible element that gives the document its scrollable height
        const spacer = document.createElement('div')
        spacer.setAttribute('aria-hidden', 'true')
        spacer.style.cssText =
            'position:absolute;top:0;left:0;width:1px;height:0;pointer-events:none;visibility:hidden;'
        document.body.append(spacer)
        this.#spacer = spacer

        this.#measure()
        // start where the browser is (e.g. restored scroll after a reload)
        this.#target = this.#current = this.#clamp(this.#nativeScroll())
        this.#render()

        window.addEventListener('scroll', this.#onScroll, { passive: true })
        window.addEventListener('resize', this.#onResize)
        if (typeof ResizeObserver !== 'undefined') {
            this.#observer = new ResizeObserver(this.#onResize)
            this.#observer.observe(content)
        }

        document.documentElement.classList.add(LOADED_CLASS)

        if (options.onScroll) this.on(options.onScroll)
        options.onInit?.(this)
    }

    /** Easing factor, in `(0, 1]`. Can be changed at any time. */
    get lerp(): number {
        return this.#lerp
    }

    set lerp(value: number) {
        if (!(value > 0 && value <= 1)) {
            throw new TypeError(
                'NativeScroll: "lerp" must be a number in (0, 1]'
            )
        }
        this.#lerp = value
    }

    /**
     * The pins of this scroller. Prefer `pin()`; use this for `remove`,
     * `extra` or `refresh`.
     */
    get pins(): ScrollPins {
        return this.#pins
    }

    /**
     * Freeze the content for `distance` px of scroll once `element` reaches the
     * top, and grow the scrollable height by that distance. See `ScrollPins`.
     * Returns a function that removes the pin.
     */
    pin(element: HTMLElement, options: PinOptions): () => void {
        if (this.#destroyed) return () => {}
        const remove = this.#pins.add(element, options)
        this.refresh()
        return () => {
            remove()
            this.refresh()
        }
    }

    /** Current position of the content layer (zero or negative). */
    get y(): number {
        return -this.#position || 0
    }

    /** Maximum scroll distance. */
    get limit(): number {
        return this.#limit
    }

    /** Subscribe to position updates. Returns a function that unsubscribes. */
    on(cb: NativeScrollCallback): () => void {
        this.#listeners.push(cb)
        return () => this.off(cb)
    }

    off(cb: NativeScrollCallback): void {
        this.#listeners = this.#listeners.filter((l) => l !== cb)
    }

    /**
     * Scroll to a position (positive, from the top). The native scrollbar moves
     * right away and the content eases to it, unless `immediate` is set.
     */
    scrollTo(y: number, { immediate = false } = {}): void {
        if (this.#destroyed) return
        const target = this.#clamp(y)
        window.scrollTo(0, target)
        this.#target = target
        if (immediate) {
            this.#stop()
            this.#current = target
            this.#emit(this.#render())
            this.#settle()
        } else {
            this.#start()
        }
    }

    /**
     * Scroll so that `element` sits `offset` px below the top of the viewport.
     * Takes the pins into account. Native `#hash` links, find-in-page and
     * keyboard focus cannot scroll fixed content, so use this for them.
     */
    scrollToElement(
        element: HTMLElement,
        { offset = 0, immediate = false } = {}
    ): void {
        // both rects include the same transform, so the difference is the layout offset
        const top =
            element.getBoundingClientRect().top -
            this.#content.getBoundingClientRect().top
        this.scrollTo(this.#pins.toScroll(Math.max(0, top - offset)), {
            immediate
        })
    }

    /**
     * Re-measure the content. Called automatically on resize. Does nothing
     * after `destroy()`, so late loading callbacks can call it safely.
     */
    refresh(): void {
        if (this.#destroyed) return
        this.#measure()
        this.#target = this.#clamp(this.#nativeScroll())
        // content that shrank: never show anything beyond the new end
        this.#current = this.#clamp(this.#current)
        this.#emit(this.#render())
        this.#start()
        if (!this.#destroyed) this.#hooks.onRefresh?.(this)
    }

    /**
     * Restore the content's styles, remove the spacer, the `scroll-loaded`
     * class and every listener.
     */
    destroy(): void {
        if (this.#destroyed) return
        this.#destroyed = true
        this.#stop()
        window.removeEventListener('scroll', this.#onScroll)
        window.removeEventListener('resize', this.#onResize)
        this.#observer?.disconnect()
        this.#observer = null
        this.#spacer.remove()
        document.documentElement.classList.remove(LOADED_CLASS)
        this.#content.style.transform = ''
        if (this.#fixed) {
            for (const key of FIXED_STYLES)
                this.#content.style[key] = this.#saved[key] ?? ''
        }
        this.#listeners = []
        this.#hooks.onDestroy?.(this)
    }

    #nativeScroll() {
        return window.scrollY ?? window.pageYOffset ?? 0
    }

    #clamp(value: number) {
        return Math.min(this.#limit, Math.max(0, value))
    }

    #measure() {
        this.#pins.refresh()
        // the pins make the page taller: the content stops, the scroll goes on
        const height =
            this.#content.getBoundingClientRect().height + this.#pins.extra
        this.#spacer.style.height = `${height}px`
        this.#limit = Math.max(0, height - window.innerHeight)
    }

    #render() {
        this.#position = this.#pins.map(this.#current)
        const y = -this.#position || 0
        this.#content.style.transform = `translate3d(0, ${y}px, 0)`
        return y
    }

    #emit(y: number, deltaY = 0) {
        const event: NativeScrollEvent = {
            y,
            deltaY,
            scroll: this.#target,
            progress: this.#limit > 0 ? this.#current / this.#limit : 0,
            limit: this.#limit
        }
        for (const cb of this.#listeners.slice()) cb(event)
    }

    #onScroll = () => {
        this.#target = this.#clamp(this.#nativeScroll())
        this.#start()
    }

    #onResize = () => this.refresh()

    #start() {
        if (this.#frame !== null || this.#destroyed) return
        if (Math.abs(this.#target - this.#current) < 1e-6) return
        this.#lastTime = 0
        this.#frame = requestAnimationFrame(this.#tick)
        if (!this.#moving) {
            this.#moving = true
            this.#hooks.onScrollStart?.(this)
        }
    }

    /** Report the end of a movement, unless it goes on or was never started. */
    #settle() {
        if (!this.#moving || this.#frame !== null || this.#destroyed) return
        this.#moving = false
        this.#hooks.onScrollEnd?.(this)
    }

    #stop() {
        if (this.#frame !== null) cancelAnimationFrame(this.#frame)
        this.#frame = null
    }

    #tick = (time: number) => {
        this.#frame = null
        // frame-rate independent lerp: same feel at 60, 120 or 144 Hz
        const dt = this.#lastTime
            ? Math.min(time - this.#lastTime, 100)
            : FRAME_MS
        this.#lastTime = time
        const k = 1 - Math.pow(1 - this.#lerp, dt / FRAME_MS)

        const previousY = -this.#position
        const distance = this.#target - this.#current
        this.#current =
            Math.abs(distance) < EPSILON
                ? this.#target
                : this.#current + distance * k

        if (this.#current !== this.#target) {
            this.#frame = requestAnimationFrame(this.#tick)
        }
        const y = this.#render()
        this.#emit(y, y - previousY)
        this.#settle()
    }
}
