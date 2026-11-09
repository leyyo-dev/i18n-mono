import type { TextNotifier } from '@leyyo/i18n';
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
