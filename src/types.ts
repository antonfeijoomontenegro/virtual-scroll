import type { VirtualScroll } from './index'

export interface VirtualScrollOptions {
    /** Target element for wheel/touch events. Defaults to `window`. */
    el?: HTMLElement | Window | Document
    /** Multiplier for wheel deltas. Default 1. */
    mouseMultiplier?: number
    /** Multiplier for touch deltas. Default 2. */
    touchMultiplier?: number
    /** Pixels per arrow-key press. Default 120. */
    keyStep?: number
    /** Call `preventDefault()` on touchmove. Default false. */
    preventTouch?: boolean
    /**
     * Decides whether a touchmove is prevented when `preventTouch` is on.
     * Defaults to "unless the target has the `vs-touchmove-allowed` class".
     */
    shouldPreventTouch?: (event: TouchEvent) => boolean
    /** Listen to the keyboard. Default true. */
    useKeyboard?: boolean
    /** Listen to touch events. Default true. */
    useTouch?: boolean
    /** Passive listener flag for wheel/touch. Defaults to `false` when `preventTouch` is on. */
    passive?: boolean
    /** Pixels per line for wheel events with `deltaMode` 1. Default 15. */
    lineHeight?: number
    /** Ignore ctrl+wheel (pinch-zoom). Default true. */
    ignoreCtrlWheel?: boolean
    /** Pixels subtracted from the window height for Space/PageUp/PageDown. Default 40. */
    pageOffset?: number
    /** Also react to PageUp/PageDown. Default true. */
    useExtendedKeys?: boolean
    /**
     * Smooth the wheel and keyboard input. `true` uses 0.1; a number between 0 and 1
     * is the share of the remaining distance released each 60 Hz frame
     * (lower = smoother and slower, `1` = no smoothing). Events are then emitted
     * once per animation frame. Default false.
     */
    smooth?: boolean | number
    /** Also smooth touch input (usually you want touch to follow the finger). Default false. */
    smoothTouch?: boolean
    /** Where to listen for `keydown`. Defaults to `document`. */
    keyboardTarget?: HTMLElement | Document | Window
    /** CSS selector of targets whose key presses are ignored. */
    ignoreKeyboardTargets?: string
    /** Destroys the instance when aborted. */
    signal?: AbortSignal
    /**
     * Called once, at the end of the constructor. Not called if `signal` is
     * already aborted.
     */
    onInit?: (scroll: VirtualScroll) => void
    /**
     * Same as subscribing with `on()` right after construction: the DOM
     * listeners are attached immediately.
     */
    onScroll?: VirtualScrollCallback<unknown>
    /** Called by `destroy()` (also through `signal`), after the cleanup. */
    onDestroy?: (scroll: VirtualScroll) => void
}

export interface VirtualScrollEvent {
    /** Total distance scrolled on the x axis. */
    x: number
    /** Total distance scrolled on the y axis. */
    y: number
    /** Distance since the last event on the x axis. */
    deltaX: number
    /** Distance since the last event on the y axis. */
    deltaY: number
    /** Which input produced the event. */
    type: 'wheel' | 'touch' | 'key'
    /** Target of the native event. */
    target: EventTarget | null
    /** The native event that triggered this one. */
    originalEvent: WheelEvent | TouchEvent | KeyboardEvent
}

export type VirtualScrollCallback<C = unknown> = (
    this: C,
    event: VirtualScrollEvent
) => void
