# Use cases

The reasons behind features, written down when they were decided, so the examples, the tutorials
and the getting-started guide (Phase 6 of `todo.md` of leyyo/common-mono) can tell the story behind
each API. One section per feature: the situation, what NestJS offers, what Leyyo offers, what it
brings and why it is shaped this way.

## Texts that change after a deploy: the text client (2026-11-09)

**Situation.** The labels, error texts and enum names of a service are translated by people who
never open the repository. Fixing a typo in Turkish should not need a release of every service that
shows it, and the names of 100,000 bikes are data, not files.

**In NestJS.** `nestjs-i18n` is the common choice and it is good at files: JSON or YAML per
language, a `watch` option that reloads them, and custom loaders. A text server, a client that
caches its answers per pod and per cluster, and changes pushed to every pod are the team's code.

**What Leyyo offers.** The texts live in an external text server; a service reads them through
`i18nClient` of `@leyyo/i18n-client`, with a reader of `@leyyo/i18n-http`. `@leyyo/i18n` holds the
contract the server serves: catalogs (the texts of a model or project, loaded whole), resources
(the text fields of single records, read by key) and bundles (the catalogs an application reads
together).

```ts
import { i18nClient } from '@leyyo/i18n-client';
import { httpI18nReader } from '@leyyo/i18n-http';
import { i18nCacheOf } from '@leyyo/i18n-cache';

i18nClient.configure({ mode: 'server', reader: httpI18nReader('texts'), cache: i18nCacheOf() });

const labels = await i18nClient.catalogPlain(['company.project.Task#properties'], 'tr');
```

**What it brings.**

- A translator's fix reaches the running services without a deploy.
- Catalog names follow the code: an enum's FQN, `{project}#errors`, `{entity}#properties`, so a
  text is found from the class it belongs to.
- Record texts (bike names) are read by key, not loaded whole.
- The client depends only on `@leyyo/core` and `@leyyo/i18n`; each channel is its own package.

**Why it is shaped this way.** On 2026-11-10 the user took the text server itself out of leyyo:
leyyo knows the texts only as the server produced them. `inherits`, `$ref` and `variations` of a
catalog are refused by the checks, since how the server made a text is its own business.

**i18n-u19**

## Two source modes: `server` and `app` (2026-11-09)

**Situation.** Some services only read texts. Others own records whose names are texts (a bike
service writes its bike names) and must send them to the text server.

**In NestJS.** No such distinction; whoever writes texts calls some API by hand.

**What Leyyo offers.** Every service picks one mode: in `server` it reads catalogs and resources;
in `app` it reads catalogs and owns its resources, sending them with `httpI18nSender(...)` or
`brokerI18nSender(...)`.

```ts
import { brokerI18nSender } from '@leyyo/i18n-broker';

i18nClient.configure({ mode: 'app', reader: httpI18nReader('texts'), sender: brokerI18nSender() });
await i18nClient.sendResource('velo.catalog.Bike', 'p-42', {
  name: { en: 'Hinge', tr: 'Menteşe' },
});
```

**What it brings.**

- One owner per kind of text; a read of resources in `app` mode, or a send in `server` mode, is a
  developer error, caught at once.
- The sending service chooses HTTP or a broker for its writes.

**i18n-u20**

## Cache-aside with a negative cache and a shared cache (2026-11-15)

**Situation.** Every request that shows a label would ask the text server, and a missing bike
key would ask it again and again. Pods should share what one of them read, but a Redis outage must
not fail a text the server can answer.

**In NestJS.** `nestjs-i18n` keeps its files in memory. For a remote source the team writes the
cache itself, usually with `@nestjs/cache-manager`, and the negative cache, single flight and the
fallback when Redis is down are left out more often than not.

**What Leyyo offers.** Every read goes through cache-aside with negative caching (10 minutes, 5 for
a missing name, one read per key at a time): the local cache of the pod, then the shared cache of
`@leyyo/i18n-cache` over `@leyyo/cache`, then the server. The local cache is a least-recently-used
one of at most 50,000 entries (`maxLocalEntries`).

```ts
i18nClient.configure({
  mode: 'server',
  reader: httpI18nReader('texts'),
  cache: i18nCacheOf('main'),
  maxLocalEntries: 20_000,
});
```

**What it brings.**

- A missing key never reaches the server twice within five minutes (cache penetration).
- When Redis cannot be read or written, the keys count as misses and are logged at `warn`; the
  server still answers.
- A failing server read caches nothing, so the next read tries again.
- Bike keys from requests cannot grow the local cache without bound.

**i18n-u21**

## Live changes over a broker or webhooks (2026-11-10)

**Situation.** A text changed on the server; every pod of every service that shows it should drop
the old one at once, not after its cache expires.

**In NestJS.** `nestjs-i18n` watches local files only. Pushing a change from a server to every pod
means a broker consumer per service and code that knows which cache keys to clear.

**What Leyyo offers.** The server tells of every change on one topic per catalog, entity and bundle
(`{catalog}.i18n-catalog-changed`, ...), or calls the webhook routes of a service. A service hears
the topics through `i18nHub`, which needs each topic once per pod and counts who wants it; the
change clears every key of that catalog. The application gives the hub its broker once:

```ts
import { hub } from '@leyyo/core';
import { brokerHubTopics } from '@leyyo/broker';
import { i18nHub } from '@leyyo/i18n-client';

hub.useTopics(brokerHubTopics(broker));
await i18nHub.listenCatalogs(['company.project#errors'], (catalogs) => audit(catalogs));
```

**What it brings.**

- Every pod clears at once; a service hears only the topics it listens to.
- A catalog listened to alone and through a bundle is one need, and its message updates the cache
  once.
- Every change is checked before it is used (names, language codes, keys, never `__proto__`); the
  hub logs and drops a malformed message instead of redelivering it forever.
- The server side is in the same packages: `brokerI18nNotifier` of `@leyyo/i18n-broker/server` and
  `webhookI18nNotifier` of `@leyyo/i18n-webhook/notifier`, which sends through `@leyyo/webhook`.

**i18n-u22**

## A webhook that fails closed (2026-11-14)

**Situation.** A service without a broker takes changes by webhook. Anyone who finds the route could
rewrite the error texts of the service.

**In NestJS.** The team writes the controller and adds a guard; forgetting the guard leaves it
open.

**What Leyyo offers.** `i18nWebhookApi({ secrets })` does not open without `secrets`. Since
2026-11-26 the text server sends through `@leyyo/webhook`: every notice is signed (Standard
Webhooks) with the secret of the service's endpoint, kept and tried again until the service
answers, and checked by `@VerifyWebhook` of `@leyyo/webhook-receiver` before the body is read.
A notice only names what changed; the service reads the texts again.

```ts
import { i18nWebhookApi } from '@leyyo/i18n-webhook';

const I18nWebhook = i18nWebhookApi({ secrets: () => [config.get(TextsConfig).webhookSecret] });
```

**What it brings.**

- No way to mount the webhook without a check; missing `secrets` is a developer error at start.
- A caller without a valid signature gets 401, never a 422 that shows the shape of a change.
- A change the service missed while it was down arrives when it is back; a late or repeated
  notice never brings back older texts, since it carries none.
- One webhook per process; a second `i18nWebhookApi` cannot replace the secrets.

**Why it is shaped this way.** A webhook reaches one pod. The other pods keep their local cache
until it expires, unless the service relays the change on the text topics (`brokerI18nNotifier` in
the handlers of the webhook) or the server publishes on a broker in the first place; the docs say
so instead of pretending the webhook clears the cluster.

**i18n-u23**

## Server texts in the error texts and `i18n.find` (2026-11-09)

**Situation.** The error texts and labels a package ships in its `assets/i18n` files are a default;
the company wants to change some of them on the text server without forking the package.

**In NestJS.** Two systems: the files of `nestjs-i18n`, and whatever the team built for remote
texts. Error filters read one of them.

**What Leyyo offers.** `i18nClient.source(bundles, { isLive })` is a remote source of
`@leyyo/common-i18n`: its catalogs become the roots of the leyyo text rule (`{project}#errors` →
`{project}.error`, an entity's `#properties` → its `property` part), so `errorI18n` and
`i18n.find` see the server's texts over the files. A live source loads again when one of its
catalogs or bundles changes.

```ts
import { i18n } from '@leyyo/common-i18n';

i18n.useRemote(i18nClient.source(['company.project.web'], { isLive: true }));
```

**What it brings.**

- One lookup for every text, whether it came from a file or the server.
- New error texts and labels show without a restart.
- The texts of `source(...)` are built in objects without a prototype.

**i18n-u24**

## Variations of the application (2026-11-09)

**Situation.** A tenant wants its own wording, or the mobile app needs shorter labels.

**In NestJS.** Not part of `nestjs-i18n`; the team adds keys like `label.mobile` or a loader per
tenant.

**What Leyyo offers.** A read carries variations (`?tenant=velo&device=mobile`) that only the
application and the server know; the client sends them and keeps the answers apart per variation in
its cache. A function at setup gives them from the running call:

```ts
i18nClient.configure({
  mode: 'server',
  reader: httpI18nReader('texts'),
  variations: () => ({ tenant: [currentTenant()] }),
});
```

**What it brings.**

- No package knows a dimension or has a default; the company defines them.
- A change from the server clears every variation of its catalog.

**i18n-u25**

## Languages: editable, publishable, default, aliases (2026-11-09)

**Situation.** Translators already work on Arabic, but it is not ready to show; Azerbaijani users
should see Turkish; a text missing in German should not show a key.

**In NestJS.** `nestjs-i18n` has a `fallbackLanguage` and `fallbacks` per language pattern, which
covers part of this; "written but not published" is the team's code.

**What Leyyo offers.** `i18nLanguages` of `@leyyo/i18n` checks and applies the settings of a text
server: `editable` (writes), `publishable` (reads), `default` and `aliases` (`az: 'tr'`). A write
in an unknown or non-editable language is refused (`UnknownLanguageError`,
`LanguageNotEditableError`, 422); a read never fails on its language.

**What it brings.**

- The default language always has a text: a write without it takes the first filled language.
- A language taken out of `publishable` keeps its texts; reads just stop giving them.
- The client resolves the language with `GET /leyyo/i18n/read/languages` before a plain read, so `az`
  and `tr` share their cache.

**i18n-u26**

## Locales: BCP 47, custom `-x-` locales and the fallback chain (2026-11-14)

**Situation.** Brazilian Portuguese differs from Portuguese, a legal department wants its own
wording (`pt-BR-x-legal`), and a browser sends `zh-TW` while the texts are `zh-Hant-TW`.

**In NestJS.** `nestjs-i18n` matches `Accept-Language` with its resolvers and has more of them
(query, header, cookie) than Leyyo; that part is at parity. Custom private-use locales, a fallback
chain through their parents and one policy that every transport asks are not there.

**What Leyyo offers.** `@leyyo/i18n-locale` adds regions, scripts and custom locales over the
ISO 639-1 languages of the core. Standard tags are taken canonical with `Intl.Locale`; a custom one
is registered once at startup in the `-x-` form; `locales.attach()` installs the language policy of
the core, so every transport negotiates the same way.

```ts
import { locales } from '@leyyo/i18n-locale';

locales.register('pt-BR-x-legal', { parent: 'pt-BR' });
locales.alias('zh-TW', 'zh-Hant-TW');
locales.configure({ allowed: ['en', 'tr', 'pt-BR', 'pt-BR-x-legal', 'zh-Hant-TW'] });
locales.attach();
```

**What it brings.**

- A text is looked for along `pt-BR-x-legal` → `pt-BR` → `pt` → the default language; locale files
  (`assets/i18n/pt-BR.json`) hold only the texts that differ.
- Negotiation follows RFC 4647 and never takes a locale of another script (`zh-Hans` for `zh-TW`).
- A wrong form (`en-Foo-Bar`) is refused with a fix that gives the `-x-` form; late registration
  after the first call is refused too.
- Applications that don't install the package stay on plain languages: a thin core.

**i18n-u27**

## `Content-Language` on every transport (2026-11-16)

**Situation.** A client needs to know in which locale an answer's texts are, over HTTP, GraphQL,
gRPC and WebSocket alike.

**In NestJS.** Set by hand in an interceptor, usually for HTTP only.

**What Leyyo offers.** One rule: `Content-Language` names `callLanguage.locale` and is written only
when the answer carries texts (an error whose message the error texts wrote, or a success answer of
a call that has a language of its own). leyyo/server-mono, graphql-mono, grpc-mono and
websocket-mono each write it in their place.

**What it brings.**

- The same header with the same meaning on every transport.
- No `Content-Language` on answers that hold no texts, so caches don't split for nothing.

**i18n-u28**

## Catalog files and `leyyo sync i18n` (2026-11-12)

**Situation.** A new release adds error classes, enum values and entity fields; their English texts
must reach the text server before the translators can start, without overwriting what they already
changed.

**In NestJS.** The team copies keys into translation files or a translation platform by hand, or
with a script of its own.

**What Leyyo offers.** Every export and import of a catalog is one file of the shape
`{ version, name, type, data }` (`I18nCatalogFile`). `leyyo sync i18n --out <dir>` of leyyo/cli-mono writes a
project's files from its asset texts and manifest; `leyyo sync i18n` adds only the texts the server
lacks (`i18nCatalogFiles.merge`) and never overwrites one.

```sh
leyyo sync i18n --out texts --languages en,tr
leyyo sync i18n --url https://texts.example.com
```

**What it brings.**

- New keys reach the translators once per release, from the code itself.
- A translator's change is never overwritten by a deploy.
- A reader refuses a file of another format version (`I18nFileVersionError`).

**Why it is shaped this way.** A developer or a pipeline runs them once per release, never a
service at start: sending texts is a release step, not something every pod does on boot.

**i18n-u29**

## Plural texts

**Situation.** "1 order" / "3 orders": Turkish needs one form, English two, Arabic six.

**In NestJS.** `@nestjs/i18n` has them: a text is an object with one form per plural category
(`{ "one": "{count} order", "other": "{count} orders" }`), `args.count` picks the form with
`Intl.PluralRules`, else `other`. The keys are typed, so a plural text read without `count` does not
compile.

**What Leyyo offers.** The same choice in the text files: `i18n.find` and `i18n.show` of
`@leyyo/common-i18n` pick a form by a number in `params.count`. The forms are variations of the key:
`key#one`, `key#few`, `key#many`, ... by `Intl.PluralRules` of the language, else `key#other`, else
the key itself (common-t2257).

```json
{ "velo.shop.Stock": { "left#one": "{{count}} bike left", "left#other": "{{count}} bikes left" } }
```

```ts
i18n.show('velo.shop.Stock', 'left', { params: { count: 5 } }); // '5 bikes left'
```

A text of the text server has one form. A text there that differs by a count is written with
conditions over it (`{{#isOne}}...{{/isOne}}`), and the caller gives the cases of the count.

**What it brings.**

- At parity with NestJS in the text files: every plural category of a language, with no library.
- A language without forms of its own falls back as any text does, and a text without forms takes
  `count` as any other param.
- NestJS is ahead in two points: the missing `count` is found by the compiler, where Leyyo gives the
  plain key or its text while running, and a catalog of any source may hold the forms, where the
  text server of Leyyo holds none.

**Why it is shaped this way.** A form is a text of its own, so a language file stays a flat list of
texts and a translator adds a form as any other text. The text server keeps a value as one string,
with neither ICU MessageFormat nor an object of forms (decided 2026-12-16, `docs/design.md`), so its
editor, its export and its readers know one kind of value.

**i18n-u30**
