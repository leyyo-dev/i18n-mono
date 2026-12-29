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
```
<!-- banner:end -->
<!-- prettier-ignore-end -->

🟩 leyyo
🟩 stable

🟦 typescript

🟥 x-be-component
🟥 x-mr-child

Stability: stable — follows semantic versioning from 1.0.

# @leyyo/i18n

The produced texts of the Leyyo platform: text catalogs, bundles and resources as a text server
produced them, their checks and languages, and the HTTP contract a text server serves to services.
The text server itself (shared parts, references, variations, their resolution and store) is not
leyyo's: it is an external service. Leyyo keeps the produced texts, the client
(`@leyyo/i18n-client`) and the channels that carry them (`@leyyo/i18n-http`, `-webhook`,
`-broker`).

## The model

The texts as the text server produced them (see `docs/design.md` of the repository); how it made
them is its own business:

- **Catalogs**, loaded whole by services: `{ name, type, values }`. The name is an FQN with an
  optional part (`company.project.Task#properties`); `type` is one of `I18nCatalogTypeItems`; a
  value is a text in its languages.
- **Resources**, the text fields of one record, read record by record: `{ entity, key, values }`;
  `key` is the record's identity in the company's own format (`3425678|03`).
- **Bundles** group the catalogs an application reads together: `{ name, catalogs }`.
- `inherits`, `$ref` and `variations` are refused: they are the text server's own.

```ts
import { i18nCheck, i18nLanguages, i18nResolver } from '@leyyo/i18n';

const catalog = i18nCheck.catalog(body); // InvalidI18nError names the path and the reason
const tr = i18nResolver.plain(catalog.values, 'tr', 'en'); // one language, else the default
```

## Catalog files

Every export and import of a catalog has one shape (`I18nCatalogFile`, 2026-11-12):

```json
{
  "version": "2.0",
  "name": "company.project#errors",
  "type": "errors",
  "data": { "OrderLockedError": { "en": "Order {{orderId}} is locked", "tr": "" } }
}
```

- `version` is the major and minor of `@leyyo/i18n` that wrote it; a file of another one is
  refused (`I18nFileVersionError`). `name` is the catalog's unique name, `type` one of
  `I18nCatalogTypeItems`, `data` its values; an empty text is one not written yet.
- `i18nCatalogFiles.of(catalog)` writes one, `.read(json)` reads and checks it (empty texts left
  out), `.merge(current, incoming)` adds only the texts the current catalog lacks and never
  overwrites one, answering what it added (i18n-t36).
- `leyyo sync i18n --out <dir> --languages en,tr` of leyyo/cli-mono writes the files of a project from its
  sources and its `assets/i18n`; `leyyo sync i18n --url <text server>` adds the texts it lacks to the
  text server's catalogs. Run by a developer or a pipeline once per release, never by a service.
- A mistyped key is reported before the start by `leyyo/text-key` of `@leyyo/cli-eslint` (a warning),
  unless the package reads its texts from a server.

## The contracts

| Contract          | Base path               | What it does                                               |
| ----------------- | ----------------------- | ---------------------------------------------------------- |
| `I18nReadApi`     | `/leyyo/i18n/read`      | bundles, catalogs, resources by key, a page, the languages |
| `I18nCatalogApi`  | `/leyyo/i18n/catalogs`  | lists, reads, writes and removes catalogs                  |
| `I18nBundleApi`   | `/leyyo/i18n/bundles`   | the same for bundles                                       |
| `I18nResourceApi` | `/leyyo/i18n/resources` | the same for the resources of an entity                    |

A text server, an application of any namespace, serves them by extending them:
`@Fqn('velo.texts.ReadController') @Controller() class ReadController extends I18nReadApi`
(`@leyyo/server` 2.0.160 or later; not from a `@Lazy()` controller). The paths stay under `/leyyo/`; a
route the class adds itself there is refused.

Two writers never lose each other's texts: a `GET` of one catalog, bundle or resource answers its
version as a strong `ETag`, and a `PUT` names it in `If-Match` (or `If-None-Match: *` to write only a
new one). A server that finds another version writes nothing and answers 412, `I18nChangedError`; the
writer reads again and puts its change on what it finds. Without a condition a `PUT` replaces what is
there (i18n-t152).

The criteria of a read are the keys of its query but `language`, `lang`, `names`, `limit` and
`offset`: `GET /leyyo/i18n/read/tr/bundles/company.project.web?tenant=velo&device=mobile`.

## Request headers

`i18nHttpAuth` makes the headers of every request of the HTTP channels (`httpI18nReader`,
`httpI18nSender` of `@leyyo/i18n-http`) and of the webhook notifier: `apiKey(key, header?)` puts
an API key in `Api-Key`; `resolve(headers)` refuses a header the channel writes itself
(`Content-Type`, `Content-Length`, `Host`: `leyyo.i18n.http.reserved-header`).

## Errors

| Class                      | Status | When                                                                 |
| -------------------------- | ------ | -------------------------------------------------------------------- |
| `InvalidI18nError`         | 422    | a catalog, bundle or resource breaks the model                       |
| `UnknownLanguageError`     | 422    | a text is written in a language that is not a code of ISO 639-1      |
| `LanguageNotEditableError` | 422    | a text is written in a known language the server does not take       |
| `I18nFileVersionError`     | 422    | a catalog file was written by another major or minor of this package |
| `I18nChangedError`         | 412    | a write names a version the texts are no longer at                   |
| `I18nNotFoundError`        | 404    | a catalog, bundle or resource does not exist                         |
