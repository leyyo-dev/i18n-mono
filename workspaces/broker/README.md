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
🟩 stable

🟦 typescript

🟥 x-be-component
🟥 x-mr-child

Stability: stable — follows semantic versioning from 1.0.

# @leyyo/i18n-broker

Texts over a broker of `@leyyo/broker` (Kafka, RabbitMQ, NATS, ...): the side of a text server
(its change notices, one topic per catalog, entity and bundle, and the resources services send)
and the sender of a service in the `app` mode. A service hears the changes through the hub of
`@leyyo/core` (`textHub` of `@leyyo/i18n-client`), not here.

```bash
npm install @leyyo/i18n-broker @leyyo/i18n @leyyo/broker @leyyo/core
# a service: @leyyo/i18n-client
```

```ts
// The service: it sends its resources (the app mode); it hears changes through the hub.
import { brokerTextSender } from '@leyyo/i18n-broker';
textClient.configure({ mode: 'app', reader, sender: brokerTextSender('main') });
hub.useTopics(brokerHubTopics('main')); // @leyyo/core and @leyyo/broker, once in the application
await textHub.listenBundles(['company.orders.web-ui'], (bundle, catalogs) => { ... });

// A text server (an external one).
import { brokerTextNotifier, serveTextPuts } from '@leyyo/i18n-broker/server';
server.notify(brokerTextNotifier('main'));
await serveTextPuts('main', store);
```

| Topic                             | Key          | Data                              |
| --------------------------------- | ------------ | --------------------------------- |
| `{catalog}.i18n-catalog-changed`  | catalog name | `{ catalogs }`                    |
| `{entity}.i18n-resources-changed` | entity       | `{ entity, values }`, 100 at most |
| `{bundle}.i18n-bundle-changed`    | bundle name  | `{ bundle, catalogs }`            |
| `leyyo.i18n.put-resource`         | entity       | the resource a service sends      |

- A name becomes topic segments: `#` a dot, PascalCase kebab-case
  (`company.project.Task#properties` → `company.project.task.properties.i18n-catalog-changed`).
- A service needs these topics from the hub (`textHub` of `@leyyo/i18n-client`): every pod hears
  every change, a topic needed by several is one subscription of the hub's consumer.
- `serveTextPuts` on an optional broker (`.optional()`) that is down does not fail the start: it
  logs once and serves the puts once the broker is back (it looks again every second, on
  `backgroundWork` of `@leyyo/core`; the stop of the application does not wait for that look). On
  a required broker it fails with `BrokerUnavailableError`.
