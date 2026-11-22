import { describe, test } from 'vitest';
import { strict as assert } from 'node:assert';

describe('package', () => {
  test('[i18n-t122] loads', async () => {
    assert.notEqual(await import('@leyyo/i18n-locale'), undefined);
  });
});
