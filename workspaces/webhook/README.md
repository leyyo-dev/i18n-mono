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
# a service: @leyyo/i18n-client @leyyo/server; the text server: @leyyo/http
```

```ts
// The service: POST /leyyo/i18n/changes/catalogs, /leyyo/i18n/changes/resources, /leyyo/i18n/changes/bundles under its context path.
import { textWebhookApi, textWebhookAuth } from '@leyyo/i18n-webhook';
textWebhookApi({
  auth: textWebhookAuth.apiKey(key), // required: the key the notifier sends
  onCatalogs: (change) =>
    log.info('texts changed', { names: Object.keys(change.catalogs).join(', ') }),
});

// The text server: one notifier per service, with what it wants.
import { textHttpAuth } from '@leyyo/i18n';
import { webhookTextNotifier } from '@leyyo/i18n-webhook/notifier';
server.notify(
  webhookTextNotifier({
    client: 'orders',
    bundles: ['company.orders.web-ui'],
    headers: textHttpAuth.apiKey(key),
  }),
);
```

- Every change is applied to `textClient` first, then given to the handlers.
- A catalog wanted alone and through a bundle is sent once; resources go at most 100 per call.
- A webhook reaches one pod. It clears the shared cache (`@leyyo/i18n-cache`) and the local cache
  of that pod; the other pods keep the old texts in their local cache until it expires (10 minutes
  for a found text, 5 for a missing one), with or without a shared cache. To clear them at once,
  relay the change on the topics the pods hear through `textHub` (they apply it to their own
  `textClient`), or let the text server publish on a broker (`@leyyo/i18n-broker`) in the first
  place:

  ```ts
  import { brokerTextNotifier } from '@leyyo/i18n-broker/server';
  const relay = brokerTextNotifier('main');
  textWebhookApi({
    auth: textWebhookAuth.apiKey(key),
    onCatalogs: (change) => relay.catalogsChanged(change),
    onResources: (change) => relay.resourcesChanged(change),
    onBundle: (change) => relay.bundleChanged(change),
  });
  ```

  Only the pods whose `textHub` listens to those catalogs, entities or bundles (a live source,
  `listenBundles`, `listenResources`) clear at once; the others wait for the expiry.

- The webhook fails closed: it does not open without `auth`, and a call `auth` does not take is
  answered with 401. The key is checked before the body is read as input (a check of the `request`
  stage), so a caller without it never gets a 422 that shows the shape of a change. The webhook is
  opened once per process; a second `textWebhookApi` throws `leyyo.i18n.webhook.opened-twice`
  instead of replacing the `auth` of the first.
  `textWebhookAuth.apiKey(key, header?)` checks the `Api-Key` header (the one
  `textHttpAuth.apiKey(key)` of the notifier sends) in constant time; any other check is a function
  of the request headers (names in lower case): `auth: (headers) => ...`.
- A change is checked (`textCheck` of `@leyyo/i18n`) before it is applied; a malformed one is
  answered with 422.
