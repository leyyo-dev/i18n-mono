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

# @leyyo/i18n

The text server of the Leyyo platform: text catalogs and resources, their contract and the remote text source of services

## The model

Two kinds of texts (see `docs/design.md` of the repository):

- **Catalogs**, loaded whole by services: `{ name, type, inherits?, values, variations? }`. The
  name is an FQN with an optional part (`company.project.Task#properties`); `type` is one of
  `TextCatalogTypeItems`; `inherits` takes every key of other catalogs; a value is a text in its
  languages or `{ $ref, key }` to a key of another catalog.
- **Resources**, the text fields of one record, read record by record: `{ entity, key, values,
variations? }`; `key` is the record's identity in the company's own format (`3425678|03`).
- **Bundles** group the catalogs an application reads together: `{ name, catalogs }`.
- **Variations** replace texts when the criteria of a read match: every dimension they name is
  given with a listed value (`{ criteria: { tenant: ['acme'] }, values: { code: { tr: 'İş no' } } }`).
  The dimensions belong to the application; `language` and `lang` are never criteria.

```ts
import { textCheck, textResolver } from '@leyyo/i18n';

const catalog = textCheck.catalog(body); // InvalidTextError names the path and the reason
const texts = await textResolver.catalog(catalog.name, 'tr', { tenant: 'acme' }, load);
```

## The contracts

| Contract          | Base path               | What it does                                                       |
| ----------------- | ----------------------- | ------------------------------------------------------------------ |
| `TextReadApi`     | `/leyyo/texts`          | a bundle, a catalog, a resource, several by key, a page — resolved |
| `TextCatalogApi`  | `/leyyo/text-catalogs`  | lists, reads, writes and removes catalogs                          |
| `TextBundleApi`   | `/leyyo/text-bundles`   | the same for bundles                                               |
| `TextResourceApi` | `/leyyo/text-resources` | the same for the resources of an entity                            |

The criteria of a read are the keys of its query but `language`, `lang`, `names`, `limit` and
`offset`: `GET /leyyo/texts/tr/bundles/company.project.web?tenant=acme&device=mobile`.

## Errors

| Class               | Status | When                                                        |
| ------------------- | ------ | ----------------------------------------------------------- |
| `InvalidTextError`  | 422    | a catalog, bundle or resource breaks the model              |
| `TextCycleError`    | 422    | catalogs take from each other in a circle                   |
| `TextNotFoundError` | 404    | a catalog, bundle, resource or referred text does not exist |
