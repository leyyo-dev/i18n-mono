import { afterEach, describe, expect, it, onTestFinished, vi } from 'vitest';
import {
  DeveloperError,
  ErrorDef,
  errorTexts,
  hub,
  UnprocessableContentError,
  type HubTopics,
} from '@leyyo/core';
import { testTool } from '@leyyo/core/testing';
import { texts } from '@leyyo/common-i18n';
import { InvalidTextError, type TextDoc, type TextLanguageMap, type TextPlain } from '@leyyo/i18n';
import { textClient, textHub, type TextQuery, type TextReader } from '@leyyo/i18n-client';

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

describe('[1.1] reads', () => {
  it('[1.1.1] a bundle is read once, its catalogs kept; a missing one is cached as missing', async () => {
    const reader = new FakeReader();
    textClient.configure({ mode: 'server', reader });
    const first = await textClient.bundleValues(['company.p.web', 'company.none']);
    expect(Object.keys(first)).toEqual([
      'company.p.Task#properties',
      'company.p#errors',
      'company.p.TaskStatus',
    ]);
    await textClient.bundleValues(['company.p.web', 'company.none']);
    expect(await textClient.catalogValues(['company.p.TaskStatus', 'company.x'])).toEqual({
      'company.p.TaskStatus': { todo: { tr: 'Yapılacak', en: 'Todo' } },
    });
    await textClient.catalogValues(['company.x']);
    expect(reader.calls).toEqual([
      'bundles company.p.web',
      'bundles company.none',
      'catalogs company.x {}',
    ]);
  });

  it('[1.1.2] variations are part of the key; plain reads are kept apart by language', async () => {
    const reader = new FakeReader();
    textClient.configure({ mode: 'server', reader, variations: () => ({ tenant: ['acme'] }) });
    const acme = await textClient.catalogPlain(['company.p.Task#properties'], 'tr');
    const plain = await textClient.catalogPlain(['company.p.Task#properties'], 'tr', {});
    expect(acme).toEqual({ 'company.p.Task#properties': { code: 'İş no' } });
    expect(plain).toEqual({ 'company.p.Task#properties': { code: 'Görev no' } });
    await textClient.catalogPlain(['company.p.Task#properties'], 'tr');
    expect(reader.calls.filter((c) => c !== 'languages').length).toBe(2);
  });

  it('[1.1.3] concurrent reads of one key go to the server once', async () => {
    const reader = new FakeReader();
    textClient.configure({ mode: 'server', reader });
    await Promise.all([
      textClient.catalogValues(['company.p.TaskStatus']),
      textClient.catalogValues(['company.p.TaskStatus']),
      textClient.resourceValues('company.P', ['1|01', 'none']),
      textClient.resourceValues('company.P', ['1|01']),
    ]);
    expect(reader.calls).toEqual([
      'catalogs company.p.TaskStatus {}',
      'resources company.P 1|01,none',
    ]);
  });
});

describe('[1.2] changes', () => {
  it('[1.2.1] a change is kept as the read without variations and clears the others', async () => {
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
    expect(await textClient.catalogValues(['company.p.Task#properties'], {})).toEqual({
      'company.p.Task#properties': { code: { tr: 'Kod', en: 'Code' } },
    });
    await textClient.catalogValues(['company.p.Task#properties'], { tenant: ['acme'] });
    expect(reader.calls.filter((c) => c.includes('acme')).length).toBe(2);
    await textClient.applyCatalogs({ catalogs: { 'company.p.Task#properties': {} } });
    expect(await textClient.catalogValues(['company.p.Task#properties'], {})).toEqual({});
    await textClient.applyBundle({ bundle: 'company.p.web', catalogs: ['company.p.TaskStatus'] });
    expect(await textClient.bundleCatalogs('company.p.web')).toEqual(['company.p.TaskStatus']);
    expect(names).toEqual([
      ['company.p.Task#properties'],
      ['company.p.Task#properties'],
      ['company.p.web'],
    ]);
  });

  it('[1.2.2] a source gives the bundles by language for common-i18n', async () => {
    textClient.configure({ mode: 'server', reader: new FakeReader() });
    expect(await textClient.source(['company.p.web']).load()).toEqual({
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
  it('[1.2.3] a source keeps the names of the server as keys, never reaching the prototype', async () => {
    const reader = new FakeReader();
    reader.catalogsOf['company.p.web'] = {
      'company.p.Polluted': JSON.parse('{"k":{"__proto__":"x"}}') as TextDoc,
    };
    textClient.configure({ mode: 'server', reader });
    try {
      const loaded = await textClient.source(['company.p.web']).load();
      expect(({} as Record<string, unknown>)['company.p.Polluted']).toBeUndefined();
      expect(loaded['__proto__']?.['company.p.Polluted']).toEqual({ k: 'x' });
    } finally {
      delete (Object.prototype as Record<string, unknown>)['company.p.Polluted'];
    }
  });

  it('[1.2.4] a malformed change is refused with InvalidTextError and nothing is applied', async () => {
    const reader = new FakeReader();
    textClient.configure({ mode: 'server', reader });
    const bad: unknown[] = [{ catalogs: { 'company.p.Task#properties': null } }, {}];
    for (const change of bad) {
      await expect(
        textClient.applyCatalogs(change as Parameters<typeof textClient.applyCatalogs>[0]),
      ).rejects.toBeInstanceOf(InvalidTextError);
    }
    await expect(
      textClient.applyCatalogs({
        catalogs: JSON.parse('{"company.p.Task#properties":{"k":{"__proto__":"x"}}}') as Record<
          string,
          TextDoc
        >,
      }),
    ).rejects.toBeInstanceOf(InvalidTextError);
    await expect(
      textClient.applyResources({
        entity: 'company.P',
        values: { '1': null as unknown as TextDoc },
      }),
    ).rejects.toBeInstanceOf(InvalidTextError);
    await expect(
      textClient.applyBundle({ bundle: 'company.p.web' } as Parameters<
        typeof textClient.applyBundle
      >[0]),
    ).rejects.toBeInstanceOf(InvalidTextError);
    expect(await textClient.catalogValues(['company.p.Task#properties'], {})).toEqual({
      'company.p.Task#properties': { code: { tr: 'Görev no', en: 'Task no' } },
    });
  });
});

describe('[1.3] modes and setup', () => {
  it('[1.3.1] the wrong mode, a missing setup or sender and a reserved dimension are refused', async () => {
    const keyOf = (e: unknown): string => (e as DeveloperError).message;
    await expect(textClient.catalogValues(['a.b'])).rejects.toBeInstanceOf(DeveloperError);
    textClient.configure({ mode: 'app', reader: new FakeReader() });
    const wrong = await testTool.rejectionOf(textClient.resourceValues('company.P', ['1']));
    expect(wrong).toBeInstanceOf(DeveloperError);
    const sent: unknown[] = [];
    await expect(
      textClient.sendResource('company.P', '1', { name: { tr: 'A' } }),
    ).rejects.toBeInstanceOf(DeveloperError);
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
    expect(sent).toEqual([{ entity: 'company.P', key: '1', values: { name: { tr: 'A' } } }]);
    const reserved = await testTool.rejectionOf(
      textClient.catalogValues(['a.b'], { names: ['x'] }),
    );
    expect(reserved).toBeInstanceOf(DeveloperError);
    expect(keyOf(reserved)).toBeTypeOf('string');
    expect(() => {
      textClient.configure({ mode: 'none' as 'app', reader: new FakeReader() });
    }).toThrow(DeveloperError);
  });
});

describe('[1.4] languages', () => {
  it('[1.4.1] a plain read takes the language as the server does; aliases share the cache', async () => {
    const reader = new FakeReader();
    textClient.configure({ mode: 'server', reader });
    const tr = await textClient.catalogPlain(['company.p.TaskStatus'], 'tr', {});
    const az = await textClient.catalogPlain(['company.p.TaskStatus'], 'az-AZ', {});
    const unknown = await textClient.catalogPlain(['company.p.TaskStatus'], 'foobar', {});
    expect(az).toEqual(tr);
    expect(unknown).toEqual({ 'company.p.TaskStatus': { todo: 'Todo' } });
    expect(reader.calls.filter((c) => c === 'languages').length).toBe(1);
    expect(reader.calls.filter((c) => c.startsWith('catalogs')).length).toBe(2);
  });
});

describe('[1.5] the texts of common-i18n', () => {
  it('[1.5.1] catalogs become txt roots; a live source loads the changed error texts again', async () => {
    @ErrorDef({ fqn: 'company.p.OrderLockedError', message: 'order locked' })
    class OrderLockedError extends UnprocessableContentError {}
    textClient.configure({ mode: 'server', reader: new FakeReader() });
    texts.useRemote(textClient.source(['company.p.web'], { isLive: true }));
    onTestFinished(() => {
      texts.$testReset();
    });
    await texts.loadRemote();
    expect(errorTexts.localize(new OrderLockedError({ id: 7 }), 'tr')).toBe('Sipariş 7 kilitli');
    expect(texts.find('company.p.Task', 'property.code', { language: 'en' })).toBe('Task no');
    expect(texts.find('company.p.TaskStatus', 'todo', { language: 'en' })).toBe('Todo');
    await textClient.applyCatalogs({
      catalogs: { 'company.p#errors': { OrderLockedError: { tr: 'Sipariş {{id}} başkasında' } } },
    });
    await vi.waitFor(() => {
      expect(errorTexts.localize(new OrderLockedError({ id: 7 }), 'tr')).toBe(
        'Sipariş 7 başkasında',
      );
    });
    await textClient.applyCatalogs({ catalogs: { 'company.other#errors': {} } });
  });

  it('[1.5.2] a source that is not live is loaded only on demand', async () => {
    const reader = new FakeReader();
    textClient.configure({ mode: 'server', reader });
    const source = textClient.source(['company.p.web']);
    expect('watch' in source).toBe(false);
    const stop = textClient.onChange(() => {
      throw new Error('never');
    });
    stop();
    await textClient.applyCatalogs({ catalogs: { 'company.p.TaskStatus': {} } });
  });
});

describe('[1.6] through the hub', () => {
  it('[1.6.1] a live source needs its catalogs from the hub and loads the texts again on a change', async () => {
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
      expect(subscribed).toContain('company.q.errors.i18n-catalog-changed');
    });
    expect(subscribed).toContain('company.q.web.i18n-bundle-changed');
    expect(errorTexts.localize(new OrderLockedError({ id: 3 }), 'en')).toBe('Order 3 is locked');
    await deliver?.('company.q.errors.i18n-catalog-changed', 'company.q#errors', {
      catalogs: { 'company.q#errors': { OrderLockedError: { en: 'Order {{id}} is held' } } },
    });
    await vi.waitFor(() => {
      expect(errorTexts.localize(new OrderLockedError({ id: 3 }), 'en')).toBe('Order 3 is held');
    });
  });
});

describe('[1.7] malformed messages', () => {
  it('[1.7.1] the hub drops a malformed message with a warning; the next valid one is applied', async () => {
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
      expect(deliver).toBeDefined();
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
    expect(lines.split('a malformed text change was dropped').length).toBe(3);
    expect(lines).not.toContain('a hub topic listener failed');
    expect(heard).toEqual([]);
    await deliver?.(topic, 'company.p.TaskStatus', {
      catalogs: { 'company.p.TaskStatus': { todo: { en: 'To do' } } },
    });
    expect(heard).toEqual([{ 'company.p.TaskStatus': { todo: { en: 'To do' } } }]);
  });
});
