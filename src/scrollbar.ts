export interface VirtualScrollbarOptions {
    /**
     * Called while the user drags the thumb or clicks the track, with the new
     * scroll position (`y`, zero or negative, same convention as the events).
     * Apply it like any other position and call `update()`.
     */
    onScroll: (y: number) => void
    /** Where the scrollbar is added. Defaults to `document.body`. */
    parent?: HTMLElement
    /** Minimum thumb height in px. Default 32. */
    minThumbHeight?: number
}

const TRACK_STYLE =
    'position:fixed;top:0;right:0;bottom:0;width:12px;z-index:2147483000;' +
    'touch-action:none;user-select:none;-webkit-user-select:none;'
const THUMB_STYLE =
    'position:absolute;top:0;left:2px;right:2px;border-radius:6px;' +
    'background:rgba(128,128,128,.6);will-change:transform;cursor:grab;'

/**
 * A visible, draggable scrollbar for a virtual scroller. It only draws the
 * position and reports where the user wants to go: you stay in charge of
 * moving the content.
 *
 * ```js
 * const bar = new VirtualScrollbar({ onScroll: (y) => { position = y; render() } })
 * // on every render, and on resize:
 * bar.update(y, contentHeight - innerHeight)
 * ```
 *
 * Style it through the `vs-scrollbar` (track) and `vs-scrollbar-thumb` classes,
 * (inline styles are defaults, so override them with `!important`).
 */
export class VirtualScrollbar {
    #options: VirtualScrollbarOptions
    #track: HTMLElement
    #thumb: HTMLElement
    #y = 0
    #max = 0
    #drag: { startPointer: number; startScroll: number } | null = null

    constructor(options: VirtualScrollbarOptions) {
        this.#options = options

        const track = document.createElement('div')
        track.className = 'vs-scrollbar'
        track.style.cssText = TRACK_STYLE
        track.setAttribute('role', 'scrollbar')
        track.setAttribute('aria-orientation', 'vertical')
        track.setAttribute('aria-valuemin', '0')
        track.setAttribute('aria-valuemax', '100')
        track.setAttribute('aria-valuenow', '0')

        const thumb = document.createElement('div')
        thumb.className = 'vs-scrollbar-thumb'
        thumb.style.cssText = THUMB_STYLE
        track.append(thumb)

        this.#track = track
        this.#thumb = thumb

        track.addEventListener('pointerdown', this.#onPointerDown)
        track.addEventListener('pointermove', this.#onPointerMove)
        track.addEventListener('pointerup', this.#onPointerUp)
        track.addEventListener('pointercancel', this.#onPointerUp)
        // keep touches on the bar away from a VirtualScroll listening on window
        track.addEventListener('touchstart', stop, { passive: true })
        track.addEventListener('touchmove', stop, { passive: true })

        ;(options.parent || document.body).append(track)
        this.update(0, 0)
    }

    /** The track element, e.g. to restyle it. */
    get element(): HTMLElement {
        return this.#track
    }

    /**
     * Redraw the thumb.
     * @param y current position (zero or negative)
     * @param max scrollable distance: content height minus viewport height
     */
    update(y: number, max: number): void {
        this.#y = y
        this.#max = Math.max(0, max)

        const scrollable = this.#max > 0
        this.#track.style.display = scrollable ? '' : 'none'
        if (!scrollable) return

        const { thumbHeight, travel } = this.#metrics()
        const progress = Math.min(1, Math.max(0, -y / this.#max))
        this.#thumb.style.height = `${thumbHeight}px`
        this.#thumb.style.transform = `translate3d(0, ${progress * travel}px, 0)`
        this.#track.setAttribute(
            'aria-valuenow',
            String(Math.round(progress * 100))
        )
    }

    /** Remove the scrollbar from the DOM. */
    destroy(): void {
        this.#track.remove()
        this.#drag = null
    }

    #metrics() {
        const trackHeight = this.#track.getBoundingClientRect().height
        const ratio = trackHeight / (trackHeight + this.#max)
        const min = this.#options.minThumbHeight ?? 32
        const thumbHeight = Math.min(
            trackHeight,
            Math.max(min, trackHeight * ratio)
        )
        return { trackHeight, thumbHeight, travel: trackHeight - thumbHeight }
    }

    /** Convert a scroll progress (0..1) into the `y` reported to the user. */
    #emit(progress: number) {
        const clamped = Math.min(1, Math.max(0, progress))
        // avoid -0
        this.#options.onScroll(clamped === 0 ? 0 : -clamped * this.#max)
    }

    #onPointerDown = (e: PointerEvent) => {
        if (e.button !== undefined && e.button !== 0) return
        if (this.#max <= 0) return

        const { travel } = this.#metrics()
        if (e.target === this.#thumb) {
            this.#drag = { startPointer: e.clientY, startScroll: -this.#y }
            this.#thumb.style.cursor = 'grabbing'
        } else {
            // click on the track: center the thumb on the pointer and keep dragging
            const rect = this.#track.getBoundingClientRect()
            const thumbHeight = this.#metrics().thumbHeight
            const progress =
                travel > 0
                    ? (e.clientY - rect.top - thumbHeight / 2) / travel
                    : 0
            this.#emit(progress)
            this.#drag = {
                startPointer: e.clientY,
                startScroll: Math.min(1, Math.max(0, progress)) * this.#max
            }
        }
        this.#track.setPointerCapture?.(e.pointerId)
        e.preventDefault()
    }

    #onPointerMove = (e: PointerEvent) => {
        const drag = this.#drag
        if (!drag) return
        const { travel } = this.#metrics()
        if (travel <= 0) return
        const scroll =
            drag.startScroll +
            ((e.clientY - drag.startPointer) / travel) * this.#max
        this.#emit(scroll / this.#max)
    }

    #onPointerUp = (e: PointerEvent) => {
        if (!this.#drag) return
        this.#drag = null
        this.#thumb.style.cursor = 'grab'
        this.#track.releasePointerCapture?.(e.pointerId)
    }
}

function stop(e: Event) {
    e.stopPropagation()
}
