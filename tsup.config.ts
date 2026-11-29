import { defineConfig } from 'tsup'

export default defineConfig([
    {
        entry: { index: 'src/index.ts', legacy: 'src/legacy.ts' },
        format: ['esm', 'cjs'],
        dts: true,
        sourcemap: true,
        clean: true,
        target: 'es2022',
        cjsInterop: true,
        splitting: true,
        outExtension: ({ format }) => ({
            js: format === 'esm' ? '.mjs' : '.cjs'
        })
    },
    {
        // classic <script> build, also served at the legacy lib/virtualscroll.js path
        entry: { 'virtual-scroll.umd': 'src/index.ts' },
        format: ['iife'],
        globalName: 'VirtualScroll',
        footer: {
            js: 'var __vs=VirtualScroll;VirtualScroll=__vs.default;VirtualScroll.Sticky=__vs.VirtualSticky;VirtualScroll.Scrollbar=__vs.VirtualScrollbar;VirtualScroll.Native=__vs.NativeScroll;VirtualScroll.Pins=__vs.ScrollPins;'
        },
        minify: true,
        sourcemap: true,
        target: 'es2022',
        outExtension: () => ({ js: '.js' })
    }
])
