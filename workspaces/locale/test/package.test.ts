import { describe, test } from 'vitest';
import { strict as assert } from 'node:assert';

describe('[2.1] package', () => {
  test('[2.1.1] loads', async () => {
    assert.notEqual(await import('@leyyo/i18n-locale'), undefined);
  });
});
