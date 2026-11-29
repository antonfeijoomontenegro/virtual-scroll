export function wheel(target, init = {}) {
    const e = new WheelEvent('wheel', {
        bubbles: true,
        cancelable: true,
        ...init
    })
    // happy-dom's WheelEvent drops modifier keys
    if (init.ctrlKey) Object.defineProperty(e, 'ctrlKey', { value: true })
    target.dispatchEvent(e)
    return e
}

export function touch(target, type, x, y, init = {}) {
    const e = new Event(type, { bubbles: true, cancelable: true })
    const t = { identifier: 0, pageX: x, pageY: y, clientX: x, clientY: y }
    Object.defineProperty(e, 'targetTouches', {
        value: type === 'touchend' ? [] : [t]
    })
    Object.defineProperty(e, 'changedTouches', { value: [t] })
    Object.assign(e, init)
    target.dispatchEvent(e)
    return e
}

export function key(code, init = {}, target = document) {
    const e = new KeyboardEvent('keydown', {
        bubbles: true,
        cancelable: true,
        key: code,
        ...init
    })
    target.dispatchEvent(e)
    return e
}

export function collect(vs) {
    const events = []
    vs.on((e) => events.push(e))
    return events
}
