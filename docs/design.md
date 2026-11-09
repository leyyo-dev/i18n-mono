# Design

The text server of the Leyyo platform: where the texts that change after a deploy live, and how
services read them. Decided with the user on 2026-11-09 (roadmap item [16] of leyyo/common-mono).

## 1. What this repository holds

Only components; an application that runs the text server is written elsewhere (an example in
leyyo/playbook-mono).

| Package              | What it is                                                                                                                                 |
| -------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| `@leyyo/i18n`        | the models (catalog, resource, variation), their checks, the resolution and the HTTP contract                                              |
| `@leyyo/i18n-server` | what an application mounts to be a text server: the stores and the routes of the contract                                                  |
| `@leyyo/i18n-http`   | the client of a service (modes, cache, the `RemoteTextSource` of `@leyyo/common-i18n`), the webhook routes and the server's webhook sender |
| `@leyyo/i18n-broker` | change messages over a broker: the server's publisher, the client's listeners, resources sent by a service                                 |

The texts a package ships in its own `assets/i18n` stay as they are (the leyyo `txt` rule, roots
such as `leyyo.entity.error`); the text server holds the texts of applications. An outside
application fills it; a later `leyyo` command may write the catalogs of a project's code as JSON
for someone to add.

## 2. Two kinds of texts

- **Catalogs** hold the texts of a model or a project, a few per model: services load them whole.
- **Resources** hold the text fields of single records (the names of 100,000 products): like a
  table, read record by record, never loaded whole.

Every text value is a map of languages: `Record<LanguageCode, string>`.

### 2.1 Catalog

```ts
interface TextCatalog {
  name: string;
  type: 'enum' | 'errors' | 'entity' | 'properties' | 'actions' | 'catalog';
  inherits?: string[];
  values: Record<string, Record<LanguageCode, string> | { $ref: string; key: string }>;
  variations?: TextVariation[];
}
```

| Type         | Name                        | Example                           | Keys                         |
| ------------ | --------------------------- | --------------------------------- | ---------------------------- |
| `enum`       | the enum's or literal's FQN | `company.project.TaskStatus`      | its values (`in-progress`)   |
| `errors`     | `{project FQN}#errors`      | `company.project#errors`          | error class names            |
| `entity`     | `{entity FQN}#meta`         | `company.project.Task#meta`       | `name` and the like          |
| `properties` | `{entity FQN}#properties`   | `company.project.Task#properties` | property names               |
| `actions`    | `{entity FQN}#actions`      | `company.project.Task#actions`    | action names                 |
| `catalog`    | the project's FQN           | `company.project`                 | the project's own texts (UI) |

- `#` separates a model's FQN from its part; an FQN never holds `#`.
- Shared catalogs are catalogs like any other (`company.global-system-properties`).
- `inherits` takes every key of the listed catalogs, in order, a later one over an earlier one;
  the catalog's own `values` win over all of them.
- `{ $ref, key }` takes one key of another catalog, under another name
  (`id: { $ref: 'company.global-ids', key: 'uuid' }`).
- A cycle of `inherits` or `$ref`, or a catalog they name that does not exist, is refused.
- When a catalog changes, every catalog that inherits it or refers to it changes too.

### 2.2 Resource

```ts
interface TextResource {
  entity: string; // the entity's FQN (or a URN)
  key: string; // '3425678|03'; its format is the company's, leyyo never parses it
  values: Record<string, Record<LanguageCode, string>>;
  variations?: TextVariation[];
}
```

- A resource is one by `(entity, key)`. It has no `type`, no `inherits` and no `$ref`.
- It is read by `entity` and `key`, or a page of an entity (`limit`, `offset`; the `pag` rule).

### 2.3 Variation

```ts
interface TextVariation {
  criteria: Record<string, string[]>; // { country: ['TR', 'AZ'], device: ['mobile'] }
  values: Record<string, Partial<Record<LanguageCode, string>>>;
}
```

- They make one text server serve many customers and contexts without code: a text of one
  customer (`tenant: ['acme']`), an error message of another, a wording of a country
  (`country: ['AZ']`), a link on Android (`os: ['android']`). The criteria keys are free; the
  server only matches them.
- The dimensions belong to the application: no package knows one or has a default. A service
  gives its criteria itself, from wherever it keeps them (its context fields, the request, a
  setting): a function at setup, or the criteria of one read; `@leyyo/i18n-http` only sends them
  and keeps the resolved texts apart per language and criteria.
- The criteria of a read come in its query (`?country=TR&device=mobile`); `lang` and `language`
  are never criteria (the language is its own parameter).
- A variation applies when every key of its criteria is in the read and its value is in the list:
  AND across keys, OR within a list. A key the read does not give leaves the variation out.
- Applying variations merges them over the resolved values, language by language, in the order
  of the list (a later one wins). Their values are plain texts: no `$ref`, no `inherits`.
- Catalogs and resources both have variations (a product name shorter on mobile).
- Not to be mixed with the key variants of `@leyyo/common-i18n` (`mark#hint`): those are keys of
  their own, not texts chosen by criteria.

## 3. Resolution

For a language and criteria, a catalog is resolved in this order:

1. the keys of its `inherits`, each resolved first, in order;
2. its own `values`, each `$ref` replaced by the text it names;
3. its variations that match the criteria, in order.

The result is one text per key in that language: `{ key: text }`, the root format of
`@leyyo/common-i18n`, so `texts.find('company.project.Task#properties', 'code')` reads it. A
language falls back to its base language (`tr-TR` → `tr`), as in `@leyyo/common-i18n`.

## 4. Reads

The read routes (`TextReadApi`, `/leyyo/texts`) take several names at once and give either every
language or one:

| Route                                           | Gives                                    |
| ----------------------------------------------- | ---------------------------------------- |
| `GET /leyyo/texts/bundles?names=a&names=b`      | `Record<Catalog, TextDoc>`               |
| `GET /leyyo/texts/{language}/bundles?names=…`   | `Record<Catalog, TextPlain>`             |
| `GET /leyyo/texts/catalogs?names=…`             | `Record<Catalog, TextDoc>`               |
| `GET /leyyo/texts/{language}/catalogs?names=…`  | `Record<Catalog, TextPlain>`             |
| `POST /leyyo/texts/resources/{entity}/pick`     | `Record<Resource, TextDoc>`, body `keys` |
| `POST /leyyo/texts/{language}/resources/…/pick` | `Record<Resource, TextPlain>`            |
| `GET /leyyo/texts/resources/{entity}`           | a page of `{ key, values: TextDoc }`     |

- `TextDoc` is `Record<key, Record<LanguageCode, string>>`, resolved (`inherits`, `$ref`,
  variations); `TextPlain` is `Record<key, string>` of one language.
- The bundles of a read are flattened: a catalog in two of them comes once. A name that does not
  exist is left out of the answer (the client caches it as missing).
- The variations of a read are every query key but the reserved ones (`language`, `lang`, `names`,
  `limit`, `offset`), with all their values: `?device=mobile&device=tablet` is
  `{ device: ['mobile', 'tablet'] }`. A variation applies when every key of its criteria is given
  and its list holds one of the given values.

## 5. Services: the client

A service reads the texts through `textClient` of `@leyyo/i18n-client`, with a reader, a sender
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
catalog (or a resource) is listed under it, so a change clears them all.

### 5.3 Changes

The server tells of every change; a service hears it by broker or by webhook:

- A catalog's change is a change of every catalog that takes from it (`inherits`, `$ref`).
- What is sent is resolved without variations (the server does not know the reader's criteria):
  the client keeps it as the entry without variations and drops the others of that catalog, which
  are read again on their next use.
- A removed catalog or resource is sent as `{}`.
- Resources go per entity, at most 100 per message.

### 5.3.1 The texts of `@leyyo/common-i18n`

`textClient.source(bundles, { isLive })` is a remote source of `@leyyo/common-i18n`: a catalog
becomes the root of the leyyo `txt` rule (`{project}#errors` → `{project}.error`, an entity's
`#meta` / `#properties` / `#actions` → the entity's root under `meta` / `property` / `actions`), so
`errorTexts` and `texts.find` see the texts of the server over the files of the packages. A live
source (off by default) asks common-i18n to load again when one of its catalogs or bundles
changes (roadmap item [17] of leyyo/common-mono, done 2026-11-09).

### 5.4 Broker

One topic per catalog, per entity and per bundle, so a service hears only what it listens to:

| Topic                                | Key          | Data                                            |
| ------------------------------------ | ------------ | ----------------------------------------------- |
| `{catalog}.i18n-catalog-changed`     | catalog name | `{ catalogs: Record<Catalog, TextDoc> }`        |
| `{entity}.i18n-resources-changed`    | entity       | `{ entity, values: Record<Resource, TextDoc> }` |
| `{bundle}.i18n-bundle-changed`       | bundle name  | `{ bundle, catalogs: string[] }`                |
| `i18n.put-resource` (command, `app`) | entity       | `{ entity, key, values }`                       |

- A name becomes segments: `#` a dot, PascalCase kebab-case
  (`company.project.Task#properties` → `company.project.task.properties.i18n-catalog-changed`).
  Two names may meet on one topic; the key carries the full name and the client drops the others.
- The client subscribes to every topic once and counts who wants it: a catalog listened to alone
  and through a bundle is one subscription (the second is passive), its message updates the cache
  once and calls each listener once. When a bundle drops the catalog the direct listen keeps it;
  the subscription stops with the last one.
- A bundle's change subscribes to its new catalogs and drops the ones it no longer has.

### 5.5 Webhook

The service mounts these routes; the server calls them for what it is told the service wants
(prefix and security are the application's). A catalog the service wants both alone and through
a bundle is sent once:

- `POST /leyyo/catalogs`, body `{ catalogs: Record<Catalog, TextDoc> }`
- `POST /leyyo/resources`, body `{ entity, values: Record<Resource, TextDoc> }` (`server` mode
  only)
- `POST /leyyo/bundles`, body `{ bundle, catalogs }`

### 5.6 Authentication

A JWT of a call comes from `tokenProvider` of the `HttpClient` (made for every request); other
headers (an API key in `Api-Key`, a signature) from the `headers` option of a channel. The
`HttpClient` alone writes `Authorization` and the correlation header, the channel alone
`Content-Type`, `Content-Length` and `Host`; they are refused elsewhere. A webhook reaches one pod:
with several pods the client needs a shared cache or a broker.

## 6. Languages

Decided 2026-11-09 (roadmap item [18] of leyyo/common-mono). A language is a code of ISO 639-1
(`LanguageCode` of `@leyyo/core`, 183 codes); regions and scripts (`pt-BR`, `zh-Hant`) come in a
later phase. The application sets them at start: `textServer.useLanguages(settings)`.

| Setting       | Rule                                                | Where it acts                                  |
| ------------- | --------------------------------------------------- | ---------------------------------------------- |
| `editable`    | codes of ISO 639-1                                  | writes: a text in another language is refused  |
| `publishable` | a part of `editable`                                | reads: texts come only in these languages      |
| `default`     | one of `publishable`                                | a read whose language is not published gets it |
| `aliases`     | key not publishable, value publishable (`az: 'tr'`) | a read of the key gets the value               |

- Settings that break these rules stop the start (`leyyo.i18n.languages.*`). Without settings
  every code is taken and English is the default.
- A write refuses an unknown language (`UnknownLanguageError`) and a known one that is not
  editable (`LanguageNotEditableError`), both 422, in values and variations alike.
- The default always has a text: a write without it takes the first filled language, in the
  order of `editable`. So a read missing a language falls back to the default.
- A read never fails on its language (path, query or header): a published one is itself (`tr-TR`
  is `tr`), else its alias, else the default.
- A language taken out of `publishable` keeps its texts; reads stop giving them.
- `GET /leyyo/texts/languages` gives `{ publishable, default, aliases }`; the client resolves a
  language with it before a plain read, so `az` and `tr` share their cache.

## 7. Open

- Regions and scripts (`pt-BR`, `zh-Hant`) in the language codes: postponed by the user on
  2026-11-09.
- Filtering on the broker (routing keys, subjects, filter policies) instead of the client, once
  broker-mono has it.
