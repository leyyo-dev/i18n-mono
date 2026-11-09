import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  config,
  Container,
  Lifecycle,
  provider,
  Registry,
  testResets,
  type ConfigSource,
} from '@leyyo/core';
import { httpServer, HttpServerHost, MemoryHttpProvider } from '@leyyo/server';
import { DocumentMemory } from '@leyyo/document/testing';
import type {
  TextBundleChange,
  TextCatalogsChange,
  TextNotifier,
  TextResourcesChange,
} from '@leyyo/i18n';
import { textServer, textServerApi, textStores } from '@leyyo/i18n-server';

const source: ConfigSource = { name: 'test', keys: () => [], get: () => undefined };

let memory: MemoryHttpProvider;
let lifecycle: Lifecycle;

beforeAll(async () => {
  config.load({ sources: [source] });
  memory = MemoryHttpProvider.create().attach();
  lifecycle = new Lifecycle({
    container: new Container({ classes: [HttpServerHost, ...textServerApi()] }),
    registry: new Registry(),
  });
  await lifecycle.start();
});

afterAll(async () => {
  await lifecycle.stop();
  await httpServer.close();
  httpServer.$testReset();
  provider.$testClear('http-server');
  await testResets.$testRun();
});

const put = (path: string, body: unknown) => memory.inject({ method: 'PUT', path, body });
const get = (path: string) => memory.inject({ method: 'GET', path });

describe('[1.1] a text server over HTTP', () => {
  it('[1.1.1] keeps catalogs and a bundle, and reads the bundle resolved with criteria', async () => {
    expect(
      (
        await put('/leyyo/text-catalogs/company.global-system-properties', {
          type: 'properties',
          values: { createdAt: { tr: 'Oluşturulma', en: 'Created at' } },
        })
      ).status,
    ).toBe(200);
    await put('/leyyo/text-catalogs/company.project.Task%23properties', {
      type: 'properties',
      inherits: ['company.global-system-properties'],
      values: { code: { tr: 'Görev no', en: 'Task no' } },
      variations: [{ criteria: { tenant: ['acme'] }, values: { code: { tr: 'İş no' } } }],
      by: 'test',
    });
    await put('/leyyo/text-catalogs/company.project.TaskStatus', {
      type: 'enum',
      values: { todo: { tr: 'Yapılacak', en: 'Todo' } },
    });
    await put('/leyyo/text-bundles/company.project.web', {
      catalogs: ['company.project.Task#properties', 'company.project.TaskStatus'],
    });
    const plain = await get('/leyyo/texts/tr/bundles?names=company.project.web&names=company.none');
    expect(plain.status).toBe(200);
    expect(plain.body).toEqual({
      'company.project.Task#properties': { createdAt: 'Oluşturulma', code: 'Görev no' },
      'company.project.TaskStatus': { todo: 'Yapılacak' },
    });
    const acme = await get(
      '/leyyo/texts/tr/bundles?names=company.project.web&tenant=other&tenant=acme&language=en',
    );
    expect(
      (acme.body as Record<string, Record<string, string>>)['company.project.Task#properties']?.[
        'code'
      ],
    ).toBe('İş no');
    const one = await get('/leyyo/texts/en/catalogs?names=company.project.TaskStatus');
    expect(one.body).toEqual({ 'company.project.TaskStatus': { todo: 'Todo' } });
    const docs = await get('/leyyo/texts/catalogs?names=company.project.TaskStatus');
    expect(docs.body).toEqual({
      'company.project.TaskStatus': { todo: { tr: 'Yapılacak', en: 'Todo' } },
    });
  });

  it('[1.1.2] keeps resources and reads one, several by key and a page', async () => {
    for (const [key, tr] of [
      ['3425678|03', 'Bmw 316 XU'],
      ['1|03', 'Audi A4'],
      ['2|03', 'Fiat Egea'],
    ] as const) {
      const answer = await put(
        `/leyyo/text-resources/company.project.Product/${encodeURIComponent(key)}`,
        {
          values: { name: { tr, en: tr } },
          variations: [
            { criteria: { device: ['mobile'] }, values: { name: { tr: tr.split(' ')[0] ?? tr } } },
          ],
        },
      );
      expect(answer.status).toBe(200);
    }
    const one = await memory.inject({
      method: 'POST',
      path: '/leyyo/texts/tr/resources/company.project.Product/pick?device=mobile',
      body: { keys: ['3425678|03'] },
    });
    expect(one.body).toEqual({ '3425678|03': { name: 'Bmw' } });
    const docs = await memory.inject({
      method: 'POST',
      path: '/leyyo/texts/resources/company.project.Product/pick',
      body: { keys: ['1|03'] },
    });
    expect(docs.body).toEqual({ '1|03': { name: { tr: 'Audi A4', en: 'Audi A4' } } });
    const picked = await memory.inject({
      method: 'POST',
      path: '/leyyo/texts/en/resources/company.project.Product/pick',
      body: { keys: ['1|03', 'none', '2|03'] },
    });
    expect(picked.body).toEqual({ '1|03': { name: 'Audi A4' }, '2|03': { name: 'Fiat Egea' } });
    const page = await get('/leyyo/texts/tr/resources/company.project.Product?limit=2&offset=1');
    expect(page.body).toEqual({
      items: [
        { key: '2|03', texts: { name: 'Fiat Egea' } },
        { key: '3425678|03', texts: { name: 'Bmw 316 XU' } },
      ],
      pagination: { limit: 2, offset: 1, total: 3 },
    });
  });

  it('[1.1.3] a broken catalog is 422, a missing one 404, a removed one gone', async () => {
    const broken = await put('/leyyo/text-catalogs/company.project.Broken', {
      type: 'enum',
      values: { a: { tr: 5 } },
    });
    expect(broken.status).toBe(422);
    expect(broken.body).toMatchObject({
      name: 'InvalidTextError',
      params: { path: 'values.a.tr' },
    });
    expect((await get('/leyyo/text-catalogs/company.none')).status).toBe(404);
    expect((await get('/leyyo/texts/tr/bundles?names=company.none')).body).toEqual({});
    expect(
      (
        await memory.inject({
          method: 'DELETE',
          path: '/leyyo/text-catalogs/company.project.TaskStatus',
        })
      ).status,
    ).toBe(204);
    expect(
      Object.keys((await get('/leyyo/texts/tr/bundles?names=company.project.web')).body as object),
    ).toEqual(['company.project.Task#properties']);
    const list = await get('/leyyo/text-catalogs?limit=10');
    expect((list.body as { pagination: { total: number } }).pagination.total).toBe(2);
  });
});

describe('[1.2] the document store', () => {
  it('[1.2.1] keeps and lists in document collections', async () => {
    const store = DocumentMemory.create('texts').configure({}).attach();
    await store.connect();
    const texts = textStores.document({
      catalogs: store.collection('text_catalogs'),
      bundles: store.collection('text_bundles'),
      resources: store.collection('text_resources'),
    });
    textServer.useStore(texts);
    try {
      await textServer.putCatalog({
        name: 'company.a',
        type: 'catalog',
        values: { x: { tr: 'X' } },
      });
      await textServer.putResource({
        entity: 'company.P',
        key: '2|01',
        values: { n: { tr: 'B' } },
      });
      await textServer.putResource({
        entity: 'company.P',
        key: '1|01',
        values: { n: { tr: 'A' } },
      });
      await textServer.putResource({
        entity: 'company.Q',
        key: '1|01',
        values: { n: { tr: 'Q' } },
      });
      expect(await textServer.catalogs(['company.a'], {})).toEqual({
        'company.a': { x: { tr: 'X', en: 'X' } },
      });
      const page = await textServer.resources('company.P', {}, 10, 0);
      expect(page).toEqual({
        items: [
          { key: '1|01', values: { n: { tr: 'A', en: 'A' } } },
          { key: '2|01', values: { n: { tr: 'B', en: 'B' } } },
        ],
        total: 2,
      });
      expect(await textServer.pick('company.P', ['2|01', 'x'], {})).toEqual({
        '2|01': { n: { tr: 'B', en: 'B' } },
      });
      await textServer.removeResource('company.P', '2|01');
      await expect(textServer.removeResource('company.P', '2|01')).rejects.toThrow();
    } finally {
      await store.close();
    }
  });
});

describe('[1.3] change notices', () => {
  it('[1.3.1] a catalog tells its users, a bundle and a resource tell themselves', async () => {
    textServer.$testReset();
    const catalogs: TextCatalogsChange[] = [];
    const resources: TextResourcesChange[] = [];
    const bundles: TextBundleChange[] = [];
    const notifier: TextNotifier = {
      name: 'test',
      catalogsChanged: (c) => {
        catalogs.push(c);
        return Promise.resolve();
      },
      resourcesChanged: (c) => {
        resources.push(c);
        return Promise.resolve();
      },
      bundleChanged: (c) => {
        bundles.push(c);
        return Promise.resolve();
      },
    };
    const failing: TextNotifier = {
      name: 'failing',
      catalogsChanged: () => Promise.reject(new Error('down')),
      resourcesChanged: () => Promise.reject(new Error('down')),
      bundleChanged: () => Promise.reject(new Error('down')),
    };
    textServer.notify(failing);
    textServer.notify(notifier);
    await textServer.putCatalog({
      name: 'company.ids',
      type: 'catalog',
      values: { id: { en: 'Id' } },
    });
    await textServer.putCatalog({
      name: 'company.p.Task#properties',
      type: 'properties',
      values: { id: { $ref: 'company.ids', key: 'id' } },
    });
    await textServer.putBundle({ name: 'company.p.web', catalogs: ['company.p.Task#properties'] });
    catalogs.length = 0;
    await textServer.putCatalog({
      name: 'company.ids',
      type: 'catalog',
      values: { id: { en: 'ID' } },
    });
    expect(catalogs).toEqual([
      {
        catalogs: {
          'company.ids': { id: { en: 'ID' } },
          'company.p.Task#properties': { id: { en: 'ID' } },
        },
        bundles: { 'company.p.Task#properties': ['company.p.web'] },
      },
    ]);
    await textServer.putResource({ entity: 'company.P', key: '1', values: { n: { en: 'A' } } });
    await textServer.removeResource('company.P', '1');
    expect(resources).toEqual([
      { entity: 'company.P', values: { '1': { n: { en: 'A' } } } },
      { entity: 'company.P', values: { '1': {} } },
    ]);
    await textServer.removeBundle('company.p.web');
    expect(bundles.at(-1)).toEqual({ bundle: 'company.p.web', catalogs: [] });
    textServer.$testReset();
  });
});

describe('[1.4] the memory channels', () => {
  it('[1.4.1] a client reads, sends and hears changes without HTTP', async () => {
    const { textClient } = await import('@leyyo/i18n-client');
    const { clientTextNotifier } = await import('@leyyo/i18n-client/testing');
    const { memoryTextReader, memoryTextSender } = await import('@leyyo/i18n-server/testing');
    textServer.$testReset();
    textServer.notify(clientTextNotifier());
    await textServer.putCatalog({ name: 'company.a', type: 'catalog', values: { x: { tr: 'X' } } });
    textClient.configure({ mode: 'app', reader: memoryTextReader(), sender: memoryTextSender() });
    expect(await textClient.catalogPlain(['company.a'], 'tr', {})).toEqual({
      'company.a': { x: 'X' },
    });
    await textServer.putCatalog({ name: 'company.a', type: 'catalog', values: { x: { tr: 'Y' } } });
    expect(await textClient.catalogValues(['company.a'], {})).toEqual({
      'company.a': { x: { tr: 'Y', en: 'Y' } },
    });
    await textClient.sendResource('company.P', '1', { n: { tr: 'A' } });
    textClient.configure({ mode: 'server', reader: memoryTextReader() });
    expect(await textClient.resourcePlain('company.P', ['1'], 'tr', {})).toEqual({
      '1': { n: 'A' },
    });
    textClient.$testReset();
    textServer.$testReset();
  });
});

describe('[1.5] languages', () => {
  it('[1.5.1] settings that break their rules are refused', async () => {
    const { DeveloperError } = await import('@leyyo/core');
    const base = {
      editable: ['en', 'tr', 'de', 'it', 'nl'],
      publishable: ['en', 'tr', 'de', 'it'],
    } as const;
    for (const settings of [
      { ...base, editable: ['en', 'foobar'], default: 'en' },
      { ...base, publishable: ['en', 'fr'], default: 'en' },
      { ...base, default: 'nl' },
      { ...base, default: 'en', aliases: { tr: 'en' } },
      { ...base, default: 'en', aliases: { nu: 'nl' } },
    ]) {
      expect(() => {
        textServer.useLanguages(settings as never);
      }).toThrow(DeveloperError);
    }
    textServer.$testReset();
  });

  it('[1.5.2] a write fills the default and refuses unknown and not editable languages', async () => {
    const { LanguageNotEditableError, UnknownLanguageError } = await import('@leyyo/i18n');
    textServer.$testReset();
    textServer.useLanguages({
      editable: ['en', 'tr', 'de', 'it', 'nl'],
      publishable: ['en', 'tr', 'de', 'it'],
      default: 'en',
      aliases: { az: 'tr' },
    });
    const catalog = await textServer.putCatalog({
      name: 'company.a',
      type: 'catalog',
      values: { x: { nl: 'X-nl', tr: 'X-tr' }, y: { en: 'Y' } },
    });
    expect(catalog.values['x']).toEqual({ nl: 'X-nl', tr: 'X-tr', en: 'X-tr' });
    await expect(
      textServer.putCatalog({ name: 'company.b', type: 'catalog', values: { x: { xx: 'X' } } }),
    ).rejects.toBeInstanceOf(UnknownLanguageError);
    await expect(
      textServer.putResource({ entity: 'company.P', key: '1', values: { n: { fr: 'A' } } }),
    ).rejects.toBeInstanceOf(LanguageNotEditableError);
    await expect(
      textServer.putCatalog({
        name: 'company.c',
        type: 'catalog',
        values: { x: { en: 'X' } },
        variations: [{ criteria: { tenant: ['a'] }, values: { x: { fr: 'F' } } }],
      }),
    ).rejects.toBeInstanceOf(LanguageNotEditableError);
  });

  it('[1.5.3] a read gives the published languages; a wrong language is the alias or the default', async () => {
    expect(await textServer.catalogs(['company.a'], {})).toEqual({
      'company.a': { x: { tr: 'X-tr', en: 'X-tr' }, y: { en: 'Y' } },
    });
    for (const [language, expected] of [
      ['az', { x: 'X-tr', y: 'Y' }],
      ['tr-TR', { x: 'X-tr', y: 'Y' }],
      ['nl', { x: 'X-tr', y: 'Y' }],
      ['foobar', { x: 'X-tr', y: 'Y' }],
    ] as const) {
      const answer = await get(`/leyyo/texts/${language}/catalogs?names=company.a`);
      expect(answer.status).toBe(200);
      expect((answer.body as Record<string, unknown>)['company.a']).toEqual(expected);
    }
    expect((await get('/leyyo/texts/languages')).body).toEqual({
      publishable: ['en', 'tr', 'de', 'it'],
      default: 'en',
      aliases: { az: 'tr' },
    });
    textServer.$testReset();
  });
});
