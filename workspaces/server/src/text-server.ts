import { logger, testResets } from '@leyyo/core';
import {
  textCheck,
  TextNotFoundError,
  textResolver,
  type ResolvedBundle,
  type ResolvedResource,
  type ResolvedTexts,
  type TextBundle,
  type TextCatalog,
  type TextCriteria,
  type TextResource,
} from '@leyyo/i18n';
import { textStores, type TextPage, type TextStore } from './store.ts';

const log = logger.named('leyyo.i18n.TextServer');

/**
 * The work of a text server, which its routes call: keeping catalogs, bundles and resources
 * (checked first) and reading them resolved for a language and criteria.
 */
export interface TextServer {
  /** The store in use; the memory of the process until `useStore` is called. */
  readonly store: TextStore;
  /** Keeps everything in this store from now on. */
  useStore(store: TextStore): void;
  /**
   * The catalogs of a bundle, resolved.
   * @throws {TextNotFoundError} for the bundle or one of its catalogs.
   * @throws {TextCycleError} when catalogs take from each other in a circle.
   */
  bundle(name: string, language: string, criteria: TextCriteria): Promise<ResolvedBundle>;
  /** One catalog, resolved; the errors of `bundle`. */
  catalog(name: string, language: string, criteria: TextCriteria): Promise<ResolvedTexts>;
  /**
   * One resource, resolved.
   * @throws {TextNotFoundError} when it does not exist.
   */
  resource(
    entity: string,
    key: string,
    language: string,
    criteria: TextCriteria,
  ): Promise<ResolvedTexts>;
  /** The resources of the keys that exist, resolved, by key. */
  pick(
    entity: string,
    keys: readonly string[],
    language: string,
    criteria: TextCriteria,
  ): Promise<Readonly<Record<string, ResolvedTexts>>>;
  /** The resources of an entity, resolved, a page at a time. */
  resources(
    entity: string,
    language: string,
    criteria: TextCriteria,
    limit: number,
    offset: number,
  ): Promise<TextPage<ResolvedResource>>;
  /**
   * Checks and keeps a catalog, a bundle or a resource; `by` names who wrote it, for the log.
   * @throws {InvalidTextError} when it breaks the model.
   */
  putCatalog(value: unknown, by?: string): Promise<TextCatalog>;
  putBundle(value: unknown, by?: string): Promise<TextBundle>;
  putResource(value: unknown, by?: string): Promise<TextResource>;
  /**
   * Gives a kept catalog, bundle or resource as it was written.
   * @throws {TextNotFoundError} when it does not exist.
   */
  getCatalog(name: string): Promise<TextCatalog>;
  getBundle(name: string): Promise<TextBundle>;
  getResource(entity: string, key: string): Promise<TextResource>;
  /**
   * Removes one.
   * @throws {TextNotFoundError} when it does not exist.
   */
  removeCatalog(name: string, by?: string): Promise<void>;
  removeBundle(name: string, by?: string): Promise<void>;
  removeResource(entity: string, key: string, by?: string): Promise<void>;
  /** Back to an empty memory store. Only for tests. */
  $testReset(): void;
}

class TextServerImpl implements TextServer {
  private _store: TextStore = textStores.memory();

  get store(): TextStore {
    return this._store;
  }

  useStore(store: TextStore): void {
    this._store = store;
  }

  async bundle(name: string, language: string, criteria: TextCriteria): Promise<ResolvedBundle> {
    const bundle = await this.getBundle(name);
    const load = this._loader();
    const roots: Record<string, ResolvedTexts> = {};
    for (const catalog of bundle.catalogs) {
      roots[catalog] = await textResolver.catalog(catalog, language, criteria, load);
    }
    return { bundle: name, language, roots };
  }

  catalog(name: string, language: string, criteria: TextCriteria): Promise<ResolvedTexts> {
    return textResolver.catalog(name, language, criteria, this._loader());
  }

  async resource(
    entity: string,
    key: string,
    language: string,
    criteria: TextCriteria,
  ): Promise<ResolvedTexts> {
    return textResolver.resource(await this.getResource(entity, key), language, criteria);
  }

  async pick(
    entity: string,
    keys: readonly string[],
    language: string,
    criteria: TextCriteria,
  ): Promise<Readonly<Record<string, ResolvedTexts>>> {
    const found = await this._store.getResources(entity, [...new Set(keys)]);
    const out: Record<string, ResolvedTexts> = {};
    for (const resource of found) {
      if (resource !== undefined) {
        out[resource.key] = textResolver.resource(resource, language, criteria);
      }
    }
    return out;
  }

  async resources(
    entity: string,
    language: string,
    criteria: TextCriteria,
    limit: number,
    offset: number,
  ): Promise<TextPage<ResolvedResource>> {
    const page = await this._store.listResources(entity, limit, offset);
    return {
      items: page.items.map((r) => ({
        key: r.key,
        texts: textResolver.resource(r, language, criteria),
      })),
      total: page.total,
    };
  }

  async putCatalog(value: unknown, by?: string): Promise<TextCatalog> {
    const catalog = textCheck.catalog(value);
    await this._store.putCatalog(catalog);
    log.info('text catalog written', { name: catalog.name, by });
    return catalog;
  }

  async putBundle(value: unknown, by?: string): Promise<TextBundle> {
    const bundle = textCheck.bundle(value);
    await this._store.putBundle(bundle);
    log.info('text bundle written', { name: bundle.name, by });
    return bundle;
  }

  async putResource(value: unknown, by?: string): Promise<TextResource> {
    const resource = textCheck.resource(value);
    await this._store.putResource(resource);
    log.info('text resource written', { entity: resource.entity, by });
    return resource;
  }

  async getCatalog(name: string): Promise<TextCatalog> {
    return this._found(await this._store.getCatalog(name), 'catalog', name);
  }

  async getBundle(name: string): Promise<TextBundle> {
    return this._found(await this._store.getBundle(name), 'bundle', name);
  }

  async getResource(entity: string, key: string): Promise<TextResource> {
    return this._found(await this._store.getResource(entity, key), 'resource', `${entity} ${key}`);
  }

  async removeCatalog(name: string, by?: string): Promise<void> {
    this._removed(await this._store.removeCatalog(name), 'catalog', name);
    log.info('text catalog removed', { name, by });
  }

  async removeBundle(name: string, by?: string): Promise<void> {
    this._removed(await this._store.removeBundle(name), 'bundle', name);
    log.info('text bundle removed', { name, by });
  }

  async removeResource(entity: string, key: string, by?: string): Promise<void> {
    this._removed(await this._store.removeResource(entity, key), 'resource', `${entity} ${key}`);
    log.info('text resource removed', { entity, by });
  }

  $testReset(): void {
    this._store = textStores.memory();
  }

  /** Loads the catalogs of one read from the store, each once. */
  private _loader(): (name: string) => Promise<TextCatalog | undefined> {
    return (name) => this._store.getCatalog(name);
  }

  private _found<T>(value: T | undefined, kind: string, name: string): T {
    if (value === undefined) {
      throw new TextNotFoundError({ kind, name });
    }
    return value;
  }

  private _removed(isRemoved: boolean, kind: string, name: string): void {
    if (!isRemoved) {
      throw new TextNotFoundError({ kind, name });
    }
  }
}

/** The text server of the process: `textServer.useStore(textStores.document({ ... }))`. */
export const textServer: TextServer = new TextServerImpl();

// Back to the start in a test: testResets.$testRun() of @leyyo/core.
testResets.register('leyyo.i18n.text-server', () => {
  textServer.$testReset();
});
