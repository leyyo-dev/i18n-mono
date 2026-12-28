<!-- prettier-ignore-start -->
<!-- banner:start -->
```text
░██  ░██  ░██████                  ░██         ░██      ░██
   ░████ ░██   ░██                 ░██         ░██      ░██
░██  ░██ ░██   ░██░████████        ░████████░████████░████████░████████
░██  ░██  ░██████ ░██    ░██░██████░██    ░██  ░██      ░██   ░██    ░██
░██  ░██ ░██   ░██░██    ░██       ░██    ░██  ░██      ░██   ░██    ░██
░██  ░██ ░██   ░██░██    ░██       ░██    ░██  ░██      ░██   ░███   ░██
░██░██████░██████ ░██    ░██       ░██    ░██   ░████    ░████░██░█████
                                                              ░██
                                                              ░██
```
<!-- banner:end -->
<!-- prettier-ignore-end -->

🟩 leyyo
🟩 i18n
🟩 texts
🟩 http
🟩 stable

🟦 typescript

🟥 x-be-component
🟥 x-mr-child

Stability: stable — follows semantic versioning from 1.0.

# @leyyo/i18n-http

The HTTP channel of the Leyyo text client: `httpI18nReader` reads a text server
(`I18nReadApi` of `@leyyo/i18n`), `httpI18nSender` sends the resources of a service in the `app`
mode, both through an `HttpClient` of `@leyyo/http`.

```bash
npm install @leyyo/i18n-http @leyyo/i18n-client @leyyo/i18n @leyyo/http @leyyo/core
```

```ts
import { HttpClient } from '@leyyo/http';
import { i18nHttpAuth } from '@leyyo/i18n';
import { httpI18nReader, httpI18nSender } from '@leyyo/i18n-http';

// A JWT is made for every request by the client's tokenProvider (Authorization: Bearer ...).
new HttpClient({
  name: 'texts',
  baseUrl: config.i18nServerUrl,
  tokenProvider: () => makeJwt(),
}).attach();

i18nClient.configure({
  mode: 'app',
  reader: httpI18nReader('texts'),
  // Or an API key, in Api-Key, read for every request.
  sender: httpI18nSender('texts', { headers: i18nHttpAuth.apiKey(() => secrets.textKey) }),
});
```

- `headers` makes the headers of every request (an API key, a signature; `i18nHttpAuth` of
  `@leyyo/i18n` has the ready-made ones); `Authorization` and the
  correlation header are written only by the `HttpClient`, `Content-Type`, `Content-Length` and
  `Host` only by the channel, so they are refused there.
- An answer of the text server that is not a record of texts (`null`, a string, a list; languages
  without `publishable`) fails with `HttpClientBodyError` of `@leyyo/http` (502), never a native
  error later in the client (i18n-t82).
