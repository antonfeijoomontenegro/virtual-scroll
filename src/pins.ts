export interface PinOptions {
    /**
     * Scroll distance (px) during which the content stays frozen once the
     * element reaches its pin position. A function is re-evaluated on every
     * `refresh()`, which suits sizes that depend on the layout, e.g.
     * `() => row.scrollWidth - innerWidth` for a horizontal section.
     */
    distance: number | (() => number)
    /** Distance from the top of the viewport at which the element pins. Default 0. */
    offset?: number
    /**
     * Called with the progress of the pin, from 0 to 1, whenever it changes.
     * It always receives the final 0 and 1 even if the scroll jumps over the
     * pin. Use it to move whatever you want while the content is frozen.
     */
    onUpdate?: (progress: number) => void
}

interface Pin {
    element: HTMLElement
    options: PinOptions
    /** Content position where the element reaches its pin position. */
    start: number
    distance: number
    /** Scroll position where the pin begins (start plus the earlier pins). */
    scrollStart: number
    progress: number | null
}

/**
 * Freezes the content for a stretch of scroll when elements reach the top.
 *
 * It works in two coordinate spaces: the *scroll* position (what the user
 * has scrolled, including the extra distance of the pins) and the *content*
 * position (how far the content layer is actually moved up). `map()` converts
 * the first into the second:
 *
 * ```
 * content = scroll - sum over pins of clamp(scroll - pinStart, 0, distance)
 * ```
 *
 * The total scrollable height grows by `extra`, the sum of all the distances.
 *
 * `NativeScroll` uses it through `scroll.pins`. With `VirtualScroll` do it
 * yourself:
 *
 * ```js
 * const pins = new ScrollPins(content)
 * pins.add(section, { distance: () => row.scrollWidth - innerWidth,
 *                     onUpdate: (p) => (row.style.transform = `translate3d(${-p * ...}px,0,0)`) })
 * const max = content.offsetHeight + pins.extra - innerHeight
 * // when rendering: content.style.transform = `translate3d(0, ${-pins.map(scroll)}px, 0)`
 * ```
 */
export class ScrollPins {
    #container: HTMLElement
    #pins: Pin[] = []
    #extra = 0

    constructor(container: HTMLElement) {
        this.#container = container
    }

    /** Total extra scroll distance added by every pin. */
    get extra(): number {
        return this.#extra
    }

    /** Number of registered pins. */
    get length(): number {
        return this.#pins.length
    }

    /** Pin an element. Returns a function that removes the pin. */
    add(element: HTMLElement, options: PinOptions): () => void {
        const pin: Pin = {
            element,
            options,
            start: 0,
            distance: 0,
            scrollStart: 0,
            progress: null
        }
        this.#pins.push(pin)
        this.refresh()
        return () => this.remove(element)
    }

    /** Remove the pins of an element. */
    remove(element: HTMLElement): void {
        this.#pins = this.#pins.filter((pin) => pin.element !== element)
        this.refresh()
    }

    /**
     * Measure the elements again. Call it after the layout changes (resize,
     * new content...) and before reading `extra`. `NativeScroll` does it for you.
     */
    refresh(): void {
        const container = this.#container.getBoundingClientRect()
        for (const pin of this.#pins) {
            const top = pin.element.getBoundingClientRect().top - container.top
            pin.start = Math.max(0, top - (pin.options.offset ?? 0))
            const { distance } = pin.options
            const value = typeof distance === 'function' ? distance() : distance
            pin.distance = Number.isFinite(value) ? Math.max(0, value) : 0
        }

        // the layout changed: let every `onUpdate` report its progress again
        for (const pin of this.#pins) pin.progress = null

        this.#pins.sort((a, b) => a.start - b.start)
        let extra = 0
        for (const pin of this.#pins) {
            pin.scrollStart = pin.start + extra
            extra += pin.distance
        }
        this.#extra = extra
    }

    /**
     * Convert a scroll position into the content position (how far the content
     * is moved up) and report the progress of every pin.
     */
    map(scroll: number): number {
        let frozen = 0
        for (const pin of this.#pins) {
            const inside = Math.min(
                pin.distance,
                Math.max(0, scroll - pin.scrollStart)
            )
            frozen += inside

            const progress = pin.distance > 0 ? inside / pin.distance : 0
            if (progress !== pin.progress) {
                pin.progress = progress
                pin.options.onUpdate?.(progress)
            }
        }
        return Math.max(0, scroll - frozen)
    }

    /**
     * Inverse of `map()`: the scroll position at which `content` (a position in
     * content space) sits at the top of the viewport. Use it to scroll to an
     * element when pins add extra distance.
     */
    toScroll(content: number): number {
        let extra = 0
        for (const pin of this.#pins)
            if (pin.start < content) extra += pin.distance
        return content + extra
    }

    /** Remove every pin. */
    destroy(): void {
        this.#pins = []
        this.#extra = 0
    }
}
