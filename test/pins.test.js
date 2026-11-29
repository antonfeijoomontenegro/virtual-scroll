import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { ScrollPins, NativeScroll } from '../src/index'

const rect = (top, height = 100) => ({ top, height, bottom: top + height })

let container, a, b, tops

function element(name) {
    const el = document.createElement('div')
    el.getBoundingClientRect = () => rect(tops[name])
    container.append(el)
    return el
}

beforeEach(() => {
    tops = { a: 1000, b: 1800 }
    document.body.innerHTML = ''
    container = document.createElement('div')
    container.getBoundingClientRect = () => rect(0, 2000)
    document.body.append(container)
    a = element('a')
    b = element('b')
})

describe('ScrollPins', () => {
    it('freezes the content for `distance` px once the element reaches the top', () => {
        const pins = new ScrollPins(container)
        pins.add(a, { distance: 600 })
        expect(pins.extra).toBe(600)
        expect(pins.map(0)).toBe(0)
        expect(pins.map(999)).toBe(999)
        expect(pins.map(1000)).toBe(1000)
        expect(pins.map(1300)).toBe(1000)
        expect(pins.map(1600)).toBe(1000)
        // then it goes on from where it stopped
        expect(pins.map(1601)).toBe(1001)
        expect(pins.map(2600)).toBe(2000)
    })

    it('supports an offset from the top of the viewport', () => {
        const pins = new ScrollPins(container)
        pins.add(a, { distance: 500, offset: 100 })
        expect(pins.map(900)).toBe(900)
        expect(pins.map(1200)).toBe(900)
        expect(pins.map(1400)).toBe(900)
        expect(pins.map(1500)).toBe(1000)
    })

    it('reports progress, including the final 0 and 1 when the scroll jumps', () => {
        const pins = new ScrollPins(container)
        const onUpdate = vi.fn()
        pins.add(a, { distance: 600, onUpdate })
        pins.map(0)
        expect(onUpdate).toHaveBeenLastCalledWith(0)
        pins.map(1300)
        expect(onUpdate).toHaveBeenLastCalledWith(0.5)
        onUpdate.mockClear()
        pins.map(1300) // same position: no new call
        expect(onUpdate).not.toHaveBeenCalled()
        pins.map(9999)
        expect(onUpdate).toHaveBeenCalledTimes(1)
        expect(onUpdate).toHaveBeenLastCalledWith(1)
        pins.map(0)
        expect(onUpdate).toHaveBeenLastCalledWith(0)
    })

    it('handles several pins, each one after the extra of the previous ones', () => {
        const pins = new ScrollPins(container)
        pins.add(b, { distance: 300 }) // added out of order on purpose
        pins.add(a, { distance: 500 })
        expect(pins.extra).toBe(800)
        expect(pins.map(1000)).toBe(1000)
        expect(pins.map(1500)).toBe(1000) // first pin done
        expect(pins.map(2300)).toBe(1800) // second pin reached (1800 + 500)
        expect(pins.map(2500)).toBe(1800)
        expect(pins.map(2600)).toBe(1800)
        expect(pins.map(2700)).toBe(1900)
        expect(pins.map(2800)).toBe(2000) // total scroll = content + extra
    })

    it('re-evaluates a distance function on refresh()', () => {
        let width = 400
        const pins = new ScrollPins(container)
        pins.add(a, { distance: () => width })
        expect(pins.extra).toBe(400)
        width = 900
        pins.refresh()
        expect(pins.extra).toBe(900)
    })

    it('re-measures positions on refresh()', () => {
        const pins = new ScrollPins(container)
        pins.add(a, { distance: 100 })
        tops.a = 500
        pins.refresh()
        expect(pins.map(600)).toBe(500)
    })

    it('treats invalid distances as 0', () => {
        const pins = new ScrollPins(container)
        pins.add(a, { distance: -5 })
        pins.add(b, { distance: NaN })
        expect(pins.extra).toBe(0)
        expect(pins.map(1900)).toBe(1900)
    })

    it('toScroll() is the inverse of map()', () => {
        const pins = new ScrollPins(container)
        pins.add(a, { distance: 600 }) // starts at 1000
        pins.add(b, { distance: 300 }) // starts at 1800
        expect(pins.toScroll(500)).toBe(500)
        expect(pins.toScroll(1000)).toBe(1000) // arrives at the beginning of the pin
        expect(pins.toScroll(1100)).toBe(1700)
        expect(pins.toScroll(1800)).toBe(2400) // beginning of the second pin
        expect(pins.toScroll(1900)).toBe(2800)
        for (const content of [0, 500, 1000, 1100, 1800, 1900, 2000]) {
            expect(pins.map(pins.toScroll(content))).toBe(content)
        }
    })

    it('remove() and the returned function drop a pin', () => {
        const pins = new ScrollPins(container)
        const off = pins.add(a, { distance: 600 })
        pins.add(b, { distance: 300 })
        off()
        expect(pins.length).toBe(1)
        expect(pins.extra).toBe(300)
        pins.remove(b)
        expect(pins.extra).toBe(0)
    })
})

describe('NativeScroll with pins', () => {
    let content, native, queue, scrollY, now

    const frame = () => {
        now += 1000 / 60
        const cbs = queue
        queue = []
        cbs.forEach(([, cb]) => cb(now))
    }
    const scrollNative = (y) => {
        scrollY = y
        window.dispatchEvent(new Event('scroll'))
        frame()
    }

    beforeEach(() => {
        let id = 0
        queue = []
        now = 0
        scrollY = 0
        vi.stubGlobal(
            'requestAnimationFrame',
            (cb) => (queue.push([++id, cb]), id)
        )
        vi.stubGlobal('cancelAnimationFrame', () => {})
        vi.stubGlobal('innerHeight', 500)
        vi.stubGlobal('matchMedia', () => ({ matches: false }))
        Object.defineProperty(window, 'scrollY', {
            get: () => scrollY,
            configurable: true
        })
        window.scrollTo = vi.fn((x, y) => (scrollY = y))
        content = container // 2000px tall, `a` at 1000
        native = new NativeScroll(content, { lerp: 1 })
    })
    afterEach(() => {
        native.destroy()
        vi.unstubAllGlobals()
    })

    it('makes the page taller by the pin distance', () => {
        expect(native.limit).toBe(1500)
        native.pin(a, { distance: 600 })
        expect(native.limit).toBe(2100)
        expect(document.body.lastElementChild.style.height).toBe('2600px')
    })

    it('stops the content during the pin and the scroll goes on', () => {
        const progress = []
        native.pin(a, { distance: 600, onUpdate: (p) => progress.push(p) })
        const events = []
        native.on((e) => events.push(e))

        scrollNative(1000)
        expect(native.y).toBe(-1000)
        scrollNative(1300)
        expect(native.y).toBe(-1000) // frozen
        expect(events.at(-1).scroll).toBe(1300)
        scrollNative(1600)
        expect(native.y).toBe(-1000)
        expect(progress.at(-1)).toBe(1)
        scrollNative(2100) // the very end of the page
        expect(native.y).toBe(-1500) // = content height - viewport
        expect(content.style.transform).toBe('translate3d(0, -1500px, 0)')
    })

    it('scrollToElement() accounts for the pins', () => {
        native.pin(a, { distance: 600 })
        native.scrollToElement(a)
        expect(window.scrollTo).toHaveBeenLastCalledWith(0, 1000)
        const c = element('a')
        tops.c = 1100
        c.getBoundingClientRect = () => rect(tops.c)
        native.scrollToElement(c)
        expect(window.scrollTo).toHaveBeenLastCalledWith(0, 1700)
        // 100 below the top means the content is at 1000: exactly the pin start
        native.scrollToElement(c, { offset: 100 })
        expect(window.scrollTo).toHaveBeenLastCalledWith(0, 1000)
        native.scrollToElement(c, { offset: 50 })
        expect(window.scrollTo).toHaveBeenLastCalledWith(0, 1650)
    })

    it('pins can be removed again', () => {
        const remove = native.pin(a, { distance: 600 })
        remove()
        expect(native.limit).toBe(1500)
        expect(document.body.lastElementChild.style.height).toBe('2000px')
    })
})
