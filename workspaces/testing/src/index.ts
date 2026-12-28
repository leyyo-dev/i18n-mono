// The shared tests of the i18n packages. They need Vitest, so they live in this test-only
// package (a dev dependency), never in a production one.
import './leyyo/guard.ts';

export { guardSuite } from './guard-suite.ts';
