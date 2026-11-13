import './guard.ts';
import { defineEnricher, type HandlerContext } from '@leyyo/core';
import { HTTP_REQUEST, HTTP_RESPONSE } from '@leyyo/server';
import { locales } from './locales.ts';

const def = defineEnricher({
  fqn: 'leyyo.i18n.HttpLocale',
  contexts: ['http'],
  callback: (ctx: HandlerContext) => {
    const request = ctx.find(HTTP_REQUEST);
    if (request === undefined) {
      return;
    }
    const match = locales.apply(request.headers['accept-language']);
    ctx.find(HTTP_RESPONSE)?.setHeader('Content-Language', match.locale);
  },
});

/**
 * Middleware of HTTP calls that negotiates `Accept-Language` with `locales` (aliases, the allowed
 * locales, the default language), sets the locale of the call (`callLanguage.setLocale` of
 * leyyo/core: `value` is its language, `locale` the locale) and answers with `Content-Language`,
 * the canonical tag: `@HttpLocale()` on a controller or a route, or
 * `pipeline.use(registry.get(HttpLocale))` for every call.
 */
export const HttpLocale = def.factory(() => def.decorate());
