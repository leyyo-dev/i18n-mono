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

                             ░██
                             ░██
 ░███████  ░██████  ░███████ ░████████  ░███████
░██    ░██      ░██░██    ░██░██    ░██░██    ░██
░██        ░███████░██       ░██    ░██░█████████
░██    ░██░██   ░██░██    ░██░██    ░██░██
 ░███████  ░█████░██░███████ ░██    ░██ ░███████
```
<!-- banner:end -->
<!-- prettier-ignore-end -->

🟩 leyyo
🟩 i18n
🟩 texts
🟩 cache
🟩 stable

🟦 typescript

🟥 x-be-component
🟥 x-mr-child

Stability: stable — follows semantic versioning from 1.0.

# @leyyo/i18n-cache

The shared cache of the Leyyo text client over a cache of `@leyyo/cache` (Redis, Valkey,
Memcached, ...): the pods of a service read a text from the server once, and a change clears it
for all of them.

```bash
npm install @leyyo/i18n-cache @leyyo/i18n-client @leyyo/cache @leyyo/core
```

```ts
import { i18nCacheOf } from '@leyyo/i18n-cache';

i18nClient.configure({ mode: 'server', reader, cache: i18nCacheOf('main') });
```

- The cache is given as itself or by the name it was attached under (`main` by default), found
  on first use.
- Keys are `i18n:...` under the cache's own prefix; every key of a catalog or a resource is listed
  under it (`i18n-keys:...`), so a change clears all its variations and languages.
