# Contributing

```sh
npm ci
npm test
npm run lint && npm run typecheck
npm run build && npm run size && npm run smoke
```

- Source lives in `src/`, tests in `test/` (Vitest + happy-dom) and import from `src/`.
- Add a test for every bug fix or option.
- Keep the gzipped IIFE build under the budget in `scripts/size.mjs`.
- Note user-visible changes in `CHANGELOG.md`.
