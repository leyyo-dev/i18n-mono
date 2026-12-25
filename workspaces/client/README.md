<!-- prettier-ignore-start -->
<!-- banner:start -->
```text
░██  ░██  ░██████                            ░██░██                      ░██
   ░████ ░██   ░██                           ░██                         ░██
░██  ░██ ░██   ░██░████████         ░███████ ░██░██ ░███████ ░████████░████████
░██  ░██  ░██████ ░██    ░██░██████░██    ░██░██░██░██    ░██░██    ░██  ░██
░██  ░██ ░██   ░██░██    ░██       ░██       ░██░██░█████████░██    ░██  ░██
░██  ░██ ░██   ░██░██    ░██       ░██    ░██░██░██░██       ░██    ░██  ░██
░██░██████░██████ ░██    ░██        ░███████ ░██░██ ░███████ ░██    ░██   ░████
```
<!-- banner:end -->
<!-- prettier-ignore-end -->

🟩 leyyo
🟩 i18n
🟩 texts
🟩 client
🟩 cache-aside
🟩 stable

🟦 typescript

🟥 x-be-component
🟥 x-mr-child

Stability: stable — follows semantic versioning from 1.0.

# @leyyo/i18n-client

The text client of a Leyyo service: the texts of a text server read through
cache-aside, with the source mode of the service and the changes the server tells of. It knows no
transport: it reads through a `TextReader` (`@leyyo/i18n-http`), sends through a `TextSender`
(`@leyyo/i18n-http`, `@leyyo/i18n-broker`) and keeps a shared cache through a `TextSharedCache`
(`@leyyo/i18n-cache`).

```bash
npm install @leyyo/i18n-client @leyyo/i18n @leyyo/core
```

```ts
import { textClient } from '@leyyo/i18n-client';
import { httpTextReader } from '@leyyo/i18n-http';
import { textCacheOf } from '@leyyo/i18n-cache';

textClient.configure({
  mode: 'server', // or 'app': the service owns its resources and sends them
  reader: httpTextReader('texts'),
  cache: textCacheOf('main'), // optional; only the local cache without it
  maxLocalEntries: 50_000, // optional; the entries the local cache of a pod keeps at most
  variations: { tenant: 'tenant', device: 'client.device' }, // fields of the call; sent in the query
});

await textClient.bundlePlain(['company.project.web-ui'], 'tr');
await textClient.catalogValues(['company.project.TaskStatus']); // every language
await textClient.resourcePlain('velo.catalog.Bike', ['3425678|03'], 'tr', {
  device: ['mobile'],
});

// The global texts of @leyyo/common-i18n (errorTexts, texts.find), loaded again on a change of
// their catalogs when the source is live (off by default).
texts.useRemote(textClient.source(['company.project.web-ui'], { isLive: true }));
```

- `variations` names, per dimension, a field of a `defineAslRules` set (a field of a DTO in it by a
  dotted path): it is read from the running call once and kept in its context, and a call without
  the field reads without that dimension. An unknown field, a `pii` or `secret` one, or one marked
  `isUnbounded` (an id: every value would be a variation of its own) fails `configure`
  (`leyyo.i18n.client.invalid-variation-field`): the value goes into the query and becomes a cache
  key. A function (`variations: () => ({ tenant: [currentTenant()] })`) stays for what no field
  holds; a read that gives its own variations uses them instead (i18n-141).
  Name a propagated field (`propagate: true` with a `maxLength`): then every service the call
  passes reads the same texts. A field that is not propagated holds only where the call enters,
  and `leyyo doctor` warns about it (`leyyo.i18n.variation-local`).
- Every read goes through the local cache, then the shared one, then the server: 10 minutes for a
  found text, 5 for a missing name, one read per key at a time. The variations of a read are part
  of its key; plain reads have keys of their own, per language.
- The local cache keeps at most `maxLocalEntries` entries (50,000 by default,
  `TEXT_CACHE_MAX_LOCAL_ENTRIES`), least recently read out first: a key per language, catalog or
  resource key and variation, so resource keys taken from requests and the missing ones never grow
  it without limit (i18n-t75). An expired entry is deleted when it is found. The first eviction is a warning
  (`the local text cache is full`), each one a debug line; raise the limit when the warning comes
  often.
- `TextClientConfig` (`I18N_CLIENT_*`) sets these from the environment; a value of
  `textClient.configure` wins, and a value that is not a whole number of 1 or more fails the config
  load: `I18N_CLIENT_MAX_LOCAL_ENTRIES` (50,000), `I18N_CLIENT_FOUND_TTL_SECONDS` (600),
  `I18N_CLIENT_MISSING_TTL_SECONDS` (300) and `I18N_CLIENT_LANGUAGES_TTL_MS` (600,000: how long
  the server's languages are kept). While the server is down the languages read last serve on, and
  it is asked for them every 30 seconds, so a text still in the cache is given (i18n-t145).
- A change with its texts (`applyCatalogs`, `applyResources`, `applyBundle`, called by a broker) is
  kept as the read without variations and clears the other variations and languages of it.
- A change by name (`forget({ catalogs, bundles, resources })`, called by the webhook of
  `@leyyo/i18n-webhook`) only clears, in the local and the shared cache; the texts are read again
  from the server when they are next used, so a late notice never brings back older texts (i18n-t139). The
  `onChange` listeners hear the catalogs and bundles.
- `source(...)` puts every catalog under the root the leyyo `txt` rule gives it:
  `company.project#errors` is `company.project.error` (a text per error class, so `errorTexts`
  writes errors with the text server's texts), an entity's `#meta`, `#properties` and `#actions`
  are the entity's root under `meta`, `property` and `actions`; an enum or a project's own catalog
  keeps its name.
- In the `app` mode resources are never read; `sendResource` sends them through the sender
  (i18n-t65).
- `textHub` hears the changes through the hub of `@leyyo/core` (the application gives it a broker:
  `hub.useTopics(brokerHubTopics('main'))`): `listenBundles`, `listenCatalogs`, `listenResources`;
  a live source needs its bundles there by itself. `EntityTextListener` of `@leyyo/entity` takes
  it as its channel: `new EntityTextListener({ channel: textHub })`.
- `@leyyo/i18n-client/testing` gives the helpers of tests:
  - `textReaderOf(overrides?)`, the main one: a `TextReader` with Turkish and English published,
    English the default, no aliases and nothing found, except what `overrides` answers. A test
    configures the client with it instead of a server:

    ```ts
    import { textReaderOf } from '@leyyo/i18n-client/testing';

    textClient.configure({
      mode: 'server',
      reader: textReaderOf({
        catalogs: () =>
          Promise.resolve({ 'velo.shop#errors': { OrderLockedError: { en: 'Locked' } } }),
      }),
    });
    ```

  - `clientTextNotifier()`: the server's changes applied to the client of the same process, with
    no broker or webhook.
