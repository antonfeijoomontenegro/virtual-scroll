import { readFileSync } from 'node:fs'
import { gzipSync } from 'node:zlib'

const LIMIT = 5120 // bytes (core + optional helpers; the helpers tree-shake in ESM builds), gzipped
const size = gzipSync(readFileSync('dist/virtual-scroll.umd.js')).length
console.log(`virtual-scroll.umd.js: ${size} B gzipped (limit ${LIMIT} B)`)
if (size > LIMIT) {
    console.error('Bundle size budget exceeded')
    process.exit(1)
}
