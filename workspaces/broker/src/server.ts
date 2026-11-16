import './guard.ts';
import { BaseError, logger } from '@leyyo/core';
import type { BrokerBase, Subscription } from '@leyyo/broker';
import { InvalidTextError, textTopics, type TextNotifier, type TextResourcePut } from '@leyyo/i18n';
import { BrokerRef } from './ref.ts';

const log = logger.named('leyyo.i18n.TextBrokerServer');

/** Resources per message. */
const CHUNK = 100;

/** Publishes the changes of a text server, each on the topic of its catalog, entity or bundle. */
class BrokerTextNotifier implements TextNotifier {
  readonly name: string;
  private readonly _ref: BrokerRef;

  constructor(ref: BrokerBase | string) {
    this._ref = new BrokerRef(ref);
    this.name = `broker:${typeof ref === 'string' ? ref : ref.name}`;
  }

  async catalogsChanged(change: Parameters<TextNotifier['catalogsChanged']>[0]): Promise<void> {
    for (const [name, doc] of Object.entries(change.catalogs)) {
      await this._ref.get().publish(textTopics.catalog(name), {
        key: name,
        data: { catalogs: { [name]: doc } },
      });
    }
  }

  async resourcesChanged(change: Parameters<TextNotifier['resourcesChanged']>[0]): Promise<void> {
    const entries = Object.entries(change.values);
    const inputs = [];
    for (let start = 0; start < entries.length; start += CHUNK) {
      inputs.push({
        key: change.entity,
        data: {
          entity: change.entity,
          values: Object.fromEntries(entries.slice(start, start + CHUNK)),
        },
      });
    }
    await this._ref.get().publishMany(textTopics.resource(change.entity), inputs);
  }

  async bundleChanged(change: Parameters<TextNotifier['bundleChanged']>[0]): Promise<void> {
    await this._ref.get().publish(textTopics.bundle(change.bundle), {
      key: change.bundle,
      data: { bundle: change.bundle, catalogs: change.catalogs },
    });
  }
}

/**
 * A notifier of the text server over a broker of `@leyyo/broker`:
 * `server.notify(brokerTextNotifier('main'))` on a text server (an external one, or the reference of
 * leyyo/playbook-mono). A catalog goes on its own topic, resources at
 * most 100 per message.
 */
export function brokerTextNotifier(ref: BrokerBase | string = 'main'): TextNotifier {
  return new BrokerTextNotifier(ref);
}

/** What `serveTextPuts` writes the resources to: the store of a text server. */
export interface TextPutTarget {
  putResource(value: unknown, by?: string): Promise<unknown>;
}

/**
 * Takes the resources services send over the broker (`i18n.put-resource`) and writes them, checked,
 * with the target: `await serveTextPuts('main', store)`. A resource that breaks the model is
 * logged and dropped, never tried again.
 */
export function serveTextPuts(
  ref: BrokerBase | string,
  target: TextPutTarget,
): Promise<Subscription> {
  return new BrokerRef(ref).get().subscribe<TextResourcePut>({
    topics: textTopics.putResource,
    purpose: 'i18n-put-resource',
    handler: async (message) => {
      try {
        await target.putResource(message.data, 'broker');
      } catch (e) {
        if (!(e instanceof InvalidTextError)) {
          throw e;
        }
        // The body may be anything a publisher sent (null, a list): never read it as a resource.
        const data: unknown = message.data;
        const entity =
          typeof data === 'object' && data !== null && !Array.isArray(data)
            ? (data as { readonly entity?: unknown }).entity
            : undefined;
        log.warn('a sent text resource breaks the model; dropped', BaseError.cast(e), {
          entity: typeof entity === 'string' ? entity : undefined,
        });
      }
    },
  });
}
