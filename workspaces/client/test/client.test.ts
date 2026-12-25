import { afterEach, beforeAll, describe, onTestFinished, test, vi } from 'vitest';
import { strict as assert } from 'node:assert';
import {
  asl,
  config,
  defineAslRules,
  DeveloperError,
  ErrorDef,
  errorTexts,
  hub,
  ServiceUnavailableError,
  UnprocessableContentError,
  type HubTopics,
} from '@leyyo/core';
import { testMatch, testTool } from '@leyyo/core/testing';
import { texts } from '@leyyo/common-i18n';
import { InvalidTextError, type TextDoc, type TextLanguageMap, type TextPlain } from '@leyyo/i18n';
import {
  textClient,
  textHub,
  type TextQuery,
  type TextReader,
  type TextSharedCache,
} from '@leyyo/i18n-client';
import { TextClientConfig } from '@leyyo/i18n-client';
import type { CacheKey, TextCache as TextCacheOfSource } from '../src/text-cache.ts';

// `TextCache` is internal: its tests run on the sources only (see CONTRIBUTING.md). Under `dist` a
// static import would register the package's classes a second time beside the built copy.
const IS_DIST = process.env['LEYYO_TEST_MODE'] === 'dist';
let TextCache: typeof TextCacheOfSource;

beforeAll(async () => {
  if (!IS_DIST) {
    ({ TextCache } = await import('../src/text-cache.ts'));
  }
});

/** A reader over fixed catalogs that counts its calls; `tenant=acme` changes `code`. */
class FakeReader implements TextReader {
  calls: string[] = [];

  languages(): Promise<TextLanguageMap> {
    this.calls.push('languages');
    return Promise.resolve({ publishable: ['tr', 'en'], default: 'en', aliases: { az: 'tr' } });
  }
  readonly catalogsOf: Record<string, Record<string, TextDoc>> = {
    'company.p.web': {
      'company.p.Task#properties': { code: { tr: 'Görev no', en: 'Task no' } },
      'company.p#errors': {
        OrderLockedError: { tr: 'Sipariş {{id}} kilitli', en: 'Order {{id}} is locked' },
      },
      'company.p.TaskStatus': { todo: { tr: 'Yapılacak', en: 'Todo' } },
    },
  };

  bundles(names: readonly string[], variations: TextQuery): Promise<Record<string, TextDoc>> {
    this.calls.push(`bundles ${names.join(',')}`);
    const out: Record<string, TextDoc> = {};
    for (const n of names) {
      for (const [catalog, doc] of Object.entries(this.catalogsOf[n] ?? {})) {
        out[catalog] = this._vary(doc, variations);
      }
    }
    return Promise.resolve(out);
  }

  catalogs(names: readonly string[], variations: TextQuery): Promise<Record<string, TextDoc>> {
    this.calls.push(`catalogs ${names.join(',')} ${JSON.stringify(variations)}`);
    const all = Object.assign({}, ...Object.values(this.catalogsOf)) as Record<string, TextDoc>;
    const out: Record<string, TextDoc> = {};
    for (const n of names) {
      const doc = all[n];
      if (doc !== undefined) {
        out[n] = this._vary(doc, variations);
      }
    }
    return Promise.resolve(out);
  }

  async catalogTexts(
    names: readonly string[],
    language: string,
    variations: TextQuery,
  ): Promise<Record<string, TextPlain>> {
    const docs = await this.catalogs(names, variations);
    return Object.fromEntries(
      Object.entries(docs).map(([n, doc]) => [
        n,
        Object.fromEntries(Object.entries(doc).map(([k, v]) => [k, v[language] ?? ''])),
      ]),
    );
  }

  resources(entity: string, keys: readonly string[]): Promise<Record<string, TextDoc>> {
    this.calls.push(`resources ${entity} ${keys.join(',')}`);
    return Promise.resolve(
      Object.fromEntries(keys.filter((k) => k !== 'none').map((k) => [k, { name: { tr: k } }])),
    );
  }

  resourceTexts(): Promise<Record<string, TextPlain>> {
    return Promise.resolve({});
  }

  private _vary(doc: TextDoc, variations: TextQuery): TextDoc {
    return variations['tenant']?.includes('acme') === true && doc['code'] !== undefined
      ? { ...doc, code: { tr: 'İş no' } }
      : doc;
  }
}

afterEach(() => {
  textClient.$testReset();
});

class TestSite {
  brand = '';
}

const callCtx = defineAslRules<{
  tenant: string;
  site: TestSite;
  email: string;
  apiKey: string;
  userId: string;
}>('test.i18n.CallCtx', {
  tenant: 'leyyo.core.PlainText',
  site: { type: TestSite },
  email: { type: 'leyyo.core.PlainText', pii: true },
  apiKey: { type: 'leyyo.core.PlainText', secret: true },
  userId: { type: 'leyyo.core.PlainText', isUnbounded: true },
});

describe('reads', () => {
  test('[i18n-t58] a bundle is read once, its catalogs kept; a missing one is cached as missing', async () => {
    const reader = new FakeReader();
    textClient.configure({ mode: 'server', reader });
    const first = await textClient.bundleValues(['company.p.web', 'company.none']);
    testMatch.same(Object.keys(first), [
      'company.p.Task#properties',
      'company.p#errors',
      'company.p.TaskStatus',
    ]);
    await textClient.bundleValues(['company.p.web', 'company.none']);
    testMatch.same(await textClient.catalogValues(['company.p.TaskStatus', 'company.x']), {
      'company.p.TaskStatus': { todo: { tr: 'Yapılacak', en: 'Todo' } },
    });
    await textClient.catalogValues(['company.x']);
    testMatch.same(reader.calls, [
      'bundles company.p.web',
      'bundles company.none',
      'catalogs company.x {}',
    ]);
  });

  test('[i18n-t59] variations are part of the key; plain reads are kept apart by language', async () => {
    const reader = new FakeReader();
    textClient.configure({ mode: 'server', reader, variations: () => ({ tenant: ['acme'] }) });
    const acme = await textClient.catalogPlain(['company.p.Task#properties'], 'tr');
    const plain = await textClient.catalogPlain(['company.p.Task#properties'], 'tr', {});
    testMatch.same(acme, { 'company.p.Task#properties': { code: 'İş no' } });
    testMatch.same(plain, { 'company.p.Task#properties': { code: 'Görev no' } });
    await textClient.catalogPlain(['company.p.Task#properties'], 'tr');
    assert.equal(reader.calls.filter((c) => c !== 'languages').length, 2);
  });

  test("[i18n-t142] variations named by the call's fields are read from the call; a call without the field reads without it", async () => {
    const reader = new FakeReader();
    textClient.configure({
      mode: 'server',
      reader,
      variations: { tenant: 'tenant', brand: 'site.brand' },
    });
    const acme = await asl.run('http', async () => {
      callCtx.set('tenant', 'acme');
      return textClient.catalogPlain(['company.p.Task#properties'], 'tr');
    });
    const none = await asl.run('http', () =>
      textClient.catalogPlain(['company.p.Task#properties'], 'tr'),
    );
    testMatch.same(acme, { 'company.p.Task#properties': { code: 'İş no' } });
    testMatch.same(none, { 'company.p.Task#properties': { code: 'Görev no' } });
  });

  test('[i18n-t143] a variation field that is unknown, personal data, a secret or unbounded fails the setup', () => {
    for (const path of ['nothing', 'email', 'apiKey', 'userId']) {
      assert.equal(
        testTool.codeOf(() => {
          textClient.configure({
            mode: 'server',
            reader: new FakeReader(),
            variations: { x: path },
          });
        }),
        'leyyo.i18n.client.invalid-variation-field',
      );
    }
  });

  test('[i18n-t60] concurrent reads of one key go to the server once', async () => {
    const reader = new FakeReader();
    textClient.configure({ mode: 'server', reader });
    await Promise.all([
      textClient.catalogValues(['company.p.TaskStatus']),
      textClient.catalogValues(['company.p.TaskStatus']),
      textClient.resourceValues('company.P', ['1|01', 'none']),
      textClient.resourceValues('company.P', ['1|01']),
    ]);
    testMatch.same(reader.calls, [
      'catalogs company.p.TaskStatus {}',
      'resources company.P 1|01,none',
    ]);
  });
});

describe('changes', () => {
  test('[i18n-t139] a notice by name only clears; a late or repeated one never brings back older texts', async () => {
    const reader = new FakeReader();
    textClient.configure({ mode: 'server', reader });
    const web = reader.catalogsOf['company.p.web'] ?? {};
    const name = 'company.p.Task#properties';
    testMatch.same(await textClient.catalogValues([name], {}), {
      [name]: { code: { tr: 'Görev no', en: 'Task no' } },
    });
    // The server changes the catalog twice; the notice of the first change arrives last.
    web[name] = { code: { tr: 'Kod', en: 'Code' } };
    await textClient.forget({ catalogs: [name] });
    web[name] = { code: { tr: 'Numara', en: 'Number' } };
    await textClient.forget({ catalogs: [name] });
    testMatch.same(await textClient.catalogValues([name], {}), {
      [name]: { code: { tr: 'Numara', en: 'Number' } },
    });
    await textClient.forget({ catalogs: [name] });
    await textClient.forget({ catalogs: [name] });
    testMatch.same(await textClient.catalogValues([name], {}), {
      [name]: { code: { tr: 'Numara', en: 'Number' } },
    });
  });

  test('[i18n-t61] a change is kept as the read without variations and clears the others', async () => {
    const reader = new FakeReader();
    textClient.configure({ mode: 'server', reader });
    const names: string[][] = [];
    textClient.onChange((n) => {
      names.push([...n]);
    });
    await textClient.catalogValues(['company.p.Task#properties'], { tenant: ['acme'] });
    await textClient.applyCatalogs({
      catalogs: { 'company.p.Task#properties': { code: { tr: 'Kod', en: 'Code' } } },
    });
    testMatch.same(await textClient.catalogValues(['company.p.Task#properties'], {}), {
      'company.p.Task#properties': { code: { tr: 'Kod', en: 'Code' } },
    });
    await textClient.catalogValues(['company.p.Task#properties'], { tenant: ['acme'] });
    assert.equal(reader.calls.filter((c) => c.includes('acme')).length, 2);
    await textClient.applyCatalogs({ catalogs: { 'company.p.Task#properties': {} } });
    testMatch.same(await textClient.catalogValues(['company.p.Task#properties'], {}), {});
    await textClient.applyBundle({ bundle: 'company.p.web', catalogs: ['company.p.TaskStatus'] });
    testMatch.same(await textClient.bundleCatalogs('company.p.web'), ['company.p.TaskStatus']);
    testMatch.same(names, [
      ['company.p.Task#properties'],
      ['company.p.Task#properties'],
      ['company.p.web'],
    ]);
  });

  test('[i18n-t62] a source gives the bundles by language for common-i18n', async () => {
    textClient.configure({ mode: 'server', reader: new FakeReader() });
    testMatch.same(await textClient.source(['company.p.web']).load(), {
      tr: {
        'company.p.Task': { property: { code: 'Görev no' } },
        'company.p.error': { OrderLockedError: 'Sipariş {{id}} kilitli' },
        'company.p.TaskStatus': { todo: 'Yapılacak' },
      },
      en: {
        'company.p.Task': { property: { code: 'Task no' } },
        'company.p.error': { OrderLockedError: 'Order {{id}} is locked' },
        'company.p.TaskStatus': { todo: 'Todo' },
      },
    });
  });
  test('[i18n-t63] a source keeps the names of the server as keys, never reaching the prototype', async () => {
    const reader = new FakeReader();
    reader.catalogsOf['company.p.web'] = {
      'company.p.Polluted': JSON.parse('{"k":{"__proto__":"x"}}') as TextDoc,
    };
    textClient.configure({ mode: 'server', reader });
    try {
      const loaded = await textClient.source(['company.p.web']).load();
      assert.equal(({} as Record<string, unknown>)['company.p.Polluted'], undefined);
      testMatch.same(loaded['__proto__']?.['company.p.Polluted'], { k: 'x' });
    } finally {
      delete (Object.prototype as Record<string, unknown>)['company.p.Polluted'];
    }
  });

  test('[i18n-t64] a malformed change is refused with InvalidTextError and nothing is applied', async () => {
    const reader = new FakeReader();
    textClient.configure({ mode: 'server', reader });
    const bad: unknown[] = [{ catalogs: { 'company.p.Task#properties': null } }, {}];
    for (const change of bad) {
      await assert.rejects(
        textClient.applyCatalogs(change as Parameters<typeof textClient.applyCatalogs>[0]),
        InvalidTextError,
      );
    }
    await assert.rejects(
      textClient.applyCatalogs({
        catalogs: JSON.parse('{"company.p.Task#properties":{"k":{"__proto__":"x"}}}') as Record<
          string,
          TextDoc
        >,
      }),
      InvalidTextError,
    );
    await assert.rejects(
      textClient.applyResources({
        entity: 'company.P',
        values: { '1': null as unknown as TextDoc },
      }),
      InvalidTextError,
    );
    await assert.rejects(
      textClient.applyBundle({ bundle: 'company.p.web' } as Parameters<
        typeof textClient.applyBundle
      >[0]),
      InvalidTextError,
    );
    testMatch.same(await textClient.catalogValues(['company.p.Task#properties'], {}), {
      'company.p.Task#properties': { code: { tr: 'Görev no', en: 'Task no' } },
    });
  });
});

describe('modes and setup', () => {
  test('[i18n-t65] the wrong mode, a missing setup or sender and a reserved dimension are refused', async () => {
    const keyOf = (e: unknown): string => (e as DeveloperError).message;
    await assert.rejects(textClient.catalogValues(['a.b']), DeveloperError);
    textClient.configure({ mode: 'app', reader: new FakeReader() });
    const wrong = await testTool.rejectionOf(textClient.resourceValues('company.P', ['1']));
    assert.ok(wrong instanceof DeveloperError);
    const sent: unknown[] = [];
    await assert.rejects(
      textClient.sendResource('company.P', '1', { name: { tr: 'A' } }),
      DeveloperError,
    );
    textClient.configure({
      mode: 'app',
      reader: new FakeReader(),
      sender: {
        send: (r) => {
          sent.push(r);
          return Promise.resolve();
        },
      },
    });
    await textClient.sendResource('company.P', '1', { name: { tr: 'A' } });
    testMatch.same(sent, [{ entity: 'company.P', key: '1', values: { name: { tr: 'A' } } }]);
    const reserved = await testTool.rejectionOf(
      textClient.catalogValues(['a.b'], { names: ['x'] }),
    );
    assert.ok(reserved instanceof DeveloperError);
    assert.equal(typeof keyOf(reserved), 'string');
    assert.throws(() => {
      textClient.configure({ mode: 'none' as 'app', reader: new FakeReader() });
    }, DeveloperError);
  });
});

describe('languages', () => {
  test('[i18n-t66] a plain read takes the language as the server does; aliases share the cache', async () => {
    const reader = new FakeReader();
    textClient.configure({ mode: 'server', reader });
    const tr = await textClient.catalogPlain(['company.p.TaskStatus'], 'tr', {});
    const az = await textClient.catalogPlain(['company.p.TaskStatus'], 'az-AZ', {});
    const unknown = await textClient.catalogPlain(['company.p.TaskStatus'], 'foobar', {});
    testMatch.same(az, tr);
    testMatch.same(unknown, { 'company.p.TaskStatus': { todo: 'Todo' } });
    assert.equal(reader.calls.filter((c) => c === 'languages').length, 1);
    assert.equal(reader.calls.filter((c) => c.startsWith('catalogs')).length, 2);
  });
});

describe('the texts of common-i18n', () => {
  test('[i18n-t67] catalogs become txt roots; a live source loads the changed error texts again', async () => {
    @ErrorDef({ fqn: 'company.p.OrderLockedError', message: 'order locked' })
    class OrderLockedError extends UnprocessableContentError {}
    textClient.configure({ mode: 'server', reader: new FakeReader() });
    texts.useRemote(textClient.source(['company.p.web'], { isLive: true }));
    onTestFinished(() => {
      texts.$testReset();
    });
    await texts.loadRemote();
    assert.equal(errorTexts.localize(new OrderLockedError({ id: 7 }), 'tr'), 'Sipariş 7 kilitli');
    assert.equal(texts.find('company.p.Task', 'property.code', { language: 'en' }), 'Task no');
    assert.equal(texts.find('company.p.TaskStatus', 'todo', { language: 'en' }), 'Todo');
    await textClient.applyCatalogs({
      catalogs: { 'company.p#errors': { OrderLockedError: { tr: 'Sipariş {{id}} başkasında' } } },
    });
    await vi.waitFor(() => {
      assert.equal(
        errorTexts.localize(new OrderLockedError({ id: 7 }), 'tr'),
        'Sipariş 7 başkasında',
      );
    });
    await textClient.applyCatalogs({ catalogs: { 'company.other#errors': {} } });
  });

  test('[i18n-t68] a source that is not live is loaded only on demand', async () => {
    const reader = new FakeReader();
    textClient.configure({ mode: 'server', reader });
    const source = textClient.source(['company.p.web']);
    assert.equal('watch' in source, false);
    const stop = textClient.onChange(() => {
      throw new Error('never');
    });
    stop();
    await textClient.applyCatalogs({ catalogs: { 'company.p.TaskStatus': {} } });
  });
});

describe('through the hub', () => {
  test('[i18n-t69] a live source needs its catalogs from the hub and loads the texts again on a change', async () => {
    @ErrorDef({ fqn: 'company.q.OrderLockedError', message: 'order locked' })
    class OrderLockedError extends UnprocessableContentError {}
    let deliver:
      ((topic: string, key: string | undefined, data: unknown) => Promise<void>) | undefined;
    let subscribed: readonly string[] = [];
    const topics: HubTopics = {
      subscribe: (list, handler) => {
        subscribed = list;
        deliver = handler;
        return Promise.resolve(() => Promise.resolve());
      },
    };
    const reader = new FakeReader();
    reader.catalogsOf['company.q.web'] = {
      'company.q#errors': { OrderLockedError: { en: 'Order {{id}} is locked' } },
    };
    textClient.configure({ mode: 'server', reader });
    hub.useTopics(topics);
    await hub.start();
    onTestFinished(async () => {
      texts.$testReset();
      await hub.stop();
      hub.$testReset();
    });
    texts.useRemote(textClient.source(['company.q.web'], { isLive: true }));
    await texts.loadRemote();
    await vi.waitFor(() => {
      assert.ok(subscribed.includes('company.q.errors.i18n-catalog-changed'));
    });
    assert.ok(subscribed.includes('company.q.web.i18n-bundle-changed'));
    assert.equal(errorTexts.localize(new OrderLockedError({ id: 3 }), 'en'), 'Order 3 is locked');
    await deliver?.('company.q.errors.i18n-catalog-changed', 'company.q#errors', {
      catalogs: { 'company.q#errors': { OrderLockedError: { en: 'Order {{id}} is held' } } },
    });
    await vi.waitFor(() => {
      assert.equal(errorTexts.localize(new OrderLockedError({ id: 3 }), 'en'), 'Order 3 is held');
    });
  });
});

describe('a live source that goes away', () => {
  test('[i18n-t144] a listening that cannot stop is logged, never an unhandled rejection (i18n-3)', async () => {
    const unhandled: unknown[] = [];
    const onUnhandled = (e: unknown): void => {
      unhandled.push(e);
    };
    process.on('unhandledRejection', onUnhandled);
    onTestFinished(() => {
      process.off('unhandledRejection', onUnhandled);
    });
    vi.spyOn(textHub, 'listenBundles').mockResolvedValue({
      stop: () => Promise.reject(new Error('the hub is gone')),
    });
    const source = textClient.source(['company.r.web'], { isLive: true });
    const stop = source.watch?.(() => undefined);
    assert.ok(stop !== undefined);
    stop();
    await testTool.settle(20);
    assert.equal(unhandled.length, 0);
  });
});

describe('malformed messages', () => {
  test('[i18n-t70] the hub drops a malformed message with a warning; the next valid one is applied', async () => {
    let deliver:
      ((topic: string, key: string | undefined, data: unknown) => Promise<void>) | undefined;
    const topics: HubTopics = {
      subscribe: (_list, handler) => {
        deliver = handler;
        return Promise.resolve(() => Promise.resolve());
      },
    };
    const heard: unknown[] = [];
    textClient.configure({ mode: 'server', reader: new FakeReader() });
    hub.useTopics(topics);
    await hub.start();
    const listening = await textHub.listenCatalogs(['company.p.TaskStatus'], (c) => {
      heard.push(c);
    });
    onTestFinished(async () => {
      await listening.stop();
      await hub.stop();
      hub.$testReset();
    });
    await vi.waitFor(() => {
      assert.notEqual(deliver, undefined);
    });
    const topic = 'company.p.task-status.i18n-catalog-changed';
    // Without a writer the logger of leyyo/core writes to the console: the drop is a warning.
    const warned = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const failed = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    onTestFinished(() => {
      warned.mockRestore();
      failed.mockRestore();
    });
    await deliver?.(topic, 'company.p.TaskStatus', {});
    await deliver?.(topic, 'company.p.TaskStatus', { catalogs: { 'company.p.TaskStatus': null } });
    const lines = [...warned.mock.calls, ...failed.mock.calls].map((c) => String(c[0])).join('');
    assert.equal(lines.split('a malformed text change was dropped').length, 3);
    assert.ok(!lines.includes('a hub topic listener failed'));
    testMatch.same(heard, []);
    await deliver?.(topic, 'company.p.TaskStatus', {
      catalogs: { 'company.p.TaskStatus': { todo: { en: 'To do' } } },
    });
    testMatch.same(heard, [{ 'company.p.TaskStatus': { todo: { en: 'To do' } } }]);
  });
});

describe('the text cache', () => {
  /** A shared cache in memory that can fail its writes, its reads, or its clears. */
  class FakeShared implements TextSharedCache {
    readonly values = new Map<string, string>();
    readonly sets = new Map<string, Set<string>>();
    shouldFail = false;
    shouldFailReads = false;
    shouldFailClears = false;

    async getMany(keys: readonly string[]): Promise<(string | undefined)[]> {
      await Promise.resolve();
      if (this.shouldFailReads) {
        throw new ServiceUnavailableError();
      }
      return keys.map((k) => this.values.get(k));
    }
    async setMany(entries: readonly (readonly [string, string])[]): Promise<void> {
      await Promise.resolve();
      if (this.shouldFail) {
        throw new ServiceUnavailableError();
      }
      for (const [k, v] of entries) {
        this.values.set(k, v);
      }
    }
    async delete(keys: readonly string[]): Promise<number> {
      await Promise.resolve();
      if (this.shouldFailClears) {
        throw new ServiceUnavailableError();
      }
      keys.forEach((k) => {
        this.values.delete(k);
        this.sets.delete(k);
      });
      return keys.length;
    }
    addToSet(key: string, members: readonly string[]): Promise<void> {
      const set = this.sets.get(key) ?? new Set<string>();
      members.forEach((m) => set.add(m));
      this.sets.set(key, set);
      return Promise.resolve();
    }
    async members(key: string): Promise<string[]> {
      await Promise.resolve();
      if (this.shouldFailClears) {
        throw new ServiceUnavailableError();
      }
      return [...(this.sets.get(key) ?? [])];
    }
  }

  const keyOf = (key: string): CacheKey => ({ key, subject: 'catalog' });

  /** Collects the unhandled rejections while `work` runs and a moment after it. */
  const unhandledOf = async (work: () => Promise<void>): Promise<unknown[]> => {
    const unhandled: unknown[] = [];
    const onUnhandled = (e: unknown): void => {
      unhandled.push(e);
    };
    process.on('unhandledRejection', onUnhandled);
    try {
      await work();
      await testTool.settle(20);
    } finally {
      process.off('unhandledRejection', onUnhandled);
    }
    return unhandled;
  };

  test.skipIf(IS_DIST)(
    '[i18n-t71] overlapping reads whose fetches fail leave no rejection unhandled',
    async () => {
      const textCache = new TextCache(undefined);
      let failSlow: (e: unknown) => void = () => undefined;
      const unhandled = await unhandledOf(async () => {
        // The first read fetches a and b; the second joins b and fetches c itself, which fails first.
        const first = testTool.rejectionOf(
          textCache.read(
            [keyOf('a'), keyOf('b')],
            () =>
              new Promise<ReadonlyMap<string, string>>((_resolve, reject) => {
                failSlow = reject;
              }),
          ),
        );
        const second = testTool.rejectionOf(
          textCache.read([keyOf('b'), keyOf('c')], () =>
            Promise.reject(new ServiceUnavailableError()),
          ),
        );
        await testTool.settle(10);
        failSlow(new ServiceUnavailableError());
        assert.ok((await second) instanceof ServiceUnavailableError);
        assert.ok((await first) instanceof ServiceUnavailableError);
      });
      testMatch.same(unhandled, []);
    },
  );

  test.skipIf(IS_DIST)(
    '[i18n-t72] overlapping reads whose shared cache fails its writes get their texts and leave no rejection unhandled',
    async () => {
      const shared = new FakeShared();
      shared.shouldFail = true;
      const textCache = new TextCache(shared);
      let answerSlow: (found: ReadonlyMap<string, string>) => void = () => undefined;
      const unhandled = await unhandledOf(async () => {
        const first = textCache.read(
          [keyOf('a'), keyOf('b')],
          () =>
            new Promise<ReadonlyMap<string, string>>((resolve) => {
              answerSlow = resolve;
            }),
        );
        await testTool.settle();
        const second = textCache.read([keyOf('b'), keyOf('c')], () =>
          Promise.resolve(new Map([['c', 'C']])),
        );
        await testTool.settle(10);
        answerSlow(new Map([['b', 'B']]));
        testMatch.same(Object.fromEntries(await second), { b: 'B', c: 'C' });
        testMatch.same(Object.fromEntries(await first), { a: undefined, b: 'B' });
      });
      testMatch.same(unhandled, []);
      assert.equal(shared.values.size, 0);
    },
  );

  test.skipIf(IS_DIST)(
    '[i18n-t73] a text of the shared cache that is not an entry is a miss, with a warning',
    async () => {
      const shared = new FakeShared();
      shared.values.set('i18n:a', '{not json');
      shared.values.set('i18n:b', '42');
      shared.values.set('i18n:c', JSON.stringify({ v: 'C' }));
      const textCache = new TextCache(shared);
      const warned = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
      onTestFinished(() => {
        warned.mockRestore();
      });
      const fetched: string[] = [];
      const found = await textCache.read([keyOf('a'), keyOf('b'), keyOf('c')], (keys) => {
        fetched.push(...keys.map((k) => k.key));
        return Promise.resolve(new Map([['a', 'A']]));
      });
      testMatch.same(Object.fromEntries(found), { a: 'A', b: undefined, c: 'C' });
      testMatch.same(fetched, ['a', 'b']);
      const lines = warned.mock.calls.map((c) => String(c[0])).join('');
      assert.equal(lines.split('a cached text is not readable').length, 3);
      assert.equal(shared.values.get('i18n:a'), JSON.stringify({ v: 'A' }));
    },
  );

  test.skipIf(IS_DIST)(
    '[i18n-t74] a shared cache that cannot be read is skipped with a warning; a failing server caches nothing',
    async () => {
      const shared = new FakeShared();
      shared.values.set('i18n:a', JSON.stringify({ v: 'stale' }));
      shared.shouldFailReads = true;
      const textCache = new TextCache(shared);
      const warned = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
      onTestFinished(() => {
        warned.mockRestore();
      });
      let fetches = 0;
      const failed = await testTool.rejectionOf(
        textCache.read([keyOf('a')], () => {
          fetches++;
          return Promise.reject(new ServiceUnavailableError());
        }),
      );
      assert.ok(failed instanceof ServiceUnavailableError);
      assert.equal(textCache.size, 0);
      const found = await textCache.read([keyOf('a'), keyOf('b')], () => {
        fetches++;
        return Promise.resolve(new Map([['a', 'A']]));
      });
      testMatch.same(Object.fromEntries(found), { a: 'A', b: undefined });
      assert.equal(fetches, 2);
      const lines = warned.mock.calls.map((c) => String(c[0])).join('');
      assert.equal(lines.split('the shared text cache could not be read').length, 3);
      // The write still goes through: only the read failed.
      assert.equal(shared.values.get('i18n:a'), JSON.stringify({ v: 'A' }));
    },
  );
  test.skipIf(IS_DIST)(
    '[i18n-t130] a shared cache that cannot be cleared is skipped with one warning; the local cache is cleared',
    async () => {
      const shared = new FakeShared();
      const textCache = new TextCache(shared);
      const warned = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
      onTestFinished(() => {
        warned.mockRestore();
      });
      const fetch = (): Promise<ReadonlyMap<string, string>> =>
        Promise.resolve(new Map([['a', 'A']]));
      await textCache.read([keyOf('a')], fetch);
      assert.equal(textCache.size, 1);
      shared.shouldFailClears = true;
      const unhandled = await unhandledOf(async () => {
        await textCache.clear(['catalog', 'other']);
      });
      testMatch.same(unhandled, []);
      assert.equal(textCache.size, 0);
      const lines = warned.mock.calls.map((c) => String(c[0])).join('');
      assert.equal(lines.split('the shared text cache could not be cleared').length, 2);
      // Its keys stay in the shared cache until they expire.
      assert.equal(shared.values.get('i18n:a'), JSON.stringify({ v: 'A' }));
      shared.shouldFailClears = false;
      await textCache.clear(['catalog']);
      assert.equal(shared.values.get('i18n:a'), undefined);
    },
  );

  test('[i18n-t131] with the shared cache down, every change is applied to the local cache and resolves', async () => {
    const shared = new FakeShared();
    const reader = new FakeReader();
    textClient.configure({ mode: 'server', reader, cache: shared });
    const warned = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    onTestFinished(() => {
      warned.mockRestore();
    });
    await textClient.catalogValues(['company.p.TaskStatus']);
    await textClient.resourceValues('company.p.Task', ['t1']);
    await textClient.bundleCatalogs('company.p.web');
    shared.shouldFail = true;
    shared.shouldFailReads = true;
    shared.shouldFailClears = true;
    await textClient.applyCatalogs({
      catalogs: { 'company.p.TaskStatus': { todo: { en: 'To do' } } },
    });
    await textClient.applyResources({
      entity: 'company.p.Task',
      values: { t1: { name: { en: 'First' } } },
    });
    await textClient.applyBundle({ bundle: 'company.p.web', catalogs: ['company.p.TaskStatus'] });
    testMatch.same(await textClient.catalogValues(['company.p.TaskStatus']), {
      'company.p.TaskStatus': { todo: { en: 'To do' } },
    });
    testMatch.same(await textClient.resourceValues('company.p.Task', ['t1']), {
      t1: { name: { en: 'First' } },
    });
    testMatch.same(await textClient.bundleCatalogs('company.p.web'), ['company.p.TaskStatus']);
    const lines = warned.mock.calls.map((c) => String(c[0])).join('');
    assert.equal(lines.split('the shared text cache could not be cleared').length, 4);
  });
});

describe('the bound of the local cache', () => {
  const keyIn = (key: string, subject: string): CacheKey => ({ key, subject });
  const found = (keys: readonly CacheKey[]): Promise<ReadonlyMap<string, string>> =>
    Promise.resolve(
      new Map(
        keys.filter((k) => !k.key.startsWith('none')).map((k) => [k.key, k.key.toUpperCase()]),
      ),
    );

  test.skipIf(IS_DIST)(
    '[i18n-t75] past its limit the least recently read entry is evicted, counted and warned of once',
    async () => {
      const textCache = new TextCache(undefined, 3);
      const warned = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
      onTestFinished(() => {
        warned.mockRestore();
      });
      // Resource keys from requests, found and missing: without a limit every one would stay.
      for (let index = 0; index < 100; index++) {
        await textCache.read([keyIn(`p${String(index)}`, `s${String(index)}`)], found);
        await textCache.read([keyIn(`none${String(index)}`, `s${String(index)}`)], found);
      }
      assert.equal(textCache.size, 3);
      assert.ok(textCache.subjectCount <= 3);
      assert.equal(textCache.evicted, 197);
      const lines = warned.mock.calls.map((c) => String(c[0])).join('');
      assert.equal(lines.split('the local text cache is full').length, 2);
    },
  );

  test.skipIf(IS_DIST)(
    '[i18n-t76] a read keeps an entry recent; the evicted one is read from the server again',
    async () => {
      const textCache = new TextCache(undefined, 2);
      const fetched: string[] = [];
      const counting = (keys: readonly CacheKey[]): Promise<ReadonlyMap<string, string>> => {
        fetched.push(...keys.map((k) => k.key));
        return found(keys);
      };
      await textCache.read([keyIn('a', 'sa')], counting);
      await textCache.read([keyIn('b', 'sb')], counting);
      await textCache.read([keyIn('a', 'sa')], counting);
      await textCache.read([keyIn('c', 'sc')], counting);
      await textCache.read([keyIn('a', 'sa'), keyIn('b', 'sb')], counting);
      testMatch.same(fetched, ['a', 'b', 'c', 'b']);
      // The subjects follow the entries: clearing an evicted subject finds nothing.
      await textCache.clear(['sc']);
      assert.equal(textCache.size, 2);
    },
  );

  test.skipIf(IS_DIST)(
    '[i18n-t77] an expired entry is deleted when it is found, with its subject',
    async () => {
      vi.useFakeTimers({ toFake: ['Date'] });
      onTestFinished(() => {
        vi.useRealTimers();
      });
      const textCache = new TextCache(undefined);
      await textCache.read([keyIn('none-a', 'sa'), keyIn('b', 'sb')], found);
      assert.equal(textCache.size, 2);
      vi.setSystemTime(Date.now() + 301_000);
      await textCache
        .read([keyIn('none-a', 'sa')], () => Promise.reject(new ServiceUnavailableError()))
        .catch(() => undefined);
      assert.equal(textCache.size, 1);
      assert.equal(textCache.subjectCount, 1);
    },
  );

  test('[i18n-t145] the languages read last serve while the server is down, and it is asked again every 30 seconds', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    onTestFinished(() => {
      vi.useRealTimers();
    });
    const reader = new FakeReader();
    textClient.configure({ mode: 'server', reader });
    vi.setSystemTime(Date.now() + 1000);
    const read = (): Promise<unknown> => textClient.catalogPlain(['company.p.TaskStatus'], 'az');
    await read();
    const asked = (): number => reader.calls.filter((c) => c === 'languages').length;
    vi.setSystemTime(Date.now() + 400_000);
    textClient.forget({ catalogs: ['company.p.TaskStatus'] }).catch(() => undefined);
    const before = await read();
    const down = vi
      .spyOn(reader, 'languages')
      .mockImplementation(() => Promise.reject(new ServiceUnavailableError()));
    // The languages are 601 seconds old, the text 201: the text is fresh.
    vi.setSystemTime(Date.now() + 201_000);
    testMatch.same(await read(), before);
    await read();
    assert.equal(down.mock.calls.length, 1);
    vi.setSystemTime(Date.now() + 31_000);
    testMatch.same(await read(), before);
    assert.equal(down.mock.calls.length, 2);
    down.mockRestore();
    vi.setSystemTime(Date.now() + 31_000);
    await read();
    assert.equal(asked(), 2);
  });

  test('[i18n-t78] the limit is set with configure; a wrong one is a developer error', () => {
    const reader = new FakeReader();
    assert.throws(() => {
      textClient.configure({ mode: 'server', reader, maxLocalEntries: 0 });
    }, DeveloperError);
    assert.equal(textClient.mode, undefined);
    assert.doesNotThrow(() => {
      textClient.configure({ mode: 'server', reader, maxLocalEntries: 10 });
    });
  });
  test.skipIf(IS_DIST)(
    '[i18n-t79] I18N_CLIENT_* set the limit and the times; a wrong value fails the load',
    async () => {
      vi.useFakeTimers({ toFake: ['Date'] });
      onTestFinished(() => {
        vi.useRealTimers();
        config.$testReset();
      });
      config.load({
        sources: [
          testTool.source({
            I18N_CLIENT_MAX_LOCAL_ENTRIES: '2',
            I18N_CLIENT_MISSING_TTL_SECONDS: '10',
          }),
        ],
      });
      testMatch.like(config.get(TextClientConfig), { maxLocalEntries: 2, foundTtlSeconds: 600 });
      const textCache = new TextCache(undefined, config.get(TextClientConfig).maxLocalEntries);
      await textCache.read([keyIn('none-a', 'sa')], found);
      vi.setSystemTime(Date.now() + 11_000);
      await textCache
        .read([keyIn('none-a', 'sa')], () => Promise.reject(new ServiceUnavailableError()))
        .catch(() => undefined);
      // The missing name expired after 10 seconds, not 300.
      assert.equal(textCache.size, 0);
      config.$testReset();
      assert.throws(() =>
        config.load({ sources: [testTool.source({ I18N_CLIENT_MAX_LOCAL_ENTRIES: '0' })] }),
      );
    },
  );
});
