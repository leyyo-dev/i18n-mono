import { afterAll, describe, test } from 'vitest';
import { testMatch } from '@leyyo/core/testing';
import { config, envSource, testResets } from '@leyyo/core';
import { CacheMemory } from '@leyyo/cache/testing';
import type { TextDoc } from '@leyyo/i18n';
import { textClient, type TextReader } from '@leyyo/i18n-client';
import { textReaderOf } from '@leyyo/i18n-client/testing';
import { textCacheOf } from '@leyyo/i18n-cache';

const source = envSource({ env: {} });

/** A reader that counts its catalog reads. */
const readerOf = (calls: string[]): TextReader =>
  textReaderOf({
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
  });

afterAll(async () => {
  await testResets.$testRun();
});

describe('[1.1] the shared cache', () => {
  test('[1.1.1] another pod reads from the shared cache; a change clears it there too', async () => {
    config.load({ sources: [source] });
    const shared = CacheMemory.create('texts').configure({}).attach();
    await shared.connect();
    const calls: string[] = [];
    textClient.configure({ mode: 'server', reader: readerOf(calls), cache: textCacheOf('texts') });
    await textClient.catalogValues(['company.a', 'company.none'], { tenant: ['acme'] });
    // A second pod: an empty local cache over the same shared one.
    textClient.$testReset();
    textClient.configure({ mode: 'server', reader: readerOf(calls), cache: textCacheOf(shared) });
    testMatch.same(
      await textClient.catalogValues(['company.a', 'company.none'], { tenant: ['acme'] }),
      {
        'company.a': { a: { tr: 'company.a' } },
      },
    );
    testMatch.same(calls, ['company.a,company.none']);
    await textClient.applyCatalogs({ catalogs: { 'company.a': { a: { tr: 'new' } } } });
    textClient.$testReset();
    textClient.configure({ mode: 'server', reader: readerOf(calls), cache: textCacheOf(shared) });
    testMatch.same(await textClient.catalogValues(['company.a'], {}), {
      'company.a': { a: { tr: 'new' } },
    });
    await textClient.catalogValues(['company.a'], { tenant: ['acme'] });
    testMatch.same(calls, ['company.a,company.none', 'company.a']);
    await shared.close();
  });
});
