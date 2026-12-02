import { describe, it, expect, afterEach, beforeEach, vi } from 'vitest'
import { VirtualSticky } from '../src/index'

/**
 * Layout (all in px, container at viewport top, viewport height 500):
 *   section A: 0..1000   -> sticky header (h 50) at 0, top: 20
 *   section B: 1000..1600 -> sticky footer-like bar (h 40) at 1010, bottom: 10
 */
const VIEWPORT = 500

function rect(top, height) {
    return { top, height, bottom: top + height, left: 0, right: 0, width: 0 }
}
function place(el, top, height, getY) {
    // mimic what the browser reports: layout position + container translate
    el.getBoundingClientRect = () => rect(top + getY() + shift(el), height)
}
const shift = (el) =>
    parseFloat((el.style.translate || '0 0').split(' ')[1]) || 0

let container, header, bar, plain, y, sticky

function build() {
    document.body.innerHTML = ''
    y = 0
    container = document.createElement('div')
    const a = document.createElement('section')
    header = document.createElement('div')
    header.style.position = 'sticky'
    header.style.top = '20px'
    plain = document.createElement('div')
    plain.style.position = 'relative'
    a.append(header, plain)
    const b = document.createElement('section')
    bar = document.createElement('div')
    bar.style.position = 'sticky'
    bar.style.bottom = '10px'
    b.append(bar)
    container.append(a, b)
    document.body.append(container)

    const getY = () => y
    container.getBoundingClientRect = () => rect(y, 1600)
    a.getBoundingClientRect = () => rect(0 + y, 1000)
    b.getBoundingClientRect = () => rect(1000 + y, 600)
    place(header, 0, 50, getY)
    place(plain, 100, 50, getY)
    place(bar, 1010, 40, getY)
}

beforeEach(() => {
    vi.stubGlobal('innerHeight', VIEWPORT)
    build()
})
afterEach(() => {
    sticky?.destroy()
    vi.unstubAllGlobals()
})

const scrollTo = (value) => {
    y = -value
    sticky.update(y)
}
const shiftOf = (el) => shift(el)

describe('VirtualSticky', () => {
    it('detects only position: sticky descendants', () => {
        sticky = new VirtualSticky(container)
        expect(sticky.elements).toEqual([header, bar])
    })

    it('respects the selector option', () => {
        sticky = new VirtualSticky(container, { selector: '.nope' })
        expect(sticky.elements).toHaveLength(0)
        header.className = 'yes'
        sticky.refresh()
        sticky.destroy()
        sticky = new VirtualSticky(container, { selector: '.yes' })
        expect(sticky.elements).toEqual([header])
    })

    it('applies the inset right away, like native sticky', () => {
        sticky = new VirtualSticky(container)
        scrollTo(0)
        // natural top 0 < top: 20 -> native sticky already sits at 20
        expect(shiftOf(header)).toBe(20)
    })

    it('sticks a top element at its inset while scrolling', () => {
        sticky = new VirtualSticky(container)
        scrollTo(300)
        // natural top is -300, it must appear at top: 20 -> shifted by 320
        expect(shiftOf(header)).toBe(320)
        scrollTo(600)
        expect(shiftOf(header)).toBe(620)
    })

    it('is released at the end of its parent', () => {
        sticky = new VirtualSticky(container)
        // parent ends at 1000; header (h 50) can be at most at 950 - scroll
        scrollTo(980)
        expect(shiftOf(header)).toBe(950)
        scrollTo(1200)
        expect(shiftOf(header)).toBe(950)
    })

    it('sticks a bottom element to the bottom of the viewport', () => {
        sticky = new VirtualSticky(container)
        // natural top 1010 - 555 = 455 is below 500 - 10 - 40 = 450 -> pinned at 450
        scrollTo(555)
        expect(shiftOf(bar)).toBe(-5)
        // once its natural position is above that line it moves freely
        scrollTo(700)
        expect(shiftOf(bar)).toBe(0)
    })

    it('never leaves the top of its parent', () => {
        sticky = new VirtualSticky(container)
        scrollTo(0)
        // pinned to the viewport bottom would be 450, but section B starts at 1000
        expect(1010 + shiftOf(bar)).toBe(1000)
    })

    it('refresh() re-measures and keeps the current position', () => {
        sticky = new VirtualSticky(container)
        scrollTo(300)
        sticky.refresh()
        expect(shiftOf(header)).toBe(320)
    })

    it('destroy() removes every shift', () => {
        sticky = new VirtualSticky(container)
        scrollTo(300)
        sticky.destroy()
        expect(header.style.translate).toBe('')
        expect(sticky.elements).toHaveLength(0)
    })
})

describe('VirtualSticky hold', () => {
    // header: natural top 0, top inset 20 -> sticks from scroll 0 on
    it('keeps the element stuck for the given distance, then releases it', () => {
        sticky = new VirtualSticky(container)
        sticky.hold(header, 300)
        scrollTo(100)
        expect(shiftOf(header)).toBe(120)
        scrollTo(320)
        expect(shiftOf(header)).toBe(300)
        // released: travels with the content (shift stays at the hold distance)
        scrollTo(900)
        expect(shiftOf(header)).toBe(300)
    })

    it('ignores the parent end while held', () => {
        sticky = new VirtualSticky(container)
        // without hold the header is released at 950 (parent 1000 - height 50)
        scrollTo(1200)
        expect(shiftOf(header)).toBe(950)
        sticky.hold(header, 1500)
        scrollTo(1200)
        expect(shiftOf(header)).toBe(1220)
    })

    it('reads data-sticky-hold, functions and can be removed', () => {
        header.setAttribute('data-sticky-hold', '100')
        sticky = new VirtualSticky(container)
        scrollTo(400)
        expect(shiftOf(header)).toBe(100)
        const off = sticky.hold(header, () => 200)
        scrollTo(400)
        expect(shiftOf(header)).toBe(200)
        off()
        scrollTo(400)
        expect(shiftOf(header)).toBe(100)
    })
})

describe('VirtualSticky after destroy()', () => {
    it('ignores late refresh(), update() and hold() calls', () => {
        sticky = new VirtualSticky(container)
        scrollTo(300)
        sticky.destroy()

        sticky.refresh()
        const off = sticky.hold(header, 100)
        scrollTo(400)
        off()

        expect(sticky.elements).toEqual([])
        expect(header.style.translate).toBe('')
        expect(header.style.willChange).toBe('')
    })
})
