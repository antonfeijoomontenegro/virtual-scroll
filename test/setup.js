// happy-dom does not declare touch support on document; browsers with touch do.
if (typeof document !== 'undefined' && !('ontouchstart' in document)) {
    document.ontouchstart = null
}
