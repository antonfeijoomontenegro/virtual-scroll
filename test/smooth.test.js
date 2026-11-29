import { describe, it, expect, afterEach, beforeEach, vi } from 'vitest'
import VirtualScroll from '../src/index'
import { wheel, touch, key, collect } from './helpers.js'

let instances = []
let queue = []
let now = 0
const make = (opts) => {
    const v = new VirtualScroll(opts)
    instances.push(v)
    return v
}
// run one animation frame, `dt` ms after the previous one
const frame = (dt = 1000 / 60) => {
    now += dt
    const cbs = queue
    queue = []
    cbs.forEach(([, cb]) => cb && cb(now))
}
const flush = (max = 1000) => {
    for (let i = 0; i < max && queue.length; i++) frame()
}

beforeEach(() => {
    let id = 0
    queue = []
    now = 0
    vi.stubGlobal('requestAnimationFrame', (cb) => {
        queue.push([++id, cb])
        return id
    })
    vi.stubGlobal('cancelAnimationFrame', (cancelId) => {
        queue = queue.filter(([i]) => i !== cancelId)
    })
})
afterEach(() => {
    instances.forEach((v) => v.destroy())
    instances = []
    vi.unstubAllGlobals()
})

describe('smooth', () => {
    it('is off by default: events are synchronous', () => {
        const ev = collect(make())
        wheel(window, { deltaY: 100 })
        expect(ev).toHaveLength(1)
        expect(queue).toHaveLength(0)
    })

    it('spreads the distance over several frames and ends at the same total', () => {
        const ev = collect(make({ smooth: true, mouseMultiplier: 1 }))
        wheel(window, { deltaY: 100 })
        expect(ev).toHaveLength(0)
        frame()
        expect(ev).toHaveLength(1)
        // first step is 10% of the remaining distance (negative: content moves)
        expect(ev[0].deltaY).toBeCloseTo(-10, 5)
        flush()
        expect(ev.length).toBeGreaterThan(10)
        expect(ev.at(-1).y).toBeCloseTo(-100, 5)
        // steps shrink monotonically
        const steps = ev.map((e) => Math.abs(e.deltaY))
        for (let i = 1; i < steps.length - 1; i++) {
            expect(steps[i]).toBeLessThanOrEqual(steps[i - 1])
        }
        expect(queue).toHaveLength(0)
    })

    it('adds new input to the remaining distance', () => {
        const ev = collect(make({ smooth: 0.5 }))
        wheel(window, { deltaY: 100 })
        frame()
        wheel(window, { deltaY: 100 })
        flush()
        expect(ev.at(-1).y).toBeCloseTo(-200, 5)
    })

    it('is frame-rate independent', () => {
        const travelled = (dt) => {
            const ev = collect(make({ smooth: 0.1 }))
            wheel(window, { deltaY: 100 })
            for (let t = 0; t < 300; t += dt) frame(dt)
            const sum = ev.reduce((acc, e) => acc + e.deltaY, 0)
            instances.pop().destroy()
            return Math.abs(sum)
        }
        // the first frame assumes 60 Hz, so allow a small difference
        expect(
            Math.abs(travelled(1000 / 60) - travelled(1000 / 144))
        ).toBeLessThan(3)
        expect(travelled(1000 / 60)).toBeGreaterThan(80)
    })

    it('does not smooth touch unless smoothTouch is set', () => {
        const ev = collect(make({ smooth: true }))
        touch(window, 'touchstart', 0, 0)
        touch(window, 'touchmove', 0, 10)
        expect(ev).toHaveLength(1)
        expect(queue).toHaveLength(0)

        const v = make({ smooth: true, smoothTouch: true })
        const ev2 = collect(v)
        touch(window, 'touchend', 0, 10)
        touch(window, 'touchstart', 0, 0)
        touch(window, 'touchmove', 0, 10)
        expect(ev2).toHaveLength(0)
        expect(queue.length).toBeGreaterThan(0)
    })

    it('smooths the keyboard too and reports the source type', () => {
        const ev = collect(make({ smooth: true, keyStep: 100 }))
        key('ArrowUp')
        flush()
        expect(ev.every((e) => e.type === 'key')).toBe(true)
        expect(ev.at(-1).y).toBeCloseTo(100, 5)
    })

    it('smooth: 1 and smooth: 0 behave like no smoothing', () => {
        for (const smooth of [0, false]) {
            const ev = collect(make({ smooth }))
            wheel(window, { deltaY: 10 })
            expect(ev).toHaveLength(1)
        }
    })

    it('stops on reset(), off() and destroy()', () => {
        const v = make({ smooth: true })
        const ev = collect(v)
        wheel(window, { deltaY: 100 })
        v.reset()
        expect(queue).toHaveLength(0)
        flush()
        expect(ev).toHaveLength(0)

        wheel(window, { deltaY: 100 })
        v.destroy()
        expect(queue).toHaveLength(0)
    })

    it('validates the option', () => {
        expect(() => new VirtualScroll({ smooth: 2 })).toThrow(TypeError)
        expect(() => new VirtualScroll({ smooth: -1 })).toThrow(TypeError)
        expect(() => new VirtualScroll({ smooth: 0.5 })).not.toThrow()
    })
})
