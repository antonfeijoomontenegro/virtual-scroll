// @vitest-environment node
import { it, expect } from 'vitest'

// B18
it('can be imported and instantiated without a DOM', async () => {
    const { default: VirtualScroll } = await import('../src/index')
    const v = new VirtualScroll()
    v.on(() => {})
    v.destroy()
    expect(v).toBeDefined()
})
