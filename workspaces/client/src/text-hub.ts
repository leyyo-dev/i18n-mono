import { BaseError, hub, logger } from '@leyyo/core';
import {
  BUNDLE_EVENT,
  CATALOG_EVENT,
  InvalidTextError,
  RESOURCES_EVENT,
  textCheck,
  textTopics,
  type TextBundleChange,
  type TextCatalogsChange,
  type TextDoc,
  type TextResourcesChange,
} from '@leyyo/i18n';
import { textClient, useLiveListener } from './text-client.ts';

const log = logger.named('leyyo.i18n.TextHub');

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
 * The text changes of a text server for a service, through the hub of `@leyyo/core`: one topic per
 * catalog, entity and bundle (`textTopics`, the leyyo rule `nam.3.6`), needed with
 * `hub.need('i18n', ...)` in the `broadcast` mode, so every pod hears every change; the
 * application gives the hub where topics are heard (`hub.useTopics(brokerHubTopics(broker))`).
 * Every change is applied to `textClient` first (once, however many listen to it), then given to
 * the listeners. A topic listened to twice (a catalog alone and through a bundle) is one need: the
 * second is passive and keeps it while the first goes. It is the channel of `EntityTextListener`
 * of `@leyyo/entity` as it is (`listenResources`).
 */
export interface TextHub {
  /**
   * Listens to the bundles: their changes and the changes of their catalogs. A bundle that gets
   * new catalogs listens to them from then on.
   */
  listenBundles(bundles: readonly string[], listener: BundleListener): Promise<TextListening>;
  /** Listens to the catalogs. */
  listenCatalogs(catalogs: readonly string[], listener: CatalogListener): Promise<TextListening>;
  /** Listens to the resources of the entities (the `server` mode). */
  listenResources(entities: readonly string[], listener: ResourceListener): Promise<TextListening>;
  /** Resolves when the hub follows every listening (a bundle's new catalogs included). */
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

class TextHubImpl implements TextHub {
  private readonly _listenings = new Set<Listening>();
  /** The catalogs of each listened bundle. */
  private readonly _bundles = new Map<string, readonly string[]>();
  /** The needs of the hub, by topic. */
  private readonly _needs = new Map<string, () => void>();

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

  whenSynced(): Promise<void> {
    return hub.whenSynced();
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

  /** Needs the topics wanted now from the hub and drops the others. */
  private _resync(): Promise<void> {
    const wanted = new Set(this._wanted());
    for (const [topic, drop] of this._needs) {
      if (!wanted.has(topic)) {
        drop();
        this._needs.delete(topic);
      }
    }
    for (const topic of wanted) {
      if (!this._needs.has(topic)) {
        this._needs.set(
          topic,
          hub.need('i18n', topic, (data) => this._handle(topic, data)),
        );
      }
    }
    return hub.whenSynced();
  }

  /**
   * Checks a message before it is used (`textCheck`); a malformed one is logged and dropped, since
   * delivering it again would never make it valid.
   */
  private async _handle(topic: string, data: unknown): Promise<void> {
    if (topic.endsWith(`.${CATALOG_EVENT}`)) {
      const change = this._checked(topic, () => textCheck.catalogsChange(data));
      if (change !== undefined) {
        await this._catalogs(change);
      }
    } else if (topic.endsWith(`.${RESOURCES_EVENT}`)) {
      const change = this._checked(topic, () => textCheck.resourcesChange(data));
      if (change !== undefined) {
        await this._resources(change);
      }
    } else if (topic.endsWith(`.${BUNDLE_EVENT}`)) {
      const change = this._checked(topic, () => textCheck.bundleChange(data));
      if (change !== undefined) {
        await this._bundle(change);
      }
    }
  }

  /**
   * A message checked by `textCheck`; a malformed one is logged and dropped (`undefined`), since
   * delivering it again would never make it valid.
   */
  private _checked<T>(topic: string, check: () => T): T | undefined {
    try {
      return check();
    } catch (e) {
      if (!(e instanceof InvalidTextError)) {
        throw e;
      }
      log.warn('a malformed text change was dropped', e, { topic });
      return undefined;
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

/** The text changes of a service through the hub: `await textHub.listenBundles([...], listener)`. */
export const textHub: TextHub = new TextHubImpl();

// A live source of the client listens to its bundles here.
useLiveListener((bundles) => {
  const listening = textHub
    .listenBundles(bundles, () => undefined)
    .catch((e: unknown) => {
      // The bundles could not be read (the text server is down): the source still loads on demand.
      log.warn('a live text source could not listen to its bundles', BaseError.cast(e), {
        bundles: bundles.join(', '),
      });
      return undefined;
    });
  return () => {
    void listening
      .then((l) => l?.stop())
      .catch((e: unknown) => {
        // Never an unhandled rejection: the source is gone either way.
        log.warn('a live text source could not stop listening to its bundles', BaseError.cast(e), {
          bundles: bundles.join(', '),
        });
      });
  };
});
