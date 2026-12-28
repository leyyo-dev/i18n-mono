import { afterAll, describe, test } from 'vitest';
import { testMatch } from '@leyyo/core/testing';
import { config, envSource, testResets } from '@leyyo/core';
import { CacheMemory } from '@leyyo/cache/testing';
import type { I18nDoc } from '@leyyo/i18n';
import { i18nClient, type I18nReader } from '@leyyo/i18n-client';
import { i18nReaderOf } from '@leyyo/i18n-client/testing';
import { i18nCacheOf } from '@leyyo/i18n-cache';

const source = envSource({ env: {} });

/** A reader that counts its catalog reads. */
const readerOf = (calls: string[]): I18nReader =>
  i18nReaderOf({
    catalogs: (names) => {
      calls.push(names.join(','));
      return Promise.resolve(
        Object.fromEntries(
          names
            .filter((n) => n !== 'company.none')
            .map((n): [string, I18nDoc] => [n, { a: { tr: n } }]),
        ),
      );
    },
  });

afterAll(async () => {
  await testResets.$testRun();
});

describe('the shared cache', () => {
  test('[i18n-t57] another pod reads from the shared cache; a change clears it there too', async () => {
    config.load({ sources: [source] });
    const shared = CacheMemory.create('texts').configure({}).attach();
    await shared.connect();
    const calls: string[] = [];
    i18nClient.configure({ mode: 'server', reader: readerOf(calls), cache: i18nCacheOf('texts') });
    await i18nClient.catalogValues(['company.a', 'company.none'], { tenant: ['acme'] });
    // A second pod: an empty local cache over the same shared one.
    i18nClient.$testReset();
    i18nClient.configure({ mode: 'server', reader: readerOf(calls), cache: i18nCacheOf(shared) });
    testMatch.same(
      await i18nClient.catalogValues(['company.a', 'company.none'], { tenant: ['acme'] }),
      {
        'company.a': { a: { tr: 'company.a' } },
      },
    );
    testMatch.same(calls, ['company.a,company.none']);
    await i18nClient.applyCatalogs({ catalogs: { 'company.a': { a: { tr: 'new' } } } });
    i18nClient.$testReset();
    i18nClient.configure({ mode: 'server', reader: readerOf(calls), cache: i18nCacheOf(shared) });
    testMatch.same(await i18nClient.catalogValues(['company.a'], {}), {
      'company.a': { a: { tr: 'new' } },
    });
    await i18nClient.catalogValues(['company.a'], { tenant: ['acme'] });
    testMatch.same(calls, ['company.a,company.none', 'company.a']);
    await shared.close();
  });
});
