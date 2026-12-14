import { describe, it, expect, afterEach, beforeEach, vi } from 'vitest'
import { NativeScroll } from '../src/index'

const VIEWPORT = 500
let content, native, queue, now, scrollY, contentHeight

const frame = (dt = 1000 / 60) => {
    now += dt
    const cbs = queue
    queue = []
    cbs.forEach(([, cb]) => cb(now))
}
const flush = (max = 2000) => {
    for (let i = 0; i < max && queue.length; i++) frame()
}
const nativeScrollTo = (y) => {
    scrollY = y
    window.dispatchEvent(new Event('scroll'))
}
const translateY = () =>
    parseFloat(content.style.transform.match(/(-?[\d.]+)px/)[1])

beforeEach(() => {
    let id = 0
    queue = []
    now = 0
    scrollY = 0
    contentHeight = 2000
    vi.stubGlobal('requestAnimationFrame', (cb) => (queue.push([++id, cb]), id))
    vi.stubGlobal('cancelAnimationFrame', (cid) => {
        queue = queue.filter(([i]) => i !== cid)
    })
    vi.stubGlobal('innerHeight', VIEWPORT)
    vi.stubGlobal('matchMedia', () => ({ matches: false }))
    Object.defineProperty(window, 'scrollY', {
        get: () => scrollY,
        configurable: true
    })
    window.scrollTo = vi.fn((x, y) => {
        scrollY = y
    })
    document.body.innerHTML = ''
    content = document.createElement('div')
    content.getBoundingClientRect = () => ({
        top: 0,
        height: contentHeight,
        bottom: contentHeight
    })
    document.body.append(content)
})
afterEach(() => {
    native?.destroy()
    vi.unstubAllGlobals()
})

const spacer = () => document.body.lastElementChild

describe('NativeScroll hooks', () => {
    const spy = () => {
        const calls = []
        const hooks = {}
        for (const name of [
            'onInit',
            'onScroll',
            'onScrollStart',
            'onScrollEnd',
            'onRefresh',
            'onDestroy'
        ])
            hooks[name] = () => calls.push(name)
        return { calls, hooks }
    }

    it('runs init, movement, refresh and destroy in order', () => {
        const { calls, hooks } = spy()
        native = new NativeScroll(content, hooks)
        expect(calls).toEqual(['onInit'])

        calls.length = 0
        nativeScrollTo(300)
        nativeScrollTo(400)
        flush()
        expect(calls[0]).toBe('onScrollStart')
        expect(calls.at(-1)).toBe('onScrollEnd')
        expect(calls.filter((c) => c === 'onScrollStart')).toHaveLength(1)
        expect(calls.filter((c) => c === 'onScrollEnd')).toHaveLength(1)
        expect(calls).toContain('onScroll')

        calls.length = 0
        native.refresh()
        expect(calls).toEqual(['onScroll', 'onRefresh'])

        calls.length = 0
        native.destroy()
        native.destroy()
        expect(calls).toEqual(['onDestroy'])
    })

    it('passes the instance to onInit', () => {
        const onInit = vi.fn()
        native = new NativeScroll(content, { onInit })
        expect(onInit).toHaveBeenCalledWith(native)
    })

    it('ends the movement on an immediate jump', () => {
        const { calls, hooks } = spy()
        native = new NativeScroll(content, hooks)
        native.scrollTo(300)
        calls.length = 0
        native.scrollTo(100, { immediate: true })
        expect(calls).toEqual(['onScroll', 'onScrollEnd'])
    })

    it('starts a new movement when onScrollEnd scrolls again', () => {
        let ends = 0
        const onScrollStart = vi.fn()
        native = new NativeScroll(content, {
            onScrollStart,
            onScrollEnd: (s) => {
                if (ends++ === 0) s.scrollTo(0)
            }
        })
        nativeScrollTo(300)
        flush()
        expect(ends).toBe(2)
        expect(onScrollStart).toHaveBeenCalledTimes(2)
    })
})

describe('NativeScroll', () => {
    it('pins the content and adds a spacer as tall as the content', () => {
        native = new NativeScroll(content)
        expect(content.style.position).toBe('fixed')
        expect(spacer()).not.toBe(content)
        expect(spacer().style.height).toBe('2000px')
        expect(native.limit).toBe(1500)
    })

    it('does not touch the content styles with fixContent: false', () => {
        native = new NativeScroll(content, { fixContent: false })
        expect(content.style.position).toBe('')
    })

    it('starts at the native scroll position without animating', () => {
        scrollY = 400
        native = new NativeScroll(content)
        expect(native.y).toBe(-400)
        expect(translateY()).toBe(-400)
        expect(queue).toHaveLength(0)
    })

    it('eases towards the native scroll position and lands on it', () => {
        native = new NativeScroll(content, { lerp: 0.1 })
        const events = []
        native.on((e) => events.push(e))
        nativeScrollTo(300)
        expect(queue).toHaveLength(1)
        frame()
        // 10% of the distance on the first frame; content moves up (negative)
        expect(native.y).toBeCloseTo(-30, 5)
        expect(events[0].deltaY).toBeCloseTo(-30, 5)
        flush()
        expect(native.y).toBe(-300)
        expect(translateY()).toBe(-300)
        expect(events.at(-1)).toMatchObject({
            y: -300,
            scroll: 300,
            progress: 0.2
        })
        expect(queue).toHaveLength(0)
        // the steps add up to the total distance
        expect(events.reduce((sum, e) => sum + e.deltaY, 0)).toBeCloseTo(
            -300,
            5
        )
    })

    it('retargets in the middle of a movement', () => {
        native = new NativeScroll(content, { lerp: 0.2 })
        nativeScrollTo(500)
        frame()
        frame()
        nativeScrollTo(100)
        flush()
        expect(native.y).toBe(-100)
    })

    it('lerp: 1 follows the native scroll in a single frame', () => {
        native = new NativeScroll(content, { lerp: 1 })
        nativeScrollTo(250)
        frame()
        expect(native.y).toBe(-250)
        expect(queue).toHaveLength(0)
    })

    it('uses lerp: 1 when the user prefers reduced motion', () => {
        vi.stubGlobal('matchMedia', () => ({ matches: true }))
        native = new NativeScroll(content, { lerp: 0.05 })
        nativeScrollTo(250)
        frame()
        expect(native.y).toBe(-250)
    })

    it('never goes beyond the limits', () => {
        native = new NativeScroll(content, { lerp: 1 })
        nativeScrollTo(99999)
        frame()
        expect(native.y).toBe(-1500)
        nativeScrollTo(-50)
        frame()
        expect(native.y).toBe(0)
    })

    it('is frame-rate independent', () => {
        const travelled = (dt) => {
            native = new NativeScroll(content, { lerp: 0.1 })
            nativeScrollTo(1000)
            for (let t = 0; t < 300; t += dt) frame(dt)
            const value = -native.y
            native.destroy()
            scrollY = 0
            return value
        }
        expect(
            Math.abs(travelled(1000 / 60) - travelled(1000 / 144))
        ).toBeLessThan(30)
    })

    it('re-measures on resize and clamps when the content shrinks', () => {
        scrollY = 1400
        native = new NativeScroll(content)
        expect(native.y).toBe(-1400)
        contentHeight = 1000 // limit becomes 500
        scrollY = 500 // the browser clamps the native scroll
        window.dispatchEvent(new Event('resize'))
        expect(spacer().style.height).toBe('1000px')
        expect(native.limit).toBe(500)
        expect(native.y).toBe(-500) // snapped, nothing shown past the end
    })

    it('scrollTo moves the native scroll and eases, or jumps with immediate', () => {
        native = new NativeScroll(content, { lerp: 0.1 })
        native.scrollTo(600)
        expect(window.scrollTo).toHaveBeenLastCalledWith(0, 600)
        expect(native.y).toBe(0)
        flush()
        expect(native.y).toBe(-600)
        native.scrollTo(100, { immediate: true })
        expect(native.y).toBe(-100)
        expect(queue).toHaveLength(0)
    })

    it('on() returns an unsubscribe function', () => {
        native = new NativeScroll(content, { lerp: 1 })
        const cb = vi.fn()
        const off = native.on(cb)
        off()
        nativeScrollTo(10)
        frame()
        expect(cb).not.toHaveBeenCalled()
    })

    it('destroy() restores the content and removes everything', () => {
        content.style.position = 'relative'
        native = new NativeScroll(content)
        const el = spacer()
        native.destroy()
        native.destroy()
        expect(content.style.position).toBe('relative')
        expect(content.style.transform).toBe('')
        expect(document.body.contains(el)).toBe(false)
        nativeScrollTo(300)
        expect(queue).toHaveLength(0)
    })

    it('lets lerp be changed on the fly', () => {
        native = new NativeScroll(content, { lerp: 0.1 })
        native.lerp = 1
        nativeScrollTo(250)
        frame()
        expect(native.y).toBe(-250)
        expect(() => (native.lerp = 0)).toThrow(TypeError)
    })

    it('validates lerp', () => {
        expect(() => new NativeScroll(content, { lerp: 0 })).toThrow(TypeError)
        expect(() => new NativeScroll(content, { lerp: 2 })).toThrow(TypeError)
    })
})

describe('NativeScroll after destroy()', () => {
    it('ignores late refresh(), scrollTo() and pin() calls', () => {
        native = new NativeScroll(content)
        const callback = vi.fn()
        native.destroy()
        native.on(callback)

        contentHeight = 3000
        native.refresh()
        native.scrollTo(300, { immediate: true })
        const remove = native.pin(content, { distance: 100 })
        remove()

        expect(content.style.transform).toBe('')
        expect(content.style.position).toBe('')
        expect(window.scrollTo).not.toHaveBeenCalled()
        expect(native.pins.length).toBe(0)
        expect(callback).not.toHaveBeenCalled()
        expect(queue).toHaveLength(0)
    })
})

describe('NativeScroll scroll-loaded class', () => {
    it('is on <html> only while the scroller is running', () => {
        const root = document.documentElement
        expect(root.classList.contains('scroll-loaded')).toBe(false)
        native = new NativeScroll(content)
        expect(root.classList.contains('scroll-loaded')).toBe(true)
        native.destroy()
        expect(root.classList.contains('scroll-loaded')).toBe(false)
    })
})
