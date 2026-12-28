import type { I18nNotifier } from '@leyyo/i18n';
import type { I18nReader } from '../channels.ts';
import { i18nClient } from '../i18n-client.ts';

/**
 * A notifier of the text server that applies every change to `i18nClient` of this process, with
 * no broker or webhook between them (the leyyo `prv.6.10` rule):
 * `i18nServer.notify(clientI18nNotifier())`.
 */
export function clientI18nNotifier(): I18nNotifier {
  return {
    name: 'client',
    catalogsChanged: (change) => i18nClient.applyCatalogs({ catalogs: change.catalogs }),
    resourcesChanged: (change) => i18nClient.applyResources(change),
    bundleChanged: (change) => i18nClient.applyBundle(change),
  };
}

/**
 * A reader of the text server for tests: Turkish and English published, English the default, no
 * aliases, and nothing found, except what `overrides` answers.
 */
export function i18nReaderOf(overrides: Partial<I18nReader> = {}): I18nReader {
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
