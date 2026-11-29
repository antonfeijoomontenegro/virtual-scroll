import { getSupport } from './support'

const DEFAULTS = {
    mouseMultiplier: 1,
    touchMultiplier: 2,
    firefoxMultiplier: 15,
    keyStep: 120,
    preventTouch: false,
    unpreventTouchClass: 'vs-touchmove-allowed',
    useKeyboard: true,
    useTouch: true,
    // 1.x additions
    normalizeWheel: false,
    lineHeight: 15,
    ignoreCtrlWheel: true,
    pageOffset: 40,
    useExtendedKeys: false,
    keyboardTarget: undefined,
    ignoreKeyboardTargets:
        'input, textarea, select, [contenteditable=""], [contenteditable="true"]'
}

const hasDOM = typeof window !== 'undefined'
let support

export default class VirtualScroll {
    #options
    #el
    #listeners = []
    #bound = false
    #x = 0
    #y = 0
    #deltaX = 0
    #deltaY = 0
    #touchStart = { x: null, y: null }
    #touchId = null

    constructor(options) {
        const { el, ...rest } = options || {}
        this.#el = el || (hasDOM ? window : null)

        if (!support) support = getSupport()

        this.#options = { ...DEFAULTS, ...rest }

        const { passive, preventTouch } = this.#options
        if (passive !== undefined) {
            this.listenerOptions = { passive }
        } else if (preventTouch) {
            // touch listeners on window/document are passive by default in
            // modern browsers, which makes preventDefault() a no-op.
            this.listenerOptions = { passive: false }
        }
    }

    _notify(e) {
        this.#x += this.#deltaX
        this.#y += this.#deltaY

        const event = {
            x: this.#x,
            y: this.#y,
            deltaX: this.#deltaX,
            deltaY: this.#deltaY,
            originalEvent: e
        }

        // iterate over a copy: callbacks may call off()/destroy()
        for (const { cb, ctx } of this.#listeners.slice()) {
            if (this.#listeners.some((l) => l.cb === cb)) cb.call(ctx, event)
        }
    }

    _onWheel = (e) => {
        const options = this.#options
        if (options.ignoreCtrlWheel && e.ctrlKey) return

        let dx, dy
        if (options.normalizeWheel) {
            let unit = 1
            if (e.deltaMode === 1) unit = options.lineHeight
            else if (e.deltaMode === 2) unit = window.innerHeight
            dx = -e.deltaX * unit
            dy = -e.deltaY * unit
        } else {
            // legacy behaviour
            dx = e.wheelDeltaX || e.deltaX * -1
            dy = e.wheelDeltaY || e.deltaY * -1
            if (isFirefox() && e.deltaMode === 1) {
                dx *= options.firefoxMultiplier
                dy *= options.firefoxMultiplier
            }
        }

        this.#deltaX = dx * options.mouseMultiplier
        this.#deltaY = dy * options.mouseMultiplier

        this._notify(e)
    }

    _onMouseWheel = (e) => {
        // fallback for browsers without the `wheel` event
        this.#deltaX = e.wheelDeltaX ? e.wheelDeltaX : 0
        this.#deltaY = e.wheelDeltaY ? e.wheelDeltaY : e.wheelDelta

        this._notify(e)
    }

    _onTouchStart = (e) => {
        // ignore additional fingers while a gesture is active
        if (this.#touchId !== null) return
        const t = e.targetTouches ? e.targetTouches[0] : e
        if (!t) return
        this.#touchId = t.identifier ?? 0
        this.#touchStart.x = t.clientX
        this.#touchStart.y = t.clientY
    }

    _onTouchMove = (e) => {
        if (this.#touchId === null) return

        const options = this.#options
        const t = findTouch(e.targetTouches, this.#touchId)
        if (!t) return

        if (
            options.preventTouch &&
            !(
                e.target.classList &&
                e.target.classList.contains(options.unpreventTouchClass)
            )
        ) {
            e.preventDefault()
        }

        this.#deltaX =
            (t.clientX - this.#touchStart.x) * options.touchMultiplier
        this.#deltaY =
            (t.clientY - this.#touchStart.y) * options.touchMultiplier

        this.#touchStart.x = t.clientX
        this.#touchStart.y = t.clientY

        this._notify(e)
    }

    _onTouchEnd = (e) => {
        if (this.#touchId === null) return
        if (findTouch(e.changedTouches, this.#touchId)) {
            this.#touchId = null
            this.#touchStart.x = this.#touchStart.y = null
        }
    }

    _onKeyDown = (e) => {
        if (e.defaultPrevented || e.ctrlKey || e.altKey || e.metaKey) return

        const options = this.#options
        const target = e.target
        if (
            options.ignoreKeyboardTargets &&
            target &&
            target.closest &&
            target.closest(options.ignoreKeyboardTargets)
        ) {
            return
        }

        const page = window.innerHeight - options.pageOffset
        let deltaY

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
        this._notify(e)
    }

    _bind() {
        if (this.#bound || !this.#el) return
        this.#bound = true

        const el = this.#el
        const opts = this.listenerOptions
        const add = (target, type, fn, o) => {
            target.addEventListener(type, fn, o)
            this.#domListeners.push([target, type, fn, o])
        }

        if (support.hasWheelEvent) {
            add(el, 'wheel', this._onWheel, opts)
        } else if (support.hasMouseWheelEvent) {
            add(el, 'mousewheel', this._onMouseWheel, opts)
        }

        if (support.hasTouch && this.#options.useTouch) {
            add(el, 'touchstart', this._onTouchStart, opts)
            add(el, 'touchmove', this._onTouchMove, opts)
            add(el, 'touchend', this._onTouchEnd)
            add(el, 'touchcancel', this._onTouchEnd)
        }

        if (support.hasKeyDown && this.#options.useKeyboard) {
            const kt = this.#options.keyboardTarget || document
            add(kt, 'keydown', this._onKeyDown)
        }
    }

    #domListeners = []

    _unbind() {
        if (!this.#bound) return
        this.#bound = false

        for (const [target, type, fn, o] of this.#domListeners) {
            target.removeEventListener(type, fn, o)
        }
        this.#domListeners = []
        this.#touchId = null
    }

    on(cb, ctx) {
        this.#listeners.push({ cb, ctx })
        this._bind()
        return () => this.off(cb, ctx)
    }

    off(cb, ctx) {
        this.#listeners = this.#listeners.filter(
            (l) => l.cb !== cb || (ctx !== undefined && l.ctx !== ctx)
        )
        if (this.#listeners.length === 0) this._unbind()
    }

    reset(x = 0, y = 0) {
        this.#x = x
        this.#y = y
    }

    destroy() {
        this.#listeners = []
        this._unbind()
    }
}

function findTouch(list, id) {
    if (!list) return undefined
    for (let i = 0; i < list.length; i++) {
        if ((list[i].identifier ?? 0) === id) return list[i]
    }
    return undefined
}

function isFirefox() {
    return (
        typeof navigator !== 'undefined' &&
        navigator.userAgent.indexOf('Firefox') > -1
    )
}
