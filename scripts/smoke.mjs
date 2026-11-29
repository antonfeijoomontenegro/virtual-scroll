// Verifies the built package can be consumed as ESM, CJS and a classic <script>.
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { readFileSync } from 'node:fs'
import vm from 'node:vm'

const require = createRequire(import.meta.url)
const esm = (await import('virtual-scroll')).default
const cjs = require('virtual-scroll').default
const named = await import('virtual-scroll')
for (const name of [
    'VirtualScroll',
    'VirtualSticky',
    'VirtualScrollbar',
    'NativeScroll'
]) {
    assert.equal(typeof named[name], 'function', `ESM export ${name}`)
}
const legacy = require('virtual-scroll/lib/virtualscroll.js')
assert.equal(require('virtual-scroll').VirtualScroll, cjs, 'CJS named export')
assert.equal(typeof esm, 'function', 'ESM default export')
assert.equal(typeof cjs, 'function', 'CJS default export')
assert.equal(typeof legacy, 'function', 'legacy lib path is the class')

const ctx = vm.createContext({})
vm.runInContext(readFileSync('dist/virtual-scroll.umd.js', 'utf8'), ctx)
assert.equal(typeof ctx.VirtualScroll, 'function', 'global VirtualScroll')
assert.equal(
    typeof ctx.VirtualScroll.Sticky,
    'function',
    'global VirtualScroll.Sticky'
)
assert.equal(
    typeof ctx.VirtualScroll.Scrollbar,
    'function',
    'global VirtualScroll.Scrollbar'
)

// SSR: instantiating without a DOM must not throw
const v = new esm()
v.on(() => {})
v.destroy()
console.log('smoke ok')
