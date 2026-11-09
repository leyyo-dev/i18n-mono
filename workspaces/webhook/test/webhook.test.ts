import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { config, provider, testResets, type ConfigSource } from '@leyyo/core';
import { HttpClient } from '@leyyo/http';
import { FetchProvider } from '@leyyo/http-fetch';
import type { TextCatalogsChange } from '@leyyo/i18n';
import { textClient } from '@leyyo/i18n-client';
import { httpTextReader, httpTextSender, textHttpAuth } from '@leyyo/i18n-http';
import { textServer, textServerApi } from '@leyyo/i18n-server';
import { textWebhookApi } from '@leyyo/i18n-webhook';
import { webhookTextNotifier } from '@leyyo/i18n-webhook/notifier';
import { httpServer } from '@leyyo/server';
import { NodeHttpProvider } from '@leyyo/server-node';

const source: ConfigSource = { name: 'test', keys: () => [], get: () => undefined };
const heard: TextCatalogsChange[] = [];

// One process plays both: the text server and a service with its webhook.
beforeAll(async () => {
  config.load({ sources: [source] });
  FetchProvider.create().client({ timeoutMs: 5_000 }).attach();
  const server = NodeHttpProvider.create().http({ port: 0, host: '127.0.0.1' }).attach();
  httpServer.mount({
    controllers: [
      ...textServerApi(),
      textWebhookApi({
        onCatalogs: (change) => {
          heard.push(change);
        },
      }),
    ],
  });
  const address = await server.listen();
  const base = `http://127.0.0.1:${String(address.port)}`;
  new HttpClient({ name: 'texts', baseUrl: base }).attach();
  new HttpClient({ name: 'orders', baseUrl: base }).attach();
  textServer.notify(
    webhookTextNotifier({
      client: 'orders',
      bundles: ['company.p.web'],
      headers: textHttpAuth.apiKey(() => 'secret'),
    }),
  );
});

afterAll(async () => {
  await httpServer.close();
  httpServer.$testReset();
  provider.$testClear('http-server');
  provider.$testClear('http-client');
  await testResets.$testRun();
});

describe('[1.1] over HTTP', () => {
  it('[1.1.1] the reader reads a text server; the webhook keeps the client current', async () => {
    await textServer.putCatalog({
      name: 'company.p.Task#properties',
      type: 'properties',
      values: { code: { tr: 'Görev no', en: 'Task no' } },
      variations: [{ criteria: { tenant: ['acme'] }, values: { code: { tr: 'İş no' } } }],
    });
    await textServer.putBundle({ name: 'company.p.web', catalogs: ['company.p.Task#properties'] });
    textClient.configure({ mode: 'server', reader: httpTextReader('texts') });
    expect(await textClient.bundlePlain(['company.p.web'], 'tr', { tenant: ['acme'] })).toEqual({
      'company.p.Task#properties': { code: 'İş no' },
    });
    expect(await textClient.bundleValues(['company.p.web'], {})).toEqual({
      'company.p.Task#properties': { code: { tr: 'Görev no', en: 'Task no' } },
    });
    await textServer.putCatalog({
      name: 'company.p.Task#properties',
      type: 'properties',
      values: { code: { tr: 'Kod', en: 'Code' } },
    });
    expect(heard.at(-1)).toEqual({
      catalogs: { 'company.p.Task#properties': { code: { tr: 'Kod', en: 'Code' } } },
    });
    expect(await textClient.catalogPlain(['company.p.Task#properties'], 'en', {})).toEqual({
      'company.p.Task#properties': { code: 'Code' },
    });
  });

  it('[1.1.2] a service in the app mode sends its resources; the server mode reads them', async () => {
    textClient.configure({
      mode: 'app',
      reader: httpTextReader('texts'),
      sender: httpTextSender('texts'),
    });
    await textClient.sendResource('company.p.Product', '3425678|03', {
      name: { tr: 'Bmw 316 XU' },
    });
    textClient.configure({ mode: 'server', reader: httpTextReader('texts') });
    expect(
      await textClient.resourcePlain('company.p.Product', ['3425678|03', 'none'], 'tr', {}),
    ).toEqual({ '3425678|03': { name: 'Bmw 316 XU' } });
  });
});
