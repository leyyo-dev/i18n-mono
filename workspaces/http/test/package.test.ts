import { describe, expect, it } from 'vitest';

describe('[1.1] package', () => {
  it('[1.1.1] loads; reading and sending are tested end to end in @leyyo/i18n-webhook', async () => {
    const http = await import('@leyyo/i18n-http');
    expect(typeof http.httpTextReader('texts').catalogs).toBe('function');
    expect(typeof http.httpTextSender('texts').send).toBe('function');
  });
});

describe('[1.2] headers', () => {
  it('[1.2.2] come from textHttpAuth of the base @leyyo/i18n; the channel does not export it', async () => {
    const http: Record<string, unknown> = await import('@leyyo/i18n-http');
    const { textHttpAuth } = await import('@leyyo/i18n');
    expect(http['textHttpAuth']).toBeUndefined();
    expect(await textHttpAuth.resolve(textHttpAuth.apiKey('k1'))).toEqual({ 'Api-Key': 'k1' });
  });
});
