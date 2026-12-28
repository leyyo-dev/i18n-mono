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
🟩 stable

🟦 typescript

🟥 x-be-component
🟥 x-mr-child

Stability: stable — follows semantic versioning from 1.0.

# @leyyo/i18n-webhook

Text changes of a Leyyo text server over webhooks of `@leyyo/webhook`: `webhookI18nNotifier`
(`@leyyo/i18n-webhook/notifier`) tells a service what changed, by name; `i18nWebhookApi` opens its
route (`I18nChangeApi` of `@leyyo/i18n`, `POST /leyyo/i18n/changes`), checks the signature and
clears those texts, so they are read again from the server.

```bash
npm install @leyyo/i18n-webhook @leyyo/i18n @leyyo/core
# a service: @leyyo/i18n-client @leyyo/server @leyyo/webhook-receiver @leyyo/webhook-signature
# the text server: @leyyo/webhook and its store
```

```ts
// The text server: the service's endpoint is registered in @leyyo/webhook once; its secret goes
// to the service.
import { webhookEndpoints } from '@leyyo/webhook';
const { secret } = await webhookEndpoints.create({
  owner: 'orders',
  url: 'https://orders.example.com/leyyo/i18n/changes',
  types: ['i18n.*'],
});

// Then one notifier per service, with what it wants.
import { webhookI18nNotifier } from '@leyyo/i18n-webhook/notifier';
server.notify(webhookI18nNotifier({ owner: 'orders', bundles: ['company.orders.web-ui'] }));

// The service: POST /leyyo/i18n/changes under its context path.
import { i18nWebhookApi } from '@leyyo/i18n-webhook';
const I18nWebhook = i18nWebhookApi({
  secrets: () => [config.get(TextsConfig).webhookSecret], // required: the endpoint's secret
  onChange: (notice) => log.info('texts changed', { kind: notice.kind }),
});
```

- A notice names what changed and carries no texts:

  | Type                     | `data`                       | The service clears                |
  | ------------------------ | ---------------------------- | --------------------------------- |
  | `i18n.catalogs-changed`  | `{ catalogs: string[] }`     | the catalogs                      |
  | `i18n.resources-changed` | `{ entity, keys: string[] }` | the resources (`server` mode)     |
  | `i18n.bundle-changed`    | `{ bundle }`                 | the list of the bundle's catalogs |

  `I18N_CHANGE_TYPES` holds the types. `@leyyo/webhook` keeps no order and tries a message again
  until the service answers, so a notice may come late or twice; it clears again and never brings
  back older texts (i18n-t139). The texts are read again from the server when they are next used
  (`i18nClient.forget` of `@leyyo/i18n-client`).

- A catalog wanted alone and through a bundle is named once; resource keys go at most 1,000 per
  message.
- The webhook fails closed: it does not open without `secrets` (`leyyo.i18n.webhook.no-secrets`),
  and a call without a valid signature is answered with 401 before its body is read
  (`@VerifyWebhook` of `@leyyo/webhook-receiver`). A notice whose data breaks the model is answered
  with 422; one of a type it does not know is taken (204) and ignored. A notice repeated with its
  `webhook-id` runs again (i18n-t137): it only clears caches, so the webhook keeps no ids and needs
  no store of them, nor `WEBHOOK_RECEIVER_MEMORY_REASON` outside `development` and `test`. The webhook is opened once per process; a second `i18nWebhookApi` throws
  `leyyo.i18n.webhook.opened-twice` instead of replacing the secrets of the first (i18n-t134).
- `endpointId` and a public key (`whpk_`) check `v2a` signatures; `ids` names a store of
  handled ids of `webhookReceivers`, so a repeated notice runs once (none by default; `ids: 'main'`
  makes a memory `main`, which outside `development` and `test` needs a reason or
  `WebhookReceiverRecords` of `@leyyo/webhook-receiver-records`, see `@leyyo/webhook-receiver`).
- A webhook reaches one pod. It clears the shared cache (`@leyyo/i18n-cache`) and the local cache
  of that pod; the other pods keep the old texts in their local cache until it expires (10 minutes
  for a found text, 5 for a missing one). To clear them at once, relay the change on the topics the
  pods hear through `i18nHub`, with the texts read again:

  ```ts
  import { brokerI18nNotifier } from '@leyyo/i18n-broker/server';
  const relay = brokerI18nNotifier('main');
  i18nWebhookApi({
    secrets: () => [config.get(TextsConfig).webhookSecret],
    onChange: async (notice) => {
      if (notice.kind === 'catalogs') {
        await relay.catalogsChanged({ catalogs: await i18nClient.catalogValues(notice.catalogs) });
      }
    },
  });
  ```

  Or let the text server publish on a broker (`@leyyo/i18n-broker`) in the first place.
