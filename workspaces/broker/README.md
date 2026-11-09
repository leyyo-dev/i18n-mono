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

░██                        ░██
░██                        ░██
░████████ ░██░████░███████ ░██    ░██░███████ ░██░████
░██    ░██░███   ░██    ░██░██   ░██░██    ░██░███
░██    ░██░██    ░██    ░██░███████ ░█████████░██
░███   ░██░██    ░██    ░██░██   ░██░██       ░██
░██░█████ ░██     ░███████ ░██    ░██░███████ ░██
```
<!-- banner:end -->
<!-- prettier-ignore-end -->

🟩 leyyo
🟩 i18n
🟩 texts
🟩 broker

🟦 typescript

🟥 x-be-component
🟥 x-mr-child

# @leyyo/i18n-broker

Text changes of a Leyyo text server over a broker of `@leyyo/broker` (Kafka, RabbitMQ, NATS, ...):
one topic per catalog, entity and bundle, so a service hears only what it listens to.

```bash
npm install @leyyo/i18n-broker @leyyo/i18n @leyyo/broker @leyyo/core
# a service: @leyyo/i18n-client
```

```ts
// The service.
import { brokerTextSender, textBrokerOf } from '@leyyo/i18n-broker';
const channel = textBrokerOf('main');
await channel.listenBundles(['company.orders.web-ui'], (bundle, catalogs) => { ... });
await channel.listenCatalogs(['company.global-ids'], (catalogs) => { ... });
await channel.listenResources(['company.orders.Product'], (entity, values) => { ... });
textClient.configure({ mode: 'app', reader, sender: brokerTextSender('main') });

// The text server.
import { brokerTextNotifier, serveTextPuts } from '@leyyo/i18n-broker/server';
textServer.notify(brokerTextNotifier('main'));
await serveTextPuts('main', textServer);
```

| Topic                             | Key          | Data                              |
| --------------------------------- | ------------ | --------------------------------- |
| `i18n.{catalog}.catalogs-changed` | catalog name | `{ catalogs }`                    |
| `i18n.{entity}.resources-changed` | entity       | `{ entity, values }`, 100 at most |
| `i18n.{bundle}.bundles-changed`   | bundle name  | `{ bundle, catalogs }`            |
| `i18n.put-resource`               | entity       | the resource a service sends      |

- A name becomes topic segments: `#` a dot, PascalCase kebab-case
  (`company.project.Task#properties` → `i18n.company.project.task.properties.catalogs-changed`).
- Every change is applied to `textClient` once, then given to each listener; a topic listened to
  twice is one subscription, kept until its last listening stops.
- Every pod hears every change (a broadcast group, `<service>.i18n-texts.<instance>`).
- A bundle that gets a catalog listens to it from then on and gives its texts to the listener.
