import type { TextNotifier } from '@leyyo/i18n';
import type { TextReader } from '../channels.ts';
import { textClient } from '../text-client.ts';

/**
 * A notifier of the text server that applies every change to `textClient` of this process, with
 * no broker or webhook between them (the leyyo `prv.6.10` rule):
 * `textServer.notify(clientTextNotifier())`.
 */
export function clientTextNotifier(): TextNotifier {
  return {
    name: 'client',
    catalogsChanged: (change) => textClient.applyCatalogs({ catalogs: change.catalogs }),
    resourcesChanged: (change) => textClient.applyResources(change),
    bundleChanged: (change) => textClient.applyBundle(change),
  };
}

/**
 * A reader of the text server for tests: Turkish and English published, English the default, no
 * aliases, and nothing found, except what `overrides` answers.
 */
export function textReaderOf(overrides: Partial<TextReader> = {}): TextReader {
  return {
    languages: () => Promise.resolve({ publishable: ['tr', 'en'], default: 'en', aliases: {} }),
    bundles: () => Promise.resolve({}),
    catalogs: () => Promise.resolve({}),
    catalogTexts: () => Promise.resolve({}),
    resources: () => Promise.resolve({}),
    resourceTexts: () => Promise.resolve({}),
    ...overrides,
  };
}
