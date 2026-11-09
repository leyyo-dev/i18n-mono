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
store and serves them resolved for a language and the criteria of a read (the contracts of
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

// Opens the routes; importing the package opens none.
textServerApi(); // read and write
textServerApi({ write: false }); // only the reads, on a service that only serves texts
```

- The read routes (`/leyyo/texts/...`) resolve `inherits`, `$ref` and the variations that match
  the criteria of the query.
- The write routes (`/leyyo/text-catalogs`, `/leyyo/text-bundles`, `/leyyo/text-resources`)
  check what they are given and keep it whole; the application guards them with its own
  authorization. A write logs its `by`.
- `textServer` does the same work in code (`putCatalog`, `bundle`, `pick`...).
- `textStores.memory()` keeps everything in the process: tests and a developer machine.

Telling services that texts changed (through a broker) comes later.
