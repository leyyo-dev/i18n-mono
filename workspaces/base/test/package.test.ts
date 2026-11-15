import { describe, test } from 'vitest';
import { strict as assert } from 'node:assert';
import { testMatch } from '@leyyo/core/testing';

describe('[1.1] package', () => {
  test('[1.1.1] loads', async () => {
    assert.notEqual(await import('@leyyo/i18n'), undefined);
  });
});

describe('[1.2] headers', () => {
  test('[1.2.1] an API key goes in Api-Key; a header the channel writes is refused', async () => {
    const { textHttpAuth } = await import('@leyyo/i18n');
    const { DeveloperError } = await import('@leyyo/core');
    testMatch.same(await textHttpAuth.resolve(textHttpAuth.apiKey('k1')), { 'Api-Key': 'k1' });
    testMatch.same(await textHttpAuth.resolve(textHttpAuth.apiKey(() => 'k2', 'Service-Key')), {
      'Service-Key': 'k2',
    });
    testMatch.same(await textHttpAuth.resolve(undefined), {});
    await assert.rejects(
      textHttpAuth.resolve(() => ({ 'Content-Type': 'text/plain' })),
      DeveloperError,
    );
  });
});
