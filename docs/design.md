# Design

The text client of the Leyyo platform: how services read the texts that change after a deploy,
keep them current and send their own. Decided with the user on 2026-11-09 (roadmap item [16] of
leyyo/common-mono); on 2026-11-10 the user took the text server itself out of leyyo.

## 1. What this repository holds

Leyyo knows the texts only as the text server produced them. The text server (catalogs written
with shared parts, references and variations, their resolution, their store) is an external
service, built outside leyyo; leyyo has no text server of its own, not even a reference one. Here
are only the contract it serves and the side of the services:

| Package               | What it is                                                                                                                                                       |
| --------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `@leyyo/i18n`         | the produced texts (catalog, bundle, resource), their checks, languages, topics, the HTTP contract and the request headers of the HTTP channels (`i18nHttpAuth`) |
| `@leyyo/i18n-client`  | the client of a service: modes, cache-aside, changes applied, a source of `@leyyo/common-i18n`                                                                   |
| `@leyyo/i18n-http`    | the HTTP channel of the client: reading the server, sending resources                                                                                            |
| `@leyyo/i18n-cache`   | the shared cache of the client over `@leyyo/cache`                                                                                                               |
| `@leyyo/i18n-webhook` | changes over webhooks: the routes of a service, the notifier of a server (`/notifier`)                                                                           |
| `@leyyo/i18n-broker`  | changes over a broker: the listeners of a service, the publisher of a server (`/server`)                                                                         |
| `@leyyo/i18n-locale`  | regions, scripts and custom locales over the languages of leyyo/core (section 7)                                                                                 |

Each package needs only what its channel needs; the client depends on `@leyyo/core` and
`@leyyo/i18n` only. `@leyyo/i18n-server` (versions up to 0.1.5) is no longer made.

The texts a package ships in its own `assets/i18n` stay as they are (the leyyo `txt` rule).

### 1.1 The routes stay under `/leyyo/i18n/`

The routes of the contract stay under `/leyyo/i18n/`, the area of i18n below Leyyo's prefix, like
the hooks (`/leyyo/hooks/...`): they are Leyyo's own operations, not the application's (the user,
2026-11-25; leyyo rule `nam.5`). The text server serves `/leyyo/i18n/read` (reads),
`/leyyo/i18n/catalogs`, `/leyyo/i18n/bundles` and `/leyyo/i18n/resources` (writes); a service
serves its webhook under `/leyyo/i18n/changes/` (section 5.5). The prefix
marks the operation as Leyyo's, not the class that serves it (the user, 2026-12-26): leyyo/server
lets a controller of any namespace serve the routes of a contract of Leyyo it extends (server-t771),
so the text server mounts them with a controller of its own
(`@Fqn('velo.texts.ReadController') @Controller() class ReadController extends I18nReadApi`). Each
contract therefore has its FQN (`leyyo.i18n.I18nReadApi`, ...). A route the controller adds itself
under `/leyyo/` stays refused (`leyyo.http.reserved-path`). Resolution, store and change
propagation stay outside leyyo.

### 1.2 The names start with `I18n`

What the packages export starts with `I18n` / `i18n` (`I18nCatalog`, `i18nClient`, `i18nHub`,
`I18nNotFoundError`), never with `Text` (the user, 2026-12-28): `text` is the plain text of a field
in leyyo (`leyyo.core.PlainText`), so a `TextCatalog` read as something else. A word that means the
text itself stays: the methods that answer plain texts (`catalogTexts`, `resourceTexts`,
`pickTexts`), the `texts` of a resource in a list, and the text server in prose. The reader of
`@leyyo/common-i18n` follows the rule since the same day (the user): `i18n.find(...)`,
`RemoteI18nSource`, no `texts`.

## 2. The produced texts

- **Catalogs** hold the texts of a model or a project, a few per model: services load them whole.
  `{ name, type, values }`, every value a text in its languages (`Record<LanguageCode, string>`).
- **Resources** hold the text fields of single records (the names of 100,000 products), read
  record by record: `{ entity, key, values }`; the key is the company's, leyyo never parses it.
- **Bundles** name the catalogs an application reads together: `{ name, catalogs }`.

| Type         | Name                        | Example                           | Keys                         |
| ------------ | --------------------------- | --------------------------------- | ---------------------------- |
| `enum`       | the enum's or literal's FQN | `company.project.TaskStatus`      | its values (`in-progress`)   |
| `errors`     | `{project FQN}#errors`      | `company.project#errors`          | error class names            |
| `entity`     | `{entity FQN}#meta`         | `company.project.Task#meta`       | `name` and the like          |
| `properties` | `{entity FQN}#properties`   | `company.project.Task#properties` | property names               |
| `actions`    | `{entity FQN}#actions`      | `company.project.Task#actions`    | action names                 |
| `catalog`    | the project's FQN           | `company.project`                 | the project's own texts (UI) |

`inherits`, `$ref` and `variations` are refused by the checks: how the server made a text is its
own business.

### 2.1 Catalog files

Decided with the user on 2026-11-12: every export and import of a catalog is one file of the shape
`{ version, name, type, data }` (`I18nCatalogFile`). `version` is the major and minor of
`@leyyo/i18n` (the text server is not in leyyo; the contract package stands for it), and a reader
refuses another one (`I18nFileVersionError`); `type` keeps the catalog types of the table above;
`data` is the catalog's values, an empty text one still to write. A project's files are written by
`leyyo sync i18n --out <dir>` of leyyo/cli-mono (from the asset texts of its packages and their manifest:
error classes, literals and enums, entity fields) and sent by `leyyo sync i18n`, which adds only
the texts the text server lacks (`i18nCatalogFiles.merge`) and never overwrites one; a developer or
a pipeline runs them once per release, never a service at start (2026-11-10).

### 2.2 Versions of a write

A `PUT` writes a catalog, a bundle or a resource whole, so two writers that both read first would
lose one's texts (i18n-151, 2026-12-28). The version is the `ETag` of HTTP and the condition its
`If-Match` (RFC 9110 13.1), as for the records of leyyo/entity-mono, not a field of the catalog: the
model, the files and the checks stay as they are. The tag is strong and opaque; how the server makes
it is its own business. The condition is optional in the contract; `leyyo sync i18n` always sends one.

## 3. Variations

The variations of a read (`?tenant=velo&device=mobile&device=tablet`) belong to the application:
no package knows a dimension or has a default. A service gives them (a function at setup, or the
variations of one read); the client only sends them in the query and keeps the answers apart per
variations in its cache; the text server applies them. `lang`, `language`, `names`, `limit` and
`offset` are never dimensions.

## 4. Reads

The read routes (`I18nReadApi`, `/leyyo/i18n/read`) take several names at once and give either every
language or one:

| Route                                               | Gives                                    |
| --------------------------------------------------- | ---------------------------------------- |
| `GET /leyyo/i18n/read/bundles?names=a&names=b`      | `Record<Catalog, I18nDoc>`               |
| `GET /leyyo/i18n/read/{language}/bundles?names=…`   | `Record<Catalog, I18nPlain>`             |
| `GET /leyyo/i18n/read/catalogs?names=…`             | `Record<Catalog, I18nDoc>`               |
| `GET /leyyo/i18n/read/{language}/catalogs?names=…`  | `Record<Catalog, I18nPlain>`             |
| `POST /leyyo/i18n/read/resources/{entity}/pick`     | `Record<Resource, I18nDoc>`, body `keys` |
| `POST /leyyo/i18n/read/{language}/resources/…/pick` | `Record<Resource, I18nPlain>`            |
| `GET /leyyo/i18n/read/resources/{entity}`           | a page of `{ key, values: I18nDoc }`     |

- `I18nDoc` is `Record<key, Record<LanguageCode, string>>`, as the server produced it for the
  variations of the read; `I18nPlain` is `Record<key, string>` of one language.
- The bundles of a read are flattened: a catalog in two of them comes once. A name that does not
  exist is left out of the answer (the client caches it as missing).
- The variations of a read are every query key but the reserved ones, with all their values
  (section 3).

## 5. Services: the client

A service reads the texts through `i18nClient` of `@leyyo/i18n-client`, with a reader, a sender
and a shared cache from the channel packages.

### 5.1 Source mode

Every service picks one mode; the two never go together:

| Mode     | Catalogs                  | Resources                                                                       |
| -------- | ------------------------- | ------------------------------------------------------------------------------- |
| `server` | read from the text server | read from the text server                                                       |
| `app`    | read from the text server | the service owns them and sends them to the server (HTTP or broker, its choice) |

A read of resources in the `app` mode, or a send in the `server` mode, is a developer error.

### 5.2 Cache

Every read goes through cache-aside with negative caching (the `cas` rule: 10 minutes, 5 for a
missing name, one read per key at a time). With a cache of `@leyyo/cache` given, a read looks at
the local cache, then that one; without it only the local one. The variations of a read are part
of its key; plain reads have a cache of their own, keyed by the language too. Every key of a
catalog (or a resource) is listed under it, so a change clears them all. The shared cache is
only a cache (the `cas` rule): when it cannot be read, the keys count as misses and the server
answers them; when it cannot be written, the texts stay in the local cache; both are logged at
`warn`, so a Redis outage never fails a text the server answers. A failing server read caches
nothing (2026-11-15).

### 5.3 Changes

The server tells of every change; a service hears it by broker or by webhook:

- A server whose catalogs take from each other tells of every catalog a change reaches.
- What is sent is produced without variations (the server does not know the reader's criteria):
  the client keeps it as the entry without variations and drops the others of that catalog, which
  are read again on their next use.
- A removed catalog or resource is sent as `{}`.
- Resources go per entity, at most 100 per message.
- Every change is checked before it is used (`i18nCheck.catalogsChange`, `.resourcesChange`,
  `.bundleChange` of `@leyyo/i18n`, also inside `i18nClient.apply*`): catalog names, language codes
  and keys follow their rules, and a key is never `__proto__`, `constructor` or `prototype`. A
  webhook answers a malformed change with 422; the hub logs and drops a malformed message, since
  delivering it again never makes it valid (2026-11-14). The client builds the texts of
  `source(...)` in objects without a prototype.

### 5.3.1 The texts of `@leyyo/common-i18n`

`i18nClient.source(bundles, { isLive })` is a remote source of `@leyyo/common-i18n`: a catalog
becomes the root of the leyyo `txt` rule (`{project}#errors` → `{project}.error`, an entity's
`#meta` / `#properties` / `#actions` → the entity's root under `meta` / `property` / `actions`), so
`errorI18n` and `i18n.find` see the texts of the server over the files of the packages. A live
source (off by default) asks common-i18n to load again when one of its catalogs or bundles
changes (roadmap item [17] of leyyo/common-mono, done 2026-11-09).

### 5.4 Broker

One topic per catalog, per entity and per bundle, so a service hears only what it listens to:

| Topic                                      | Key          | Data                                            |
| ------------------------------------------ | ------------ | ----------------------------------------------- |
| `{catalog}.i18n-catalog-changed`           | catalog name | `{ catalogs: Record<Catalog, I18nDoc> }`        |
| `{entity}.i18n-resources-changed`          | entity       | `{ entity, values: Record<Resource, I18nDoc> }` |
| `{bundle}.i18n-bundle-changed`             | bundle name  | `{ bundle, catalogs: string[] }`                |
| `leyyo.i18n.put-resource` (command, `app`) | entity       | `{ entity, key, values }`                       |

- A name becomes segments: `#` a dot, PascalCase kebab-case
  (`company.project.Task#properties` → `company.project.task.properties.i18n-catalog-changed`).
  Two names may meet on one topic; the key carries the full name and the client drops the others.
- A service hears them through the hub of `@leyyo/core` (2026-11-10): `i18nHub` of
  `@leyyo/i18n-client` needs every topic once (`hub.need('i18n', ...)`, every pod) and counts who
  wants it: a catalog listened to alone and through a bundle is one need (the second is passive),
  its message updates the cache once and calls each listener once. When a bundle drops the catalog
  the direct listen keeps it; the need goes with the last one. The application gives the hub its
  broker once (`hub.useTopics(brokerHubTopics(broker))`); a live source of the client
  (`source(bundles, { isLive: true })`) needs its bundles by itself.
- A bundle's change needs its new catalogs and drops the ones it no longer has.

### 5.5 Webhook

The webhook runs on `@leyyo/webhook` (the user, 2026-11-26): the text server emits a message per
change (`webhookI18nNotifier({ owner, ... })`), which `@leyyo/webhook` keeps, signs (Standard
Webhooks) and tries again until the service answers; the service mounts one route,
`POST /leyyo/i18n/changes` (`I18nChangeApi`, the prefix is the application's), checked by
`@VerifyWebhook` of `@leyyo/webhook-receiver` with the secret of its endpoint at the text server.

A notice names what changed and carries no texts (the user, 2026-11-26): `@leyyo/webhook` keeps no
order (a retried message may come after a later one) and caps a body at 256 KB, and an `I18nDoc` has
no revision, so a late full catalog could overwrite a newer one. The service clears the named texts
(`i18nClient.forget`) and reads them again from the server when they are next used; a late or
repeated notice clears again and never brings back older texts.

| Type                     | `data`                       | Clears                                                      |
| ------------------------ | ---------------------------- | ----------------------------------------------------------- |
| `i18n.catalogs-changed`  | `{ catalogs: string[] }`     | the catalogs                                                |
| `i18n.resources-changed` | `{ entity, keys: string[] }` | the resources (`server` mode), at most 1,000 keys a message |
| `i18n.bundle-changed`    | `{ bundle }`                 | the list of the bundle's catalogs                           |

- A catalog the service wants both alone and through a bundle is named once.
- The webhook fails closed: `i18nWebhookApi({ secrets })` does not open without `secrets`, a call
  without a valid signature is answered with 401 before its body is read, and a notice whose data
  breaks the model with 422. A notice of a type it does not know is taken (204) and ignored, so a
  newer server never fails it. A notice repeated with its `webhook-id` runs once.
- Until 2026-11-26 the server called three routes with the full texts and an API key, without
  retries.

### 5.6 Authentication

A JWT of a call comes from `tokenProvider` of the `HttpClient` (made for every request); other
headers (an API key in `Api-Key`, a signature) from the `headers` option of a channel. The
`HttpClient` alone writes `Authorization` and the correlation header, the channel alone
`Content-Type`, `Content-Length` and `Host`; they are refused elsewhere. The webhook checks its
signature before the body is read as input (`@VerifyWebhook` wraps the whole call), so a caller
without it never gets a 422 that shows the shape of a change (2026-11-15, signatures 2026-11-26).

A webhook reaches one pod. It clears the shared cache and the local cache of that pod; a shared
cache alone does not reach the local caches of the other pods, which keep the old texts until they
expire (10 minutes, 5 for a missing text). Every pod clears at once only through the hub: the
service relays the change on the text topics (`brokerI18nNotifier` in `onChange` of the webhook,
with the texts read again)
or the text server publishes on a broker; the hub of `@leyyo/core` only hears topics, so the
webhook cannot publish by itself (2026-11-15).

The local cache of a pod is a least-recently-used one of at most 50,000 entries
(`maxLocalEntries`): its keys multiply by language, catalog or resource key and variation, and
resource keys (product ids) may come from requests (2026-11-15).

## 6. Languages

Decided 2026-11-09 (roadmap item [18] of leyyo/common-mono). A language is a code of ISO 639-1
(`LanguageCode` of `@leyyo/core`, 183 codes); regions, scripts and custom locales are the business
of `@leyyo/i18n-locale` (section 7). A text server sets them at start; `i18nLanguages` of
`@leyyo/i18n` checks and applies them.

| Setting       | Rule                                                | Where it acts                                  |
| ------------- | --------------------------------------------------- | ---------------------------------------------- |
| `editable`    | codes of ISO 639-1                                  | writes: a text in another language is refused  |
| `publishable` | a part of `editable`                                | reads: texts come only in these languages      |
| `default`     | one of `publishable`                                | a read whose language is not published gets it |
| `aliases`     | key not publishable, value publishable (`az: 'tr'`) | a read of the key gets the value               |

- Settings that break these rules stop the start (`leyyo.i18n.languages.*`). Without settings
  every code is taken and English is the default.
- A write refuses an unknown language (`UnknownLanguageError`) and a known one that is not
  editable (`LanguageNotEditableError`), both 422.
- The default always has a text: a write without it takes the first filled language, in the
  order of `editable`. So a read missing a language falls back to the default.
- A read never fails on its language (path, query or header): a published one is itself (`tr-TR`
  is `tr`), else its alias, else the default.
- A language taken out of `publishable` keeps its texts; reads stop giving them.
- No plural texts on the text server in this phase (the user, 2026-12-16): a text value it keeps
  stays a string, with neither ICU MessageFormat nor an object of forms per plural category. A
  text that differs by a count is built by its editor as Mustache conditions over the count
  (`{{#isOne}}...{{/isOne}}`), with the count's cases given by the caller. This holds for the text
  server only: `i18n.find` of `@leyyo/common-i18n` (leyyo/common-mono) picks a plural form by a
  number in `params.count` (`key#one`, `key#few`, ... by `Intl.PluralRules`, else `key#other`, else
  `key`).
- `GET /leyyo/i18n/read/languages` gives `{ publishable, default, aliases }`; the client resolves a
  language with it before a plain read, so `az` and `tr` share their cache.

## 7. Locales

Decided with the user on 2026-11-14 (postponed on 2026-11-09): regions, scripts and custom locales
come with `@leyyo/i18n-locale`. leyyo/core stays on the languages of ISO 639-1; only an application
that installs and attaches the package gets locales (thin core, growing edges).

- Standard BCP 47 tags (`pt-BR`, `zh-Hant`, `sr-Latn-RS`) are taken without registering, checked
  and written canonical with `Intl.Locale`: language lowercase, script title case, region
  uppercase, private-use lowercase.
- Anything else is a custom locale in the private-use form, `en-x-foo-bar`:
  `locales.register('en-x-foo-bar', { parent: 'en', aliases: ['en-Foo-Bar'] })`. Another form
  (`en-Foo-Bar`) is refused with `leyyo.i18n.invalid-locale`, whose fix gives the `-x-` form; a
  standard tag needs no registration and is refused the same way. A tag is registered once, in any
  spelling (`leyyo.i18n.duplicate-locale`, never an overwrite), and only at startup: after the
  first negotiation or text lookup `leyyo.i18n.locale-late`. Calls already answered with the
  locales of that time; a locale added later would make two calls of one process negotiate the
  same header differently.
- Aliases match only incoming tags (`Accept-Language: en-Foo-Bar`, `accept`), in any case; texts,
  the call and `Content-Language` carry the canonical target. An alias is unique and never a
  registered tag or its own target (`leyyo.i18n.duplicate-locale-alias`).
- Aliases to standard tags (approved 2026-11-14; the tag replacement `CALLER_LANGUAGE_REPLACE`
  of `@leyyo/caller-language`, lost when it moved to the language policy):
  `locales.alias('zh-TW', 'zh-Hant-TW')`, at startup only (`leyyo.i18n.locale-late`), the target a
  standard tag or a registered custom locale (`leyyo.i18n.unknown-locale`). It is a method of its
  own, not a key of `configure`: an alias is added one by one into the table that
  `register(..., { aliases })` fills, with the same checks, while `configure` replaces its settings
  as a whole. No aliases are built in; the deprecated ISO 639 codes (`iw` → `he`, `in` → `id`,
  `ji` → `yi`) are canonical in `Intl.Locale` already, the rest the application lists.
- The fallback chain of a text: `pt-BR-x-legal` → `pt-BR` → `pt` → the default language of the
  application (`callLanguage.default`, with its own shorter forms); a `parent` given at
  registration replaces the shorter forms of a custom locale.
- The language policy (approved 2026-11-14, option B): leyyo/core has one contract,
  `LanguagePolicy` (`accept(tag)`, `negotiate(header)`, `languageOf(tag)`), and one hook,
  `languagePolicy.use(policy)`, once at startup (a second one is
  `leyyo.core.language-policy.repeated`). The default of leyyo/core takes ISO 639-1 languages
  only (`tr-TR` → `tr`). `locales.attach()` puts the locales in place: `accept` takes two-letter
  languages, standard BCP 47 tags canonical, registered custom locales and aliases (as their
  target), cut to the closest allowed form; `negotiate` is `locales.negotiate`. There is
  no second matcher: `@leyyo/caller-language` asks the policy, and `@HttpLocale()` and
  `locales.apply` are gone.
- Negotiation (`locales.negotiate`) takes the closest allowed locale to the caller's choices, by
  their `q` and order: the tag, its shorter forms (RFC 4647 lookup), then a locale of the same
  language and script; else `undefined`, as the `negotiate` of the core's `LanguagePolicy` says
  (fixed 2026-11-16: it fell back to the default language, so every answer got a
  `Content-Language`). The caller (the caller middleware) keeps the default then: the call sets no
  language. Without `allowed` the first choice is taken as it is; an unregistered custom tag of a
  caller is its standard part. `q=0`, `*`, malformed tags and weights that are no `qvalue`
  (RFC 9110) are left out, extensions are dropped (`-u-`, `-t-`), and a candidate of another
  script (`zh`/`zh-Hans` for `zh-TW`) is never taken, like CLDR's parent locales.
- `Content-Language` (one rule for every transport, 2026-11-16): it names the locale of the texts
  an answer carries, `callLanguage.locale`, and is written only when there are such texts: an
  error whose message the error texts wrote (the process has error texts and the error is public,
  not a hidden 5xx) or a success answer of a call that has a language of its own
  (`callLanguage.given`). leyyo/server-mono, graphql-mono, grpc-mono and websocket-mono write it
  each in their own place; their docs say where.
- The call holds both: `callLanguage.set(tag)` of leyyo/core (4.1.218; `setLocale` is gone) writes
  the accepted tag as the locale (`leyyo.core.Call.locale`) and its language (`zh` for
  `zh-Hant-TW`). Code that does not use the package keeps reading `callLanguage.value`, the
  language; texts (`i18n.find`), error texts, the template helpers and `Content-Language` of
  leyyo/server-mono, graphql-mono, grpc-mono and websocket-mono read `callLanguage.locale`, which
  is the language when no locale was set.
- Formatting: `Intl` takes the full locale and ignores its private-use part (`pt-BR-x-legal`
  formats as `pt-BR`); `locales.format(tag)` gives a custom locale's parent's formatting.

### 7.1 Texts per locale

A locale's texts are a layer over its language, never a copy of it:

- In files: a file of its own next to the language files, named after the canonical tag
  (`assets/i18n/pt-BR.json`, `assets/i18n/en-x-foo-bar.json`), holding only the texts that differ.
  `@leyyo/common-i18n` reads every file as the texts of its name already; `locales.attach()`
  checks that every name is a canonical tag and a custom one is registered
  (`leyyo.i18n.locale-file`), and sets the fallback chain of `i18n` (`i18n.useFallback`, the one
  seam added to `@leyyo/common-i18n`), so `i18n.find` and `i18n.entries` take each text from the
  first locale of the chain that has it.
- In the text store: a text's languages hold locales as further keys
  (`{ "pt": "Código", "pt-BR": "Cód." }`); `i18nCheck` takes the private-use form too. The
  languages of a text server (`i18nLanguages`: `editable`, `publishable`) stay on ISO 639-1 until
  the external text server takes locales.

## 8. Open

- The text server itself: an external service, built outside leyyo later (the user, 2026-11-10).
  Its routes come from the thin controller of section 1.1.
- Filtering on the broker (routing keys, subjects, filter policies) instead of the client, once
  broker-mono has it.
