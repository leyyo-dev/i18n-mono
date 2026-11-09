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

# @leyyo/i18n-mono

The text server of the Leyyo platform: text catalogs and resources, their contract and the remote text source of services

Workspaces (all share one version):

- `workspaces/base`: `@leyyo/i18n`, the models (catalog, bundle, resource, variation), their
  checks, the resolution and the HTTP contracts (`x-be-component`).
- `workspaces/server`: `@leyyo/i18n-server`, what an application mounts to be a text server: the
  stores and the routes (`x-be-component`).

The design and its decisions are in `docs/design.md`.

## Commands

- `npm run check`: types, lint, format, unused code (knip) and tests; it must pass before a commit.
- `npm run fix`: formats and fixes what lint can.
- `leyyo commit "<message>"`, `leyyo publish`: the global leyyo CLI (`npm i -g @leyyo/cli-runner`).
- `leyyo generate <kind> <Name>` (`leyyo g`): new files of the leyyo kinds; `leyyo generate help`.
