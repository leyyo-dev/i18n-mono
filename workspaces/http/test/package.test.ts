import { describe, expect, it } from 'vitest';

describe('[1.1] package', () => {
  it('[1.1.1] loads; reading and sending are tested end to end in @leyyo/i18n-webhook', async () => {
    const http = await import('@leyyo/i18n-http');
    expect(typeof http.httpTextReader('texts').catalogs).toBe('function');
    expect(typeof http.httpTextSender('texts').send).toBe('function');
  });
});

describe('[1.2] headers', () => {
  it('[1.2.1] an API key goes in Api-Key; a header the channel writes is refused', async () => {
    const { textHttpAuth } = await import('@leyyo/i18n-http');
    const { DeveloperError } = await import('@leyyo/core');
    expect(await textHttpAuth.resolve(textHttpAuth.apiKey('k1'))).toEqual({ 'Api-Key': 'k1' });
    expect(await textHttpAuth.resolve(textHttpAuth.apiKey(() => 'k2', 'Service-Key'))).toEqual({
      'Service-Key': 'k2',
    });
    expect(await textHttpAuth.resolve(undefined)).toEqual({});
    await expect(
      textHttpAuth.resolve(() => ({ 'Content-Type': 'text/plain' })),
    ).rejects.toBeInstanceOf(DeveloperError);
  });
});
