import { describe, test, vi } from 'vitest';
import { strict as assert } from 'node:assert';
import { DeveloperError, packageGuard } from '@leyyo/core';
import { testTool } from '@leyyo/core/testing';

/**
 * The guard tests of a package of this repository (`src/guard.ts`, the first import of its entry
 * point): the package is registered once, and loading a second copy fails with
 * `leyyo.core.package.duplicate`. `_file`, the number of the test file, is kept for the callers.
 * `guardSuite(2, '@leyyo/i18n-cache', () => import('@leyyo/i18n-cache'))`.
 */
export function guardSuite(_file: number, packageName: string, load: () => Promise<unknown>): void {
  describe(`one copy per process`, () => {
    test(`[i18n-t31] the package is registered`, async () => {
      await load();
      assert.equal(packageGuard.has(packageName), true);
    });

    test(`[i18n-t32] loading a second copy throws a duplicate-package error with its name`, async () => {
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
