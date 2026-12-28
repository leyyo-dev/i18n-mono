import './leyyo/guard.ts';
import {
  backgroundWork,
  BaseError,
  connections,
  logger,
  systemInfo,
  type MessagingTarget,
  type StopWork,
} from '@leyyo/core';
import {
  BrokerUnavailableError,
  type BrokerBase,
  type DeliverOptions,
  type DeliveryOutcome,
  type SubscribeOptions,
  type Subscription,
  type WireMessage,
} from '@leyyo/broker';
import { InvalidTextError, textTopics, type TextNotifier, type TextResourcePut } from '@leyyo/i18n';
import { BrokerRef } from './ref.ts';
import { FQN } from './leyyo/namespace.ts';

const log = logger.named(FQN.of('TextBrokerServer'));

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
  private _cancelWait: StopWork | undefined;
  private _trying: Promise<void> | undefined;
  private _isStopped = false;

  constructor(broker: BrokerBase, options: SubscribeOptions<TextResourcePut>) {
    this._broker = broker;
    this._options = options;
    this._schedule();
  }

  /** The topics of the consumer: of the one it started, else the one it waits to start. */
  get topics(): readonly string[] {
    return this._subscription?.topics ?? [textTopics.putResource];
  }

  /**
   * Hands pushed messages to the consumer once it runs; until then every message is given back,
   * as by a stopped consumer, to be delivered again later.
   */
  async deliver(
    topic: MessagingTarget,
    messages: readonly WireMessage[],
    options?: DeliverOptions,
  ): Promise<DeliveryOutcome[]> {
    const subscription = this._subscription;
    if (subscription !== undefined) {
      return subscription.deliver(topic, messages, options);
    }
    return messages.map(() => ({
      isAcked: false,
      error: new BrokerUnavailableError({
        connection: this._broker.name,
        driver: this._broker.tech,
        op: 'stop',
      }),
    }));
  }

  async stop(): Promise<void> {
    this._isStopped = true;
    this._cancelWait?.();
    this._cancelWait = undefined;
    await this._trying;
    const subscription = this._subscription;
    this._subscription = undefined;
    await subscription?.stop();
  }

  /**
   * Looks again after the wait, planned on `backgroundWork` (unref'd on Node.js, due at the next
   * tick on an isolate). Not deferred work: a look whether the broker is back has nothing to finish
   * at a stop, and `stop` waits for a running one itself.
   */
  private _schedule(): void {
    this._cancelWait = backgroundWork.retryLater(
      'leyyo.i18n.TextBrokerServer.wait',
      WAIT_MS,
      () => {
        this._cancelWait = undefined;
        this._trying = this._try().finally(() => {
          this._trying = undefined;
        });
        return this._trying;
      },
    );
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
      this._subscription = await this._broker.$leyyo.subscribe(this._options);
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
 * `server.notify(brokerTextNotifier('main'))` on the text server, an external service. A catalog
 * goes on its own topic, resources at most 100 per message.
 */
export function brokerTextNotifier(ref: BrokerBase | string = 'main'): TextNotifier {
  return new BrokerTextNotifier(ref);
}

/** What `serveTextPuts` writes the resources to: the store of a text server. */
export interface TextPutTarget {
  putResource(value: unknown, by?: string): Promise<unknown>;
}

/**
 * Takes the resources services send over the broker (`leyyo.i18n.put-resource`) and writes them, checked,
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
    return await broker.$leyyo.subscribe(options);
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
