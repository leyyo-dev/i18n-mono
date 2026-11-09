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
    const plain = await get('/leyyo/texts/tr/bundles/company.project.web');
    expect(plain.status).toBe(200);
    expect(plain.body).toEqual({
      bundle: 'company.project.web',
      language: 'tr',
      roots: {
        'company.project.Task#properties': { createdAt: 'Oluşturulma', code: 'Görev no' },
        'company.project.TaskStatus': { todo: 'Yapılacak' },
      },
    });
    const acme = await get('/leyyo/texts/tr/bundles/company.project.web?tenant=acme&language=en');
    expect(
      (acme.body as { roots: Record<string, Record<string, string>> }).roots[
        'company.project.Task#properties'
      ]?.['code'],
    ).toBe('İş no');
    const one = await get('/leyyo/texts/en/catalogs/company.project.TaskStatus');
    expect(one.body).toEqual({ todo: 'Todo' });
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
    const one = await get(
      `/leyyo/texts/tr/resources/company.project.Product/${encodeURIComponent('3425678|03')}?device=mobile`,
    );
    expect(one.body).toEqual({ name: 'Bmw' });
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
    expect((await get('/leyyo/texts/tr/bundles/company.none')).status).toBe(404);
    expect(
      (
        await memory.inject({
          method: 'DELETE',
          path: '/leyyo/text-catalogs/company.project.TaskStatus',
        })
      ).status,
    ).toBe(204);
    expect((await get('/leyyo/texts/tr/bundles/company.project.web')).status).toBe(404);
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
      expect(await textServer.catalog('company.a', 'tr', {})).toEqual({ x: 'X' });
      const page = await textServer.resources('company.P', 'tr', {}, 10, 0);
      expect(page).toEqual({
        items: [
          { key: '1|01', texts: { n: 'A' } },
          { key: '2|01', texts: { n: 'B' } },
        ],
        total: 2,
      });
      expect(await textServer.pick('company.P', ['2|01', 'x'], 'tr', {})).toEqual({
        '2|01': { n: 'B' },
      });
      await textServer.removeResource('company.P', '2|01');
      await expect(textServer.removeResource('company.P', '2|01')).rejects.toThrow();
    } finally {
      await store.close();
    }
  });
});
