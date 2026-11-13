import { afterEach, beforeEach, describe, expect, it } from 'vitest';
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
  ErrorDef,
  errorTexts,
  Fqn,
  type HandlerContext,
  languagePolicy,
  packageAssets,
  provider,
  testResets,
  type ConfigSource,
} from '@leyyo/core';
import { texts } from '@leyyo/common-i18n';
import { contract, Get, HttpApi } from '@leyyo/common-http';
import { Controller, HTTP_REQUEST, httpServer, MemoryHttpProvider } from '@leyyo/server';
import { locales } from '@leyyo/i18n-locale';

/** The developer error a call throws, for its key and params. */
function thrown(work: () => unknown): DeveloperError {
  try {
    work();
  } catch (e) {
    if (e instanceof DeveloperError) {
      return e;
    }
    throw e;
  }
  throw new DeveloperError('test.no-error', 'nothing was thrown');
}

afterEach(async () => {
  await testResets.$testRun();
});

describe('[1.1] standard tags', () => {
  it('[1.1.1] are taken without registering, canonical', () => {
    expect(locales.find('pt-br')).toBe('pt-BR');
    expect(locales.find('ZH-hant-tw')).toBe('zh-Hant-TW');
    expect(locales.find('sr_latn_rs')).toBe('sr-Latn-RS');
    expect(locales.find('EN-us-X-Foo')).toBe('en-US');
    expect(locales.find('en-Foo-Bar')).toBeUndefined();
    expect(locales.registered).toEqual([]);
  });

  it('[1.1.2] a standard tag is not registered; the fix says so', () => {
    const error = thrown(() => locales.register('pt-br'));
    expect(error.message).toContain('needs no registration');
    expect(error.params).toMatchObject({ $code: 'leyyo.i18n.invalid-locale' });
    expect(String(error.params['fix'])).toContain("Use 'pt-BR' without registering it");
  });
});

describe('[1.2] custom locales', () => {
  it('[1.2.1] are registered in the -x- form, canonical', () => {
    expect(locales.register('EN-x-Foo-BAR', { parent: 'en' })).toBe('en-x-foo-bar');
    expect(locales.register('pt-br-x-legal')).toBe('pt-BR-x-legal');
    expect(locales.registered).toEqual(['en-x-foo-bar', 'pt-BR-x-legal']);
    expect(locales.find('en-X-foo-bar')).toBe('en-x-foo-bar');
    // An unregistered custom tag of a caller is its standard part.
    expect(locales.find('pt-BR-x-other')).toBe('pt-BR');
  });

  it('[1.2.2] another form is refused; the fix gives the -x- form', () => {
    const error = thrown(() => locales.register('en-Foo-Bar'));
    expect(error.params).toMatchObject({
      $code: 'leyyo.i18n.invalid-locale',
      locale: 'en-Foo-Bar',
    });
    expect(error.message).toBe('The locale en-Foo-Bar is not a BCP 47 tag');
    expect(String(error.params['fix'])).toBe(
      "Register it as 'en-x-foo-bar' and keep 'en-Foo-Bar' as an alias: locales.register('en-x-foo-bar', { aliases: ['en-Foo-Bar'] }).",
    );
    expect(String(thrown(() => locales.register('tr-TR-Ist-Avr')).params['fix'])).toContain(
      "'tr-TR-x-ist-avr'",
    );
    expect(String(thrown(() => locales.register('!!')).params['fix'])).toContain(
      "locales.register('en-x-name')",
    );
  });

  it('[1.2.3] a name is registered once, in any spelling', () => {
    locales.register('en-x-foo-bar', { aliases: ['en-Foo-Bar'] });
    for (const spelling of ['en-x-foo-bar', 'EN-X-FOO-BAR', 'en_x_foo_bar']) {
      const error = thrown(() => locales.register(spelling));
      expect(error.params).toMatchObject({
        $code: 'leyyo.i18n.duplicate-locale',
        canonical: 'en-x-foo-bar',
      });
    }
    expect(locales.registered).toEqual(['en-x-foo-bar']);
  });

  it('[1.2.4] a parent is standard or registered before', () => {
    expect(thrown(() => locales.register('en-x-a', { parent: 'en-x-b' })).params).toMatchObject({
      $code: 'leyyo.i18n.unknown-locale',
      locale: 'en-x-b',
    });
    expect(thrown(() => locales.register('en-x-a', { parent: 'no tag' })).params).toMatchObject({
      $code: 'leyyo.i18n.unknown-locale',
    });
    locales.register('en-x-b', { parent: 'en-GB' });
    expect(locales.register('en-x-a', { parent: 'EN-X-B' })).toBe('en-x-a');
  });
});

describe('[1.3] aliases', () => {
  it('[1.3.1] lead a caller to the registered tag', () => {
    locales.register('en-x-foo-bar', { parent: 'en', aliases: ['en-Foo-Bar', 'foo_bar'] });
    expect(locales.find('en-foo-bar')).toBe('en-x-foo-bar');
    expect(locales.find('FOO-BAR')).toBe('en-x-foo-bar');
    expect(locales.negotiate('en-Foo-Bar;q=0.9, de;q=0.1')).toEqual({
      locale: 'en-x-foo-bar',
      language: 'en',
    });
  });

  it('[1.3.2] are unique and never a registered tag', () => {
    locales.register('en-x-foo', { aliases: ['en-Foo'] });
    expect(
      thrown(() => locales.register('en-x-bar', { aliases: ['EN_FOO'] })).params,
    ).toMatchObject({ $code: 'leyyo.i18n.duplicate-locale-alias', taken: 'en-x-foo' });
    expect(
      thrown(() => locales.register('en-x-bar', { aliases: ['en-X-Foo'] })).params,
    ).toMatchObject({ $code: 'leyyo.i18n.duplicate-locale-alias', taken: 'en-x-foo' });
    expect(
      thrown(() => locales.register('en-x-bar', { aliases: ['EN-X-BAR'] })).params,
    ).toMatchObject({ $code: 'leyyo.i18n.duplicate-locale-alias' });
    expect(
      thrown(() => locales.register('en-x-bar', { aliases: ['en foo'] })).params,
    ).toMatchObject({ $code: 'leyyo.i18n.invalid-locale-alias' });
    // A tag never takes the spelling of an alias either.
    locales.register('en-x-bar', { aliases: ['en-x-zed'] });
    expect(thrown(() => locales.register('en-x-zed')).params).toMatchObject({
      $code: 'leyyo.i18n.duplicate-locale',
    });
  });
});

describe('[1.4] startup only', () => {
  it('[1.4.1] registering and configuring are refused after the first call', () => {
    locales.register('en-x-early');
    expect(locales.negotiate('tr').locale).toBe('tr');
    expect(thrown(() => locales.register('en-x-late')).params).toMatchObject({
      $code: 'leyyo.i18n.locale-late',
    });
    expect(
      thrown(() => {
        locales.configure({ allowed: ['en'] });
      }).params,
    ).toMatchObject({
      $code: 'leyyo.i18n.locale-late',
    });
    expect(locales.registered).toEqual(['en-x-early']);
  });

  it('[1.4.2] the first text lookup counts as a call too', () => {
    locales.chain('en');
    expect(thrown(() => locales.register('en-x-late')).params).toMatchObject({
      $code: 'leyyo.i18n.locale-late',
    });
  });

  it('[1.4.3] an allowed locale is standard or registered', () => {
    expect(
      thrown(() => {
        locales.configure({ allowed: ['en', 'en-x-none'] });
      }).params,
    ).toMatchObject({
      $code: 'leyyo.i18n.unknown-locale',
      locale: 'en-x-none',
    });
    locales.register('en-x-legal');
    locales.configure({ allowed: ['EN', 'pt-br', 'en-X-legal', 'en'] });
    expect(locales.allowed).toEqual(['en', 'pt-BR', 'en-x-legal']);
  });
});

describe('[1.5] fallback chain', () => {
  it('[1.5.1] the locale, its shorter forms, then the default language', () => {
    callLanguage.setDefault('en-GB');
    locales.register('pt-BR-x-legal');
    expect(locales.chain('pt-BR-x-legal')).toEqual(['pt-BR-x-legal', 'pt-BR', 'pt', 'en-GB', 'en']);
    expect(locales.chain('zh-hant-tw')).toEqual(['zh-Hant-TW', 'zh-Hant', 'zh', 'en-GB', 'en']);
    expect(locales.chain('en')).toEqual(['en', 'en-GB']);
  });

  it('[1.5.2] a parent given at registration wins', () => {
    locales.register('en-x-foo', { parent: 'en-GB' });
    locales.register('en-x-foo-bar', { parent: 'en-x-foo', aliases: ['en-Foo-Bar'] });
    expect(locales.chain('en-Foo-Bar')).toEqual(['en-x-foo-bar', 'en-x-foo', 'en-GB', 'en']);
  });
});

describe('[1.6] negotiation', () => {
  it('[1.6.1] without allowed locales the first choice is taken as it is', () => {
    expect(locales.negotiate('zh-hant-tw, en;q=0.5')).toEqual({
      locale: 'zh-Hant-TW',
      language: 'zh',
    });
    expect(locales.negotiate('*, en-x-unknown;q=0.4')).toEqual({ locale: 'en', language: 'en' });
    expect(locales.negotiate('xx yy, ;q=0')).toEqual({ locale: 'en', language: 'en' });
    expect(locales.negotiate(undefined)).toEqual({ locale: 'en', language: 'en' });
  });

  it('[1.6.2] the closest allowed locale, by the order of the choices', () => {
    locales.register('pt-BR-x-legal');
    locales.configure({ allowed: ['en', 'tr', 'pt-BR', 'pt-BR-x-legal', 'zh-Hant'] });
    const of = (header: string): string => locales.negotiate(header).locale;
    expect(of('pt-BR-x-legal')).toBe('pt-BR-x-legal');
    expect(of('pt-br')).toBe('pt-BR');
    expect(of('pt-PT, en;q=0.1')).toBe('pt-BR');
    expect(of('zh-Hant-TW')).toBe('zh-Hant');
    expect(of('de, tr-TR;q=0.8, en;q=0.9')).toBe('en');
    expect(of('de')).toBe('en');
    expect(locales.negotiate('zh-Hant-TW').language).toBe('zh');
  });

  it('[1.6.3] the default language when it is not allowed is the first allowed one', () => {
    callLanguage.setDefault('de');
    locales.configure({ allowed: ['tr', 'en'] });
    expect(locales.negotiate('fr').locale).toBe('tr');
  });

  it('[1.6.4] attached, the locales are the language policy of the call', () => {
    asl.$test({}, () => {
      expect(() => {
        callLanguage.set('zh-Hant-TW');
      }).not.toThrow();
      expect(callLanguage.locale).toBe('zh');
    });
    locales.attach();
    expect(languagePolicy.isUsed).toBe(true);
    asl.$test({}, () => {
      callLanguage.set('zh-hant-tw');
      expect(callLanguage.value).toBe('zh');
      expect(callLanguage.locale).toBe('zh-Hant-TW');
    });
  });
});

describe('[1.7] formatting', () => {
  it('[1.7.1] a standard locale formats as itself, a custom one as its parent or standard part', () => {
    locales.register('pt-BR-x-legal');
    locales.register('en-x-foo', { parent: 'de-CH' });
    locales.register('en-x-foo-bar', { parent: 'en-x-foo' });
    expect(locales.format('zh-hant-tw')).toBe('zh-Hant-TW');
    expect(locales.format('pt-BR-x-legal')).toBe('pt-BR');
    expect(locales.format('en-x-foo-bar')).toBe('de-CH');
    expect(new Intl.NumberFormat(locales.format('pt-BR-x-legal')).format(1234.5)).toBe('1.234,5');
    // Intl itself takes the full locale of a call with its private-use part.
    locales.attach();
    asl.$test({}, () => {
      callLanguage.set('pt-BR-x-legal');
      expect(new Intl.NumberFormat(callLanguage.locale).format(1234.5)).toBe('1.234,5');
    });
  });
});

describe('[1.8] texts per locale', () => {
  let root = '';

  function write(language: string, value: unknown): void {
    const dir = join(root, 'assets', 'i18n');
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, `${language}.json`), JSON.stringify(value));
  }

  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), 'leyyo-locale-'));
    packageAssets.useAppDir(join(root, 'assets'));
    write('en', { 'acme.shop.Order': { title: 'Order', total: 'Total', note: 'Note' } });
    write('pt', { 'acme.shop.Order': { title: 'Pedido', total: 'Total geral' } });
    write('pt-BR', { 'acme.shop.Order': { title: 'Pedido (BR)' } });
    write('pt-BR-x-legal', { 'acme.shop.Order': { title: 'Pedido jurídico' } });
  });

  afterEach(() => {
    packageAssets.$testReset();
    rmSync(root, { recursive: true, force: true });
  });

  it('[1.8.1] a text comes from the first locale of the chain that has it', () => {
    locales.register('pt-BR-x-legal');
    locales.attach();
    const find = (key: string, language: string): string | undefined =>
      texts.find('acme.shop.Order', key, { language });
    expect(find('title', 'pt-BR-x-legal')).toBe('Pedido jurídico');
    expect(find('title', 'pt-BR')).toBe('Pedido (BR)');
    expect(find('total', 'pt-BR-x-legal')).toBe('Total geral');
    expect(find('note', 'pt-BR-x-legal')).toBe('Note');
    expect(texts.entries('acme.shop.Order', { language: 'pt-BR-x-legal' })).toEqual({
      title: 'Pedido jurídico',
      total: 'Total geral',
      note: 'Note',
    });
    asl.$test({}, () => {
      callLanguage.set(languagePolicy.negotiate('pt-BR-x-legal;q=0.9') ?? 'en');
      expect(texts.find('acme.shop.Order', 'title')).toBe('Pedido jurídico');
    });
  });

  it('[1.8.2] a text file of a locale is named after its canonical tag, registered', () => {
    expect(
      thrown(() => {
        locales.attach();
      }).params,
    ).toMatchObject({
      $code: 'leyyo.i18n.locale-file',
      language: 'pt-BR-x-legal',
    });
    write('zh-hant', { 'acme.shop.Order': { title: 'x' } });
    texts.load();
    locales.register('pt-BR-x-legal');
    const error = thrown(() => {
      locales.attach();
    });
    expect(error.params).toMatchObject({ $code: 'leyyo.i18n.locale-file', language: 'zh-hant' });
    expect(String(error.params['fix'])).toBe('Rename assets/i18n/zh-hant.json to zh-Hant.json.');
  });
});

const source: ConfigSource = { name: 'test', keys: () => [], get: () => undefined };

@ErrorDef({ message: 'Order {{orderId}} is locked', fqn: 'acme.shop.OrderLockedError' })
class OrderLockedError extends ConflictError {}

@HttpApi('/orders')
class OrderApi {
  @Get()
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
  fqn: 'acme.shop.TestLanguage',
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

@Fqn('acme.shop.OrderController')
@Controller()
@TestLanguage()
class OrderController extends OrderApi {
  override list(): Promise<{ language: string; locale: string; title: string | undefined }> {
    return Promise.resolve({
      language: callLanguage.value,
      locale: callLanguage.locale,
      title: texts.find('acme.shop.error', 'OrderLockedError', { params: { orderId: 1 } }),
    });
  }

  override locked(): Promise<void> {
    return Promise.reject(new OrderLockedError({ orderId: 5 }));
  }
}

describe('[1.9] over HTTP', () => {
  let root = '';

  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), 'leyyo-locale-http-'));
    const dir = join(root, 'assets', 'i18n');
    mkdirSync(dir, { recursive: true });
    writeFileSync(
      join(dir, 'en.json'),
      JSON.stringify({ 'acme.shop.error': { OrderLockedError: 'Order {{orderId}} is locked' } }),
    );
    writeFileSync(
      join(dir, 'en-x-foo-bar.json'),
      JSON.stringify({
        'acme.shop.error': { OrderLockedError: 'Foo order {{orderId}} is locked' },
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

  it('[1.9.1] Accept-Language gets the closest locale through the language policy', async () => {
    const server = MemoryHttpProvider.create().attach();
    httpServer.mount({ controllers: [OrderController] });
    const ask = async (header?: string): Promise<{ body: unknown }> => {
      const reply = await server.inject({
        method: 'GET',
        path: '/orders',
        headers: header === undefined ? {} : { 'accept-language': header },
      });
      expect(reply.status).toBe(200);
      return { body: reply.body };
    };
    expect(await ask('zh-hant-tw, en;q=0.5')).toEqual({
      body: { language: 'zh', locale: 'zh-Hant', title: 'Order 1 is locked' },
    });
    expect(await ask('en-Foo-Bar')).toEqual({
      body: { language: 'en', locale: 'en-x-foo-bar', title: 'Foo order 1 is locked' },
    });
    expect(await ask('de')).toMatchObject({ body: { locale: 'en' } });
    expect(await ask()).toMatchObject({ body: { locale: 'en' } });
  });

  it('[1.9.2] an error answer is written in the locale and says so', async () => {
    const server = MemoryHttpProvider.create().attach();
    httpServer.mount({ controllers: [OrderController] });
    const reply = await server.inject({
      method: 'GET',
      path: '/orders/locked',
      headers: { 'accept-language': 'en-Foo-Bar' },
    });
    expect(reply.status).toBe(409);
    expect(reply.headers['Content-Language']).toBe('en-x-foo-bar');
    expect(reply.body).toMatchObject({ message: 'Foo order 5 is locked' });
  });

  it('[1.9.3] an alias to a standard tag reaches the call as its target', async () => {
    locales.alias('ZH-tw', 'zh-Hant');
    const server = MemoryHttpProvider.create().attach();
    httpServer.mount({ controllers: [OrderController] });
    const reply = await server.inject({
      method: 'GET',
      path: '/orders',
      headers: { 'accept-language': 'zh-TW' },
    });
    expect(reply.status).toBe(200);
    expect(reply.body).toEqual({ language: 'zh', locale: 'zh-Hant', title: 'Order 1 is locked' });
    const error = await server.inject({
      method: 'GET',
      path: '/orders/locked',
      headers: { 'accept-language': 'zh-tw' },
    });
    expect(error.status).toBe(409);
    expect(error.headers['Content-Language']).toBe('zh-Hant');
  });
});

describe('[1.10] the language policy', () => {
  it('[1.10.1] accepts standard, custom and alias tags, cut to the allowed ones', () => {
    locales.register('en-x-foo-bar', { parent: 'en', aliases: ['en-Foo-Bar'] });
    locales.configure({ allowed: ['en', 'tr', 'pt-BR', 'zh-Hant', 'en-x-foo-bar'] });
    locales.attach();
    expect(languagePolicy.accept('pt-br')).toBe('pt-BR');
    expect(languagePolicy.accept('zh-Hant-TW')).toBe('zh-Hant');
    expect(languagePolicy.accept('en-Foo-Bar')).toBe('en-x-foo-bar');
    expect(languagePolicy.accept('tr-TR')).toBe('tr');
    expect(languagePolicy.accept('de')).toBeUndefined();
    expect(languagePolicy.accept('x y')).toBeUndefined();
    expect(languagePolicy.negotiate('de, en-foo-bar;q=0.5')).toBe('en-x-foo-bar');
    expect(languagePolicy.negotiate('de')).toBe('en');
    expect(languagePolicy.languageOf('zh-Hant')).toBe('zh');
    asl.$test({}, () => {
      callLanguage.set('en-Foo-Bar');
      expect(callLanguage.value).toBe('en');
      expect(callLanguage.locale).toBe('en-x-foo-bar');
      expect(() => {
        callLanguage.set('de');
      }).toThrow(DeveloperError);
    });
  });

  it('[1.10.2] a second attach meets the policy in use; a reset takes it back', () => {
    locales.attach();
    expect(
      thrown(() => {
        locales.attach();
      }).params,
    ).toMatchObject({ $code: 'leyyo.core.language-policy.repeated' });
    locales.$testReset();
    expect(languagePolicy.isUsed).toBe(false);
    expect(languagePolicy.accept('pt-BR')).toBe('pt');
  });
});

describe('[1.11] aliases of any locale', () => {
  it('[1.11.1] an alias to a standard tag leads negotiate and accept to its target', () => {
    expect(locales.alias('zh-TW', 'zh-hant-tw')).toBe('zh-Hant-TW');
    expect(locales.alias('no', 'nb')).toBe('nb');
    expect(locales.find('zh-TW')).toBe('zh-Hant-TW');
    expect(locales.accept('no')).toBe('nb');
    expect(locales.negotiate('de;q=0.1, zh-TW')).toEqual({ locale: 'zh-Hant-TW', language: 'zh' });
    // The deprecated ISO codes are canonical in Intl.Locale already; an alias of them is harmless.
    expect(locales.find('iw')).toBe('he');
  });

  it('[1.11.2] the alias is matched in any case and spelling; allowed locales cut the target', () => {
    locales.register('en-x-foo-bar', { parent: 'en' });
    locales.alias('foo', 'en-x-foo-bar');
    locales.alias('ZH-tw', 'zh-Hant-TW');
    locales.configure({ allowed: ['en', 'zh-Hant', 'en-x-foo-bar'] });
    expect(locales.accept('zh_tw')).toBe('zh-Hant');
    expect(locales.accept('FOO')).toBe('en-x-foo-bar');
    expect(locales.negotiate('Zh-Tw').locale).toBe('zh-Hant');
    locales.attach();
    expect(languagePolicy.accept('zh-tw')).toBe('zh-Hant');
    asl.$test({}, () => {
      callLanguage.set('ZH-TW');
      expect(callLanguage.locale).toBe('zh-Hant');
      expect(callLanguage.value).toBe('zh');
    });
  });

  it('[1.11.3] an alias is unique across both tables', () => {
    locales.register('en-x-foo', { aliases: ['en-Foo'] });
    locales.alias('iw', 'he');
    expect(thrown(() => locales.alias('IW', 'yi')).params).toMatchObject({
      $code: 'leyyo.i18n.duplicate-locale-alias',
      taken: 'he',
    });
    expect(thrown(() => locales.alias('en_foo', 'en')).params).toMatchObject({
      $code: 'leyyo.i18n.duplicate-locale-alias',
      taken: 'en-x-foo',
    });
    expect(thrown(() => locales.register('en-x-bar', { aliases: ['iw'] })).params).toMatchObject({
      $code: 'leyyo.i18n.duplicate-locale-alias',
      taken: 'he',
    });
    expect(thrown(() => locales.alias('a b', 'en')).params).toMatchObject({
      $code: 'leyyo.i18n.invalid-locale-alias',
    });
  });

  it('[1.11.4] an alias is never a registered tag nor its own target', () => {
    locales.register('en-x-foo');
    expect(thrown(() => locales.alias('EN-X-FOO', 'en')).params).toMatchObject({
      $code: 'leyyo.i18n.duplicate-locale-alias',
      taken: 'en-x-foo',
    });
    expect(thrown(() => locales.alias('PT-br', 'pt-BR')).params).toMatchObject({
      $code: 'leyyo.i18n.duplicate-locale-alias',
    });
    locales.alias('en-x-zed', 'en');
    expect(thrown(() => locales.register('en-x-zed')).params).toMatchObject({
      $code: 'leyyo.i18n.duplicate-locale',
    });
  });

  it('[1.11.5] the target is a standard tag or a registered custom locale', () => {
    expect(thrown(() => locales.alias('foo', 'en-x-none')).params).toMatchObject({
      $code: 'leyyo.i18n.unknown-locale',
      locale: 'en-x-none',
      of: 'foo',
    });
    expect(thrown(() => locales.alias('foo', 'no tag')).params).toMatchObject({
      $code: 'leyyo.i18n.unknown-locale',
    });
    expect(locales.find('foo')).toBe('foo');
  });

  it('[1.11.6] an alias is refused after the first call', () => {
    locales.alias('zh-TW', 'zh-Hant-TW');
    locales.negotiate('en');
    expect(thrown(() => locales.alias('no', 'nb')).params).toMatchObject({
      $code: 'leyyo.i18n.locale-late',
    });
    expect(locales.find('no')).toBe('no');
  });
});
