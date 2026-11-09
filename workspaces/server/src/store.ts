import type { TextBundle, TextCatalog, TextResource } from '@leyyo/i18n';

/** A page of a list: the items and how many there are in all. */
export interface TextPage<T> {
  readonly items: readonly T[];
  readonly total: number;
}

/**
 * Where a text server keeps its catalogs, bundles and resources (the leyyo rule: data that must
 * survive is kept in a database, never in a cache only). Everything it is given is checked already.
 */
export interface TextStore {
  getCatalog(name: string): Promise<TextCatalog | undefined>;
  listCatalogs(limit: number, offset: number): Promise<TextPage<TextCatalog>>;
  putCatalog(catalog: TextCatalog): Promise<void>;
  /** Whether there was one. */
  removeCatalog(name: string): Promise<boolean>;
  getBundle(name: string): Promise<TextBundle | undefined>;
  listBundles(limit: number, offset: number): Promise<TextPage<TextBundle>>;
  putBundle(bundle: TextBundle): Promise<void>;
  removeBundle(name: string): Promise<boolean>;
  getResource(entity: string, key: string): Promise<TextResource | undefined>;
  /** The resources of the keys, in their order; `undefined` for each missing one. */
  getResources(entity: string, keys: readonly string[]): Promise<(TextResource | undefined)[]>;
  /** The resources of an entity, ordered by key. */
  listResources(entity: string, limit: number, offset: number): Promise<TextPage<TextResource>>;
  putResource(resource: TextResource): Promise<void>;
  removeResource(entity: string, key: string): Promise<boolean>;
}

/** The part of a document collection of `@leyyo/document` a store uses. */
export interface TextCollection {
  get(key: string): Promise<{ readonly value: Record<string, unknown> } | undefined>;
  getMany(
    keys: readonly string[],
  ): Promise<({ readonly value: Record<string, unknown> } | undefined)[]>;
  upsert(key: string, value: Record<string, unknown>): Promise<unknown>;
  remove(key: string): Promise<void>;
  exists(key: string): Promise<boolean>;
  find(query: {
    where?: readonly { path: string; op: 'eq'; values: readonly string[] }[];
    orderBy?: readonly { path: string; direction: 'asc' | 'desc' }[];
    limit?: number;
    offset?: number;
  }): Promise<{ readonly value: Record<string, unknown> }[]>;
  count(where?: readonly { path: string; op: 'eq'; values: readonly string[] }[]): Promise<number>;
}

/** The three collections of a document store. */
export interface TextCollections {
  readonly catalogs: TextCollection;
  readonly bundles: TextCollection;
  readonly resources: TextCollection;
}

/** Makes the stores of a text server. */
export interface TextStores {
  /** Everything in the memory of the process: tests and a developer machine. */
  memory(): TextStore;
  /**
   * Everything in document collections of `@leyyo/document`
   * (`textStores.document({ catalogs, bundles, resources })`); a resource is kept under
   * `{entity}::{key}` with both as fields.
   */
  document(collections: TextCollections): TextStore;
}

class MemoryTextStore implements TextStore {
  private readonly _catalogs = new Map<string, TextCatalog>();
  private readonly _bundles = new Map<string, TextBundle>();
  private readonly _resources = new Map<string, Map<string, TextResource>>();

  getCatalog(name: string): Promise<TextCatalog | undefined> {
    return Promise.resolve(this._catalogs.get(name));
  }

  listCatalogs(limit: number, offset: number): Promise<TextPage<TextCatalog>> {
    return Promise.resolve(this._page(this._sorted(this._catalogs), limit, offset));
  }

  putCatalog(catalog: TextCatalog): Promise<void> {
    this._catalogs.set(catalog.name, catalog);
    return Promise.resolve();
  }

  removeCatalog(name: string): Promise<boolean> {
    return Promise.resolve(this._catalogs.delete(name));
  }

  getBundle(name: string): Promise<TextBundle | undefined> {
    return Promise.resolve(this._bundles.get(name));
  }

  listBundles(limit: number, offset: number): Promise<TextPage<TextBundle>> {
    return Promise.resolve(this._page(this._sorted(this._bundles), limit, offset));
  }

  putBundle(bundle: TextBundle): Promise<void> {
    this._bundles.set(bundle.name, bundle);
    return Promise.resolve();
  }

  removeBundle(name: string): Promise<boolean> {
    return Promise.resolve(this._bundles.delete(name));
  }

  getResource(entity: string, key: string): Promise<TextResource | undefined> {
    return Promise.resolve(this._resources.get(entity)?.get(key));
  }

  getResources(entity: string, keys: readonly string[]): Promise<(TextResource | undefined)[]> {
    const of = this._resources.get(entity);
    return Promise.resolve(keys.map((k) => of?.get(k)));
  }

  listResources(entity: string, limit: number, offset: number): Promise<TextPage<TextResource>> {
    return Promise.resolve(this._page(this._sorted(this._resources.get(entity)), limit, offset));
  }

  putResource(resource: TextResource): Promise<void> {
    const of = this._resources.get(resource.entity) ?? new Map<string, TextResource>();
    of.set(resource.key, resource);
    this._resources.set(resource.entity, of);
    return Promise.resolve();
  }

  removeResource(entity: string, key: string): Promise<boolean> {
    return Promise.resolve(this._resources.get(entity)?.delete(key) ?? false);
  }

  /** A page of a sorted list. */
  private _page<T>(all: readonly T[], limit: number, offset: number): TextPage<T> {
    return { items: all.slice(offset, offset + limit), total: all.length };
  }

  /** The values sorted by their key. */
  private _sorted<T>(map: ReadonlyMap<string, T> | undefined): T[] {
    return [...(map ?? new Map<string, T>()).entries()]
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
      .map(([, v]) => v);
  }
}

class DocumentTextStore implements TextStore {
  constructor(private readonly _collections: TextCollections) {}

  async getCatalog(name: string): Promise<TextCatalog | undefined> {
    return (await this._collections.catalogs.get(name))?.value as TextCatalog | undefined;
  }

  listCatalogs(limit: number, offset: number): Promise<TextPage<TextCatalog>> {
    return this._page<TextCatalog>(this._collections.catalogs, 'name', [], limit, offset);
  }

  async putCatalog(catalog: TextCatalog): Promise<void> {
    await this._collections.catalogs.upsert(catalog.name, { ...catalog });
  }

  removeCatalog(name: string): Promise<boolean> {
    return this._remove(this._collections.catalogs, name);
  }

  async getBundle(name: string): Promise<TextBundle | undefined> {
    return (await this._collections.bundles.get(name))?.value as TextBundle | undefined;
  }

  listBundles(limit: number, offset: number): Promise<TextPage<TextBundle>> {
    return this._page<TextBundle>(this._collections.bundles, 'name', [], limit, offset);
  }

  async putBundle(bundle: TextBundle): Promise<void> {
    await this._collections.bundles.upsert(bundle.name, { ...bundle });
  }

  removeBundle(name: string): Promise<boolean> {
    return this._remove(this._collections.bundles, name);
  }

  async getResource(entity: string, key: string): Promise<TextResource | undefined> {
    return (await this._collections.resources.get(this._key(entity, key)))?.value as
      TextResource | undefined;
  }

  async getResources(
    entity: string,
    keys: readonly string[],
  ): Promise<(TextResource | undefined)[]> {
    const found = await this._collections.resources.getMany(keys.map((k) => this._key(entity, k)));
    return found.map((r) => r?.value as TextResource | undefined);
  }

  listResources(entity: string, limit: number, offset: number): Promise<TextPage<TextResource>> {
    const where = [{ path: 'entity', op: 'eq' as const, values: [entity] }];
    return this._page<TextResource>(this._collections.resources, 'key', where, limit, offset);
  }

  async putResource(resource: TextResource): Promise<void> {
    await this._collections.resources.upsert(this._key(resource.entity, resource.key), {
      ...resource,
    });
  }

  removeResource(entity: string, key: string): Promise<boolean> {
    return this._remove(this._collections.resources, this._key(entity, key));
  }

  /** The document key of a resource. */
  private _key(entity: string, key: string): string {
    return `${entity}::${key}`;
  }

  private async _remove(collection: TextCollection, key: string): Promise<boolean> {
    if (!(await collection.exists(key))) {
      return false;
    }
    await collection.remove(key);
    return true;
  }

  private async _page<T>(
    collection: TextCollection,
    orderBy: string,
    where: readonly { path: string; op: 'eq'; values: readonly string[] }[],
    limit: number,
    offset: number,
  ): Promise<TextPage<T>> {
    const [found, total] = await Promise.all([
      collection.find({ where, orderBy: [{ path: orderBy, direction: 'asc' }], limit, offset }),
      collection.count(where),
    ]);
    return { items: found.map((r) => r.value as T), total };
  }
}

class TextStoresImpl implements TextStores {
  memory(): TextStore {
    return new MemoryTextStore();
  }

  document(collections: TextCollections): TextStore {
    return new DocumentTextStore(collections);
  }
}

/** The stores of a text server: `textStores.memory()`, `textStores.document({ ... })`. */
export const textStores: TextStores = new TextStoresImpl();
