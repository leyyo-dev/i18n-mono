import { describe, test, vi } from 'vitest';
import { strict as assert } from 'node:assert';
import { DeveloperError, packageGuard } from '@leyyo/core';
import { testTool } from '@leyyo/core/testing';

/**
 * The guard tests of a package of this repository (`src/guard.ts`, the first import of its entry
 * point): the package is registered once, and loading a second copy fails with
 * `leyyo.core.package.duplicate`. `file` is the number of the test file.
 * `guardSuite(2, '@leyyo/i18n-cache', () => import('@leyyo/i18n-cache'))`.
 */
export function guardSuite(file: number, packageName: string, load: () => Promise<unknown>): void {
  describe(`[${String(file)}.1] one copy per process`, () => {
    test(`[${String(file)}.1.1] the package is registered`, async () => {
      await load();
      assert.equal(packageGuard.has(packageName), true);
    });

    test(`[${String(file)}.1.2] loading a second copy throws a duplicate-package error with its name`, async () => {
      await load();
      vi.resetModules();
      packageGuard.$testReset('@leyyo/core');
      const error = await testTool.rejectionOf(load());
      assert.ok(error instanceof DeveloperError);
      assert.equal(error.code, 'leyyo.core.package.duplicate');
      assert.equal(error.params['packageName'], packageName);
    });
  });
}
