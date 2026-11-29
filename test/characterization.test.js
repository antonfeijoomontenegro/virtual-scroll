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
})

describe('wheel', () => {
    it('inverts deltas and applies mouseMultiplier', () => {
        const v = make({ mouseMultiplier: 2 })
        const ev = collect(v)
        wheel(window, { deltaX: 3, deltaY: 10 })
        expect(ev.at(-1)).toMatchObject({
            deltaX: -6,
            deltaY: -20,
            x: -6,
            y: -20
        })
    })

    it('accumulates x/y', () => {
        const v = make()
        const ev = collect(v)
        wheel(window, { deltaY: 10 })
        wheel(window, { deltaY: 5 })
        expect(ev.at(-1).y).toBe(-15)
    })

    it('emits one event per wheel gesture even if mousewheel is also supported', () => {
        const v = make()
        const ev = collect(v)
        wheel(window, { deltaY: 10 })
        expect(ev).toHaveLength(1)
    })
})

describe('touch', () => {
    it('computes deltas with touchMultiplier (default 2)', () => {
        const v = make()
        const ev = collect(v)
        touch(window, 'touchstart', 0, 100)
        touch(window, 'touchmove', 0, 110)
        touch(window, 'touchmove', 5, 115)
        expect(ev[0]).toMatchObject({ deltaX: 0, deltaY: 20 })
        expect(ev[1]).toMatchObject({ deltaX: 10, deltaY: 10, y: 30 })
    })

    // B2: a touchmove without a previous touchstart yields a bogus jump.
    it('ignores touchmove when there is no active gesture', () => {
        const v = make()
        const ev = collect(v)
        touch(window, 'touchmove', 0, 50)
        expect(ev).toHaveLength(0)
    })

    it('does not listen when useTouch is false', () => {
        const v = make({ useTouch: false })
        const ev = collect(v)
        touch(window, 'touchstart', 0, 0)
        touch(window, 'touchmove', 0, 10)
        expect(ev).toHaveLength(0)
    })

    it('calls preventDefault with preventTouch unless the class is present', () => {
        const v = make({ preventTouch: true, passive: false })
        collect(v)
        touch(document.body, 'touchstart', 0, 0)
        expect(touch(document.body, 'touchmove', 0, 10).defaultPrevented).toBe(
            true
        )
        const div = document.createElement('div')
        div.className = 'vs-touchmove-allowed'
        document.body.append(div)
        const v2 = make({ preventTouch: true, passive: false, el: div })
        collect(v2)
        touch(div, 'touchstart', 0, 0)
        expect(touch(div, 'touchmove', 0, 10).defaultPrevented).toBe(false)
        div.remove()
    })
})

describe('keyboard', () => {
    it('maps keys to deltaY', () => {
        const v = make({ keyStep: 100 })
        const ev = collect(v)
        key('ArrowDown', { keyCode: 40 })
        key('ArrowUp', { keyCode: 38 })
        key(' ', { keyCode: 32 })
        key(' ', { keyCode: 32, shiftKey: true })
        expect(ev.map((e) => e.deltaY)).toEqual([
            -100,
            100,
            -(window.innerHeight - 40),
            window.innerHeight - 40
        ])
    })

    it('ignores other keys', () => {
        const v = make()
        const ev = collect(v)
        key('a', { keyCode: 65 })
        expect(ev).toHaveLength(0)
    })

    it('respects useKeyboard: false', () => {
        const v = make({ useKeyboard: false })
        const ev = collect(v)
        key('ArrowDown', { keyCode: 40 })
        expect(ev).toHaveLength(0)
    })

    // B3
    it('ignores keys typed in editable fields', () => {
        const v = make()
        const ev = collect(v)
        const input = document.createElement('input')
        document.body.append(input)
        key(' ', { keyCode: 32 }, input)
        input.remove()
        expect(ev).toHaveLength(0)
    })
})

describe('lifecycle', () => {
    it('listens only on the target element', () => {
        const el = document.createElement('div')
        document.body.append(el)
        const v = make({ el })
        const ev = collect(v)
        wheel(window, { deltaY: 1 })
        expect(ev).toHaveLength(0)
        wheel(el, { deltaY: 1 })
        expect(ev).toHaveLength(1)
        el.remove()
    })

    it('off() inside a callback stops further events', () => {
        const v = make()
        let n = 0
        const cb = () => {
            n++
            v.off(cb)
        }
        v.on(cb)
        wheel(window, { deltaY: 1 })
        wheel(window, { deltaY: 1 })
        expect(n).toBe(1)
    })

    it('destroy() stops events and can be called twice', () => {
        const v = make()
        const ev = collect(v)
        v.destroy()
        v.destroy()
        wheel(window, { deltaY: 1 })
        expect(ev).toHaveLength(0)
    })

    it('can be reused after destroy()', () => {
        const v = make()
        v.destroy()
        const ev = collect(v)
        wheel(window, { deltaY: 1 })
        expect(ev).toHaveLength(1)
    })

    // B12
    it('does not mutate the options object', () => {
        const el = document.createElement('div')
        const options = { el }
        make(options)
        expect(options.el).toBe(el)
    })

    it('forwards the passive option to touch/wheel listeners', () => {
        const spy = vi.spyOn(window, 'addEventListener')
        make({ passive: true }).on(() => {})
        const wheelCall = spy.mock.calls.find((c) => c[0] === 'wheel')
        expect(wheelCall[2]).toEqual({ passive: true })
        spy.mockRestore()
    })
})
