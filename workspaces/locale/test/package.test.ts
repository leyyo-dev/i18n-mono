import { describe, expect, it } from 'vitest';

describe('[2.1] package', () => {
  it('[2.1.1] loads, with its HTTP entry', async () => {
    await expect(import('@leyyo/i18n-locale')).resolves.toBeDefined();
    await expect(import('@leyyo/i18n-locale/http')).resolves.toHaveProperty('HttpLocale');
  });
});
