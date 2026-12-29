<!-- prettier-ignore-start -->
<!-- banner:start -->
```text
░██  ░██  ░██████
   ░████ ░██   ░██
░██  ░██ ░██   ░██░████████        ░█████████████  ░███████ ░████████  ░███████
░██  ░██  ░██████ ░██    ░██░██████░██   ░██   ░██░██    ░██░██    ░██░██    ░██
░██  ░██ ░██   ░██░██    ░██       ░██   ░██   ░██░██    ░██░██    ░██░██    ░██
░██  ░██ ░██   ░██░██    ░██       ░██   ░██   ░██░██    ░██░██    ░██░██    ░██
░██░██████░██████ ░██    ░██       ░██   ░██   ░██ ░███████ ░██    ░██ ░███████
```
<!-- banner:end -->
<!-- prettier-ignore-end -->

_Localized text catalogs, resource bundles, and a contract for remote text sources._

🟩 leyyo
🟩 monorepo

🟦 typescript

🟥 x-monorepo

# @leyyo/i18n-mono

The text client of the Leyyo platform: the contract of a text server and how services read, cache and follow its texts

Workspaces (each versions on its own):

| Workspace                                                                      | Package                                                                    | What it is                                                                                                                                                                                                                                           |
| ------------------------------------------------------------------------------ | -------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [base](https://github.com/leyyo-dev/i18n-mono/tree/main/workspaces/base)       | [`@leyyo/i18n`](https://www.npmjs.com/package/@leyyo/i18n)                 | the produced texts (catalog, bundle, resource), their checks, the languages, the topics, the HTTP contracts and the request headers of the HTTP channels (`i18nHttpAuth`, shared by `@leyyo/i18n-http` and the webhook notifier) (`x-be-component`). |
| [testing](https://github.com/leyyo-dev/i18n-mono/tree/main/workspaces/testing) | [`@leyyo/i18n-testing`](https://www.npmjs.com/package/@leyyo/i18n-testing) | the shared guard test on Vitest, a dev dependency of tests only (`x-be-component`).                                                                                                                                                                  |
| [client](https://github.com/leyyo-dev/i18n-mono/tree/main/workspaces/client)   | [`@leyyo/i18n-client`](https://www.npmjs.com/package/@leyyo/i18n-client)   | the text client of a service: source modes, cache-aside, changes applied; no transport of its own (`x-be-component`).                                                                                                                                |
| [http](https://github.com/leyyo-dev/i18n-mono/tree/main/workspaces/http)       | [`@leyyo/i18n-http`](https://www.npmjs.com/package/@leyyo/i18n-http)       | the HTTP channel of the client: reading the server, sending resources (`x-be-component`).                                                                                                                                                            |
| [cache](https://github.com/leyyo-dev/i18n-mono/tree/main/workspaces/cache)     | [`@leyyo/i18n-cache`](https://www.npmjs.com/package/@leyyo/i18n-cache)     | the shared cache of the client over `@leyyo/cache` (`x-be-component`).                                                                                                                                                                               |
| [webhook](https://github.com/leyyo-dev/i18n-mono/tree/main/workspaces/webhook) | [`@leyyo/i18n-webhook`](https://www.npmjs.com/package/@leyyo/i18n-webhook) | changes over webhooks of `@leyyo/webhook`: the signed route of a service and the notifier of the server (`x-be-component`).                                                                                                                          |
| [broker](https://github.com/leyyo-dev/i18n-mono/tree/main/workspaces/broker)   | [`@leyyo/i18n-broker`](https://www.npmjs.com/package/@leyyo/i18n-broker)   | changes over a broker: topics per catalog, entity and bundle, the listeners of a service, the publisher of the server (`x-be-component`).                                                                                                            |
| [locale](https://github.com/leyyo-dev/i18n-mono/tree/main/workspaces/locale)   | [`@leyyo/i18n-locale`](https://www.npmjs.com/package/@leyyo/i18n-locale)   | regions, scripts and custom locales over the languages of leyyo/core: registration, the language policy of leyyo/core (which tags a service accepts and how `Accept-Language` is negotiated), the fallback chain of texts (`x-be-component`).        |

The design and its decisions are in `docs/design.md`. The text server itself is an external
service, built outside leyyo.

## Commands

- `npm run check`: types, lint, format, unused code (knip) and tests; it must pass before a commit.
- `npm run fix`: formats and fixes what lint can.
- `leyyo commit "<message>"`, `leyyo publish`: the global leyyo CLI (`npm i -g @leyyo/cli-runner`).
- `leyyo generate <kind> <Name>` (`leyyo g`): new files of the leyyo kinds; `leyyo generate help`.
