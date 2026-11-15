import { describe, test } from 'vitest';
import { strict as assert } from 'node:assert';
import { testMatch } from '@leyyo/core/testing';

describe('[1.1] package', () => {
  test('[1.1.1] loads; reading and sending are tested end to end in @leyyo/i18n-webhook', async () => {
    const http = await import('@leyyo/i18n-http');
    assert.equal(typeof http.httpTextReader('texts').catalogs, 'function');
    assert.equal(typeof http.httpTextSender('texts').send, 'function');
  });
});

describe('[1.2] headers', () => {
  test('[1.2.2] come from textHttpAuth of the base @leyyo/i18n; the channel does not export it', async () => {
    const http: Record<string, unknown> = await import('@leyyo/i18n-http');
    const { textHttpAuth } = await import('@leyyo/i18n');
    assert.equal(http['textHttpAuth'], undefined);
    testMatch.same(await textHttpAuth.resolve(textHttpAuth.apiKey('k1')), { 'Api-Key': 'k1' });
  });
});
