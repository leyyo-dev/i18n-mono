// The shared tests (they need Vitest); `@leyyo/i18n/testing` loads without it, so a script or
// an example can take its memory drivers and helpers next to those of other packages.
export { guardSuite } from './guard-suite.ts';
