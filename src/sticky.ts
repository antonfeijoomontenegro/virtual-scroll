export interface VirtualStickyOptions {
    /**
     * Only consider elements matching this selector (they must still be
     * `position: sticky`). By default every sticky descendant is detected.
     */
    selector?: string
    /**
     * The element acting as the viewport that sticky offsets are relative to.
     * Defaults to the window.
     */
    viewport?: HTMLElement
}

interface Item {
    el: HTMLElement
    /** `top` / `bottom` insets in px, `null` when `auto`. */
    top: number | null
    bottom: number | null
    height: number
    /** Offsets relative to the container (unscrolled, without the sticky shift). */
    offset: number
    parentTop: number
    parentBottom: number
    applied: number
}

const px = (value: string) => {
    const n = parseFloat(value)
    return Number.isFinite(n) ? n : null
}

/**
 * Makes `position: sticky` elements work when the page is moved with
 * transforms instead of native scrolling.
 *
 * Native sticky needs a real scroll offset; with a virtual scroll the offset is
 * always 0, so sticky elements just travel with their container. This helper
 * detects them and shifts each one by the amount native sticky would have.
 *
 * ```js
 * const sticky = new VirtualSticky(content)
 * scroller.on((e) => {
 *     content.style.transform = `translate3d(0, ${e.y}px, 0)`
 *     sticky.update(e.y)
 * })
 * ```
 *
 * Only the vertical axis is handled. The shift is applied with the CSS
 * `translate` property, so it does not overwrite an element's own `transform`.
 */
export class VirtualSticky {
    #container: HTMLElement
    #options: VirtualStickyOptions
    #items: Item[] = []
    #y = 0
    /** Container position in the viewport when y is 0. */
    #origin = 0
    #viewportTop = 0
    #viewportHeight = 0
    #observer: ResizeObserver | null = null
    #onResize = () => this.refresh()

    constructor(container: HTMLElement, options: VirtualStickyOptions = {}) {
        this.#container = container
        this.#options = options
        this.refresh()

        if (typeof ResizeObserver !== 'undefined') {
            this.#observer = new ResizeObserver(this.#onResize)
            this.#observer.observe(container)
        }
        window.addEventListener('resize', this.#onResize)
    }

    /** The sticky elements currently being handled. */
    get elements(): readonly HTMLElement[] {
        return this.#items.map((item) => item.el)
    }

    /**
     * Detect sticky elements again and re-measure everything. Called
     * automatically when the container or the window is resized; call it
     * yourself after adding/removing sticky elements or changing their styles.
     */
    refresh(): void {
        const container = this.#container
        const { selector, viewport } = this.#options

        // forget previous shifts so measurements start from the natural layout
        for (const item of this.#items) this.#apply(item, 0)

        const candidates = Array.from(
            container.querySelectorAll<HTMLElement>(selector || '*')
        )
        const containerRect = container.getBoundingClientRect()
        this.#origin = containerRect.top - this.#y

        if (viewport) {
            const rect = viewport.getBoundingClientRect()
            this.#viewportTop = rect.top
            this.#viewportHeight = rect.height
        } else {
            this.#viewportTop = 0
            this.#viewportHeight = window.innerHeight
        }

        this.#items = []
        for (const el of candidates) {
            const style = getComputedStyle(el)
            if (style.position !== 'sticky') continue

            const parent = el.parentElement
            if (!parent) continue

            const rect = el.getBoundingClientRect()
            const parentRect = parent.getBoundingClientRect()
            const parentStyle = getComputedStyle(parent)
            // sticky elements are constrained to their parent's content box
            const parentTop =
                parentRect.top -
                containerRect.top +
                (px(parentStyle.borderTopWidth) ?? 0) +
                (px(parentStyle.paddingTop) ?? 0)
            const parentBottom =
                parentRect.bottom -
                containerRect.top -
                (px(parentStyle.borderBottomWidth) ?? 0) -
                (px(parentStyle.paddingBottom) ?? 0)

            this.#items.push({
                el,
                top: px(style.top),
                bottom: px(style.bottom),
                height: rect.height,
                offset: rect.top - containerRect.top,
                parentTop,
                parentBottom,
                applied: 0
            })
            el.style.willChange = 'transform'
        }

        this.update(this.#y)
    }

    /**
     * Position the sticky elements for a scroll position. Pass the same `y` you
     * use to translate the container (zero or negative: content moves up).
     */
    update(y: number): void {
        this.#y = y
        const scroll = -y
        const origin = this.#origin
        const viewportTop = this.#viewportTop
        const viewportBottom = viewportTop + this.#viewportHeight

        for (const item of this.#items) {
            const naturalTop = origin + item.offset - scroll
            let top = naturalTop

            if (item.top !== null) top = Math.max(top, viewportTop + item.top)
            if (item.bottom !== null) {
                top = Math.min(top, viewportBottom - item.bottom - item.height)
            }

            // never leave the parent's content box
            top = Math.min(
                top,
                origin + item.parentBottom - scroll - item.height
            )
            top = Math.max(top, origin + item.parentTop - scroll)

            this.#apply(item, top - naturalTop)
        }
    }

    /** Remove every shift and stop observing. */
    destroy(): void {
        for (const item of this.#items) {
            this.#apply(item, 0)
            item.el.style.willChange = ''
        }
        this.#items = []
        this.#observer?.disconnect()
        this.#observer = null
        window.removeEventListener('resize', this.#onResize)
    }

    #apply(item: Item, shift: number) {
        const value = Math.round(shift * 100) / 100
        if (value === item.applied) return
        item.applied = value
        item.el.style.translate = value === 0 ? '' : `0 ${value}px`
    }
}
