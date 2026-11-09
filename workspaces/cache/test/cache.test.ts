import { afterAll, describe, expect, it } from 'vitest';
import { config, testResets, type ConfigSource } from '@leyyo/core';
import { CacheMemory } from '@leyyo/cache/testing';
import type { TextDoc } from '@leyyo/i18n';
import { textClient, type TextReader } from '@leyyo/i18n-client';
import { textCacheOf } from '@leyyo/i18n-cache';

const source: ConfigSource = { name: 'test', keys: () => [], get: () => undefined };

/** A reader that counts its catalog reads. */
const readerOf = (calls: string[]): TextReader => ({
  languages: () =>
    Promise.resolve({ publishable: ['tr', 'en'] as const, default: 'en' as const, aliases: {} }),
  bundles: () => Promise.resolve({}),
  catalogs: (names) => {
    calls.push(names.join(','));
    return Promise.resolve(
      Object.fromEntries(
        names
          .filter((n) => n !== 'company.none')
          .map((n): [string, TextDoc] => [n, { a: { tr: n } }]),
      ),
    );
  },
  catalogTexts: () => Promise.resolve({}),
  resources: () => Promise.resolve({}),
  resourceTexts: () => Promise.resolve({}),
});

afterAll(async () => {
  await testResets.$testRun();
});

describe('[1.1] the shared cache', () => {
  it('[1.1.1] another pod reads from the shared cache; a change clears it there too', async () => {
    config.load({ sources: [source] });
    const shared = CacheMemory.create('texts').configure({}).attach();
    await shared.connect();
    const calls: string[] = [];
    textClient.configure({ mode: 'server', reader: readerOf(calls), cache: textCacheOf('texts') });
    await textClient.catalogValues(['company.a', 'company.none'], { tenant: ['acme'] });
    // A second pod: an empty local cache over the same shared one.
    textClient.$testReset();
    textClient.configure({ mode: 'server', reader: readerOf(calls), cache: textCacheOf(shared) });
    expect(
      await textClient.catalogValues(['company.a', 'company.none'], { tenant: ['acme'] }),
    ).toEqual({
      'company.a': { a: { tr: 'company.a' } },
    });
    expect(calls).toEqual(['company.a,company.none']);
    await textClient.applyCatalogs({ catalogs: { 'company.a': { a: { tr: 'new' } } } });
    textClient.$testReset();
    textClient.configure({ mode: 'server', reader: readerOf(calls), cache: textCacheOf(shared) });
    expect(await textClient.catalogValues(['company.a'], {})).toEqual({
      'company.a': { a: { tr: 'new' } },
    });
    await textClient.catalogValues(['company.a'], { tenant: ['acme'] });
    expect(calls).toEqual(['company.a,company.none', 'company.a']);
    await shared.close();
  });
});
