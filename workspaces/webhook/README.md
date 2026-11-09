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

                           ░██       ░██                           ░██
                           ░██       ░██                           ░██
░██    ░██    ░██ ░███████ ░████████ ░████████  ░███████  ░███████ ░██    ░██
░██    ░██    ░██░██    ░██░██    ░██░██    ░██░██    ░██░██    ░██░██   ░██
 ░██  ░████  ░██ ░█████████░██    ░██░██    ░██░██    ░██░██    ░██░███████
  ░██░██ ░██░██  ░██       ░███   ░██░██    ░██░██    ░██░██    ░██░██   ░██
   ░███   ░███    ░███████ ░██░█████ ░██    ░██ ░███████  ░███████ ░██    ░██
```
<!-- banner:end -->
<!-- prettier-ignore-end -->

🟩 leyyo
🟩 i18n
🟩 texts
🟩 webhook

🟦 typescript

🟥 x-be-component
🟥 x-mr-child

# @leyyo/i18n-webhook

Text changes of a Leyyo text server over webhooks: `textWebhookApi` opens the routes of a service
(`TextChangeApi` of `@leyyo/i18n`), `webhookTextNotifier` (`@leyyo/i18n-webhook/notifier`) calls
them from the text server.

```bash
npm install @leyyo/i18n-webhook @leyyo/i18n @leyyo/core
# a service: @leyyo/i18n-client @leyyo/server; the text server: @leyyo/http @leyyo/i18n-http
```

```ts
// The service: POST /leyyo/catalogs, /leyyo/resources, /leyyo/bundles under its context path.
import { textWebhookApi } from '@leyyo/i18n-webhook';
textWebhookApi({
  onCatalogs: (change) =>
    log.info('texts changed', { names: Object.keys(change.catalogs).join(', ') }),
});

// The text server: one notifier per service, with what it wants.
import { webhookTextNotifier } from '@leyyo/i18n-webhook/notifier';
textServer.notify(
  webhookTextNotifier({
    client: 'orders',
    bundles: ['company.orders.web-ui'],
    headers: textHttpAuth.apiKey(key),
  }),
);
```

- Every change is applied to `textClient` first, then given to the handlers.
- A catalog wanted alone and through a bundle is sent once; resources go at most 100 per call.
- A webhook reaches one pod: with several pods, give the client a shared cache
  (`@leyyo/i18n-cache`) or use a broker (`@leyyo/i18n-broker`).
- The security of the routes is the application's; the notifier sends `headers` and the client's
  token.
