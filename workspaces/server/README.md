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

 ░███████  ░███████ ░██░████░██    ░██ ░███████ ░██░████
░██       ░██    ░██░███    ░██    ░██░██    ░██░███
 ░███████ ░█████████░██      ░██  ░██ ░█████████░██
       ░██░██       ░██       ░██░██  ░██       ░██
 ░███████  ░███████ ░██        ░███    ░███████ ░██
```
<!-- banner:end -->
<!-- prettier-ignore-end -->

🟩 leyyo
🟩 i18n
🟩 texts
🟩 server

🟦 typescript

🟥 x-be-component
🟥 x-mr-child

# @leyyo/i18n-server

What an application mounts to be a text server: it keeps text catalogs, bundles and resources in a
store and serves them resolved for the variations of a read (the contracts of
`@leyyo/i18n`).

```bash
npm install @leyyo/i18n-server @leyyo/i18n @leyyo/core @leyyo/common-http @leyyo/server
```

```ts
import { textServer, textServerApi, textStores } from '@leyyo/i18n-server';

// Where the texts are kept: document collections of @leyyo/document (memory by default).
const store = documents.get('main');
textServer.useStore(
  textStores.document({
    catalogs: store.collection('text_catalogs'),
    bundles: store.collection('text_bundles'),
    resources: store.collection('text_resources'),
  }),
);

// The languages: written, read, the default and the aliases (docs/design.md, 6).
textServer.useLanguages({
  editable: ['en', 'tr', 'de', 'it', 'nl'],
  publishable: ['en', 'tr', 'de', 'it'],
  default: 'en',
  aliases: { az: 'tr' },
});

// Opens the routes; importing the package opens none.
textServerApi(); // read and write
textServerApi({ write: false }); // only the reads, on a service that only serves texts
```

- The read routes (`/leyyo/texts/...`) take several names at once and resolve `inherits`, `$ref`
  and the variations that match the query (`?tenant=acme&device=mobile&device=tablet`): without a
  language every language, with one (`/leyyo/texts/tr/...`) plain texts. A name that does not
  exist is left out.
- The write routes (`/leyyo/text-catalogs`, `/leyyo/text-bundles`, `/leyyo/text-resources`)
  check what they are given and keep it whole; the application guards them with its own
  authorization. A write logs its `by`.
- `textServer` does the same work in code (`putCatalog`, `bundles`, `catalogs`, `pick`...).
- `textStores.memory()` keeps everything in the process: tests and a developer machine.

- A write refuses a language that is unknown or not editable and fills the default from the first
  filled language; a read never fails on its language: it becomes its alias or the default.
  `GET /leyyo/texts/languages` gives the published languages, the default and the aliases.
- `textServer.notify(notifier)` tells of every change: a catalog with every catalog that takes from
  it (`inherits`, `$ref`), resolved without variations; a removed one as `{}`. The notifiers are
  `brokerTextNotifier` of `@leyyo/i18n-broker/server` and `webhookTextNotifier` of
  `@leyyo/i18n-webhook/notifier`; one that fails is logged, the change stays.
- `@leyyo/i18n-server/testing` gives the server as the channels of a client in the process, without
  HTTP (`memoryTextReader()`, `memoryTextSender()`), for the tests of a service.
