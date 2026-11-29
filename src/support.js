export function getSupport() {
    if (typeof window === 'undefined' || typeof document === 'undefined') {
        return {
            hasWheelEvent: false,
            hasMouseWheelEvent: false,
            hasTouch: false,
            hasKeyDown: false
        }
    }

    return {
        hasWheelEvent: 'onwheel' in document,
        hasMouseWheelEvent: 'onmousewheel' in document,
        hasTouch: 'ontouchstart' in document,
        hasKeyDown: 'onkeydown' in document
    }
}
