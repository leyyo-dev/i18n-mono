# Design

The text server of the Leyyo platform: where the texts that change after a deploy live, and how
services read them. Decided with the user on 2026-11-09 (roadmap item [16] of leyyo/common-mono).

## 1. What this repository holds

Only components; an application that runs the text server is written elsewhere (an example in
leyyo/playbook-mono).

| Package              | What it is                                                                                    |
| -------------------- | --------------------------------------------------------------------------------------------- |
| `@leyyo/i18n`        | the models (catalog, resource, variation), their checks, the resolution and the HTTP contract |
| `@leyyo/i18n-server` | what an application mounts to be a text server: the stores and the routes of the contract     |
| `@leyyo/i18n-http`   | what a service uses to read the texts: the `RemoteTextSource` of `@leyyo/common-i18n`         |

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

## 4. Open

- How services learn of a change (roadmap item [17] of leyyo/common-mono): planned as messages of
  a broker or pub/sub, after which a service reads the changed catalogs again.
- Language mapping (item [18]).
