import { BaseError, logger } from '@leyyo/core';
import type { BrokerBase, BrokerMessage, Subscription } from '@leyyo/broker';
import {
  BUNDLE_EVENT,
  CATALOG_EVENT,
  RESOURCES_EVENT,
  textTopics,
  type TextBundleChange,
  type TextCatalogsChange,
  type TextDoc,
  type TextResourcePut,
  type TextResourcesChange,
} from '@leyyo/i18n';
import { textClient, type TextSender } from '@leyyo/i18n-client';
import { BrokerRef } from './ref.ts';

const log = logger.named('leyyo.i18n.TextBroker');

/** The purpose of the consumer of a service: `<service>.i18n-texts.<instance>`. */
const PURPOSE = 'i18n-texts';

/** Called when listened catalogs of a bundle change: the bundle and those catalogs. */
export type BundleListener = (
  bundle: string,
  catalogs: Readonly<Record<string, TextDoc>>,
) => Promise<void> | void;
/** Called when listened catalogs change. */
export type CatalogListener = (catalogs: Readonly<Record<string, TextDoc>>) => Promise<void> | void;
/** Called when resources of a listened entity change. */
export type ResourceListener = (
  entity: string,
  values: Readonly<Record<string, TextDoc>>,
) => Promise<void> | void;

/** A listening; `stop()` ends it, the subscription stops with the last listening of a topic. */
export interface TextListening {
  stop(): Promise<void>;
}

/**
 * The changes of a text server over a broker, for a service: one topic per catalog, entity and
 * bundle (`textTopics`), so the service hears only what it listens to. Every change is applied to
 * `textClient` first (once, however many listen to it), then given to the listeners. A topic
 * listened to twice (a catalog alone and through a bundle) is one subscription: the second is
 * passive and keeps it while the first goes. Every pod hears every change (a broadcast group).
 */
export interface TextBroker {
  /**
   * Listens to the bundles: their changes and the changes of their catalogs. A bundle that gets
   * new catalogs listens to them from then on.
   */
  listenBundles(bundles: readonly string[], listener: BundleListener): Promise<TextListening>;
  /** Listens to the catalogs. */
  listenCatalogs(catalogs: readonly string[], listener: CatalogListener): Promise<TextListening>;
  /** Listens to the resources of the entities (the `server` mode). */
  listenResources(entities: readonly string[], listener: ResourceListener): Promise<TextListening>;
  /** Sends a resource the service owns to the text server (the `app` mode). */
  produceResource(resource: TextResourcePut): Promise<void>;
  /** Resolves when the subscription follows every listening (a bundle's new catalogs included). */
  whenSynced(): Promise<void>;
  /** Stops every listening. */
  stop(): Promise<void>;
}

/** One listening and the names it wants. */
interface Listening {
  readonly kind: 'bundle' | 'catalog' | 'resource';
  readonly names: ReadonlySet<string>;
  readonly listener: BundleListener | CatalogListener | ResourceListener;
}

class TextBrokerImpl implements TextBroker, TextSender {
  private readonly _ref: BrokerRef;
  private readonly _listenings = new Set<Listening>();
  /** The catalogs of each listened bundle. */
  private readonly _bundles = new Map<string, readonly string[]>();
  private _subscription: Subscription | undefined;
  private _topics = '';
  private _sync: Promise<void> = Promise.resolve();

  constructor(ref: BrokerBase | string) {
    this._ref = new BrokerRef(ref);
  }

  async listenBundles(
    bundles: readonly string[],
    listener: BundleListener,
  ): Promise<TextListening> {
    for (const bundle of bundles) {
      if (!this._bundles.has(bundle)) {
        this._bundles.set(bundle, await textClient.bundleCatalogs(bundle));
      }
    }
    return this._add({ kind: 'bundle', names: new Set(bundles), listener });
  }

  listenCatalogs(catalogs: readonly string[], listener: CatalogListener): Promise<TextListening> {
    return this._add({ kind: 'catalog', names: new Set(catalogs), listener });
  }

  listenResources(entities: readonly string[], listener: ResourceListener): Promise<TextListening> {
    return this._add({ kind: 'resource', names: new Set(entities), listener });
  }

  async produceResource(resource: TextResourcePut): Promise<void> {
    await this._ref.get().publish(textTopics.putResource, { key: resource.entity, data: resource });
  }

  send(resource: TextResourcePut): Promise<void> {
    return this.produceResource(resource);
  }

  whenSynced(): Promise<void> {
    return this._sync;
  }

  async stop(): Promise<void> {
    this._listenings.clear();
    await this._resync();
  }

  private async _add(listening: Listening): Promise<TextListening> {
    this._listenings.add(listening);
    await this._resync();
    return {
      stop: async () => {
        this._listenings.delete(listening);
        await this._resync();
      },
    };
  }

  /** The topics every listening wants, each once. */
  private _wanted(): string[] {
    const topics = new Set<string>();
    for (const l of this._listenings) {
      for (const name of l.names) {
        if (l.kind === 'catalog') {
          topics.add(textTopics.catalog(name));
        } else if (l.kind === 'resource') {
          topics.add(textTopics.resource(name));
        } else {
          topics.add(textTopics.bundle(name));
          for (const catalog of this._bundles.get(name) ?? []) {
            topics.add(textTopics.catalog(catalog));
          }
        }
      }
    }
    return [...topics].sort();
  }

  /**
   * Subscribes to the topics wanted now, one consumer for them all; one change at a time. The
   * group keeps its place, so nothing is lost between the old consumer and the new one.
   */
  private _resync(): Promise<void> {
    this._sync = this._sync
      .catch(() => undefined)
      .then(async () => {
        const topics = this._wanted();
        const joined = topics.join(' ');
        if (joined === this._topics) {
          return;
        }
        await this._subscription?.stop();
        this._subscription = undefined;
        this._topics = joined;
        if (topics.length > 0) {
          this._subscription = await this._ref.get().subscribe<unknown>({
            topics,
            purpose: PURPOSE,
            isBroadcast: true,
            handler: (message) => this._handle(message),
          });
        }
      });
    return this._sync;
  }

  private async _handle(message: BrokerMessage): Promise<void> {
    if (message.topic.endsWith(`.${CATALOG_EVENT}`)) {
      await this._catalogs(message.data as TextCatalogsChange);
    } else if (message.topic.endsWith(`.${RESOURCES_EVENT}`)) {
      await this._resources(message.data as TextResourcesChange);
    } else if (message.topic.endsWith(`.${BUNDLE_EVENT}`)) {
      await this._bundle(message.data as TextBundleChange);
    }
  }

  private async _catalogs(change: TextCatalogsChange): Promise<void> {
    // Two names may meet on one topic: keep only the catalogs someone listens to.
    const wanted = new Set<string>();
    for (const l of this._listenings) {
      if (l.kind === 'catalog') {
        l.names.forEach((n) => wanted.add(n));
      } else if (l.kind === 'bundle') {
        l.names.forEach((b) => {
          (this._bundles.get(b) ?? []).forEach((c) => wanted.add(c));
        });
      }
    }
    const catalogs = Object.fromEntries(
      Object.entries(change.catalogs).filter(([name]) => wanted.has(name)),
    );
    if (Object.keys(catalogs).length === 0) {
      return;
    }
    await textClient.applyCatalogs({ catalogs });
    for (const l of this._listenings) {
      if (l.kind === 'catalog') {
        const own = this._pick(catalogs, l.names);
        if (own !== undefined) {
          await this._call(() => (l.listener as CatalogListener)(own));
        }
      } else if (l.kind === 'bundle') {
        for (const bundle of l.names) {
          const own = this._pick(catalogs, new Set(this._bundles.get(bundle) ?? []));
          if (own !== undefined) {
            await this._call(() => (l.listener as BundleListener)(bundle, own));
          }
        }
      }
    }
  }

  private async _resources(change: TextResourcesChange): Promise<void> {
    const listenings = [...this._listenings].filter(
      (l) => l.kind === 'resource' && l.names.has(change.entity),
    );
    if (listenings.length === 0) {
      return;
    }
    await textClient.applyResources(change);
    for (const l of listenings) {
      await this._call(() => (l.listener as ResourceListener)(change.entity, change.values));
    }
  }

  private async _bundle(change: TextBundleChange): Promise<void> {
    const before = this._bundles.get(change.bundle);
    if (before === undefined) {
      return;
    }
    await textClient.applyBundle(change);
    this._bundles.set(change.bundle, change.catalogs);
    // Never awaited here: the consumer that runs this handler stops in it, after the handler.
    this._resync().catch((e: unknown) => {
      log.error('the text topics could not be subscribed again', BaseError.cast(e), {
        bundle: change.bundle,
      });
    });
    const added = change.catalogs.filter((c) => !before.includes(c));
    if (added.length === 0) {
      return;
    }
    const docs = await textClient.catalogValues(added, {});
    for (const l of this._listenings) {
      if (l.kind === 'bundle' && l.names.has(change.bundle)) {
        await this._call(() => (l.listener as BundleListener)(change.bundle, docs));
      }
    }
  }

  /** The catalogs among `names`; `undefined` when none. */
  private _pick(
    catalogs: Readonly<Record<string, TextDoc>>,
    names: ReadonlySet<string>,
  ): Record<string, TextDoc> | undefined {
    const own = Object.fromEntries(Object.entries(catalogs).filter(([n]) => names.has(n)));
    return Object.keys(own).length === 0 ? undefined : own;
  }

  /** Runs a listener; one that fails is logged, so the others and the message go on. */
  private async _call(run: () => Promise<void> | void): Promise<void> {
    try {
      await run();
    } catch (e) {
      log.error('a text listener failed', BaseError.cast(e));
    }
  }
}

/**
 * The text changes of a service over a broker of `@leyyo/broker`, given as itself or by the name
 * it was attached under: `const channel = textBrokerOf('main'); await channel.listenBundles(...)`.
 */
export function textBrokerOf(ref: BrokerBase | string = 'main'): TextBroker {
  return new TextBrokerImpl(ref);
}

/**
 * The sender of the text client over a broker (the `app` mode): the `i18n.put-resource` command,
 * which the text server takes with `serveTextPuts` of `@leyyo/i18n-broker/server`.
 */
export function brokerTextSender(ref: BrokerBase | string = 'main'): TextSender {
  return new TextBrokerImpl(ref);
}
