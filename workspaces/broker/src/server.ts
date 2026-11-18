import './guard.ts';
import { BaseError, connections, logger, systemInfo } from '@leyyo/core';
import {
  BrokerUnavailableError,
  type BrokerBase,
  type SubscribeOptions,
  type Subscription,
} from '@leyyo/broker';
import { InvalidTextError, textTopics, type TextNotifier, type TextResourcePut } from '@leyyo/i18n';
import { BrokerRef } from './ref.ts';

const log = logger.named('leyyo.i18n.TextBrokerServer');

/** Resources per message. */
const CHUNK = 100;

/** The purpose of the consumer of the puts. */
const PURPOSE = 'i18n-put-resource';

/** The wait between two looks whether an optional broker that was down is back. */
const WAIT_MS = 1000;

/**
 * The puts of an optional broker that was down when they were served: subscribes once the broker
 * is back, as the broker's own listeners do. Down again meanwhile, it waits again; any other
 * failure is logged and ends the wait.
 */
class WaitingPuts implements Subscription {
  readonly group: string = `${systemInfo.serviceName ?? 'service'}.${PURPOSE}`;
  private readonly _broker: BrokerBase;
  private readonly _options: SubscribeOptions<TextResourcePut>;
  private _subscription: Subscription | undefined;
  private _timer: NodeJS.Timeout | undefined;
  private _trying: Promise<void> | undefined;
  private _isStopped = false;

  constructor(broker: BrokerBase, options: SubscribeOptions<TextResourcePut>) {
    this._broker = broker;
    this._options = options;
    this._schedule();
  }

  async stop(): Promise<void> {
    this._isStopped = true;
    clearTimeout(this._timer);
    this._timer = undefined;
    await this._trying;
    const subscription = this._subscription;
    this._subscription = undefined;
    await subscription?.stop();
  }

  /** Looks again after the wait. */
  private _schedule(): void {
    this._timer = setTimeout(() => {
      this._timer = undefined;
      this._trying = this._try().finally(() => {
        this._trying = undefined;
      });
    }, WAIT_MS);
    this._timer.unref();
  }

  /** Subscribes when the broker is up; waits again while it is down. */
  private async _try(): Promise<void> {
    if (this._isStopped) {
      return;
    }
    const connection = connections.find('broker', this._broker.name);
    if (!this._broker.isConnected || connection?.isUp === false) {
      this._schedule();
      return;
    }
    try {
      this._subscription = await this._broker.subscribe(this._options);
      log.info('the text puts are served now that the broker is back', {
        broker: this._broker.name,
      });
    } catch (e) {
      if (e instanceof BrokerUnavailableError) {
        this._schedule();
        return;
      }
      log.error('the text puts could not subscribe; they are not served', BaseError.cast(e), {
        broker: this._broker.name,
      });
    }
  }
}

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
 * logged and dropped, never tried again. On an optional broker (`.optional()`) that is down, it
 * does not fail: it logs once and serves the puts once the broker is back.
 * @throws {BrokerUnavailableError} When a required broker is down.
 */
export async function serveTextPuts(
  ref: BrokerBase | string,
  target: TextPutTarget,
): Promise<Subscription> {
  const broker = new BrokerRef(ref).get();
  const options: SubscribeOptions<TextResourcePut> = {
    topics: textTopics.putResource,
    purpose: PURPOSE,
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
  };
  try {
    return await broker.subscribe(options);
  } catch (e) {
    if (!(e instanceof BrokerUnavailableError) || !connections.isOptional('broker', broker.name)) {
      throw e;
    }
    log.warn('the broker is down; the text puts are served once it is back', e, {
      broker: broker.name,
    });
    return new WaitingPuts(broker, options);
  }
}
