import { afterEach, beforeEach, describe, test } from 'vitest';
import { strict as assert } from 'node:assert';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  asl,
  callLanguage,
  config,
  ConflictError,
  defineEnricher,
  DeveloperError,
  envSource,
  ErrorDef,
  errorTexts,
  Field,
  Fqn,
  type HandlerContext,
  languagePolicy,
  Output,
  packageAssets,
  provider,
  testResets,
  defineNamespace,
} from '@leyyo/core';
import { testMatch, testTool } from '@leyyo/core/testing';
import { texts } from '@leyyo/common-i18n';
import { contract, Get, HttpApi } from '@leyyo/common-http';
import { Controller, HTTP_REQUEST, httpServer, MemoryHttpProvider } from '@leyyo/server';
import { locales } from '@leyyo/i18n-locale';

/** The FQN prefix of the errors of this test file. */
const FQN = defineNamespace('velo.shop');

/** The developer error a call throws, for its key and params. */
const thrown = (work: () => unknown): DeveloperError => testTool.errorOf(work) as DeveloperError;

afterEach(async () => {
  await testResets.$testRun();
});

describe('standard tags', () => {
  test('[i18n-t83] are taken without registering, canonical', () => {
    assert.equal(locales.find('pt-br'), 'pt-BR');
    assert.equal(locales.find('ZH-hant-tw'), 'zh-Hant-TW');
    assert.equal(locales.find('sr_latn_rs'), 'sr-Latn-RS');
    assert.equal(locales.find('EN-us-X-Foo'), 'en-US');
    assert.equal(locales.find('en-Foo-Bar'), undefined);
    testMatch.same(locales.registered, []);
  });

  test('[i18n-t84] a standard tag is not registered; the fix says so', () => {
    const error = thrown(() => locales.register('pt-br'));
    assert.ok(error.message.includes('needs no registration'));
    testMatch.like(error.params, { $code: 'leyyo.i18n.invalid-locale' });
    assert.ok(String(error.params['fix']).includes("Use 'pt-BR' without registering it"));
  });
});

describe('custom locales', () => {
  test('[i18n-t85] are registered in the -x- form, canonical', () => {
    assert.equal(locales.register('EN-x-Foo-BAR', { parent: 'en' }), 'en-x-foo-bar');
    assert.equal(locales.register('pt-br-x-legal'), 'pt-BR-x-legal');
    testMatch.same(locales.registered, ['en-x-foo-bar', 'pt-BR-x-legal']);
    assert.equal(locales.find('en-X-foo-bar'), 'en-x-foo-bar');
    // An unregistered custom tag of a caller is its standard part.
    assert.equal(locales.find('pt-BR-x-other'), 'pt-BR');
  });

  test('[i18n-t86] another form is refused; the fix gives the -x- form', () => {
    const error = thrown(() => locales.register('en-Foo-Bar'));
    testMatch.like(error.params, {
      $code: 'leyyo.i18n.invalid-locale',
      locale: 'en-Foo-Bar',
    });
    assert.equal(error.message, 'The locale en-Foo-Bar is not a BCP 47 tag');
    assert.equal(
      String(error.params['fix']),
      "Register it as 'en-x-foo-bar' and keep 'en-Foo-Bar' as an alias: locales.register('en-x-foo-bar', { aliases: ['en-Foo-Bar'] }).",
    );
    assert.ok(
      String(thrown(() => locales.register('tr-TR-Ist-Avr')).params['fix']).includes(
        "'tr-TR-x-ist-avr'",
      ),
    );
    assert.ok(
      String(thrown(() => locales.register('!!')).params['fix']).includes(
        "locales.register('en-x-name')",
      ),
    );
  });

  test('[i18n-t138] a standard tag registered as a name gets a custom tag of the same words', () => {
    const fixOf = (tag: string): string =>
      String(thrown(() => locales.register(tag)).params['fix']);
    assert.ok(fixOf('en-Velo-Partner').includes("locales.register('en-x-velo-partner')"));
    assert.ok(fixOf('pt-BR').includes("locales.register('pt-BR-x-name')"));
    assert.ok(fixOf('de-AT-1996').includes("locales.register('de-AT-x-1996')"));
  });

  test('[i18n-t87] a name is registered once, in any spelling', () => {
    locales.register('en-x-foo-bar', { aliases: ['en-Foo-Bar'] });
    for (const spelling of ['en-x-foo-bar', 'EN-X-FOO-BAR', 'en_x_foo_bar']) {
      const error = thrown(() => locales.register(spelling));
      testMatch.like(error.params, {
        $code: 'leyyo.i18n.duplicate-locale',
        canonical: 'en-x-foo-bar',
      });
    }
    testMatch.same(locales.registered, ['en-x-foo-bar']);
  });

  test('[i18n-t88] a parent is standard or registered before', () => {
    testMatch.like(thrown(() => locales.register('en-x-a', { parent: 'en-x-b' })).params, {
      $code: 'leyyo.i18n.unknown-locale',
      locale: 'en-x-b',
    });
    testMatch.like(thrown(() => locales.register('en-x-a', { parent: 'no tag' })).params, {
      $code: 'leyyo.i18n.unknown-locale',
    });
    locales.register('en-x-b', { parent: 'en-GB' });
    assert.equal(locales.register('en-x-a', { parent: 'EN-X-B' }), 'en-x-a');
  });
});

describe('aliases', () => {
  test('[i18n-t89] lead a caller to the registered tag', () => {
    locales.register('en-x-foo-bar', { parent: 'en', aliases: ['en-Foo-Bar', 'foo_bar'] });
    assert.equal(locales.find('en-foo-bar'), 'en-x-foo-bar');
    assert.equal(locales.find('FOO-BAR'), 'en-x-foo-bar');
    testMatch.same(locales.negotiate('en-Foo-Bar;q=0.9, de;q=0.1'), {
      locale: 'en-x-foo-bar',
      language: 'en',
    });
  });

  test('[i18n-t90] are unique and never a registered tag', () => {
    locales.register('en-x-foo', { aliases: ['en-Foo'] });
    testMatch.like(thrown(() => locales.register('en-x-bar', { aliases: ['EN_FOO'] })).params, {
      $code: 'leyyo.i18n.duplicate-locale-alias',
      taken: 'en-x-foo',
    });
    testMatch.like(thrown(() => locales.register('en-x-bar', { aliases: ['en-X-Foo'] })).params, {
      $code: 'leyyo.i18n.duplicate-locale-alias',
      taken: 'en-x-foo',
    });
    testMatch.like(thrown(() => locales.register('en-x-bar', { aliases: ['EN-X-BAR'] })).params, {
      $code: 'leyyo.i18n.duplicate-locale-alias',
    });
    testMatch.like(thrown(() => locales.register('en-x-bar', { aliases: ['en foo'] })).params, {
      $code: 'leyyo.i18n.invalid-locale-alias',
    });
    // A tag never takes the spelling of an alias either.
    locales.register('en-x-bar', { aliases: ['en-x-zed'] });
    testMatch.like(thrown(() => locales.register('en-x-zed')).params, {
      $code: 'leyyo.i18n.duplicate-locale',
    });
  });
});

describe('startup only', () => {
  test('[i18n-t91] registering and configuring are refused after the first call', () => {
    locales.register('en-x-early');
    assert.equal(locales.negotiate('tr')?.locale, 'tr');
    testMatch.like(thrown(() => locales.register('en-x-late')).params, {
      $code: 'leyyo.i18n.locale-late',
    });
    testMatch.like(
      thrown(() => {
        locales.configure({ allowed: ['en'] });
      }).params,
      {
        $code: 'leyyo.i18n.locale-late',
      },
    );
    testMatch.same(locales.registered, ['en-x-early']);
  });

  test('[i18n-t92] the first text lookup counts as a call too', () => {
    locales.chain('en');
    testMatch.like(thrown(() => locales.register('en-x-late')).params, {
      $code: 'leyyo.i18n.locale-late',
    });
  });

  test('[i18n-t93] an allowed locale is standard or registered', () => {
    testMatch.like(
      thrown(() => {
        locales.configure({ allowed: ['en', 'en-x-none'] });
      }).params,
      {
        $code: 'leyyo.i18n.unknown-locale',
        locale: 'en-x-none',
      },
    );
    locales.register('en-x-legal');
    locales.configure({ allowed: ['EN', 'pt-br', 'en-X-legal', 'en'] });
    testMatch.same(locales.allowed, ['en', 'pt-BR', 'en-x-legal']);
  });
});

describe('fallback chain', () => {
  test('[i18n-t94] the locale, its shorter forms, then the default language', () => {
    locales.register('pt-BR-x-legal');
    // The default keeps its region only under the policy of the locales.
    locales.attach();
    callLanguage.setDefault('en-GB');
    testMatch.same(locales.chain('pt-BR-x-legal'), ['pt-BR-x-legal', 'pt-BR', 'pt', 'en-GB', 'en']);
    testMatch.same(locales.chain('zh-hant-tw'), ['zh-Hant-TW', 'zh-Hant', 'zh', 'en-GB', 'en']);
    testMatch.same(locales.chain('en'), ['en', 'en-GB']);
  });

  test('[i18n-t95] a parent given at registration wins', () => {
    locales.register('en-x-foo', { parent: 'en-GB' });
    locales.register('en-x-foo-bar', { parent: 'en-x-foo', aliases: ['en-Foo-Bar'] });
    testMatch.same(locales.chain('en-Foo-Bar'), ['en-x-foo-bar', 'en-x-foo', 'en-GB', 'en']);
  });
});

describe('negotiation', () => {
  test('[i18n-t96] without allowed locales the first choice is taken as it is', () => {
    testMatch.same(locales.negotiate('zh-hant-tw, en;q=0.5'), {
      locale: 'zh-Hant-TW',
      language: 'zh',
    });
    testMatch.same(locales.negotiate('*, en-x-unknown;q=0.4'), { locale: 'en', language: 'en' });
    // Nothing the service speaks: no locale; the caller applies its default.
    assert.equal(locales.negotiate('xx yy, ;q=0'), undefined);
    assert.equal(locales.negotiate(undefined), undefined);
  });

  test('[i18n-t97] the closest allowed locale, by the order of the choices', () => {
    locales.register('pt-BR-x-legal');
    locales.configure({ allowed: ['en', 'tr', 'pt-BR', 'pt-BR-x-legal', 'zh-Hant'] });
    const of = (header: string): string | undefined => locales.negotiate(header)?.locale;
    assert.equal(of('pt-BR-x-legal'), 'pt-BR-x-legal');
    assert.equal(of('pt-br'), 'pt-BR');
    assert.equal(of('pt-PT, en;q=0.1'), 'pt-BR');
    assert.equal(of('zh-Hant-TW'), 'zh-Hant');
    assert.equal(of('de, tr-TR;q=0.8, en;q=0.9'), 'en');
    assert.equal(of('de'), undefined);
    assert.equal(locales.negotiate('zh-Hant-TW')?.language, 'zh');
  });

  test('[i18n-t98] nothing allowed matches: no locale, whatever the default language is', () => {
    callLanguage.setDefault('de');
    locales.configure({ allowed: ['tr', 'en'] });
    assert.equal(locales.negotiate('fr'), undefined);
  });

  test('[i18n-t99] attached, the locales are the language policy of the call', () => {
    asl.$test({}, () => {
      assert.doesNotThrow(() => {
        callLanguage.set('zh-Hant-TW');
      });
      assert.equal(callLanguage.locale, 'zh');
    });
    locales.attach();
    assert.equal(languagePolicy.isUsed, true);
    asl.$test({}, () => {
      callLanguage.set('zh-hant-tw');
      assert.equal(callLanguage.value, 'zh');
      assert.equal(callLanguage.locale, 'zh-Hant-TW');
    });
  });
});

describe('formatting', () => {
  test('[i18n-t100] a standard locale formats as itself, a custom one as its parent or standard part', () => {
    locales.register('pt-BR-x-legal');
    locales.register('en-x-foo', { parent: 'de-CH' });
    locales.register('en-x-foo-bar', { parent: 'en-x-foo' });
    assert.equal(locales.format('zh-hant-tw'), 'zh-Hant-TW');
    assert.equal(locales.format('pt-BR-x-legal'), 'pt-BR');
    assert.equal(locales.format('en-x-foo-bar'), 'de-CH');
    assert.equal(new Intl.NumberFormat(locales.format('pt-BR-x-legal')).format(1234.5), '1.234,5');
    // Intl itself takes the full locale of a call with its private-use part.
    locales.attach();
    asl.$test({}, () => {
      callLanguage.set('pt-BR-x-legal');
      assert.equal(new Intl.NumberFormat(callLanguage.locale).format(1234.5), '1.234,5');
    });
  });
});

describe('texts per locale', () => {
  let root = '';

  function write(language: string, value: unknown): void {
    const dir = join(root, 'assets', 'i18n');
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, `${language}.json`), JSON.stringify(value));
  }

  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), 'leyyo-locale-'));
    packageAssets.useAppDir(join(root, 'assets'));
    write('en', { 'velo.shop.Order': { title: 'Order', total: 'Total', note: 'Note' } });
    write('pt', { 'velo.shop.Order': { title: 'Pedido', total: 'Total geral' } });
    write('pt-BR', { 'velo.shop.Order': { title: 'Pedido (BR)' } });
    write('pt-BR-x-legal', { 'velo.shop.Order': { title: 'Pedido jurídico' } });
  });

  afterEach(() => {
    packageAssets.$testReset();
    rmSync(root, { recursive: true, force: true });
  });

  test('[i18n-t101] a text comes from the first locale of the chain that has it', () => {
    locales.register('pt-BR-x-legal');
    locales.attach();
    const find = (key: string, language: string): string | undefined =>
      texts.find('velo.shop.Order', key, { language });
    assert.equal(find('title', 'pt-BR-x-legal'), 'Pedido jurídico');
    assert.equal(find('title', 'pt-BR'), 'Pedido (BR)');
    assert.equal(find('total', 'pt-BR-x-legal'), 'Total geral');
    assert.equal(find('note', 'pt-BR-x-legal'), 'Note');
    testMatch.same(texts.entries('velo.shop.Order', { language: 'pt-BR-x-legal' }), {
      title: 'Pedido jurídico',
      total: 'Total geral',
      note: 'Note',
    });
    asl.$test({}, () => {
      callLanguage.set(languagePolicy.negotiate('pt-BR-x-legal;q=0.9') ?? 'en');
      assert.equal(texts.find('velo.shop.Order', 'title'), 'Pedido jurídico');
    });
  });

  test('[i18n-t102] a text file of a locale is named after its canonical tag, registered', () => {
    testMatch.like(
      thrown(() => {
        locales.attach();
      }).params,
      {
        $code: 'leyyo.i18n.locale-file',
        language: 'pt-BR-x-legal',
      },
    );
    write('zh-hant', { 'velo.shop.Order': { title: 'x' } });
    texts.load();
    locales.register('pt-BR-x-legal');
    const error = thrown(() => {
      locales.attach();
    });
    testMatch.like(error.params, { $code: 'leyyo.i18n.locale-file', language: 'zh-hant' });
    assert.equal(String(error.params['fix']), 'Rename assets/i18n/zh-hant.json to zh-Hant.json.');
  });
});

const source = envSource({ env: {} });

@ErrorDef(FQN, { message: 'Order {{orderId}} is locked' })
class OrderLockedError extends ConflictError {}

/** The language a call reached, as the order route answers it. */
class CallLanguageDto {
  @Field('string')
  language!: string;
  @Field('string')
  locale!: string;
  @Field('string | undefined')
  title?: string;
}

@HttpApi('/orders')
class OrderApi {
  @Get()
  @Output(CallLanguageDto)
  list(): Promise<{ language: string; locale: string; title: string | undefined }> {
    return contract({});
  }

  @Get('/locked')
  locked(): Promise<void> {
    return contract({});
  }
}

/** What a caller middleware (`@CallerLanguage()` of `@leyyo/caller-language`) does. */
const language = defineEnricher({
  fqn: 'velo.shop.TestLanguage',
  contexts: ['http'],
  callback: (ctx: HandlerContext) => {
    const header = ctx.find(HTTP_REQUEST)?.headers['accept-language'];
    const tag = languagePolicy.negotiate(typeof header === 'string' ? header : '');
    if (tag !== undefined) {
      callLanguage.set(tag);
    }
  },
});
const TestLanguage = language.factory(() => language.decorate());

@Fqn('velo.shop.OrderController')
@Controller()
@TestLanguage()
class OrderController extends OrderApi {
  override list(): Promise<{ language: string; locale: string; title: string | undefined }> {
    return Promise.resolve({
      language: callLanguage.value,
      locale: callLanguage.locale,
      title: texts.find('velo.shop.error', 'OrderLockedError', { params: { orderId: 1 } }),
    });
  }

  override locked(): Promise<void> {
    return Promise.reject(new OrderLockedError({ orderId: 5 }));
  }
}

describe('over HTTP', () => {
  let root = '';

  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), 'leyyo-locale-http-'));
    const dir = join(root, 'assets', 'i18n');
    mkdirSync(dir, { recursive: true });
    writeFileSync(
      join(dir, 'en.json'),
      JSON.stringify({ 'velo.shop.error': { OrderLockedError: 'Order {{orderId}} is locked' } }),
    );
    writeFileSync(
      join(dir, 'en-x-foo-bar.json'),
      JSON.stringify({
        'velo.shop.error': { OrderLockedError: 'Foo order {{orderId}} is locked' },
      }),
    );
    packageAssets.useAppDir(join(root, 'assets'));
    config.load({ sources: [source] });
    locales.register('en-x-foo-bar', { parent: 'en', aliases: ['en-Foo-Bar'] });
    locales.configure({ allowed: ['en', 'tr', 'zh-Hant', 'en-x-foo-bar'] });
    locales.attach();
    errorTexts.use(texts.errorSource);
  });

  afterEach(async () => {
    await httpServer.close();
    httpServer.$testReset();
    provider.$testClear('http-server');
    packageAssets.$testReset();
    rmSync(root, { recursive: true, force: true });
  });

  test('[i18n-t103] Accept-Language gets the closest locale through the language policy', async () => {
    const server = MemoryHttpProvider.create().attach();
    httpServer.mount({ controllers: [OrderController] });
    const ask = async (header?: string): Promise<{ body: unknown }> => {
      const reply = await server.inject({
        method: 'GET',
        path: '/orders',
        headers: header === undefined ? {} : { 'accept-language': header },
      });
      assert.equal(reply.status, 200);
      return { body: reply.body };
    };
    testMatch.same(await ask('zh-hant-tw, en;q=0.5'), {
      body: { language: 'zh', locale: 'zh-Hant', title: 'Order 1 is locked' },
    });
    testMatch.same(await ask('en-Foo-Bar'), {
      body: { language: 'en', locale: 'en-x-foo-bar', title: 'Foo order 1 is locked' },
    });
    testMatch.like(await ask('de'), { body: { locale: 'en' } });
    testMatch.like(await ask(), { body: { locale: 'en' } });
  });

  test('[i18n-t104] an error answer is written in the locale and says so', async () => {
    const server = MemoryHttpProvider.create().attach();
    httpServer.mount({ controllers: [OrderController] });
    const reply = await server.inject({
      method: 'GET',
      path: '/orders/locked',
      headers: { 'accept-language': 'en-Foo-Bar' },
    });
    assert.equal(reply.status, 409);
    assert.equal(reply.headers['Content-Language'], 'en-x-foo-bar');
    testMatch.like(reply.body, { message: 'Foo order 5 is locked' });
  });

  test('[i18n-t105] an alias to a standard tag reaches the call as its target', async () => {
    locales.alias('ZH-tw', 'zh-Hant');
    const server = MemoryHttpProvider.create().attach();
    httpServer.mount({ controllers: [OrderController] });
    const reply = await server.inject({
      method: 'GET',
      path: '/orders',
      headers: { 'accept-language': 'zh-TW' },
    });
    assert.equal(reply.status, 200);
    testMatch.same(reply.body, { language: 'zh', locale: 'zh-Hant', title: 'Order 1 is locked' });
    const error = await server.inject({
      method: 'GET',
      path: '/orders/locked',
      headers: { 'accept-language': 'zh-tw' },
    });
    assert.equal(error.status, 409);
    assert.equal(error.headers['Content-Language'], 'zh-Hant');
  });

  test('[i18n-t106] a caller asking for nothing allowed gets the default texts and no Content-Language', async () => {
    const server = MemoryHttpProvider.create().attach();
    httpServer.mount({ controllers: [OrderController] });
    const reply = await server.inject({
      method: 'GET',
      path: '/orders',
      headers: { 'accept-language': 'de, fr;q=0.5' },
    });
    assert.equal(reply.status, 200);
    testMatch.like(reply.body, { locale: 'en', title: 'Order 1 is locked' });
    assert.equal(reply.headers['Content-Language'], undefined);
  });
});

describe('the language policy', () => {
  test('[i18n-t107] accepts standard, custom and alias tags, cut to the allowed ones', () => {
    locales.register('en-x-foo-bar', { parent: 'en', aliases: ['en-Foo-Bar'] });
    locales.configure({ allowed: ['en', 'tr', 'pt-BR', 'zh-Hant', 'en-x-foo-bar'] });
    locales.attach();
    assert.equal(languagePolicy.accept('pt-br'), 'pt-BR');
    assert.equal(languagePolicy.accept('zh-Hant-TW'), 'zh-Hant');
    assert.equal(languagePolicy.accept('en-Foo-Bar'), 'en-x-foo-bar');
    assert.equal(languagePolicy.accept('tr-TR'), 'tr');
    assert.equal(languagePolicy.accept('de'), undefined);
    assert.equal(languagePolicy.accept('x y'), undefined);
    assert.equal(languagePolicy.negotiate('de, en-foo-bar;q=0.5'), 'en-x-foo-bar');
    assert.equal(languagePolicy.negotiate('de'), undefined);
    assert.equal(languagePolicy.languageOf('zh-Hant'), 'zh');
    asl.$test({}, () => {
      callLanguage.set('en-Foo-Bar');
      assert.equal(callLanguage.value, 'en');
      assert.equal(callLanguage.locale, 'en-x-foo-bar');
      assert.throws(() => {
        callLanguage.set('de');
      }, DeveloperError);
    });
  });

  test('[i18n-t108] a second attach meets the policy in use; a reset takes it back', () => {
    locales.attach();
    testMatch.like(
      thrown(() => {
        locales.attach();
      }).params,
      { $code: 'leyyo.core.language-policy.repeated' },
    );
    locales.$testReset();
    assert.equal(languagePolicy.isUsed, false);
    assert.equal(languagePolicy.accept('pt-BR'), 'pt');
  });
});

describe('aliases of any locale', () => {
  test('[i18n-t109] an alias to a standard tag leads negotiate and accept to its target', () => {
    assert.equal(locales.alias('zh-TW', 'zh-hant-tw'), 'zh-Hant-TW');
    assert.equal(locales.alias('no', 'nb'), 'nb');
    assert.equal(locales.find('zh-TW'), 'zh-Hant-TW');
    assert.equal(locales.accept('no'), 'nb');
    testMatch.same(locales.negotiate('de;q=0.1, zh-TW'), { locale: 'zh-Hant-TW', language: 'zh' });
    // The deprecated ISO codes are canonical in Intl.Locale already; an alias of them is harmless.
    assert.equal(locales.find('iw'), 'he');
  });

  test('[i18n-t110] the alias is matched in any case and spelling; allowed locales cut the target', () => {
    locales.register('en-x-foo-bar', { parent: 'en' });
    locales.alias('foo', 'en-x-foo-bar');
    locales.alias('ZH-tw', 'zh-Hant-TW');
    locales.configure({ allowed: ['en', 'zh-Hant', 'en-x-foo-bar'] });
    assert.equal(locales.accept('zh_tw'), 'zh-Hant');
    assert.equal(locales.accept('FOO'), 'en-x-foo-bar');
    assert.equal(locales.negotiate('Zh-Tw')?.locale, 'zh-Hant');
    locales.attach();
    assert.equal(languagePolicy.accept('zh-tw'), 'zh-Hant');
    asl.$test({}, () => {
      callLanguage.set('ZH-TW');
      assert.equal(callLanguage.locale, 'zh-Hant');
      assert.equal(callLanguage.value, 'zh');
    });
  });

  test('[i18n-t111] an alias is unique across both tables', () => {
    locales.register('en-x-foo', { aliases: ['en-Foo'] });
    locales.alias('iw', 'he');
    testMatch.like(thrown(() => locales.alias('IW', 'yi')).params, {
      $code: 'leyyo.i18n.duplicate-locale-alias',
      taken: 'he',
    });
    testMatch.like(thrown(() => locales.alias('en_foo', 'en')).params, {
      $code: 'leyyo.i18n.duplicate-locale-alias',
      taken: 'en-x-foo',
    });
    testMatch.like(thrown(() => locales.register('en-x-bar', { aliases: ['iw'] })).params, {
      $code: 'leyyo.i18n.duplicate-locale-alias',
      taken: 'he',
    });
    testMatch.like(thrown(() => locales.alias('a b', 'en')).params, {
      $code: 'leyyo.i18n.invalid-locale-alias',
    });
  });

  test('[i18n-t112] an alias is never a registered tag nor its own target', () => {
    locales.register('en-x-foo');
    testMatch.like(thrown(() => locales.alias('EN-X-FOO', 'en')).params, {
      $code: 'leyyo.i18n.duplicate-locale-alias',
      taken: 'en-x-foo',
    });
    testMatch.like(thrown(() => locales.alias('PT-br', 'pt-BR')).params, {
      $code: 'leyyo.i18n.duplicate-locale-alias',
    });
    locales.alias('en-x-zed', 'en');
    testMatch.like(thrown(() => locales.register('en-x-zed')).params, {
      $code: 'leyyo.i18n.duplicate-locale',
    });
  });

  test('[i18n-t113] the target is a standard tag or a registered custom locale', () => {
    testMatch.like(thrown(() => locales.alias('foo', 'en-x-none')).params, {
      $code: 'leyyo.i18n.unknown-locale',
      locale: 'en-x-none',
      of: 'foo',
    });
    testMatch.like(thrown(() => locales.alias('foo', 'no tag')).params, {
      $code: 'leyyo.i18n.unknown-locale',
    });
    assert.equal(locales.find('foo'), 'foo');
  });

  test('[i18n-t114] an alias is refused after the first call', () => {
    locales.alias('zh-TW', 'zh-Hant-TW');
    locales.negotiate('en');
    testMatch.like(thrown(() => locales.alias('no', 'nb')).params, {
      $code: 'leyyo.i18n.locale-late',
    });
    assert.equal(locales.find('no'), 'no');
  });
});

describe('Accept-Language edge cases', () => {
  test('[i18n-t115] q=0 excludes a tag, also when it is the only one', () => {
    locales.configure({ allowed: ['en', 'tr'] });
    assert.equal(locales.negotiate('tr;q=0'), undefined);
    assert.equal(locales.negotiate('tr;q=0.000, en;q=0.1')?.locale, 'en');
    assert.equal(locales.negotiate('tr;q=0, *;q=0.5'), undefined);
  });

  test('[i18n-t116] malformed weights leave their entry out; q is matched in any case', () => {
    locales.configure({ allowed: ['en', 'tr', 'de'] });
    assert.equal(locales.negotiate('tr;q=2, en;q=0.5')?.locale, 'en');
    assert.equal(locales.negotiate('tr;q=abc, en;q=0.1')?.locale, 'en');
    assert.equal(locales.negotiate('tr;q=, en;q=0.1')?.locale, 'en');
    assert.equal(locales.negotiate('tr;q=0.5555, en;q=0.1')?.locale, 'en');
    assert.equal(locales.negotiate('tr;q=1.001, en;q=0.1')?.locale, 'en');
    assert.equal(locales.negotiate('en;Q=0.2, tr;q=0.3')?.locale, 'tr');
    assert.equal(locales.negotiate('de;q=1.000, tr')?.locale, 'de');
    assert.equal(locales.negotiate(';;;, ,'), undefined);
  });

  test('[i18n-t117] extensions are dropped; a private-use-only tag is malformed', () => {
    locales.register('en-x-foo-bar', { parent: 'en' });
    assert.equal(locales.negotiate('en-US-u-ca-buddhist')?.locale, 'en-US');
    assert.equal(locales.negotiate('de-t-en-h0-hybrid')?.locale, 'de');
    assert.equal(locales.negotiate('x-foo'), undefined);
    assert.equal(locales.negotiate('en-x-foo-bar')?.locale, 'en-x-foo-bar');
    assert.equal(locales.negotiate('en-u-nu-thai-x-foo-bar')?.locale, 'en-x-foo-bar');
  });

  test('[i18n-t118] a locale of another script is never taken: zh-TW is zh-Hant', () => {
    locales.configure({ allowed: ['en', 'zh', 'zh-Hans', 'zh-Hant', 'sr'] });
    assert.equal(locales.negotiate('zh-TW')?.locale, 'zh-Hant');
    assert.equal(locales.negotiate('zh-CN')?.locale, 'zh');
    assert.equal(locales.negotiate('zh-Hant-HK')?.locale, 'zh-Hant');
    // sr is Cyrillic; a reader of sr-Latn gets nothing rather than another script.
    assert.equal(locales.negotiate('sr-Latn-RS'), undefined);
    assert.equal(locales.negotiate('sr-Cyrl-RS')?.locale, 'sr');
  });

  test('[i18n-t119] without a locale of its script, the next choice of the caller is taken', () => {
    locales.configure({ allowed: ['en', 'zh-Hans'] });
    assert.equal(locales.negotiate('zh-TW, en;q=0.5')?.locale, 'en');
    assert.equal(locales.negotiate('zh-TW'), undefined);
  });

  test('[i18n-t120] tags are matched in any case and with underscores', () => {
    locales.configure({ allowed: ['pt-BR', 'zh-Hant'] });
    assert.equal(locales.negotiate('PT-br')?.locale, 'pt-BR');
    assert.equal(locales.negotiate('ZH_hant_TW')?.locale, 'zh-Hant');
    assert.equal(locales.negotiate('pt-pt')?.locale, 'pt-BR');
  });

  test('[i18n-t121] the policy answers undefined too, and the default stays with the caller', () => {
    locales.configure({ allowed: ['tr'] });
    locales.attach();
    assert.equal(languagePolicy.negotiate('de'), undefined);
    asl.$test({}, () => {
      const tag = languagePolicy.negotiate('de');
      if (tag !== undefined) {
        callLanguage.set(tag);
      }
      assert.equal(callLanguage.given, undefined);
      assert.equal(callLanguage.locale, 'en');
    });
  });
});
