import { BaseError, logger, testResets } from '@leyyo/core';
import {
  textCheck,
  textLanguages,
  TextNotFoundError,
  textResolver,
  type TextBundle,
  type TextCatalog,
  type TextDoc,
  type TextLanguages,
  type TextNotifier,
  type TextValue,
  type TextVariation,
  type TextResource,
  type TextResourceDoc,
  type TextVariations,
} from '@leyyo/i18n';
import { textStores, type TextPage, type TextStore } from './store.ts';

const log = logger.named('leyyo.i18n.TextServer');

/** The size of a page when the server walks all catalogs or bundles. */
const WALK_PAGE = 500;

/**
 * The work of a text server, which its routes call: keeping catalogs, bundles and resources
 * (checked first), reading them resolved for the variations of a read, and telling its notifiers
 * of every change.
 */
export interface TextServer {
  /** The store in use; the memory of the process until `useStore` is called. */
  readonly store: TextStore;
  /** Keeps everything in this store from now on. */
  useStore(store: TextStore): void;
  /** The languages in use; every code of ISO 639-1, English by default, until `useLanguages`. */
  readonly languages: TextLanguages;
  /**
   * Sets the languages: written ones, read ones, the default and the aliases.
   * @throws {DeveloperError} `leyyo.i18n.languages.*` for settings that break their rules.
   */
  useLanguages(settings: TextLanguages): void;
  /**
   * Tells this notifier of every change from now on (a broker, a webhook). A notifier that fails is
   * logged; the change stays.
   */
  notify(notifier: TextNotifier): void;
  /**
   * The catalogs of the bundles, resolved in every language and flattened; a missing bundle, or a
   * missing catalog of one, is left out.
   * @throws {TextNotFoundError} for a missing key of a `$ref`, or a catalog it inherits.
   * @throws {TextCycleError} when catalogs take from each other in a circle.
   */
  bundles(names: readonly string[], variations: TextVariations): Promise<Record<string, TextDoc>>;
  /** The catalogs, resolved in every language; a missing one is left out. The errors of `bundles`. */
  catalogs(names: readonly string[], variations: TextVariations): Promise<Record<string, TextDoc>>;
  /** The resources of the keys that exist, resolved in every language, by key. */
  pick(
    entity: string,
    keys: readonly string[],
    variations: TextVariations,
  ): Promise<Record<string, TextDoc>>;
  /** The resources of an entity, resolved in every language, a page at a time. */
  resources(
    entity: string,
    variations: TextVariations,
    limit: number,
    offset: number,
  ): Promise<TextPage<TextResourceDoc>>;
  /**
   * Checks and keeps a catalog, a bundle or a resource, then tells the notifiers; `by` names who
   * wrote it, for the log. A text without the default language gets it from its first filled
   * language (in the order of `editable`).
   * @throws {InvalidTextError} when it breaks the model.
   * @throws {UnknownLanguageError} for a language that is not a code of ISO 639-1.
   * @throws {LanguageNotEditableError} for a language that is not editable.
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
   * Removes one, then tells the notifiers.
   * @throws {TextNotFoundError} when it does not exist.
   */
  removeCatalog(name: string, by?: string): Promise<void>;
  removeBundle(name: string, by?: string): Promise<void>;
  removeResource(entity: string, key: string, by?: string): Promise<void>;
  /** Back to an empty memory store, without notifiers. Only for tests. */
  $testReset(): void;
}

class TextServerImpl implements TextServer {
  private _store: TextStore = textStores.memory();
  private _notifiers: TextNotifier[] = [];
  private _languages: TextLanguages = textLanguages.open;

  get languages(): TextLanguages {
    return this._languages;
  }

  useLanguages(settings: TextLanguages): void {
    this._languages = textLanguages.check(settings);
  }

  get store(): TextStore {
    return this._store;
  }

  useStore(store: TextStore): void {
    this._store = store;
  }

  notify(notifier: TextNotifier): void {
    this._notifiers.push(notifier);
  }

  async bundles(
    names: readonly string[],
    variations: TextVariations,
  ): Promise<Record<string, TextDoc>> {
    const catalogs = new Set<string>();
    for (const name of new Set(names)) {
      const bundle = await this._store.getBundle(name);
      bundle?.catalogs.forEach((c) => catalogs.add(c));
    }
    return this.catalogs([...catalogs], variations);
  }

  async catalogs(
    names: readonly string[],
    variations: TextVariations,
  ): Promise<Record<string, TextDoc>> {
    const load = this._loader();
    const out: Record<string, TextDoc> = {};
    for (const name of new Set(names)) {
      if ((await load(name)) !== undefined) {
        out[name] = textLanguages.publish(
          await textResolver.catalog(name, variations, load),
          this._languages,
        );
      }
    }
    return out;
  }

  async pick(
    entity: string,
    keys: readonly string[],
    variations: TextVariations,
  ): Promise<Record<string, TextDoc>> {
    const found = await this._store.getResources(entity, [...new Set(keys)]);
    const out: Record<string, TextDoc> = {};
    for (const resource of found) {
      if (resource !== undefined) {
        out[resource.key] = textLanguages.publish(
          textResolver.resource(resource, variations),
          this._languages,
        );
      }
    }
    return out;
  }

  async resources(
    entity: string,
    variations: TextVariations,
    limit: number,
    offset: number,
  ): Promise<TextPage<TextResourceDoc>> {
    const page = await this._store.listResources(entity, limit, offset);
    return {
      items: page.items.map((r) => ({
        key: r.key,
        values: textLanguages.publish(textResolver.resource(r, variations), this._languages),
      })),
      total: page.total,
    };
  }

  async putCatalog(value: unknown, by?: string): Promise<TextCatalog> {
    const checked = textCheck.catalog(value);
    const subject = { kind: 'catalog', name: checked.name } as const;
    const values: Record<string, TextCatalog['values'][string]> = {};
    for (const [key, text] of Object.entries(checked.values)) {
      values[key] =
        '$ref' in text
          ? text
          : textLanguages.write(text, this._languages, subject, `values.${key}`);
    }
    this._variations(checked.variations, subject);
    const catalog: TextCatalog = { ...checked, values };
    await this._store.putCatalog(catalog);
    log.info('text catalog written', { name: catalog.name, by });
    await this._catalogChanged(catalog.name);
    return catalog;
  }

  async putBundle(value: unknown, by?: string): Promise<TextBundle> {
    const bundle = textCheck.bundle(value);
    await this._store.putBundle(bundle);
    log.info('text bundle written', { name: bundle.name, by });
    await this._tell('bundle', (n) =>
      n.bundleChanged({ bundle: bundle.name, catalogs: bundle.catalogs }),
    );
    return bundle;
  }

  async putResource(value: unknown, by?: string): Promise<TextResource> {
    const checked = textCheck.resource(value);
    const subject = { kind: 'resource', name: `${checked.entity} ${checked.key}` } as const;
    const values: Record<string, TextValue> = {};
    for (const [key, text] of Object.entries(checked.values)) {
      values[key] = textLanguages.write(text, this._languages, subject, `values.${key}`);
    }
    this._variations(checked.variations, subject);
    const resource: TextResource = { ...checked, values };
    await this._store.putResource(resource);
    log.info('text resource written', { entity: resource.entity, by });
    const changed = {
      [resource.key]: textLanguages.publish(textResolver.resource(resource, {}), this._languages),
    };
    await this._tell('resource', (n) =>
      n.resourcesChanged({ entity: resource.entity, values: changed }),
    );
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
    await this._catalogChanged(name);
  }

  async removeBundle(name: string, by?: string): Promise<void> {
    this._removed(await this._store.removeBundle(name), 'bundle', name);
    log.info('text bundle removed', { name, by });
    await this._tell('bundle', (n) => n.bundleChanged({ bundle: name, catalogs: [] }));
  }

  async removeResource(entity: string, key: string, by?: string): Promise<void> {
    this._removed(await this._store.removeResource(entity, key), 'resource', `${entity} ${key}`);
    log.info('text resource removed', { entity, by });
    await this._tell('resource', (n) => n.resourcesChanged({ entity, values: { [key]: {} } }));
  }

  $testReset(): void {
    this._store = textStores.memory();
    this._notifiers = [];
    this._languages = textLanguages.open;
  }

  /** Checks the languages of the variations; nothing is filled in them. */
  private _variations(
    variations: readonly TextVariation[] | undefined,
    subject: { readonly kind: 'catalog' | 'resource'; readonly name: string },
  ): void {
    (variations ?? []).forEach((variation, index) => {
      for (const [key, text] of Object.entries(variation.values)) {
        textLanguages.checkVariation(
          text,
          this._languages,
          subject,
          `variations[${String(index)}].values.${key}`,
        );
      }
    });
  }

  /**
   * Tells the notifiers that a catalog changed, with every catalog that takes from it (`inherits`,
   * `$ref`), resolved without variations; a removed one, or one that cannot be resolved now, is
   * `{}`.
   */
  private async _catalogChanged(name: string): Promise<void> {
    if (this._notifiers.length === 0) {
      return;
    }
    const all = await this._walk((limit, offset) => this._store.listCatalogs(limit, offset));
    const users = new Map<string, Set<string>>();
    for (const catalog of all) {
      const used = [
        ...(catalog.inherits ?? []),
        ...Object.values(catalog.values).flatMap((v) => ('$ref' in v ? [v.$ref] : [])),
      ];
      for (const target of used) {
        const set = users.get(target) ?? new Set<string>();
        set.add(catalog.name);
        users.set(target, set);
      }
    }
    const changed = new Set<string>([name]);
    const queue = [name];
    for (let next = queue.shift(); next !== undefined; next = queue.shift()) {
      for (const user of users.get(next) ?? []) {
        if (!changed.has(user)) {
          changed.add(user);
          queue.push(user);
        }
      }
    }
    const load = this._loader();
    const catalogs: Record<string, TextDoc> = {};
    for (const changedName of changed) {
      try {
        catalogs[changedName] =
          (await load(changedName)) === undefined
            ? {}
            : textLanguages.publish(
                await textResolver.catalog(changedName, {}, load),
                this._languages,
              );
      } catch (e) {
        log.warn('a changed text catalog cannot be resolved; sent as empty', BaseError.cast(e), {
          name: changedName,
        });
        catalogs[changedName] = {};
      }
    }
    const bundles: Record<string, string[]> = {};
    for (const bundle of await this._walk((limit, offset) =>
      this._store.listBundles(limit, offset),
    )) {
      for (const catalog of bundle.catalogs) {
        if (changed.has(catalog)) {
          (bundles[catalog] ??= []).push(bundle.name);
        }
      }
    }
    await this._tell('catalogs', (n) => n.catalogsChanged({ catalogs, bundles }));
  }

  /** Every item of a paged list. */
  private async _walk<T>(
    page: (limit: number, offset: number) => Promise<TextPage<T>>,
  ): Promise<T[]> {
    const out: T[] = [];
    for (let offset = 0; ; offset += WALK_PAGE) {
      const { items, total } = await page(WALK_PAGE, offset);
      out.push(...items);
      if (items.length === 0 || offset + items.length >= total) {
        return out;
      }
    }
  }

  /** Runs a notice on every notifier; one that fails is logged and the others go on. */
  private async _tell(
    what: string,
    notice: (notifier: TextNotifier) => Promise<void>,
  ): Promise<void> {
    await Promise.all(
      this._notifiers.map(async (notifier) => {
        try {
          await notice(notifier);
        } catch (e) {
          log.error('a text notifier failed', BaseError.cast(e), {
            notifier: notifier.name,
            what,
          });
        }
      }),
    );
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
