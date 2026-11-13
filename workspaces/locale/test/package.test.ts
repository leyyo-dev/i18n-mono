import { describe, expect, it } from 'vitest';

describe('[2.1] package', () => {
  it('[2.1.1] loads', async () => {
    await expect(import('@leyyo/i18n-locale')).resolves.toBeDefined();
  });
});
