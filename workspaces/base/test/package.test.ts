import { describe, test } from 'vitest';
import { strict as assert } from 'node:assert';
import { testMatch } from '@leyyo/core/testing';

describe('package', () => {
  test('[i18n-t48] loads', async () => {
    assert.notEqual(await import('@leyyo/i18n'), undefined);
  });
});

describe('headers', () => {
  test('[i18n-t49] an API key goes in Api-Key; a header the channel writes is refused', async () => {
    const { i18nHttpAuth } = await import('@leyyo/i18n');
    const { DeveloperError } = await import('@leyyo/core');
    testMatch.same(await i18nHttpAuth.resolve(i18nHttpAuth.apiKey('k1')), { 'Api-Key': 'k1' });
    testMatch.same(await i18nHttpAuth.resolve(i18nHttpAuth.apiKey(() => 'k2', 'Service-Key')), {
      'Service-Key': 'k2',
    });
    testMatch.same(await i18nHttpAuth.resolve(undefined), {});
    await assert.rejects(
      i18nHttpAuth.resolve(() => ({ 'Content-Type': 'text/plain' })),
      DeveloperError,
    );
  });
});
