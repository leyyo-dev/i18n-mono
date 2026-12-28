import { afterAll, beforeAll, describe, test } from 'vitest';
import { strict as assert } from 'node:assert';
import { randomBytes } from 'node:crypto';
import {
  config,
  DeveloperError,
  Fqn,
  provider,
  testResets,
  type HandlerContext,
} from '@leyyo/core';
import { testMatch, testTool } from '@leyyo/core/testing';
import { HttpClient } from '@leyyo/http';
import { MemoryHttpClientProvider, type MemoryHttpClientHandler } from '@leyyo/http/testing';
import {
  I18nCatalogApi,
  I18nChangedError,
  i18nCheck,
  I18nReadApi,
  i18nResolver,
  I18nResourceApi,
  type LanguageNamesQuery,
  type NamesQuery,
  type PutCatalogInput,
  type PickTextsInput,
  type PutResourceInput,
  type I18nCatalog,
  type I18nDoc,
  type I18nLanguageMap,
  type I18nPlain,
  type I18nResource,
} from '@leyyo/i18n';
import { i18nClient } from '@leyyo/i18n-client';
import { httpI18nReader, httpI18nSender } from '@leyyo/i18n-http';
import { i18nWebhookApi, I18N_CHANGE_TYPES, type I18nChangeNotice } from '@leyyo/i18n-webhook';
import { webhookI18nNotifier } from '@leyyo/i18n-webhook/notifier';
import { dataProtection, keyRing } from '@leyyo/protect';
import { Controller, HTTP_REQUEST, HTTP_RESPONSE, httpServer } from '@leyyo/server';
import { NodeHttpProvider } from '@leyyo/server-node';
import { webhookEndpoints, webhooks } from '@leyyo/webhook';
import { webhookReceivers } from '@leyyo/webhook-receiver';
import { webhookSignature } from '@leyyo/webhook-signature';

/** Where the text server believes the service is; the test sends it to the local server. */
const SERVICE = 'https://orders.example.com';
const heard: I18nChangeNotice[] = [];
/** The secret of the service's endpoint at the text server, once it is registered. */
let secret = '';
let base = '';

// The texts of a small text server, as it produced them; `tenant=acme` gets its own wording.
const catalogs = new Map<string, I18nDoc>([
  ['company.p.Task#properties', { code: { tr: 'Görev no', en: 'Task no' } }],
]);
const bundles = new Map<string, readonly string[]>([
  ['company.p.web', ['company.p.Task#properties']],
]);
const resources = new Map<string, I18nDoc>();

const docsOf = (
  names: readonly string[],
  ctx: HandlerContext | undefined,
): Record<string, I18nDoc> => {
  const variations = i18nCheck.variations(ctx?.find(HTTP_REQUEST)?.query ?? {});
  const out: Record<string, I18nDoc> = {};
  for (const name of names) {
    const doc = catalogs.get(name);
    if (doc !== undefined) {
      out[name] =
        variations['tenant']?.includes('acme') === true ? { ...doc, code: { tr: 'İş no' } } : doc;
    }
  }
  return out;
};

const plainOf = (docs: Record<string, I18nDoc>, language: string): Record<string, I18nPlain> =>
  Object.fromEntries(
    Object.entries(docs).map(([n, d]) => [n, i18nResolver.plain(d, language, 'en')]),
  );

// A text server is an application of any namespace, never of `leyyo.`.
@Fqn('velo.texts.ReadController')
@Controller()
class ReadController extends I18nReadApi {
  override languages(): Promise<I18nLanguageMap> {
    return Promise.resolve({ publishable: ['tr', 'en'], default: 'en', aliases: {} });
  }

  override bundleDocs(input: NamesQuery, ctx?: HandlerContext): Promise<Record<string, I18nDoc>> {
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
  ): Promise<Record<string, I18nPlain>> {
    const docs = docsOf(
      input.names.flatMap((b) => bundles.get(b) ?? []),
      ctx,
    );
    return Promise.resolve(plainOf(docs, input.language));
  }

  override catalogDocs(input: NamesQuery, ctx?: HandlerContext): Promise<Record<string, I18nDoc>> {
    return Promise.resolve(docsOf(input.names, ctx));
  }

  override catalogTexts(
    input: LanguageNamesQuery,
    ctx?: HandlerContext,
  ): Promise<Record<string, I18nPlain>> {
    return Promise.resolve(plainOf(docsOf(input.names, ctx), input.language));
  }

  override pickTexts(input: PickTextsInput): Promise<Record<string, I18nPlain>> {
    const found: Record<string, I18nDoc> = {};
    for (const key of input.keys) {
      const doc = resources.get(`${input.entity} ${key}`);
      if (doc !== undefined) {
        found[key] = doc;
      }
    }
    return Promise.resolve(plainOf(found, input.language));
  }
}

@Fqn('velo.texts.ResourceController')
@Controller()
class ResourceController extends I18nResourceApi {
  override put(input: PutResourceInput): Promise<I18nResource> {
    const resource = i18nCheck.resource({
      entity: input.entity,
      key: input.key,
      values: input.values,
    });
    resources.set(`${resource.entity} ${resource.key}`, resource.values);
    return Promise.resolve(resource);
  }
}

/** The writes of each catalog of `CatalogController`: its version. */
const written = new Map<string, { readonly version: number; readonly catalog: I18nCatalog }>();

@Fqn('velo.texts.CatalogController')
@Controller()
class CatalogController extends I18nCatalogApi {
  override put(input: PutCatalogInput, ctx?: HandlerContext): Promise<I18nCatalog> {
    const { name, type, values, ifMatch, ifNoneMatch } = input;
    const current = written.get(name);
    const isAt = ifMatch === undefined || ifMatch === `"v${String(current?.version)}"`;
    if (!isAt || (ifNoneMatch === '*' && current !== undefined)) {
      throw new I18nChangedError({ kind: 'catalog', name });
    }
    const version = (current?.version ?? 0) + 1;
    const catalog = i18nCheck.catalog({ name, type, values });
    written.set(name, { version, catalog });
    ctx?.find(HTTP_RESPONSE)?.setHeader('ETag', `"v${String(version)}"`);
    return Promise.resolve(catalog);
  }
}

/** Every request of the HTTP clients, sent to the local server: the reader and the webhooks. */
const forward: MemoryHttpClientHandler = async (request) => {
  const body = request.body instanceof Uint8Array ? request.body : undefined;
  const response = await fetch(request.url.replace(SERVICE, base), {
    method: request.method,
    headers: request.headers,
    ...(body === undefined ? {} : { body }),
  });
  return {
    status: response.status,
    headers: Object.fromEntries(response.headers),
    body: new Uint8Array(await response.arrayBuffer()),
  };
};

/** Posts a notice to the webhook, signed with `secrets` under `id`, or unsigned. */
const notify = (
  body: unknown,
  options: { readonly id?: string; readonly secrets?: readonly string[] } = {},
): Promise<Response> => {
  const text = JSON.stringify(body);
  const headers =
    options.secrets === undefined
      ? {}
      : {
          ...webhookSignature.sign({
            id: options.id ?? `msg_${String(Math.random())}`,
            body: text,
            secrets: options.secrets,
          }),
        };
  return fetch(`${base}/leyyo/i18n/changes`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...headers },
    body: text,
  });
};

/** A notice as `@leyyo/webhook` sends it. */
const notice = (type: string, data: unknown): unknown => ({
  type,
  timestamp: new Date().toISOString(),
  data,
});

// One process plays both: a text server that emits webhooks and a service with its webhook.
beforeAll(async () => {
  config.$testReset();
  config.load({
    sources: [testTool.source({ PROTECT_MASTER_KEYS: randomBytes(32).toString('base64') })],
  });
  dataProtection.attachMemory();
  await keyRing.refresh();
  webhooks.attachMemory();
  MemoryHttpClientProvider.create().client({ timeoutMs: 5_000 }).handle(forward).attach();
  const server = NodeHttpProvider.create().http({ port: 0, host: '127.0.0.1' }).attach();
  httpServer.mount({
    controllers: [
      ReadController,
      ResourceController,
      CatalogController,
      i18nWebhookApi({
        secrets: () => [secret],
        onChange: (change) => {
          heard.push(change);
        },
      }),
    ],
  });
  const address = await server.listen();
  base = `http://127.0.0.1:${String(address.port)}`;
  new HttpClient({ name: 'texts', baseUrl: base }).attach();
  const created = await webhookEndpoints.create({
    owner: 'orders',
    url: `${SERVICE}/leyyo/i18n/changes`,
    types: ['i18n.*'],
  });
  secret = created.secret;
});

afterAll(async () => {
  await httpServer.close();
  httpServer.$testReset();
  webhooks.$testReset();
  provider.$testClear('http-server');
  provider.$testClear('http-client');
  await testResets.$testRun();
  config.$testReset();
});

describe('over HTTP', () => {
  test('[i18n-t132] the text server names the change through @leyyo/webhook; the service reads the texts again', async () => {
    i18nClient.configure({ mode: 'server', reader: httpI18nReader('texts') });
    testMatch.same(await i18nClient.bundlePlain(['company.p.web'], 'tr', { tenant: ['acme'] }), {
      'company.p.Task#properties': { code: 'İş no' },
    });
    testMatch.same(await i18nClient.catalogPlain(['company.p.Task#properties'], 'en', {}), {
      'company.p.Task#properties': { code: 'Task no' },
    });
    // The text server changes the catalog and tells the service, by name only.
    const notifier = webhookI18nNotifier({ owner: 'orders', bundles: ['company.p.web'] });
    const changed = { code: { tr: 'Kod', en: 'Code' } };
    catalogs.set('company.p.Task#properties', changed);
    await notifier.catalogsChanged({
      catalogs: { 'company.p.Task#properties': changed, 'company.other.Thing': {} },
      bundles: { 'company.p.Task#properties': ['company.p.web'] },
    });
    await webhooks.runDue(new Date());
    const { items } = await webhooks.listDeliveries({ owner: 'orders' });
    assert.equal(items.length, 1);
    assert.equal(items[0]?.status, 'succeeded');
    testMatch.same(heard.at(-1), { kind: 'catalogs', catalogs: ['company.p.Task#properties'] });
    testMatch.same(await i18nClient.catalogPlain(['company.p.Task#properties'], 'en', {}), {
      'company.p.Task#properties': { code: 'Code' },
    });
  });

  test('[i18n-t124] a service in the app mode sends its resources; the server mode reads them', async () => {
    i18nClient.configure({
      mode: 'app',
      reader: httpI18nReader('texts'),
      sender: httpI18nSender('texts'),
    });
    await i18nClient.sendResource('company.p.Product', '3425678|03', {
      name: { tr: 'Bmw 316 XU' },
    });
    i18nClient.configure({ mode: 'server', reader: httpI18nReader('texts') });
    testMatch.same(
      await i18nClient.resourcePlain('company.p.Product', ['3425678|03', 'none'], 'tr', {}),
      { '3425678|03': { name: 'Bmw 316 XU' } },
    );
  });

  test('[i18n-t152] a write that names the version it read is refused with 412 once another writer was first, so nothing of that one is lost', async () => {
    const put = (en: string, headers: Record<string, string>): Promise<Response> =>
      fetch(`${base}/leyyo/i18n/catalogs/company.p`, {
        method: 'PUT',
        headers: { 'content-type': 'application/json', ...headers },
        body: JSON.stringify({ type: 'catalog', values: { title: { en } } }),
      });
    const created = await put('Tasks', { 'If-None-Match': '*' });
    assert.equal(created.status, 200);
    const read = created.headers.get('etag') ?? '';
    assert.equal(read, '"v1"');
    assert.equal((await put('Again', { 'If-None-Match': '*' })).status, 412);
    assert.equal((await put('My tasks', { 'If-Match': read })).status, 200);
    const late = await put('Late', { 'If-Match': read });
    assert.equal(late.status, 412);
    testMatch.like(await late.json(), { name: 'leyyo.i18n.I18nChangedError' });
    testMatch.same(written.get('company.p')?.catalog.values, { title: { en: 'My tasks' } });
  });

  test('[i18n-t133] resource and bundle notices clear by name; a notice of an unknown type is taken and ignored', async () => {
    i18nClient.configure({ mode: 'server', reader: httpI18nReader('texts') });
    resources.set('company.p.Product 7', { name: { tr: 'Eski' } });
    testMatch.same(await i18nClient.resourcePlain('company.p.Product', ['7'], 'tr', {}), {
      '7': { name: 'Eski' },
    });
    resources.set('company.p.Product 7', { name: { tr: 'Yeni' } });
    const sent = await notify(
      notice(I18N_CHANGE_TYPES.resources, { entity: 'company.p.Product', keys: ['7'] }),
      { secrets: [secret] },
    );
    assert.equal(sent.status, 204);
    testMatch.same(await i18nClient.resourcePlain('company.p.Product', ['7'], 'tr', {}), {
      '7': { name: 'Yeni' },
    });
    assert.equal(
      (
        await notify(notice(I18N_CHANGE_TYPES.bundle, { bundle: 'company.p.web' }), {
          secrets: [secret],
        })
      ).status,
      204,
    );
    testMatch.same(heard.at(-1), { kind: 'bundle', bundle: 'company.p.web' });
    const count = heard.length;
    assert.equal(
      (await notify(notice('i18n.languages-changed', {}), { secrets: [secret] })).status,
      204,
    );
    assert.equal(heard.length, count);
  });
});

describe('security of the webhook', () => {
  test('[i18n-t134] the webhook does not open without secrets; a second one never replaces the first', () => {
    assert.throws(
      () => i18nWebhookApi(undefined as unknown as Parameters<typeof i18nWebhookApi>[0]),
      DeveloperError,
    );
    assert.equal(
      testTool.codeOf(() => i18nWebhookApi({} as Parameters<typeof i18nWebhookApi>[0])),
      'leyyo.i18n.webhook.no-secrets',
    );
    assert.equal(
      testTool.codeOf(() => i18nWebhookApi({ secrets: ['whsec_other'] })),
      'leyyo.i18n.webhook.opened-twice',
    );
  });

  test('[i18n-t135] a notice without a valid signature is refused with 401 before its body is read', async () => {
    const count = heard.length;
    const body = notice(I18N_CHANGE_TYPES.catalogs, { catalogs: ['company.p.Task#properties'] });
    assert.equal((await notify(body)).status, 401);
    assert.equal((await notify(body, { secrets: [webhookSignature.createSecret()] })).status, 401);
    assert.equal(
      (await notify({ type: null }, { secrets: [webhookSignature.createSecret()] })).status,
      401,
    );
    assert.equal(heard.length, count);
  });

  test('[i18n-t136] a signed notice with malformed data is refused with 422 and clears nothing', async () => {
    const count = heard.length;
    for (const body of [
      notice(I18N_CHANGE_TYPES.catalogs, { catalogs: 'x' }),
      notice(I18N_CHANGE_TYPES.catalogs, { catalogs: ['not a name'] }),
      notice(I18N_CHANGE_TYPES.resources, { entity: '', keys: ['1'] }),
      notice(I18N_CHANGE_TYPES.bundle, null),
    ]) {
      assert.equal((await notify(body, { secrets: [secret] })).status, 422, JSON.stringify(body));
    }
    assert.equal(heard.length, count);
  });

  test('[i18n-t137] a notice repeated with its webhook-id runs again by default, without a store of ids', async () => {
    const count = heard.length;
    const body = notice(I18N_CHANGE_TYPES.catalogs, { catalogs: ['company.p.Task#properties'] });
    assert.equal((await notify(body, { id: 'msg_t137', secrets: [secret] })).status, 204);
    assert.equal((await notify(body, { id: 'msg_t137', secrets: [secret] })).status, 204);
    assert.equal(heard.length, count + 2);
    assert.equal(webhookReceivers.find(), undefined);
  });
});
