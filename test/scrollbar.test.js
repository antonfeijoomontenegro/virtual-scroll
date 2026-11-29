import { describe, it, expect, afterEach, vi } from 'vitest'
import { VirtualScrollbar } from '../src/index'

let bar
const TRACK = 500

function make(onScroll = () => {}) {
    bar = new VirtualScrollbar({ onScroll })
    bar.element.getBoundingClientRect = () => ({
        top: 0,
        height: TRACK,
        bottom: TRACK
    })
    return bar
}
const thumbOf = () => bar.element.firstElementChild
const pointer = (target, type, clientY) =>
    target.dispatchEvent(
        new MouseEvent(type, {
            clientY,
            button: 0,
            bubbles: true,
            cancelable: true
        })
    )
const translateOf = (el) =>
    parseFloat(el.style.transform.match(/, ([\d.]+)px/)[1])

afterEach(() => {
    bar?.destroy()
    document.body.innerHTML = ''
})

describe('VirtualScrollbar', () => {
    it('is added to the body and hidden when there is nothing to scroll', () => {
        make()
        expect(document.body.contains(bar.element)).toBe(true)
        bar.update(0, 0)
        expect(bar.element.style.display).toBe('none')
        bar.update(0, 100)
        expect(bar.element.style.display).toBe('')
    })

    it('sizes and positions the thumb from the scroll position', () => {
        make()
        // content = viewport + 500 -> thumb is half the track, travel 250
        bar.update(0, 500)
        expect(thumbOf().style.height).toBe('250px')
        expect(translateOf(thumbOf())).toBe(0)
        bar.update(-250, 500)
        expect(translateOf(thumbOf())).toBe(125)
        bar.update(-500, 500)
        expect(translateOf(thumbOf())).toBe(250)
        expect(bar.element.getAttribute('aria-valuenow')).toBe('100')
    })

    it('never makes the thumb smaller than minThumbHeight', () => {
        bar = new VirtualScrollbar({ onScroll() {}, minThumbHeight: 40 })
        bar.element.getBoundingClientRect = () => ({
            top: 0,
            height: TRACK,
            bottom: TRACK
        })
        bar.update(0, 1_000_000)
        expect(thumbOf().style.height).toBe('40px')
    })

    it('reports a position while dragging the thumb', () => {
        const onScroll = vi.fn()
        make(onScroll)
        bar.update(0, 500)
        pointer(thumbOf(), 'pointerdown', 100)
        pointer(bar.element, 'pointermove', 150)
        // 50px of 250px travel = 20% of 500
        expect(onScroll).toHaveBeenLastCalledWith(-100)
        pointer(bar.element, 'pointermove', 5000)
        expect(onScroll).toHaveBeenLastCalledWith(-500)
        pointer(bar.element, 'pointermove', -5000)
        expect(onScroll).toHaveBeenLastCalledWith(0)
        pointer(bar.element, 'pointerup', 0)
        onScroll.mockClear()
        pointer(bar.element, 'pointermove', 200)
        expect(onScroll).not.toHaveBeenCalled()
    })

    it('continues from the current position when dragging starts', () => {
        const onScroll = vi.fn()
        make(onScroll)
        bar.update(-250, 500)
        pointer(thumbOf(), 'pointerdown', 200)
        pointer(bar.element, 'pointermove', 225)
        expect(onScroll).toHaveBeenLastCalledWith(-300)
    })

    it('jumps to the clicked point on the track', () => {
        const onScroll = vi.fn()
        make(onScroll)
        bar.update(0, 500)
        pointer(bar.element, 'pointerdown', 250) // thumb centered at 250 -> progress 0.5
        expect(onScroll).toHaveBeenLastCalledWith(-250)
        pointer(bar.element, 'pointerup', 250)
        pointer(bar.element, 'pointerdown', 499)
        expect(onScroll).toHaveBeenLastCalledWith(-500)
        pointer(bar.element, 'pointerup', 499)
        pointer(bar.element, 'pointerdown', 0)
        expect(onScroll).toHaveBeenLastCalledWith(0)
    })

    it('keeps touches on the bar away from window listeners', () => {
        make()
        const spy = vi.fn()
        window.addEventListener('touchstart', spy)
        thumbOf().dispatchEvent(new Event('touchstart', { bubbles: true }))
        window.removeEventListener('touchstart', spy)
        expect(spy).not.toHaveBeenCalled()
    })

    it('destroy() removes the element', () => {
        make()
        bar.destroy()
        expect(document.body.contains(bar.element)).toBe(false)
    })
})
