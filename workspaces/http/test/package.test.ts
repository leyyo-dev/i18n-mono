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

describe('[1.3] answers of the text server', () => {
  test('[1.3.1] an answer that is no record of texts is an HttpClientBodyError, never a native error', async () => {
    const { provider } = await import('@leyyo/core');
    const { HttpClient, HttpClientBodyError } = await import('@leyyo/http');
    const { MemoryHttpClientProvider } = await import('@leyyo/http/testing');
    const { httpTextReader } = await import('@leyyo/i18n-http');
    let body = 'null';
    MemoryHttpClientProvider.create()
      .client({ timeoutMs: 1000 })
      .handle(() => ({
        status: 200,
        headers: { 'content-type': 'application/json' },
        body: new TextEncoder().encode(body),
      }))
      .attach();
    try {
      const reader = httpTextReader(new HttpClient({ baseUrl: 'http://texts' }));
      for (const given of ['null', '"leyyo.core.PlainText"', '[1]']) {
        body = given;
        await assert.rejects(reader.catalogs(['a'], {}), HttpClientBodyError);
        await assert.rejects(reader.resources('order', ['k'], {}), HttpClientBodyError);
        await assert.rejects(reader.languages(), HttpClientBodyError);
      }
      body = '{"publishable":["en"],"default":"en"}';
      testMatch.like(await reader.languages(), { default: 'en' });
      body = '{"a":{"en":{"x":"y"}}}';
      testMatch.like(await reader.catalogs(['a'], {}), { a: { en: { x: 'y' } } });
    } finally {
      provider.$testClear('http-client');
    }
  });
});
