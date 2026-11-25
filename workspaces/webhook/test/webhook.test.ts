import { afterAll, beforeAll, describe, test } from 'vitest';
import { strict as assert } from 'node:assert';
import {
  config,
  DeveloperError,
  envSource,
  Fqn,
  UnauthorizedError,
  UnprocessableContentError,
  provider,
  testResets,
  type HandlerContext,
} from '@leyyo/core';
import { testMatch, testTool } from '@leyyo/core/testing';
import { HttpClient, httpClients } from '@leyyo/http';
import { FetchProvider } from '@leyyo/http-fetch';
import {
  textCheck,
  TextReadApi,
  textResolver,
  TextResourceApi,
  type LanguageNamesQuery,
  type NamesQuery,
  type PickTextsInput,
  type PutResourceInput,
  type TextCatalogsChange,
  type TextDoc,
  type TextLanguageMap,
  type TextPlain,
  type TextResource,
  textHttpAuth,
} from '@leyyo/i18n';
import { textClient } from '@leyyo/i18n-client';
import { httpTextReader, httpTextSender } from '@leyyo/i18n-http';
import { textWebhookApi, textWebhookAuth } from '@leyyo/i18n-webhook';
import { webhookTextNotifier } from '@leyyo/i18n-webhook/notifier';
import { Controller, HTTP_REQUEST, httpServer } from '@leyyo/server';
import { NodeHttpProvider } from '@leyyo/server-node';

const source = envSource({ env: {} });
const heard: TextCatalogsChange[] = [];

// Routes under /leyyo/ need an FQN in Leyyo's scope.
// The texts of a small text server, as it produced them; `tenant=acme` gets its own wording.
const catalogs = new Map<string, TextDoc>([
  ['company.p.Task#properties', { code: { tr: 'Görev no', en: 'Task no' } }],
]);
const bundles = new Map<string, readonly string[]>([
  ['company.p.web', ['company.p.Task#properties']],
]);
const resources = new Map<string, TextDoc>();

const docsOf = (
  names: readonly string[],
  ctx: HandlerContext | undefined,
): Record<string, TextDoc> => {
  const variations = textCheck.variations(ctx?.find(HTTP_REQUEST)?.query ?? {});
  const out: Record<string, TextDoc> = {};
  for (const name of names) {
    const doc = catalogs.get(name);
    if (doc !== undefined) {
      out[name] =
        variations['tenant']?.includes('acme') === true ? { ...doc, code: { tr: 'İş no' } } : doc;
    }
  }
  return out;
};

const plainOf = (docs: Record<string, TextDoc>, language: string): Record<string, TextPlain> =>
  Object.fromEntries(
    Object.entries(docs).map(([n, d]) => [n, textResolver.plain(d, language, 'en')]),
  );

@Fqn('leyyo.i18n.test.ReadController')
@Controller()
class ReadController extends TextReadApi {
  override languages(): Promise<TextLanguageMap> {
    return Promise.resolve({ publishable: ['tr', 'en'], default: 'en', aliases: {} });
  }

  override bundleDocs(input: NamesQuery, ctx?: HandlerContext): Promise<Record<string, TextDoc>> {
    return Promise.resolve(
      docsOf(
        input.names.flatMap((b) => bundles.get(b) ?? []),
        ctx,
      ),
    );
  }

  override bundleTexts(
    input: LanguageNamesQuery,
    ctx?: HandlerContext,
  ): Promise<Record<string, TextPlain>> {
    const docs = docsOf(
      input.names.flatMap((b) => bundles.get(b) ?? []),
      ctx,
    );
    return Promise.resolve(plainOf(docs, input.language));
  }

  override catalogDocs(input: NamesQuery, ctx?: HandlerContext): Promise<Record<string, TextDoc>> {
    return Promise.resolve(docsOf(input.names, ctx));
  }

  override catalogTexts(
    input: LanguageNamesQuery,
    ctx?: HandlerContext,
  ): Promise<Record<string, TextPlain>> {
    return Promise.resolve(plainOf(docsOf(input.names, ctx), input.language));
  }

  override pickTexts(input: PickTextsInput): Promise<Record<string, TextPlain>> {
    const found: Record<string, TextDoc> = {};
    for (const key of input.keys) {
      const doc = resources.get(`${input.entity} ${key}`);
      if (doc !== undefined) {
        found[key] = doc;
      }
    }
    return Promise.resolve(plainOf(found, input.language));
  }
}

@Fqn('leyyo.i18n.test.ResourceController')
@Controller()
class ResourceController extends TextResourceApi {
  override put(input: PutResourceInput): Promise<TextResource> {
    const resource = textCheck.resource({
      entity: input.entity,
      key: input.key,
      values: input.values,
    });
    resources.set(`${resource.entity} ${resource.key}`, resource.values);
    return Promise.resolve(resource);
  }
}

// One process plays both: a text server and a service with its webhook.
beforeAll(async () => {
  config.load({ sources: [source] });
  FetchProvider.create().client({ timeoutMs: 5_000 }).attach();
  const server = NodeHttpProvider.create().http({ port: 0, host: '127.0.0.1' }).attach();
  httpServer.mount({
    controllers: [
      ReadController,
      ResourceController,
      textWebhookApi({
        auth: textWebhookAuth.apiKey('secret'),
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
});

afterAll(async () => {
  await httpServer.close();
  httpServer.$testReset();
  provider.$testClear('http-server');
  provider.$testClear('http-client');
  await testResets.$testRun();
});

describe('over HTTP', () => {
  test('[i18n-t123] the reader sends the variations; the webhook keeps the client current', async () => {
    textClient.configure({ mode: 'server', reader: httpTextReader('texts') });
    testMatch.same(await textClient.bundlePlain(['company.p.web'], 'tr', { tenant: ['acme'] }), {
      'company.p.Task#properties': { code: 'İş no' },
    });
    testMatch.same(await textClient.bundleValues(['company.p.web'], {}), {
      'company.p.Task#properties': { code: { tr: 'Görev no', en: 'Task no' } },
    });
    // The text server changes the catalog and calls the webhook of the service.
    const notifier = webhookTextNotifier({
      client: 'orders',
      bundles: ['company.p.web'],
      headers: textHttpAuth.apiKey(() => 'secret'),
    });
    const changed = { code: { tr: 'Kod', en: 'Code' } };
    catalogs.set('company.p.Task#properties', changed);
    await notifier.catalogsChanged({
      catalogs: { 'company.p.Task#properties': changed, 'company.other': {} },
      bundles: { 'company.p.Task#properties': ['company.p.web'] },
    });
    testMatch.same(heard.at(-1), { catalogs: { 'company.p.Task#properties': changed } });
    testMatch.same(await textClient.catalogPlain(['company.p.Task#properties'], 'en', {}), {
      'company.p.Task#properties': { code: 'Code' },
    });
  });

  test('[i18n-t124] a service in the app mode sends its resources; the server mode reads them', async () => {
    textClient.configure({
      mode: 'app',
      reader: httpTextReader('texts'),
      sender: httpTextSender('texts'),
    });
    await textClient.sendResource('company.p.Product', '3425678|03', {
      name: { tr: 'Bmw 316 XU' },
    });
    textClient.configure({ mode: 'server', reader: httpTextReader('texts') });
    testMatch.same(
      await textClient.resourcePlain('company.p.Product', ['3425678|03', 'none'], 'tr', {}),
      { '3425678|03': { name: 'Bmw 316 XU' } },
    );
  });
});

describe('security of the webhook', () => {
  const post = (path: string, body: unknown, key?: string): Promise<unknown> =>
    testTool.rejectionOf(
      httpClients
        .get('orders')
        .post(path, body, { headers: key === undefined ? {} : { 'Api-Key': key } }),
    );

  test('[i18n-t125] the webhook does not open without auth, nor with an empty key', () => {
    assert.throws(
      () => textWebhookApi(undefined as unknown as Parameters<typeof textWebhookApi>[0]),
      DeveloperError,
    );
    assert.throws(() => textWebhookApi({} as Parameters<typeof textWebhookApi>[0]), DeveloperError);
    assert.throws(() => textWebhookAuth.apiKey(''), DeveloperError);
  });

  test('[i18n-t126] a call without the key or with another one is refused with 401', async () => {
    textClient.configure({ mode: 'server', reader: httpTextReader('texts') });
    const count = heard.length;
    const body = { catalogs: { 'company.p.Task#properties': { code: { en: 'Hacked' } } } };
    assert.ok((await post('/leyyo/i18n/changes/catalogs', body)) instanceof UnauthorizedError);
    assert.ok(
      (await post('/leyyo/i18n/changes/catalogs', body, 'wrong')) instanceof UnauthorizedError,
    );
    assert.ok(
      (await post('/leyyo/i18n/changes/bundles', {
        bundle: 'company.p.web',
        catalogs: [],
      })) instanceof UnauthorizedError,
    );
    assert.equal(heard.length, count);
    assert.notDeepEqual(await textClient.catalogPlain(['company.p.Task#properties'], 'en', {}), {
      'company.p.Task#properties': { code: 'Hacked' },
    });
  });

  test('[i18n-t127] a malformed change is refused with 422 and never reaches the prototype', async () => {
    textClient.configure({ mode: 'server', reader: httpTextReader('texts') });
    const count = heard.length;
    const polluted = JSON.parse('{"k":{"__proto__":"x"}}') as unknown;
    for (const body of [
      { catalogs: { 'company.p.Polluted': polluted } },
      { catalogs: { 'company.p.Task#properties': null } },
      { catalogs: null },
    ]) {
      assert.ok(
        (await post('/leyyo/i18n/changes/catalogs', body, 'secret')) instanceof
          UnprocessableContentError,
      );
    }
    assert.ok(
      (await post(
        '/leyyo/i18n/changes/resources',
        { entity: 'company.p.P', values: { '1': null } },
        'secret',
      )) instanceof UnprocessableContentError,
    );
    assert.equal(heard.length, count);
    assert.equal(({} as Record<string, unknown>)['company.p.Polluted'], undefined);
  });
  test('[i18n-t128] the key is checked before the body: a malformed body without it is 401, never 422', async () => {
    for (const body of [{ catalogs: null }, { catalogs: 'x'.repeat(10_000) }, null]) {
      assert.ok((await post('/leyyo/i18n/changes/catalogs', body)) instanceof UnauthorizedError);
      assert.ok(
        (await post('/leyyo/i18n/changes/resources', body, 'wrong')) instanceof UnauthorizedError,
      );
    }
  });

  test('[i18n-t129] a second textWebhookApi never replaces the auth of the first', async () => {
    assert.equal(
      testTool.codeOf(() => textWebhookApi({ auth: () => true })),
      'leyyo.i18n.webhook.opened-twice',
    );
    assert.ok(
      (await post('/leyyo/i18n/changes/catalogs', { catalogs: {} }, 'wrong')) instanceof
        UnauthorizedError,
    );
  });
});
