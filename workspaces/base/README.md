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

🟦 typescript

🟥 x-be-component
🟥 x-mr-child

# @leyyo/i18n

The text server of the Leyyo platform: text catalogs and resources, their contract and the remote text source of services

## The model

The texts as the text server produced them (see `docs/design.md` of the repository); how it made
them is its own business:

- **Catalogs**, loaded whole by services: `{ name, type, values }`. The name is an FQN with an
  optional part (`company.project.Task#properties`); `type` is one of `TextCatalogTypeItems`; a
  value is a text in its languages.
- **Resources**, the text fields of one record, read record by record: `{ entity, key, values }`;
  `key` is the record's identity in the company's own format (`3425678|03`).
- **Bundles** group the catalogs an application reads together: `{ name, catalogs }`.
- `inherits`, `$ref` and `variations` are refused: they are the text server's own.

```ts
import { textCheck, textLanguages, textResolver } from '@leyyo/i18n';

const catalog = textCheck.catalog(body); // InvalidTextError names the path and the reason
const tr = textResolver.plain(catalog.values, 'tr', 'en'); // one language, else the default
```

## Catalog files

Every export and import of a catalog has one shape (`TextCatalogFile`, 2026-11-12):

```json
{
  "version": "0.1",
  "name": "company.project#errors",
  "type": "errors",
  "data": { "OrderLockedError": { "en": "Order {{orderId}} is locked", "tr": "" } }
}
```

- `version` is the major and minor of `@leyyo/i18n` that wrote it; a file of another one is
  refused (`TextFileVersionError`). `name` is the catalog's unique name, `type` one of
  `TextCatalogTypeItems`, `data` its values; an empty text is one not written yet.
- `textCatalogFiles.of(catalog)` writes one, `.read(json)` reads and checks it (empty texts left
  out), `.merge(current, incoming)` adds only the texts the current catalog lacks and never
  overwrites one, answering what it added.
- `leyyo texts export --languages en,tr` of leyyo/cli-mono writes the files of a project from its
  sources and its `assets/i18n`; `leyyo texts send <dir> --url <text server>` merges them into the
  text server's catalogs. Run by a developer or a pipeline once per release, never by a service.

## The contracts

| Contract          | Base path               | What it does                                               |
| ----------------- | ----------------------- | ---------------------------------------------------------- |
| `TextReadApi`     | `/leyyo/texts`          | bundles, catalogs, resources by key, a page, the languages |
| `TextCatalogApi`  | `/leyyo/text-catalogs`  | lists, reads, writes and removes catalogs                  |
| `TextBundleApi`   | `/leyyo/text-bundles`   | the same for bundles                                       |
| `TextResourceApi` | `/leyyo/text-resources` | the same for the resources of an entity                    |

The criteria of a read are the keys of its query but `language`, `lang`, `names`, `limit` and
`offset`: `GET /leyyo/texts/tr/bundles/company.project.web?tenant=velo&device=mobile`.

## Request headers

`textHttpAuth` makes the headers of every request of the HTTP channels (`httpTextReader`,
`httpTextSender` of `@leyyo/i18n-http`) and of the webhook notifier: `apiKey(key, header?)` puts
an API key in `Api-Key`; `resolve(headers)` refuses a header the channel writes itself
(`Content-Type`, `Content-Length`, `Host`: `leyyo.i18n.http.reserved-header`).

## Errors

| Class                  | Status | When                                                        |
| ---------------------- | ------ | ----------------------------------------------------------- |
| `InvalidTextError`     | 422    | a catalog, bundle or resource breaks the model              |
| `TextFileVersionError` | 422    | a catalog file was written by another major or minor        |
| `TextCycleError`       | 422    | catalogs take from each other in a circle                   |
| `TextNotFoundError`    | 404    | a catalog, bundle, resource or referred text does not exist |
