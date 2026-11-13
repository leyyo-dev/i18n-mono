<!-- prettier-ignore-start -->
<!-- banner:start -->
```text
░██  ░██  ░██████
   ░████ ░██   ░██
░██  ░██ ░██   ░██░████████
░██  ░██  ░██████ ░██    ░██
░██  ░██ ░██   ░██░██    ░██
░██  ░██ ░██   ░██░██    ░██
░██░██████░██████ ░██    ░██

░██                              ░██
░██                              ░██
░██ ░███████  ░███████  ░██████  ░██ ░███████
░██░██    ░██░██    ░██      ░██ ░██░██    ░██
░██░██    ░██░██        ░███████ ░██░█████████
░██░██    ░██░██    ░██░██   ░██ ░██░██
░██ ░███████  ░███████  ░█████░██░██ ░███████
```
<!-- banner:end -->
<!-- prettier-ignore-end -->

🟩 leyyo
🟩 i18n
🟩 locale
🟩 bcp47
🟩 accept-language

🟦 typescript

🟥 x-be-component
🟥 x-mr-child

# @leyyo/i18n-locale

Locales for the Leyyo platform: regions, scripts and custom locales over the languages of
leyyo/core. The core stays on ISO 639-1 languages (`en`, `tr`); only an application that installs
and attaches this package gets locales.

```bash
npm install @leyyo/i18n-locale @leyyo/common-i18n @leyyo/core
# for HttpLocale: @leyyo/server
```

## Locales

- Standard BCP 47 tags (`pt-BR`, `zh-Hant`, `sr-Latn-RS`) are taken without registering, written
  canonical with `Intl.Locale`: language lowercase, script title case, region uppercase,
  private-use lowercase (`pt-br` → `pt-BR`).
- Anything else is a custom locale with a private-use part after `-x-`, registered once at
  startup. `en-Foo-Bar` is refused (`leyyo.i18n.invalid-locale`); the fix gives `en-x-foo-bar`.
- A tag is registered once, in any spelling (`leyyo.i18n.duplicate-locale`); nothing is
  registered or configured after the first call (`leyyo.i18n.locale-late`).
- Aliases match only what callers send (`Accept-Language: en-Foo-Bar`); texts, the call and
  `Content-Language` carry the registered tag. An alias is unique and never a registered tag.

```ts
import { callLanguage } from '@leyyo/core';
import { locales } from '@leyyo/i18n-locale';

// At startup:
locales.register('en-x-foo-bar', { parent: 'en', aliases: ['en-Foo-Bar'] });
locales.configure({ allowed: ['en', 'tr', 'pt-BR', 'zh-Hant', 'en-x-foo-bar'] }); // optional
locales.attach(); // the fallback chain of texts

locales.negotiate('zh-hant-tw, en;q=0.5'); // { locale: 'zh-Hant', language: 'zh' }
locales.chain('pt-BR-x-legal'); // ['pt-BR-x-legal', 'pt-BR', 'pt', 'en']
locales.format('en-x-foo-bar'); // 'en', the locale Intl formats it with
```

## Calls

`@HttpLocale()` of `@leyyo/i18n-locale/http`, on a controller or a route (or
`pipeline.use(registry.get(HttpLocale))` for every call), negotiates `Accept-Language`: the closest
allowed locale (the tag, its shorter forms, then the same language), else the default language
(`callLanguage.default`). It sets the locale of the call with `callLanguage.setLocale` of
leyyo/core, so `callLanguage.value` is the language (`zh`) and `callLanguage.locale` the locale
(`zh-Hant-TW`), and answers with `Content-Language`, the canonical tag. Code that knows only
languages keeps reading `value`; texts, error texts, error answers and the template helpers read
`locale`. Another transport calls `locales.apply(header)` in its call.

## Texts per locale

A locale's texts are a layer over its language: a file of its own next to the language files,
named after the canonical tag (`assets/i18n/pt-BR.json`, `assets/i18n/en-x-foo-bar.json`),
holding only the texts that differ. `locales.attach()` checks the names (`leyyo.i18n.locale-file`)
and gives `texts` of `@leyyo/common-i18n` the fallback chain: `pt-BR-x-legal` → `pt-BR` → `pt` →
the default language; a `parent` given at registration replaces the shorter forms. A text server
sends locale texts the same way, as further keys of a text's languages (`{ "pt": "…",
"pt-BR": "…" }`).

## Formatting

`Intl` takes the full locale of a call and ignores its private-use part: `pt-BR-x-legal` formats
as `pt-BR`. `locales.format(tag)` gives a custom locale's parent's formatting when it has one.
