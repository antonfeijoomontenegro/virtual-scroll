import { describe, it, expect, afterEach, vi } from 'vitest'
import VirtualScroll from '../src/index'
import { wheel, touch, key, collect } from './helpers.js'

let instances = []
const make = (opts) => {
    const v = new VirtualScroll(opts)
    instances.push(v)
    return v
}
afterEach(() => {
    instances.forEach((v) => v.destroy())
    instances = []
    vi.restoreAllMocks()
})

describe('wheel (1.x additions)', () => {
    it('registers mousewheel only as a fallback for wheel', () => {
        const spy = vi.spyOn(window, 'addEventListener')
        make().on(() => {})
        const types = spy.mock.calls.map((c) => c[0])
        expect(types).toContain('wheel')
        expect(types).not.toContain('mousewheel')
    })

    it('ignores pinch-zoom (ctrl+wheel) by default', () => {
        const ev = collect(make())
        wheel(window, { deltaY: 10, ctrlKey: true })
        expect(ev).toHaveLength(0)
        const ev2 = collect(make({ ignoreCtrlWheel: false }))
        wheel(window, { deltaY: 10, ctrlKey: true })
        expect(ev2).toHaveLength(1)
    })

    it('normalizes deltaMode with normalizeWheel', () => {
        const ev = collect(make({ normalizeWheel: true, lineHeight: 10 }))
        wheel(window, { deltaY: 2, deltaMode: 1 })
        wheel(window, { deltaY: 1, deltaMode: 2 })
        expect(ev[0].deltaY).toBe(-20)
        expect(ev[1].deltaY).toBe(-window.innerHeight)
    })
})

describe('touch (1.x additions)', () => {
    it('ends the gesture on touchend and ignores later moves', () => {
        const ev = collect(make())
        touch(window, 'touchstart', 0, 0)
        touch(window, 'touchmove', 0, 5)
        touch(window, 'touchend', 0, 5)
        touch(window, 'touchmove', 0, 500)
        expect(ev).toHaveLength(1)
        touch(window, 'touchstart', 0, 500)
        touch(window, 'touchmove', 0, 505)
        expect(ev.at(-1).deltaY).toBe(10)
    })

    it('defaults to non-passive listeners with preventTouch', () => {
        const passiveOf = (opts) => {
            const spy = vi.spyOn(window, 'addEventListener')
            make(opts).on(() => {})
            const call = spy.mock.calls.find((c) => c[0] === 'touchmove')
            spy.mockRestore()
            return call[2]
        }
        expect(passiveOf({ preventTouch: true })).toEqual({ passive: false })
        expect(passiveOf({ preventTouch: true, passive: true })).toEqual({
            passive: true
        })
    })

    it('supports AbortSignal and validates options', () => {
        const ac = new AbortController()
        const ev = collect(make({ signal: ac.signal }))
        ac.abort()
        wheel(window, { deltaY: 1 })
        expect(ev).toHaveLength(0)
        expect(() => new VirtualScroll({ keyStep: NaN })).toThrow(TypeError)
    })
})

describe('keyboard (1.x additions)', () => {
    it('ignores modifier combos and defaultPrevented events', () => {
        const ev = collect(make())
        key('ArrowDown', { ctrlKey: true })
        key('ArrowDown', { metaKey: true })
        const e = new KeyboardEvent('keydown', {
            key: 'ArrowDown',
            cancelable: true
        })
        e.preventDefault()
        document.dispatchEvent(e)
        expect(ev).toHaveLength(0)
    })

    it('PageUp/PageDown only with useExtendedKeys', () => {
        const ev = collect(make())
        key('PageDown')
        expect(ev).toHaveLength(0)
        const ev2 = collect(make({ useExtendedKeys: true, pageOffset: 0 }))
        key('PageDown')
        expect(ev2[0].deltaY).toBe(-window.innerHeight)
    })

    it('can listen on a custom keyboardTarget', () => {
        const div = document.createElement('div')
        document.body.append(div)
        const ev = collect(make({ keyboardTarget: div }))
        key('ArrowDown')
        expect(ev).toHaveLength(0)
        key('ArrowDown', {}, div)
        expect(ev).toHaveLength(1)
        div.remove()
    })
})

describe('api (1.x additions)', () => {
    it('on() returns an unsubscribe function', () => {
        const v = make()
        const cb = vi.fn()
        const off = v.on(cb)
        off()
        wheel(window, { deltaY: 1 })
        expect(cb).not.toHaveBeenCalled()
    })

    it('reset() sets accumulated x/y', () => {
        const v = make()
        const ev = collect(v)
        wheel(window, { deltaY: 10 })
        v.reset()
        wheel(window, { deltaY: 10 })
        expect(ev.at(-1).y).toBe(-10)
    })

    it('binds DOM listeners once and unbinds when the last callback leaves', () => {
        const add = vi.spyOn(window, 'addEventListener')
        const remove = vi.spyOn(window, 'removeEventListener')
        const v = make({ useTouch: false })
        const a = () => {}
        const b = () => {}
        v.on(a)
        v.on(b)
        const n = add.mock.calls.length
        expect(n).toBeGreaterThan(0)
        v.off(a)
        expect(remove).not.toHaveBeenCalled()
        v.off(b)
        expect(remove.mock.calls.length).toBe(n)
        v.destroy()
        expect(remove.mock.calls.length).toBe(n)
    })
})
