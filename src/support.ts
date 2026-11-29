export interface Support {
    hasWheelEvent: boolean
    hasTouch: boolean
    hasKeyDown: boolean
}

export function getSupport(): Support {
    if (typeof window === 'undefined' || typeof document === 'undefined') {
        return {
            hasWheelEvent: false,
            hasTouch: false,
            hasKeyDown: false
        }
    }

    return {
        hasWheelEvent: 'onwheel' in document,
        hasTouch: 'ontouchstart' in document,
        hasKeyDown: 'onkeydown' in document
    }
}
